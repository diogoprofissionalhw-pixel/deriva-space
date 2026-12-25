import * as THREE from 'three';
import { AuroraSky } from './auroraSky';
import { buildHydraBeltArc } from './hydraBelt';
import type { Game } from '../core/Game';
import type { PlanetDef, PlanetId } from './planets';
import { REGIONS } from './regions';
import { Space, glowTexture } from './Space';
import { vesperPack } from '../resources/vesperPack';
import { WIND_DIR, WIND_T, softTexture } from './greyDesert';

/**
 * Clima visual de cada planeta: luz (sol baixo, céu escuro), cúpula do céu com
 * brilho no horizonte, névoa e o que aparece lá em cima — o Anel Fantasma enorme
 * como um olho, o céu de aurora de Hydra (`AuroraSky`) e o eclipse vermelho de Vesper.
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
  /** Força do mapa de ambiente 360° (`scene.environment`); só Hydra tem um. */
  envI?: number;
  /** Céu nublado: nuvens que andam com o vento e o sol como um disco pálido atrás delas. */
  clouds?: boolean;
}

export const LOOKS: Record<PlanetId, Look> = {
  // deserto de areia cinza, nublado (o jogador pediu atmosfera, neblina e vento): céu claro da cor da
  // neblina no horizonte, nuvens andando e um sol pálido atrás delas, baixo o bastante para desenhar
  // as dunas e as ondinhas da areia
  cinza: {
    zenith: 0x7c7e83, horizon: 0xa9abaf, zAlpha: 1, hAlpha: 1,
    fog: 0xa9abaf, density: 0.00125, mist: 0.08, mistFall: 6, mistBase: -6,
    sun: [224, 24], sunColor: 0xfff5e8, sunI: 3.5, sunSize: 0,
    hemiSky: 0xc4c8d0, hemiGround: 0x85868a, hemiI: 1.55, fillColor: 0xb4b8c2, fillI: 0.3, ring: 0, clouds: true,
  },
  // céu de aurora (o `ceu_aurora.blend` do jogador, ver `AuroraSky`) com o sol baixo branco-dourado
  // do plano Hydra 2.0: azul só na sombra, neve quase branca, mapa de ambiente 360° para luz e
  // reflexos (`envI`); a aurora acende um contorno verde (a luz de preenchimento vem dela)
  hydra: {
    zenith: 0x01040a, horizon: 0x22404f, zAlpha: 1, hAlpha: 1,
    fog: 0x2a4458, density: 0.0021, mist: 0.12, mistFall: 5, mistBase: -2,
    sun: [140, 10], sunColor: 0xffe9cf, sunI: 2.6, sunSize: 0,
    hemiSky: 0x8fa8c8, hemiGround: 0xb7c6d4, hemiI: 1.6, fillColor: 0x40ff80, fillI: 0.45, ring: 0.3, envI: 0.6,
  },
  // noite sob um eclipse vermelho: luz cor de sangue, névoa roxa grossa, o que brilha se destaca
  vesper: {
    zenith: 0x040108, horizon: 0x3c0f2a, zAlpha: 0.78, hAlpha: 1,
    fog: 0x220b2a, density: 0.0023, mist: 0.18, mistFall: 4, mistBase: -2,
    sun: [60, 24], sunColor: 0xff6a50, sunI: 2.8, sunSize: 0,
    hemiSky: 0x8c5cb8, hemiGround: 0x341c40, hemiI: 2.3, fillColor: 0x9a5aff, fillI: 0.35, ring: 0.5,
  },
  // dia claro: a mesma luz, céu e neblina do visor do usuário
  alisia: {
    zenith: 0x3f86cc, horizon: 0xa9d0ee, zAlpha: 1, hAlpha: 1,
    fog: 0xa9d0ee, density: 0.0007, mist: 0, mistFall: 4, mistBase: -2,
    sun: [33.7, 42.9], sunColor: 0xffeed0, sunI: 3, sunSize: 0,
    hemiSky: 0xcfe6ff, hemiGround: 0x7a8a5a, hemiI: 2, fillColor: 0xffffff, fillI: 0, ring: 0,
  },
};

/**
 * Vesper 2.0 (com o céu do pacote do Blender, `vesperPack`): o céu 360° traz o
 * eclipse, o Anel Fantasma, a galáxia e os outros planetas; o mapa HDR dá a luz e
 * os reflexos. Sol mais fraco, céu-ambiente mais forte, névoa mais grossa e uma
 * névoa rasteira roxa até uns 2 m (o "chão enevoado" dos renders).
 */
export const VESPER2: Look = {
  ...LOOKS.vesper,
  density: 0.003, mist: 0.3, mistFall: 2, mistBase: -0.5,
  sunI: 2.2, hemiI: 2.6, envI: 1,
};

/** Mapa de ambiente de Vesper (PMREM do HDR do pacote), feito uma vez só. */
let vesperEnv: THREE.Texture | null = null;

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
      uMap: { value: null as THREE.Texture | null }, uUseMap: { value: 0 }, uTint: { value: new THREE.Color() }, uTintK: { value: 0 },
      uClouds: { value: 0 }, uNoise: { value: null as THREE.Texture | null }, uT: WIND_T, uWind: { value: new THREE.Vector2(WIND_DIR.x, WIND_DIR.z) },
    },
    vertexShader: 'varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
      uniform vec3 uZenith, uHorizon, uSun, uSunDir, uTint; uniform float uZA, uHA, uUseMap, uTintK, uClouds, uT; uniform vec2 uWind; varying vec3 vDir;
      uniform sampler2D uMap, uNoise;
      void main(){
        vec3 d = normalize(vDir);
        if (uUseMap > 0.5) {
          // céu pintado (equiretangular na convenção do three: centro = +X, direita = +Z)
          vec2 uv = vec2(atan(d.z, d.x) * 0.15915494 + 0.5, asin(clamp(d.y, -1.0, 1.0)) * 0.31830989 + 0.5);
          gl_FragColor = vec4(mix(texture2D(uMap, uv).rgb, uTint, uTintK), uHA);
          return;
        }
        float t = pow(1.0 - clamp(d.y, 0.0, 1.0), 5.0);
        vec3 col = mix(uZenith, uHorizon, t);
        float a = mix(uZA, uHA, t);
        float s = max(dot(d, uSunDir), 0.0);
        col += uSun * (pow(s, 6.0) * 0.35 * t + pow(s, 90.0) * 0.4);
        if (uClouds > 0.5) {
          // nuvens: duas camadas do mesmo ruído andando em velocidades diferentes, que se
          // dissolvem na neblina do horizonte; atrás delas, o sol é um disco pálido
          vec2 p = d.xz / (max(d.y, 0.0) + 0.14);
          float n1 = texture2D(uNoise, p * 0.085 - uWind * uT * 0.0035).r;
          float n2 = texture2D(uNoise, p * 0.21 - uWind * uT * 0.009 + n1 * 0.12).r;
          float c = smoothstep(0.36, 0.66, n1 * 0.62 + n2 * 0.38);
          vec3 cl = mix(uZenith * 0.8, uHorizon * 1.22, c);
          col = mix(uHorizon, cl, smoothstep(0.02, 0.32, d.y) * 0.9);
          float veil = 1.0 - c * 0.45;
          col += uSun * (smoothstep(0.9974, 0.9984, s) * 0.55 * veil + pow(s, 60.0) * 0.16 + pow(s, 8.0) * 0.07);
          col = mix(col, uTint, uTintK);
        }
        if (d.y < 0.0) { col = uClouds > 0.5 ? mix(uHorizon, uTint, uTintK) : uHorizon; a = uHA; }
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
  /** Céu de aurora de Hydra: cúpula estrelada própria e as três cortinas. */
  private aurora: AuroraSky | null = null;
  /** Eclipse vermelho (Vesper): disco preto com a coroa cor de sangue. */
  private eclipse: THREE.Group | null = null;
  /** Cinturão de asteroides de Hydra cruzando o céu. */
  private belt: ReturnType<typeof buildHydraBeltArc> | null = null;
  private saved: { light: [THREE.Color, number]; hemi: [THREE.Color, THREE.Color, number]; fill: [THREE.Color, number, THREE.Vector3] } | null = null;
  readonly sunDir = new THREE.Vector3();
  private time = 0;

  constructor(private game: Game) {
    this.dome.renderOrder = -9.5;
    this.ring.renderOrder = -8.6;
    this.group.add(this.dome, this.ring);
  }

  /** Planeta montado (início da descida ou pouso direto). */
  enter(p: PlanetDef) {
    const g = this.game, sp = g.space;
    const painted = p.id === 'vesper' && !!vesperPack.sky;
    const L = (this.look = painted ? VESPER2 : LOOKS[p.id]);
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
      // a aurora fica 40° à esquerda do sol baixo, do lado oposto ao arco do cinturão (que sobe
      // em sol + 153°) e longe do Anel Fantasma: as cortinas ocupam de −59° a +51° em volta disso
      this.aurora = new AuroraSky(g.renderer, THREE.MathUtils.degToRad(L.sun[0] - 40), this.sunDir, new THREE.Color(L.sunColor));
      this.dome.material = this.aurora.dome;
      this.group.add(this.aurora.group);
      sp.fill.position.copy(this.aurora.center).multiplyScalar(100);
      // luz e reflexos do mapa 360°; a nebulosa roxa do espaço some (o céu de Hydra é limpo)
      g.scene.environment = this.aurora.env;
      g.scene.environmentIntensity = L.envI ?? 0;
      sp.nebula.visible = false;
      // o cinturão sobe do lado oposto ao sol, cruzando o céu de horizonte a horizonte
      this.belt = buildHydraBeltArc(THREE.MathUtils.degToRad(L.sun[0]) + Math.PI * 0.85);
      this.group.add(this.belt.mesh);
    }
    u.uClouds.value = L.clouds ? 1 : 0;
    if (L.clouds) { u.uNoise.value = softTexture(); sp.nebula.visible = false; }
    u.uUseMap.value = painted ? 1 : 0;
    u.uMap.value = painted ? vesperPack.sky : null;
    this.ring.visible = !painted && p.id !== 'alisia';
    if (p.id === 'alisia') sp.nebula.visible = false;
    if (painted) {
      // o céu do pacote já tem o eclipse, o anel e os planetas; a luz vem do HDR
      if (vesperPack.env) {
        vesperEnv ??= (() => {
          const pm = new THREE.PMREMGenerator(g.renderer);
          const t = pm.fromEquirectangular(vesperPack.env).texture;
          pm.dispose();
          return t;
        })();
        g.scene.environment = vesperEnv;
        g.scene.environmentIntensity = L.envI ?? 1;
      }
      sp.nebula.visible = false;
    } else if (p.id === 'vesper') this.group.add((this.eclipse = this.buildEclipse(this.sunDir)));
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
    this.aurora?.sky(u.uZA.value, u.uHA.value, u.uHorizon.value, storm, k);
    u.uTintK.value = storm ? k * 0.85 : 0;
    if (storm) u.uTint.value.copy(storm);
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
    this.aurora?.update(this.time);
  }

  private dropExtras() {
    for (const o of [this.aurora?.group, this.eclipse, this.belt?.mesh]) if (o) this.group.remove(o);
    const g = this.game;
    if (this.aurora && g.scene.environment === this.aurora.env) g.scene.environment = null;
    if (vesperEnv && g.scene.environment === vesperEnv) g.scene.environment = null;
    this.domeMat.uniforms.uUseMap.value = 0;
    this.ring.visible = true;
    g.space.nebula.visible = true;
    this.aurora?.dispose();
    this.aurora = null;
    this.dome.material = this.domeMat;
    if (this.belt) { this.belt.mesh.geometry.dispose(); this.belt.material.dispose(); this.belt = null; }
    this.eclipse = null;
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
