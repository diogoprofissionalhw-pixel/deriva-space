import * as THREE from 'three';
import { glowTexture } from './Space';

/**
 * Sinalizadores arremessados: caem, quicam e queimam por 60 s com uma luz
 * laranja que tremula. As luzes ficam sempre na cena (apagadas quando sem uso):
 * acender e apagar não recompila os materiais.
 */
const LIFE = 60;
const MAX = 2;

interface Flare { mesh: THREE.Group; light: THREE.PointLight; vel: THREE.Vector3; life: number; resting: boolean }

export class Flares {
  private list: Flare[] = [];
  private stickGeo = new THREE.CylinderGeometry(0.05, 0.05, 0.4, 10);
  private stickMat = new THREE.MeshStandardMaterial({ color: 0x6a1a08, emissive: 0xff5a1a, emissiveIntensity: 2.5 });
  private glowMat = new THREE.SpriteMaterial({ map: glowTexture('#ff8a3d'), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });

  /** O sinalizador bateu no chão (barulho: isca para as minhocas de Cinza). */
  onImpact: ((pos: THREE.Vector3) => void) | null = null;

  constructor(private scene: THREE.Scene, private collide: (pos: THREE.Vector3, r: number, vel: THREE.Vector3) => number, private gravity: () => number) {
    for (let i = 0; i < MAX; i++) {
      const light = new THREE.PointLight(0xff7a30, 0, 26, 1.4);
      scene.add(light);
      const mesh = new THREE.Group();
      mesh.add(new THREE.Mesh(this.stickGeo, this.stickMat));
      const spr = new THREE.Sprite(this.glowMat);
      spr.scale.setScalar(1.6);
      spr.position.y = 0.2;
      mesh.add(spr);
      mesh.visible = false;
      scene.add(mesh);
      this.list.push({ mesh, light, vel: new THREE.Vector3(), life: 0, resting: false });
    }
  }

  /** Arremessa de `from` na direção `dir`; reaproveita o mais velho se todos estiverem acesos. */
  throw(from: THREE.Vector3, dir: THREE.Vector3) {
    const f = this.list.reduce((a, b) => (a.life <= b.life ? a : b));
    f.mesh.position.copy(from);
    f.vel.copy(dir).multiplyScalar(13).add(new THREE.Vector3(0, 3.5, 0));
    f.life = LIFE;
    f.resting = false;
    f.mesh.visible = true;
  }

  /** Sinalizadores queimando parados no chão (chiam: as minhocas ouvem). */
  burning(): THREE.Vector3[] {
    return this.list.filter((f) => f.life > 5 && f.resting).map((f) => f.mesh.position);
  }

  update(dt: number, time: number) {
    for (const f of this.list) {
      if (f.life <= 0) { f.light.intensity = 0; f.mesh.visible = false; continue; }
      f.life -= dt;
      if (!f.resting) {
        f.vel.y -= this.gravity() * dt;
        f.mesh.position.addScaledVector(f.vel, dt);
        f.mesh.rotation.x += dt * 9;
        const v = f.vel.clone();
        if (this.collide(f.mesh.position, 0.12, f.vel) > 0) {
          if (v.length() > 4) this.onImpact?.(f.mesh.position);
          // quica e perde força até parar deitado no chão
          f.vel.set(v.x * 0.35, Math.abs(v.y) * 0.25, v.z * 0.35);
          if (f.vel.length() < 1.2) { f.resting = true; f.mesh.rotation.set(Math.PI / 2, 0, Math.random() * 6); }
        }
      }
      const fade = Math.min(1, f.life / 5);
      f.light.position.copy(f.mesh.position).y += 0.4;
      f.light.intensity = (14 + Math.sin(time * 23) * 2.5 + Math.sin(time * 37) * 1.5) * fade;
      this.glowMat.opacity = 0.9;
      this.stickMat.emissiveIntensity = 1.5 + fade;
    }
  }
}
