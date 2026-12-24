import * as THREE from 'three';
import { softTexture } from './greyDesert';

/**
 * Poeira e areia das minhocas: nuvens que sobem do chão quando ela passa raso,
 * gêiseres de terra antes do bote e a erupção do buraco. Um só conjunto de
 * partículas (sem criar nada por quadro), com tamanho e transparência por
 * partícula e gravidade para os grãos.
 */
const MAX = 2400;

const VERT = /* glsl */ `
attribute float size;
attribute float alpha;
attribute vec3 tint;
attribute float heavy;
varying float vAlpha;
varying vec3 vTint;
varying vec2 vCut;
uniform float scale;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  float z = -mv.z;
  // perto da câmera a nuvem some (senão vira um borrão gigante na cara)
  vAlpha = alpha * smoothstep(2.0, 9.0, z);
  vTint = tint;
  // cada nuvem usa um pedaço diferente do ruído (grãos: nenhum)
  vCut = vec2(heavy > 0.5 ? -1.0 : fract(tint.r * 53.7), fract(tint.r * 91.3));
  gl_PointSize = min(size * scale / max(0.5, z), scale * 0.3);
  gl_Position = projectionMatrix * mv;
}`;

const FRAG = /* glsl */ `
uniform sampler2D uNoise;
varying float vAlpha;
varying vec3 vTint;
varying vec2 vCut;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float d = dot(c, c) * 4.0;
  if (d > 1.0) discard;
  float a = vAlpha * (1.0 - d) * (1.0 - d);
  // nuvem de borda desfiada, não uma bolinha
  if (vCut.x >= 0.0) a *= smoothstep(0.36, 0.62, texture2D(uNoise, vCut + gl_PointCoord * 0.6).r) * 1.6;
  gl_FragColor = vec4(vTint, a);
}`;

export class WormDust {
  readonly points: THREE.Points;
  private pos = new Float32Array(MAX * 3);
  private vel = new Float32Array(MAX * 3);
  private size = new Float32Array(MAX);
  private grow = new Float32Array(MAX);
  private alpha = new Float32Array(MAX);
  private tint = new Float32Array(MAX * 3);
  private life = new Float32Array(MAX);
  private max = new Float32Array(MAX);
  /** 1 = grão de areia (cai), 0 = poeira (flutua e se abre). */
  private heavy = new Float32Array(MAX);
  private a0 = new Float32Array(MAX);
  private next = 0;
  private live = 0;
  private mat: THREE.ShaderMaterial;
  private c = new THREE.Color();

  constructor(scene: THREE.Scene, private gravity: () => number) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('size', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('tint', new THREE.BufferAttribute(this.tint, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('heavy', new THREE.BufferAttribute(this.heavy, 1).setUsage(THREE.DynamicDrawUsage));
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false,
      uniforms: { scale: { value: 600 }, uNoise: { value: softTexture() } },
    });
    this.points = new THREE.Points(geo, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 2;
    scene.add(this.points);
  }

  /** Escala do tamanho na tela (altura da janela em pixels). */
  setScreen(h: number) { this.mat.uniforms.scale.value = h * 0.9; }

  private spawn(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, grow: number, alpha: number, life: number, color: number, light: number, heavy: boolean) {
    const i = this.next;
    this.next = (this.next + 1) % MAX;
    if (this.life[i] <= 0) this.live++;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz;
    this.size[i] = size;
    this.grow[i] = grow;
    this.alpha[i] = alpha;
    this.a0[i] = alpha;
    this.life[i] = life;
    this.max[i] = life;
    this.heavy[i] = heavy ? 1 : 0;
    this.c.setHex(color).multiplyScalar(light);
    this.tint[i * 3] = this.c.r; this.tint[i * 3 + 1] = this.c.g; this.tint[i * 3 + 2] = this.c.b;
  }

  /** Nuvem de poeira subindo de um ponto do chão (`k` = força). */
  puff(x: number, y: number, z: number, k: number, color: number, spread = 1.5) {
    const n = Math.round(3 + k * 6);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, r = Math.random() * spread;
      this.spawn(x + Math.cos(a) * r, y + 0.2, z + Math.sin(a) * r, Math.cos(a) * k * 1.2, 0.6 + Math.random() * 1.6 * k, Math.sin(a) * k * 1.2,
        1.2 + Math.random() * 1.5 * k, 2.2 + k * 1.5, 0.35 + 0.25 * Math.min(1, k), 1.6 + Math.random() * 1.6, color, 0.8 + Math.random() * 0.35, false);
    }
    // grãos pulando
    for (let i = 0; i < Math.round(k * 4); i++) {
      const a = Math.random() * Math.PI * 2;
      this.spawn(x, y + 0.1, z, Math.cos(a) * (1 + Math.random() * 2), 2 + Math.random() * 3 * k, Math.sin(a) * (1 + Math.random() * 2),
        0.1 + Math.random() * 0.12, 0, 1, 1.4, 0x86878b, 1, true);
    }
  }

  /** Gêiser de terra: jato estreito para cima (antes do bote). */
  geyser(x: number, y: number, z: number, h: number, color: number) {
    for (let i = 0; i < 10; i++) {
      this.spawn(x + (Math.random() - 0.5), y, z + (Math.random() - 0.5), (Math.random() - 0.5) * 1.5, h * (0.6 + Math.random() * 0.6), (Math.random() - 0.5) * 1.5,
        0.9 + Math.random(), 2.5, 0.55, 1.4 + Math.random(), color, 0.75 + Math.random() * 0.3, false);
    }
    for (let i = 0; i < 4; i++) {
      this.spawn(x, y, z, (Math.random() - 0.5) * 3, h * (0.8 + Math.random() * 0.6), (Math.random() - 0.5) * 3, 0.12 + Math.random() * 0.15, 0, 1, 2, 0x7d7e82, 1, true);
    }
  }

  /** Erupção do chão: onde a minhoca sai (ou entra): cortina de areia, anel de poeira e grãos voando. */
  erupt(x: number, y: number, z: number, r: number, color: number) {
    // nuvens do tamanho do buraco: um pouco sobe junto com o corpo, o resto corre
    // rente ao chão em anel (sem esconder o bicho)
    const k = r / 5, v = Math.sqrt(k);
    for (let i = 0; i < 130; i++) {
      const a = Math.random() * Math.PI * 2, rr = r * (0.75 + Math.random() * 0.5);
      const up = Math.random() < 0.4, out = up ? 1.5 : 5 + Math.random() * 5;
      this.spawn(x + Math.cos(a) * rr, y + Math.random() * 1.2, z + Math.sin(a) * rr,
        Math.cos(a) * out * v, (up ? 4 + Math.random() * 8 : 0.4 + Math.random() * 1.8) * v, Math.sin(a) * out * v,
        (1.8 + Math.random() * 2) * k, (1.4 + Math.random() * 1.6) * k, up ? 0.62 : 0.72, 1.8 + Math.random() * 2, color, 0.7 + Math.random() * 0.4, false);
    }
    // cortina de areia jogada para cima e para fora
    for (let i = 0; i < 260; i++) {
      const a = Math.random() * Math.PI * 2, sp = (2 + Math.random() * 7) * v;
      this.spawn(x + Math.cos(a) * r * 0.75, y + 0.5, z + Math.sin(a) * r * 0.75, Math.cos(a) * sp, (3 + Math.random() * 11) * v, Math.sin(a) * sp,
        (0.1 + Math.random() * 0.16) * v, 0, 1, 3 + Math.random(), Math.random() < 0.4 ? 0xb4b5b8 : 0x86878b, 1, true);
    }
  }

  /** Areia em volta do buraco enquanto o corpo passa por ele. */
  skirt(x: number, y: number, z: number, r: number, color: number) {
    for (let i = 0; i < 5; i++) {
      const a = Math.random() * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), k = r / 5;
      this.spawn(x + c * r, y + 0.3, z + s * r, c * 1.6, 0.8 + Math.random() * 1.4, s * 1.6, (0.9 + Math.random()) * k, 1.5 * k, 0.5, 1.2 + Math.random(), color, 0.75 + Math.random() * 0.35, false);
    }
  }

  /** Areia escorrendo do corpo que acabou de sair do chão. */
  shed(pts: THREE.Vector3[], r: number, floor: number, color: number) {
    for (let i = 0; i < 14; i++) {
      const p = pts[Math.floor(Math.random() * Math.min(pts.length, 14))];
      if (p.y < floor + r) continue;
      const a = Math.random() * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      this.spawn(p.x + c * r * 1.05, p.y, p.z + s * r * 1.05, c * 1.5, Math.random(), s * 1.5, 0.12 + Math.random() * 0.14, 0, 0.9, 3, color, 0.8 + Math.random() * 0.4, true);
    }
  }

  clear() {
    this.life.fill(0);
    this.alpha.fill(0);
    this.live = 0;
    this.points.visible = false;
  }

  update(dt: number, ground: (x: number, z: number) => number) {
    if (this.live <= 0) { this.points.visible = false; return; }
    this.points.visible = true;
    const g = this.gravity();
    let live = 0;
    for (let i = 0; i < MAX; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      if (this.life[i] <= 0) { this.alpha[i] = 0; continue; }
      live++;
      const k = i * 3;
      if (this.heavy[i]) {
        this.vel[k + 1] -= g * dt;
      } else {
        // poeira: freia no ar (vácuo de Cinza: freia pouco) e se espalha
        const drag = Math.exp(-dt * 0.9);
        this.vel[k] *= drag; this.vel[k + 1] = this.vel[k + 1] * drag - g * 0.05 * dt; this.vel[k + 2] *= drag;
        this.size[i] += this.grow[i] * dt;
      }
      this.pos[k] += this.vel[k] * dt;
      this.pos[k + 1] += this.vel[k + 1] * dt;
      this.pos[k + 2] += this.vel[k + 2] * dt;
      if (this.heavy[i]) {
        const F = ground(this.pos[k], this.pos[k + 2]);
        if (this.pos[k + 1] < F + 0.1) { this.pos[k + 1] = F + 0.1; this.vel[k] *= 0.3; this.vel[k + 2] *= 0.3; this.vel[k + 1] = Math.abs(this.vel[k + 1]) * 0.2; }
      }
      const t = this.life[i] / this.max[i];
      this.alpha[i] = this.a0[i] * (this.heavy[i] ? Math.min(1, t * 4) : Math.min(1, (1 - t) * 6) * t);
    }
    this.live = live;
    const geo = this.points.geometry;
    (geo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (geo.attributes.size as THREE.BufferAttribute).needsUpdate = true;
    (geo.attributes.alpha as THREE.BufferAttribute).needsUpdate = true;
    (geo.attributes.tint as THREE.BufferAttribute).needsUpdate = true;
    (geo.attributes.heavy as THREE.BufferAttribute).needsUpdate = true;
  }
}
