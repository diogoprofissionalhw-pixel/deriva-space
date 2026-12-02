import * as THREE from 'three';
import { glowTexture } from './Space';

interface Burst { points: THREE.Points; vel: Float32Array; life: number; max: number; light?: THREE.PointLight }

/** Partículas e brilhos: explosões, faíscas de laser, vapor de gelo. */
export class Effects {
  private bursts: Burst[] = [];
  private tex = glowTexture('#ffffff');
  shake = 0;

  constructor(private scene: THREE.Scene) {}

  burst(pos: THREE.Vector3, color: number, count = 40, speed = 8, life = 1.2, size = 0.5, flash = false) {
    const positions = new Float32Array(count * 3);
    const vel = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions.set([pos.x, pos.y, pos.z], i * 3);
      const v = new THREE.Vector3().randomDirection().multiplyScalar(speed * (0.3 + Math.random()));
      vel.set([v.x, v.y, v.z], i * 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({ color, size, map: this.tex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    const points = new THREE.Points(geo, mat);
    this.scene.add(points);
    const b: Burst = { points, vel, life, max: life };
    if (flash) {
      b.light = new THREE.PointLight(color, 60, 30);
      b.light.position.copy(pos);
      this.scene.add(b.light);
    }
    this.bursts.push(b);
  }

  explosion(pos: THREE.Vector3, radius = 4, color = 0xffa040) {
    this.burst(pos, color, 80, radius * 3, 1.4, 0.9, true);
    this.burst(pos, 0xffffff, 25, radius * 1.5, 0.5, 1.4);
  }

  update(dt: number) {
    for (const b of this.bursts) {
      b.life -= dt;
      const arr = (b.points.geometry.attributes.position as THREE.BufferAttribute);
      for (let i = 0; i < b.vel.length; i++) arr.array[i] += b.vel[i] * dt;
      arr.needsUpdate = true;
      const t = Math.max(0, b.life / b.max);
      (b.points.material as THREE.PointsMaterial).opacity = t;
      if (b.light) b.light.intensity = 60 * t * t;
      if (b.life <= 0) {
        this.scene.remove(b.points);
        b.points.geometry.dispose();
        (b.points.material as THREE.Material).dispose();
        if (b.light) this.scene.remove(b.light);
      }
    }
    this.bursts = this.bursts.filter((b) => b.life > 0);
    this.shake = Math.max(0, this.shake - dt * 2);
  }
}
