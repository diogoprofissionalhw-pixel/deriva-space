import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** Peças comuns das relíquias e das naves caídas. */

/** Coluna vertical que o jogador não atravessa. */
export interface Collider { x: number; z: number; r: number; top: number }
/** Parede fina: segmento no chão de (x1, z1) a (x2, z2), com espessura `r` (para andar por dentro das naves). */
export interface Wall { x1: number; z1: number; x2: number; z2: number; r: number; top: number }
/** Área ocupada (cápsula no chão): a decoração e os recursos do chão desviam dela. */
export interface Clear { x1: number; z1: number; x2: number; z2: number; r: number }
export interface Piece { x: number; z: number; r: number; cols: Collider[]; walls: Wall[]; clear: Clear[] }

/** Distância do ponto ao segmento (no chão). */
export function segDist(px: number, pz: number, x1: number, z1: number, x2: number, z2: number) {
  const ex = x2 - x1, ez = z2 - z1, L2 = ex * ex + ez * ez;
  const k = L2 > 1e-9 ? Math.max(0, Math.min(1, ((px - x1) * ex + (pz - z1) * ez) / L2)) : 0;
  return Math.hypot(px - (x1 + ex * k), pz - (z1 + ez * k));
}

export function mulberry(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Junta várias peças numa malha só (uma chamada de desenho por material). */
export class Merge {
  private parts: THREE.BufferGeometry[] = [];
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  /** `smooth`: vértices juntos e normais suaves (neve); senão, faces chapadas. */
  constructor(private smooth = false) {}
  add(geo: THREE.BufferGeometry, pos: THREE.Vector3, rot: THREE.Euler = new THREE.Euler(), scale: THREE.Vector3 | number = 1) {
    let g = geo.index && !this.smooth ? geo.toNonIndexed() : geo.clone();
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && (this.smooth || k !== 'normal')) g.deleteAttribute(k);
    if (this.smooth) g = mergeVertices(g, 1e-3);
    const s = typeof scale === 'number' ? new THREE.Vector3(scale, scale, scale) : scale;
    g.applyMatrix4(this.m.compose(pos, this.q.setFromEuler(rot), s));
    this.parts.push(g);
  }
  get empty() { return this.parts.length === 0; }
  mesh(mat: THREE.Material): THREE.Mesh {
    const geo = mergeGeometries(this.parts)!;
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    this.parts.forEach((p) => p.dispose());
    this.parts = [];
    return new THREE.Mesh(geo, mat);
  }
}

/** Pedra irregular (dodecaedro com os vértices mexidos). */
export function rock(rand: () => number): THREE.BufferGeometry {
  const g = new THREE.DodecahedronGeometry(1, 1);
  const p = g.attributes.position as THREE.BufferAttribute;
  const seen = new Map<string, number>();
  for (let i = 0; i < p.count; i++) {
    const key = `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
    let k = seen.get(key);
    if (k === undefined) { k = 0.82 + rand() * 0.36; seen.set(key, k); }
    p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k);
  }
  return g;
}

export const std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial({ flatShading: true, roughness: 0.85, ...o });
