import * as THREE from 'three';

/**
 * Buracos que as minhocas da morte deixam no chão ao sair e ao entrar: um poço
 * de paredes íngremes com um fundo que continua para baixo (o túnel), uma borda
 * de terra revirada e pedaços de rocha em volta. Valem para tudo: altura do chão
 * (`offset`, somado em `Surface.heightAt`), colisão e decoração.
 *
 * A malha principal do terreno tem quadrados de 3–5 m, grandes demais para um
 * poço: os quadrados embaixo do buraco são apagados e um retalho fino cobre o
 * lugar. A borda do retalho segue exatamente a malha principal (sem frestas).
 * Buracos próximos dividem o mesmo retalho.
 */
export interface Hole { x: number; z: number; r: number; d: number }

/** O que o terreno empresta para os buracos (ver `Surface`). */
export interface HoleHost {
  group: THREE.Group;
  material: THREE.Material;
  rockColor: THREE.Color;
  /** Altura do chão sem os buracos. */
  rawHeight(x: number, z: number): number;
  groundColor(x: number, z: number, y: number, slope: number, out: THREE.Color): THREE.Color;
  /** Malha principal: grade de `segs` quadrados de `step` m, vértice (0, 0) em (x0, z0). */
  near: { geo: THREE.BufferGeometry; segs: number; step: number; x0: number; z0: number; quad: Int32Array } | null;
  /** Algo mudou de altura em volta de (x, z): pedras, recursos e colisões se ajeitam. */
  changed(x: number, z: number, r: number, before: (x: number, z: number) => number): void;
}

/** Até onde o buraco mexe no chão (borda inclusa), em raios. */
export const HOLE_REACH = 1.6;
const CELL = 16;
const MAX_HOLES = 48;
const ss = THREE.MathUtils.smoothstep;

/** Perfil de um buraco em (x, z): poço (negativo) e borda levantada (positiva). */
function parts(h: Hole, x: number, z: number): [number, number] {
  const u = Math.hypot(x - h.x, z - h.z) / h.r;
  if (u > HOLE_REACH) return [0, 0];
  let pit = 0;
  if (u < 1) pit -= h.d * Math.sqrt(1 - u ** 6);
  // o túnel continua para baixo no meio
  if (u < 0.45) { const k = 1 - u / 0.45; pit -= h.d * 1.1 * k * k; }
  const rim = h.d * 0.13 * Math.exp(-(((u - 1.1) / 0.17) ** 2)) * (1 - ss(u, 1.35, HOLE_REACH));
  return [pit, rim];
}

interface Patch { i0: number; i1: number; j0: number; j1: number; mesh: THREE.Mesh }

export class WormHoles {
  list: Hole[] = [];
  /** Muda a cada buraco novo (a rede só reenvia quando muda). */
  version = 0;
  private grid = new Map<number, Hole[]>();
  private patches: Patch[] = [];
  private chunks: THREE.InstancedMesh | null = null;
  private chunkGeo: THREE.BufferGeometry;
  private chunkN = 0;

  constructor(private host: HoleHost) {
    // pedaço de rocha arrancado (icosaedro amassado)
    const g = new THREE.IcosahedronGeometry(1, 0);
    const p = g.attributes.position as THREE.BufferAttribute;
    const seen = new Map<string, number>();
    for (let i = 0; i < p.count; i++) {
      const key = `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
      let k = seen.get(key);
      if (k === undefined) { k = 0.7 + Math.random() * 0.55; seen.set(key, k); }
      p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * 0.7, p.getZ(i) * k);
    }
    g.computeVertexNormals();
    this.chunkGeo = g;
  }

  /** Quanto o chão sobe/desce em (x, z) por causa dos buracos. */
  offset(x: number, z: number): number {
    if (!this.list.length) return 0;
    const cell = this.grid.get(this.key(Math.floor(x / CELL), Math.floor(z / CELL)));
    if (!cell) return 0;
    let pit = 0, rim = 0;
    for (const h of cell) {
      const [p, r] = parts(h, x, z);
      if (p < pit) pit = p;
      if (r > rim) rim = r;
    }
    return pit + rim * THREE.MathUtils.clamp(1 + pit / 2, 0, 1);
  }

  /** Dentro do poço de algum buraco (não só na borda)? */
  inside(x: number, z: number, k = 1) {
    return this.list.some((h) => Math.hypot(x - h.x, z - h.z) < h.r * k);
  }

  private key(i: number, j: number) { return (i + 8192) * 16384 + (j + 8192); }

  private index(h: Hole) {
    const R = h.r * HOLE_REACH;
    for (let i = Math.floor((h.x - R) / CELL); i <= Math.floor((h.x + R) / CELL); i++) {
      for (let j = Math.floor((h.z - R) / CELL); j <= Math.floor((h.z + R) / CELL); j++) {
        const k = this.key(i, j);
        let l = this.grid.get(k);
        if (!l) this.grid.set(k, (l = []));
        l.push(h);
      }
    }
  }

  private reindex() {
    this.grid.clear();
    for (const h of this.list) this.index(h);
  }

  /** Abre um buraco (raio `r`, fundo `d`). */
  add(x: number, z: number, r: number, d = r * 1.2) {
    const old = (px: number, pz: number) => this.host.rawHeight(px, pz) + this.offset(px, pz);
    const h: Hole = { x, z, r, d };
    this.list.push(h);
    this.index(h);
    if (this.list.length > MAX_HOLES) {
      // o mais velho se fecha (a terra desaba de volta)
      const gone = this.list.shift()!;
      this.reindex();
      this.patchAround(gone);
    }
    this.version++;
    this.patchAround(h);
    this.host.changed(x, z, r * HOLE_REACH, old);
    this.rim(h);
  }

  /** Troca a lista inteira (jogo carregado ou recebido da rede). */
  setAll(list: Hole[], version?: number) {
    const same = list.length >= this.list.length && this.list.every((h, i) => h.x === list[i].x && h.z === list[i].z);
    if (same) {
      for (let i = this.list.length; i < list.length; i++) this.add(list[i].x, list[i].z, list[i].r, list[i].d);
    } else {
      this.clearMeshes();
      this.list = list.map((h) => ({ ...h }));
      this.reindex();
      this.rebuild();
    }
    if (version !== undefined) this.version = version;
  }

  /** Tira tudo (decolou ou outro lugar). */
  clear() {
    this.clearMeshes();
    this.list = [];
    this.grid.clear();
  }

  private clearMeshes() {
    for (const p of this.patches) { p.mesh.parent?.remove(p.mesh); p.mesh.geometry.dispose(); }
    this.patches = [];
    if (this.chunks) { this.chunks.parent?.remove(this.chunks); this.chunks.dispose(); }
    this.chunks = null;
    this.chunkN = 0;
  }

  /** O terreno foi montado de novo: refaz os retalhos de todos os buracos. */
  rebuild() {
    this.patches = [];
    if (this.chunks) { this.chunks.dispose(); this.chunks = null; }
    this.chunkN = 0;
    for (const h of this.list) { this.patchAround(h); this.rim(h); }
  }

  /** Quadrados da malha principal que o buraco alcança. */
  private rectOf(h: Hole) {
    const n = this.host.near!;
    const R = h.r * HOLE_REACH + 0.5;
    const cl = (v: number) => Math.max(0, Math.min(n.segs, v));
    return {
      i0: cl(Math.floor((h.x - R - n.x0) / n.step)), i1: cl(Math.ceil((h.x + R - n.x0) / n.step)),
      j0: cl(Math.floor((h.z - R - n.z0) / n.step)), j1: cl(Math.ceil((h.z + R - n.z0) / n.step)),
    };
  }

  /** Refaz o retalho que cobre o buraco (juntando com os que encostam nele). */
  private patchAround(h: Hole) {
    const n = this.host.near;
    if (!n) return;
    const r = this.rectOf(h);
    if (r.i1 <= r.i0 || r.j1 <= r.j0) return;
    for (let again = true; again;) {
      again = false;
      for (const p of this.patches) {
        if (p.i0 > r.i1 || p.i1 < r.i0 || p.j0 > r.j1 || p.j1 < r.j0) continue;
        r.i0 = Math.min(r.i0, p.i0); r.i1 = Math.max(r.i1, p.i1); r.j0 = Math.min(r.j0, p.j0); r.j1 = Math.max(r.j1, p.j1);
        p.mesh.parent?.remove(p.mesh);
        p.mesh.geometry.dispose();
        this.patches = this.patches.filter((q) => q !== p);
        again = true;
        break;
      }
    }
    // apaga os quadrados da malha principal (viram triângulos sem área)
    const idx = n.geo.index!;
    const arr = idx.array as Uint32Array;
    for (let i = r.i0; i < r.i1; i++) for (let j = r.j0; j < r.j1; j++) {
      const o = n.quad[i * n.segs + j];
      if (o < 0) continue;
      for (let k = 1; k < 6; k++) arr[o + k] = arr[o];
    }
    idx.needsUpdate = true;
    const mesh = this.buildPatch(r.i0, r.i1, r.j0, r.j1);
    this.host.group.add(mesh);
    this.patches.push({ ...r, mesh });
  }

  /** Retalho fino (≈0,5 m) entre as linhas i0..i1 e j0..j1 da malha principal. */
  private buildPatch(i0: number, i1: number, j0: number, j1: number) {
    const n = this.host.near!;
    const W = n.segs + 1;
    const cp = n.geo.attributes.position as THREE.BufferAttribute;
    const cn = n.geo.attributes.normal as THREE.BufferAttribute;
    const cc = n.geo.attributes.color as THREE.BufferAttribute;
    const sub = Math.max(2, Math.ceil(n.step / 0.55));
    const NX = (i1 - i0) * sub + 1, NZ = (j1 - j0) * sub + 1;
    const pos = new Float32Array(NX * NZ * 3), col = new Float32Array(NX * NZ * 3);
    const blend = new Float32Array(NX * NZ);
    const coarseN = new Float32Array(NX * NZ * 3), coarseC = new Float32Array(NX * NZ * 3);
    const c = new THREE.Color();
    // valor da malha principal (interpolado) em (fi, fj), índices fracionários da grade
    const bil = (attr: THREE.BufferAttribute, comp: number, fi: number, fj: number) => {
      const i = Math.min(n.segs - 1, Math.floor(fi)), j = Math.min(n.segs - 1, Math.floor(fj));
      const ti = fi - i, tj = fj - j;
      const g = (a: number, b: number) => attr.getComponent(b * W + a, comp);
      return (g(i, j) * (1 - ti) + g(i + 1, j) * ti) * (1 - tj) + (g(i, j + 1) * (1 - ti) + g(i + 1, j + 1) * ti) * tj;
    };
    for (let b = 0; b < NZ; b++) for (let a = 0; a < NX; a++) {
      const k = b * NX + a;
      const fi = i0 + a / sub, fj = j0 + b / sub;
      const x = n.x0 + fi * n.step, z = n.z0 + fj * n.step;
      // da borda (igual à malha principal) para dentro (relevo fino + buraco)
      const edge = Math.min(a, b, NX - 1 - a, NZ - 1 - b) / sub;
      const w = ss(edge, 0, 1.2);
      const coarse = bil(cp, 1, fi, fj);
      const y = coarse + (this.host.rawHeight(x, z) - coarse) * w + this.offset(x, z) * (edge > 0 ? 1 : 0);
      pos[k * 3] = x; pos[k * 3 + 1] = y; pos[k * 3 + 2] = z;
      blend[k] = w;
      for (let q = 0; q < 3; q++) { coarseN[k * 3 + q] = bil(cn, q, fi, fj); coarseC[k * 3 + q] = bil(cc, q, fi, fj); }
    }
    const idx: number[] = [];
    for (let b = 0; b < NZ - 1; b++) for (let a = 0; a < NX - 1; a++) {
      const p = b * NX + a, q = (b + 1) * NX + a;
      idx.push(p, q, q + 1, p, q + 1, p + 1);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const nrm = geo.attributes.normal as THREE.BufferAttribute;
    const cave = new THREE.Color(0x0b0a09), rimC = new THREE.Color(0x8f887d);
    for (let k = 0; k < NX * NZ; k++) {
      const w = blend[k];
      // normal: a da malha principal na borda (sem costura na luz)
      const nx = nrm.getX(k) * w + coarseN[k * 3] * (1 - w), ny = nrm.getY(k) * w + coarseN[k * 3 + 1] * (1 - w), nz = nrm.getZ(k) * w + coarseN[k * 3 + 2] * (1 - w);
      const nl = Math.hypot(nx, ny, nz) || 1;
      nrm.setXYZ(k, nx / nl, ny / nl, nz / nl);
      const x = pos[k * 3], y = pos[k * 3 + 1], z = pos[k * 3 + 2];
      const slope = Math.hypot(nx, nz) / Math.max(0.05, ny);
      this.host.groundColor(x, z, y, slope, c);
      // fundo escuro (o túnel some no breu) e terra revirada clara na borda
      let pit = 0, rim = 0;
      for (const h of this.near(x, z)) { const [p, r] = parts(h, x, z); pit = Math.min(pit, p / h.d); rim = Math.max(rim, r / (h.d * 0.13)); }
      c.lerp(rimC, rim * 0.28);
      const dark = Math.min(1, -pit);
      c.lerp(cave, Math.pow(dark, 0.6) * 0.92);
      col[k * 3] = c.r * w + coarseC[k * 3] * (1 - w);
      col[k * 3 + 1] = c.g * w + coarseC[k * 3 + 1] * (1 - w);
      col[k * 3 + 2] = c.b * w + coarseC[k * 3 + 2] * (1 - w);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const mesh = new THREE.Mesh(geo, this.host.material);
    mesh.receiveShadow = true;
    mesh.castShadow = true;
    return mesh;
  }

  private near(x: number, z: number) {
    return this.grid.get(this.key(Math.floor(x / CELL), Math.floor(z / CELL))) ?? [];
  }

  /** Pedaços de rocha arrancados em volta da borda. */
  private rim(h: Hole) {
    if (!this.chunks) {
      // terra e rocha arrancadas: mais claras que a rocha escura (é o chão revirado)
      const mat = new THREE.MeshStandardMaterial({ color: this.host.rockColor.clone().lerp(new THREE.Color(0x9a948a), 0.55), roughness: 0.95, flatShading: true });
      this.chunks = new THREE.InstancedMesh(this.chunkGeo, mat, (MAX_HOLES + 8) * 14);
      this.chunks.count = 0;
      this.chunks.castShadow = true;
      this.chunks.receiveShadow = true;
      this.chunks.frustumCulled = false;
      this.host.group.add(this.chunks);
    }
    if (!this.chunks.parent) this.host.group.add(this.chunks);
    let s = Math.abs(Math.floor(h.x * 73.1 + h.z * 19.7)) % 2147483646 + 1;
    const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3();
    const cap = this.chunks.instanceMatrix.count;
    for (let i = 0; i < 14; i++) {
      const a = rnd() * Math.PI * 2, u = 1.02 + rnd() * 0.5;
      const x = h.x + Math.cos(a) * h.r * u, z = h.z + Math.sin(a) * h.r * u;
      const k = (0.14 + rnd() * 0.36) * (h.r / 4) * (rnd() < 0.2 ? 1.6 : 1);
      v.set(x, this.host.rawHeight(x, z) + this.offset(x, z) - k * 0.1, z);
      q.setFromEuler(e.set(rnd() * 3, rnd() * 6, rnd() * 3));
      sc.set(k * (0.8 + rnd() * 0.6), k * (0.6 + rnd() * 0.5), k * (0.8 + rnd() * 0.6));
      this.chunks.setMatrixAt(this.chunkN % cap, m.compose(v, q, sc));
      this.chunkN++;
    }
    this.chunks.count = Math.min(cap, this.chunkN);
    this.chunks.instanceMatrix.needsUpdate = true;
  }
}
