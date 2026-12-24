import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Desempenho da nave: um módulo é montado com dezenas de peças pequenas (só a
 * cápsula tem ~160) e cada uma custava uma chamada de desenho. Aqui as peças que
 * andam juntas e usam o mesmo material viram uma malha só, sem mudar o visual.
 *
 * O que se mexe é descoberto rodando a animação do módulo em vários instantes:
 * cada peça é presa ao ancestral mais alto em relação ao qual ela nunca se mexe
 * (a raiz, se for fixa; o grupo que gira, se for parte de uma hélice).
 */

/** Instantes da animação em que as posições são comparadas: [tempo, eficiência, carga]. */
const SAMPLES: [number, number, number][] = [[0, 1, 0], [0.37, 0, 0.5], [1.93, 0.5, 1], [5.31, 1, 0.3], [11.17, 1, 1], [23.7, 0.25, 0]];

const same = (a: THREE.Matrix4, b: THREE.Matrix4) => a.elements.every((v, i) => Math.abs(v - b.elements[i]) < 1e-5);
const PLAIN = ['position', 'normal', 'uv', 'uv1', 'color'];
const noop = THREE.Object3D.prototype.onBeforeRender;

/** Só os atributos que o material usa, sempre com índice (para todas poderem se juntar). */
function clean(src: THREE.BufferGeometry, mat: THREE.Material, m: THREE.Matrix4): THREE.BufferGeometry | null {
  const p = src.attributes.position, n = src.attributes.normal;
  if (!p || !n || Object.keys(src.morphAttributes).length || src.drawRange.start !== 0 || src.drawRange.count !== Infinity) return null;
  const geo = new THREE.BufferGeometry();
  const copy = (k: string, size: number) => {
    const a = src.attributes[k], out = new Float32Array(p.count * size);
    if (a) for (let i = 0; i < p.count; i++) for (let c = 0; c < size; c++) out[i * size + c] = a.getComponent(i, c);
    else if (k === 'color') out.fill(1);
    geo.setAttribute(k, new THREE.BufferAttribute(out, size));
  };
  copy('position', 3); copy('normal', 3);
  const M = mat as THREE.MeshPhysicalMaterial;
  if (Object.values(M).some((v) => (v as THREE.Texture | null)?.isTexture)) copy('uv', 2);
  if (mat.vertexColors) copy('color', 3);
  const idx = src.index ? Array.from(src.index.array) : Array.from({ length: p.count }, (_, i) => i);
  // espelhada (escala negativa): inverte os triângulos para continuarem virados para fora
  if (m.determinant() < 0) for (let i = 0; i + 2 < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]];
  geo.setIndex(idx);
  return geo.applyMatrix4(m);
}

export function batchModule(root: THREE.Group) {
  const animate = root.userData.animate as ((t: number, e: number, c: number) => void) | undefined;
  const meshes: THREE.Mesh[] = [];
  root.traverse((o) => {
    const m = o as THREE.Mesh & { isInstancedMesh?: boolean; isSkinnedMesh?: boolean };
    if (!m.isMesh || m.isInstancedMesh || m.isSkinnedMesh || Array.isArray(m.material) || m.children.length) return;
    if (m.onBeforeRender !== noop || m.name || Object.keys(m.userData).some((k) => k !== 'cell') || !m.material.visible) return;
    // shaders próprios e atributos fora do comum ficam como estão
    if ((m.material as THREE.ShaderMaterial).isShaderMaterial || Object.keys(m.geometry.attributes).some((k) => !PLAIN.includes(k)) || (m.geometry.attributes.color?.itemSize ?? 3) !== 3) return;
    meshes.push(m);
  });
  if (meshes.length < 2) return;

  /** Matriz de cada peça em relação a cada ancestral (da raiz para baixo), por instante. */
  const chain = (m: THREE.Object3D) => { const l: THREE.Object3D[] = []; for (let o = m.parent; o; o = o.parent) { l.unshift(o); if (o === root) break; } return l; };
  const info = meshes.map((m) => ({ m, up: chain(m), rel: [] as THREE.Matrix4[], ok: [] as boolean[], shown: true, geo: m.geometry, mat: m.material as THREE.Material }));
  const inv = new THREE.Matrix4();
  for (const [k, s] of (animate ? SAMPLES : SAMPLES.slice(0, 1)).entries()) {
    root.userData.steer = k * 0.3 - 0.5;
    root.userData.thrust = k * 0.2;
    animate?.(...s);
    root.updateMatrixWorld(true);
    for (const it of info) {
      if (it.m.geometry !== it.geo || it.m.material !== it.mat || !it.m.visible || it.up.some((o) => o !== root && !o.visible)) it.shown = false;
      it.up.forEach((o, i) => {
        const rel = new THREE.Matrix4().multiplyMatrices(inv.copy(o.matrixWorld).invert(), it.m.matrixWorld);
        if (k === 0) { it.rel[i] = rel; it.ok[i] = true; } else if (it.ok[i] && !same(rel, it.rel[i])) it.ok[i] = false;
      });
    }
  }
  delete root.userData.steer;
  delete root.userData.thrust;
  animate?.(0, 1, 0);

  const groups = new Map<string, { at: THREE.Object3D; list: { m: THREE.Mesh; rel: THREE.Matrix4 }[] }>();
  for (const it of info) {
    const i = it.ok.indexOf(true);
    if (!it.shown || i < 0) continue;
    const key = `${it.up[i].id}|${it.mat.id}|${it.m.renderOrder}|${it.m.castShadow}|${it.m.receiveShadow}`;
    let g = groups.get(key);
    if (!g) groups.set(key, (g = { at: it.up[i], list: [] }));
    g.list.push({ m: it.m, rel: it.rel[i] });
  }
  for (const { at, list } of groups.values()) {
    if (list.length < 2) continue;
    const mat = list[0].m.material as THREE.Material;
    const geos = list.map((x) => clean(x.m.geometry, mat, x.rel));
    if (geos.some((g) => !g)) continue;
    const geo = mergeGeometries(geos as THREE.BufferGeometry[]);
    if (!geo) continue;
    const one = new THREE.Mesh(geo, mat);
    one.renderOrder = list[0].m.renderOrder;
    one.castShadow = list[0].m.castShadow;
    one.receiveShadow = list[0].m.receiveShadow;
    one.userData.batched = true;
    one.matrixAutoUpdate = false;
    at.add(one);
    for (const { m } of list) m.removeFromParent();
  }
}

/** Libera as malhas juntadas quando o módulo sai da nave. */
export function disposeBatch(root: THREE.Object3D) {
  root.traverse((o) => { if (o.userData.batched) (o as THREE.Mesh).geometry.dispose(); });
}
