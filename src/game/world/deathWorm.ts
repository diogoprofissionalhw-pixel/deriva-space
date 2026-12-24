import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mulberry } from './relicKit';
import { glbRei, vcolMat, type GlbWormParts } from './wormGlb';
import { MORPHS, scaleMat, scaleWorm } from './scaleWorm';

/**
 * Minhocas da Morte de Cinza (modelo 3D, procedural): um verme gigante de anéis
 * blindados que se sobrepõem como telhas, coberto da poeira cinza do planeta.
 *  - Corpo: uma malha só com esqueleto (um osso a cada `S` m), que o controle
 *    estica ao longo do caminho da cabeça; a barriga é clara e mole, as costas
 *    escuras e duras, com cerdas nos flancos.
 *  - Poros de escuta: duas fileiras de pontos que brilham nos flancos e acendem
 *    quando ela ouve alguma coisa (ela é cega: caça pelo barulho).
 *  - Cabeça: elmo de placas, tímpanos dos lados (o item que ela deixa ao morrer),
 *    boca de pétalas com ganchos que abre como uma flor, três anéis de dentes,
 *    garganta acesa no fundo e tentáculos que saem para fora no bote.
 *  - Rei: maior e mais escura, com brasas nas juntas das placas, espinhos nas
 *    costas, uma coroa de chifres e cinco pétalas.
 * A frente é +z do osso da cabeça; as costas, +y.
 */
export type WormKind = 'normal' | 'rei';

export interface WormLook {
  /** Raio do corpo (m). */
  R: number;
  /** Ossos do corpo (o primeiro é a cabeça) e a distância entre eles. */
  bones: number;
  S: number;
  /** Comprimento de cada anel blindado. */
  A: number;
  radial: number;
  petals: number;
  tendrils: number;
  dorsal: number;
  flank: number;
  ventral: number;
  /** Cor dos poros de escuta (e das brasas, na rei). */
  glow: number;
  seed: number;
}

export const WORM_LOOK: Record<WormKind, WormLook> = {
  normal: { R: 3.3, bones: 28, S: 2.65, A: 1.7, radial: 16, petals: 4, tendrils: 3, dorsal: 0x47413b, flank: 0x5f5247, ventral: 0x9c8574, glow: 0xff9a3a, seed: 11 },
  rei: { R: 5.4, bones: 30, S: 3.8, A: 2.7, radial: 18, petals: 5, tendrils: 4, dorsal: 0x2c2522, flank: 0x46372f, ventral: 0x7d5c4e, glow: 0xff3a14, seed: 29 },
};

/** Comprimento do corpo (m). */
export const wormLength = (L: WormLook) => (L.bones - 1) * L.S;

const ss = THREE.MathUtils.smoothstep;
const DUST = new THREE.Color(0x8d8478);

/** Raio do corpo a `s` m da cabeça (pescoço, corpo cheio e a cauda afinando). */
export function bodyRadius(L: WormLook, s: number) {
  const t = s / wormLength(L);
  return L.R * (0.93 + 0.07 * ss(t, 0, 0.1)) * (1 - 0.62 * ss(t, 0.55, 1));
}

/** Monta uma malha com pesos de osso (cada vértice segue os dois ossos mais perto). */
class SkinBuilder {
  pos: number[] = [];
  col: number[] = [];
  si: number[] = [];
  sw: number[] = [];
  idx: number[] = [];
  private v = new THREE.Vector3();
  constructor(private S: number, private n: number) {}

  vert(x: number, y: number, z: number, c: THREE.Color) {
    const s = Math.max(0, -z);
    let b = Math.floor(s / this.S), t = s / this.S - b;
    if (b >= this.n - 1) { b = this.n - 1; t = 0; }
    this.pos.push(x, y, z);
    this.col.push(c.r, c.g, c.b);
    this.si.push(b, Math.min(this.n - 1, b + 1), 0, 0);
    this.sw.push(1 - t, t, 0, 0);
    return this.pos.length / 3 - 1;
  }

  /** Copia uma peça (cone, disco) já posicionada por `m`, com a cor de cada vértice. */
  geo(g: THREE.BufferGeometry, m: THREE.Matrix4, color: (p: THREE.Vector3, i: number) => THREE.Color) {
    const p = g.attributes.position as THREE.BufferAttribute;
    const base = this.pos.length / 3;
    for (let i = 0; i < p.count; i++) {
      this.v.fromBufferAttribute(p, i);
      const local = this.v.clone();
      this.v.applyMatrix4(m);
      this.vert(this.v.x, this.v.y, this.v.z, color(local, i));
    }
    const ix = g.index;
    if (ix) for (let i = 0; i < ix.count; i++) this.idx.push(base + ix.getX(i));
    else for (let i = 0; i < p.count; i++) this.idx.push(base + i);
  }

  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.si, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.sw, 4));
    g.setIndex(this.idx);
    g.computeVertexNormals();
    return g;
  }
}

/** Onde fica cada anel dentro do comprimento dele (0 = junta com o anel da frente) e a grossura ali. */
const RING_AT = [0, 0.07, 0.3, 0.6, 0.88];
const RING_K = [0.88, 0.94, 0.99, 1.02, 1.05];

/** Ponto da superfície e a direção para fora, a `s` m da cabeça e no ângulo `th` (0 = costas). */
function surf(L: WormLook, s: number, th: number, k = 1.05) {
  const r = bodyRadius(L, s) * k;
  const up = Math.cos(th);
  const p = new THREE.Vector3(Math.sin(th) * r * 1.04, up * r * (up < 0 ? 0.84 : 1), -s);
  const n = new THREE.Vector3(Math.sin(th), up, 0).normalize();
  return { p, n };
}

const UPY = new THREE.Vector3(0, 1, 0);
const tmpM = new THREE.Matrix4();
const tmpQ = new THREE.Quaternion();

/** Cone com a base em `p` apontando para `dir`. */
function coneAt(b: SkinBuilder, p: THREE.Vector3, dir: THREE.Vector3, radius: number, height: number, base: THREE.Color, tip: THREE.Color, seg = 5) {
  const g = new THREE.ConeGeometry(radius, height, seg, 2);
  g.translate(0, height / 2, 0);
  tmpQ.setFromUnitVectors(UPY, dir.clone().normalize());
  tmpM.compose(p, tmpQ, new THREE.Vector3(1, 1, 1));
  const c = new THREE.Color();
  b.geo(g, tmpM, (lp) => c.copy(base).lerp(tip, ss(lp.y / height, 0.45, 1)));
}

function bodyGeometry(L: WormLook) {
  const rand = mulberry(L.seed);
  const b = new SkinBuilder(L.S, L.bones);
  const len = wormLength(L);
  const rad = L.radial;
  const annuli = Math.ceil(len / L.A);
  const tones = Array.from({ length: annuli + 1 }, () => 0.82 + rand() * 0.36);
  const dorsal = new THREE.Color(L.dorsal), flank = new THREE.Color(L.flank), ventral = new THREE.Color(L.ventral);
  const c = new THREE.Color(), d = new THREE.Color();
  const rings: number[] = [];
  // anéis: cada um com os cinco cortes de `RING_AT` (a borda de trás sobrepõe o próximo)
  for (let a = 0; a < annuli; a++) {
    for (let r = 0; r < RING_AT.length; r++) {
      const s = (a + RING_AT[r]) * L.A;
      if (s > len) break;
      const ring = b.pos.length / 3;
      rings.push(ring);
      const tail = ss(s / len, 0.93, 1);
      for (let j = 0; j < rad; j++) {
        const th = (j / rad) * Math.PI * 2;
        const up = Math.cos(th);
        const top = ss(up, -0.05, 0.55);
        let rr = bodyRadius(L, s) * (RING_K[r] + (RING_K[r] - 1) * 0.6 * top) * (1 + top * 0.045);
        rr *= 1 + (rand() - 0.5) * 0.035;
        rr *= 1 - tail * 0.5;
        const x = Math.sin(th) * rr * 1.04, y = up * rr * (up < 0 ? 0.84 : 1);
        // cor: barriga clara, flancos, costas escuras (por anel), junta funda e borda gasta
        c.copy(ventral).lerp(flank, ss(up, -0.8, -0.2));
        d.copy(dorsal).multiplyScalar(tones[a]);
        c.lerp(d, ss(up, -0.15, 0.45));
        if (r === 0) c.multiplyScalar(0.5);
        else if (r === 4) c.multiplyScalar(1 + 0.12 * top);
        c.lerp(DUST, 0.3 * top * (r === 0 ? 0.3 : 1));
        b.vert(x, y, -s, c);
      }
    }
  }
  // a ponta da cauda
  const tipS = len + L.A * 0.4;
  c.copy(dorsal).multiplyScalar(0.8);
  const tip = b.vert(0, 0, -tipS, c);
  for (let k = 0; k + 1 < rings.length; k++) {
    const r0 = rings[k], r1 = rings[k + 1];
    for (let j = 0; j < rad; j++) {
      const j1 = (j + 1) % rad;
      b.idx.push(r0 + j, r1 + j, r0 + j1, r0 + j1, r1 + j, r1 + j1);
    }
  }
  const last = rings[rings.length - 1];
  for (let j = 0; j < rad; j++) b.idx.push(last + j, tip, last + ((j + 1) % rad));
  // cerdas nos flancos de baixo (apontando para trás), espinhos e calombos nas costas
  const dark = new THREE.Color(0x15110f), darkTip = new THREE.Color(0x3a302a);
  const bone = new THREE.Color(0xb3a48c), boneTip = new THREE.Color(0x2a2420);
  for (let a = 1; a < annuli - 2; a++) {
    const s = (a + 0.84) * L.A;
    const k = 1 - ss(s / len, 0.6, 1) * 0.6;
    for (const side of [-1, 1]) for (const th of [1.95, 2.35]) {
      const { p, n } = surf(L, s, side * th, 1.0);
      coneAt(b, p, n.clone().multiplyScalar(0.75).add(new THREE.Vector3(0, -0.15, -0.65)), L.R * 0.028 * k, L.R * (0.16 + rand() * 0.08) * k, dark, darkTip, 4);
    }
    if (L.petals >= 5 && a % 2 === 0 && s < len * 0.85) {
      // rei: espinhos de osso nas costas, curvados para trás
      const { p, n } = surf(L, s - L.A * 0.3, 0, 1.02);
      const h = L.R * (0.32 + 0.28 * Math.sin((s / len) * Math.PI)) * (0.85 + rand() * 0.3);
      coneAt(b, p, n.clone().add(new THREE.Vector3(0, 0, -0.75)), L.R * 0.09, h, bone, boneTip, 6);
    } else if (L.petals < 5 && a % 3 === 1 && s < len * 0.8) {
      // normal: dois calombos de placa
      for (const side of [-1, 1]) {
        const { p, n } = surf(L, s - L.A * 0.3, side * 0.38, 1.0);
        coneAt(b, p, n.clone().add(new THREE.Vector3(0, 0, -0.4)), L.R * 0.07, L.R * 0.15, d.copy(dorsal), dark, 5);
      }
    }
  }
  return b.build();
}

/** Poros de escuta nos flancos (e, na rei, as brasas nas juntas das costas). */
function glowGeometry(L: WormLook) {
  const b = new SkinBuilder(L.S, L.bones);
  const len = wormLength(L);
  const annuli = Math.ceil(len / L.A);
  const white = new THREE.Color(1, 1, 1);
  const disc = new THREE.CircleGeometry(1, 7);
  for (let a = 1; a < annuli - 1; a++) {
    const s = (a + 0.5) * L.A;
    if (s > len * 0.92) break;
    const k = 1 - ss(s / len, 0.55, 1) * 0.55;
    if (a % 2) continue;
    for (const side of [-1, 1]) for (const [th, size] of [[1.32, 0.045]] as const) {
      const { p, n } = surf(L, s, side * th, 1.005);
      p.addScaledVector(n, L.R * 0.01);
      tmpQ.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
      tmpM.compose(p, tmpQ, new THREE.Vector3(L.R * size * k, L.R * size * k * 1.35, 1));
      b.geo(disc, tmpM, () => white);
    }
    if (L.petals >= 5) {
      // faixa acesa na junta das placas, só nas costas
      const sj = (a + 0.035) * L.A;
      const rows = [sj - L.A * 0.02, sj + L.A * 0.05];
      const base = b.pos.length / 3;
      const steps = 9;
      for (const sr of rows) for (let j = 0; j <= steps; j++) {
        const th = -1.15 + (2.3 * j) / steps;
        const { p } = surf(L, sr, th, 0.955);
        b.vert(p.x, p.y, p.z, white);
      }
      for (let j = 0; j < steps; j++) b.idx.push(base + j, base + steps + 1 + j, base + j + 1, base + j + 1, base + steps + 1 + j, base + steps + 2 + j);
    }
  }
  return b.build();
}

/** Medidas da pétala: largura na base, comprimento e grossura. */
function petalDims(L: WormLook) {
  const R = L.R;
  return { w0: ((2 * Math.PI * 0.84 * R) / L.petals) * 0.98, Lp: 1.5 * R, th: 0.15 * R };
}

/** Largura da pétala em `u` (0 = dobradiça, 1 = ponta): alarga até perto da ponta, como um funil de lampreia. */
function petalWidth(L: WormLook, u: number) {
  return petalDims(L).w0 * (1 + 0.45 * u) * (1 - 0.8 * ss(u, 0.7, 1)) + 0.05 * L.R;
}

/** Ponto da borda da pétala (lado `side` = ±1), no meio da grossura, em coordenadas da pétala. */
function petalEdge(L: WormLook, u: number, side: number, out: THREE.Vector3) {
  return out.set(side * 0.5 * petalWidth(L, u), -Math.pow(u, 2.5) * 0.55 * L.R, u * petalDims(L).Lp);
}

/** Pétala da boca: placa curva com gancho na ponta e duas fileiras de dentes por dentro. */
function petalGeometry(L: WormLook) {
  const R = L.R;
  const { w0, Lp, th } = petalDims(L);
  const g = new THREE.BoxGeometry(1, 1, 1, 6, 1, 10).toNonIndexed();
  const pos = g.attributes.position as THREE.BufferAttribute;
  const cols: number[] = [];
  // por fora, a mesma blindagem empoeirada do corpo; por dentro, carne
  const outer = new THREE.Color(L.flank).lerp(new THREE.Color(L.dorsal), 0.5), inner = new THREE.Color(0x5a221d), c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), u = pos.getZ(i) + 0.5;
    const width = petalWidth(L, u);
    // colher funda (a boca fechada vira um bico; aberta, um funil) e gancho na ponta
    let Y = y * th * (1 - 0.55 * u);
    Y += (0.25 - x * x) * w0 * 0.75 * (1 - 0.5 * u);
    Y -= Math.pow(u, 2.5) * 0.55 * R;
    pos.setXYZ(i, x * width * (1 - 0.18 * (0.25 - x * x) * 4 * (1 - u)), Y, u * Lp);
    c.copy(y > 0 ? outer : inner);
    if (y > 0) c.lerp(DUST, 0.32 * (1 - 0.6 * u)).multiplyScalar(0.82 + 0.3 * Math.abs(Math.sin(u * 17)));
    cols.push(c.r, c.g, c.b);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  const parts: THREE.BufferGeometry[] = [g];
  const ivory = new THREE.Color(0xd9ccb1), stain = new THREE.Color(0x6b5a46);
  const tooth = (p: THREE.Vector3, dir: THREE.Vector3, r: number, h: number) => {
    const t = new THREE.ConeGeometry(r, h, 5, 1).toNonIndexed();
    t.translate(0, h / 2, 0);
    tmpQ.setFromUnitVectors(UPY, dir.clone().normalize());
    t.applyMatrix4(tmpM.compose(p, tmpQ, new THREE.Vector3(1, 1, 1)));
    const tp = t.attributes.position as THREE.BufferAttribute;
    const tc: number[] = [];
    for (let i = 0; i < tp.count; i++) {
      c.copy(stain).lerp(ivory, ss(tp.getY(i) - p.y, -h * 0.9, -h * 0.2) * 0.5 + 0.5);
      tc.push(c.r, c.g, c.b);
    }
    t.setAttribute('color', new THREE.Float32BufferAttribute(tc, 3));
    t.deleteAttribute('uv');
    parts.push(t);
  };
  // dentes por dentro (para o eixo da boca = −y), inclinados para a garganta
  for (let k = 0; k < 4; k++) {
    const u = 0.18 + k * 0.17;
    const width = petalWidth(L, u) - 0.05 * R;
    for (const sx of [-0.24, 0, 0.24]) {
      const y = -th * 0.5 * (1 - 0.55 * u) + (0.25 - sx * sx) * w0 * 0.75 * (1 - 0.5 * u) - Math.pow(u, 2.5) * 0.55 * R;
      tooth(new THREE.Vector3(sx * width, y, u * Lp), new THREE.Vector3(sx * -0.6, -1, -0.7), R * 0.06 * (1 - u * 0.4), R * 0.26 * (1 - u * 0.3));
    }
  }
  // o gancho da ponta
  tooth(new THREE.Vector3(0, -0.55 * R - th * 0.2, Lp * 0.96), new THREE.Vector3(0, -1, 0.35), R * 0.08, R * 0.38);
  for (const p of parts) for (const k of Object.keys(p.attributes)) if (k !== 'position' && k !== 'color') p.deleteAttribute(k);
  const out = mergeGeometries(parts)!;
  out.computeVertexNormals();
  return out;
}

/** Tubo curvo afinando (tentáculo, chifre); a cor vai de `c0` (base) a `c1` (ponta). */
function hornGeometry(pts: THREE.Vector3[], r0: number, r1: number, c0: THREE.Color, c1: THREE.Color, radial = 7, segs = 10) {
  const curve = new THREE.CatmullRomCurve3(pts);
  const g = new THREE.TubeGeometry(curve, segs, 1, radial, false);
  const pos = g.attributes.position as THREE.BufferAttribute;
  const cols: number[] = [];
  const c = new THREE.Color();
  for (let i = 0; i <= segs; i++) {
    const u = i / segs, center = curve.getPointAt(u), r = r0 + (r1 - r0) * u;
    c.copy(c0).lerp(c1, ss(u, 0.5, 1));
    for (let j = 0; j <= radial; j++) {
      const k = i * (radial + 1) + j;
      const v = new THREE.Vector3().fromBufferAttribute(pos, k).sub(center).multiplyScalar(r).add(center);
      pos.setXYZ(k, v.x, v.y, v.z);
      cols.push(c.r, c.g, c.b);
    }
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  g.deleteAttribute('uv');
  g.computeVertexNormals();
  return g;
}

interface Shared {
  body: THREE.BufferGeometry;
  glow: THREE.BufferGeometry;
  petal: THREE.BufferGeometry;
  helm: THREE.BufferGeometry;
  lip: THREE.BufferGeometry;
  throat: THREE.BufferGeometry;
  teeth: THREE.BufferGeometry;
  tendril: THREE.BufferGeometry;
  crown: THREE.BufferGeometry;
  ear: THREE.BufferGeometry;
}
const SHARED: Partial<Record<WormKind, Shared>> = {};

function shared(kind: WormKind): Shared {
  const have = SHARED[kind];
  if (have) return have;
  const L = WORM_LOOK[kind], R = L.R;
  const rand = mulberry(L.seed * 7 + 3);
  // elmo: três placas grossas até a borda da boca (eixo do torno → +z)
  const prof: [number, number][] = [[1.0, -0.45], [1.06, -0.1], [1.1, 0.28], [1.0, 0.34], [1.06, 0.66], [0.97, 0.72], [1.0, 1.02], [0.9, 1.3], [0.78, 1.34]];
  const helm = new THREE.LatheGeometry(prof.map(([r, z]) => new THREE.Vector2(r * R, z * R)), L.radial + 2);
  helm.rotateX(Math.PI / 2);
  {
    const p = helm.attributes.position as THREE.BufferAttribute;
    const cols: number[] = [];
    const c = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      const up = p.getY(i) / R, z = p.getZ(i) / R;
      c.setHex(L.dorsal).lerp(new THREE.Color(L.flank), ss(-up, 0.1, 0.9) * 0.7);
      if (Math.abs(z - 0.31) < 0.05 || Math.abs(z - 0.69) < 0.05) c.multiplyScalar(0.55);
      c.lerp(DUST, 0.25 * ss(up, 0.2, 0.9));
      p.setY(i, p.getY(i) * (p.getY(i) < 0 ? 0.86 : 1));
      cols.push(c.r, c.g, c.b);
    }
    helm.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    helm.computeVertexNormals();
  }
  const lip = new THREE.TorusGeometry(0.86 * R, 0.12 * R, 8, L.radial + 6);
  lip.translate(0, 0, 1.3 * R);
  // garganta: tubo aberto que afunda até o brilho do fundo
  const throat = new THREE.CylinderGeometry(0.74 * R, 0.4 * R, 1.3 * R, L.radial, 4, true);
  throat.rotateX(Math.PI / 2);
  throat.translate(0, 0, 0.68 * R);
  // três anéis de dentes para dentro e para trás
  const teethParts: THREE.BufferGeometry[] = [];
  for (let k = 0; k < 3; k++) {
    const n = 16 - k * 3, z = (1.18 - k * 0.3) * R, rr = (0.72 - k * 0.1) * R, h = (0.26 - k * 0.04) * R;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + k * 0.3;
      const t = new THREE.ConeGeometry(0.06 * R, h, 5, 1);
      t.translate(0, h / 2, 0);
      const dir = new THREE.Vector3(-Math.cos(a), -Math.sin(a), -0.55).normalize();
      tmpQ.setFromUnitVectors(UPY, dir);
      t.applyMatrix4(tmpM.compose(new THREE.Vector3(Math.cos(a) * rr, Math.sin(a) * rr, z), tmpQ, new THREE.Vector3(1, 1 + (rand() - 0.5) * 0.4, 1)));
      teethParts.push(t);
    }
  }
  const teeth = mergeGeometries(teethParts.map((g) => { g.deleteAttribute('uv'); return g; }))!;
  // tentáculo (sai do fundo da garganta)
  const flesh = new THREE.Color(0x9a6a60), fleshTip = new THREE.Color(0xd9a89a);
  const tendril = hornGeometry([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.08 * R, 0.05 * R, 0.45 * R), new THREE.Vector3(-0.05 * R, 0.14 * R, 0.95 * R), new THREE.Vector3(0.06 * R, 0.08 * R, 1.5 * R)], 0.09 * R, 0.015 * R, flesh, fleshTip, 6, 12);
  // coroa: chifres de osso em volta do elmo, curvados para fora e para trás
  const crownParts: THREE.BufferGeometry[] = [];
  const boneC = new THREE.Color(0xb7a98f), tipC = new THREE.Color(0x26201c);
  const nh = L.petals >= 5 ? 9 : 6;
  for (let i = 0; i < nh; i++) {
    const a = (i / nh) * Math.PI * 2 + Math.PI / 2;
    const ca = Math.cos(a), sa = Math.sin(a);
    const big = L.petals >= 5 ? 1 : 0.5;
    const len = (0.9 + 0.5 * big) * R * (sa > 0.2 ? 1.15 : sa < -0.5 ? 0.6 : 0.9) * (0.9 + rand() * 0.2);
    const out = (d: number, back: number, lift = 0) => new THREE.Vector3(ca * (R * 1.02 + d) + 0, sa * (R * 0.95 + d) + lift, 0.62 * R - back);
    crownParts.push(hornGeometry([out(-0.05 * R, 0), out(0.3 * len, 0.2 * len, 0.05 * len), out(0.5 * len, 0.6 * len, 0.12 * len), out(0.55 * len, 1.0 * len, 0.25 * len)], 0.15 * R * (0.6 + 0.4 * big), 0.012 * R, boneC, tipC, 6, 10));
  }
  const crown = mergeGeometries(crownParts)!;
  // tímpano: membrana oval dos lados do elmo
  const ear = new THREE.SphereGeometry(1, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.32);
  ear.rotateZ(-Math.PI / 2);
  ear.scale(R * 0.42, R * 0.32, R * 0.46);
  const out: Shared = { body: bodyGeometry(L), glow: glowGeometry(L), petal: petalGeometry(L), helm, lip, throat, teeth, tendril, crown, ear };
  SHARED[kind] = out;
  return out;
}

/** Estado de animação (vem do controle a cada quadro). */
export interface WormAnim {
  /** Boca: 0 fechada, 1 escancarada. */
  open: number;
  /** Escutando: os poros acendem (0..1). */
  listen: number;
  /** Velocidade (m/s): onda dos anéis andando pelo corpo. */
  speed: number;
  time: number;
  /** Levou golpe agora (pisca vermelho). */
  flash: number;
  /** Morta (os poros apagam e a boca fica caída). */
  dead: number;
}

const tmpBasis = new THREE.Matrix4();
/** Pele entre as pétalas: fileiras ao longo da pétala e colunas de uma borda à outra. */
const WEB_U = 7, WEB_C = 6;
const wa = new THREE.Vector3(), wb = new THREE.Vector3(), wp = new THREE.Vector3();
const vx = new THREE.Vector3(), vy = new THREE.Vector3(), vz = new THREE.Vector3();
const RED = new THREE.Color(0xff2a10);
const FILL = new THREE.Color(0x1f1d23);

export class DeathWormModel {
  readonly root = new THREE.Group();
  readonly bones: THREE.Bone[] = [];
  head!: THREE.Group;
  readonly look: WormLook;
  body!: THREE.SkinnedMesh;
  /** Materiais que piscam ao levar golpe. */
  readonly mats: THREE.MeshStandardMaterial[] = [];
  private petals: THREE.Group[] = [];
  private tendrils: THREE.Group[] = [];
  private glowMat!: THREE.MeshStandardMaterial;
  private gullet!: THREE.MeshBasicMaterial;
  private gulletBase!: THREE.Color;
  private headUp = new THREE.Vector3(0, 1, 0);
  private wave = 0;
  /** Pele entre as pétalas (refeita a cada quadro, segue as bordas delas). */
  private web: THREE.BufferGeometry | null = null;
  private petalM: THREE.Matrix4[] = [];
  private fleshMat!: THREE.MeshStandardMaterial;
  /** Placas e boca da minhoca de escamas (abrem por morph). */
  private jaws: THREE.Mesh[] = [];

  constructor(readonly kind: WormKind) {
    // a rei usa o modelo do usuário (minhoca.glb) quando ele carregou
    const glb = kind === 'rei' ? glbRei(WORM_LOOK.rei) : null;
    const L = (this.look = glb ? glb.look : WORM_LOOK[kind]);
    const skel = new THREE.Group();
    this.root.add(skel);
    for (let i = 0; i < L.bones; i++) {
      const b = new THREE.Bone();
      b.position.set(0, 0, -i * L.S);
      skel.add(b);
      this.bones.push(b);
    }
    if (glb) { this.fromGlb(glb); return; }
    if (kind === 'normal') { this.fromScales(); return; }
    const sh = shared(kind);
    const R = L.R;
    const bodyMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0.04 });
    const body = new THREE.SkinnedMesh(sh.body, bodyMat);
    this.glowMat = new THREE.MeshStandardMaterial({ color: 0x120604, emissive: L.glow, emissiveIntensity: 1, roughness: 0.5 });
    const glow = new THREE.SkinnedMesh(sh.glow, this.glowMat);
    this.root.updateMatrixWorld(true);
    const skeleton = new THREE.Skeleton(this.bones);
    body.bind(skeleton);
    glow.bind(skeleton);
    for (const m of [body, glow]) { m.frustumCulled = false; this.root.add(m); }
    body.castShadow = true;
    body.receiveShadow = true;
    this.body = body;
    this.mats.push(bodyMat);

    // cabeça presa ao primeiro osso
    const head = (this.head = new THREE.Group());
    this.bones[0].add(head);
    const armor = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0.05 });
    const helm = new THREE.Mesh(sh.helm, armor);
    helm.castShadow = true;
    head.add(helm);
    const lipMat = new THREE.MeshStandardMaterial({ color: 0x5e2723, roughness: 0.55 });
    head.add(new THREE.Mesh(sh.lip, lipMat));
    const throatMat = new THREE.MeshStandardMaterial({ color: 0x3a0f0c, roughness: 0.45, emissive: 0x4a0804, emissiveIntensity: 0.5, side: THREE.BackSide });
    head.add(new THREE.Mesh(sh.throat, throatMat));
    this.gulletBase = new THREE.Color(kind === 'rei' ? 0xc8300c : 0xa82a10);
    this.gullet = new THREE.MeshBasicMaterial({ color: this.gulletBase.clone() });
    const gul = new THREE.Mesh(new THREE.CircleGeometry(0.4 * R, 14), this.gullet);
    gul.position.z = -0.05 * R;
    head.add(gul);
    const toothMat = new THREE.MeshStandardMaterial({ color: 0xd8cbb0, roughness: 0.35 });
    head.add(new THREE.Mesh(sh.teeth, toothMat));
    const petalMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.05, flatShading: true });
    for (let i = 0; i < L.petals; i++) {
      const a = (i / L.petals) * Math.PI * 2 + Math.PI / 2;
      const base = new THREE.Group();
      base.position.set(Math.cos(a) * 0.84 * R, Math.sin(a) * 0.84 * R * 0.92, 1.28 * R);
      base.rotation.z = a - Math.PI / 2;
      base.updateMatrix();
      const hinge = new THREE.Group();
      const m = new THREE.Mesh(sh.petal, petalMat);
      m.castShadow = true;
      hinge.add(m);
      base.add(hinge);
      head.add(base);
      this.petals.push(hinge);
      this.petalM.push(new THREE.Matrix4());
    }
    // pele esticada entre as pétalas: aberta, a boca vira um funil de carne só
    {
      const P = L.petals;
      const web = (this.web = new THREE.BufferGeometry());
      web.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P * WEB_U * WEB_C * 3), 3).setUsage(THREE.DynamicDrawUsage));
      const cols: number[] = [], idx: number[] = [];
      const fa = new THREE.Color(0x6a1c16), fb = new THREE.Color(0xb24a38), c = new THREE.Color();
      for (let g = 0; g < P; g++) {
        for (let j = 0; j < WEB_U; j++) {
          for (let k = 0; k < WEB_C; k++) {
            const t = k / (WEB_C - 1), u = j / (WEB_U - 1);
            // estrias de músculo ao longo da boca, mais escuras no fundo
            c.copy(fa).lerp(fb, (0.5 + 0.5 * Math.sin(t * 9.4 + g * 1.3)) * (0.35 + 0.65 * u));
            cols.push(c.r, c.g, c.b);
          }
        }
        const b = g * WEB_U * WEB_C;
        for (let j = 0; j < WEB_U - 1; j++) {
          for (let k = 0; k < WEB_C - 1; k++) {
            const a = b + j * WEB_C + k, n = a + WEB_C;
            idx.push(a, n, a + 1, n, n + 1, a + 1);
          }
        }
      }
      web.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
      web.setIndex(idx);
      // por dentro carne molhada; por fora a mesma cor da blindagem
      const inMat = (this.fleshMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.38, metalness: 0.05, emissive: 0x3a0804, emissiveIntensity: 0.4 }));
      const outMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(L.flank).lerp(new THREE.Color(L.dorsal), 0.5).multiplyScalar(0.8), roughness: 0.75, side: THREE.BackSide });
      for (const m of [inMat, outMat]) {
        const mesh = new THREE.Mesh(web, m);
        mesh.frustumCulled = false;
        head.add(mesh);
      }
      this.mats.push(outMat);
    }
    const tMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45 });
    for (let i = 0; i < L.tendrils; i++) {
      const a = (i / L.tendrils) * Math.PI * 2 + 0.4;
      const piv = new THREE.Group();
      piv.position.set(Math.cos(a) * 0.22 * R, Math.sin(a) * 0.22 * R, 0.12 * R);
      piv.add(new THREE.Mesh(sh.tendril, tMat));
      head.add(piv);
      this.tendrils.push(piv);
    }
    const crownMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 });
    const crown = new THREE.Mesh(sh.crown, crownMat);
    crown.castShadow = true;
    head.add(crown);
    const earMat = new THREE.MeshStandardMaterial({ color: 0x7c6266, roughness: 0.3, metalness: 0.05, emissive: 0x1a080c, emissiveIntensity: 0.5 });
    for (const side of [-1, 1]) {
      const ear = new THREE.Mesh(sh.ear, earMat);
      ear.position.set(side * R * 0.9, R * 0.08, R * 0.12);
      if (side < 0) ear.rotation.y = Math.PI;
      head.add(ear);
    }
    this.mats.push(armor, petalMat, lipMat);
  }

  /** Monta a minhoca de escamas (ver `scaleWorm.ts`). */
  private fromScales() {
    const L = this.look, geo = scaleWorm(L);
    const armor = scaleMat();
    this.glowMat = new THREE.MeshStandardMaterial({ color: 0x120604, emissive: L.glow, emissiveIntensity: 1, roughness: 0.5 });
    const body = (this.body = new THREE.SkinnedMesh(geo.body, armor));
    const glow = new THREE.SkinnedMesh(geo.pores, this.glowMat);
    this.root.updateMatrixWorld(true);
    const skeleton = new THREE.Skeleton(this.bones);
    for (const m of [body, glow]) { m.bind(skeleton); m.frustumCulled = false; this.root.add(m); }
    body.castShadow = true;
    body.receiveShadow = true;
    const head = (this.head = new THREE.Group());
    this.bones[0].add(head);
    const plates = new THREE.Mesh(geo.plates, armor);
    this.fleshMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, emissive: 0x3a0804, emissiveIntensity: 0.4, side: THREE.DoubleSide });
    const mouth = new THREE.Mesh(geo.mouth, this.fleshMat);
    this.gulletBase = new THREE.Color(0x4a1206);
    this.gullet = new THREE.MeshBasicMaterial({ color: this.gulletBase.clone() });
    head.add(plates, mouth, new THREE.Mesh(geo.gullet, this.gullet));
    plates.castShadow = plates.receiveShadow = mouth.receiveShadow = true;
    this.jaws.push(plates, mouth);
    this.mats.push(armor);
  }

  /** Monta a rei com as peças do `minhoca.glb` (ver `wormGlb.ts`). */
  private fromGlb(glb: GlbWormParts) {
    const skeleton = new THREE.Skeleton(this.bones);
    const bodyMat = vcolMat();
    this.glowMat = new THREE.MeshStandardMaterial({ color: 0x120604, emissive: 0xff8a2a, emissiveIntensity: 1, roughness: 0.5 });
    const body = (this.body = new THREE.SkinnedMesh(glb.body, bodyMat));
    const glow = new THREE.SkinnedMesh(glb.pores, this.glowMat);
    this.root.updateMatrixWorld(true);
    body.bind(skeleton);
    glow.bind(skeleton);
    for (const m of [body, glow]) { m.frustumCulled = false; this.root.add(m); }
    body.castShadow = true;
    body.receiveShadow = true;
    // cabeça presa ao primeiro osso
    const head = (this.head = new THREE.Group());
    this.bones[0].add(head);
    const tpl = glb.head.clone(true);
    head.add(tpl);
    const armor = vcolMat({ metalness: 0.05 });
    const petalMat = vcolMat({ metalness: 0.05 });
    // a garganta é virada para dentro de propósito: só aparece olhando a boca
    this.fleshMat = vcolMat({ emissive: 0x3a0804, emissiveIntensity: 0.4 });
    this.gulletBase = new THREE.Color(0xff4a1a);
    this.gullet = new THREE.MeshBasicMaterial({ color: this.gulletBase.clone() });
    const tMat = vcolMat();
    tpl.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const n = m.name;
      m.material = n.includes('gullet') ? this.gullet : n.includes('throat') ? this.fleshMat : n.includes('tendril') ? tMat : n.includes('petal') ? petalMat : armor;
      if (n.includes('helm') || n.includes('horns') || n.includes('petal')) m.castShadow = true;
    });
    for (let i = 0; i < this.look.petals; i++) {
      const p = tpl.getObjectByName(`wrm_petal_${i}`);
      if (p) { this.petals.push(p as THREE.Group); this.petalM.push(new THREE.Matrix4()); }
    }
    for (let i = 0; i < this.look.tendrils; i++) {
      const t = tpl.getObjectByName(`wrm_tendril_${i}`);
      if (t) this.tendrils.push(t as THREE.Group);
    }
    this.mats.push(bodyMat, armor, petalMat);
  }

  /**
   * Estica o corpo pelos pontos (`pts[i]` = osso i, a cabeça primeiro) e vira a
   * cabeça para `dir`. As costas ficam para cima sempre que dá (sem torcer o corpo).
   */
  pose(pts: THREE.Vector3[], dir: THREE.Vector3) {
    const n = this.bones.length;
    // a cabeça: costas para cima; reta para cima ou para baixo, mantém a de antes
    vz.copy(dir).normalize();
    vy.set(0, 1, 0).addScaledVector(vz, -vz.y);
    if (vy.lengthSq() < 0.04) vy.copy(this.headUp).addScaledVector(vz, -this.headUp.dot(vz));
    vy.normalize();
    this.headUp.lerp(vy, 0.35).addScaledVector(vz, -this.headUp.dot(vz)).normalize();
    let up = this.headUp.clone();
    for (let i = 0; i < n; i++) {
      const b = this.bones[i];
      b.position.copy(pts[i]);
      if (i === 0) vz.copy(dir).normalize();
      else {
        vz.subVectors(pts[i - 1], pts[i]);
        if (vz.lengthSq() < 1e-8) vz.copy(dir);
        vz.normalize();
      }
      // leva as costas do osso da frente para este (sem girar em volta do corpo)
      up.addScaledVector(vz, -up.dot(vz));
      if (up.lengthSq() < 1e-6) up.set(0, 1, 0).addScaledVector(vz, -vz.y);
      up.normalize();
      vy.copy(up);
      vx.crossVectors(vy, vz).normalize();
      tmpBasis.makeBasis(vx, vy, vz);
      b.quaternion.setFromRotationMatrix(tmpBasis);
    }
    this.root.updateMatrixWorld(true);
  }

  animate(dt: number, s: WormAnim) {
    // onda de contração passando pelo corpo (mais rápida andando)
    this.wave += dt * (1.2 + s.speed * 0.35);
    for (let i = 1; i < this.bones.length; i++) {
      const k = 1 + 0.055 * Math.sin(this.wave * 2.4 - i * 0.7) * (1 - s.dead);
      this.bones[i].scale.set(k, k, 1);
    }
    const open = THREE.MathUtils.clamp(s.open, 0, 1);
    this.petals.forEach((p, i) => {
      const jitter = Math.sin(s.time * 7 + i * 1.7) * 0.05 * open;
      p.rotation.x = 0.55 - open * 0.95 + jitter + s.dead * 0.3;
    });
    this.updateWeb(open);
    for (const j of this.jaws) {
      const m = j.morphTargetInfluences!;
      // a borda ondula sem parar e a garganta torce (engolindo)
      const w = s.time * 2.3, live = (0.35 + open * 0.65) * (1 - s.dead);
      m[MORPHS.close] = Math.max(0, 1 - open - s.dead * 0.35);
      m[MORPHS.waveA] = Math.cos(w) * live;
      m[MORPHS.waveB] = Math.sin(w) * live;
      if (m.length > MORPHS.twist) m[MORPHS.twist] = Math.sin(s.time * 1.3) * live;
    }
    this.tendrils.forEach((t, i) => {
      const w = s.time * (2.2 + i * 0.37);
      t.rotation.x = Math.sin(w) * 0.35 * open - 0.1;
      t.rotation.y = Math.cos(w * 1.3 + i) * 0.4 * open;
      const out = 0.25 + open * 0.75 * (1 - s.dead);
      t.scale.setScalar(Math.max(0.05, out));
    });
    // poros acesos: respiram devagar e acendem quando ela ouve
    const pulse = 0.5 + 0.5 * Math.sin(s.time * (1.4 + s.listen * 5));
    this.glowMat.emissiveIntensity = (0.45 + s.listen * 1.3 + pulse * (0.25 + s.listen * 0.5)) * (1 - s.dead);
    this.gullet.color.copy(this.gulletBase).multiplyScalar((0.2 + open * 0.9) * (1 - s.dead * 0.9));
    // um fundo de luz fria no couro (no céu preto de Cinza ela não vira só
    // uma silhueta) e o vermelho do golpe por cima
    for (const m of this.mats) {
      m.emissive.copy(FILL).lerp(RED, Math.min(1, s.flash * 1.5));
      m.emissiveIntensity = 1 - s.dead * 0.6 + s.flash * 0.9;
    }
    // a carne da boca acende com a garganta (e com o golpe)
    this.fleshMat.emissiveIntensity = (0.15 + open * 0.6) * (1 - s.dead * 0.8) + s.flash * 0.6;
  }

  /** Estica a pele de cada vão entre duas pétalas, das bordas delas, afundando um pouco no meio. */
  private updateWeb(open: number) {
    if (!this.web) return;
    const L = this.look, P = L.petals, R = L.R;
    const pos = this.web.attributes.position as THREE.BufferAttribute;
    const mats = this.petalM;
    this.petals.forEach((h, i) => { h.updateMatrix(); mats[i].multiplyMatrices(h.parent!.matrix, h.matrix); });
    const sag = 0.1 + 0.12 * open;
    for (let g = 0; g < P; g++) {
      const ma = mats[g], mb = mats[(g + 1) % P];
      for (let j = 0; j < WEB_U; j++) {
        const u = (j / (WEB_U - 1)) * 0.74;
        // a borda de `g` voltada para a pétala seguinte é a do lado −x
        petalEdge(L, u, -1, wa).applyMatrix4(ma);
        petalEdge(L, u, 1, wb).applyMatrix4(mb);
        for (let k = 0; k < WEB_C; k++) {
          const t = k / (WEB_C - 1), bow = 4 * t * (1 - t);
          wp.lerpVectors(wa, wb, t);
          const kk = 1 - sag * bow * (u / 0.74);
          wp.x *= kk;
          wp.y *= kk;
          wp.z -= bow * 0.1 * R * (u / 0.74);
          pos.setXYZ(((g * WEB_U) + j) * WEB_C + k, wp.x, wp.y, wp.z);
        }
      }
    }
    pos.needsUpdate = true;
    this.web.computeVertexNormals();
  }

  dispose() {
    this.root.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
      if (m) (Array.isArray(m) ? m : [m]).forEach((x) => x.dispose());
    });
    (this.body.skeleton as THREE.Skeleton).dispose();
  }
}
