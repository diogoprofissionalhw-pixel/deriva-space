import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Peças de naves destruídas (Hydra): chapas de casco tortas, costelas de
 * estrutura, canos, bocais de motor e sucata miúda. Tudo em tamanho ~1–4 m
 * (a escala vem de quem espalha). As naves vêm do cinturão de asteroides:
 * batem nas rochas, perdem a órbita e caem no gelo.
 */

function seeded(seed: number) {
  let s = seed;
  return () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
}

/** Amassa a peça: cada ponto anda um pouco (cópias do mesmo ponto andam juntas, sem rachar). */
function dent(geo: THREE.BufferGeometry, amount: number, seed: number) {
  const r = seeded(seed);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const seen = new Map<string, [number, number, number]>();
  for (let i = 0; i < pos.count; i++) {
    const key = `${pos.getX(i).toFixed(3)},${pos.getY(i).toFixed(3)},${pos.getZ(i).toFixed(3)}`;
    let d = seen.get(key);
    if (!d) { d = [(r() - 0.5) * amount, (r() - 0.5) * amount, (r() - 0.5) * amount]; seen.set(key, d); }
    pos.setXYZ(i, pos.getX(i) + d[0], pos.getY(i) + d[1], pos.getZ(i) + d[2]);
  }
  geo.computeVertexNormals();
  return geo;
}

/** Só posição e normal (para juntar peças de origens diferentes). */
function plain(geo: THREE.BufferGeometry) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
  return g;
}

function join(parts: THREE.BufferGeometry[]) {
  const geo = mergeGeometries(parts.map(plain))!;
  geo.computeVertexNormals();
  return geo;
}

/**
 * Chapa curva de casco cravada no chão, com a borda de cima rasgada.
 * Base em y = 0, ~2,6 m de largura e 2,4 m de altura.
 */
export function hullPanel(seed = 1) {
  const R = 2.2, H = 2.4;
  const geo = new THREE.CylinderGeometry(R, R, H, 14, 6, true, -0.65, 1.3);
  geo.translate(0, H / 2, -R);
  const r = seeded(seed * 31 + 7);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    // a borda de cima rasgada e a de baixo enterrada
    if (pos.getY(i) > H - 0.05) pos.setY(i, H - r() * 1.1);
    else if (pos.getY(i) < 0.05) pos.setY(i, -0.4);
    // amassado de impacto no meio
    else { const x = pos.getX(i), y = pos.getY(i) - H * 0.45; pos.setZ(i, pos.getZ(i) + Math.exp(-(x * x + y * y) / 0.5) * 0.22); }
  }
  return dent(geo, 0.06, seed);
}

/** Pedaço de fuselagem (tubo partido, aberto de um lado) deitado no chão, ~5 m. */
export function hullSection(seed = 1) {
  const r = seeded(seed * 13 + 5);
  // aberto de lado (em cima fica inteiro, para a neve assentar)
  const geo = new THREE.CylinderGeometry(1.6, 1.7, 5, 18, 6, true, 0.7, Math.PI * 2 - 1.4);
  geo.rotateZ(-Math.PI / 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  // pontas rasgadas
  for (let i = 0; i < pos.count; i++) if (Math.abs(pos.getX(i)) > 2.45) pos.setX(i, pos.getX(i) - Math.sign(pos.getX(i)) * r() * 1.2);
  geo.translate(0, 0.9, 0);
  return dent(geo, 0.16, seed);
}

/** Bocal de motor torto, meio enterrado de lado. */
export function nozzle(seed = 2) {
  const pts = [[0.42, 1.5], [0.46, 1.25], [0.62, 0.9], [0.9, 0.45], [1.15, 0]].map(([x, y]) => new THREE.Vector2(x, y));
  const geo = new THREE.LatheGeometry(pts, 20);
  geo.translate(0, -0.6, 0);
  geo.rotateX(1.25);
  return dent(geo, 0.08, seed);
}

/** Raio de cada costela (diminui para a ponta, como o casco afinando). */
const ribRad = (i: number) => 2.1 - i * 0.18;
/** Altura do topo da costela `i` (o arco nasce a 0,25 m abaixo do chão). */
const ribTop = (i: number) => -0.25 + ribRad(i) + 0.13;
/**
 * Quilha (viga de cima) apoiada no topo das costelas 0 a 3: desce junto com elas
 * e passa um pouco da costela 3, quebrada. (Antes ela era reta e ficava flutuando
 * em cima das costelas menores.)
 */
const KEEL = (() => {
  const z0 = -3.4, z1 = 2.1, ya = ribTop(0) - 0.06, yb = ribTop(3) - 0.06;
  const slope = (yb - ya) / 4.5; // da costela 0 (z = −3) à 3 (z = 1,5)
  const zc = (z0 + z1) / 2;
  return { len: z1 - z0, zc, yc: ya + (zc + 3) * slope, ang: -Math.atan(slope) };
})();
/** Pés das costelas no chão (cilindros de colisão `[x, z, raio, altura]`, por unidade de escala). */
export const RIB_LEGS: [number, number, number, number][] = [0, 1, 3].flatMap((i) => [-1, 1].map((sx) => [sx * ribRad(i), (i - 2) * 1.5, 0.24, 1.4] as [number, number, number, number]));

/** Costelas de estrutura saindo do chão, como o esqueleto de um casco. */
export function ribs(seed = 3) {
  const r = seeded(seed * 17 + 3);
  const parts: THREE.BufferGeometry[] = [];
  const n = 5;
  for (let i = 0; i < n; i++) {
    if (i === 2 && r() < 0.6) continue; // uma costela caída
    const arc = i === n - 1 ? Math.PI * (0.45 + r() * 0.25) : Math.PI;
    const t = new THREE.TorusGeometry(ribRad(i), 0.13, 6, 20, arc);
    t.translate(0, -0.25, (i - (n - 1) / 2) * 1.5);
    parts.push(t);
  }
  // viga de cima (a quilha), apoiada nas costelas e quebrada no fim
  const keel = new THREE.BoxGeometry(0.22, 0.22, KEEL.len);
  keel.rotateX(KEEL.ang);
  keel.translate(0, KEEL.yc, KEEL.zc);
  parts.push(keel);
  return dent(join(parts), 0.05, seed);
}

/** Cano com cotovelo, caído no chão. */
export function pipe(seed = 4) {
  const a = new THREE.CylinderGeometry(0.17, 0.17, 3.4, 10, 1, true);
  a.rotateZ(Math.PI / 2);
  a.translate(0, 0.12, 0);
  const b = new THREE.CylinderGeometry(0.17, 0.17, 1.6, 10, 1, true);
  b.rotateZ(-0.5);
  b.translate(2.0, 0.7, 0);
  const ring = new THREE.TorusGeometry(0.24, 0.07, 4, 8);
  ring.rotateY(Math.PI / 2);
  ring.translate(-1.7, 0.12, 0);
  return dent(join([a, b, ring]), 0.04, seed);
}

/** Sucata miúda: placa dobrada. */
export function scrapBit(seed = 5) {
  const geo = new THREE.BoxGeometry(1, 0.1, 0.7, 2, 1, 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) if (pos.getX(i) > 0.1) pos.setY(i, pos.getY(i) + pos.getX(i) * 0.5);
  return dent(geo, 0.08, seed);
}

/** Contêiner de carga amassado (caixa com reforços). */
export function crate(seed = 6) {
  const box = new THREE.BoxGeometry(2.4, 1.2, 1.2, 3, 2, 2);
  box.translate(0, 0.45, 0);
  const bands = [-0.9, 0, 0.9].map((x) => { const b = new THREE.BoxGeometry(0.12, 1.3, 1.3); b.translate(x, 0.45, 0); return b; });
  return dent(join([box, ...bands]), 0.1, seed);
}

/** Cores das peças: metal do casco, tinta laranja de aviso e queimado. */
export const WRECK_COLORS = { hull: 0x8a95a2, paint: 0xb8632c, burnt: 0x4b5059, frame: 0x5a636e };

/**
 * Material de metal (as peças abertas precisam dos dois lados), com o desgaste
 * desenhado no shader, no espaço local da peça (funciona em instâncias): emendas
 * de painel com rebites, ferrugem escorrida, fuligem, arranhões e, na tinta
 * laranja, lascas mostrando o metal. Sem textura nova.
 */
export function wreckMat(color: number, o: THREE.MeshStandardMaterialParameters = {}) {
  const m = new THREE.MeshStandardMaterial({ color, roughness: 0.62, metalness: 0.3, flatShading: true, side: THREE.DoubleSide, ...o });
  const painted = color === WRECK_COLORS.paint ? 1 : 0;
  const burnt = color === WRECK_COLORS.burnt ? 1 : 0;
  m.customProgramCacheKey = () => 'wreck-wear';
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uPaint = { value: painted };
    sh.uniforms.uBurnt = { value: burnt };
    sh.vertexShader = 'varying vec3 vLoc;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vLoc = position;');
    sh.fragmentShader = WEAR_HEAD + sh.fragmentShader
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + WEAR_COLOR)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = clamp(roughnessFactor + wRough, 0.15, 1.0);')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + WEAR_BUMP);
  };
  return m;
}

const WEAR_HEAD = /* glsl */ `
varying vec3 vLoc;
uniform float uPaint, uBurnt;
float w_h(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float w_n(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(w_h(i), w_h(i + vec3(1, 0, 0)), f.x), mix(w_h(i + vec3(0, 1, 0)), w_h(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(w_h(i + vec3(0, 0, 1)), w_h(i + vec3(1, 0, 1)), f.x), mix(w_h(i + vec3(0, 1, 1)), w_h(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float w_fbm(vec3 p) { return w_n(p) * 0.55 + w_n(p * 2.1) * 0.3 + w_n(p * 4.3) * 0.15; }
`;

// cor: emendas, rebites, ferrugem, fuligem, lascas (as variáveis servem também para o relevo)
const WEAR_COLOR = /* glsl */ `
  vec3 wp = vLoc;
  // emendas: grade de painéis 1,1 m × 0,8 m (nos três eixos, para servir em qualquer peça)
  vec3 g = abs(fract(wp / vec3(1.1, 0.8, 1.1)) - 0.5);
  float seam = 1.0 - smoothstep(0.0, 0.018, 0.5 - max(max(g.x, g.y), g.z));
  // rebites ao longo das emendas
  vec3 rv = fract(wp / 0.12) - 0.5;
  float near = 1.0 - smoothstep(0.03, 0.06, 0.5 - max(max(g.x, g.y), g.z));
  float rivet = near * (1.0 - smoothstep(0.12, 0.22, length(rv.xz + rv.yy * 0.0))) * step(0.5, fract(dot(floor(wp / 0.12), vec3(0.5, 0.5, 0.5))));
  float grime = w_fbm(wp * 1.3);
  float streak = w_fbm(vec3(wp.x * 7.0, wp.y * 0.35, wp.z * 7.0));      // ferrugem escorrendo
  float soot = smoothstep(0.55, 0.8, w_fbm(wp * 0.7 + 3.1)) + uBurnt * 0.5;
  float chip = uPaint * smoothstep(0.66, 0.7, w_fbm(wp * 6.5 + 7.0) * 0.8 + w_n(wp * 22.0) * 0.25);
  float scratch = smoothstep(0.93, 0.99, w_n(vec3(wp.x * 30.0, wp.y * 1.2, wp.z * 30.0)));
  vec3 base = diffuseColor.rgb;
  base = mix(base, vec3(0.36, 0.37, 0.39), chip);                     // metal por baixo da tinta
  base *= 0.82 + grime * 0.32;
  base = mix(base, vec3(0.38, 0.2, 0.1), smoothstep(0.55, 0.85, streak) * (0.55 - uBurnt * 0.3));
  base = mix(base, vec3(0.05, 0.05, 0.055), clamp(soot, 0.0, 0.85));
  base *= 1.0 - seam * 0.45;
  base = mix(base, base * 1.35 + 0.04, max(rivet, scratch * 0.6));
  diffuseColor.rgb = base;
  float wRough = chip * -0.2 + soot * 0.25 + scratch * -0.25 + rivet * -0.2;
  float wH = -seam * 0.6 + rivet * 0.5 - chip * 0.15 + grime * 0.08;
`;

const WEAR_BUMP = /* glsl */ `
  {
    vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition);
    vec3 r1 = cross(sy, normal), r2 = cross(normal, sx);
    float det = dot(sx, r1);
    vec3 grad = sign(det) * (dFdx(wH) * r1 + dFdy(wH) * r2);
    normal = normalize(abs(det) * normal - grad * 0.02);
  }
`;

// ─── Neve (Hydra é gelada: tudo que caiu ficou coberto) ────────────────

/**
 * Capa de neve por cima de um tubo deitado no eixo x: grossa no meio, fina nas
 * bordas e nas pontas. `thetaC` é o ângulo do meio da capa (−π/2 = em cima).
 */
export function snowCap(R: number, len: number, thetaC: number, half: number, thick: number, rand: () => number) {
  const geo = new THREE.CylinderGeometry(R, R, len, 12, 8, true, thetaC - half, half * 2);
  geo.rotateZ(-Math.PI / 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const th = Math.atan2(-y, z);
    const k = Math.max(0, 1 - Math.abs(th - thetaC) / half);
    const endK = 1 - THREE.MathUtils.smoothstep(Math.abs(x), len / 2 - Math.min(1.4, len * 0.25), len / 2);
    const r = R + 0.06 + thick * Math.pow(k, 0.6) * endK * (0.7 + 0.6 * rand());
    pos.setXYZ(i, x, (y / R) * r, (z / R) * r);
  }
  geo.computeVertexNormals();
  return geo;
}

/** Monte de neve (meia cúpula achatada e irregular). */
function mound(sx: number, sy: number, sz: number, x: number, y: number, z: number, seed: number) {
  const geo = new THREE.SphereGeometry(1, 10, 4, 0, Math.PI * 2, 0, Math.PI / 2);
  geo.scale(sx, sy, sz);
  geo.translate(x, y, z);
  return dent(geo, 0.12, seed);
}

/** Neve em cima do pedaço de fuselagem (`hullSection`). */
export function hullSectionSnow(seed = 1) {
  const geo = snowCap(1.66, 4.4, -Math.PI / 2, 0.95, 0.32, seeded(seed * 7 + 1));
  geo.translate(0, 0.9, 0);
  return geo;
}

/** Neve acumulada no pé da chapa de casco (do lado de fora da curva). */
export const panelDrift = (seed = 1) => mound(1.5, 0.55, 0.8, 0, -0.12, 0.3, seed);

/** Neve no pé do bocal de motor. */
export const nozzleDrift = (seed = 1) => mound(1.35, 0.5, 1.2, 0, -0.35, 0, seed);

/** Camada de neve em cima do contêiner (`crate`). */
export function crateSnow(seed = 1) {
  const geo = new THREE.BoxGeometry(2.5, 0.2, 1.25, 4, 1, 2);
  geo.translate(0, 1.18, 0);
  return dent(geo, 0.08, seed);
}

/** Neve em cima da viga de cima das costelas (`ribs`). */
export function keelSnow(seed = 1) {
  const geo = new THREE.BoxGeometry(0.42, 0.14, KEEL.len - 0.6, 1, 1, 4);
  geo.rotateX(KEEL.ang);
  geo.translate(0, KEEL.yc + 0.15, KEEL.zc - 0.2);
  return dent(geo, 0.05, seed);
}

/** Onde fica a neve da quilha (centro, inclinação e comprimento), para quem monta as costelas à mão. */
export const KEEL_SNOW = { y: KEEL.yc + 0.15, z: KEEL.zc - 0.2, ang: KEEL.ang, len: KEEL.len - 0.6 };

/** Material da neve. */
export const snowMat = () => new THREE.MeshStandardMaterial({ color: 0xe8f2fa, roughness: 0.75, emissive: 0x16405e, emissiveIntensity: 0.12 });

/** Monte de neve liso (meia cúpula com a borda no chão), tamanho 1. */
export function snowMound(rand: () => number) {
  const geo = new THREE.SphereGeometry(1, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const seen = new Map<string, number>();
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    if (y < 0.02) continue;
    const key = `${pos.getX(i).toFixed(3)},${y.toFixed(3)},${pos.getZ(i).toFixed(3)}`;
    let k = seen.get(key);
    if (k === undefined) { k = 0.85 + rand() * 0.3; seen.set(key, k); }
    pos.setXYZ(i, pos.getX(i) * k, y * k, pos.getZ(i) * k);
  }
  geo.computeVertexNormals();
  return geo;
}
