import * as THREE from 'three';
import { toolDisplayModel, type ToolKind } from './toolModels';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { muffleBootsItem, wormDrumItem } from './gearModels';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { packFruit } from './vesperPack';
import { VESPER_FRUITS } from './vesperFruits';
import { detailedItem } from './detailModels';
import { armorItem } from './armorModels';

/**
 * Modelos 3D simples de cada item. O mesmo modelo é usado no ícone do
 * inventário, no objeto flutuando no espaço e no item segurado na mão.
 * Cores limpas e formas legíveis (inspirado no visual do Raft).
 */
const mats = new Map<string, THREE.Material>();
function mat(key: string, make: () => THREE.Material) {
  let m = mats.get(key);
  if (!m) { m = make(); mats.set(key, m); }
  return m;
}
const std = (key: string, color: number, metal = 0.3, rough = 0.5, extra: Partial<THREE.MeshPhysicalMaterialParameters> = {}) =>
  mat(key, () => new THREE.MeshStandardMaterial({ color, metalness: metal, roughness: rough, ...extra }));
const glowM = (key: string, color: number, intensity = 2) =>
  mat(key, () => new THREE.MeshStandardMaterial({ color: 0x111111, emissive: color, emissiveIntensity: intensity }));

/** Gerador pseudoaleatório fixo (as pedras ficam iguais em todo lugar). */
function rng(seed: number) {
  let s = seed;
  return () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
}

function rockGeo(seed: number, r = 0.4) {
  const R = rng(seed);
  const g = new THREE.IcosahedronGeometry(r, 1);
  const pos = g.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  const seen = new Map<string, number>();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const k = `${v.x.toFixed(3)},${v.y.toFixed(3)},${v.z.toFixed(3)}`;
    let f = seen.get(k);
    if (f === undefined) { f = 0.78 + R() * 0.32; seen.set(k, f); }
    v.multiplyScalar(f);
    v.y *= 0.8;
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  const ng = g.toNonIndexed();
  ng.computeVertexNormals();
  return ng;
}

let solar: THREE.Texture | null = null;
function solarTex() {
  if (solar) return solar;
  const c = document.createElement('canvas');
  c.width = 128; c.height = 80;
  const g = c.getContext('2d')!;
  g.fillStyle = '#c9d1db'; g.fillRect(0, 0, 128, 80);
  for (let x = 0; x < 6; x++) for (let y = 0; y < 4; y++) {
    const gr = g.createLinearGradient(0, y * 20, 0, y * 20 + 18);
    gr.addColorStop(0, '#3d6df2'); gr.addColorStop(1, '#1b3ea8');
    g.fillStyle = gr; g.fillRect(3 + x * 21, 2 + y * 19.5, 19, 17);
  }
  g.strokeStyle = 'rgba(255,255,255,0.85)'; g.lineWidth = 2;
  g.beginPath(); g.moveTo(70, 0); g.lineTo(80, 30); g.lineTo(66, 52); g.lineTo(76, 80); g.stroke();
  solar = new THREE.CanvasTexture(c);
  solar.colorSpace = THREE.SRGBColorSpace;
  return solar;
}

const M = (geo: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); return o; };

function rivets(g: THREE.Group, w: number, d: number, y: number, m: THREE.Material) {
  const geo = new THREE.SphereGeometry(0.022, 8, 6);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(M(geo, m, sx * (w / 2 - 0.06), y, sz * (d / 2 - 0.06)));
}

export { makeHookHead } from './toolModels';

/** Textura do caixote de suprimentos: tinta amarela gasta, faixas de aviso em cima e embaixo, etiqueta e ferrugem. Feita uma vez. */
let crateTex: THREE.CanvasTexture | null = null;
function crateTexture(): THREE.CanvasTexture {
  if (crateTex) return crateTex;
  const c = document.createElement('canvas'); c.width = 512; c.height = 512;
  const g = c.getContext('2d')!;
  g.fillStyle = '#e3a435'; g.fillRect(0, 0, 512, 512);
  const R = rng(4242);
  for (let i = 0; i < 90; i++) {
    g.fillStyle = `rgba(${R() > 0.5 ? '40,28,12' : '255,246,220'},${(0.02 + R() * 0.04).toFixed(3)})`;
    g.beginPath(); g.ellipse(R() * 512, R() * 512, 20 + R() * 70, 12 + R() * 40, R() * 3, 0, 6.3); g.fill();
  }
  for (const y0 of [0, 456]) {
    g.fillStyle = '#1d1f23'; g.fillRect(0, y0, 512, 56);
    g.fillStyle = '#e8c23a';
    for (let x = -80; x < 560; x += 56) { g.beginPath(); g.moveTo(x, y0 + 56); g.lineTo(x + 28, y0); g.lineTo(x + 46, y0); g.lineTo(x + 18, y0 + 56); g.closePath(); g.fill(); }
  }
  g.fillStyle = '#20262e'; g.fillRect(120, 206, 272, 100);
  g.strokeStyle = 'rgba(255,255,255,0.25)'; g.lineWidth = 3; g.strokeRect(124, 210, 264, 92);
  g.fillStyle = '#f4f1e8'; g.font = 'bold 34px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('SUPRIMENTOS', 256, 258);
  g.fillStyle = 'rgba(0,0,0,0.5)';
  for (const [x, y] of [[40, 110], [472, 110], [40, 400], [472, 400]]) { g.beginPath(); g.arc(x, y, 6, 0, 6.3); g.fill(); }
  for (let i = 0; i < 16; i++) {
    const x = R() * 512, len = 14 + R() * 60;
    const gr = g.createLinearGradient(0, 512 - len, 0, 512);
    gr.addColorStop(0, 'rgba(120,64,28,0)'); gr.addColorStop(1, 'rgba(120,64,28,0.3)');
    g.fillStyle = gr; g.fillRect(x, 512 - len, 2 + R() * 4, len);
  }
  g.strokeStyle = 'rgba(255,240,210,0.45)'; g.lineWidth = 1;
  for (let i = 0; i < 30; i++) { const x = R() * 512, y = R() * 512, a = R() * 3; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * (6 + R() * 22), y + Math.sin(a) * (6 + R() * 22)); g.stroke(); }
  crateTex = new THREE.CanvasTexture(c);
  crateTex.colorSpace = THREE.SRGBColorSpace; crateTex.anisotropy = 4;
  return crateTex;
}

export function buildItemModel(id: string): THREE.Group {
  // modelos detalhados (sucata, painel, destroço, tanques de O₂: ver `detailModels.ts`)
  const det = detailedItem(id) ?? armorItem(id);
  if (det) return det;
  const g = new THREE.Group();
  const steel = std('steel', 0xb7c1cc, 0.55, 0.38);
  const steelDark = std('steelDark', 0x7c8894, 0.5, 0.45);
  const rust = std('rust', 0x9a6a48, 0.3, 0.7);
  const dark = std('dark', 0x2b333d, 0.4, 0.5);
  const orange = std('orange', 0xff8a2a, 0.1, 0.55);
  const rope = std('rope', 0xd7b98a, 0, 0.9);

  // frutos de Vesper 2.0: o modelo do pacote do Blender quando ele carregou
  if (id in VESPER_FRUITS) {
    const pf = packFruit(id);
    if (pf) { g.add(pf); return g; }
    if (id !== 'fruta') {
      // sem o pacote: um fruto simples na cor do item
      g.add(M(new THREE.SphereGeometry(0.18, 14, 10), std(`fruit_${id}`, 0x2a1838, 0, 0.6, { emissive: new THREE.Color(VESPER_FRUITS[id].cor).getHex(), emissiveIntensity: 0.8 }), 0, 0.2, 0));
      return g;
    }
  }
  switch (id) {
    case 'sucata': {
      const a = M(new RoundedBoxGeometry(0.9, 0.06, 0.55, 2, 0.02), steelDark);
      a.rotation.set(0.08, 0.3, 0.12);
      g.add(a);
      rivets(a as unknown as THREE.Group, 0.9, 0.55, 0.035, steel);
      const b = M(new RoundedBoxGeometry(0.55, 0.06, 0.42, 2, 0.02), rust, 0.12, 0.11, 0.08);
      b.rotation.set(-0.35, -0.6, 0.45);
      g.add(b);
      const c = M(new RoundedBoxGeometry(0.4, 0.05, 0.22, 2, 0.02), steel, -0.25, 0.05, -0.1);
      c.rotation.set(0.6, 0.2, -0.5);
      g.add(c);
      break;
    }
    case 'fio': {
      // fio de energia: rolo de cabo com veio luminoso e dois plugues
      const cable = std('powerCable', 0x1d232b, 0.3, 0.5, { emissive: 0x18c8ff, emissiveIntensity: 0.9 });
      for (let i = 0; i < 3; i++) {
        const t = M(new THREE.TorusGeometry(0.28 - i * 0.02, 0.035, 10, 40), cable, 0, i * 0.045, 0);
        t.rotation.set(Math.PI / 2 + i * 0.08, 0, i * 0.3);
        g.add(t);
      }
      for (const [x, z, r] of [[0.36, 0.05, 0.3], [-0.3, 0.22, -0.9]] as const) {
        const plug = M(new THREE.CylinderGeometry(0.07, 0.07, 0.2, 12), steelDark, x, 0.06, z);
        plug.rotation.set(0, r, Math.PI / 2);
        g.add(plug);
        const tip = M(new THREE.CylinderGeometry(0.03, 0.03, 0.08, 8), glowM('plugTip', 0x6fe3ff, 2.2), x + Math.cos(r) * 0.13, 0.06, z - Math.sin(r) * 0.13);
        tip.rotation.set(0, r, Math.PI / 2);
        g.add(tip);
      }
      break;
    }
    case 'placa': {
      const p = M(new RoundedBoxGeometry(0.8, 0.08, 0.8, 3, 0.03), steel);
      g.add(p);
      rivets(g, 0.8, 0.8, 0.045, steelDark);
      g.add(M(new THREE.BoxGeometry(0.62, 0.005, 0.02), steelDark, 0, 0.042, 0));
      break;
    }
    case 'cabo': {
      for (let i = 0; i < 3; i++) {
        const t = M(new THREE.TorusGeometry(0.3 - i * 0.015, 0.04, 10, 40), orange, i * 0.02, i * 0.03, 0);
        t.rotation.set(Math.PI / 2 + i * 0.12, i * 0.2, 0);
        g.add(t);
      }
      g.add(M(new RoundedBoxGeometry(0.12, 0.07, 0.07, 2, 0.02), dark, 0.36, 0.04, 0.05));
      break;
    }
    case 'fiacao': case 'cabo_longo': {
      const wire = id === 'fiacao' ? orange : rope;
      g.add(M(new THREE.CylinderGeometry(0.22, 0.22, 0.3, 24), wire));
      for (const y of [-0.17, 0.17]) g.add(M(new THREE.CylinderGeometry(0.32, 0.32, 0.04, 28), id === 'fiacao' ? dark : steelDark, 0, y, 0));
      g.add(M(new THREE.CylinderGeometry(0.08, 0.08, 0.4, 12), steel));
      g.rotation.x = Math.PI / 2;
      break;
    }
    case 'painel': {
      const top = new THREE.MeshStandardMaterial({ map: solarTex(), metalness: 0.4, roughness: 0.3 });
      const p = M(new THREE.BoxGeometry(1.0, 0.04, 0.65), [steel, steel, top, steel, steel, steel] as unknown as THREE.Material);
      g.add(p);
      break;
    }
    case 'racao': {
      g.add(M(new THREE.CylinderGeometry(0.2, 0.2, 0.46, 24), std('can', 0xd8dde3, 0.75, 0.3)));
      g.add(M(new THREE.CylinderGeometry(0.205, 0.205, 0.26, 24), std('label', 0xffc23d, 0.1, 0.5)));
      g.add(M(new THREE.CylinderGeometry(0.206, 0.206, 0.04, 24), std('labelRed', 0xe0503a, 0.1, 0.5)));
      for (const y of [-0.23, 0.23]) g.add(M(new THREE.TorusGeometry(0.195, 0.015, 6, 24), steel, 0, y, 0).rotateX(Math.PI / 2));
      break;
    }
    case 'caixa': {
      // caixote de suprimentos: tinta amarela gasta com etiqueta, cintas de aço, rebites e trava com luz
      g.add(M(new RoundedBoxGeometry(0.9, 0.55, 0.6, 3, 0.05), mat('crateBody', () => new THREE.MeshStandardMaterial({ map: crateTexture(), metalness: 0.2, roughness: 0.6 }))));
      for (const x of [-0.36, 0.36]) g.add(M(new THREE.BoxGeometry(0.07, 0.565, 0.61), steelDark, x, 0, 0));
      for (const x of [-0.4, 0.4]) for (const y of [-0.19, 0.19]) g.add(M(new THREE.SphereGeometry(0.022, 8, 6), steel, x, y, 0.31));
      g.add(M(new THREE.BoxGeometry(0.22, 0.07, 0.04), dark, 0, 0.13, 0.31));
      g.add(M(new THREE.BoxGeometry(0.1, 0.04, 0.05), steel, 0, 0.13, 0.335));
      g.add(M(new THREE.SphereGeometry(0.03, 10, 8), glowM('crateLamp', 0x7dff9a, 1.6), 0.36, -0.19, 0.31));
      break;
    }
    case 'gravador': {
      g.add(M(new RoundedBoxGeometry(0.24, 0.36, 0.1, 3, 0.03), dark));
      g.add(M(new THREE.PlaneGeometry(0.17, 0.12), glowM('recScreen', 0x37d7ff, 1.8), 0, 0.07, 0.051));
      g.add(M(new THREE.SphereGeometry(0.025, 8, 6), glowM('recDot', 0xff3040, 3), -0.06, -0.1, 0.05));
      for (let i = 0; i < 3; i++) g.add(M(new THREE.BoxGeometry(0.1, 0.012, 0.01), steel, 0.04, -0.06 - i * 0.03, 0.051));
      g.add(M(new THREE.CylinderGeometry(0.008, 0.008, 0.16), steel, 0.08, 0.25, 0));
      break;
    }
    case 'destroco': {
      g.add(M(new RoundedBoxGeometry(2.2, 0.8, 1.0, 3, 0.12), std('hull', 0x5b6470, 0.5, 0.5)));
      g.add(M(new RoundedBoxGeometry(0.9, 0.5, 0.9, 2, 0.1), steelDark, 0.7, 0.55, 0));
      const pipe = M(new THREE.CylinderGeometry(0.14, 0.14, 1.6, 12), rust, -0.4, 0.5, 0.35);
      pipe.rotation.z = Math.PI / 2;
      g.add(pipe);
      g.add(M(new THREE.BoxGeometry(0.6, 0.3, 0.02), glowM('fragPanel', 0x5eead4, 2.2), -0.5, 0.05, 0.51));
      g.add(M(new THREE.BoxGeometry(0.02, 0.4, 0.5), glowM('fragPanel', 0x5eead4, 2.2), 1.11, 0, 0));
      break;
    }
    case 'ferro': case 'niquel': {
      const base = id === 'ferro' ? 0x8b6b58 : 0x6f8f7d;
      g.add(M(rockGeo(id === 'ferro' ? 7 : 13), std(`rock-${id}`, base, 0.2, 0.85, { flatShading: true })));
      const fleck = std(`fleck-${id}`, id === 'ferro' ? 0xe0cdb8 : 0xc8f0d8, 0.9, 0.2);
      const R = rng(id === 'ferro' ? 3 : 5);
      for (let i = 0; i < 7; i++) {
        const d = new THREE.Vector3(R() - 0.5, R() - 0.5, R() - 0.5).normalize().multiplyScalar(0.3);
        const f = M(new THREE.OctahedronGeometry(0.05 + R() * 0.03), fleck, d.x, d.y * 0.8, d.z);
        f.rotation.set(R() * 3, R() * 3, 0);
        g.add(f);
      }
      break;
    }
    case 'gelo':
      g.add(M(rockGeo(21, 0.42), std('ice', 0xd4f6ff, 0, 0.12, { flatShading: true, emissive: 0x2a7fa8, emissiveIntensity: 0.35, transparent: true, opacity: 0.92 })));
      break;
    case 'cristal': {
      const cm = glowM('crystal', 0x5dffe8, 1.6);
      for (const [x, y, z, s, r] of [[0, 0.1, 0, 1, 0], [0.16, -0.05, 0.05, 0.6, 0.6], [-0.14, -0.08, -0.04, 0.55, -0.5]]) {
        const c = M(new THREE.OctahedronGeometry(0.22 * s), cm, x, y, z);
        c.scale.y = 1.8;
        c.rotation.z = r;
        g.add(c);
      }
      break;
    }
    case 'nucleo': {
      g.add(M(rockGeo(31, 0.4), std('coreRock', 0x2a1a33, 0.3, 0.8, { flatShading: true })));
      const gm = glowM('coreGlow', 0xff3fd8, 2.5);
      const R = rng(9);
      for (let i = 0; i < 5; i++) {
        const d = new THREE.Vector3(R() - 0.5, R() - 0.5, R() - 0.5).normalize().multiplyScalar(0.3);
        const s = M(new THREE.OctahedronGeometry(0.07), gm, d.x, d.y, d.z);
        s.scale.y = 2;
        s.lookAt(d.clone().multiplyScalar(3));
        g.add(s);
      }
      break;
    }
    case 'fruta': {
      g.add(vesperFruit());
      break;
    }
    case 'fragmento_anel': {
      const arc = M(new THREE.TorusGeometry(0.5, 0.07, 10, 30, 1.3), std('ringFrag', 0xeef0ff, 0.8, 0.2, { emissive: 0x8070ff, emissiveIntensity: 0.6 }));
      arc.rotation.z = -0.65;
      g.add(arc);
      break;
    }
    case 'hidrogenio': {
      g.add(M(new THREE.CapsuleGeometry(0.17, 0.4, 8, 20), std('h2', 0xd96fc8, 0.5, 0.35)));
      g.add(M(new THREE.CylinderGeometry(0.175, 0.175, 0.08, 20), std('white', 0xf2f4f7, 0.2, 0.4)));
      g.add(M(new THREE.CylinderGeometry(0.05, 0.06, 0.1, 12), steel, 0, 0.42, 0));
      break;
    }
    case 'agua': {
      g.add(M(new THREE.CylinderGeometry(0.17, 0.17, 0.42, 20), std('waterBottle', 0x5cc8ff, 0, 0.1, { transparent: true, opacity: 0.75, emissive: 0x0a4a7a, emissiveIntensity: 0.4 })));
      g.add(M(new THREE.CylinderGeometry(0.08, 0.1, 0.08, 16), std('cap', 0x1f6fd0, 0.2, 0.5), 0, 0.25, 0));
      break;
    }
    case 'bateria': {
      g.add(M(new THREE.CylinderGeometry(0.16, 0.16, 0.46, 20), dark));
      g.add(M(new THREE.CylinderGeometry(0.162, 0.162, 0.14, 20), glowM('batt', 0x4dffb0, 1.6), 0, 0.05, 0));
      g.add(M(new THREE.CylinderGeometry(0.05, 0.05, 0.06, 12), steel, 0, 0.26, 0));
      break;
    }
    case 'liga': {
      // dois lingotes empilhados
      for (const [y, ry] of [[0, 0], [0.24, 0.5]]) {
        const ingot = M(new THREE.CylinderGeometry(0.2, 0.28, 0.22, 4), std('ingot', 0xdfe6ee, 0.85, 0.22));
        const w = new THREE.Group();
        ingot.rotation.y = Math.PI / 4;
        w.add(ingot);
        w.scale.set(1.7, 1, 1);
        w.position.y = y;
        w.rotation.y = ry;
        g.add(w);
      }
      break;
    }
    case 'supercondutor':
      g.add(M(new THREE.TorusKnotGeometry(0.22, 0.06, 80, 10), std('super', 0xb07cff, 0.8, 0.25, { emissive: 0x5a2aa8, emissiveIntensity: 0.6 })));
      break;
    case 'nucleo_ion': {
      g.add(M(new THREE.SphereGeometry(0.16, 20, 14), glowM('ion', 0xff6ae6, 2.4)));
      for (const r of [0, 1.1]) g.add(M(new THREE.TorusGeometry(0.3, 0.025, 8, 36), steel).rotateX(Math.PI / 2 + r).rotateY(r * 0.5) as THREE.Mesh);
      break;
    }
    case 'gancho': case 'martelo': case 'adaga': case 'laser': case 'scanner': case 'rede': case 'picareta': case 'sugador': case 'espada': case 'lanca': case 'machado':
      return toolDisplayModel(id as ToolKind);
    case 'tanque_o2': {
      // cilindro branco de pé com faixa azul acesa e válvula no topo
      g.add(M(new THREE.CapsuleGeometry(0.16, 0.42, 6, 20), std('o2tank', 0xeef2f6, 0.35, 0.3)));
      g.add(M(new THREE.CylinderGeometry(0.165, 0.165, 0.09, 20), glowM('o2band', 0x7fd4ff, 1.8), 0, 0.02, 0));
      g.add(M(new THREE.CylinderGeometry(0.05, 0.06, 0.1, 12), dark, 0, 0.36, 0));
      g.add(M(new THREE.TorusGeometry(0.06, 0.016, 8, 16), orange, 0, 0.42, 0).rotateX(Math.PI / 2) as THREE.Mesh);
      g.add(M(new THREE.BoxGeometry(0.18, 0.02, 0.02), steelDark, 0, 0.42, 0));
      break;
    }
    case 'kit_medico': {
      g.add(M(new RoundedBoxGeometry(0.5, 0.24, 0.36, 3, 0.05), std('medkit', 0xf4f6f8, 0.1, 0.5)));
      const red = std('medRed', 0xff3b4e, 0, 0.5, { emissive: 0x801020, emissiveIntensity: 0.4 });
      g.add(M(new THREE.BoxGeometry(0.2, 0.02, 0.07), red, 0, 0.125, 0));
      g.add(M(new THREE.BoxGeometry(0.07, 0.02, 0.2), red, 0, 0.125, 0));
      g.add(M(new THREE.BoxGeometry(0.16, 0.05, 0.05), dark, 0, 0.13, -0.19));
      break;
    }
    case 'sinalizador': {
      g.add(M(new THREE.CylinderGeometry(0.05, 0.05, 0.42, 12), std('flare', 0xe8502a, 0.1, 0.55)));
      g.add(M(new THREE.CylinderGeometry(0.052, 0.052, 0.08, 12), dark, 0, -0.15, 0));
      g.add(M(new THREE.SphereGeometry(0.055, 12, 8), glowM('flareTip', 0xffa040, 3), 0, 0.23, 0));
      g.rotation.z = 0.5;
      break;
    }
    case 'bolsa_termica': {
      g.add(M(new RoundedBoxGeometry(0.46, 0.09, 0.34, 3, 0.04), std('heatpack', 0xffb020, 0.1, 0.6)));
      for (const z of [-0.08, 0, 0.08]) g.add(M(new THREE.BoxGeometry(0.36, 0.012, 0.025), glowM('heatLine', 0xff5a1a, 2), 0, 0.048, z));
      break;
    }
    case 'traje': {
      g.add(M(new THREE.SphereGeometry(0.32, 24, 18), std('helmet', 0xf0f3f6, 0.2, 0.4)));
      const visor = M(new THREE.SphereGeometry(0.325, 24, 18, -0.9, 1.8, 0.9, 1.0), std('visor', 0x123a5a, 0.6, 0.1, { emissive: 0x1a6aa0, emissiveIntensity: 0.6 }));
      g.add(visor);
      g.add(M(new THREE.TorusGeometry(0.24, 0.05, 10, 28), orange, 0, -0.3, 0).rotateX(Math.PI / 2) as THREE.Mesh);
      break;
    }
    case 'propulsores': {
      for (const x of [-0.15, 0.15]) {
        g.add(M(new THREE.CylinderGeometry(0.11, 0.11, 0.5, 16), steelDark, x, 0.05, 0));
        g.add(M(new THREE.ConeGeometry(0.1, 0.16, 16, 1, true), dark, x, -0.27, 0).rotateX(Math.PI) as THREE.Mesh);
        g.add(M(new THREE.CircleGeometry(0.08, 16), glowM('jet', 0xffa040, 2.5), x, -0.35, 0).rotateX(Math.PI / 2) as THREE.Mesh);
      }
      g.add(M(new THREE.BoxGeometry(0.5, 0.06, 0.06), orange, 0, 0.2, 0.1));
      break;
    }
    case 'bota_abafadora': g.add(muffleBootsItem()); break;
    case 'timpano': g.add(wormDrumItem()); break;
    default:
      g.add(M(rockGeo(41), std('generic', 0x9aa7b4, 0.3, 0.6, { flatShading: true })));
  }
  return g;
}

/* ------------------------------------------------------------------ */
/* Fruto luminoso de Vesper e bolsa d'água (pendurados nos cogumelos)  */
/* ------------------------------------------------------------------ */

/** Altura do topo do cabinho do fruto e da bolsa d'água (no modelo sem escala): é ali que o talo prende. */
export const FRUIT_STEM_TOP = 0.4;

/** Perfil do fruto (raio, altura): gota cheia embaixo, ombro estreito e uma pontinha na base. */
const FRUIT_PROFILE: [number, number][] = [
  [0, -0.27], [0.018, -0.262], [0.045, -0.245], [0.09, -0.222], [0.135, -0.188], [0.17, -0.142], [0.193, -0.088],
  [0.203, -0.03], [0.2, 0.025], [0.186, 0.075], [0.162, 0.12], [0.131, 0.16], [0.097, 0.195], [0.064, 0.222],
  [0.036, 0.24], [0.016, 0.248], [0, 0.25],
];
/** Perfil da bolsa d'água: gota pesada, cheia embaixo, como uma bexiga. */
const POD_PROFILE: [number, number][] = [
  [0, -0.26], [0.06, -0.255], [0.115, -0.235], [0.16, -0.198], [0.19, -0.145], [0.203, -0.085], [0.198, -0.02],
  [0.178, 0.045], [0.145, 0.105], [0.105, 0.16], [0.068, 0.205], [0.038, 0.236], [0.018, 0.25], [0, 0.255],
];

/**
 * Corpo de torno com gomos (`lobes` sulcos suaves ao redor, sumindo nas pontas).
 * A costura do torno e os polos recebem a mesma normal (sem risco na casca).
 */
function lobedLathe(profile: [number, number][], seg: number, lobes: number, depth: number): THREE.BufferGeometry {
  const geo = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), seg);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const y0 = profile[0][1], y1 = profile[profile.length - 1][1];
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i), t = THREE.MathUtils.clamp((pos.getY(i) - y0) / (y1 - y0), 0, 1);
    const k = 1 + depth * Math.cos(Math.atan2(x, z) * lobes) * Math.sin(Math.PI * t);
    pos.setX(i, x * k);
    pos.setZ(i, z * k);
  }
  geo.computeVertexNormals();
  const nrm = geo.attributes.normal as THREE.BufferAttribute, P = profile.length;
  const n = new THREE.Vector3();
  for (let j = 0; j < P; j++) {
    const a = j, b = seg * P + j;
    if (j === 0 || j === P - 1) n.set(0, j === 0 ? -1 : 1, 0);
    else n.set(nrm.getX(a) + nrm.getX(b), nrm.getY(a) + nrm.getY(b), nrm.getZ(a) + nrm.getZ(b)).normalize();
    nrm.setXYZ(a, n.x, n.y, n.z);
    nrm.setXYZ(b, n.x, n.y, n.z);
    if (j === 0 || j === P - 1) for (let i = 1; i < seg; i++) nrm.setXYZ(i * P + j, n.x, n.y, n.z);
  }
  return geo;
}

/**
 * Casca do fruto pintada num canvas (u = volta, v = altura): ameixa escura no
 * cabinho, magenta no meio e a ponta translúcida acesa em turquesa, com sulcos
 * entre os gomos, manchas e pintinhas (lenticelas). O mapa de brilho acende a
 * metade de baixo, os sulcos (casca mais fina) e algumas pintas.
 */
function fruitSkin(): { map: THREE.CanvasTexture; glow: THREE.CanvasTexture } {
  const W = 512, H = 512, LOBES = 5;
  const R = rng(4177);
  const canvas = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c; };
  /** Risco vertical suave em cada sulco entre os gomos (de `from` até a ponta). */
  const grooves = (g: CanvasRenderingContext2D, rgb: string, from: number, alphas: number[], widths: number[]) => {
    for (let k = 0; k < LOBES; k++) {
      const x = ((2 * k + 1) / (2 * LOBES)) * W, drift = (R() - 0.5) * 8;
      widths.forEach((w, i) => {
        const gr = g.createLinearGradient(0, from * H, 0, H);
        gr.addColorStop(0, `rgba(${rgb},0)`);
        gr.addColorStop(0.3, `rgba(${rgb},${alphas[i]})`);
        gr.addColorStop(1, `rgba(${rgb},${alphas[i] * 0.7})`);
        g.strokeStyle = gr;
        g.lineWidth = w;
        g.beginPath(); g.moveTo(x, from * H); g.quadraticCurveTo(x + drift, H * 0.6, x + drift * 0.5, H); g.stroke();
      });
    }
  };
  /** Mancha redonda e macia (repetida nas bordas: a casca dá a volta). */
  const blot = (g: CanvasRenderingContext2D, x: number, y: number, r: number, rgba: string) => {
    for (const dx of [-W, 0, W]) {
      const gr = g.createRadialGradient(x + dx, y, 0, x + dx, y, r);
      gr.addColorStop(0, rgba);
      gr.addColorStop(1, rgba.replace(/[\d.]+\)$/, '0)'));
      g.fillStyle = gr;
      g.fillRect(x + dx - r, y - r, r * 2, r * 2);
    }
  };
  // cor: ameixa quase preta no cabinho, vinho no meio, rosa embaixo e a ponta translúcida turquesa
  const c1 = canvas(), g1 = c1.getContext('2d')!;
  const base = g1.createLinearGradient(0, 0, 0, H);
  base.addColorStop(0, '#16061b');
  base.addColorStop(0.14, '#2e0b30');
  base.addColorStop(0.36, '#5a1446');
  base.addColorStop(0.56, '#8c2160');
  base.addColorStop(0.7, '#b8487e');
  base.addColorStop(0.8, '#a97fb0');
  base.addColorStop(0.9, '#6fd6c8');
  base.addColorStop(1, '#c4fff1');
  g1.fillStyle = base; g1.fillRect(0, 0, W, H);
  // manchas (a cor nunca é lisa numa fruta de verdade)
  for (let i = 0; i < 70; i++) {
    const y = H * (0.04 + R() * 0.74), r = 14 + R() * 46;
    blot(g1, R() * W, y, r, R() < 0.55 ? `rgba(20,2,24,${0.1 + R() * 0.16})` : `rgba(200,70,140,${0.06 + R() * 0.1})`);
  }
  // estrias finas no sentido do comprimento
  for (let i = 0; i < 90; i++) {
    const x = R() * W, y0 = H * R() * 0.6, len = H * (0.08 + R() * 0.3);
    g1.strokeStyle = R() < 0.5 ? `rgba(15,2,20,${0.05 + R() * 0.08})` : `rgba(255,170,220,${0.03 + R() * 0.05})`;
    g1.lineWidth = 1 + R() * 2;
    g1.beginPath(); g1.moveTo(x, y0); g1.lineTo(x + (R() - 0.5) * 6, y0 + len); g1.stroke();
  }
  grooves(g1, '18,2,22', 0.03, [0.1, 0.16, 0.26], [18, 9, 3.5]);
  // lenticelas: pintinhas miúdas e foscas, mais densas perto do cabinho
  for (let i = 0; i < 520; i++) {
    const y = Math.pow(R(), 1.6) * H * 0.82 + H * 0.03, x = R() * W;
    g1.fillStyle = `rgba(236,196,226,${0.1 + R() * 0.22})`;
    g1.beginPath(); g1.ellipse(x, y, 0.6 + R() * 0.9, 0.9 + R() * 1.6, 0, 0, Math.PI * 2); g1.fill();
  }
  // brilho: só a metade de baixo acende (casca mais fina), forte na ponta
  const c2 = canvas(), g2 = c2.getContext('2d')!;
  const glow = g2.createLinearGradient(0, 0, 0, H);
  glow.addColorStop(0, '#000000');
  glow.addColorStop(0.48, '#000000');
  glow.addColorStop(0.62, '#22081a');
  glow.addColorStop(0.74, '#1c3640');
  glow.addColorStop(0.85, '#18a494');
  glow.addColorStop(1, '#a8fff0');
  g2.fillStyle = glow; g2.fillRect(0, 0, W, H);
  grooves(g2, '60,240,214', 0.6, [0.05, 0.09, 0.14], [18, 9, 3.5]);
  for (let i = 0; i < 140; i++) {
    const y = H * (0.66 + R() * 0.32), x = R() * W;
    g2.fillStyle = `rgba(130,255,236,${0.2 + R() * 0.35})`;
    g2.beginPath(); g2.arc(x, y, 0.7 + R() * 1.1, 0, Math.PI * 2); g2.fill();
  }
  const tex = (c: HTMLCanvasElement) => {
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = THREE.RepeatWrapping;
    t.anisotropy = 4;
    return t;
  };
  return { map: tex(c1), glow: tex(c2) };
}

let fruitKit: {
  body: THREE.BufferGeometry; skin: THREE.Material;
  /** Cabinho + sépalas numa malha só (cores por vértice): uma chamada de desenho por fruto. */
  crownFruit: THREE.BufferGeometry; crownPod: THREE.BufferGeometry; crownM: THREE.Material;
  pod: THREE.BufferGeometry; podM: THREE.Material; water: THREE.BufferGeometry; waterM: THREE.Material;
} | null = null;

/** Pinta a geometria inteira de uma cor (atributo de cor por vértice). */
function tinted(geo: THREE.BufferGeometry, hex: number): THREE.BufferGeometry {
  const c = new THREE.Color(hex), n = geo.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return geo;
}

function kit() {
  if (fruitKit) return fruitKit;
  const { map, glow } = fruitSkin();
  // cabinho lenhoso com sépalas em volta (folhinhas finas e curvas deitadas no ombro)
  const stemCurve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, 0.235, 0), new THREE.Vector3(0.028, 0.32, 0.012), new THREE.Vector3(0.012, FRUIT_STEM_TOP, -0.004));
  const crown = (sepals: number, tilt: number) => {
    const parts = [
      tinted(new THREE.TubeGeometry(stemCurve, 8, 0.012, 6, false), 0x4a2f3a),
      tinted(new THREE.SphereGeometry(0.016, 8, 6).translate(0.012, FRUIT_STEM_TOP, -0.004), 0x4a2f3a),
    ];
    for (let i = 0; i < sepals; i++) {
      const sp = new THREE.SphereGeometry(0.06, 10, 6);
      sp.scale(0.42, 0.12, 1);
      sp.translate(0, 0, 0.058);
      sp.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(tilt + (i % 2) * 0.12, (i / sepals) * Math.PI * 2 + 0.2, 0, 'YXZ')));
      sp.translate(0, 0.236, 0);
      parts.push(tinted(sp, 0x1d4a40));
    }
    for (const p of parts) p.deleteAttribute('uv');
    return mergeGeometries(parts.map((p) => (p.index ? p.toNonIndexed() : p)))!;
  };
  // água por dentro da bolsa: o mesmo perfil, menor, cortado reto na superfície
  const surf = -0.02;
  const inner: [number, number][] = POD_PROFILE.filter(([, y]) => y < surf).map(([r, y]) => [r * 0.9, y * 0.92 - 0.006]);
  const rAt = (y: number) => {
    for (let i = 1; i < POD_PROFILE.length; i++) {
      const [ra, ya] = POD_PROFILE[i - 1], [rb, yb] = POD_PROFILE[i];
      if (y >= ya && y <= yb) return ra + ((rb - ra) * (y - ya)) / (yb - ya);
    }
    return 0;
  };
  inner.push([rAt(surf) * 0.9, surf], [0, surf]);
  fruitKit = {
    body: lobedLathe(FRUIT_PROFILE, 40, 5, 0.055),
    skin: new THREE.MeshPhysicalMaterial({
      map, emissiveMap: glow, emissive: 0xffffff, emissiveIntensity: 1.4, roughness: 0.5, metalness: 0,
      clearcoat: 0.3, clearcoatRoughness: 0.4, sheen: 0.7, sheenRoughness: 0.45, sheenColor: new THREE.Color(0xd8c4ff),
    }),
    crownFruit: crown(5, 0.5),
    crownPod: crown(4, 0.75),
    crownM: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide }),
    pod: lobedLathe(POD_PROFILE, 32, 7, 0.025),
    podM: new THREE.MeshPhysicalMaterial({
      color: 0x8fd8ff, roughness: 0.05, metalness: 0, transparent: true, opacity: 0.26, depthWrite: false,
      clearcoat: 1, clearcoatRoughness: 0.04, emissive: 0x0c3c5c, emissiveIntensity: 0.3,
    }),
    water: new THREE.LatheGeometry(inner.map(([r, y]) => new THREE.Vector2(r, y)), 28),
    waterM: new THREE.MeshPhysicalMaterial({ color: 0x1590e0, roughness: 0.08, metalness: 0, transparent: true, opacity: 0.8, emissive: 0x0a5aa8, emissiveIntensity: 0.6, clearcoat: 1 }),
  };
  return fruitKit;
}

/** Fruto luminoso de Vesper: gota com cinco gomos, casca cerosa e a ponta acesa. */
function vesperFruit(): THREE.Group {
  const g = new THREE.Group();
  const k = kit();
  g.add(new THREE.Mesh(k.body, k.skin), new THREE.Mesh(k.crownFruit, k.crownM));
  return g;
}

/** Bolsa d'água de Vesper: bexiga translúcida cheia de água que brilha de leve. */
export function waterPodModel(): THREE.Group {
  const g = new THREE.Group();
  const k = kit();
  g.add(new THREE.Mesh(k.water, k.waterM));
  const skin = new THREE.Mesh(k.pod, k.podM);
  skin.renderOrder = 1;
  g.add(skin, new THREE.Mesh(k.crownPod, k.crownM));
  return g;
}
