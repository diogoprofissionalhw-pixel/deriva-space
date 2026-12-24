import * as THREE from 'three';
import { config } from '../core/Settings';
import { RIPPLES, WIND_DIR, WIND_K, WIND_T, softTexture } from './greyDesert';

/**
 * Detalhe fino do chão dos planetas, gerado na hora (sem arquivos de imagem):
 * uma textura que se repete com ondinhas de areia, rachaduras de gelo
 * ou musgo, aplicada por projeção nos três eixos (triplanar) em coordenadas do
 * mundo. Ela muda a cor (variação, sujeira), o brilho (rugosidade) e a luz
 * (relevo pequeno), em duas escalas e com uma terceira bem larga que quebra a
 * repetição. Funciona em malhas comuns e instanciadas (pedras, rochas).
 */

interface Look {
  /** Metros por repetição: detalhe fino, médio e manchas largas. */
  fine: number; coarse: number; macro: number;
  /** Força da variação de cor e do relevo fino. */
  albedo: number; bump: number;
  /** Rugosidade multiplicada entre [a, b] conforme a textura (gelo liso x neve). */
  rough: [number, number];
  /** Cor das rachaduras (gelo) ou do musgo e quanto ela aparece. */
  tint: number; tintK: number;
  /** Giro (rad) entre a escala fina e a média; pequeno quando a textura tem direção (ondas de areia). */
  turn?: number;
  /** Areia correndo no chão com o vento. */
  wind?: boolean;
}

const LOOKS: Record<string, Look> = {
  cinza: { fine: 7.5, coarse: 31, macro: 260, albedo: 0.26, bump: 0.78, rough: [0.95, 1.05], tint: 0x000000, tintK: 0, turn: 0.14, wind: true },
  hydra: { fine: 5, coarse: 28, macro: 210, albedo: 0.15, bump: 0.12, rough: [0.75, 1.5], tint: 0x2f6fae, tintK: 0.2 },
  vesper: { fine: 4, coarse: 17, macro: 150, albedo: 0.2, bump: 0.18, rough: [0.9, 1.05], tint: 0x1d6a5c, tintK: 0.32 },
};

/** Origem das coordenadas do detalhe (perto do pouso, para não perder precisão longe do centro do mundo). */
export const detailOrigin = { value: new THREE.Vector3() };

const N = 512;
const textures = new Map<string, THREE.DataTexture>();

function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}
const sm = (t: number) => t * t * (3 - 2 * t);
const wrap = (v: number) => ((v % N) + N) % N;

/** Ruído de valor que se repete a cada N px (`px` × `py` casas), somado em `out`. */
function vnoise(px: number, py: number, R: () => number, out: Float32Array, amp: number) {
  const L = new Float32Array(px * py);
  for (let i = 0; i < L.length; i++) L[i] = R() * 2 - 1;
  for (let y = 0; y < N; y++) {
    const fy = (y / N) * py, j = Math.floor(fy), ty = sm(fy - j), j1 = (j + 1) % py;
    for (let x = 0; x < N; x++) {
      const fx = (x / N) * px, i = Math.floor(fx), tx = sm(fx - i), i1 = (i + 1) % px;
      const a = L[j * px + i], b = L[j * px + i1], c = L[j1 * px + i], d = L[j1 * px + i1];
      out[y * N + x] += amp * (a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty);
    }
  }
}

/** Soma de oitavas: [casas, amplitude] (anisotrópico com `stretch` > 1). */
function fbm(R: () => number, octaves: [number, number][], stretch = 1) {
  const out = new Float32Array(N * N);
  for (const [p, a] of octaves) vnoise(p, Math.max(1, Math.round(p * stretch)), R, out, a);
  return out;
}

/** Voronoi que se repete: distância ao ponto mais perto (f1), ao segundo (f2) e um número por célula. */
function voronoi(G: number, R: () => number) {
  const cell = N / G;
  const px = new Float32Array(G * G), py = new Float32Array(G * G), val = new Float32Array(G * G);
  for (let i = 0; i < G * G; i++) { px[i] = R(); py[i] = R(); val[i] = R(); }
  const f1 = new Float32Array(N * N), f2 = new Float32Array(N * N), id = new Float32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const ci = Math.floor(x / cell), cj = Math.floor(y / cell);
    let d1 = 1e9, d2 = 1e9, v = 0;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const ii = ci + di, jj = cj + dj;
      const k = ((jj + G) % G) * G + ((ii + G) % G);
      const qx = (ii + px[k]) * cell, qy = (jj + py[k]) * cell;
      const d = Math.hypot(x - qx, y - qy) / cell;
      if (d < d1) { d2 = d1; d1 = d; v = val[k]; } else if (d < d2) d2 = d;
    }
    const k = y * N + x;
    f1[k] = d1; f2[k] = d2; id[k] = v;
  }
  return { f1, f2, id };
}

/** Carimba uma forma redonda (raio irregular) que se repete nas bordas. */
function stamp(cx: number, cy: number, r: number, R: () => number, fn: (k: number, d: number) => void) {
  const p1 = R() * 6.28, p2 = R() * 6.28, w1 = 0.12 + R() * 0.18, w2 = R() * 0.12;
  const rr = Math.ceil(r * 1.4);
  for (let y = -rr; y <= rr; y++) for (let x = -rr; x <= rr; x++) {
    const a = Math.atan2(y, x);
    const rad = r * (1 + w1 * Math.sin(3 * a + p1) + w2 * Math.sin(5 * a + p2));
    const d = Math.hypot(x, y) / rad;
    if (d < 1) fn(wrap(Math.round(cy) + y) * N + wrap(Math.round(cx) + x), d);
  }
}

/**
 * Areia: ondinhas do vento (cristas compridas, de través no vento, que se dividem e
 * se juntam), mais fracas em algumas manchas, e o grão fino. Sem pedras nem crateras.
 */
function genCinza(R: () => number) {
  const H = fbm(R, [[3, 2.2], [6, 1]]);
  const A = fbm(R, [[5, 0.05], [20, 0.03]]);
  const warp = fbm(R, [[3, 1.5], [6, 0.9], [12, 0.45], [24, 0.15]]), calm = fbm(R, [[3, 1], [6, 0.6]]);
  const [a, b] = RIPPLES, T = (Math.PI * 2) / N;
  // crista fina e vale largo, com o lado de sotavento mais íngreme
  const wave = (p: number) => { const s = Math.sin(p + 0.35 * Math.cos(p)); return (Math.exp(s * 1.1) - 1.26) * 0.62; };
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const k = y * N + x, w = warp[k];
    // duas ondas de passo quase igual: onde se desencontram, a crista se divide
    const f = wave((a * x + b * y) * T + w * 2.4) * 0.72 + wave(((a + 3) * x + (b - 3) * y) * T + w * 2.9 + 1.7) * 0.4;
    const m = 0.35 + 0.65 * sm(Math.min(1, Math.max(0, calm[k] * 0.8 + 0.6)));
    H[k] += f * m * 2.1;
    A[k] += 0.5 + f * m * 0.09;
  }
  vnoise(256, 256, R, A, 0.05);
  return { H, A, M: new Float32Array(N * N), strength: 0.5 };
}

/** Gelo e neve: ondas do vento, rachaduras azuis grandes e finas, neve solta por cima. */
function genHydra(R: () => number) {
  const H = fbm(R, [[2, 5], [4, 2.6], [8, 1.3], [16, 0.6], [64, 0.25], [128, 0.15]], 4);
  const snow = fbm(R, [[3, 1], [6, 0.5], [12, 0.25]]);
  // onde as rachaduras aparecem: só em parte das bordas (gelo de verdade não é um piso de lajotas)
  const seen1 = fbm(R, [[4, 1], [8, 0.5]]), seen2 = fbm(R, [[6, 1], [12, 0.5]]);
  const A = new Float32Array(N * N), M = new Float32Array(N * N);
  const big = voronoi(5, R), small = voronoi(13, R);
  const warp = fbm(R, [[16, 1], [32, 0.5]]);
  for (let k = 0; k < N * N; k++) {
    const e1 = big.f2[k] - big.f1[k] + warp[k] * 0.025, e2 = small.f2[k] - small.f1[k] + warp[k] * 0.02;
    const v1 = sm(Math.min(1, Math.max(0, (seen1[k] + 0.05) * 3))), v2 = sm(Math.min(1, Math.max(0, (seen2[k] - 0.1) * 3)));
    const c1 = e1 < 0.05 ? (1 - e1 / 0.05) ** 2 * v1 : 0;
    const c2 = e2 < 0.035 ? (1 - e2 / 0.035) ** 2 * 0.55 * v2 : 0;
    const crack = Math.max(c1, c2);
    const s = sm(Math.min(1, Math.max(0, snow[k] * 1.8 + 0.5)));
    H[k] -= crack * 2.2 * (1 - s * 0.6) - s * 1.4;
    M[k] = crack * (1 - s * 0.8);
    A[k] = 0.4 + s * 0.38 - crack * 0.14 + (big.id[k] - 0.5) * 0.05;
  }
  vnoise(256, 256, R, A, 0.04);
  return { H, A, M, strength: 0.45 };
}

/** Solo de selva alienígena: torrões, almofadas de musgo, raízes finas e cascalho. */
function genVesper(R: () => number) {
  const H = fbm(R, [[4, 4], [8, 2], [16, 1], [32, 0.6], [64, 0.35], [128, 0.2]]);
  const A = fbm(R, [[5, 0.08], [20, 0.06], [80, 0.05]]);
  const M = new Float32Array(N * N);
  for (let i = 0; i < A.length; i++) A[i] += 0.47;
  const cush = voronoi(11, R);
  for (let k = 0; k < N * N; k++) {
    const c = Math.max(0, 1 - cush.f1[k] * 1.7);
    if (cush.id[k] > 0.42) { H[k] += Math.pow(c, 0.6) * 3.2; M[k] = Math.min(1, c * 2.5); A[k] += c * 0.12; }
  }
  for (let n = 0; n < 45; n++) {
    let x = R() * N, y = R() * N, a = R() * 6.28;
    for (let s = 0; s < 70; s++) {
      a += (R() - 0.5) * 0.6;
      x += Math.cos(a) * 1.6; y += Math.sin(a) * 1.6;
      stamp(x, y, 1.3, R, (k, d) => { H[k] += 0.9 * (1 - d * d); A[k] = Math.min(A[k], 0.28 + d * 0.15); });
    }
  }
  for (let n = 0; n < 260; n++) {
    const alb = 0.3 + R() * 0.4, r = 1 + R() * 2.4;
    stamp(R() * N, R() * N, r, R, (k, d) => { H[k] += r * 0.7 * Math.sqrt(1 - d * d); A[k] = alb; });
  }
  return { H, A, M, strength: 0.5 };
}

/** Textura do planeta (gerada uma vez): RG = inclinação do relevo, B = cor, A = rachadura/musgo/pedra. */
export function detailTexture(planet: string): THREE.DataTexture {
  const key = LOOKS[planet] ? planet : 'cinza';
  let tex = textures.get(key);
  if (tex) return tex;
  const R = rng(key === 'hydra' ? 9133 : key === 'vesper' ? 4471 : 2203);
  const { H, A, M, strength } = key === 'hydra' ? genHydra(R) : key === 'vesper' ? genVesper(R) : genCinza(R);
  const data = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const k = y * N + x;
    const dx = (H[y * N + wrap(x + 1)] - H[y * N + wrap(x - 1)]) * 0.5 * strength;
    const dy = (H[wrap(y + 1) * N + x] - H[wrap(y - 1) * N + x]) * 0.5 * strength;
    const l = Math.hypot(dx, dy, 1);
    data[k * 4] = Math.round((-dx / l * 0.5 + 0.5) * 255);
    data[k * 4 + 1] = Math.round((-dy / l * 0.5 + 0.5) * 255);
    data[k * 4 + 2] = Math.round(Math.min(1, Math.max(0, A[k])) * 255);
    data[k * 4 + 3] = Math.round(Math.min(1, Math.max(0, M[k])) * 255);
  }
  tex = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = config.quality === 'baixa' ? 2 : 8;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  textures.set(key, tex);
  return tex;
}

const VERT_HEAD = /* glsl */ `
uniform vec3 uDetOrigin;
varying vec3 vDetW;
varying vec3 vDetN;
`;

const FRAG_HEAD = /* glsl */ `
uniform sampler2D uDetTex;
uniform vec4 uDetA;
uniform vec4 uDetB;
uniform vec3 uDetTint;
uniform vec3 uDetOrigin;
varying vec3 vDetW;
varying vec3 vDetN;
vec4 detSample( vec3 p, vec3 w, float s, out vec3 off ) {
  // só lê as direções que aparecem (chão quase plano = 1 leitura em vez de 3); com
  // textureGrad o nível de detalhe continua certo dentro do if
  vec3 q = p * s, dx = dFdx( q ), dy = dFdy( q );
  vec4 a = vec4( 0.5 ), b = vec4( 0.5 ), c = vec4( 0.5 );
  if ( w.x > 0.0 ) a = textureGrad( uDetTex, q.zy, dx.zy, dy.zy );
  if ( w.y > 0.0 ) b = textureGrad( uDetTex, q.xz, dx.xz, dy.xz );
  if ( w.z > 0.0 ) c = textureGrad( uDetTex, q.xy, dx.xy, dy.xy );
  vec2 na = a.xy * 2.0 - 1.0, nb = b.xy * 2.0 - 1.0, nc = c.xy * 2.0 - 1.0;
  off = vec3( 0.0, na.y, na.x ) * w.x + vec3( nb.x, 0.0, nb.y ) * w.y + vec3( nc.x, nc.y, 0.0 ) * w.z;
  return a * w.x + b * w.y + c * w.z;
}
`;

/** Areia rasteira: riscos claros que correm no chão com o vento (some longe, nas paredes e no escuro das cavernas). */
const FRAG_WIND_HEAD = /* glsl */ `
uniform sampler2D uSandTex;
uniform float uSandT;
uniform float uSandK;
`;
const FRAG_WIND = (occ: boolean) => /* glsl */ `
{
  vec2 sw = vec2( dot( vDetW.xz, vec2( ${WIND_DIR.x.toFixed(5)}, ${WIND_DIR.z.toFixed(5)} ) ), dot( vDetW.xz, vec2( ${(-WIND_DIR.z).toFixed(5)}, ${WIND_DIR.x.toFixed(5)} ) ) );
  float s1 = texture2D( uSandTex, vec2( sw.x * 0.011 - uSandT * 0.085, sw.y * 0.075 ) ).r;
  float s2 = texture2D( uSandTex, vec2( sw.x * 0.0032 - uSandT * 0.021, sw.y * 0.011 + 0.3 ) ).r;
  float run = smoothstep( 0.5, 0.74, s1 ) * smoothstep( 0.4, 0.62, s2 ) * uSandK * smoothstep( 0.55, 0.85, detN0.y ) * ( 1.0 - smoothstep( 140.0, 420.0, detDist ) )${occ ? ' * vOcc' : ''};
  diffuseColor.rgb = mix( diffuseColor.rgb, min( diffuseColor.rgb * 1.3 + 0.05, 0.9 ), min( run * 0.75, 0.9 ) );
}
`;

/** Depois da cor do material: mistura o detalhe (duas escalas e manchas largas). */
const FRAG_COLOR = /* glsl */ `
vec3 detN0 = normalize( vDetN );
vec3 detWt = pow( abs( detN0 ), vec3( 4.0 ) );
detWt = max( detWt / ( detWt.x + detWt.y + detWt.z ) - 0.03, 0.0 );
detWt /= ( detWt.x + detWt.y + detWt.z );
vec3 detOffA, detOffB;
vec4 detA = detSample( vDetW, detWt, uDetA.x, detOffA );
const float DET_C = 0.8253356, DET_S = 0.5646425;
vec3 detPR = vec3( DET_C * vDetW.x - DET_S * vDetW.z, vDetW.y, DET_S * vDetW.x + DET_C * vDetW.z );
vec3 detNR = vec3( DET_C * detN0.x - DET_S * detN0.z, detN0.y, DET_S * detN0.x + DET_C * detN0.z );
vec3 detWR = pow( abs( detNR ), vec3( 4.0 ) );
detWR = max( detWR / ( detWR.x + detWR.y + detWR.z ) - 0.03, 0.0 );
detWR /= ( detWR.x + detWR.y + detWR.z );
vec4 detB = detSample( detPR, detWR, uDetA.y, detOffB );
detOffB = vec3( DET_C * detOffB.x + DET_S * detOffB.z, detOffB.y, -DET_S * detOffB.x + DET_C * detOffB.z );
float detMacro = texture2D( uDetTex, vDetW.xz * uDetB.w + vec2( 0.37, 0.71 ) ).b;
float detDist = length( vDetW - ( cameraPosition - uDetOrigin ) );
float detFade = 1.0 - smoothstep( 30.0, 160.0, detDist );
float detAlb = ( detA.b - 0.5 ) * ( 0.35 + 0.65 * detFade ) + ( detB.b - 0.5 ) * 0.8 + ( detMacro - 0.5 ) * 0.9;
diffuseColor.rgb *= clamp( 1.0 + detAlb * uDetA.z * 2.0, 0.3, 1.7 );
float detMask = max( detA.a * ( 0.4 + 0.6 * detFade ), detB.a * 0.8 );
diffuseColor.rgb = mix( diffuseColor.rgb, uDetTint * ( 0.6 + detA.b ), detMask * uDetB.z );
float detRoughT = clamp( detA.b * 0.6 + detB.b * 0.4, 0.0, 1.0 );
`;

const FRAG_ROUGH = /* glsl */ `
roughnessFactor = clamp( roughnessFactor * mix( uDetB.x, uDetB.y, detRoughT ), 0.05, 1.0 );
`;

const FRAG_NORMAL = /* glsl */ `
{
  vec3 detWN = ( vec4( normal, 0.0 ) * viewMatrix ).xyz;
  detWN = normalize( detWN + ( detOffA * ( 0.25 + 0.75 * detFade ) + detOffB * 0.8 ) * uDetA.w );
  normal = normalize( ( viewMatrix * vec4( detWN, 0.0 ) ).xyz );
}
`;

/**
 * Põe o detalhe do chão do planeta num material padrão (encadeia com outro
 * `onBeforeCompile` que ele já tenha, como o da escuridão das cavernas).
 */
export function withDetail<T extends THREE.MeshStandardMaterial>(mat: T, planet: string, scale = 1): T {
  const look = LOOKS[planet] ?? LOOKS.cinza;
  const prev = mat.onBeforeCompile;
  const prevKey = mat.customProgramCacheKey.bind(mat);
  const uniforms = {
    uDetTex: { value: detailTexture(planet) },
    uDetA: { value: new THREE.Vector4(1 / (look.fine * scale), 1 / (look.coarse * scale), look.albedo, look.bump) },
    uDetB: { value: new THREE.Vector4(look.rough[0], look.rough[1], look.tintK, 1 / look.macro) },
    uDetTint: { value: new THREE.Color(look.tint) },
    uDetOrigin: detailOrigin,
  };
  mat.onBeforeCompile = (sh, r) => {
    prev.call(mat, sh, r);
    Object.assign(sh.uniforms, uniforms);
    if (look.wind) Object.assign(sh.uniforms, { uSandTex: { value: softTexture() }, uSandT: WIND_T, uSandK: WIND_K });
    const occ = sh.fragmentShader.includes('varying float vOcc');
    const turned = look.turn === undefined ? FRAG_COLOR : FRAG_COLOR.replace('DET_C = 0.8253356, DET_S = 0.5646425', `DET_C = ${Math.cos(look.turn).toFixed(7)}, DET_S = ${Math.sin(look.turn).toFixed(7)}`);
    sh.vertexShader = VERT_HEAD + sh.vertexShader
      .replace('#include <project_vertex>', '#include <project_vertex>\nvDetW = ( cameraPosition - uDetOrigin ) + ( vec4( mvPosition.xyz, 0.0 ) * viewMatrix ).xyz;')
      .replace('#include <defaultnormal_vertex>', '#include <defaultnormal_vertex>\nvDetN = ( vec4( transformedNormal, 0.0 ) * viewMatrix ).xyz;');
    sh.fragmentShader = FRAG_HEAD + (look.wind ? FRAG_WIND_HEAD : '') + sh.fragmentShader
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + turned + (look.wind ? FRAG_WIND(occ) : ''))
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + FRAG_ROUGH)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + FRAG_NORMAL);
  };
  mat.customProgramCacheKey = () => `${prevKey()}|det${look.wind ? '-areia' : ''}`;
  return mat;
}

/**
 * Sombreamento suave em malhas de triângulos soltos: cada canto recebe a média
 * das normais (e das cores) dos triângulos vizinhos que viram para o mesmo lado
 * (até `crease` graus); quinas vivas continuam vivas.
 */
export function smoothShade(geo: THREE.BufferGeometry, crease = 55) {
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const col = geo.attributes.color as THREE.BufferAttribute | undefined;
  const n = pos.count;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const faces: THREE.Vector3[] = [];
  for (let i = 0; i < n; i += 3) {
    a.fromBufferAttribute(pos, i); b.fromBufferAttribute(pos, i + 1); c.fromBufferAttribute(pos, i + 2);
    const f = c.clone().sub(b).cross(a.clone().sub(b));
    const area = f.length();
    faces.push(area > 1e-9 ? f.divideScalar(area) : new THREE.Vector3(0, 1, 0));
  }
  const groups = new Map<string, number[]>();
  for (let i = 0; i < n; i++) {
    const key = `${Math.round(pos.getX(i) * 100)},${Math.round(pos.getY(i) * 100)},${Math.round(pos.getZ(i) * 100)}`;
    let g = groups.get(key);
    if (!g) groups.set(key, (g = []));
    g.push(i);
  }
  const cos = Math.cos(THREE.MathUtils.degToRad(crease));
  const normals = new Float32Array(n * 3);
  const colors = col ? new Float32Array(n * 3) : null;
  const sum = new THREE.Vector3();
  for (const g of groups.values()) {
    for (const i of g) {
      const fi = faces[(i / 3) | 0];
      sum.set(0, 0, 0);
      let cr = 0, cg = 0, cb = 0, cn = 0;
      for (const j of g) {
        const fj = faces[(j / 3) | 0];
        if (fi.dot(fj) < cos) continue;
        sum.add(fj);
        if (col) { cr += col.getX(j); cg += col.getY(j); cb += col.getZ(j); cn++; }
      }
      sum.normalize();
      normals[i * 3] = sum.x; normals[i * 3 + 1] = sum.y; normals[i * 3 + 2] = sum.z;
      if (colors && cn) { colors[i * 3] = cr / cn; colors[i * 3 + 1] = cg / cn; colors[i * 3 + 2] = cb / cn; }
    }
  }
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  if (colors) geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
}
