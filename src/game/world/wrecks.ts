import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Peças de naves destruídas (Hydra): chapas de casco tortas, costelas de
 * estrutura, canos, bocais de motor e sucata miúda. Tudo em tamanho ~1–4 m
 * (a escala vem de quem espalha). As naves vêm do cinturão de asteroides:
 * batem nas rochas, perdem a órbita e caem no gelo.
 */

function seeded(seed: number) {
  let s = seed;
  return () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
}

/** Amassa a peça: cada vértice anda um pouco (geometria indexada, sem rachar). */
function dent(geo: THREE.BufferGeometry, amount: number, seed: number) {
  const r = seeded(seed);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    pos.setXYZ(i, pos.getX(i) + (r() - 0.5) * amount, pos.getY(i) + (r() - 0.5) * amount, pos.getZ(i) + (r() - 0.5) * amount);
  }
  geo.computeVertexNormals();
  return geo;
}

/** Só posição e normal (para juntar peças de origens diferentes). */
function plain(geo: THREE.BufferGeometry) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
  return g;
}

function join(parts: THREE.BufferGeometry[]) {
  const geo = mergeGeometries(parts.map(plain))!;
  geo.computeVertexNormals();
  return geo;
}

/**
 * Chapa curva de casco cravada no chão, com a borda de cima rasgada.
 * Base em y = 0, ~2,6 m de largura e 2,4 m de altura.
 */
export function hullPanel(seed = 1) {
  const R = 2.2, H = 2.4;
  const geo = new THREE.CylinderGeometry(R, R, H, 7, 3, true, -0.65, 1.3);
  geo.translate(0, H / 2, -R);
  const r = seeded(seed * 31 + 7);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    // a borda de cima rasgada e a de baixo enterrada
    if (pos.getY(i) > H - 0.05) pos.setY(i, H - r() * 1.1);
    else if (pos.getY(i) < 0.05) pos.setY(i, -0.4);
  }
  return dent(geo, 0.14, seed);
}

/** Pedaço de fuselagem (tubo partido, aberto de um lado) deitado no chão, ~5 m. */
export function hullSection(seed = 1) {
  const r = seeded(seed * 13 + 5);
  const geo = new THREE.CylinderGeometry(1.6, 1.7, 5, 10, 3, true, -Math.PI / 2 + 0.7, Math.PI * 2 - 1.4);
  geo.rotateZ(-Math.PI / 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  // pontas rasgadas
  for (let i = 0; i < pos.count; i++) if (Math.abs(pos.getX(i)) > 2.45) pos.setX(i, pos.getX(i) - Math.sign(pos.getX(i)) * r() * 1.2);
  geo.translate(0, 0.9, 0);
  return dent(geo, 0.16, seed);
}

/** Bocal de motor torto, meio enterrado de lado. */
export function nozzle(seed = 2) {
  const pts = [[0.42, 1.5], [0.46, 1.25], [0.62, 0.9], [0.9, 0.45], [1.15, 0]].map(([x, y]) => new THREE.Vector2(x, y));
  const geo = new THREE.LatheGeometry(pts, 12);
  geo.translate(0, -0.6, 0);
  geo.rotateX(1.25);
  return dent(geo, 0.08, seed);
}

/** Costelas de estrutura saindo do chão, como o esqueleto de um casco. */
export function ribs(seed = 3) {
  const r = seeded(seed * 17 + 3);
  const parts: THREE.BufferGeometry[] = [];
  const n = 5;
  for (let i = 0; i < n; i++) {
    if (i === 2 && r() < 0.6) continue; // uma costela caída
    const rad = 2.1 - i * 0.18;
    const arc = i === n - 1 ? Math.PI * (0.45 + r() * 0.25) : Math.PI;
    const t = new THREE.TorusGeometry(rad, 0.13, 4, 12, arc);
    t.translate(0, -0.25, (i - (n - 1) / 2) * 1.5);
    parts.push(t);
  }
  // viga de cima (a quilha), quebrada no fim
  const keel = new THREE.BoxGeometry(0.22, 0.22, 5.2);
  keel.translate(0, 1.75, -0.7);
  keel.rotateX(-0.06);
  parts.push(keel);
  return dent(join(parts), 0.06, seed);
}

/** Cano com cotovelo, caído no chão. */
export function pipe(seed = 4) {
  const a = new THREE.CylinderGeometry(0.17, 0.17, 3.4, 7, 1, true);
  a.rotateZ(Math.PI / 2);
  a.translate(0, 0.12, 0);
  const b = new THREE.CylinderGeometry(0.17, 0.17, 1.6, 7, 1, true);
  b.rotateZ(-0.5);
  b.translate(2.0, 0.7, 0);
  const ring = new THREE.TorusGeometry(0.24, 0.07, 4, 8);
  ring.rotateY(Math.PI / 2);
  ring.translate(-1.7, 0.12, 0);
  return dent(join([a, b, ring]), 0.04, seed);
}

/** Sucata miúda: placa dobrada. */
export function scrapBit(seed = 5) {
  const geo = new THREE.BoxGeometry(1, 0.1, 0.7, 2, 1, 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) if (pos.getX(i) > 0.1) pos.setY(i, pos.getY(i) + pos.getX(i) * 0.5);
  return dent(geo, 0.08, seed);
}

/** Contêiner de carga amassado (caixa com reforços). */
export function crate(seed = 6) {
  const box = new THREE.BoxGeometry(2.4, 1.2, 1.2, 3, 2, 2);
  box.translate(0, 0.45, 0);
  const bands = [-0.9, 0, 0.9].map((x) => { const b = new THREE.BoxGeometry(0.12, 1.3, 1.3); b.translate(x, 0.45, 0); return b; });
  return dent(join([box, ...bands]), 0.1, seed);
}

/** Cores das peças: metal do casco, tinta laranja de aviso e queimado. */
export const WRECK_COLORS = { hull: 0x8a95a2, paint: 0xb8632c, burnt: 0x2a2e35, frame: 0x5a636e };

/** Material de metal (as peças abertas precisam dos dois lados). */
export function wreckMat(color: number, o: THREE.MeshStandardMaterialParameters = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.62, metalness: 0.3, flatShading: true, side: THREE.DoubleSide, ...o });
}
