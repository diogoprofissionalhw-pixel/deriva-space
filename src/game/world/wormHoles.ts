import * as THREE from 'three';

/**
 * Buracos que as minhocas da morte deixam no chão ao sair e ao entrar: um poço
 * de paredes íngremes com um fundo que continua para baixo (o túnel), uma borda
 * de terra revirada e pedaços de rocha em volta. Valem para tudo: altura do chão
 * (`offset`, somado em `Surface.heightAt`), colisão e decoração.
 *
 * A malha principal do terreno tem quadrados de 3–5 m, grandes demais para um
 * poço: o chão em volta do buraco vira retalho fino (ver `groundPatches.ts`).
 */
export interface Hole { x: number; z: number; r: number; d: number }

/** O que o terreno empresta para os buracos (ver `Surface`). */
export interface HoleHost {
  group: THREE.Group;
  rockColor: THREE.Color;
  /** Altura do chão sem os buracos (com o que foi cavado). */
  rawHeight(x: number, z: number): number;
  /** Refaz o desenho do chão nas áreas [x, z, raio]; `all`: também todo retalho que já existe. */
  patch(areas: [number, number, number][], all?: boolean): void;
  /** Algo mudou de altura em volta de (x, z): pedras, recursos e colisões se ajeitam. */
  changed(x: number, z: number, r: number, before: (x: number, z: number) => number): void;
}

/** Até onde o buraco mexe no chão (borda inclusa), em raios. */
export const HOLE_REACH = 1.6;
const CELL = 16;
const MAX_HOLES = 48;
const ss = THREE.MathUtils.smoothstep;
const CAVE_C = new THREE.Color(0x0b0a09), RIM_C = new THREE.Color(0x8f887d);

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

export class WormHoles {
  list: Hole[] = [];
  /** Muda a cada buraco novo (a rede só reenvia quando muda). */
  version = 0;
  private grid = new Map<number, Hole[]>();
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

  /** Escuro do poço e terra revirada da borda na cor do chão em (x, z). */
  tint(x: number, z: number, c: THREE.Color) {
    if (!this.list.length) return;
    let pit = 0, rim = 0;
    for (const h of this.near(x, z)) { const [p, r] = parts(h, x, z); pit = Math.min(pit, p / h.d); rim = Math.max(rim, r / (h.d * 0.13)); }
    if (rim > 0) c.lerp(RIM_C, rim * 0.28);
    if (pit < 0) c.lerp(CAVE_C, Math.pow(Math.min(1, -pit), 0.6) * 0.92);
  }

  /** Áreas do chão mexidas pelos buracos [x, z, raio]. */
  areas(): [number, number, number][] { return this.list.map((h) => [h.x, h.z, h.r * HOLE_REACH + 0.5]); }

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
    const areas: [number, number, number][] = [[x, z, r * HOLE_REACH + 0.5]];
    if (this.list.length > MAX_HOLES) {
      // o mais velho se fecha (a terra desaba de volta)
      const gone = this.list.shift()!;
      this.reindex();
      areas.push([gone.x, gone.z, gone.r * HOLE_REACH + 0.5]);
    }
    this.version++;
    this.host.patch(areas);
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
      this.host.patch(this.areas(), true);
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
    if (this.chunks) { this.chunks.parent?.remove(this.chunks); this.chunks.dispose(); }
    this.chunks = null;
    this.chunkN = 0;
  }

  /** O terreno foi montado de novo: refaz as pedras arrancadas (os retalhos são do `Surface`). */
  rebuild() {
    if (this.chunks) { this.chunks.parent?.remove(this.chunks); this.chunks.dispose(); this.chunks = null; }
    this.chunkN = 0;
    for (const h of this.list) this.rim(h);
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
