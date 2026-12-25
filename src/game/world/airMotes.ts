import * as THREE from 'three';
import { WIND_DIR } from './greyDesert';

/**
 * Partículas paradas no ar em volta da câmera (o "ar vivo" dos mundos de
 * jogos de sobrevivência como Subnautica): esporos acesos em Vesper, grãos de areia
 * levados pelo vento em Cinza, cristais de gelo cintilando em Hydra. Todo o movimento e a volta da caixa
 * ficam no shader (nenhum custo de CPU por partícula).
 */
export interface MotesLook { a: number; b: number; size: number; speed: number; glow: number; rise: number; wind?: [number, number] }

const LOOKS: Record<string, MotesLook> = {
  vesper: { a: 0x3fffd8, b: 0xff6ae6, size: 0.13, speed: 0.25, glow: 2.4, rise: 0.06 },
  cinza: { a: 0xc4c5c8, b: 0x8e8f94, size: 0.035, speed: 1.4, glow: 0.4, rise: -0.15, wind: [WIND_DIR.x * 6.5, WIND_DIR.z * 6.5] },
  // pólen dourado e sementes claras boiando
  alisia: { a: 0xfff2b8, b: 0xe4ffd8, size: 0.05, speed: 0.35, glow: 0.8, rise: 0.05, wind: [0.6, 0.35] },
  hydra: { a: 0xe8f6ff, b: 0x9fdcff, size: 0.07, speed: 0.4, glow: 1.8, rise: -0.12 },
};

const BOX = 24;

export class AirMotes {
  readonly points: THREE.Points;
  private mat: THREE.ShaderMaterial;

  constructor(count: number) {
    const pos = new Float32Array(count * 3), seed = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = Math.random() * BOX; pos[i * 3 + 1] = Math.random() * BOX * 0.5; pos[i * 3 + 2] = Math.random() * BOX;
      seed[i] = Math.random();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    this.mat = new THREE.ShaderMaterial({
      uniforms: {
        uCam: { value: new THREE.Vector3() }, uTime: { value: 0 }, uA: { value: new THREE.Color() }, uB: { value: new THREE.Color() },
        uSize: { value: 0.06 }, uSpeed: { value: 0.3 }, uGlow: { value: 1 }, uRise: { value: 0 }, uK: { value: 1 }, uScale: { value: 400 }, uWind: { value: new THREE.Vector2() },
      },
      vertexShader: /* glsl */ `
        attribute float aSeed;
        uniform vec3 uCam; uniform float uTime, uSize, uSpeed, uRise, uScale; uniform vec2 uWind;
        varying float vSeed; varying float vFade;
        const vec3 BOX = vec3(${BOX.toFixed(1)}, ${(BOX * 0.5).toFixed(1)}, ${BOX.toFixed(1)});
        void main() {
          float t = uTime * uSpeed;
          vec3 drift = vec3(sin(t * 0.7 + aSeed * 40.0), 0.0, cos(t * 0.6 + aSeed * 23.0)) * 0.8
                     + vec3(t * 0.35, uRise * uTime + sin(t + aSeed * 9.0) * 0.4, t * 0.15)
                     + vec3(uWind.x, 0.0, uWind.y) * uTime * (0.7 + aSeed * 0.6);
          vec3 p = position + drift;
          // volta da caixa em volta da câmera
          p = uCam + mod(p - uCam + BOX * 0.5, BOX) - BOX * 0.5;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          float d = -mv.z;
          vFade = smoothstep(0.4, 2.0, d) * (1.0 - smoothstep(BOX.x * 0.3, BOX.x * 0.5, d));
          vSeed = aSeed;
          gl_PointSize = uSize * uScale / max(d, 0.1) * (0.6 + aSeed * 0.8);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uA, uB; uniform float uGlow, uTime, uK;
        varying float vSeed; varying float vFade;
        void main() {
          vec2 q = gl_PointCoord - 0.5;
          float r = length(q);
          if (r > 0.5) discard;
          float soft = pow(1.0 - r * 2.0, 2.0);
          float tw = 0.55 + 0.45 * sin(uTime * (1.5 + vSeed * 3.0) + vSeed * 60.0);
          vec3 c = mix(uA, uB, step(0.7, vSeed)) * uGlow;
          gl_FragColor = vec4(c, soft * tw * vFade * uK);
        }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    this.points = new THREE.Points(geo, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 3;
  }

  /** Visual do planeta (nenhum: some). */
  setPlanet(id: string | null) {
    const L = id ? LOOKS[id] : undefined;
    this.points.visible = !!L;
    if (!L) return;
    const u = this.mat.uniforms;
    u.uA.value.setHex(L.a); u.uB.value.setHex(L.b);
    u.uSize.value = L.size; u.uSpeed.value = L.speed; u.uGlow.value = L.glow; u.uRise.value = L.rise;
    u.uWind.value.set(L.wind?.[0] ?? 0, L.wind?.[1] ?? 0);
  }

  /** `k` = força (0 some; tempestade e subida apagam). `scale` = altura da tela em pixels. */
  update(cam: THREE.Vector3, time: number, k: number, scale: number) {
    const u = this.mat.uniforms;
    u.uCam.value.copy(cam);
    u.uTime.value = time;
    u.uK.value = k;
    u.uScale.value = scale;
  }
}
