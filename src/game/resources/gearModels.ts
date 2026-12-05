import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

/**
 * Equipamentos que vestem o astronauta por cima do traje (e os itens que vêm
 * das minhocas da morte). Tudo procedural.
 *  - Bota Abafadora: casca de couro de minhoca sobre a bota do traje, sola grossa
 *    com almofadas de tímpano (abafam os passos) e anéis blindados na canela,
 *    como os do bicho.
 *  - Tímpano de Minhoca: a membrana que ela usa para ouvir, com o aro de osso.
 */
const mats = new Map<string, THREE.MeshStandardMaterial>();
function mat(key: string, color: number, rough = 0.8, extra: THREE.MeshStandardMaterialParameters = {}) {
  let m = mats.get(key);
  if (!m) { m = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0.05, ...extra }); mats.set(key, m); }
  return m;
}

const hide = () => mat('wormHide', 0x5f5247, 0.82);
const plate = () => mat('wormPlate', 0x413a35, 0.7);
const edge = () => mat('wormEdge', 0x8a7d6c, 0.75);
const sole = () => mat('bootSole', 0x1f1c1a, 0.95);
const drum = () => mat('drum', 0xc49058, 0.35, { emissive: 0x5a2a10, emissiveIntensity: 0.35, side: THREE.DoubleSide });
const strap = () => mat('strap', 0xa85a28, 0.6);

function mesh(g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) {
  const o = new THREE.Mesh(g, m);
  o.position.set(x, y, z);
  o.castShadow = true;
  return o;
}

/**
 * Uma Bota Abafadora, centrada onde fica a bota do traje (sola em y ≈ −0,1;
 * frente +z). `side` = −1 esquerda, 1 direita (o emblema fica do lado de fora).
 */
export function muffleBoot(side: number) {
  const g = new THREE.Group();
  g.add(mesh(new RoundedBoxGeometry(0.205, 0.15, 0.31, 2, 0.045), hide(), 0, 0.005, 0));
  g.add(mesh(new RoundedBoxGeometry(0.22, 0.06, 0.34, 2, 0.025), sole(), 0, -0.075, 0));
  // almofadas de membrana embaixo da sola (o segredo do silêncio)
  for (const z of [-0.1, 0.02, 0.12]) {
    const p = mesh(new THREE.SphereGeometry(1, 12, 6), drum(), 0, -0.104, z);
    p.scale.set(0.085, 0.022, 0.06);
    g.add(p);
  }
  // biqueira
  const toe = mesh(new THREE.SphereGeometry(0.095, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), plate(), 0, 0.0, 0.13);
  toe.rotation.x = Math.PI / 2;
  toe.scale.set(1.08, 0.75, 0.85);
  g.add(toe);
  // anéis blindados na canela (iguais aos do corpo da minhoca)
  for (let k = 0; k < 3; k++) {
    const y = 0.1 + k * 0.075;
    g.add(mesh(new THREE.CylinderGeometry(0.104 - k * 0.004, 0.113 - k * 0.004, 0.07, 16), plate(), 0, y, -0.015));
    const lip = mesh(new THREE.TorusGeometry(0.112 - k * 0.004, 0.008, 6, 20), edge(), 0, y - 0.033, -0.015);
    lip.rotation.x = Math.PI / 2;
    g.add(lip);
  }
  const s = mesh(new THREE.TorusGeometry(0.108, 0.012, 6, 20), strap(), 0, 0.06, -0.005);
  s.rotation.x = Math.PI / 2;
  s.scale.set(1, 1.35, 1);
  g.add(s);
  // emblema: um pedaço do tímpano do lado de fora do tornozelo
  const em = mesh(new THREE.CircleGeometry(0.034, 14), drum(), side * 0.105, 0.03, -0.03);
  em.rotation.y = side * Math.PI / 2;
  g.add(em);
  return g;
}

/** Par de botas (o item na mochila, na mão e o ícone). */
export function muffleBootsItem() {
  const g = new THREE.Group();
  for (const side of [-1, 1]) {
    const b = muffleBoot(side);
    b.position.set(side * 0.14, 0.12, side * 0.04);
    b.rotation.y = side * 0.25;
    g.add(b);
  }
  g.scale.setScalar(1.25);
  return g;
}

/** Tímpano de Minhoca: membrana oval, aro de osso e fios de carne. */
export function wormDrumItem() {
  const g = new THREE.Group();
  const m = mesh(new THREE.SphereGeometry(1, 20, 10, 0, Math.PI * 2, 0, Math.PI * 0.35), drum());
  m.scale.set(0.3, 0.07, 0.22);
  g.add(m);
  const ring = mesh(new THREE.TorusGeometry(1, 0.09, 8, 28), mat('bone', 0xc8b89a, 0.55));
  ring.rotation.x = Math.PI / 2;
  ring.scale.set(0.3, 0.22, 0.3);
  g.add(ring);
  for (let i = 0; i < 4; i++) {
    const a = 1.2 + i * 0.45;
    const f = mesh(new THREE.CylinderGeometry(0.012, 0.005, 0.16, 6), mat('flesh', 0x8a3a30, 0.4), Math.cos(a) * 0.3, -0.02, Math.sin(a) * 0.22);
    f.rotation.z = 1.2;
    g.add(f);
  }
  g.rotation.x = -0.5;
  return g;
}
