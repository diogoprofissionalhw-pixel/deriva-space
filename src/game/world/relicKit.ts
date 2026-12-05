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

/** Atributo `occ` (escuro por vértice) a partir das posições. */
function addOcc(geo: THREE.BufferGeometry, occ: (x: number, y: number, z: number) => number) {
  const pos = geo.attributes.position as THREE.BufferAttribute, a = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) a[i] = occ(pos.getX(i), pos.getY(i), pos.getZ(i));
  geo.setAttribute('occ', new THREE.BufferAttribute(a, 1));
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
  /** Malha; com `occ`, o escuro de cada vértice (ver `caveLight.occAttribute`). */
  mesh(mat: THREE.Material, occ?: (x: number, y: number, z: number) => number): THREE.Mesh {
    const geo = mergeGeometries(this.parts)!;
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    this.parts.forEach((p) => p.dispose());
    this.parts = [];
    if (occ) addOcc(geo, occ);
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

/**
 * Junta peças guardando normais (sombreado suave), coordenadas de textura
 * (esticadas por `uv`, para a textura ficar no tamanho certo em cada peça) e cor
 * por vértice (multiplica a cor do material). Peças sem cor recebem `tint`.
 */
export class RichMerge {
  private parts: THREE.BufferGeometry[] = [];
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  add(geo: THREE.BufferGeometry, pos: THREE.Vector3, rot: THREE.Euler | THREE.Quaternion = new THREE.Euler(), scale: THREE.Vector3 | number = 1, o: { uv?: [number, number]; tint?: number | THREE.Color; uvTile?: number } = {}) {
    let g = geo.clone();
    if (!g.attributes.normal) g.computeVertexNormals();
    if (g.index) g = g.toNonIndexed();
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv' && k !== 'color') g.deleteAttribute(k);
    const n = g.attributes.position.count;
    const s = typeof scale === 'number' ? new THREE.Vector3(scale, scale, scale) : scale;
    if (o.uvTile) {
      // projeção pela face (eixo dominante da normal), em metros / `uvTile`
      const p = g.attributes.position as THREE.BufferAttribute, nr = g.attributes.normal as THREE.BufferAttribute, a = new Float32Array(n * 2), k = 1 / o.uvTile;
      for (let i = 0; i < n; i++) {
        const x = p.getX(i) * s.x, y = p.getY(i) * s.y, z = p.getZ(i) * s.z;
        const ax = Math.abs(nr.getX(i)), ay = Math.abs(nr.getY(i)), az = Math.abs(nr.getZ(i));
        const [u, v] = ax >= ay && ax >= az ? [z, y] : ay >= az ? [x, z] : [x, y];
        a[i * 2] = u * k; a[i * 2 + 1] = v * k;
      }
      g.setAttribute('uv', new THREE.Float32BufferAttribute(a, 2));
    } else if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(n * 2), 2));
    else if (o.uv) {
      const uv = g.attributes.uv as THREE.BufferAttribute;
      for (let i = 0; i < n; i++) uv.setXY(i, uv.getX(i) * o.uv[0], uv.getY(i) * o.uv[1]);
    }
    if (!g.attributes.color) {
      const c = o.tint instanceof THREE.Color ? o.tint : new THREE.Color().setScalar(o.tint ?? 1);
      const a = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
      g.setAttribute('color', new THREE.Float32BufferAttribute(a, 3));
    }
    const q = rot instanceof THREE.Quaternion ? rot : this.q.setFromEuler(rot);
    g.applyMatrix4(this.m.compose(pos, q, s));
    this.parts.push(g);
  }
  /** Peça já pronta (posição, normal, uv e cor), sem mexer. */
  raw(g: THREE.BufferGeometry) { this.parts.push(g); }
  get empty() { return this.parts.length === 0; }
  /** Malha; com `occ`, o escuro de cada vértice (ver `caveLight.occAttribute`). */
  mesh(mat: THREE.Material, occ?: (x: number, y: number, z: number) => number): THREE.Mesh {
    const geo = mergeGeometries(this.parts)!;
    this.parts.forEach((p) => p.dispose());
    this.parts = [];
    if (occ) addOcc(geo, occ);
    geo.computeBoundingSphere();
    return new THREE.Mesh(geo, mat);
  }
}
