import * as THREE from 'three';

/**
 * Fogo de propulsor feito no shader (sem textura): duas cascas (laranja por fora,
 * núcleo ciano-branco por dentro com "diamantes de choque"), turbulência que corre
 * pelo comprimento, bordas macias e faíscas. O bico fica na origem e o jato sai
 * para +z, com 1 m de comprimento por unidade de escala em z.
 */
const VERT = /* glsl */ `
uniform float uTime, uWob;
varying vec2 vUv; varying vec3 vN; varying vec3 vV;
void main() {
  vUv = uv;
  float a = uv.x * 6.2831853, t = uv.y;
  vec3 p = position;
  float w = 1.0 + uWob * (sin(t * 16.0 - uTime * 13.0 + a * 3.0) * 0.6 + sin(t * 31.0 - uTime * 21.0 - a * 2.0) * 0.4) * smoothstep(0.0, 0.25, t);
  p.xy *= w;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vN = normalize(normalMatrix * normal);
  vV = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
}`;

const FRAG = /* glsl */ `
uniform float uTime, uThrust, uCore;
uniform vec3 uHot, uMid, uCool;
varying vec2 vUv; varying vec3 vN; varying vec3 vV;
float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y);
}
void main() {
  float t = vUv.y, a = vUv.x;
  // a turbulência corre do bico para a ponta; o ângulo fecha sem emenda (seno/cosseno)
  vec2 q = vec2(cos(a * 6.2831853), sin(a * 6.2831853)) * 1.6;
  float tur = n(q + vec2(t * 5.0 - uTime * 7.0, uTime * 1.3)) * 0.6 + n(q * 2.3 + vec2(t * 11.0 - uTime * 12.0, -uTime)) * 0.4;
  float fres = pow(clamp(abs(dot(normalize(vN), normalize(vV))), 0.0, 1.0), mix(1.1, 2.2, uCore));
  float body = pow(1.0 - t, mix(0.9, 1.5, uCore)) * smoothstep(1.0, 0.72, t);
  float dens = fres * body * (0.45 + 0.9 * tur);
  // cor: branco quente no bico, amarelo, laranja, vermelho escuro na ponta (o núcleo vira ciano)
  vec3 warm = mix(uHot, uMid, smoothstep(0.0, 0.35, t + (tur - 0.5) * 0.25));
  warm = mix(warm, vec3(0.9, 0.18, 0.05), smoothstep(0.45, 0.95, t + (tur - 0.5) * 0.3));
  vec3 col = mix(warm, mix(vec3(1.0), uCool, smoothstep(0.05, 0.6, t)), uCore);
  // diamantes de choque no núcleo
  float dia = pow(0.5 + 0.5 * sin(t * 30.0 - uTime * 2.0), 3.0) * (1.0 - t) * uCore;
  col += vec3(0.7, 0.9, 1.0) * dia * 1.6;
  float alpha = dens * (0.55 + dia * 0.9) * uThrust;
  // meia-luz no bico para encostar bonito no bocal
  alpha *= smoothstep(0.0, 0.03, t);
  gl_FragColor = vec4(col * (1.0 + dens * 0.25), clamp(alpha, 0.0, 1.0));
}`;

const SPARK_V = /* glsl */ `
attribute vec4 aSeed;
uniform float uTime, uThrust, uLen;
varying float vA;
void main() {
  float t = fract(uTime * (0.35 + aSeed.w * 0.5) + aSeed.x);
  float ang = aSeed.z * 6.2831853;
  float r = aSeed.y * 0.3 * (0.4 + t * 1.2);
  vec3 p = vec3(cos(ang) * r, sin(ang) * r, t * uLen * (0.5 + aSeed.w * 0.9));
  vA = (1.0 - t) * uThrust;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_PointSize = (1.0 - t) * (7.0 + aSeed.w * 8.0) * (30.0 / -mv.z);
  gl_Position = projectionMatrix * mv;
}`;
const SPARK_F = /* glsl */ `
varying float vA;
void main() {
  float d = length(gl_PointCoord - 0.5);
  float a = smoothstep(0.5, 0.0, d) * vA;
  gl_FragColor = vec4(mix(vec3(1.0, 0.55, 0.15), vec3(1.0, 0.95, 0.7), a), a);
}`;

function profile(R: number): THREE.BufferGeometry {
  // meio-perfil da chama: abre um pouco depois do bico e afila até a ponta
  const pts: THREE.Vector2[] = [];
  const N = 28;
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const r = R * (0.92 + 0.18 * Math.sin(Math.min(1, t * 2.2) * Math.PI * 0.5)) * Math.pow(1 - t, 0.62);
    pts.push(new THREE.Vector2(Math.max(0.002, r), t));
  }
  const geo = new THREE.LatheGeometry(pts, 28);
  geo.rotateX(Math.PI / 2); // o eixo (y) vira +z
  return geo;
}

export interface Flame { root: THREE.Group; set(thrust: number, time: number): void }

export function buildFlame(): Flame {
  const root = new THREE.Group();
  const mk = (R: number, core: number, hot: number[], mid: number[], cool: number[], wob: number) => {
    const m = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
      uniforms: {
        uTime: { value: 0 }, uThrust: { value: 0 }, uCore: { value: core }, uWob: { value: wob },
        uHot: { value: new THREE.Vector3(...hot) }, uMid: { value: new THREE.Vector3(...mid) }, uCool: { value: new THREE.Vector3(...cool) },
      },
    });
    const mesh = new THREE.Mesh(profile(R), m);
    mesh.frustumCulled = false;
    mesh.renderOrder = 5;
    root.add(mesh);
    return m;
  };
  // casca de fora (laranja, mais larga e ondulada), de dentro (ciano-branca, estreita) e um halo violeta fraco
  const outer = mk(0.5, 0, [1.3, 0.95, 0.45], [1.25, 0.42, 0.05], [1, 1, 1], 0.1);
  const inner = mk(0.26, 1, [0.9, 1.0, 1.1], [0.8, 0.95, 1.1], [0.25, 0.75, 1.2], 0.05);
  const halo = mk(0.6, 0, [0.5, 0.15, 0.7], [0.45, 0.1, 0.5], [1, 1, 1], 0.14);
  halo.uniforms.uCore.value = 0;
  const mats = [outer, inner, halo];

  const n = 40, seed = new Float32Array(n * 4), pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { seed[i * 4] = Math.random(); seed[i * 4 + 1] = Math.random(); seed[i * 4 + 2] = Math.random(); seed[i * 4 + 3] = Math.random(); }
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  sg.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4));
  const sm = new THREE.ShaderMaterial({
    vertexShader: SPARK_V, fragmentShader: SPARK_F, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    uniforms: { uTime: { value: 0 }, uThrust: { value: 0 }, uLen: { value: 2.2 } },
  });
  const sparks = new THREE.Points(sg, sm);
  sparks.frustumCulled = false;
  root.add(sparks);

  return {
    root,
    set(thrust, time) {
      root.visible = thrust > 0.02;
      if (!root.visible) return;
      // marcha lenta 0,3 → cheio 1: comprimento (m) e largura
      const len = 0.55 + thrust * 2.3 + Math.sin(time * 31) * 0.05 * thrust;
      root.scale.set(0.8 + thrust * 0.25, 0.8 + thrust * 0.25, len);
      const k = [1.2, 0.9, 0.3];
      mats.forEach((m, i) => { m.uniforms.uTime.value = time; m.uniforms.uThrust.value = Math.min(1, thrust * k[i]); });
      sm.uniforms.uTime.value = time; sm.uniforms.uThrust.value = thrust;
      // as faíscas moram dentro do grupo escalado: compensa o escalamento em z
      sm.uniforms.uLen.value = 2.2 / Math.max(0.3, len);
    },
  };
}
