import * as THREE from 'three';

/**
 * Retalhos finos (≈0,4 m) no lugar dos quadrados de 3–5 m da malha principal do
 * terreno, onde o chão mudou: buracos das minhocas e o que os jogadores cavaram.
 *
 * Cada quadrado mexido vira um retalho próprio, e os retalhos de um bloco de
 * 4×4 quadrados são desenhados juntos (uma malha só). Dentro da área mexida o
 * retalho segue o chão de verdade (`rawHeight` + `offset`); perto dos quadrados
 * que continuam na malha principal ele volta, em um quadrado de distância, para
 * a malha grossa, sem frestas nem costura de luz. As normais vêm de diferenças
 * da própria altura (iguais dos dois lados de uma divisa entre retalhos).
 */
export interface PatchHost {
  group: THREE.Group;
  material: THREE.Material;
  /** Malha principal: grade de `segs` quadrados de `step` m, vértice (0, 0) em (x0, z0). */
  near: { geo: THREE.BufferGeometry; segs: number; step: number; x0: number; z0: number; quad: Int32Array } | null;
  /** Altura do relevo sem buracos nem escavações. */
  rawHeight(x: number, z: number): number;
  /** Buracos + escavações em (x, z). */
  offset(x: number, z: number): number;
  /** Cor do chão no ponto, já com o escuro dos buracos e a terra revirada. */
  shade(x: number, z: number, y: number, slope: number, out: THREE.Color): THREE.Color;
}

/** Quadrados da malha principal por lado de cada bloco desenhado. */
const CH = 4;
const ss = THREE.MathUtils.smoothstep;

/** O que não muda num quadrado: relevo fino e malha grossa nos pontos do retalho. */
interface CellCache {
  /** Grade com uma volta a mais (para as normais): (S+3)². */
  raw: Float32Array;
  coarse: Float32Array;
  /** Normal e cor da malha grossa no miolo: (S+1)² × 3. */
  cn: Float32Array;
  cc: Float32Array;
  /** Resultado: posições, normais e cores do retalho. */
  pos: Float32Array;
  nrm: Float32Array;
  col: Float32Array;
}

export class GroundPatches {
  private patched = new Set<number>();
  private cache = new Map<number, CellCache>();
  private chunks = new Map<number, THREE.Mesh>();
  private sub = 0;
  private quadIdx: number[] = [];
  private Y = new Float32Array(0);
  private c = new THREE.Color();

  constructor(private host: PatchHost) {}

  /** Terreno montado de novo: esquece tudo (as malhas antigas saíram com o grupo antigo). */
  reset() {
    for (const m of this.chunks.values()) { m.parent?.remove(m); m.geometry.dispose(); }
    this.chunks.clear();
    this.cache.clear();
    this.patched.clear();
    this.sub = 0;
  }

  /** Refaz o chão nas áreas [x, z, raio] (mundo). */
  mark(areas: [number, number, number][]) {
    const n = this.host.near;
    if (!n || !areas.length) return;
    if (!this.sub) this.setup(n.step);
    const segs = n.segs;
    const dirty = new Set<number>();
    const fresh: number[] = [];
    for (const [x, z, R] of areas) {
      const i0 = Math.max(0, Math.floor((x - R - n.x0) / n.step)), i1 = Math.min(segs - 1, Math.floor((x + R - n.x0) / n.step));
      const j0 = Math.max(0, Math.floor((z - R - n.z0) / n.step)), j1 = Math.min(segs - 1, Math.floor((z + R - n.z0) / n.step));
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
        const c = i * segs + j;
        // quadrado de caverna (já furado na malha principal: o chão ali é da caverna)
        if (n.quad[c] < 0) continue;
        if (!this.patched.has(c)) { this.patched.add(c); fresh.push(c); }
        dirty.add(c);
      }
    }
    if (fresh.length) {
      // apaga os quadrados novos da malha principal (viram triângulos sem área)
      const idx = n.geo.index!;
      const arr = idx.array as Uint32Array;
      for (const c of fresh) {
        const o = n.quad[c];
        for (let k = 1; k < 6; k++) arr[o + k] = arr[o];
      }
      idx.needsUpdate = true;
      // os vizinhos já retalhados mudam de mistura na borda
      for (const c of fresh) {
        const i = Math.floor(c / segs), j = c % segs;
        for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
          const a = i + di, b = j + dj;
          if (a >= 0 && b >= 0 && a < segs && b < segs && this.patched.has(a * segs + b)) dirty.add(a * segs + b);
        }
      }
    }
    const blocks = new Set<number>();
    for (const c of dirty) { this.buildCell(c); blocks.add(this.blockOf(c)); }
    for (const b of blocks) this.buildBlock(b);
  }

  /** Refaz todos os retalhos que já existem (os buracos mudaram de uma vez). */
  refreshAll(extra: [number, number, number][] = []) {
    const n = this.host.near;
    if (!n) return;
    const blocks = new Set<number>();
    for (const c of this.patched) { this.buildCell(c); blocks.add(this.blockOf(c)); }
    for (const b of blocks) this.buildBlock(b);
    this.mark(extra);
  }

  private setup(step: number) {
    const S = (this.sub = Math.max(2, Math.ceil(step / 0.42)));
    this.quadIdx = [];
    for (let b = 0; b < S; b++) for (let a = 0; a < S; a++) {
      const p = b * (S + 1) + a, q = (b + 1) * (S + 1) + a;
      this.quadIdx.push(p, q, q + 1, p, q + 1, p + 1);
    }
    this.Y = new Float32Array((S + 3) * (S + 3));
  }

  private blockOf(c: number) {
    const segs = this.host.near!.segs;
    return Math.floor(Math.floor(c / segs) / CH) * 4096 + Math.floor((c % segs) / CH);
  }

  private isPatched(a: number, b: number) {
    const segs = this.host.near!.segs;
    return a >= 0 && b >= 0 && a < segs && b < segs && this.patched.has(a * segs + b);
  }

  /** Mistura com a malha grossa: 0 encostado num quadrado sem retalho, 1 a um quadrado de distância. */
  private weight(fi: number, fj: number) {
    const ci = Math.floor(fi), cj = Math.floor(fj);
    let d = 1;
    for (let a = ci - 1; a <= ci + 1; a++) for (let b = cj - 1; b <= cj + 1; b++) {
      if (this.isPatched(a, b)) continue;
      const dx = Math.max(a - fi, 0, fi - a - 1), dz = Math.max(b - fj, 0, fj - b - 1);
      d = Math.min(d, Math.hypot(dx, dz));
    }
    return ss(d, 0, 1);
  }

  private cellCache(c: number): CellCache {
    let k = this.cache.get(c);
    if (k) return k;
    const n = this.host.near!, S = this.sub, A = S + 3, M = S + 1, W = n.segs + 1;
    const i = Math.floor(c / n.segs), j = c % n.segs;
    const cp = n.geo.attributes.position as THREE.BufferAttribute;
    const cn = n.geo.attributes.normal as THREE.BufferAttribute;
    const cc = n.geo.attributes.color as THREE.BufferAttribute;
    // valor da malha principal (interpolado) em (fi, fj), índices fracionários da grade
    const bil = (attr: THREE.BufferAttribute, comp: number, fi: number, fj: number) => {
      const a = Math.max(0, Math.min(n.segs - 1, Math.floor(fi))), b = Math.max(0, Math.min(n.segs - 1, Math.floor(fj)));
      const ti = fi - a, tj = fj - b;
      const g = (p: number, q: number) => attr.getComponent(q * W + p, comp);
      return (g(a, b) * (1 - ti) + g(a + 1, b) * ti) * (1 - tj) + (g(a, b + 1) * (1 - ti) + g(a + 1, b + 1) * ti) * tj;
    };
    k = {
      raw: new Float32Array(A * A), coarse: new Float32Array(A * A),
      cn: new Float32Array(M * M * 3), cc: new Float32Array(M * M * 3),
      pos: new Float32Array(M * M * 3), nrm: new Float32Array(M * M * 3), col: new Float32Array(M * M * 3),
    };
    for (let b = 0; b < A; b++) for (let a = 0; a < A; a++) {
      const fi = i + (a - 1) / S, fj = j + (b - 1) / S;
      k.raw[b * A + a] = this.host.rawHeight(n.x0 + fi * n.step, n.z0 + fj * n.step);
      k.coarse[b * A + a] = bil(cp, 1, fi, fj);
    }
    for (let b = 0; b < M; b++) for (let a = 0; a < M; a++) {
      const fi = i + a / S, fj = j + b / S, o = (b * M + a) * 3;
      for (let q = 0; q < 3; q++) { k.cn[o + q] = bil(cn, q, fi, fj); k.cc[o + q] = bil(cc, q, fi, fj); }
    }
    this.cache.set(c, k);
    return k;
  }

  private buildCell(c: number) {
    const n = this.host.near!, S = this.sub, A = S + 3, M = S + 1;
    const i = Math.floor(c / n.segs), j = c % n.segs;
    const k = this.cellCache(c);
    const Y = this.Y;
    const w = new Float32Array(A * A);
    for (let b = 0; b < A; b++) for (let a = 0; a < A; a++) {
      const fi = i + (a - 1) / S, fj = j + (b - 1) / S, o = b * A + a;
      const wt = this.weight(fi, fj);
      const co = k.coarse[o];
      w[o] = wt;
      Y[o] = co + (k.raw[o] - co) * wt + (wt > 0 ? this.host.offset(n.x0 + fi * n.step, n.z0 + fj * n.step) : 0);
    }
    const h2 = (2 * n.step) / S;
    for (let b = 0; b < M; b++) for (let a = 0; a < M; a++) {
      const o = (b + 1) * A + (a + 1), v = (b * M + a) * 3;
      const x = n.x0 + (i + a / S) * n.step, z = n.z0 + (j + b / S) * n.step, y = Y[o], wt = w[o];
      k.pos[v] = x; k.pos[v + 1] = y; k.pos[v + 2] = z;
      // normal do retalho (diferenças centrais) misturada com a da malha grossa na borda
      let nx = -(Y[o + 1] - Y[o - 1]) / h2, ny = 1, nz = -(Y[o + A] - Y[o - A]) / h2;
      let l = Math.hypot(nx, ny, nz);
      nx = (nx / l) * wt + k.cn[v] * (1 - wt); ny = (ny / l) * wt + k.cn[v + 1] * (1 - wt); nz = (nz / l) * wt + k.cn[v + 2] * (1 - wt);
      l = Math.hypot(nx, ny, nz) || 1;
      k.nrm[v] = nx / l; k.nrm[v + 1] = ny / l; k.nrm[v + 2] = nz / l;
      this.host.shade(x, z, y, Math.hypot(nx, nz) / Math.max(0.05, ny), this.c);
      k.col[v] = this.c.r * wt + k.cc[v] * (1 - wt);
      k.col[v + 1] = this.c.g * wt + k.cc[v + 1] * (1 - wt);
      k.col[v + 2] = this.c.b * wt + k.cc[v + 2] * (1 - wt);
    }
  }

  /** Junta os retalhos de um bloco numa malha só. */
  private buildBlock(key: number) {
    const n = this.host.near!, segs = n.segs, S = this.sub, M = S + 1, per = M * M;
    const bi = Math.floor(key / 4096), bj = key % 4096;
    const list: CellCache[] = [];
    for (let i = bi * CH; i < Math.min(segs, bi * CH + CH); i++) for (let j = bj * CH; j < Math.min(segs, bj * CH + CH); j++) {
      const k = this.patched.has(i * segs + j) ? this.cache.get(i * segs + j) : undefined;
      if (k) list.push(k);
    }
    const old = this.chunks.get(key);
    if (old) { old.parent?.remove(old); old.geometry.dispose(); this.chunks.delete(key); }
    if (!list.length) return;
    const pos = new Float32Array(list.length * per * 3), nrm = new Float32Array(pos.length), col = new Float32Array(pos.length);
    const idx = new Uint32Array(list.length * this.quadIdx.length);
    list.forEach((k, m) => {
      pos.set(k.pos, m * per * 3); nrm.set(k.nrm, m * per * 3); col.set(k.col, m * per * 3);
      const base = m * per, off = m * this.quadIdx.length;
      for (let q = 0; q < this.quadIdx.length; q++) idx[off + q] = this.quadIdx[q] + base;
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.computeBoundingSphere();
    const mesh = new THREE.Mesh(geo, this.host.material);
    mesh.receiveShadow = true;
    mesh.castShadow = true;
    this.host.group.add(mesh);
    this.chunks.set(key, mesh);
  }
}
