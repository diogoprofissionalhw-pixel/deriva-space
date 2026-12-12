import * as THREE from 'three';
import { config } from '../core/Settings';
import { AURORA_CURTAINS, type CurtainData } from './auroraSkyData';

/**
 * Céu de Hydra portado do arquivo do usuário `ceu_aurora.blend` (cena SCN_Aurora_Night):
 * o mundo WLD_Night_Sky_Stars (degradê azul-noite, brilho verde no horizonte do lado da
 * aurora, Via Láctea com poeira escura e três camadas de estrelas coloridas) e as três
 * cortinas de aurora (verde, verde-água e violeta) com o mesmo shader de emissão: raios
 * de ruído FBM que andam com o tempo (os drivers `frame·taxa + início` a 24 quadros/s).
 *
 * Tudo é calculado no referencial do Blender (X direita, Y para a frente da câmera, Z para
 * cima) e girado para o azimute `az0` do jogo. A Via Láctea (o ruído caro, 13 oitavas) é
 * assada uma vez numa textura; as estrelas são calculadas por pixel com tamanho mínimo de
 * um pixel e o brilho conservado, para não piscarem.
 *
 * Hydra 2.0: um sol baixo branco-dourado (disco e brilho na cúpula) e o mapa de ambiente
 * 360° (`env`, luz e reflexos do `scene.environment`) gerado aqui mesmo com o
 * `PMREMGenerator`: céu da aurora, sol, montanhas nevadas no horizonte e neve clara embaixo.
 * Não é o fundo visível (o céu animado continua sendo a cúpula e as cortinas).
 */

/** Ruído de Perlin como o do Blender (gradientes das 12 arestas, curva quíntica) e FBM normalizado. */
const NOISE = /* glsl */ `
  uint hsh(ivec3 c) {
    uvec3 u = uvec3(c);
    uint h = u.x * 73856093u ^ u.y * 19349663u ^ u.z * 83492791u;
    h ^= h >> 13u; h *= 0x5bd1e995u; h ^= h >> 15u;
    return h;
  }
  float grad3(uint h, vec3 p) {
    h &= 15u;
    float u = h < 8u ? p.x : p.y;
    float v = h < 4u ? p.y : (h == 12u || h == 14u ? p.x : p.z);
    return ((h & 1u) != 0u ? -u : u) + ((h & 2u) != 0u ? -v : v);
  }
  float perlin(vec3 p) {
    vec3 i = floor(p), f = p - i;
    vec3 w = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    ivec3 c = ivec3(i);
    float a = grad3(hsh(c), f);
    float b = grad3(hsh(c + ivec3(1, 0, 0)), f - vec3(1.0, 0.0, 0.0));
    float d = grad3(hsh(c + ivec3(0, 1, 0)), f - vec3(0.0, 1.0, 0.0));
    float e = grad3(hsh(c + ivec3(1, 1, 0)), f - vec3(1.0, 1.0, 0.0));
    float g = grad3(hsh(c + ivec3(0, 0, 1)), f - vec3(0.0, 0.0, 1.0));
    float h = grad3(hsh(c + ivec3(1, 0, 1)), f - vec3(1.0, 0.0, 1.0));
    float k = grad3(hsh(c + ivec3(0, 1, 1)), f - vec3(0.0, 1.0, 1.0));
    float l = grad3(hsh(c + ivec3(1, 1, 1)), f - vec3(1.0, 1.0, 1.0));
    return 0.982 * mix(mix(mix(a, b, w.x), mix(d, e, w.x), w.y), mix(mix(g, h, w.x), mix(k, l, w.x), w.y), w.z);
  }
`;

/** Base Blender → jogo, olhando para o azimute `az` (mesma convenção de `dirOf` em SurfaceMood). */
function basis(az: number) {
  const F = new THREE.Vector3(Math.sin(az), 0, Math.cos(az));
  const R = new THREE.Vector3(-Math.cos(az), 0, Math.sin(az));
  const U = new THREE.Vector3(0, 1, 0);
  return { F, R, U };
}

/* ------------------------------------------------------------------ Via Láctea */

/**
 * Faixa da Via Láctea do mundo do Blender: exp(−34,6·(d·eixo)²) × rampa(ruído 4, 12 oitavas)
 * × rampa(ruído 9, 8 oitavas). Assada só no hemisfério de cima (equiretangular no
 * referencial do Blender); guarda a raiz quadrada para ter precisão no escuro.
 */
const MILKY_AXIS = new THREE.Vector3(0.7211, 0.0501, 0.691);
let milkyRT: THREE.WebGLRenderTarget | null = null;

function bakeMilky(renderer: THREE.WebGLRenderer): THREE.Texture {
  if (milkyRT) return milkyRT.texture;
  const rt = new THREE.WebGLRenderTarget(2048, 512, {
    depthBuffer: false, generateMipmaps: false,
    minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
    wrapS: THREE.RepeatWrapping, wrapT: THREE.ClampToEdgeWrapping,
  });
  const mat = new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false,
    uniforms: { uAxis: { value: MILKY_AXIS } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `
      uniform vec3 uAxis; varying vec2 vUv;
      ${NOISE}
      // FBM normalizado do Blender: soma/amplitude total; as oitavas finas demais para a textura
      // ficam de fora (média zero), mas contam na amplitude total como no original
      float fbm(vec3 p, int oct, int detail, float rough) {
        float s = 0.0, amp = 1.0, mx = 0.0, sc = 1.0;
        for (int i = 0; i <= 12; i++) {
          if (i > detail) break;
          if (i < oct) s += perlin(p * sc) * amp;
          mx += amp; amp *= rough; sc *= 2.0;
        }
        return 0.5 * s / mx + 0.5;
      }
      void main(){
        float ph = vUv.x * 6.2831853, el = vUv.y * 1.5707963;
        vec3 d = vec3(cos(el) * cos(ph), cos(el) * sin(ph), sin(el));
        float t = dot(d, uAxis);
        float band = exp(-34.6021 * t * t);
        float m = 0.0;
        if (band > 0.0005) {
          float n1 = clamp((fbm(d * 4.0, 9, 12, 0.62) - 0.42) / 0.38, 0.0, 1.0);
          float n2 = mix(1.0, 0.2, clamp((fbm(d * 9.0, 8, 8, 0.55) - 0.45) / 0.17, 0.0, 1.0));
          m = band * n1 * n2;
        }
        gl_FragColor = vec4(sqrt(m), 0.0, 0.0, 1.0);
      }`,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const prev = renderer.getRenderTarget();
  renderer.setRenderTarget(rt);
  renderer.render(quad, cam);
  renderer.setRenderTarget(prev);
  quad.geometry.dispose();
  mat.dispose();
  milkyRT = rt;
  return rt.texture;
}

/* ------------------------------------------------------------------ cúpula */

const DOME_FRAG = /* glsl */ `
  uniform sampler2D uMilky; uniform mat3 uToB; uniform vec3 uAxis, uHaze, uStorm, uSunDir, uSunCol;
  uniform float uZA, uHA, uK, uHazeK;
  varying vec3 vDir;
  // hash de célula para as estrelas (3 valores em 0..1)
  vec3 h3(vec3 c, uint s) {
    uvec3 v = uvec3(ivec3(c)) * 1664525u + 1013904223u + s;
    v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
    v ^= v >> 16u;
    v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
    return vec3(v) * (1.0 / 4294967295.0);
  }
  // rampa da temperatura das estrelas (a mesma nas três camadas)
  vec3 starTint(float g) {
    vec3 a = vec3(0.62, 0.74, 1.0), b = vec3(0.92, 0.95, 1.0), c = vec3(1.0, 0.93, 0.8), d = vec3(1.0, 0.72, 0.45);
    return g < 0.35 ? mix(a, b, g / 0.35) : g < 0.7 ? mix(b, c, (g - 0.35) / 0.35) : mix(c, d, (g - 0.7) / 0.3);
  }
  // uma camada de estrelas: Voronoi F1 (célula mais perto), cor da célula decide se acende,
  // o brilho e a cor; o disco tem no mínimo ~1 pixel e o brilho é conservado (sem piscar)
  vec3 stars(vec3 d, float px, float scale, vec3 off, float thr, float pw, float rad, float mult, uint seed) {
    vec3 p = d * scale + off;
    vec3 b = floor(p - 0.5);
    float best = 9.0; vec3 bc = b;
    for (int i = 0; i < 8; i++) {
      vec3 c = b + vec3(float(i & 1), float((i >> 1) & 1), float((i >> 2) & 1));
      vec3 f = c + h3(c, seed);
      float dd = dot(p - f, p - f);
      if (dd < best) { best = dd; bc = c; }
    }
    vec3 col = h3(bc, seed + 7919u);
    if (col.r <= thr) return vec3(0.0);
    float r = clamp(px * scale, rad, 0.5);
    float shape = 1.0 - smoothstep(0.0, r, sqrt(best));
    return starTint(col.g) * shape * (rad * rad) / (r * r) * pow((col.r - thr) / (1.0 - thr), pw) * mult;
  }
  void main(){
    vec3 g = normalize(vDir);
    vec3 D = uToB * g;
    // tamanho do pixel na esfera (calculado antes de qualquer desvio)
    float px = length(fwidth(D)) * 0.75;
    float z = D.z;
    vec3 col = vec3(0.01, 0.016, 0.034) + vec3(-0.0088, -0.0142, -0.029) * smoothstep(-0.02, 0.55, z);
    col += vec3(0.004, 0.018, 0.009) * (1.0 - smoothstep(0.0, 0.3, z)) * clamp((D.y + 0.2) / 1.1, 0.0, 1.0);
    if (z > 0.0) {
      float mask = mix(0.12, 1.0, smoothstep(0.0, 0.14, z));
      float t = dot(D, uAxis);
      float band = exp(-34.6021 * t * t);
      float m = texture2D(uMilky, vec2(fract(atan(D.y, D.x) / 6.2831853), asin(clamp(z, 0.0, 1.0)) / 1.5707963)).r;
      vec3 s = stars(D, px, 260.0, vec3(11.3, 4.7, 8.1), 0.58, 3.5, 0.11, 18.0, 11u)
             + stars(D, px, 70.0, vec3(2.1, 19.3, 7.7), 0.86, 2.2, 0.045, 60.0, 23u);
      if (band > 0.02) s += stars(D, px, 420.0, vec3(31.7, 2.9, 13.3), 0.45, 3.0, 0.14, band * 4.0, 37u);
      col += (vec3(0.03, 0.026, 0.036) * m * m + min(s, vec3(2.5))) * mask * (1.0 - uK);
    }
    // névoa do horizonte (casa com a névoa do chão lá longe) e tempestade
    float hz = pow(1.0 - clamp(g.y, 0.0, 1.0), 14.0);
    if (g.y < 0.0) hz = 1.0;
    col = mix(col, uHaze, hz * uHazeK);
    // sol baixo: disco (~1,1°), brilho em volta e um clarão dourado rente ao horizonte (some na nevasca)
    float sd = dot(g, uSunDir), s1 = max(sd, 0.0);
    float low = 1.0 - smoothstep(0.0, 0.5, max(g.y, 0.0));
    col += uSunCol * (pow(s1, 5.0) * 0.07 * low + pow(s1, 60.0) * 0.22 + pow(s1, 900.0) * 0.9
                      + smoothstep(0.99978, 0.99988, sd) * 7.0) * (1.0 - uK);
    col = mix(col, uStorm, uK * 0.9);
    float a = mix(uZA, uHA, pow(1.0 - clamp(g.y, 0.0, 1.0), 5.0));
    gl_FragColor = vec4(col, a);
  }
`;

/* ------------------------------------------------------------------ cortinas */

interface CurtainLook {
  data: CurtainData;
  /** Location do Mapping, escalas X do ruído 1 e 2, taxa e início do W (por quadro) dos três ruídos, força K. */
  L: [number, number]; s1: number; s2: number; wr: [number, number, number]; w0: [number, number, number]; K: number;
  ramp: [number, [number, number, number]][];
}

const CURTAINS: CurtainLook[] = [
  {
    data: AURORA_CURTAINS.main, L: [4.121, 1.703], s1: 90, s2: 243, wr: [0.004, 0.0068, 0.002], w0: [1.3, 6.3, 12.3], K: 3.2,
    ramp: [[0, [0.55, 1, 0.75]], [0.08, [0.12, 1, 0.42]], [0.4, [0.03, 0.85, 0.35]], [0.65, [0.05, 0.45, 0.55]], [0.85, [0.35, 0.08, 0.65]], [1, [0.6, 0.04, 0.45]]],
  },
  {
    data: AURORA_CURTAINS.high, L: [25.994, 10.742], s1: 110, s2: 297, wr: [0.005, 0.0085, 0.0025], w0: [8.2, 13.2, 19.2], K: 2.0,
    ramp: [[0, [0.45, 1, 0.85]], [0.1, [0.1, 1, 0.55]], [0.45, [0.04, 0.75, 0.55]], [0.75, [0.1, 0.3, 0.6]], [1, [0.4, 0.08, 0.55]]],
  },
  {
    data: AURORA_CURTAINS.far, L: [15.533, 6.419], s1: 70, s2: 189, wr: [0.003, 0.0051, 0.0015], w0: [4.9, 9.9, 15.9], K: 2.2,
    ramp: [[0, [0.35, 1, 0.6]], [0.1, [0.08, 0.9, 0.4]], [0.35, [0.1, 0.5, 0.5]], [0.55, [0.4, 0.1, 0.7]], [1, [0.75, 0.05, 0.5]]],
  },
];

const CURTAIN_FRAG = /* glsl */ `
  uniform float uTime, uA, uK, uS1, uS2; uniform int uOct; uniform vec2 uL; uniform vec3 uWr, uW0;
  uniform vec3 uC[6]; uniform float uP[6]; uniform int uN;
  varying vec2 vUv;
  ${NOISE}
  // FBM do Blender (detalhe 3 = 4 oitavas, aspereza 0,55); a oitava menor que um pixel
  // vai sumindo (vira a média), para os raios finos não chiarem de longe
  float fbm(vec3 p, float fx, int oct) {
    float s = 0.0, amp = 1.0, mx = 0.0, sc = 1.0;
    for (int i = 0; i < 4; i++) {
      float k = 1.0 - smoothstep(0.3, 0.7, fx * sc);
      if (i < oct && k > 0.0) s += perlin(p * sc) * amp * k;
      mx += amp; amp *= 0.55; sc *= 2.0;
    }
    return 0.5 * s / mx + 0.5;
  }
  vec3 ramp(float y) {
    vec3 c = uC[0];
    for (int i = 1; i < 6; i++) {
      if (i >= uN) break;
      if (y >= uP[i - 1]) c = mix(uC[i - 1], uC[i], clamp((y - uP[i - 1]) / (uP[i] - uP[i - 1]), 0.0, 1.0));
    }
    return c;
  }
  void main(){
    float fx = fwidth(vUv.x);
    float X = vUv.x, Y = vUv.y;
    float prof = (pow(1.0 - clamp(Y, 0.0, 1.0), 2.2) * 0.8 + (1.0 - smoothstep(0.02, 0.12, Y)) * 0.6) * smoothstep(0.0, 0.035, Y);
    float edge = smoothstep(0.0, 0.22, X) * (1.0 - smoothstep(0.78, 1.0, X));
    float base = prof * edge * uK * uA;
    if (base < 0.003) { gl_FragColor = vec4(0.0); return; }
    vec3 w = uTime * 24.0 * uWr + uW0;
    // as manchas largas (n3) mudam devagar: duas oitavas bastam
    float n3 = mix(0.03, 1.0, clamp((fbm(vec3(X * 4.0 + uL.x, Y * 0.35 + uL.y, w.z), fx * 4.0, 2) - 0.32) / 0.4, 0.0, 1.0));
    float n1 = clamp((fbm(vec3(X * uS1 + uL.x, Y + uL.y, w.x), fx * uS1, uOct) - 0.42) / 0.36, 0.0, 1.0);
    float n2 = clamp((fbm(vec3(X * uS2 + uL.x, Y * 2.0 + uL.y, w.y), fx * uS2, uOct) - 0.45) / 0.37, 0.0, 1.0);
    float a = (n1 * 0.6 + n2 * 0.4) * 0.88 + 0.12;
    gl_FragColor = vec4(ramp(Y) * base * a * n3, 1.0);
  }
`;

/** Fita de uma cortina no referencial do Blender, escalada para caber dentro do céu do jogo. */
function curtainGeometry(c: CurtainData, toGame: (x: number, y: number, z: number, out: number[]) => void): THREE.BufferGeometry {
  const NU = c.y.length, NV = 15;
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let i = 0; i < NU; i++) {
    const u = i / (NU - 1);
    const x = c.x0 + (c.x1 - c.x0) * u;
    for (let j = 0; j < NV; j++) {
      const v = j / (NV - 1);
      toGame(x, c.y[i] - c.lean * Math.pow(v, 1.4), c.zb[i] + (c.zt[i] - c.zb[i]) * v, pos);
      uv.push(u, v);
      if (i < NU - 1 && j < NV - 1) {
        const k = i * NV + j;
        idx.push(k, k + NV, k + 1, k + 1, k + NV, k + NV + 1);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  return geo;
}

/* ------------------------------------------------------------------ mapa de ambiente */

/**
 * Esfera do mapa de ambiente 360° (coordenadas do jogo, valores lineares): céu azul-noite,
 * brilho verde e violeta da aurora, sol branco-dourado, montanhas nevadas no horizonte
 * (o lado virado para o sol mais claro) e neve clara (#EEF3F7 iluminada, ~0,3) embaixo.
 */
const ENV_FRAG = /* glsl */ `
  uniform vec3 uSunDir, uSunCol, uAur; varying vec3 vDir;
  float ridge(float a) {
    return 0.032 + 0.022 * sin(a * 3.0 + 1.3) + 0.014 * sin(a * 7.0 + 0.4) + 0.007 * sin(a * 17.0 + 2.0) + 0.004 * sin(a * 41.0 + 0.7);
  }
  void main(){
    vec3 d = normalize(vDir);
    float y = d.y;
    vec2 h = normalize(d.xz + vec2(1e-5, 0.0));
    float toSun = dot(h, normalize(uSunDir.xz)), toAur = dot(h, uAur.xz);
    vec3 col;
    if (y < 0.0) {
      col = vec3(0.27, 0.29, 0.31) + vec3(0.05, 0.035, 0.0) * max(toSun, 0.0);
      col *= mix(0.8, 1.0, smoothstep(0.0, -0.3, y));
    } else if (y < ridge(atan(d.x, d.z))) {
      col = mix(vec3(0.07, 0.09, 0.12), vec3(0.34, 0.31, 0.27), smoothstep(-0.3, 0.9, toSun));
    } else {
      col = mix(vec3(0.004, 0.008, 0.02), vec3(0.05, 0.085, 0.12), pow(1.0 - y, 5.0));
      float aw = smoothstep(0.25, 0.95, toAur);
      col += vec3(0.03, 0.36, 0.18) * aw * smoothstep(0.04, 0.2, y) * (1.0 - smoothstep(0.45, 0.8, y));
      col += vec3(0.09, 0.02, 0.16) * aw * smoothstep(0.4, 0.6, y) * (1.0 - smoothstep(0.7, 0.9, y));
    }
    float sd = dot(d, uSunDir), s1 = max(sd, 0.0);
    col += uSunCol * (pow(s1, 6.0) * 0.12 * (1.0 - abs(y)) + pow(s1, 60.0) * 0.5 + smoothstep(0.9996, 0.9998, sd) * 10.0);
    gl_FragColor = vec4(col, 1.0);
  }
`;

/** Gera o mapa de ambiente (PMREM) uma vez por pouso em Hydra. */
function bakeEnv(renderer: THREE.WebGLRenderer, sunDir: THREE.Vector3, sunCol: THREE.Color, aur: THREE.Vector3): THREE.WebGLRenderTarget {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, depthTest: false,
    uniforms: { uSunDir: { value: sunDir.clone() }, uSunCol: { value: sunCol.clone() }, uAur: { value: aur.clone() } },
    vertexShader: 'varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: ENV_FRAG,
  });
  const scene = new THREE.Scene();
  const ball = new THREE.Mesh(new THREE.SphereGeometry(50, 64, 32), mat);
  scene.add(ball);
  const pm = new THREE.PMREMGenerator(renderer);
  const rt = pm.fromScene(scene, 0.015, 0.1, 100);
  pm.dispose();
  ball.geometry.dispose();
  mat.dispose();
  return rt;
}

/** Material do céu: desenhado antes do mundo, sem profundidade (fica na lista opaca). */
function skyShader(p: THREE.ShaderMaterialParameters, add: boolean): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false, fog: false, transparent: false,
    blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor,
    blendDst: add ? THREE.OneFactor : THREE.OneMinusSrcAlphaFactor,
    ...p,
  });
}

export class AuroraSky {
  /** Cortinas (vão no grupo do céu, que acompanha a câmera). */
  readonly group = new THREE.Group();
  /** Material da cúpula de Hydra (troca o degradê comum da `SurfaceMood`). */
  readonly dome: THREE.ShaderMaterial;
  /** Direção (no jogo) do meio da aurora, para a luz verde de contorno. */
  readonly center: THREE.Vector3;
  /** Mapa de ambiente 360° (luz e reflexos), para o `scene.environment` enquanto estiver em Hydra. */
  readonly env: THREE.Texture;
  private envRT: THREE.WebGLRenderTarget;
  private mats: THREE.ShaderMaterial[] = [];

  /** `az0`: azimute do meio da aurora; `sunDir`/`sunColor`: o sol baixo (direção no jogo, cor). */
  constructor(renderer: THREE.WebGLRenderer, az0: number, sunDir: THREE.Vector3, sunColor: THREE.Color) {
    const { F, R, U } = basis(az0);
    const toB = new THREE.Matrix3().set(R.x, R.y, R.z, F.x, F.y, F.z, U.x, U.y, U.z);
    this.dome = skyShader({
      side: THREE.BackSide,
      uniforms: {
        uMilky: { value: bakeMilky(renderer) }, uToB: { value: toB }, uAxis: { value: MILKY_AXIS },
        uHaze: { value: new THREE.Color() }, uStorm: { value: new THREE.Color() },
        uZA: { value: 1 }, uHA: { value: 1 }, uK: { value: 0 }, uHazeK: { value: 1 },
        uSunDir: { value: sunDir.clone().normalize() }, uSunCol: { value: sunColor.clone() },
      },
      vertexShader: 'varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: DOME_FRAG,
    }, false);

    // as cortinas ficam a 700–3300 m da câmera no Blender; no jogo, a ¼ disso (mesmo ângulo visto daqui)
    const S = 0.25;
    const toGame = (x: number, y: number, z: number, out: number[]) => {
      out.push((R.x * x + F.x * y) * S, z * S, (R.z * x + F.z * y) * S);
    };
    const oct = config.quality === 'baixa' ? 2 : config.quality === 'media' ? 3 : 4;
    for (const c of CURTAINS) {
      const mat = skyShader({
        side: THREE.DoubleSide,
        uniforms: {
          uTime: { value: 0 }, uA: { value: 1 }, uK: { value: c.K }, uS1: { value: c.s1 }, uS2: { value: c.s2 }, uOct: { value: oct },
          uL: { value: new THREE.Vector2(...c.L) }, uWr: { value: new THREE.Vector3(...c.wr) }, uW0: { value: new THREE.Vector3(...c.w0) },
          uC: { value: Array.from({ length: 6 }, (_, i) => new THREE.Vector3(...c.ramp[Math.min(i, c.ramp.length - 1)][1])) },
          uP: { value: Array.from({ length: 6 }, (_, i) => c.ramp[Math.min(i, c.ramp.length - 1)][0] + (i >= c.ramp.length ? i : 0)) },
          uN: { value: c.ramp.length },
        },
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: CURTAIN_FRAG,
      }, true);
      const m = new THREE.Mesh(curtainGeometry(c.data, toGame), mat);
      m.renderOrder = -8.8;
      m.frustumCulled = false;
      this.mats.push(mat);
      this.group.add(m);
    }
    // a luz de contorno verde do Blender (LGT_Aurora_Rim_Green) vem da aurora, 29° acima do horizonte
    const el = THREE.MathUtils.degToRad(29);
    this.center = F.clone().multiplyScalar(Math.cos(el)).add(U.clone().multiplyScalar(Math.sin(el)));
    this.envRT = bakeEnv(renderer, sunDir.clone().normalize(), sunColor, F);
    this.env = this.envRT.texture;
  }

  update(time: number) {
    for (const m of this.mats) m.uniforms.uTime.value = time;
  }

  /**
   * Opacidade da cúpula (no alto o ar é ralo e o espaço aparece), cor da névoa do horizonte
   * e tempestade (`k`: o céu fecha e a aurora some).
   */
  sky(zA: number, hA: number, haze: THREE.Color, storm: THREE.Color | null, k: number) {
    const u = this.dome.uniforms;
    u.uZA.value = zA + (0.97 - zA) * k;
    u.uHA.value = hA + (1 - hA) * k;
    u.uHaze.value.copy(haze);
    u.uK.value = storm ? k : 0;
    if (storm) u.uStorm.value.copy(storm);
    // na nevasca a aurora some antes do céu fechar de vez
    for (const m of this.mats) m.uniforms.uA.value = Math.max(0, 1 - k * 1.6);
  }

  dispose() {
    for (const o of this.group.children) (o as THREE.Mesh).geometry.dispose();
    for (const m of this.mats) m.dispose();
    this.dome.dispose();
    this.envRT.dispose();
  }
}
