import * as THREE from 'three';
import { mulberry } from './relicKit';
import { config } from '../core/Settings';
import { bodyRadius, wormLength, type WormLook } from './deathWorm';

/**
 * Minhoca de escamas (as duas menores e a gigante de Cinza), modelada a partir do vídeo que
 * o usuário mandou como referência (verme de deserto): só código, nas cores que
 * a minhoca já tinha.
 *  - Corpo: centenas de escamas em forma de escudo, em fileiras alternadas que se
 *    sobrepõem como telhas (coladas na barriga, eriçadas nas costas), sobre um
 *    tubo escuro. Cada escama segue inteira o osso dela: na curva elas abrem e
 *    fecham em vez de esticar.
 *  - Cabeça: duas voltas de placas grandes de couro com a ponta redonda, uma
 *    por cima da outra; dentro, fileiras de dentes finos e, garganta abaixo,
 *    cristas em espiral cobertas de cerdas.
 *  - A boca é uma malha só: abrir, torcer a garganta e a onda na borda são
 *    morphs (`MORPHS`), então a cabeça inteira custa 3 desenhos.
 */
export interface ScaleWormGeo {
  body: THREE.BufferGeometry;
  pores: THREE.BufferGeometry;
  plates: THREE.BufferGeometry;
  mouth: THREE.BufferGeometry;
  gullet: THREE.BufferGeometry;
  /** Só na gigante: o V vermelho em cima da cabeça. */
  mark: THREE.BufferGeometry | null;
}
/** Ordem dos morphs da cabeça: fechar, onda da borda (cos/sen) e torcer a garganta. */
export const MORPHS = { close: 0, waveA: 1, waveB: 2, twist: 3 } as const;

interface Detail {
  /** Escamas em volta, passo das fileiras (× raio), pontos de través e ao longo de cada uma. */
  around: number; pitch: number; cols: number; rows: number; rim: boolean;
  teeth: number; toothRows: number; blades: number; funnel: number; tex: number;
}
const DETAIL: Record<string, Detail> = {
  alta: { around: 14, pitch: 0.5, cols: 4, rows: 4, rim: true, teeth: 66, toothRows: 5, blades: 1300, funnel: 112, tex: 1024 },
  media: { around: 14, pitch: 0.5, cols: 2, rows: 4, rim: true, teeth: 52, toothRows: 4, blades: 750, funnel: 84, tex: 1024 },
  baixa: { around: 12, pitch: 0.58, cols: 2, rows: 3, rim: false, teeth: 34, toothRows: 3, blades: 260, funnel: 56, tex: 512 },
};

const ss = THREE.MathUtils.smoothstep;
const lerp = THREE.MathUtils.lerp;
const DUST = new THREE.Color(0x8d8478);
const TAU = Math.PI * 2;
/** Onde a cabeça emenda no corpo (× raio, atrás do osso 0). */
const NECK = 0.72;
const ARMS = 15;

/** Meia largura da escama ao longo dela (0 = raiz, 1 = ponta): escudo de ponta curta. */
const scaleW = (v: number) => (v < 0.5 ? 0.86 + 0.14 * (v / 0.5) : Math.pow(Math.max(0, 1 - ((v - 0.5) / 0.5) ** 2), 0.62));
/** Meia largura da placa da cabeça: quase reta, com a ponta redonda. */
const plateW = (v: number) => (v < 0.68 ? 0.8 + 0.2 * ss(v, 0, 0.6) : Math.sqrt(Math.max(0, 1 - ((v - 0.68) / 0.32) ** 2)));

/** Junta triângulos com posição, cor, uv e (no corpo) osso. */
class Builder {
  pos: number[] = []; col: number[] = []; uv: number[] = []; idx: number[] = []; si: number[] = []; sw: number[] = [];
  constructor(private L: WormLook, private skin: boolean) {}
  get n() { return this.pos.length / 3; }
  /** `s` = distância da cabeça que decide o osso. */
  vert(x: number, y: number, z: number, c: THREE.Color, u = 0.5, v = 0.5, s = -z) {
    this.pos.push(x, y, z); this.col.push(c.r, c.g, c.b); this.uv.push(u, v);
    if (this.skin) {
      const L = this.L, d = Math.max(0, s) / L.S;
      const b = Math.min(L.bones - 1, Math.floor(d)), t = b >= L.bones - 1 ? 0 : d - b;
      this.si.push(b, Math.min(L.bones - 1, b + 1), 0, 0); this.sw.push(1 - t, t, 0, 0);
    }
    return this.n - 1;
  }
  /** Faces para fora: os índices chegam no sentido (fundo → través). */
  tri(a: number, b: number, c: number) { this.idx.push(a, c, b); }
  quad(a: number, b: number, c: number, d: number) { this.idx.push(a, c, b, a, d, c); }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    if (this.skin) {
      g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.si, 4));
      g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.sw, 4));
    }
    g.setIndex(this.idx);
    g.computeVertexNormals();
    return g;
  }
}

/** Raio do corpo a `s` m da cabeça, com a cauda afinando até a ponta. */
function radiusAt(L: WormLook, s: number) {
  const t = s / wormLength(L);
  return bodyRadius(L, Math.max(0, s)) * (1 - 0.8 * ss(t, 0.82, 1)) * (0.95 + 0.05 * ss(s, 0, L.R * 2));
}
/** Barriga achatada como a da minhoca antiga; redonda na cabeça. */
const flat = (cos: number, s: number, R: number) => (cos < 0 ? lerp(1, 0.86, ss(s, 0, R * 2.5)) : 1);

/** Célula do atlas (u0, v0, u1, v1): 4 escamas à esquerda, 2 placas à direita. */
const scaleCell = (i: number): [number, number, number, number] => [(i % 2) * 0.25, (i >> 1) * 0.5, (i % 2) * 0.25 + 0.25, (i >> 1) * 0.5 + 0.5];

function bodyGeometry(L: WormLook, D: Detail) {
  const rand = mulberry(L.seed);
  const b = new Builder(L, true);
  const R = L.R, len = wormLength(L);
  const dorsal = new THREE.Color(L.dorsal), flank = new THREE.Color(L.flank), ventral = new THREE.Color(L.ventral);
  const c = new THREE.Color(), c2 = new THREE.Color();
  // tubo escuro por baixo das escamas
  const T = D.around;
  let prev = -1;
  for (let s = NECK * R * 0.9; s < len + 0.01; s += L.S * 0.5) {
    const r = radiusAt(L, s) * 0.95, base = b.n;
    for (let j = 0; j < T; j++) {
      const a = (j / T) * TAU, up = Math.cos(a);
      c.copy(flank).multiplyScalar(0.22);
      b.vert(Math.sin(a) * r * 1.04, up * r * flat(up, s, R), -s, c, 0.02, 0.02);
    }
    if (prev >= 0) for (let j = 0; j < T; j++) { const k = (j + 1) % T; b.quad(prev + j, base + j, base + k, prev + k); }
    prev = base;
  }
  const tip = b.vert(0, 0, -len - R * 0.35, c.copy(dorsal), 0.02, 0.02);
  for (let j = 0; j < T; j++) b.tri(prev + j, tip, prev + ((j + 1) % T));

  // escamas, da cabeça para a cauda (a ponta de cada fileira cobre a raiz da próxima)
  const nc = D.cols, nr = D.rows;
  let row = 0;
  for (let s = NECK * R * 0.82; s < len; row++) {
    const r0 = radiusAt(L, s), pitch = D.pitch * Math.max(r0, R * 0.2);
    const rowTone = 0.92 + rand() * 0.16;
    for (let j = 0; j < D.around; j++) {
      const th = ((j + (row % 2) * 0.5 + (rand() - 0.5) * 0.16) / D.around) * TAU;
      const up = Math.cos(th), top = ss(up, -0.35, 0.75);
      const size = 0.88 + rand() * 0.28;
      const long = pitch * (1.6 + 0.2 * top) * size;
      const half = (Math.PI / D.around) * (1.3 + 0.1 * top) * (0.94 + rand() * 0.14);
      const lift = r0 * lerp(0.06, 0.17 + rand() * 0.13, top * top);
      const arch = r0 * lerp(0.035, 0.085, top);
      const skew = (rand() - 0.5) * 0.3 * pitch;
      const tone = rowTone * (0.8 + rand() * 0.4);
      c.copy(ventral).multiplyScalar(0.92).lerp(flank, ss(up, -0.85, -0.25)).lerp(c2.copy(dorsal), ss(up, -0.15, 0.5));
      c.multiplyScalar(tone * 1.35).lerp(DUST, 0.3 * top * rand());
      const cell = scaleCell(Math.floor(rand() * 4));
      const mid = s + long * 0.35;
      const at = (u: number, v: number, sink: number): [number, number, number] => {
        const w = scaleW(v), a = th + u * w * half, cu = Math.cos(a), sv = s + v * long + u * skew;
        const r = radiusAt(L, sv) * 0.965 + lift * Math.pow(v, 1.35) + arch * (1 - u * u) * (1 - v * 0.4) + u * r0 * 0.018 - sink;
        return [Math.sin(a) * r * 1.04, cu * r * flat(cu, sv, R), -sv];
      };
      const put = (u: number, v: number, sink: number, k: number) => {
        const [x, y, z] = at(u, v, sink);
        const uu = lerp(cell[0], cell[2], 0.5 + u * 0.46), vv = lerp(cell[1], cell[3], 0.04 + v * 0.92);
        return b.vert(x, y, z, c2.copy(c).multiplyScalar(k), uu, vv, mid);
      };
      const base = b.n;
      for (let i = 0; i <= nr; i++) {
        const v = nr === 3 ? [0, 0.45, 0.8, 1][i] : [0, 0.35, 0.66, 0.88, 1][i];
        for (let k = 0; k <= nc; k++) put((k / nc) * 2 - 1, v, 0, lerp(0.24, 1.08, ss(v, 0.12, 0.8)));
      }
      const W = nc + 1;
      for (let i = 0; i < nr; i++) for (let k = 0; k < nc; k++) {
        const p = base + i * W + k;
        if (i === nr - 1) b.tri(p, p + W, p + 1); // a última fileira fecha na ponta
        else b.quad(p, p + W, p + W + 1, p + 1);
      }
      if (D.rim) {
        // espessura: uma aba do contorno para dentro, de um lado, pela ponta e do outro
        const th2 = r0 * 0.05, line: [number, number][] = [[-1, 0.35], [-1, 0.66], [-1, 0.88], [0, 1], [1, 0.88], [1, 0.66], [1, 0.35]];
        const e = b.n;
        for (const [u, v] of line) { put(u, v, 0, 1.15); put(u * 0.86, v * 0.97, th2, 0.45); }
        for (let i = 0; i < line.length - 1; i++) b.quad(e + i * 2, e + i * 2 + 1, e + i * 2 + 3, e + i * 2 + 2);
      }
    }
    s += pitch;
  }
  return b.build();
}

/** Poros de escuta: fendas acesas em escamas dos flancos (acendem quando ela ouve). */
function poreGeometry(L: WormLook) {
  const b = new Builder(L, true);
  const len = wormLength(L), white = new THREE.Color(1, 1, 1), n = 12;
  for (let s = L.R * 1.1, i = 0; s < len * 0.88; s += L.R * 0.95, i++) {
    for (const side of [-1, 1]) {
      const th = side * (1.42 + (i % 2) * 0.16), r = radiusAt(L, s) * 1.115;
      const ha = 0.019, hl = r * 0.085;
      const center = b.vert(Math.sin(th) * r * 1.04, Math.cos(th) * r, -s, white, 0, 0, s);
      for (let k = 0; k < n; k++) {
        const q = (k / n) * TAU, a = th + Math.sin(q) * ha, rr = r - 0.015 * L.R;
        b.vert(Math.sin(a) * rr * 1.04, Math.cos(a) * rr, -s - Math.cos(q) * hl, white, 0, 0, s);
      }
      for (let k = 0; k < n; k++) b.tri(center, center + 1 + k, center + 1 + ((k + 1) % n));
    }
  }
  return b.build();
}

// ------------------------------------------------------------------ cabeça

/** Perfil do funil da boca, da borda ao fundo: [raio, z] (× R). */
const FUNNEL: [number, number][] = [[1.0, 0.9], [1.03, 1.0], [1.01, 1.06], [0.97, 1.0], [0.9, 0.86], [0.8, 0.62], [0.68, 0.34], [0.55, 0.04], [0.42, -0.28], [0.3, -0.6], [0.2, -0.9]];
function funnelAt(q: number): [number, number] {
  const x = THREE.MathUtils.clamp(q, 0, 1) * (FUNNEL.length - 1), i = Math.min(FUNNEL.length - 2, Math.floor(x)), t = x - i;
  return [lerp(FUNNEL[i][0], FUNNEL[i + 1][0], t), lerp(FUNNEL[i][1], FUNNEL[i + 1][1], t)];
}
/** Torção das cristas da garganta e a crista (0..1) em um ângulo. */
const swirl = (q: number) => 1.7 * ss(q, 0.3, 1) * q;
const ridge = (a: number, q: number) => (0.5 + 0.5 * Math.cos(ARMS * (a - swirl(q)))) * ss(q, 0.36, 0.52);

function plateGeometry(L: WormLook, D: Detail) {
  const rand = mulberry(L.seed * 13 + 5);
  const b = new Builder(L, false);
  const R = L.R, c = new THREE.Color(), k2 = new THREE.Color();
  const dorsal = new THREE.Color(L.dorsal), flank = new THREE.Color(L.flank), flesh = new THREE.Color(0x4a2019);
  const low = D.tex < 1000;
  const vs = low ? [0, 0.4, 0.7, 0.9, 1] : [0, 0.22, 0.48, 0.7, 0.86, 0.96, 1];
  const nc = low ? 2 : 4;
  const tier = (count: number, z0: number, long: number, r0: number, r1: number, curl: number, over: number, off: number) => {
    for (let i = 0; i < count; i++) {
      const th = ((i + off + (rand() - 0.5) * 0.14) / count) * TAU, up = Math.cos(th);
      const half = (Math.PI / count) * over * (0.94 + rand() * 0.14);
      const len = long * (0.9 + rand() * 0.18), thick = R * 0.065;
      const cell = rand() < 0.5 ? 0 : 0.5, tone = 0.88 + rand() * 0.3, lean = (rand() - 0.5) * 0.05;
      c.copy(flank).lerp(dorsal, ss(up, -0.3, 0.6) * 0.75).multiplyScalar(tone * 1.4).lerp(DUST, 0.2 * ss(up, -0.1, 0.8));
      const put = (u: number, v: number, sink: number, col: THREE.Color, k: number) => {
        const a = th + u * plateW(v) * half + lean * v;
        // cada placa monta na vizinha: uma beirada por cima, a outra por baixo
        const r = lerp(r0, r1, Math.pow(v, 0.85)) * R + curl * R * v ** 5 + u * 0.07 * R + 0.03 * R * (1 - u * u) - sink;
        return b.vert(Math.sin(a) * r, Math.cos(a) * r, (z0 * R) + v * len * R, k2.copy(col).multiplyScalar(k), lerp(0.515, 0.985, v), cell + 0.25 + u * 0.23);
      };
      const W = nc + 1, grid = (sink: number, col: THREE.Color, flip: boolean) => {
        const base = b.n;
        for (const v of vs) for (let k = 0; k <= nc; k++) {
          const u = (k / nc) * 2 - 1;
          put(flip ? u * 0.95 : u, flip ? v * 0.985 : v, sink, col, flip ? lerp(0.35, 1, v) : lerp(0.5, 1, ss(v, 0, 0.35)));
        }
        for (let j = 0; j < vs.length - 1; j++) for (let k = 0; k < nc; k++) {
          const p = base + j * W + k, last = j === vs.length - 2;
          if (flip) { if (last) b.tri(p, p + W, p + 1); else b.quad(p, p + W, p + W + 1, p + 1); }
          else if (last) b.tri(p, p + 1, p + W);
          else b.quad(p, p + 1, p + W + 1, p + W);
        }
      };
      grid(0, c, false);
      grid(thick, flesh.clone().lerp(c, 0.45), true);
      // a beirada grossa e gasta
      const line: [number, number][] = [...vs.slice(0, -1).map((v) => [-1, v] as [number, number]), [0, 1], ...vs.slice(0, -1).reverse().map((v) => [1, v] as [number, number])];
      const e = b.n;
      for (const [u, v] of line) { put(u, v, 0, c, 1.25); put(u * 0.95, v * 0.985, thick, c, 0.75); }
      for (let j = 0; j < line.length - 1; j++) b.quad(e + j * 2, e + j * 2 + 2, e + j * 2 + 3, e + j * 2 + 1);
    }
  };
  tier(13, -0.12, 1.5, 0.98, 1.17, 0.09, 1.42, 0);
  tier(11, -NECK, 1.12, 0.99, 1.23, 0.03, 1.24, 0.35);
  // forro escuro entre as placas e a boca: nenhuma fresta mostra a carne por fora
  {
    const prof: [number, number][] = [[0.93, -NECK], [0.92, 0.3], [0.945, 0.84], [0.985, 0.95]], n = low ? 18 : 30, at = b.n;
    for (const [r, z] of prof) for (let j = 0; j <= n; j++) {
      const a = (j / n) * TAU;
      b.vert(Math.sin(a) * r * R, Math.cos(a) * r * R, z * R, k2.copy(flank).multiplyScalar(0.25), 0.02, 0.02);
    }
    for (let i = 0; i < prof.length - 1; i++) for (let j = 0; j < n; j++) { const p = at + i * (n + 1) + j; b.quad(p, p + 1, p + n + 2, p + n + 1); }
  }
  // dobra enrugada onde as placas encontram as escamas
  const seg = low ? 28 : 56, ring = 5, base = b.n;
  for (let i = 0; i <= seg; i++) for (let k = 0; k <= ring; k++) {
    const a = (i / seg) * TAU, p = (k / ring) * Math.PI;
    const bump = 0.06 + 0.035 * Math.sin(a * 23) * Math.sin(a * 7 + 1);
    const r = (0.93 + Math.sin(p) * bump * 1.7) * R, z = (-NECK + 0.03 - Math.cos(p) * 0.1) * R;
    b.vert(Math.sin(a) * r, Math.cos(a) * r, z, k2.copy(flank).multiplyScalar(0.62), 0.1 + (i % 2) * 0.05, 0.2 + k * 0.04);
  }
  for (let i = 0; i < seg; i++) for (let k = 0; k < ring; k++) {
    const p = base + i * (ring + 1) + k;
    b.quad(p, p + ring + 1, p + ring + 2, p + 1);
  }
  return withMorphs(b.build(), R, false);
}

function mouthGeometry(L: WormLook, D: Detail) {
  const rand = mulberry(L.seed * 17 + 9);
  const b = new Builder(L, false);
  const R = L.R, c = new THREE.Color();
  // a carne do funil, com as cristas em espiral
  const deep = new THREE.Color(0x170504), valley = new THREE.Color(0x3a100c), crest = new THREE.Color(0x9a4c36), lip = new THREE.Color(0x3c2019);
  const na = D.funnel, nq = Math.round(na / 5);
  for (let i = 0; i <= nq; i++) for (let j = 0; j <= na; j++) {
    const q = i / nq, a = (j / na) * TAU, [r, z] = funnelAt(q), h = ridge(a, q);
    const rr = r * (1 - h * 0.17);
    c.copy(lip).lerp(valley, ss(q, 0.1, 0.32)).lerp(crest, h * 0.8).lerp(deep, ss(q, 0.62, 0.98) * 0.92);
    b.vert(Math.sin(a) * rr * R, Math.cos(a) * rr * R, z * R, c);
  }
  for (let i = 0; i < nq; i++) for (let j = 0; j < na; j++) { const p = i * (na + 1) + j; b.quad(p, p + 1, p + na + 2, p + na + 1); }
  // dentes finos e curvos, em fileiras alternadas, para dentro da boca
  const root = new THREE.Color(0x6a3418), ivory = new THREE.Color(0xd8c39a), P = new THREE.Vector3(), N = new THREE.Vector3(), S = new THREE.Vector3(), Q = new THREE.Vector3();
  const sides = D.tex < 1000 ? 3 : 4;
  for (let k = 0; k < D.toothRows; k++) {
    const q = 0.23 + k * 0.058, n = Math.round(D.teeth * (1 - k * 0.07));
    for (let i = 0; i < n; i++) {
      const a = ((i + (k % 2) * 0.5 + (rand() - 0.5) * 0.35) / n) * TAU, [r, z] = funnelAt(q);
      const h = R * (0.46 - k * 0.04) * (0.6 + rand() * 0.65), w = R * 0.03 * (0.8 + rand() * 0.45);
      P.set(Math.sin(a) * r * R * 1.02, Math.cos(a) * r * R * 1.02, z * R);
      N.set(-Math.sin(a), -Math.cos(a), 0);
      S.set(Math.cos(a), -Math.sin(a), 0);
      const out = 0.42 - k * 0.2 + (rand() - 0.5) * 0.3, side = 0.14 + (rand() - 0.5) * 0.4;
      const base = b.n;
      for (let g = 0; g < 3; g++) {
        const t = [0, 0.5, 0.82][g], wide = w * [1, 0.86, 0.45][g];
        // sai para fora e se curva para a garganta
        Q.copy(P).addScaledVector(N, h * t).addScaledVector(S, side * h * t);
        Q.z += h * (out * t - 0.62 * t * t);
        c.copy(root).lerp(ivory, ss(t, 0, 0.75)).multiplyScalar(1 - k * 0.07);
        for (let m = 0; m < sides; m++) {
          const f = (m / sides) * TAU, sx = Math.cos(f) * wide, sz = Math.sin(f) * wide * 0.7;
          b.vert(Q.x + S.x * sx, Q.y + S.y * sx, Q.z + sz, c);
        }
      }
      Q.copy(P).addScaledVector(N, h).addScaledVector(S, side * h);
      const tip = b.vert(Q.x, Q.y, Q.z + h * (out - 0.62), c.copy(ivory).multiplyScalar(1.08));
      for (let m = 0; m < sides; m++) {
        const m1 = (m + 1) % sides;
        for (let g = 0; g < 2; g++) b.quad(base + g * sides + m, base + (g + 1) * sides + m, base + (g + 1) * sides + m1, base + g * sides + m1);
        b.tri(base + 2 * sides + m, tip, base + 2 * sides + m1);
      }
    }
  }
  // cerdas deitadas nas cristas, apontando para o fundo
  const dark = new THREE.Color(0x5a2a1a), pale = new THREE.Color(0xd8b488);
  for (let i = 0; i < D.blades; i++) {
    const q = 0.44 + Math.pow(rand(), 1.25) * 0.4, arm = Math.floor(rand() * ARMS);
    const a = (arm / ARMS) * TAU + swirl(q) + (rand() + rand() - 1) * 0.17;
    const q2 = Math.min(0.97, q + 0.1 + rand() * 0.09), a2 = a + swirl(q2) - swirl(q) + (rand() - 0.5) * 0.08;
    const [r, z] = funnelAt(q), [r2, z2] = funnelAt(q2);
    const ra = r * (1 - ridge(a, q) * 0.17) * R, rb = r2 * 0.76 * R, w = 0.02 / Math.max(0.35, r);
    const fade = 1 - 0.75 * ss(q, 0.5, 0.86);
    const p0 = b.vert(Math.sin(a - w) * ra, Math.cos(a - w) * ra, z * R, c.copy(dark).multiplyScalar(fade));
    const p1 = b.vert(Math.sin(a + w) * ra, Math.cos(a + w) * ra, z * R, c);
    const p2 = b.vert(Math.sin(a2) * rb, Math.cos(a2) * rb, z2 * R + 0.05 * R, c.copy(pale).multiplyScalar(fade));
    b.tri(p0, p1, p2);
  }
  return withMorphs(b.build(), R, true);
}

/**
 * O V vermelho da gigante: duas cristas em relevo que saem juntas da borda da
 * boca e se abrem para trás, deitadas sobre as placas (a altura vem de raios
 * contra a malha delas).
 */
function markGeometry(L: WormLook, plates: THREE.BufferGeometry) {
  const R = L.R, b = new Builder(L, false), rand = mulberry(L.seed + 77);
  // miolo aceso, borda escura: uma cicatriz em relevo
  const hot = new THREE.Color(1, 0.05, 0.03), mid = new THREE.Color(0.6, 0.004, 0.004), edge = new THREE.Color(0.09, 0.004, 0.004);
  const target = new THREE.Mesh(plates, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  const ray = new THREE.Raycaster(), from = new THREE.Vector3(), dir = new THREE.Vector3();
  const height = (a: number, z: number) => {
    from.set(Math.sin(a) * R * 3, Math.cos(a) * R * 3, z);
    ray.set(from, dir.set(-Math.sin(a), -Math.cos(a), 0));
    const hit = ray.intersectObject(target, false)[0];
    return hit ? R * 3 - hit.distance : R;
  };
  const N = 26;
  for (const side of [-1, 1]) {
    const rows: { a: number; z: number; w: number; h: number }[] = [];
    for (let i = 0; i <= N; i++) {
      const t = i / N, a = side * (0.015 + 0.98 * t), z = R * (1.1 - 1.55 * t);
      const w = 0.085 * (1 - 0.75 * ss(t, 0.6, 1)) * (0.88 + rand() * 0.24);
      // na ponta os dois braços ficam na mesma altura (a da placa mais alta), senão o V parte ao meio
      const own = Math.max(height(a, z), height(a - w * 0.8, z), height(a + w * 0.8, z));
      const both = Math.max(own, height(-a, z), height(-a - w * 0.8, z), height(-a + w * 0.8, z));
      rows.push({ a, z, w, h: lerp(both, own, ss(t, 0.12, 0.3)) });
    }
    const base = b.n;
    rows.forEach((o, i) => {
      // a crista acompanha os degraus das placas sem afundar neles
      const h = Math.max(o.h, (o.h + (rows[i - 1]?.h ?? o.h) + (rows[i + 1]?.h ?? o.h)) / 3) + 0.02 * R;
      for (const [k, d] of [[-1, 0], [-0.55, 0.01], [0, 0.04], [0.55, 0.01], [1, 0]]) {
        // a beirada entra só um pouco na placa que está embaixo dela
        const a = o.a + k * o.w, r = Math.abs(k) === 1 ? Math.max(h - 0.05 * R, Math.min(h, height(a, o.z)) - 0.025 * R) : h + d * R;
        b.vert(Math.sin(a) * r, Math.cos(a) * r, o.z, k === 0 ? hot : Math.abs(k) === 1 ? edge : mid);
      }
    });
    for (let i = 0; i < N; i++) for (let k = 0; k < 4; k++) { const p = base + i * 5 + k; b.quad(p, p + 5, p + 6, p + 1); }
  }
  (target.material as THREE.Material).dispose();
  return withMorphs(b.build(), R, false);
}

/** Deforma a cabeça toda junta (placas, dentes e carne), então nada atravessa nada. */
function withMorphs(g: THREE.BufferGeometry, R: number, twist: boolean) {
  const src = g.attributes.position as THREE.BufferAttribute;
  const make = (f: (x: number, y: number, z: number) => [number, number, number]) => {
    const out = src.clone();
    for (let i = 0; i < src.count; i++) out.setXYZ(i, ...f(src.getX(i), src.getY(i), src.getZ(i)));
    const t = new THREE.BufferGeometry();
    t.setAttribute('position', out);
    t.setIndex(g.index);
    t.computeVertexNormals();
    return { p: out, n: t.attributes.normal as THREE.BufferAttribute };
  };
  const wave = (fn: (a: number) => number) => make((x, y, z) => {
    const k = 1 + 0.075 * fn(2 * Math.atan2(x, y)) * ss(z / R, 0.1, 1.3);
    return [x * k, y * k, z];
  });
  const list = [
    make((x, y, z) => { const t = ss(z / R, -0.15, 1.35), k = 1 - 0.66 * t; return [x * k, y * k, z + 0.16 * R * t]; }),
    wave(Math.cos),
    wave(Math.sin),
  ];
  if (twist) list.push(make((x, y, z) => {
    const a = 0.5 * ss(-z / R, -0.95, 0.7), co = Math.cos(a), si = Math.sin(a);
    return [x * co + y * si, y * co - x * si, z];
  }));
  g.morphAttributes.position = list.map((m) => m.p);
  g.morphAttributes.normal = list.map((m) => m.n);
  return g;
}

// ------------------------------------------------------------------ textura

/** Ruído de valor que repete, a partir de uma tabela (barato: milhares de pixels no celular). */
function noiseTable(seed: number) {
  const rand = mulberry(seed), N = 64, t = new Float32Array(N * N);
  for (let i = 0; i < t.length; i++) t[i] = rand();
  return (x: number, y: number) => {
    const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const a = t[(yi & 63) * N + (xi & 63)], b = t[(yi & 63) * N + ((xi + 1) & 63)], c = t[((yi + 1) & 63) * N + (xi & 63)], d = t[((yi + 1) & 63) * N + ((xi + 1) & 63)];
    return (a + (b - a) * sx) * (1 - sy) + (c + (d - c) * sx) * sy;
  };
}

let skin: { map: THREE.Texture; bump: THREE.Texture; size: number } | null = null;
/** Couro das escamas e das placas: estrias, rachaduras e a beirada gasta mais clara. */
function skinTextures(W: number) {
  if (skin && skin.size === W) return skin;
  skin?.map.dispose();
  skin?.bump.dispose();
  const H = W / 2, col = new Uint8Array(W * H * 4), hgt = new Uint8Array(W * H * 4), n = noiseTable(4177);
  for (let py = 0; py < H; py++) for (let px = 0; px < W; px++) {
    const plate = px >= H, cs = plate ? H : H / 2;
    // x = de través (−1..1), y = da raiz à ponta (0..1); nas placas o comprimento vai no u
    const cx = plate ? px - H : px % cs, cy = py % (H / 2);
    const x = (plate ? cy / (H / 2) : cx / cs) * 2 - 1, y = plate ? cx / cs : cy / cs;
    const o = (plate ? 90 : 0) + Math.floor(px / cs) * 17 + Math.floor(py / (H / 2)) * 31;
    const lx = plate ? 3.2 : 5, ly = plate ? 5 : 2.2;
    const wob = n(x * 3 + o, y * 3 + o);
    const fine = n(x * lx * 3 + o + wob * 5, y * ly * 3.4 + wob * 3), mid = n(x * lx * 1.6 + o, y * ly * 1.6 + 9), grain = n(px * 0.55, py * 0.55 + 7);
    // rachaduras tortas (o ruído fino entorta a linha), só em parte do couro
    const jx = (n(x * 11 + o, y * 11) - 0.5) * 0.5, jy = (n(x * 11, y * 11 + o + 20) - 0.5) * 0.5;
    const cr = Math.abs(n(x * lx * 0.7 + jx + o, y * ly * 1.3 + jy + 40) - 0.5) * 2;
    const crack = (1 - Math.min(1, cr / 0.06)) * ss(mid, 0.35, 0.65);
    const e = Math.min((1 - Math.abs(x)) * (plate ? 1 : 0.9), (1 - y) * (plate ? 2 : 1.1));
    const worn = 1 - ss(e, 0.03, 0.12 + mid * 0.16);
    const v = 0.58 + fine * 0.11 + mid * 0.24 + grain * 0.07 - crack * 0.16 + worn * 0.34;
    const h = 0.5 + fine * 0.12 + mid * 0.22 + grain * 0.04 - crack * 0.26 + worn * 0.1 - (1 - ss(e, 0, 0.08)) * 0.25;
    const i = (py * W + px) * 4, k = Math.max(0, Math.min(255, v * 255));
    col[i] = k; col[i + 1] = Math.max(0, k - 3 + worn * 2); col[i + 2] = Math.max(0, k - 8); col[i + 3] = 255;
    hgt[i] = hgt[i + 1] = hgt[i + 2] = Math.max(0, Math.min(255, h * 255)); hgt[i + 3] = 255;
  }
  const tex = (d: Uint8Array<ArrayBuffer>, srgb: boolean) => {
    const t = new THREE.DataTexture(d, W, H, THREE.RGBAFormat);
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
    t.generateMipmaps = true; t.anisotropy = W > 600 ? 4 : 1; t.needsUpdate = true;
    return t;
  };
  return (skin = { map: tex(col, true), bump: tex(hgt, false), size: W });
}

/** Couro com a textura das escamas; no celular sem o relevo fino (que custa por pixel). */
export function scaleMat() {
  const D = DETAIL[config.quality], t = skinTextures(D.tex);
  return new THREE.MeshStandardMaterial({
    vertexColors: true, map: t.map, bumpMap: config.quality === 'baixa' ? null : t.bump, bumpScale: 0.6, roughness: 0.82, metalness: 0.03,
    // as escamas das costas ficam em pé e se veem por trás: sem os dois lados, sobra só o
    // contorno delas (arcos ocos)
    side: THREE.DoubleSide,
  });
}

const CACHE = new Map<string, ScaleWormGeo>();
export function scaleWorm(L: WormLook): ScaleWormGeo {
  const key = `${config.quality}:${L.seed}`;
  const have = CACHE.get(key);
  if (have) return have;
  const big = L.R > 4.5, base = DETAIL[config.quality];
  // na gigante, mais escamas em volta: o tamanho dela aparece
  const D: Detail = big ? { ...base, around: base.around + 4, pitch: base.pitch * 0.82 } : base;
  const gullet = new THREE.CircleGeometry(0.21 * L.R, 14);
  gullet.translate(0, 0, -0.88 * L.R);
  const plates = plateGeometry(L, D);
  const out: ScaleWormGeo = { body: bodyGeometry(L, D), pores: poreGeometry(L), plates, mouth: mouthGeometry(L, D), gullet, mark: big ? markGeometry(L, plates) : null };
  CACHE.set(key, out);
  return out;
}
