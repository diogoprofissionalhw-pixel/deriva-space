import * as THREE from 'three';
import { VESPER_FRUITS } from '../resources/vesperFruits';

/**
 * Efeitos dos frutos de Vesper que quebram ao cair (`quebra_m` do pacote do
 * Blender): estilhaços com a cor do fruto, as sementes acesas da romã (ficam no
 * chão), a nuvem rosa do fruto-esporo (embaça a vista de quem está perto por 4 s)
 * e a poça de mel do bulbo (gruda: anda pela metade dentro dela). Tudo brilha sozinho
 * (aditivo, sem luz pontual).
 */
interface Burst { pts: THREE.Points; vel: Float32Array; life: number; max: number; grav: number; ground: (x: number, z: number) => number; settle: boolean }
interface Pool { mesh: THREE.Mesh; x: number; z: number; r: number; life: number }

/** Pontinho de luz (textura radial) para partículas e brilhos. */
export const GLOW_DOT = (() => {
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.35, 'rgba(255,255,255,0.6)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 32, 32);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
})();

/** Halo aceso (sprite aditivo, fora da névoa): a lágrima-rubi se vê a 40 m. */
export function glowSprite(color: string | number, size: number) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW_DOT, color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false }));
  s.scale.setScalar(size);
  s.renderOrder = 2;
  return s;
}

export class FruitFx {
  readonly group = new THREE.Group();
  private bursts: Burst[] = [];
  private pools: Pool[] = [];
  /** Segundos de vista embaçada (nuvem de esporos). */
  private blur = 0;
  private veil: HTMLDivElement | null = null;

  /** Um fruto estourou em `p` (veio de `h` metros): estilhaços e o efeito de cada um. */
  burst(item: string, p: THREE.Vector3, ground: (x: number, z: number) => number, eye: THREE.Vector3) {
    const color = new THREE.Color(item === 'agua' ? '#7fd8ff' : VESPER_FRUITS[item]?.cor ?? '#ffffff');
    const spore = item === 'esporo', seeds = item === 'roma';
    const n = spore ? 160 : seeds ? 26 : 40;
    this.spray(p, color, n, spore ? 0.9 : 2.6, spore ? -0.25 : 9, spore ? 4.5 : seeds ? 25 : 1.4, spore ? 0.35 : seeds ? 0.12 : 0.09, ground, seeds);
    if (spore && eye.distanceTo(p) < 4.5) this.blur = 4;
    if (item === 'bulbo_mel') this.pool(p.x, p.z, ground(p.x, p.z));
  }

  private spray(p: THREE.Vector3, color: THREE.Color, n: number, speed: number, grav: number, life: number, size: number, ground: (x: number, z: number) => number, settle: boolean) {
    const pos = new Float32Array(n * 3), vel = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      pos[i * 3] = p.x; pos[i * 3 + 1] = p.y; pos[i * 3 + 2] = p.z;
      const a = Math.random() * Math.PI * 2, up = Math.random();
      const s = speed * (0.4 + Math.random() * 0.6);
      vel[i * 3] = Math.cos(a) * s * Math.sqrt(1 - up * up);
      vel[i * 3 + 1] = up * s * (grav < 0 ? 0.3 : 1.2);
      vel[i * 3 + 2] = Math.sin(a) * s * Math.sqrt(1 - up * up);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const pts = new THREE.Points(geo, new THREE.PointsMaterial({ map: GLOW_DOT, color, size, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true }));
    pts.frustumCulled = false;
    this.group.add(pts);
    this.bursts.push({ pts, vel, life: life, max: life, grav, ground, settle });
  }

  private pool(x: number, z: number, y: number) {
    const mesh = new THREE.Mesh(
      new THREE.CircleGeometry(0.9, 20).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xffb03a, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -2 }),
    );
    mesh.position.set(x, y + 0.04, z);
    this.group.add(mesh);
    this.pools.push({ mesh, x, z, r: 0.9, life: 30 });
  }

  /** O jogador está pisando numa poça de mel? (anda pela metade) */
  sticky(x: number, z: number) {
    return this.pools.some((p) => Math.hypot(p.x - x, p.z - z) < p.r);
  }

  update(dt: number) {
    for (const b of this.bursts) {
      b.life -= dt;
      const arr = b.pts.geometry.attributes.position.array as Float32Array;
      for (let i = 0; i < arr.length; i += 3) {
        b.vel[i + 1] -= b.grav * dt;
        // nuvem: freia no ar; o resto cai e para no chão
        if (b.grav < 0) { b.vel[i] *= 1 - dt * 1.2; b.vel[i + 2] *= 1 - dt * 1.2; b.vel[i + 1] = Math.min(b.vel[i + 1], 0.4); }
        arr[i] += b.vel[i] * dt; arr[i + 1] += b.vel[i + 1] * dt; arr[i + 2] += b.vel[i + 2] * dt;
        const gy = b.ground(arr[i], arr[i + 2]) + 0.04;
        if (arr[i + 1] < gy) { arr[i + 1] = gy; b.vel[i] = b.vel[i + 1] = b.vel[i + 2] = 0; }
      }
      b.pts.geometry.attributes.position.needsUpdate = true;
      const m = b.pts.material as THREE.PointsMaterial;
      // as sementes ficam acesas e só apagam no fim
      m.opacity = b.settle ? Math.min(1, b.life / 3) : Math.min(1, (b.life / b.max) * 1.6);
    }
    for (const b of this.bursts) if (b.life <= 0) { this.group.remove(b.pts); b.pts.geometry.dispose(); (b.pts.material as THREE.Material).dispose(); }
    this.bursts = this.bursts.filter((b) => b.life > 0);
    for (const p of this.pools) { p.life -= dt; (p.mesh.material as THREE.MeshBasicMaterial).opacity = 0.55 * Math.min(1, p.life / 4); }
    for (const p of this.pools) if (p.life <= 0) { this.group.remove(p.mesh); p.mesh.geometry.dispose(); }
    this.pools = this.pools.filter((p) => p.life > 0);
    this.updateVeil(dt);
  }

  /** Vista embaçada e rosada (nuvem de esporos): uma película por cima da tela. */
  private updateVeil(dt: number) {
    if (this.blur <= 0 && !this.veil) return;
    this.blur = Math.max(0, this.blur - dt);
    if (!this.veil) {
      const v = document.createElement('div');
      v.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:5;background:radial-gradient(ellipse at center, rgba(255,122,230,0.10), rgba(120,30,110,0.45));backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px)';
      document.body.appendChild(v);
      this.veil = v;
    }
    const k = Math.min(1, this.blur / 1.5);
    this.veil.style.opacity = String(k);
    if (k <= 0) { this.veil.remove(); this.veil = null; }
  }

  clear() {
    for (const b of this.bursts) { this.group.remove(b.pts); b.pts.geometry.dispose(); }
    for (const p of this.pools) this.group.remove(p.mesh);
    this.bursts = [];
    this.pools = [];
    this.blur = 0;
    this.veil?.remove();
    this.veil = null;
  }
}
