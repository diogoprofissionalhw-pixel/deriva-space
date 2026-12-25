import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { vesperPack } from '../resources/vesperPack';
import { buildHydraBelt, buildHydraBeltBand, BELT_OUT } from './hydraBelt';
import { PLANETS, type PlanetDef } from './planets';
import { startAlisiaPack } from '../resources/alisiaPack';
import { arquipelago, ilhaPartes, nuvensGlobo } from './alisia/globo';
import { hullPanel, wreckMat, WRECK_COLORS } from './wrecks';

/**
 * Planetas vistos do espaço: globos com relevo de verdade (dunas, gelo,
 * morros) pintados com as cores do chão, brilho de atmosfera e, quando a
 * plataforma chega perto, uma área detalhada embaixo dela com pedras, espinhos
 * de gelo ou árvores — o chão do planeta, só que redondo.
 */

// ─── Relevo ─────────────────────────────────────────────────────────────

/** Ruído de valor 3D com oitavas, em [-1, 1] (determinístico por semente). */
function makeNoise3(seed: number) {
  const hash = (x: number, y: number, z: number) => {
    let h = (x * 374761393 + y * 668265263 + z * 1440662683 + seed * 982451653) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
  };
  const sm = (t: number) => t * t * (3 - 2 * t);
  const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
  const value = (x: number, y: number, z: number) => {
    const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
    const u = sm(x - xi), v = sm(y - yi), w = sm(z - zi);
    const a = lerp(lerp(hash(xi, yi, zi), hash(xi + 1, yi, zi), u), lerp(hash(xi, yi + 1, zi), hash(xi + 1, yi + 1, zi), u), v);
    const b = lerp(lerp(hash(xi, yi, zi + 1), hash(xi + 1, yi, zi + 1), u), lerp(hash(xi, yi + 1, zi + 1), hash(xi + 1, yi + 1, zi + 1), u), v);
    return lerp(a, b, w);
  };
  return (x: number, y: number, z: number, oct = 3) => {
    let s = 0, amp = 1, f = 1, norm = 0;
    for (let o = 0; o < oct; o++) { s += value(x * f, y * f, z * f) * amp; norm += amp; amp *= 0.5; f *= 2.03; }
    return (s / norm) * 2 - 1;
  };
}

interface Terrain { n: ReturnType<typeof makeNoise3>; pal: THREE.Color[] }
const terrains = new Map<string, Terrain>();

function terrain(p: PlanetDef): Terrain {
  let t = terrains.get(p.id);
  if (t) return t;
  const seed = p.id === 'cinza' ? 11 : p.id === 'hydra' ? 23 : p.id === 'alisia' ? 53 : 37;
  const extra = p.id === 'hydra' ? [0x6fa8cc] : p.id === 'vesper' ? [0x1fb8a8, 0xff6ae6] : p.id === 'alisia' ? [0x2f7fc4, 0x55b4dc, 0xd8c890, 0x2f6a34] : [];
  t = { n: makeNoise3(seed), pal: [...p.chao, ...extra].map((c) => new THREE.Color(c)) };
  terrains.set(p.id, t);
  return t;
}

/**
 * Altura do chão (m) acima do raio na direção `d` (unitária, a partir do centro).
 * `fine` (0..1) soma os detalhes pequenos (só na área perto da plataforma).
 */
export function planetHeight(p: PlanetDef, d: THREE.Vector3, fine = 0): number {
  const t = terrain(p);
  const R = p.raio, rel = p.relevo, n = t.n;
  const x = d.x * R, y = d.y * R, z = d.z * R;
  let h: number;
  if (p.id === 'cinza') {
    // dunas: cristas compridas, de través no vento, e serras baixas de vez em quando
    const w = n(x / 260 + 4, y / 260, z / 260, 2);
    const crest = 1 - Math.abs(n(x / 80 + w * 1.5, y / 150, z / 210, 2));
    const serra = Math.max(0, n(x / 330 - 20, y / 330, z / 330) - 0.12);
    h = w * rel * 1.5 + crest ** 3 * rel * 0.9 + serra * (1 - Math.abs(n(x / 90, y / 90, z / 90))) * rel * 5 - rel * 0.4;
  } else if (p.id === 'hydra') {
    const ridge = 1 - Math.abs(n(x / 180, y / 180, z / 180));
    h = n(x / 320 + 4, y / 320, z / 320) * rel * 1.6 + ridge ** 4 * rel * 2.2 - rel * 0.6;
  } else if (p.id === 'alisia') {
    // planície ondulada, morros redondos e a água toda no mesmo nível (rios largos e lagos)
    const { rio, terra } = alisiaAgua(n, x, y, z), serra = Math.max(0, n(x / 190 - 9, y / 190, z / 190) - 0.22);
    h = terra * rel * 1.6 + n(x / 85 + 7, y / 85, z / 85) * rel * 0.5 + serra * rel * 14;
    h = THREE.MathUtils.lerp(-AGUA - 0.5, h + rel * 0.5, rio);
    if (h <= -AGUA + 0.6) return -AGUA;
  } else {
    h = n(x / 260, y / 260, z / 260) * rel * 2.6 + n(x / 85 + 7, y / 85, z / 85) * rel;
  }
  if (fine > 0 && p.id === 'cinza') h += n(x / 30 + 31, y / 30, z / 60, 2) * 0.2 * rel * fine;
  else if (fine > 0) h += (n(x / 30 + 31, y / 30, z / 30, 2) * 0.55 + n(x / 11 + 57, y / 11, z / 11, 2) * 0.2) * rel * fine;
  return h;
}

/** Nível da água de Alísia no globo (m abaixo do raio) e onde ela passa: `rio` 0 = leito, 1 = terra firme. */
const AGUA = 3.4;
function alisiaAgua(n: Terrain['n'], x: number, y: number, z: number) {
  const curva = Math.abs(n(x / 520 + 40, y / 520, z / 520, 2)), terra = n(x / 380, y / 380, z / 380, 2);
  return { terra, rio: Math.min(THREE.MathUtils.smoothstep(curva, 0.022, 0.075), THREE.MathUtils.smoothstep(terra, -0.46, -0.3)) };
}

const _d = new THREE.Vector3();
/** Distância (m) da posição até o chão do planeta, com o relevo. */
export function surfaceAltitude(pos: THREE.Vector3, p: PlanetDef) {
  _d.copy(pos).sub(p.pos);
  const len = _d.length();
  if (len < 1e-3) return -p.raio;
  _d.divideScalar(len);
  return len - p.raio - planetHeight(p, _d, 1);
}

/** Cor do chão na direção `d` com altura `h` (mesma paleta do terreno de perto). */
function paint(p: PlanetDef, d: THREE.Vector3, h: number, out: THREE.Color) {
  const t = terrain(p);
  const R = p.raio, pal = t.pal;
  const k = THREE.MathUtils.clamp(h / (p.relevo * 2), -1, 1);
  out.copy(pal[0]).lerp(k > 0 ? pal[1] : pal[2], Math.abs(k));
  const x = d.x * R, y = d.y * R, z = d.z * R;
  if (p.id === 'vesper') {
    // manchas de mata luminosa
    const m = t.n(x / 140 + 77, y / 140, z / 140, 2);
    if (m > 0.16) out.lerp(m > 0.3 ? pal[4] : pal[3], Math.min(0.5, (m - 0.16) * 3));
  } else if (p.id === 'alisia') {
    if (h <= -AGUA + 0.01) { out.copy(pal[3]).lerp(pal[4], 0.5 + 0.5 * t.n(x / 60, y / 60, z / 60, 2)); return; }
    // mata fechada em manchas, pedra nos morros e areia na beira d'água
    const m = t.n(x / 150 + 77, y / 150, z / 150, 2);
    out.copy(pal[1]).lerp(pal[0], 0.5 + 0.5 * t.n(x / 55, y / 55, z / 55, 2));
    if (m > 0.05) out.lerp(pal[6], Math.min(0.75, (m - 0.05) * 4));
    out.lerp(pal[2], THREE.MathUtils.smoothstep(h, 13, 24) * 0.85);
    out.lerp(pal[5], (1 - THREE.MathUtils.smoothstep(h, -AGUA, -AGUA + 2.2)) * 0.8);
  } else if (p.id === 'hydra') {
    // fendas azuis nas cristas de gelo
    const ridge = 1 - Math.abs(t.n(x / 180, y / 180, z / 180));
    if (ridge > 0.9) out.lerp(pal[3], Math.min(0.8, (ridge - 0.9) * 7));
  }
  out.offsetHSL(0, 0, t.n(x / 25 + 300, y / 25, z / 25, 2) * 0.05);
}

/** Cores por face (visual low-poly) de uma malha não indexada em volta do centro. */
function paintFaces(p: PlanetDef, geo: THREE.BufferGeometry, heights: Float32Array) {
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const cols = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  const d = new THREE.Vector3(), e = new THREE.Vector3();
  for (let i = 0; i < pos.count; i += 3) {
    d.fromBufferAttribute(pos, i).add(e.fromBufferAttribute(pos, i + 1)).add(e.fromBufferAttribute(pos, i + 2)).normalize();
    paint(p, d, (heights[i] + heights[i + 1] + heights[i + 2]) / 3, c);
    for (let k = 0; k < 3; k++) cols.set([c.r, c.g, c.b], (i + k) * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
}

/** Globo inteiro (raio 1) com relevo, em `detail` subdivisões do icosaedro. */
function globeGeometry(p: PlanetDef, detail: number) {
  const geo = new THREE.IcosahedronGeometry(1, detail);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const heights = new Float32Array(pos.count);
  const cache = new Map<string, number>();
  const d = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    d.fromBufferAttribute(pos, i).normalize();
    const key = `${d.x.toFixed(5)},${d.y.toFixed(5)},${d.z.toFixed(5)}`;
    let h = cache.get(key);
    if (h === undefined) { h = planetHeight(p, d); cache.set(key, h); }
    heights[i] = h;
    const s = 1 + h / p.raio;
    pos.setXYZ(i, d.x * s, d.y * s, d.z * s);
  }
  geo.computeVertexNormals();
  paintFaces(p, geo, heights);
  return geo;
}

const groundMaterial = (p: PlanetDef, extra: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({
  vertexColors: true, flatShading: true, roughness: p.id === 'hydra' ? 0.45 : 0.9, metalness: 0, ...extra,
});

const HALO_VS = 'varying vec3 vN; varying vec3 vV; void main(){ vN = normalize(normalMatrix*normal); vec4 mv = modelViewMatrix*vec4(position,1.0); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }';

/**
 * Atmosfera: anel brilhante em volta do globo (de dentro dele, uma faixa no
 * horizonte) e névoa na borda do disco. Todos os planetas têm, na cor deles.
 */
function addHalo(p: PlanetDef, g: THREE.Group, strength = 1) {
  const thin = p.atmosfera === null ? 0.7 : 1;
  const outer = new THREE.Mesh(new THREE.SphereGeometry(1 + p.haloAltura / p.raio, 64, 32), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.BackSide,
    uniforms: { uColor: { value: new THREE.Color(p.halo) }, uK: { value: strength * thin } },
    vertexShader: HALO_VS,
    fragmentShader: 'uniform vec3 uColor; uniform float uK; varying vec3 vN; varying vec3 vV; void main(){ float f = pow(clamp(1.0 - abs(dot(vN, vV)), 0.0, 1.0), 2.5) * uK; gl_FragColor = vec4(uColor, f); }',
  }));
  const limb = new THREE.Mesh(new THREE.SphereGeometry(1 + (p.haloAltura * 0.35) / p.raio, 64, 32), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uColor: { value: new THREE.Color(p.halo) }, uK: { value: 0.6 * strength * thin } },
    vertexShader: HALO_VS,
    fragmentShader: 'uniform vec3 uColor; uniform float uK; varying vec3 vN; varying vec3 vV; void main(){ float f = pow(clamp(1.0 - dot(vN, vV), 0.0, 1.0), 3.0) * uK; gl_FragColor = vec4(uColor, f); }',
  }));
  g.add(outer, limb);
  return [outer, limb];
}

// ─── Área detalhada perto da plataforma ─────────────────────────────────

/** Abaixo desta altitude (m) aparece o chão detalhado embaixo da plataforma. */
const NEAR_ON = 1600;
/** Raio (m, sobre a superfície) da área detalhada e da decoração. */
const capRadius = (p: PlanetDef) => Math.min(1300, p.raio * 0.8);
const decorRadius = (p: PlanetDef) => Math.min(650, capRadius(p) * 0.7);
/** A área detalhada é refeita quando o ponto embaixo da plataforma anda isso (m). */
const REBUILD = 110;

interface DecorKind { parts: [THREE.BufferGeometry, THREE.Material][]; spacing: number; scale: [number, number]; sink: number; tilt: number; pts?: Float32Array }
const decorKinds = new Map<string, DecorKind[]>();

function kinds(p: PlanetDef): DecorKind[] {
  let k = decorKinds.get(p.id);
  if (k) return k;
  const mat = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial({ flatShading: true, roughness: 0.85, ...o });
  if (p.id === 'cinza') {
    k = []; // só areia
  } else if (p.id === 'alisia') {
    k = alisiaKinds(mat);
  } else if (p.id === 'hydra') {
    const fuselage = new THREE.CylinderGeometry(2, 2.3, 10, 10, 1, true, 0.5, 5.2);
    fuselage.rotateZ(Math.PI / 2);
    const spike = new THREE.ConeGeometry(0.8, 6, 6);
    spike.translate(0, 3, 0);
    k = [
      { parts: [[spike, mat({ color: 0xcdeeff, roughness: 0.1, emissive: 0x2a6a9a, emissiveIntensity: 0.25, transparent: true, opacity: 0.85 })]], spacing: 24, scale: [0.8, 3.2], sink: 0, tilt: 0.5 },
      { parts: [[new THREE.BoxGeometry(2, 1.4, 2), mat({ color: 0xeaf6ff, roughness: 0.3 })]], spacing: 30, scale: [1, 3], sink: 0.3, tilt: 0.9 },
      // destroços de naves (vistos na descida): chapas cravadas e cascos caídos
      { parts: [[hullPanel(4), wreckMat(WRECK_COLORS.hull)]], spacing: 60, scale: [1.6, 3.2], sink: 0, tilt: 0.5 },
      { parts: [[hullPanel(5), wreckMat(WRECK_COLORS.paint)]], spacing: 110, scale: [1.6, 3], sink: 0, tilt: 0.5 },
      { parts: [[fuselage, wreckMat(WRECK_COLORS.hull)]], spacing: 170, scale: [1, 1.8], sink: 0.8, tilt: 0.3 },
    ];
  } else {
    const trunk = new THREE.CylinderGeometry(0.25, 0.5, 9, 7);
    trunk.translate(0, 4.5, 0);
    const cap = new THREE.SphereGeometry(2.2, 9, 5, 0, Math.PI * 2, 0, Math.PI / 2);
    cap.translate(0, 8.8, 0);
    const trunkMat = mat({ color: 0x3a2350, roughness: 0.9 });
    k = [
      { parts: [[trunk, trunkMat], [cap, mat({ color: 0x1a1030, emissive: 0x1fd8c0, emissiveIntensity: 1.2 })]], spacing: 28, scale: [0.8, 1.8], sink: 0, tilt: 0.25 },
      { parts: [[trunk, trunkMat], [cap, mat({ color: 0x1a1030, emissive: 0xff5ae0, emissiveIntensity: 1.1 })]], spacing: 36, scale: [0.8, 1.7], sink: 0, tilt: 0.25 },
      { parts: [[new THREE.SphereGeometry(0.5, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x220a30, emissive: 0x7ae8ff, emissiveIntensity: 1.6 })]], spacing: 22, scale: [0.8, 2.2], sink: 0, tilt: 0.3 },
    ];
  }
  decorKinds.set(p.id, k);
  return k;
}

/** Mata, pedras, cristais e as ilhas flutuantes com cipós e cachoeira, vistos na descida em Alísia. */
function alisiaKinds(mat: (o: THREE.MeshStandardMaterialParameters) => THREE.MeshStandardMaterial): DecorKind[] {
  const tronco = new THREE.CylinderGeometry(0.35, 0.6, 7, 6).translate(0, 3.5, 0), troncoM = mat({ color: 0x5b4028 });
  const copa = mergeGeometries([[0, 9, 0, 3.4], [2, 7.6, 0.8, 2.3], [-1.7, 7.9, -1.1, 2.5]].map(([x, y, z, r]) => new THREE.IcosahedronGeometry(r, 1).scale(1, 0.75, 1).translate(x, y, z)))!;
  const cristal = new THREE.ConeGeometry(0.7, 4.5, 6).translate(0, 2, 0);
  return [
    { parts: [[tronco, troncoM], [copa, mat({ color: 0x4e8a3a })]], spacing: 27, scale: [0.8, 1.7], sink: 0.2, tilt: 0.12 },
    { parts: [[tronco, troncoM], [copa, mat({ color: 0x86a83e })]], spacing: 44, scale: [0.7, 1.4], sink: 0.2, tilt: 0.12 },
    { parts: [[new THREE.IcosahedronGeometry(1.5, 1).scale(1, 0.75, 1), mat({ color: 0x8d8a80 })]], spacing: 52, scale: [0.7, 2.6], sink: 0.4, tilt: 0.6 },
    { parts: [[cristal, mat({ color: 0x3fb8c8, emissive: 0x2ad8e8, emissiveIntensity: 0.9, roughness: 0.15 })]], spacing: 130, scale: [0.8, 2], sink: 0.1, tilt: 0.6 },
    { parts: ilhaPartes(), spacing: 175, scale: [0.85, 1.35], sink: -46, tilt: 0 },
  ];
}

/**
 * Pontos fixos no planeta para um tipo de decoração (espiral de Fibonacci com
 * um pouco de sorteio): direção x, y, z + escala, giro e inclinação sorteados.
 */
function decorPoints(p: PlanetDef, kind: DecorKind, salt: number) {
  if (kind.pts) return kind.pts;
  const n = Math.round((4 * Math.PI * p.raio * p.raio) / (kind.spacing * kind.spacing));
  const pts = new Float32Array(n * 6);
  let s = 977 * (salt + 1) + p.raio;
  const R = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const jit = (kind.spacing * 0.45) / p.raio;
  const v = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    const y = 1 - (2 * (i + 0.5)) / n, r = Math.sqrt(1 - y * y), a = i * 2.399963;
    v.set(Math.cos(a) * r + (R() - 0.5) * jit, y + (R() - 0.5) * jit, Math.sin(a) * r + (R() - 0.5) * jit).normalize();
    pts.set([v.x, v.y, v.z, R(), R(), R()], i * 6);
  }
  kind.pts = pts;
  return pts;
}

/**
 * Chão detalhado em volta da direção `s`: grade quadrada no plano tangente,
 * fina no meio (~4–7 m) e cada vez mais espaçada para as bordas, dobrada sobre a esfera.
 */
function capMesh(p: PlanetDef, s: THREE.Vector3, mat: THREE.Material) {
  const R = p.raio, capR = capRadius(p);
  const e1 = new THREE.Vector3().crossVectors(s, Math.abs(s.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0)).normalize();
  const e2 = new THREE.Vector3().crossVectors(s, e1);
  const N = 64, W = 2 * N + 1;
  const warp = (i: number) => { const u = (i - N) / N; return Math.sign(u) * capR * (0.35 * Math.abs(u) + 0.65 * u * u); };
  const P = new Float32Array(W * W * 3), H = new Float32Array(W * W);
  const d = new THREE.Vector3();
  for (let i = 0; i < W; i++) for (let j = 0; j < W; j++) {
    const X = warp(i), Y = warp(j), rho = Math.hypot(X, Y), th = rho / R;
    if (rho < 1e-6) d.copy(s);
    else d.copy(s).multiplyScalar(Math.cos(th)).addScaledVector(e1, (X / rho) * Math.sin(th)).addScaledVector(e2, (Y / rho) * Math.sin(th)).normalize();
    const fine = 1 - THREE.MathUtils.smoothstep(rho, capR * 0.55, capR * 0.88);
    // nas bordas o detalhado fica um pouco acima do globo (que está mais fundo, ver polygonOffset)
    const h = planetHeight(p, d, fine) + 2 * THREE.MathUtils.smoothstep(rho, capR * 0.5, capR * 0.85);
    const o = i * W + j;
    H[o] = h;
    P.set([d.x * (R + h), d.y * (R + h), d.z * (R + h)], o * 3);
  }
  const pos: number[] = [], hs: number[] = [];
  const put = (i: number, j: number) => { const o = i * W + j; pos.push(P[o * 3], P[o * 3 + 1], P[o * 3 + 2]); hs.push(H[o]); };
  for (let i = 0; i < W - 1; i++) for (let j = 0; j < W - 1; j++) {
    // diagonal alternada: sem listras numa direção só
    if ((i + j) % 2) { put(i, j); put(i + 1, j); put(i, j + 1); put(i + 1, j); put(i + 1, j + 1); put(i, j + 1); }
    else { put(i, j); put(i + 1, j); put(i + 1, j + 1); put(i, j); put(i + 1, j + 1); put(i, j + 1); }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  paintFaces(p, geo, Float32Array.from(hs));
  return new THREE.Mesh(geo, mat);
}

/** Decoração (instâncias) a até `decorRadius` m da direção `s`. */
function capDecor(p: PlanetDef, s: THREE.Vector3) {
  const R = p.raio, capR = capRadius(p);
  const cosMax = Math.cos(decorRadius(p) / R);
  const out: THREE.InstancedMesh[] = [];
  const up = new THREE.Vector3(0, 1, 0), d = new THREE.Vector3(), q = new THREE.Quaternion(), ql = new THREE.Quaternion(), e = new THREE.Euler();
  const m = new THREE.Matrix4(), scl = new THREE.Vector3(), at = new THREE.Vector3();
  kinds(p).forEach((kind, ki) => {
    const pts = decorPoints(p, kind, ki);
    const mats: THREE.Matrix4[] = [];
    for (let i = 0; i < pts.length; i += 6) {
      const dot = pts[i] * s.x + pts[i + 1] * s.y + pts[i + 2] * s.z;
      if (dot < cosMax) continue;
      d.set(pts[i], pts[i + 1], pts[i + 2]);
      const rho = Math.acos(Math.min(1, dot)) * R;
      const sc = kind.scale[0] + pts[i + 3] * (kind.scale[1] - kind.scale[0]);
      const h = planetHeight(p, d, 1 - THREE.MathUtils.smoothstep(rho, capR * 0.55, capR * 0.88)) - kind.sink * sc;
      q.setFromUnitVectors(up, d).multiply(ql.setFromEuler(e.set((pts[i + 5] - 0.5) * kind.tilt, pts[i + 4] * 6.28, (pts[i + 5] - 0.5) * kind.tilt * 0.7)));
      mats.push(m.compose(at.copy(d).multiplyScalar(R + h), q, scl.setScalar(sc)).clone());
    }
    for (const [geo, mat] of kind.parts) {
      const inst = new THREE.InstancedMesh(geo, mat, Math.max(1, mats.length));
      inst.count = mats.length;
      mats.forEach((mm, k) => inst.setMatrixAt(k, mm));
      inst.computeBoundingSphere();
      out.push(inst);
    }
  });
  return out;
}

// ─── Globos no espaço ───────────────────────────────────────────────────

/**
 * Globos dos planetas vistos do espaço. Quando estão além do alcance da
 * câmera, são desenhados mais perto e menores, na mesma direção e com o
 * mesmo tamanho aparente (impostor) — assim aparecem mesmo a 16 km.
 * Perto de um planeta, o pedaço embaixo da plataforma ganha o chão detalhado
 * (o globo abre um buraco ali, para os dois não se sobreporem).
 */
export function buildPlanetGlobes(scene: THREE.Scene) {
  const group = new THREE.Group();
  scene.add(group);
  const items = PLANETS.map((p) => {
    const g = new THREE.Group();
    const hole = { uDir: { value: new THREE.Vector3(0, 1, 0) }, uCos: { value: 2 } };
    const mat = groundMaterial(p, { polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 4 });
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uHoleDir = hole.uDir;
      sh.uniforms.uHoleCos = hole.uCos;
      sh.vertexShader = 'varying vec3 vSphDir;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vSphDir = position;');
      sh.fragmentShader = 'uniform vec3 uHoleDir;\nuniform float uHoleCos;\nvarying vec3 vSphDir;\n'
        + sh.fragmentShader.replace('void main() {', 'void main() {\n  if (dot(normalize(vSphDir), uHoleDir) > uHoleCos) discard;');
    };
    const detail = p.raio < 1200 ? 40 : p.raio < 1800 ? 50 : 58;
    g.add(new THREE.Mesh(globeGeometry(p, detail), mat));
    addHalo(p, g, p.id === 'alisia' ? 0.5 : 1);
    // Hydra: cinturão de asteroides em órbita (gira junto com o tempo)
    const belt = p.id === 'hydra' ? buildHydraBelt() : null;
    if (belt) g.add(belt.group);
    // Alísia: arquipélago de ilhas flutuantes em volta do globo e nuvens que andam
    const nuvens = p.id === 'alisia' ? nuvensGlobo(p.raio) : null;
    if (nuvens) g.add(nuvens.mesh, ...arquipelago(p.raio));
    group.add(g);
    // chão detalhado (em metros, em volta do centro do planeta)
    const near = new THREE.Group();
    near.position.copy(p.pos);
    group.add(near);
    return { p, g, hole, near, belt, nuvens, nearMat: groundMaterial(p), at: null as THREE.Vector3 | null };
  });
  const clearNear = (it: (typeof items)[number]) => {
    for (const o of [...it.near.children]) { it.near.remove(o); if ((o as THREE.Mesh).isMesh && !(o as THREE.InstancedMesh).isInstancedMesh) (o as THREE.Mesh).geometry.dispose(); else (o as THREE.InstancedMesh).dispose?.(); }
    it.at = null;
    it.hole.uCos.value = 2;
  };
  // impostor: o globo (e o cinturão, se houver) cabe inteiro antes do plano de corte (9000 m)
  const maxFor = (p: PlanetDef) => (p.id === 'hydra' ? Math.min(7000, 8800 - BELT_OUT * p.raio) : 7000);
  const dir = new THREE.Vector3();
  return {
    group,
    update(cam: THREE.Vector3, t = performance.now() / 1000) {
      for (const it of items) {
        const { p, g } = it;
        it.belt?.update(t);
        const dist = cam.distanceTo(p.pos);
        it.nuvens?.update(t, dist - p.raio);
        // o mundo de Alísia é grande: começa a baixar quando a nave está a caminho
        if (it.nuvens && group.visible && dist - p.raio < 5000) void startAlisiaPack();
        const MAX = maxFor(p);
        const k = dist > MAX ? MAX / dist : 1;
        g.position.copy(cam).lerp(p.pos, k);
        g.scale.setScalar(p.raio * k);
        // chão detalhado embaixo da plataforma
        if (k === 1 && dist - p.raio < NEAR_ON) {
          dir.copy(cam).sub(p.pos).normalize();
          if (!it.at || it.at.angleTo(dir) * p.raio > REBUILD) {
            clearNear(it);
            it.at = dir.clone();
            it.near.add(capMesh(p, it.at, it.nearMat), ...capDecor(p, it.at));
            it.hole.uDir.value.copy(it.at);
            it.hole.uCos.value = Math.cos((capRadius(p) * 0.9) / p.raio);
          }
        } else if (it.at && dist - p.raio > NEAR_ON + 150) clearNear(it);
      }
    },
  };
}

// ─── Planetas no céu de quem está num planeta ───────────────────────────

/** Distância (m) em que os planetas do céu são desenhados, em volta da câmera. */
const SKY_R = 800;

/**
 * Os outros planetas no céu de quem está num planeta. Fixos: a direção na
 * horizontal é a de verdade, a altura no céu é escolhida para ficarem à vista
 * (o mais perto mais alto) e o tamanho é o aparente. Em planeta com ar ficam
 * pálidos, como uma lua de dia.
 */
export function buildSkyPlanets(scene: THREE.Scene) {
  const group = new THREE.Group();
  group.visible = false;
  scene.add(group);
  const items = PLANETS.map((p) => {
    const g = new THREE.Group();
    const mat = groundMaterial(p, { emissive: 0x2a2c30 });
    g.add(new THREE.Mesh(globeGeometry(p, 14), mat));
    addHalo(p, g, 1.2);
    if (p.id === 'hydra') g.add(buildHydraBeltBand(0.55).group);
    g.traverse((o) => {
      o.renderOrder = -9;
      const m = (o as THREE.Mesh).material as (THREE.Material & { fog?: boolean }) | undefined;
      if (m) { m.depthWrite = false; m.fog = false; }
    });
    group.add(g);
    return { p, g, mat };
  });
  return {
    group,
    /** Mostra o céu visto de `home` (ou esconde, no espaço). */
    show(home: PlanetDef | null) {
      // de Hydra não aparecem: o céu de aurora fica limpo (Vesper parecia uma galáxia roxa e
      // Cinza uma bolha, segundo a avaliação do plano Hydra 2.0)
      // nem de Vesper com o céu do pacote do Blender (os planetas já estão pintados nele)
      group.visible = !!home && home.id !== 'hydra' && !(home.id === 'vesper' && vesperPack.sky);
      if (!home) return;
      const others = items.filter((i) => i.p !== home).sort((a, b) => a.p.pos.distanceTo(home.pos) - b.p.pos.distanceTo(home.pos));
      // em Cinza as nuvens deixam passar só Hydra, a mais perto, como uma lua pálida
      for (const i of items) i.g.visible = i.p !== home && !(home.id === 'cinza' && i.p.id !== 'hydra');
      others.forEach((i, n) => {
        const d = i.p.pos.clone().sub(home.pos);
        const az = Math.atan2(d.x, d.z);
        const el = n === 0 ? 0.42 : 0.24;
        const dir = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
        const ang = Math.asin(Math.min(0.5, i.p.raio / d.length()));
        i.g.position.copy(dir).multiplyScalar(SKY_R);
        i.g.scale.setScalar(SKY_R * Math.tan(ang));
        const pale = home.atmosfera !== null;
        i.mat.transparent = pale;
        i.mat.opacity = home.id === 'cinza' ? 0.3 : pale ? 0.55 : 1;
        // atrás das nuvens: só o disco claro, sem halo nem cinturão
        const veiled = home.id === 'cinza';
        i.mat.emissive.setHex(veiled ? 0x9a9ba0 : 0x2a2c30);
        i.g.children.forEach((c, k) => { c.visible = k === 0 || !veiled; });
        i.mat.needsUpdate = true;
      });
    },
    update(cam: THREE.Vector3) {
      if (group.visible) group.position.copy(cam);
    },
  };
}
