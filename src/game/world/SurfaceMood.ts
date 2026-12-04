import * as THREE from 'three';
import { buildHydraBeltArc } from './hydraBelt';
import type { Game } from '../core/Game';
import type { PlanetDef, PlanetId } from './planets';
import { REGIONS } from './regions';
import { Space, glowTexture } from './Space';

/**
 * Clima visual de cada planeta: luz (sol baixo, céu escuro), cúpula do céu com
 * brilho no horizonte, névoa e o que aparece lá em cima — o Anel Fantasma enorme
 * como um olho, a aurora de Hydra e o eclipse vermelho de Vesper.
 */
export interface Look {
  /** Cúpula: cor no alto e no horizonte; opacidade no alto (0 = céu do espaço aparece) e no horizonte. */
  zenith: number; horizon: number; zAlpha: number; hAlpha: number;
  /** Névoa de distância e névoa rasteira (ver `HeightFog`). */
  fog: number; density: number; mist: number; mistFall: number; mistBase: number;
  /** Sol: azimute e elevação (graus), cor, força e tamanho do disco (0 = escondido). */
  sun: [number, number]; sunColor: number; sunI: number; sunSize: number;
  hemiSky: number; hemiGround: number; hemiI: number;
  /** Luz de preenchimento: o brilho do Anel Fantasma, vindo da direção dele no céu. */
  fillColor: number; fillI: number;
  /** Quanto o Anel Fantasma aparece através do ar (0..1). */
  ring: number;
}

export const LOOKS: Record<PlanetId, Look> = {
  // lua sem ar: céu preto, sol rasante e duro, sombras quase pretas, poeira que flutua rente ao chão
  cinza: {
    zenith: 0x000000, horizon: 0x262a36, zAlpha: 0, hAlpha: 0.55,
    fog: 0x0d0f15, density: 0.001, mist: 0.14, mistFall: 4, mistBase: -2,
    sun: [205, 7], sunColor: 0xe4ebff, sunI: 3.6, sunSize: 0.8,
    hemiSky: 0x56668c, hemiGround: 0x2a2c36, hemiI: 2.5, fillColor: 0x7a62e0, fillI: 0.9, ring: 1,
  },
  // crepúsculo eterno: céu verde-azulado escuro, sol pálido no horizonte, aurora e névoa fria
  hydra: {
    zenith: 0x01040a, horizon: 0x1b4656, zAlpha: 0.82, hAlpha: 1,
    fog: 0x163246, density: 0.0021, mist: 0.12, mistFall: 5, mistBase: -2,
    sun: [140, 3], sunColor: 0xc4d8ff, sunI: 2.1, sunSize: 0.5,
    hemiSky: 0x6a8eaa, hemiGround: 0x1c2a36, hemiI: 1.6, fillColor: 0x6a8cff, fillI: 0.4, ring: 0.55,
  },
  // noite sob um eclipse vermelho: luz cor de sangue, névoa roxa grossa, o que brilha se destaca
  vesper: {
    zenith: 0x040108, horizon: 0x3c0f2a, zAlpha: 0.78, hAlpha: 1,
    fog: 0x220b2a, density: 0.0023, mist: 0.18, mistFall: 4, mistBase: -2,
    sun: [60, 24], sunColor: 0xff6a50, sunI: 2.8, sunSize: 0,
    hemiSky: 0x8c5cb8, hemiGround: 0x341c40, hemiI: 2.3, fillColor: 0x9a5aff, fillI: 0.35, ring: 0.5,
  },
};

const dirOf = (az: number, el: number) => {
  const a = THREE.MathUtils.degToRad(az), e = THREE.MathUtils.degToRad(el);
  return new THREE.Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e));
};

/** Material do céu: desenhado antes do mundo, sem profundidade, misturando por alfa (fica na lista opaca). */
function skyMat(p: THREE.ShaderMaterialParameters): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false, fog: false, transparent: false,
    blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    ...p,
  });
}
const additive = (m: THREE.ShaderMaterial) => { m.blendDst = THREE.OneFactor; return m; };

export class SurfaceMood {
  look: Look | null = null;
  private group = new THREE.Group();
  private domeMat = skyMat({
    side: THREE.BackSide,
    uniforms: {
      uZenith: { value: new THREE.Color() }, uHorizon: { value: new THREE.Color() }, uSun: { value: new THREE.Color() },
      uSunDir: { value: new THREE.Vector3() }, uZA: { value: 0 }, uHA: { value: 1 },
    },
    vertexShader: 'varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
      uniform vec3 uZenith, uHorizon, uSun, uSunDir; uniform float uZA, uHA; varying vec3 vDir;
      void main(){
        vec3 d = normalize(vDir);
        float t = pow(1.0 - clamp(d.y, 0.0, 1.0), 5.0);
        vec3 col = mix(uZenith, uHorizon, t);
        float a = mix(uZA, uHA, t);
        float s = max(dot(d, uSunDir), 0.0);
        col += uSun * (pow(s, 6.0) * 0.35 * t + pow(s, 90.0) * 0.4);
        if (d.y < 0.0) { col = uHorizon; a = uHA; }
        gl_FragColor = vec4(col, a);
      }`,
  });
  private dome = new THREE.Mesh(new THREE.SphereGeometry(850, 32, 16), this.domeMat);
  /** O Anel Fantasma visto do chão: um olho enorme no céu. */
  private ringMat = additive(skyMat({
    side: THREE.DoubleSide,
    uniforms: { uTime: { value: 0 }, uA: { value: 1 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
      uniform float uTime, uA; varying vec2 vUv;
      void main(){
        float r = length(vUv), a = atan(vUv.y, vUv.x);
        float b1 = (r - 0.82) / 0.018, b2 = (r - 0.82) / 0.1;
        float band = exp(-b1 * b1) * 1.4 + exp(-b2 * b2) * 0.3;
        float swirl = (0.5 + 0.5 * sin(a * 5.0 + r * 16.0 - uTime * 0.6)) * smoothstep(0.8, 0.15, r) * 0.16;
        float beat = 0.6 + 0.4 * pow(0.5 + 0.5 * sin(uTime * 0.9), 6.0);
        float core = exp(-r * r / 0.004) * 1.2 * beat + exp(-r * r / 0.05) * 0.18 * beat;
        vec3 col = vec3(0.62, 0.45, 1.0) * (band + swirl) + vec3(0.95, 0.85, 1.0) * core;
        gl_FragColor = vec4(col * uA, 1.0);
      }`,
  }));
  private ring = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.ringMat);
  /** Cortinas de aurora (Hydra). */
  private aurora: THREE.Mesh | null = null;
  private auroraMat = additive(skyMat({
    side: THREE.DoubleSide,
    uniforms: { uTime: { value: 0 } },
    vertexShader: `
      uniform float uTime; varying vec2 vUv;
      void main(){ vUv = uv; vec3 p = position; float w = sin(uv.x * 9.0 + uTime * 0.35) * 22.0 + sin(uv.x * 23.0 - uTime * 0.6) * 7.0;
        p.xz += normalize(p.xz) * w * (0.4 + uv.y); gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`,
    fragmentShader: `
      uniform float uTime; varying vec2 vUv;
      void main(){
        float rays = 0.55 + 0.45 * sin(vUv.x * 140.0 + sin(vUv.x * 13.0 + uTime * 0.4) * 6.0 + uTime * 0.8);
        float fade = smoothstep(0.0, 0.06, vUv.y) * pow(clamp(1.0 - vUv.y, 0.0, 1.0), 1.6) * smoothstep(0.0, 0.08, vUv.x) * smoothstep(1.0, 0.92, vUv.x);
        float pulse = 0.7 + 0.3 * sin(uTime * 0.25 + vUv.x * 4.0);
        vec3 col = mix(vec3(0.15, 1.0, 0.55), vec3(0.55, 0.25, 1.0), smoothstep(0.25, 0.9, vUv.y));
        gl_FragColor = vec4(col * rays * fade * pulse * 0.55, 1.0);
      }`,
  }));
  /** Eclipse vermelho (Vesper): disco preto com a coroa cor de sangue. */
  private eclipse: THREE.Group | null = null;
  /** Cinturão de asteroides de Hydra cruzando o céu. */
  private belt: ReturnType<typeof buildHydraBeltArc> | null = null;
  private saved: { light: [THREE.Color, number]; hemi: [THREE.Color, THREE.Color, number]; fill: [THREE.Color, number, THREE.Vector3] } | null = null;
  private sunDir = new THREE.Vector3();
  private time = 0;

  constructor(private game: Game) {
    this.dome.renderOrder = -9.5;
    this.ring.renderOrder = -8.6;
    this.group.add(this.dome, this.ring);
  }

  /** Planeta montado (início da descida ou pouso direto). */
  enter(p: PlanetDef) {
    const g = this.game, sp = g.space;
    const L = (this.look = LOOKS[p.id]);
    this.saved ??= {
      light: [sp.light.color.clone(), sp.light.intensity],
      hemi: [sp.hemi.color.clone(), sp.hemi.groundColor.clone(), sp.hemi.intensity],
      fill: [sp.fill.color.clone(), sp.fill.intensity, sp.fill.position.clone()],
    };
    this.sunDir.copy(dirOf(L.sun[0], L.sun[1]));
    sp.setSun(this.sunDir, L.sunSize || 1);
    sp.sun.visible = sp.halo.visible = L.sunSize > 0;
    sp.light.color.setHex(L.sunColor);
    sp.light.intensity = L.sunI;
    sp.hemi.color.setHex(L.hemiSky);
    sp.hemi.groundColor.setHex(L.hemiGround);
    sp.hemi.intensity = L.hemiI;
    sp.fill.color.setHex(L.fillColor);
    sp.fill.intensity = L.fillI;
    const u = this.domeMat.uniforms;
    u.uSunDir.value.copy(this.sunDir);
    u.uSun.value.setHex(L.sunColor);

    // o Anel Fantasma na direção real dele, bem alto e exagerado
    const to = REGIONS[5].center.clone().sub(p.pos);
    const az = Math.atan2(to.x, to.z);
    const el = THREE.MathUtils.degToRad(p.id === 'cinza' ? 34 : 40);
    const dir = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
    this.ring.position.copy(dir).multiplyScalar(760);
    this.ring.lookAt(0, 0, 0);
    this.ring.rotateX(1.05);
    this.ring.rotateZ(0.5);
    this.ring.scale.setScalar(760 * Math.tan(THREE.MathUtils.degToRad(26)));
    sp.fill.position.copy(dir).multiplyScalar(100);

    this.dropExtras();
    if (p.id === 'hydra') {
      this.group.add((this.aurora = this.buildAurora(az + Math.PI * 0.8)));
      // o cinturão sobe do lado oposto ao sol, cruzando o céu de horizonte a horizonte
      this.belt = buildHydraBeltArc(THREE.MathUtils.degToRad(L.sun[0]) + Math.PI * 0.85);
      this.group.add(this.belt.mesh);
    }
    if (p.id === 'vesper') this.group.add((this.eclipse = this.buildEclipse(this.sunDir)));
    sp.sky.add(this.group);
    sp.sky.visible = true;
  }

  /** Volta para o espaço: luz e sol originais. */
  leave() {
    const sp = this.game.space;
    sp.sky.remove(this.group);
    this.dropExtras();
    if (this.saved) {
      sp.light.color.copy(this.saved.light[0]); sp.light.intensity = this.saved.light[1];
      sp.hemi.color.copy(this.saved.hemi[0]); sp.hemi.groundColor.copy(this.saved.hemi[1]); sp.hemi.intensity = this.saved.hemi[2];
      sp.fill.color.copy(this.saved.fill[0]); sp.fill.intensity = this.saved.fill[1]; sp.fill.position.copy(this.saved.fill[2]);
    }
    this.saved = null;
    sp.setSun(Space.SUN_DIR);
    sp.sun.visible = sp.halo.visible = true;
    this.look = null;
  }

  /**
   * Cúpula conforme a altitude (`air`: 0 alto, 1 chão) e a tempestade (cor e força):
   * lá em cima o ar é ralo e o espaço aparece; na tempestade o céu fecha.
   */
  sky(air: number, storm: THREE.Color | null, k: number) {
    const L = this.look;
    if (!L) return;
    const u = this.domeMat.uniforms;
    u.uZenith.value.setHex(L.zenith);
    u.uHorizon.value.setHex(L.horizon);
    const thin = L.zAlpha > 0 ? 0.25 + 0.75 * air : 1;
    u.uZA.value = L.zAlpha * thin;
    u.uHA.value = L.hAlpha * (L.zAlpha > 0 ? 0.5 + 0.5 * air : 1);
    if (storm && k > 0) {
      u.uZenith.value.lerp(storm, k * 0.8);
      u.uHorizon.value.lerp(storm, k);
      u.uZA.value += (0.97 - u.uZA.value) * k;
      u.uHA.value += (1 - u.uHA.value) * k;
    }
    // através do ar o anel fica mais apagado; lá no alto (ar ralo) aparece inteiro
    this.ringMat.uniforms.uA.value = (L.ring + (1 - L.ring) * (1 - air)) * (1 - k * 0.9);
    if (this.belt) this.belt.material.uniforms.uA.value = (0.8 + 0.2 * (1 - air)) * (1 - k * 0.9);
  }

  update(dt: number) {
    this.time += dt;
    this.ringMat.uniforms.uTime.value = this.time;
    this.auroraMat.uniforms.uTime.value = this.time;
  }

  private dropExtras() {
    for (const o of [this.aurora, this.eclipse, this.belt?.mesh]) if (o) this.group.remove(o);
    this.aurora?.geometry.dispose();
    this.aurora = null;
    if (this.belt) { this.belt.mesh.geometry.dispose(); this.belt.material.dispose(); this.belt = null; }
    this.eclipse = null;
  }

  /** Três cortinas de aurora num arco do céu. */
  private buildAurora(az0: number): THREE.Mesh {
    const pos: number[] = [], uv: number[] = [], idx: number[] = [];
    const R = 700, N = 90;
    const bands: [number, number, number, number][] = [[az0, 1.5, 10, 230], [az0 + 0.9, 1.1, 16, 180], [az0 - 1.0, 0.9, 8, 150]];
    for (const [a0, span, elDeg, H] of bands) {
      const base = pos.length / 3;
      const y0 = R * Math.tan(THREE.MathUtils.degToRad(elDeg));
      for (let i = 0; i <= N; i++) {
        const t = i / N, a = a0 + (t - 0.5) * span;
        const rr = R * (1 + 0.08 * Math.sin(t * 5 + a0));
        const x = Math.sin(a) * rr, z = Math.cos(a) * rr;
        pos.push(x, y0, z, x, y0 + H, z);
        uv.push(t, 0, t, 1);
        if (i < N) { const k = base + i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    const m = new THREE.Mesh(geo, this.auroraMat);
    m.renderOrder = -8.8;
    m.frustumCulled = false;
    return m;
  }

  /** Disco preto com coroa vermelha, onde fica a "luz" de Vesper. */
  private buildEclipse(dir: THREE.Vector3): THREE.Group {
    const g = new THREE.Group();
    g.position.copy(dir).multiplyScalar(740);
    g.lookAt(0, 0, 0);
    const R = 740 * Math.tan(THREE.MathUtils.degToRad(7));
    // tudo na lista opaca (sem `transparent`), desenhado antes do chão e sem profundidade
    const corona = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture('#ff2a1a'), transparent: false, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false, fog: false }));
    corona.scale.setScalar(R * 5.5);
    corona.renderOrder = -8.9;
    const disc = new THREE.Mesh(new THREE.CircleGeometry(R, 48), new THREE.MeshBasicMaterial({ color: 0x000000, depthTest: false, depthWrite: false, fog: false }));
    disc.renderOrder = -8.7;
    const rim = new THREE.Mesh(new THREE.RingGeometry(R * 0.985, R * 1.05, 64), new THREE.MeshBasicMaterial({ color: 0xff5a3a, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false, fog: false }));
    rim.renderOrder = -8.65;
    disc.position.z = rim.position.z = 1;
    g.add(corona, disc, rim);
    return g;
  }
}
