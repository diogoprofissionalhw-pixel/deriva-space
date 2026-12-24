import * as THREE from 'three';
import { config } from '../core/Settings';

/**
 * O deserto de areia cinza (o jogador pediu Cinza como a areia de um vídeo de
 * referência: dunas lisas com ondinhas de vento, céu nublado, montanhas sumindo na
 * neblina, vento visível e nenhuma pedra). Aqui ficam o relevo das dunas e das
 * montanhas, a textura das nuvens e a areia carregada pelo vento.
 */

/** Direção do vento (x, z). A mesma nas dunas, nas ondinhas do chão, nas nuvens e na areia que voa. */
export const RIPPLES: [number, number] = [20, 6];
const WL = Math.hypot(...RIPPLES);
export const WIND_DIR = { x: RIPPLES[0] / WL, z: RIPPLES[1] / WL };
/** Relógio e força do vento, lidos pelos shaders (chão, nuvens e areia). */
export const WIND_T = { value: 0 };
export const WIND_K = { value: 1 };

const ss = THREE.MathUtils.smoothstep;

/** Ruído liso de duas oitavas em [-1, 1] (as cinco do terreno deixavam a crista das dunas serrilhada). */
export function makeSoftNoise(seed: number) {
  const hash = (x: number, y: number) => {
    let h = (x * 374761393 + y * 668265263 + seed * 982451653) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
  };
  const value = (x: number, y: number) => {
    const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
    // curva de grau 5: sem quina de luz nas divisas das casas
    const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
    const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
  return (x: number, y: number) => ((value(x, y) + value(x * 2.03 + 17, y * 2.03 - 9) * 0.35) / 1.35) * 2 - 1;
}
export type SoftNoise = ReturnType<typeof makeSoftNoise>;

/** Corte de uma duna (0 no pé, 1 na crista): sobe devagar a favor do vento e cai depressa do outro lado. */
const LEE = 0.72;
function profile(ph: number) {
  const t = ph - Math.floor(ph);
  if (t < LEE) { const w = t / LEE; return w * w * (3 - 2 * w) * 0.55 + w * 0.45; }
  const l = (t - LEE) / (1 - LEE);
  return 1 - (l * 0.45 + l * l * (3 - 2 * l) * 0.55);
}
/** A crista arredondada em ~4 m, para a malha do chão (3–5 m) não fazer dentes. */
const dune = (ph: number, e: number) => (profile(ph - e) + 2 * profile(ph) + profile(ph + e)) / 4;

/** Altura das dunas (m) no ponto (u, v) do mapa do planeta. */
export function duneHeight(n: SoftNoise, u: number, v: number): number {
  const along = u * WIND_DIR.x + v * WIND_DIR.z;
  const big = 1.5 + 9.5 * ss(n(u / 230 + 31, v / 230 - 12), -0.5, 0.65);
  const h = big * (dune(along / 110 + n(u / 210 + 3, v / 210 - 8) * 1.1, 0.02) - 0.45);
  // dunas pequenas em cima das grandes, e o vaivém largo do terreno
  const small = 0.25 + 0.75 * ss(n(u / 95 - 40, v / 95 + 6), -0.2, 0.6);
  return h + small * dune(along / 27 + n(u / 60 + 71, v / 60 + 22) * 0.9, 0.05) + n(u / 420 - 5, v / 420 + 14) * 6;
}

/** Montanhas em volta (m): começam logo depois de onde dá para andar. */
export function mountainHeight(n: SoftNoise, u: number, v: number, dist: number): number {
  if (dist < 440) return 0;
  let h = 0, amp = 1, f = 1 / 560, prev = 1;
  for (let o = 0; o < 4; o++) {
    const r = Math.min(1, 1.06 - Math.sqrt(n(u * f + o * 37, v * f - o * 19) ** 2 + 0.0036)) ** 2;
    h += r * amp * prev;
    prev = Math.min(1, r * 1.3);
    amp *= 0.36; f *= 2.2;
  }
  // maciços com vãos entre eles (o horizonte não vira uma parede)
  const mass = 0.25 + 0.75 * ss(n(u / 900 + 55, v / 900 - 61), -0.45, 0.35);
  return ss(dist, 440, 1050) * mass * h * h * 170;
}

let noiseTex: THREE.DataTexture | null = null;
/** Ruído macio que se repete (256²): serve às nuvens, à areia rasteira e às rajadas. */
export function softTexture(): THREE.DataTexture {
  if (noiseTex) return noiseTex;
  const N = 256, out = new Float32Array(N * N);
  let s = 7717;
  const R = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  let norm = 0;
  for (const [p, amp] of [[4, 1], [8, 0.55], [16, 0.3], [32, 0.16], [64, 0.08]]) {
    const L = Array.from({ length: p * p }, R);
    norm += amp;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const fx = (x / N) * p, fy = (y / N) * p, i = Math.floor(fx), j = Math.floor(fy);
      const tx = fx - i, ty = fy - j, u = tx * tx * (3 - 2 * tx), v = ty * ty * (3 - 2 * ty);
      const a = L[j * p + i], b = L[j * p + ((i + 1) % p)], c = L[((j + 1) % p) * p + i], d = L[((j + 1) % p) * p + ((i + 1) % p)];
      out[y * N + x] += amp * (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v);
    }
  }
  const data = new Uint8Array(N * N * 4);
  for (let k = 0; k < N * N; k++) { data.fill(Math.round((out[k] / norm) * 255), k * 4, k * 4 + 3); data[k * 4 + 3] = 255; }
  noiseTex = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  noiseTex.wrapS = noiseTex.wrapT = THREE.RepeatWrapping;
  noiseTex.magFilter = THREE.LinearFilter;
  noiseTex.minFilter = THREE.LinearMipmapLinearFilter;
  noiseTex.generateMipmaps = true;
  noiseTex.needsUpdate = true;
  return noiseTex;
}

/** O que a areia no vento precisa saber do chão. */
export interface SandHost {
  heightAt(x: number, z: number): number;
  lightAt(x: number, y: number, z: number): number;
  pad: { x: number; z: number; r: number } | null;
}

/** Até onde (m) nascem os véus de areia em volta da câmera. */
const REACH = 52;
interface Wisp { x: number; z: number; len: number; h: number; v: number; life: number; age: number; a: number }

/**
 * Véus de areia que correm rente ao chão com o vento, acompanhando as dunas, e
 * uns poucos maiores e mais ralos (bancos de poeira). Uma malha instanciada só.
 */
export class SandWind {
  readonly mesh: THREE.Mesh;
  private list: Wisp[] = [];
  private a: THREE.InstancedBufferAttribute;
  private b: THREE.InstancedBufferAttribute;
  private p: THREE.InstancedBufferAttribute;
  private geo: THREE.InstancedBufferGeometry;
  private mat: THREE.ShaderMaterial;

  constructor() {
    const n = config.quality === 'alta' ? 64 : config.quality === 'media' ? 40 : 22;
    const quad = new THREE.PlaneGeometry(1, 1, 6, 1).translate(0.5, 0.5, 0);
    const g = (this.geo = new THREE.InstancedBufferGeometry());
    g.index = quad.index;
    g.setAttribute('position', quad.attributes.position);
    const inst = (k: number) => new THREE.InstancedBufferAttribute(new Float32Array(n * k), k).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aA', (this.a = inst(4)));
    g.setAttribute('aB', (this.b = inst(4)));
    g.setAttribute('aP', (this.p = inst(2)));
    g.instanceCount = n;
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uMap: { value: softTexture() }, uT: WIND_T, uColor: { value: new THREE.Color(0xc9cacd) }, uK: { value: 1 } },
      // aA = ponta de trás e altura do chão no meio; aB = ponta da frente e semente; aP = altura e força
      vertexShader: /* glsl */ `
        attribute vec4 aA, aB; attribute vec2 aP;
        varying vec2 vQ; varying vec3 vS;
        void main() {
          float u = position.x;
          vec3 p = mix(aA.xyz, aB.xyz, u);
          float mid = aA.w - (aA.y + aB.y) * 0.5;
          p.y += mid * 4.0 * u * (1.0 - u) + position.y * aP.x - 0.08;
          vec4 mv = viewMatrix * vec4(p, 1.0);
          // de quina o véu viraria um risco: some quando a câmera olha ao longo dele
          vec2 al = normalize(aB.xz - aA.xz), to = normalize(cameraPosition.xz - p.xz + 1e-4);
          float face = smoothstep(0.15, 0.5, abs(al.x * to.y - al.y * to.x));
          vQ = position.xy;
          vS = vec3(aB.w, length(aB.xz - aA.xz), aP.y * face * smoothstep(1.5, 6.0, -mv.z) * (1.0 - smoothstep(${(REACH * 0.7).toFixed(1)}, ${REACH.toFixed(1)}, -mv.z)));
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap; uniform float uT, uK; uniform vec3 uColor;
        varying vec2 vQ; varying vec3 vS;
        void main() {
          float n = texture2D(uMap, vec2(vQ.x * vS.y * 0.028 - uT * 0.16 + vS.x, vQ.y * 0.16 + vS.x * 3.7)).r;
          float m = texture2D(uMap, vec2(vQ.x * vS.y * 0.075 - uT * 0.3 + vS.x * 5.1, vQ.y * 0.3 + vS.x)).r;
          float ends = smoothstep(0.0, 0.3, vQ.x) * smoothstep(1.0, 0.65, vQ.x);
          float a = smoothstep(0.38, 0.72, n * 0.65 + m * 0.35) * ends * smoothstep(0.0, 0.22, vQ.y) * pow(1.0 - vQ.y, 1.2) * vS.z * uK;
          if (a < 0.004) discard;
          gl_FragColor = vec4(uColor, a);
        }`,
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(g, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    for (let i = 0; i < n; i++) this.list.push({ x: 1e6, z: 1e6, len: 10, h: 1, v: 8, life: 0, age: Math.random() * 3, a: 0 });
  }

  /** `k` = força do vento (1 = dia comum; sobe na tempestade), `color` = cor da neblina. */
  update(dt: number, cam: THREE.Vector3, host: SandHost, k: number, color: THREE.Color) {
    // dentro das cavernas não venta
    this.mat.uniforms.uK.value = Math.min(1.5, k) * ss(host.lightAt(cam.x, cam.y, cam.z), 0.5, 0.9);
    (this.mat.uniforms.uColor.value as THREE.Color).copy(color).multiplyScalar(1.06);
    this.list.forEach((w, i) => {
      w.age += dt;
      w.x += WIND_DIR.x * w.v * k * dt; w.z += WIND_DIR.z * w.v * k * dt;
      if (w.age >= w.life || Math.hypot(w.x - cam.x, w.z - cam.z) > REACH * 1.2) this.spawn(w, cam, host, i % 7 === 0);
      const ex = w.x + WIND_DIR.x * w.len, ez = w.z + WIND_DIR.z * w.len;
      const fade = Math.min(1, w.age / 0.8, (w.life - w.age) / 0.8);
      this.a.setXYZW(i, w.x, host.heightAt(w.x, w.z), w.z, host.heightAt((w.x + ex) / 2, (w.z + ez) / 2));
      this.b.setXYZW(i, ex, host.heightAt(ex, ez), ez, (i * 0.137) % 1);
      this.p.setXY(i, w.h, Math.max(0, fade) * w.a);
    });
    this.a.needsUpdate = this.b.needsUpdate = this.p.needsUpdate = true;
  }

  private spawn(w: Wisp, cam: THREE.Vector3, host: SandHost, big: boolean) {
    const a = Math.random() * Math.PI * 2, d = 5 + Math.sqrt(Math.random()) * (REACH - 5);
    w.len = big ? 24 + Math.random() * 14 : 7 + Math.random() * 10;
    // nasce um pouco antes do vento, para atravessar a frente da câmera
    w.x = cam.x + Math.cos(a) * d - WIND_DIR.x * (w.len / 2 + 6);
    w.z = cam.z + Math.sin(a) * d - WIND_DIR.z * (w.len / 2 + 6);
    w.h = big ? 2.6 + Math.random() * 2.4 : 0.35 + Math.random() * 0.8;
    w.v = big ? 5 + Math.random() * 2 : 7 + Math.random() * 4;
    w.life = 2.2 + Math.random() * 2.6;
    w.age = 0;
    w.a = big ? 0.42 : 0.6 + Math.random() * 0.4;
    // nada dentro das cavernas nem (os grandes) passando por dentro da nave
    const pad = host.pad;
    if (big && pad && Math.hypot(w.x - pad.x, w.z - pad.z) < pad.r + w.len + 10) w.a = 0;
    for (const m of [0, w.len / 2, w.len, w.len + w.v * w.life]) {
      const x = w.x + WIND_DIR.x * m, z = w.z + WIND_DIR.z * m;
      if (host.lightAt(x, host.heightAt(x, z) + 0.5, z) < 0.95) { w.a = 0; break; }
    }
  }

  dispose() { this.mesh.removeFromParent(); this.geo.dispose(); this.mat.dispose(); }
}
