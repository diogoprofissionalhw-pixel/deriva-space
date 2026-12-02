import * as THREE from 'three';

export const rand = (a: number, b: number) => a + Math.random() * (b - a);
export const randInt = (a: number, b: number) => Math.floor(rand(a, b + 1));
export const pick = <T>(arr: readonly T[]) => arr[Math.floor(Math.random() * arr.length)];
export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export function weighted<T>(entries: [T, number][]): T {
  const total = entries.reduce((s, [, w]) => s + w, 0);
  let r = Math.random() * total;
  for (const [v, w] of entries) { r -= w; if (r <= 0) return v; }
  return entries[0][0];
}

/** Ponto aleatório numa casca esférica. */
export function randomOnShell(min: number, max: number): THREE.Vector3 {
  const v = new THREE.Vector3(rand(-1, 1), rand(-0.5, 0.5), rand(-1, 1)).normalize();
  return v.multiplyScalar(rand(min, max));
}

/** Distância de maior aproximação de uma trajetória retilínea a um ponto. */
export function closestApproach(pos: THREE.Vector3, vel: THREE.Vector3, target: THREE.Vector3) {
  const rel = target.clone().sub(pos);
  const v2 = vel.lengthSq();
  const t = v2 > 1e-6 ? Math.max(0, rel.dot(vel) / v2) : 0;
  const closest = pos.clone().addScaledVector(vel, t);
  return { distance: closest.distanceTo(target), time: t };
}

export const fmtTime = (s: number) => `${Math.floor(s / 60)}:${Math.floor(s % 60).toString().padStart(2, '0')}`;
