import * as THREE from 'three';
import { config } from '../core/Settings';

/**
 * Versões simples das peças da floresta de Vesper para longe (LOD). Os vértices de
 * cada casa de uma grade viram um só (média de posição, normal, cor...) e os
 * triângulos que somem saem; vértices virados para lados diferentes não se juntam,
 * então a borda dos chapéus continua marcada. Feito uma vez por geometria.
 */
function cluster(src: THREE.BufferGeometry, cells: number): THREE.BufferGeometry {
  const pos = src.attributes.position, nrm = src.attributes.normal;
  src.computeBoundingBox();
  const b = src.boundingBox!, size = b.getSize(new THREE.Vector3());
  const step = Math.max(size.x, size.y, size.z) / cells;
  const keys = Object.keys(src.attributes);
  const sums = keys.map(() => [] as number[]), count: number[] = [];
  // a posição é a média da casa inteira (igual para todos os lados): a malha continua fechada
  const spots = new Map<number, number[]>(), spotOf: number[][] = [];
  const ids = new Map<number, number>(), of = new Int32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    const cx = Math.round((pos.getX(i) - b.min.x) / step), cy = Math.round((pos.getY(i) - b.min.y) / step), cz = Math.round((pos.getZ(i) - b.min.z) / step);
    const nx = nrm.getX(i), ny = nrm.getY(i), nz = nrm.getZ(i);
    const ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz);
    const side = ay > ax && ay > az ? (ny > 0 ? 0 : 1) : 2;
    const spot = (cx * 1024 + cy) * 1024 + cz, k = spot * 4 + side;
    let sp = spots.get(spot);
    if (!sp) spots.set(spot, (sp = [0, 0, 0, 0]));
    sp[0] += pos.getX(i); sp[1] += pos.getY(i); sp[2] += pos.getZ(i); sp[3]++;
    let id = ids.get(k);
    if (id === undefined) { ids.set(k, (id = count.length)); count.push(0); spotOf.push(sp); keys.forEach((n, a) => { for (let c = 0; c < src.attributes[n].itemSize; c++) sums[a].push(0); }); }
    of[i] = id;
    count[id]++;
    keys.forEach((n, a) => { const at = src.attributes[n], s = at.itemSize; for (let c = 0; c < s; c++) sums[a][id! * s + c] += at.getComponent(i, c); });
  }
  const out = new THREE.BufferGeometry();
  keys.forEach((n, a) => {
    const s = src.attributes[n].itemSize, arr = new Float32Array(sums[a].length);
    for (let i = 0; i < arr.length; i++) arr[i] = sums[a][i] / count[(i / s) | 0];
    if (n === 'position') for (let i = 0; i < arr.length; i++) arr[i] = spotOf[(i / 3) | 0][i % 3] / spotOf[(i / 3) | 0][3];
    if (n === 'normal') for (let i = 0; i < arr.length; i += 3) { const l = Math.hypot(arr[i], arr[i + 1], arr[i + 2]) || 1; arr[i] /= l; arr[i + 1] /= l; arr[i + 2] /= l; }
    out.setAttribute(n, new THREE.BufferAttribute(arr, s));
  });
  const idx: number[] = [], seen = new Set<string>();
  // o canto lateral e o de cima da mesma casa ocupam o mesmo ponto: triângulo sem área sai
  const P = out.attributes.position, u = new THREE.Vector3(), v = new THREE.Vector3(), o = new THREE.Vector3();
  const at = (i: number) => (src.index ? src.index.getX(i) : i), n = src.index ? src.index.count : pos.count;
  for (let i = 0; i + 2 < n; i += 3) {
    const x = of[at(i)], y = of[at(i + 1)], z = of[at(i + 2)];
    if (x === y || y === z || x === z) continue;
    o.fromBufferAttribute(P, x);
    if (u.fromBufferAttribute(P, y).sub(o).cross(v.fromBufferAttribute(P, z).sub(o)).length() < step * step * 1e-4) continue;
    const m = Math.min(x, y, z), k = x === m ? `${x},${y},${z}` : y === m ? `${y},${z},${x}` : `${z},${x},${y}`;
    if (seen.has(k)) continue;
    seen.add(k);
    idx.push(x, y, z);
  }
  out.setIndex(idx);
  out.computeBoundingSphere();
  return out;
}

const tris = (g: THREE.BufferGeometry) => (g.index ? g.index.count : g.attributes.position.count) / 3;
const cache = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry[]>();

/** [perto, médio, longe] de uma geometria (a mesma três vezes se ela já é simples). */
export function lodsOf(geo: THREE.BufferGeometry): THREE.BufferGeometry[] {
  let l = cache.get(geo);
  if (l) return l;
  const n = tris(geo);
  /** A grade mais fina que fica dentro do orçamento de triângulos. */
  const fit = (budget: number) => {
    for (const c of [28, 20, 14, 10, 7]) { const g = cluster(geo, c); if (tris(g) <= budget || c === 7) return tris(g) >= 4 ? g : geo; g.dispose(); }
    return geo;
  };
  if (n < 120 || !geo.attributes.normal) l = [geo, geo, geo];
  else l = [geo, fit(n * 0.4), fit(n * 0.14)];
  cache.set(geo, l);
  return l;
}

/** Distâncias (m) em que entram a versão média e a de longe. */
export const lodRange = (): [number, number] => (config.quality === 'alta' ? [30, 62] : config.quality === 'media' ? [22, 48] : [16, 40]);

const M = new THREE.Matrix4(), C = new THREE.Color();
const HIDDEN = 3;

/**
 * Uma peça repetida (`src`, fora da cena: guarda a posição de todas) desenhada por
 * três `InstancedMesh`, uma por versão. Cada exemplar entra na versão da distância
 * dele; o que está atrás da câmera ou longe demais não entra em nenhuma.
 */
export class LodSet {
  readonly layers: THREE.InstancedMesh[];
  private pos: Float32Array;
  private at: Uint8Array;
  private ver = -1;

  constructor(readonly src: THREE.InstancedMesh, private far: number, cast: boolean) {
    const n = src.count;
    this.pos = new Float32Array(n * 4);
    this.at = new Uint8Array(n).fill(255);
    this.layers = lodsOf(src.geometry).map((geo, i) => {
      const m = new THREE.InstancedMesh(geo, src.material, n);
      m.count = 0;
      m.visible = false;
      m.frustumCulled = false; // quem descarta é `update`
      // a versão de longe fica fora da área da sombra
      m.castShadow = cast && i < 2;
      m.receiveShadow = src.receiveShadow;
      m.renderOrder = src.renderOrder;
      if (src.instanceColor) m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
      return m;
    });
  }

  private read() {
    this.ver = this.src.instanceMatrix.version;
    const g = this.src.geometry;
    if (!g.boundingSphere) g.computeBoundingSphere();
    const r = g.boundingSphere!.radius + g.boundingSphere!.center.length();
    for (let i = 0; i < this.src.count; i++) {
      this.src.getMatrixAt(i, M);
      this.pos[i * 4] = M.elements[12]; this.pos[i * 4 + 1] = M.elements[13]; this.pos[i * 4 + 2] = M.elements[14];
      this.pos[i * 4 + 3] = r * M.getMaxScaleOnAxis();
    }
  }

  /** `view`: planos da câmera (já com folga); `keep`: raio em que nada atrás da câmera some (sombras). */
  update(cx: number, cz: number, view: THREE.Frustum, keep: number, [near, mid]: [number, number]) {
    let dirty = this.ver !== this.src.instanceMatrix.version;
    if (dirty) this.read();
    const p = this.pos, pl = view.planes;
    for (let i = 0; i < this.at.length; i++) {
      const x = p[i * 4], y = p[i * 4 + 1], z = p[i * 4 + 2], r = p[i * 4 + 3];
      const d = Math.hypot(x - cx, z - cz) - r * 0.5;
      let to = r === 0 || (this.far && d > this.far) ? HIDDEN : d < near ? 0 : d < mid ? 1 : 2;
      if (to !== HIDDEN && d > keep) for (let k = 0; k < 4; k++) {
        const q = pl[k];
        if (q.normal.x * x + q.normal.y * y + q.normal.z * z + q.constant < -r) { to = HIDDEN; break; }
      }
      if (to !== this.at[i]) { this.at[i] = to; dirty = true; }
    }
    if (!dirty) return;
    const n = [0, 0, 0];
    for (let i = 0; i < this.at.length; i++) {
      const l = this.at[i];
      if (l === HIDDEN) continue;
      this.src.getMatrixAt(i, M);
      this.layers[l].setMatrixAt(n[l], M);
      if (this.src.instanceColor) { this.src.getColorAt(i, C); this.layers[l].setColorAt(n[l], C); }
      n[l]++;
    }
    this.layers.forEach((m, l) => {
      m.count = n[l];
      m.visible = n[l] > 0;
      if (!n[l]) return;
      m.instanceMatrix.clearUpdateRanges();
      m.instanceMatrix.addUpdateRange(0, n[l] * 16);
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    });
  }

  dispose() { for (const m of this.layers) m.dispose(); }
}

/** Vale a pena ter versões simples? (muitos triângulos somando todos os exemplares) */
export const worthLod = (m: THREE.InstancedMesh) => { const n = tris(m.geometry); return n >= 60 && n * m.count > 15000; };
