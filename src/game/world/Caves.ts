import * as THREE from 'three';
import type { PlanetDef } from './planets';
import { occAttribute } from './caveLight';
import { smoothShade, withDetail } from './groundDetail';

/**
 * Cavernas dos planetas. Cada caverna é um vão escavado embaixo de um morro de
 * rocha: o chão desce (`depth`), o teto fica `room` metros acima dele e os dois
 * se encontram nas paredes, fechando a caverna. Por cima, o morro (`hill`) cobre
 * tudo, menos a boca: um túnel em rampa que sai para fora do morro.
 *
 * Tudo vem de formas simples (salas elípticas e túneis) e de uma semente, então
 * quem hospeda e o convidado montam as mesmas cavernas.
 */
export interface CaveShape {
  /** Sala (elipse) ou túnel (segmento). */
  room: boolean;
  /** Sala: centro. Túnel: início. */
  ax: number; az: number;
  /** Sala: raios. Túnel: fim. */
  bx: number; bz: number;
  /** Sala: rotação da elipse. */
  rot: number;
  /** Túnel: meia-largura. */
  w: number;
  /** Profundidade do chão abaixo do relevo e vão livre, no início e no fim do túnel. */
  d0: number; d1: number; h0: number; h1: number;
  /** Tem morro de rocha por cima (a boca não tem). */
  hill: boolean;
}

export interface CaveRoom { x: number; z: number; r: number; depth: number; height: number }

export interface Cave {
  id: number;
  shapes: CaveShape[];
  rooms: CaveRoom[];
  /** Fora do morro, no começo da rampa. */
  mouth: { x: number; z: number };
  /** Altura do morro sobre o relevo. */
  hill: number;
  /** Caixa que contém a caverna e o morro (mundo). */
  x0: number; z0: number; x1: number; z1: number;
  /** Escuridão (1 = luz do dia) numa grade, preenchida ao montar a malha. */
  grid: { x0: number; z0: number; step: number; nx: number; occ: Float32Array } | null;
}

export interface CaveSample { cave: Cave; m: number; depth: number; room: number; hm: number }

const ss = (x: number, a: number, b: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** Quanto do `depth` o chão desce (chega ao fundo logo depois da parede). */
export const floorK = (m: number) => ss(m, 0, 0.5);
/** Quanto do vão (`room`) existe acima do chão (fecha nas paredes). */
export const ceilK = (m: number) => Math.pow(ss(m, 0, 0.7), 0.6);
/** Margem do morro além da parede (m). */
const HILL_MARGIN = 9;

function rng(seed: number) {
  let s = (seed ^ 0x5bd1e995) >>> 0 || 1;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** Quem monta as malhas: relevo, chão final e cores do chão do planeta. */
export interface CaveHost {
  planet: PlanetDef;
  /** Relevo sem caverna. */
  base(x: number, z: number): number;
  /** Altura da malha principal do terreno (para costurar a borda). */
  coarse(x: number, z: number): number;
  noise(x: number, z: number): number;
  groundColor(x: number, z: number, y: number, slope: number, out: THREE.Color): THREE.Color;
}

/** Cores das cavernas por planeta: chão, parede, brilho dos cristais. */
const CAVE_COLORS: Record<string, { floor: number; wall: number; glow: number; glow2: number; rock: number }> = {
  cinza: { floor: 0x55585f, wall: 0x3f4248, glow: 0x7fd8ff, glow2: 0xb6a7ff, rock: 0x6b6e75 },
  hydra: { floor: 0x9fcde6, wall: 0x6fb2d8, glow: 0x6ad1ff, glow2: 0xbff3ff, rock: 0xd6ecf7 },
  vesper: { floor: 0x2b2238, wall: 0x3a2650, glow: 0xff6ae6, glow2: 0x3fffd8, rock: 0x3d2a5a },
};

export class CaveSystem {
  caves: Cave[] = [];

  constructor(private noise: (x: number, z: number) => number) {}

  /** Monta o desenho das cavernas em volta da origem (longe do ponto de pouso). */
  layout(p: PlanetDef, seed: number, ox: number, oz: number) {
    const R = rng(seed * 31 + 7);
    const want = p.id === 'cinza' ? 5 : 4;
    this.caves = [];
    for (let tries = 0; this.caves.length < want && tries < 120; tries++) {
      // a primeira fica logo ali (a boca a uns 80 m do pouso, à vista); as outras mais longe
      const ang = R() * Math.PI * 2, dist = this.caves.length === 0 ? 122 + R() * 18 : 140 + R() * 170;
      const cx = ox + Math.cos(ang) * dist, cz = oz + Math.sin(ang) * dist;
      if (this.caves.some((c) => Math.hypot((c.x0 + c.x1) / 2 - cx, (c.z0 + c.z1) / 2 - cz) < 165)) continue;
      this.caves.push(this.makeCave(this.caves.length, cx, cz, ox, oz, R));
    }
  }

  private makeCave(id: number, cx: number, cz: number, ox: number, oz: number, R: () => number): Cave {
    const shapes: CaveShape[] = [];
    const rooms: CaveRoom[] = [];
    const room = (x: number, z: number, r: number, depth: number, height: number) => {
      const ratio = 0.78 + R() * 0.22;
      shapes.push({ room: true, ax: x, az: z, bx: r, bz: r * ratio, rot: R() * Math.PI, w: 0, d0: depth, d1: depth, h0: height, h1: height, hill: true });
      rooms.push({ x, z, r: r * ratio, depth, height });
    };
    const tunnel = (ax: number, az: number, bx: number, bz: number, w: number, d0: number, d1: number, h0: number, h1: number, hill: boolean) =>
      shapes.push({ room: false, ax, az, bx, bz, rot: 0, w, d0, d1, h0, h1, hill });

    // boca virada para o ponto de pouso (dá para ver a entrada de lá)
    const toPad = Math.atan2(oz - cz, ox - cx) + (R() - 0.5) * (id === 0 ? 0.3 : 1.1);
    const r1 = 15 + R() * 6, d1 = 9 + R() * 3, h1 = 8.5 + R() * 3;
    room(cx, cz, r1, d1, h1);
    // segunda sala, mais funda, do outro lado da boca
    const a2 = toPad + Math.PI + (R() - 0.5) * 1.6;
    const r2 = 10 + R() * 5, d2 = d1 + 2 + R() * 2, h2 = 7.5 + R() * 2;
    const g2 = r1 + r2 + 9 + R() * 7;
    const x2 = cx + Math.cos(a2) * g2, z2 = cz + Math.sin(a2) * g2;
    room(x2, z2, r2, d2, h2);
    tunnel(cx, cz, x2, z2, 4.3, d1, d2, 6.5, 6.5, true);
    // às vezes uma terceira sala
    if (R() < 0.6) {
      const a3 = a2 + (R() < 0.5 ? 1 : -1) * (0.9 + R() * 0.7);
      const r3 = 9 + R() * 4, d3 = d2 + 1 + R() * 2, h3 = 7 + R() * 2;
      const g3 = r2 + r3 + 8 + R() * 6;
      const x3 = x2 + Math.cos(a3) * g3, z3 = z2 + Math.sin(a3) * g3;
      room(x3, z3, r3, d3, h3);
      tunnel(x2, z2, x3, z3, 4, d2, d3, 6.2, 6.2, true);
    }
    // boca: rampa do meio da primeira sala até fora do morro
    const len = r1 + HILL_MARGIN + 15;
    const ux = Math.cos(toPad), uz = Math.sin(toPad);
    const mx = cx + ux * len, mz = cz + uz * len;
    tunnel(cx + ux * r1 * 0.45, cz + uz * r1 * 0.45, mx, mz, 3.9, d1, 0, h1, 6.2, false);
    const hill = Math.max(...rooms.map((r) => r.height - r.depth)) + 9 + R() * 6;
    // caixa
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (const s of shapes) {
      const pad = (s.room ? Math.max(s.bx, s.bz) : s.w) + HILL_MARGIN + 4;
      const xs = s.room ? [s.ax] : [s.ax, s.bx], zs = s.room ? [s.az] : [s.az, s.bz];
      x0 = Math.min(x0, ...xs.map((v) => v - pad)); x1 = Math.max(x1, ...xs.map((v) => v + pad));
      z0 = Math.min(z0, ...zs.map((v) => v - pad)); z1 = Math.max(z1, ...zs.map((v) => v + pad));
    }
    return { id, shapes, rooms, mouth: { x: mx, z: mz }, hill, x0, z0, x1, z1, grid: null };
  }

  /** Amostra da caverna em (x, z), ou null fora de todas. */
  at(x: number, z: number): CaveSample | null {
    for (const c of this.caves) if (x >= c.x0 && x <= c.x1 && z >= c.z0 && z <= c.z1) return this.sample(c, x, z);
    return null;
  }

  sample(c: Cave, x: number, z: number): CaveSample {
    let mMax = 0, ws = 0, ds = 0, hs = 0, hm = 0;
    // paredes irregulares
    const wob = 1 + 0.11 * this.noise(x / 7 + 31, z / 7 - 17);
    for (const s of c.shapes) {
      let dn: number, d: number, h: number, scale: number;
      if (s.room) {
        const dx = x - s.ax, dz = z - s.az;
        const co = Math.cos(s.rot), si = Math.sin(s.rot);
        const u = (dx * co + dz * si) / s.bx, v = (-dx * si + dz * co) / s.bz;
        dn = Math.sqrt(u * u + v * v);
        d = s.d0; h = s.h0; scale = Math.min(s.bx, s.bz);
      } else {
        const ex = s.bx - s.ax, ez = s.bz - s.az;
        const k = Math.min(1, Math.max(0, ((x - s.ax) * ex + (z - s.az) * ez) / (ex * ex + ez * ez)));
        dn = Math.hypot(s.ax + ex * k - x, s.az + ez * k - z) / s.w;
        d = s.d0 + (s.d1 - s.d0) * k; h = s.h0 + (s.h1 - s.h0) * k; scale = s.w;
      }
      dn *= wob;
      if (s.hill) hm = Math.max(hm, 1 - ss((dn - 1) * scale, -2, HILL_MARGIN));
      const t = 1 - ss(dn, 0.5, 1);
      if (t <= 0) continue;
      const w = t * t * t + 1e-4;
      ws += w; ds += w * d; hs += w * h;
      if (t > mMax) mMax = t;
    }
    return { cave: c, m: mMax, depth: ws ? ds / ws : 0, room: ws ? hs / ws : 0, hm };
  }

  /** Topo do morro (y do mundo) sobre o relevo `base`. */
  hillTop(c: Cave, x: number, z: number, base: number, hm: number) {
    if (hm <= 0.001) return base - 0.4;
    const bump = this.noise(x / 9 + 70, z / 9 - 40);
    return base + c.hill * ss(hm, 0, 1) * (0.8 + 0.25 * bump) + 1.6 * hm * this.noise(x / 3.5 + 11, z / 3.5 + 5) - 0.4 * (1 - ss(hm, 0, 0.15));
  }

  /** Escuridão (1 = dia) dentro do vão, interpolada da grade. */
  occ(c: Cave, x: number, z: number) {
    const g = c.grid;
    if (!g) return 1;
    const fx = (x - g.x0) / g.step, fz = (z - g.z0) / g.step;
    const nz = g.occ.length / (g.nx + 1) - 1;
    const i = Math.min(g.nx - 1, Math.max(0, Math.floor(fx))), j = Math.min(nz - 1, Math.max(0, Math.floor(fz)));
    const tx = Math.min(1, Math.max(0, fx - i)), tz = Math.min(1, Math.max(0, fz - j));
    const W = g.nx + 1;
    const a = g.occ[j * W + i], b = g.occ[j * W + i + 1], cc = g.occ[(j + 1) * W + i], d = g.occ[(j + 1) * W + i + 1];
    return (a * (1 - tx) + b * tx) * (1 - tz) + (cc * (1 - tx) + d * tx) * tz;
  }

  /**
   * Malhas de uma caverna: chão fino (no lugar da malha principal dentro da caixa
   * `rect`, alinhada à grade dela), rocha (topo do morro e teto) e decoração.
   */
  build(c: Cave, host: CaveHost, rect: { x0: number; z0: number; x1: number; z1: number; coarse: number }): THREE.Group {
    const group = new THREE.Group();
    const p = host.planet;
    const col = CAVE_COLORS[p.id] ?? CAVE_COLORS.cinza;
    const step = rect.coarse / 2;
    const nx = Math.round((rect.x1 - rect.x0) / step), nz = Math.round((rect.z1 - rect.z0) / step);
    const W = nx + 1, N = W * (nz + 1);
    const F = new Float32Array(N), C = new Float32Array(N), T = new Float32Array(N), M = new Float32Array(N), HM = new Float32Array(N);
    const covered = new Uint8Array(N), air = new Uint8Array(N);
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
      const k = j * W + i;
      const x = rect.x0 + i * step, z = rect.z0 + j * step;
      const base = host.base(x, z);
      const s = this.sample(c, x, z);
      let f = base - s.depth * floorK(s.m);
      // borda: costura com a malha principal (interpola entre os vértices grossos)
      if (i === 0 || j === 0 || i === nx || j === nz) {
        const along = i === 0 || i === nx ? z : x;
        const o = i === 0 || i === nx ? rect.z0 : rect.x0;
        const q = Math.floor((along - o) / rect.coarse + 1e-6) * rect.coarse + o;
        const t = (along - q) / rect.coarse;
        const h0 = i === 0 || i === nx ? host.coarse(x, q) : host.coarse(q, z);
        const h1 = t > 1e-6 ? (i === 0 || i === nx ? host.coarse(x, q + rect.coarse) : host.coarse(q + rect.coarse, z)) : h0;
        f = h0 + (h1 - h0) * t;
      }
      F[k] = f;
      C[k] = f + s.room * ceilK(s.m);
      T[k] = this.hillTop(c, x, z, base, s.hm);
      M[k] = s.m;
      HM[k] = s.hm;
      air[k] = s.m > 0.02 ? 1 : 0;
      covered[k] = s.hm > 0.001 && C[k] < T[k] - 0.01 ? 1 : 0;
    }
    // escuridão: distância (só pelo ar) até o ar livre da boca
    const dist = new Float32Array(N).fill(1e9);
    for (let k = 0; k < N; k++) if (air[k] && !covered[k]) dist[k] = 0;
    const D1 = step, D2 = step * Math.SQRT2;
    for (let pass = 0; pass < 4; pass++) {
      for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
        const k = j * W + i;
        if (!air[k]) continue;
        let d = dist[k];
        if (i > 0 && air[k - 1]) d = Math.min(d, dist[k - 1] + D1);
        if (j > 0 && air[k - W]) d = Math.min(d, dist[k - W] + D1);
        if (i > 0 && j > 0 && air[k - W - 1]) d = Math.min(d, dist[k - W - 1] + D2);
        if (i < nx && j > 0 && air[k - W + 1]) d = Math.min(d, dist[k - W + 1] + D2);
        dist[k] = d;
      }
      for (let j = nz; j >= 0; j--) for (let i = nx; i >= 0; i--) {
        const k = j * W + i;
        if (!air[k]) continue;
        let d = dist[k];
        if (i < nx && air[k + 1]) d = Math.min(d, dist[k + 1] + D1);
        if (j < nz && air[k + W]) d = Math.min(d, dist[k + W] + D1);
        if (i < nx && j < nz && air[k + W + 1]) d = Math.min(d, dist[k + W + 1] + D2);
        if (i > 0 && j < nz && air[k + W - 1]) d = Math.min(d, dist[k + W - 1] + D2);
        dist[k] = d;
      }
    }
    const occ = new Float32Array(N).fill(1);
    for (let k = 0; k < N; k++) if (air[k] && covered[k]) occ[k] = 0.85 * Math.exp(-dist[k] / 6.5);
    // parede (fora do ar, mas encostada nele): a escuridão do ar vizinho
    const wall = new Float32Array(occ);
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
      const k = j * W + i;
      if (air[k] || !covered[k] && HM[k] <= 0.001) continue;
      let best = -1;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        const ii = i + di, jj = j + dj;
        if (ii < 0 || jj < 0 || ii > nx || jj > nz) continue;
        const kk = jj * W + ii;
        if (air[kk]) best = Math.max(best, occ[kk]);
      }
      if (best >= 0) wall[k] = best;
    }
    c.grid = { x0: rect.x0, z0: rect.z0, step, nx, occ: wall };

    // ── malhas ──
    const fl = new Mesher(), rk = new Mesher();
    const tmp = new THREE.Color(), cA = new THREE.Color(), cB = new THREE.Color();
    const caveFloor = new THREE.Color(col.floor), caveWall = new THREE.Color(col.wall), rockCol = new THREE.Color(col.rock);
    const P = (i: number, j: number) => [rect.x0 + i * step, rect.z0 + j * step] as const;
    const rockCell = new Uint8Array(nx * nz);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const a = j * W + i, b = (j + 1) * W + i, cc = (j + 1) * W + i + 1, d = j * W + i + 1;
      const [x0, z0] = P(i, j), [x1, z1] = P(i + 1, j + 1);
      const cm = Math.max(M[a], M[b], M[cc], M[d]);
      const allRock = [a, b, cc, d].every((k) => HM[k] > 0.25 && M[k] < 0.002);
      // chão (esconde o que fica embaixo do morro e fora do vão)
      if (!allRock) {
        const tri = (k0: number, k1: number, k2: number, xs: number[], zs: number[]) => {
          const ys = [F[k0], F[k1], F[k2]];
          const cxm = (xs[0] + xs[1] + xs[2]) / 3, czm = (zs[0] + zs[1] + zs[2]) / 3, cy = (ys[0] + ys[1] + ys[2]) / 3;
          const slope = triSlope(xs, ys, zs);
          const mm = (M[k0] + M[k1] + M[k2]) / 3;
          host.groundColor(cxm, czm, cy, slope, cA);
          if (mm > 0.01) {
            cB.copy(caveFloor).lerp(caveWall, Math.min(1, slope * 0.8)).offsetHSL(0, 0, this.noise(cxm / 3 + 9, czm / 3) * 0.04);
            cA.lerp(cB, Math.min(1, mm * 3));
          }
          fl.tri(xs, ys, zs, cA, [occAtNode(wall, k0), occAtNode(wall, k1), occAtNode(wall, k2)]);
        };
        tri(a, b, d, [x0, x0, x1], [z0, z1, z0]);
        tri(b, cc, d, [x0, x1, x1], [z1, z1, z0]);
      }
      // rocha só onde os quatro cantos estão embaixo dela (nada de laje sobre a rampa aberta)
      const rockAll = [a, b, cc, d].every((k) => covered[k] || (HM[k] > 0.001 && !air[k]));
      if (!rockAll) continue;
      rockCell[j * nx + i] = 1;
      // topo do morro
      const topTri = (k0: number, k1: number, k2: number, xs: number[], zs: number[]) => {
        const ys = [T[k0], T[k1], T[k2]];
        const slope = triSlope(xs, ys, zs);
        const cxm = (xs[0] + xs[1] + xs[2]) / 3, czm = (zs[0] + zs[1] + zs[2]) / 3;
        host.groundColor(cxm, czm, (ys[0] + ys[1] + ys[2]) / 3, slope, cA);
        tmp.copy(rockCol).offsetHSL(0, 0, this.noise(cxm / 4, czm / 4 + 3) * 0.05);
        cA.lerp(tmp, Math.min(1, 0.25 + slope * 0.7));
        rk.tri(xs, ys, zs, cA, [1, 1, 1]);
      };
      topTri(a, b, d, [x0, x0, x1], [z0, z1, z0]);
      topTri(b, cc, d, [x0, x1, x1], [z1, z1, z0]);
      // teto (virado para baixo), só onde há vão
      if (cm > 0.002) {
        const cy = (k: number) => Math.min(C[k], T[k]);
        const ceilTri = (k0: number, k1: number, k2: number, xs: number[], zs: number[]) => {
          const ys = [cy(k0), cy(k1), cy(k2)];
          const cxm = (xs[0] + xs[1] + xs[2]) / 3, czm = (zs[0] + zs[1] + zs[2]) / 3;
          cA.copy(caveWall).lerp(rockCol, 0.25 + 0.25 * this.noise(cxm / 5 + 2, czm / 5 - 8)).offsetHSL(0, 0, this.noise(cxm / 2.5, czm / 2.5 + 40) * 0.05);
          rk.tri(xs, ys, zs, cA, [occAtNode(wall, k0), occAtNode(wall, k1), occAtNode(wall, k2)]);
        };
        // ordem invertida: a face olha para baixo
        ceilTri(a, d, b, [x0, x1, x0], [z0, z0, z1]);
        ceilTri(b, d, cc, [x0, x1, x1], [z1, z0, z1]);
      }
    }
    // borda da rocha (a boca): uma face de pé entre o topo e o teto, para a rocha ter espessura
    const edge = (k0: number, k1: number, x0: number, z0: number, x1: number, z1: number) => {
      const c0 = Math.min(C[k0], T[k0]), c1 = Math.min(C[k1], T[k1]);
      if (T[k0] - c0 < 0.05 && T[k1] - c1 < 0.05) return;
      cA.copy(caveWall).lerp(rockCol, 0.35);
      const o0 = wall[k0], o1 = wall[k1];
      rk.tri([x0, x1, x0], [T[k0], T[k1], c0], [z0, z1, z0], cA, [Math.max(o0, 0.5), Math.max(o1, 0.5), o0]);
      rk.tri([x1, x1, x0], [T[k1], c1, c0], [z1, z1, z0], cA, [Math.max(o1, 0.5), o1, o0]);
    };
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      if (!rockCell[j * nx + i]) continue;
      const [x0, z0] = P(i, j), [x1, z1] = P(i + 1, j + 1);
      const has = (ii: number, jj: number) => ii >= 0 && jj >= 0 && ii < nx && jj < nz && rockCell[jj * nx + ii] === 1;
      if (!has(i - 1, j)) edge(j * W + i, (j + 1) * W + i, x0, z0, x0, z1);
      if (!has(i + 1, j)) edge(j * W + i + 1, (j + 1) * W + i + 1, x1, z0, x1, z1);
      if (!has(i, j - 1)) edge(j * W + i, j * W + i + 1, x0, z0, x1, z0);
      if (!has(i, j + 1)) edge((j + 1) * W + i, (j + 1) * W + i + 1, x0, z1, x1, z1);
    }
    const ice = p.id === 'hydra';
    // mesmo detalhe e sombreamento suave do chão de fora (sem costura na borda da caixa)
    const floorMat = withDetail(occAttribute(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: ice ? 0.35 : 0.92, metalness: 0 })), p.id);
    const rockMat = withDetail(occAttribute(new THREE.MeshStandardMaterial({
      vertexColors: true, roughness: ice ? 0.25 : 0.95, metalness: 0,
      emissive: ice ? 0x1d4a66 : 0x000000, emissiveIntensity: ice ? 0.35 : 0, side: THREE.DoubleSide,
    })), p.id);
    const floor = fl.mesh(floorMat), rock = rk.mesh(rockMat);
    floor.receiveShadow = rock.receiveShadow = rock.castShadow = true;
    group.add(floor, rock);
    this.decorate(c, group, col, F, C, M, wall, rect.x0, rect.z0, step, nx, nz, p);
    this.markMouth(c, group, col, host);
    return group;
  }

  /**
   * Cristais grandes que brilham dos dois lados da boca: dá para ver a entrada
   * de longe, mesmo na neblina.
   */
  private markMouth(c: Cave, group: THREE.Group, col: (typeof CAVE_COLORS)[string], host: CaveHost) {
    const R = rng(c.id * 313 + 11);
    const room = c.rooms[0];
    const ux = c.mouth.x - room.x, uz = c.mouth.z - room.z, ul = Math.hypot(ux, uz) || 1;
    const dx = ux / ul, dz = uz / ul, px = -dz, pz = dx;
    const mats: THREE.Matrix4[] = [];
    const q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3();
    for (const side of [-1, 1]) for (let n = 0; n < 4; n++) {
      const back = 1 + R() * 3, off = 5 + R() * 2.5;
      const x = c.mouth.x - dx * back + px * side * off, z = c.mouth.z - dz * back + pz * side * off;
      const y = host.coarse(x, z);
      e.set((R() - 0.5) * 0.7, R() * 6.3, side * (0.15 + R() * 0.35)); q.setFromEuler(e);
      const s = 0.7 + R() * 0.9;
      mats.push(new THREE.Matrix4().compose(v.set(x, y - 0.3, z), q, sc.set(s, s * (2.2 + R() * 1.6), s)));
    }
    const geo = new THREE.OctahedronGeometry(0.5, 0);
    geo.scale(0.6, 1, 0.6);
    geo.translate(0, 0.45, 0);
    geo.setAttribute('occ', new THREE.InstancedBufferAttribute(new Float32Array(mats.length).fill(1), 1));
    const mat = occAttribute(new THREE.MeshStandardMaterial({ color: 0x101018, emissive: col.glow, emissiveIntensity: 2.6, flatShading: true, roughness: 0.3 }));
    const inst = new THREE.InstancedMesh(geo, mat, mats.length);
    mats.forEach((m, i) => inst.setMatrixAt(i, m));
    group.add(inst);
  }

  /** Estalactites, estalagmites e cristais que brilham no escuro. */
  private decorate(c: Cave, group: THREE.Group, col: (typeof CAVE_COLORS)[string], F: Float32Array, C: Float32Array, M: Float32Array, occ: Float32Array,
    x0: number, z0: number, step: number, nx: number, nz: number, p: PlanetDef) {
    const W = nx + 1;
    const R = rng(c.id * 977 + Math.round(x0 * 13 + z0 * 7));
    const hang: THREE.Matrix4[] = [], hangO: number[] = [], up: THREE.Matrix4[] = [], upO: number[] = [];
    const gem: THREE.Matrix4[] = [], gemO: number[] = [], gem2: THREE.Matrix4[] = [], gem2O: number[] = [];
    const q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3();
    const every = Math.max(1, Math.round(2.6 / step));
    for (let j = 1; j < nz; j += every) for (let i = 1; i < nx; i += every) {
      const k = j * W + i;
      const m = M[k];
      if (m < 0.15) continue;
      const x = x0 + (i + R() - 0.5) * step, z = z0 + (j + R() - 0.5) * step;
      const room = C[k] - F[k];
      if (occ[k] > 0.9) continue; // fora da rocha (rampa aberta)
      if (room < 3.5) continue; // perto da parede o teto é baixo: nada de pontas atravessando a rocha
      if (m > 0.55 && R() < 0.45) {
        const len = 0.8 + R() * Math.min(2.8, room * 0.28);
        e.set((R() - 0.5) * 0.2, R() * 6.3, (R() - 0.5) * 0.2); q.setFromEuler(e);
        hang.push(new THREE.Matrix4().compose(v.set(x, C[k] + 0.35, z), q, sc.set(0.35 + R() * 0.5, len, 0.35 + R() * 0.5)));
        hangO.push(occ[k]);
      } else if (m < 0.5 && R() < 0.5) {
        const len = Math.min(0.7 + R() * 2.2, room * 0.45);
        e.set((R() - 0.5) * 0.3, R() * 6.3, (R() - 0.5) * 0.3); q.setFromEuler(e);
        up.push(new THREE.Matrix4().compose(v.set(x, F[k] - 0.2, z), q, sc.set(0.4 + R() * 0.6, len, 0.4 + R() * 0.6)));
        upO.push(occ[k]);
      }
      if (m > 0.2 && m < 0.7 && R() < 0.1) {
        // um tufo de cristais (três pedras afiadas)
        const list = R() < 0.6 ? gem : gem2, lo = list === gem ? gemO : gem2O;
        for (let n = 0; n < 3; n++) {
          e.set((R() - 0.5) * 0.9, R() * 6.3, (R() - 0.5) * 0.9); q.setFromEuler(e);
          const s = 0.25 + R() * 0.45;
          list.push(new THREE.Matrix4().compose(v.set(x + (R() - 0.5) * 1.2, F[k] + s * 0.4, z + (R() - 0.5) * 1.2), q, sc.set(s, s * (1.6 + R()), s)));
          lo.push(occ[k]);
        }
      }
    }
    const ice = p.id === 'hydra';
    const stone = occAttribute(new THREE.MeshStandardMaterial({
      color: ice ? 0xcdeeff : col.wall, flatShading: true, roughness: ice ? 0.15 : 0.9,
      emissive: ice ? 0x2a6a9a : 0x000000, emissiveIntensity: ice ? 0.45 : 0, transparent: ice, opacity: ice ? 0.88 : 1,
    }));
    const drip = new THREE.ConeGeometry(1, 1, 6);
    drip.rotateX(Math.PI);
    drip.translate(0, -0.5, 0);
    const spike = new THREE.ConeGeometry(1, 1, 6);
    spike.translate(0, 0.5, 0);
    const gemGeo = new THREE.OctahedronGeometry(0.5, 0);
    gemGeo.scale(0.6, 1, 0.6);
    const glowMat = (c: number) => occAttribute(new THREE.MeshStandardMaterial({ color: 0x101018, emissive: c, emissiveIntensity: 2.2, flatShading: true, roughness: 0.3 }));
    const add = (geo: THREE.BufferGeometry, mat: THREE.Material, mats: THREE.Matrix4[], occs: number[]) => {
      if (!mats.length) return;
      const g = geo.clone();
      g.setAttribute('occ', new THREE.InstancedBufferAttribute(new Float32Array(occs), 1));
      const inst = new THREE.InstancedMesh(g, mat, mats.length);
      mats.forEach((mm, i) => inst.setMatrixAt(i, mm));
      inst.frustumCulled = false;
      group.add(inst);
    };
    add(drip, stone, hang, hangO);
    add(spike, stone, up, upO);
    add(gemGeo, glowMat(col.glow), gem, gemO);
    add(gemGeo, glowMat(col.glow2), gem2, gem2O);
  }
}

const occAtNode = (occ: Float32Array, k: number) => occ[k];

/** Inclinação (tangente) de um triângulo. */
function triSlope(xs: number[], ys: number[], zs: number[]) {
  const ux = xs[1] - xs[0], uy = ys[1] - ys[0], uz = zs[1] - zs[0];
  const vx = xs[2] - xs[0], vy = ys[2] - ys[0], vz = zs[2] - zs[0];
  const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  return Math.hypot(nx, nz) / Math.max(1e-6, Math.abs(ny));
}

/** Junta triângulos soltos (cor por face, escuridão por vértice). */
class Mesher {
  private pos: number[] = [];
  private col: number[] = [];
  private occ: number[] = [];
  tri(xs: number[], ys: number[], zs: number[], c: THREE.Color, o: number[]) {
    for (let n = 0; n < 3; n++) { this.pos.push(xs[n], ys[n], zs[n]); this.col.push(c.r, c.g, c.b); this.occ.push(o[n]); }
  }
  mesh(mat: THREE.Material) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    geo.setAttribute('occ', new THREE.Float32BufferAttribute(this.occ, 1));
    smoothShade(geo, 50);
    return new THREE.Mesh(geo, mat);
  }
}
