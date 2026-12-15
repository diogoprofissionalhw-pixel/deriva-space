import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { Kit, dstd, rng, tube } from './detailModels';

/**
 * Baú de carga detalhado, feito em código: corpo de chapa com painéis, rebites e
 * riscos pintados numa textura, cantoneiras, cintas, dobradiças aparentes, dois
 * fechos na frente com a luz da trava, alças laterais de corda, alça em cima,
 * pés de borracha e etiquetas ("CARGA", número de série, setas, faixa de aviso).
 * A frente é +z; a tampa é um grupo com pivô na dobradiça de trás (gira em x
 * negativo para abrir). Corpo e tampa são uma malha por material.
 */
export interface CargoChest {
  root: THREE.Group;
  lid: THREE.Group;
  /** Luz da trava (a mesma cor controla o brilho). */
  lamp: THREE.MeshBasicMaterial;
  /** Corpo, para a mira. */
  pick: THREE.Object3D;
}

export interface CargoLook {
  /** Cor da chapa (0xRRGGBB). */
  paint: number;
  /** Cor do detalhe (cintas e faixa). */
  trim: number;
  /** Texto grande da frente. */
  label: string;
  /** Número de série pequeno. */
  serial: string;
}

const W = 1.2, H = 0.56, D = 0.72;
const cache = new Map<string, THREE.Texture>();

function bodyTexture(look: CargoLook): THREE.Texture {
  const key = 'b' + look.paint + look.serial;
  let t = cache.get(key);
  if (t) return t;
  const c = document.createElement('canvas'); c.width = 512; c.height = 256;
  const g = c.getContext('2d')!;
  const base = '#' + look.paint.toString(16).padStart(6, '0');
  g.fillStyle = base; g.fillRect(0, 0, 512, 256);
  const R = rng(look.paint % 9973 + 11);
  // manchas de sujeira e desbotado
  for (let i = 0; i < 70; i++) {
    g.fillStyle = `rgba(${R() > 0.5 ? '20,16,10' : '255,255,255'},${0.012 + R() * 0.025})`;
    g.beginPath(); g.ellipse(R() * 512, R() * 256, 30 + R() * 90, 20 + R() * 60, R() * 3, 0, 6.3); g.fill();
  }
  // painéis embutidos
  g.strokeStyle = 'rgba(0,0,0,0.38)'; g.lineWidth = 2;
  for (const x of [0, 256]) { g.strokeRect(x + 14, 16, 228, 224); g.strokeStyle = 'rgba(255,255,255,0.12)'; g.strokeRect(x + 17, 19, 222, 218); g.strokeStyle = 'rgba(0,0,0,0.38)'; }
  // rebites nos cantos dos painéis
  g.fillStyle = 'rgba(0,0,0,0.45)';
  for (const x of [0, 256]) for (const [px, py] of [[22, 24], [234, 24], [22, 232], [234, 232]]) { g.beginPath(); g.arc(x + px, py, 3, 0, 6.3); g.fill(); }
  // ferrugem escorrida embaixo
  for (let i = 0; i < 22; i++) {
    const x = R() * 512, len = 12 + R() * 50;
    const gr = g.createLinearGradient(0, 256 - len, 0, 256);
    gr.addColorStop(0, 'rgba(110,60,30,0)'); gr.addColorStop(1, 'rgba(110,60,30,0.28)');
    g.fillStyle = gr; g.fillRect(x, 256 - len, 2 + R() * 5, len);
  }
  // riscos de metal aparecendo
  g.strokeStyle = 'rgba(205,212,220,0.5)'; g.lineWidth = 1;
  for (let i = 0; i < 40; i++) { const x = R() * 512, y = R() * 256, a = R() * 3; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * (6 + R() * 22), y + Math.sin(a) * (6 + R() * 22)); g.stroke(); }
  t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  cache.set(key, t);
  return t;
}

function labelTexture(look: CargoLook): THREE.Texture {
  const key = 'l' + look.label + look.serial + look.trim;
  let t = cache.get(key);
  if (t) return t;
  const c = document.createElement('canvas'); c.width = 512; c.height = 128;
  const g = c.getContext('2d')!;
  const trim = '#' + look.trim.toString(16).padStart(6, '0');
  g.fillStyle = 'rgba(0,0,0,0)'; g.clearRect(0, 0, 512, 128);
  // faixa de aviso diagonal
  g.save(); g.beginPath(); g.rect(0, 100, 512, 20); g.clip();
  for (let x = -40; x < 560; x += 28) { g.fillStyle = (x / 28) % 2 ? '#15171a' : trim; g.beginPath(); g.moveTo(x, 120); g.lineTo(x + 14, 120); g.lineTo(x + 34, 100); g.lineTo(x + 20, 100); g.fill(); }
  g.restore();
  g.fillStyle = 'rgba(245,245,240,0.92)';
  g.font = 'bold 54px "Arial Narrow", Arial, sans-serif'; g.textBaseline = 'top';
  g.fillText(look.label, 10, 6);
  g.font = '20px monospace'; g.fillStyle = 'rgba(245,245,240,0.75)';
  g.fillText(look.serial, 12, 70);
  // setas de "este lado para cima"
  g.fillStyle = 'rgba(245,245,240,0.85)';
  for (const x of [440, 478]) { g.beginPath(); g.moveTo(x, 8); g.lineTo(x + 14, 30); g.lineTo(x + 6, 30); g.lineTo(x + 6, 56); g.lineTo(x - 6, 56); g.lineTo(x - 6, 30); g.lineTo(x - 14, 30); g.closePath(); g.fill(); }
  t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  cache.set(key, t);
  return t;
}

export const CARGO_LOOKS: Record<string, CargoLook> = {
  nave: { paint: 0x4f5a66, trim: 0xff8a2a, label: 'CARGA', serial: 'KST-9 · 0417-B' },
  modulo: { paint: 0x6d7782, trim: 0xff8a2a, label: 'CARGA', serial: 'DRV-01 · LOTE 3' },
};

export function buildCargoChest(look: CargoLook, snowy = false, snow?: () => THREE.Material): CargoChest {
  const root = new THREE.Group();
  const steel = dstd('cc_steel', { color: 0x2b3038, metalness: 0.7, roughness: 0.4 });
  const steelLight = dstd('cc_steelL', { color: 0x9aa4af, metalness: 0.8, roughness: 0.3 });
  const trimM = dstd('cc_trim' + look.trim, { color: look.trim, metalness: 0.3, roughness: 0.5 });
  const rubber = dstd('cc_rubber', { color: 0x15181c, roughness: 0.9 });
  const rope = dstd('cc_rope', { color: 0xb59a6a, roughness: 0.95 });
  const paintM = dstd('cc_paint' + look.paint, { map: bodyTexture(look), color: 0xffffff, metalness: 0.35, roughness: 0.6 });
  const label = new THREE.MeshStandardMaterial({ map: labelTexture(look), transparent: true, roughness: 0.7, metalness: 0.1, polygonOffset: true, polygonOffsetFactor: -2 });
  const lamp = new THREE.MeshBasicMaterial({ color: 0xffb020, toneMapped: false });

  // ── corpo ──
  const body = new Kit();
  body.add(new RoundedBoxGeometry(W, H, D, 4, 0.035), paintM, [0, H / 2, 0]);
  // base mais escura e pés de borracha
  body.add(new RoundedBoxGeometry(W + 0.02, 0.06, D + 0.02, 2, 0.02), steel, [0, 0.03, 0]);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) body.add(new THREE.CylinderGeometry(0.045, 0.05, 0.035, 10), rubber, [sx * (W / 2 - 0.1), -0.012, sz * (D / 2 - 0.09)]);
  // cantoneiras nos 4 cantos de baixo (e cintas verticais)
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) body.add(new RoundedBoxGeometry(0.15, 0.17, 0.15, 2, 0.02), steel, [sx * (W / 2 - 0.06), 0.1, sz * (D / 2 - 0.06)]);
    body.add(new RoundedBoxGeometry(0.1, H + 0.01, D + 0.025, 2, 0.015), steel, [sx * (W / 2 - 0.2), H / 2, 0]);
    // rebites nas cintas (frente e trás)
    for (const sz of [-1, 1]) for (let i = 0; i < 4; i++) body.add(new THREE.CylinderGeometry(0.014, 0.014, 0.012, 8), steelLight, [sx * (W / 2 - 0.2), 0.1 + i * 0.12, sz * (D / 2 + 0.014)], [Math.PI / 2, 0, 0]);
  }
  // interior: cavidade escura com forro de espuma e uma faixa de luz (aparece quando a tampa abre)
  body.add(new RoundedBoxGeometry(W - 0.22, 0.02, D - 0.14, 2, 0.008), dstd('cc_foam', { color: 0x14181d, roughness: 0.95 }), [0, H + 0.001, 0]);
  body.add(new THREE.BoxGeometry(W - 0.3, 0.004, 0.02), dstd('cc_inGlow', { color: 0x101010, emissive: 0x5eead4, emissiveIntensity: 1.4 }), [0, H + 0.014, D / 2 - 0.1]);
  for (let i = 0; i < 3; i++) body.add(new RoundedBoxGeometry(0.22, 0.05, 0.3, 2, 0.01), dstd('cc_pack' + i, { color: [0x8a5a2c, 0x56606b, 0x6b7a4a][i], roughness: 0.7 }), [-0.3 + i * 0.3, H + 0.035, -0.02 + (i % 2) * 0.06], [0, (i - 1) * 0.12, 0]);
  // dobradiças de trás, aparentes
  for (const x of [-0.38, 0.38]) {
    body.add(new RoundedBoxGeometry(0.16, 0.1, 0.05, 2, 0.01), steel, [x, H - 0.04, -D / 2 - 0.01]);
    body.add(new THREE.CylinderGeometry(0.022, 0.022, 0.17, 10), steelLight, [x, H, -D / 2 - 0.035], [0, 0, Math.PI / 2]);
  }
  // alças de corda dos lados
  for (const sx of [-1, 1]) {
    body.add(new RoundedBoxGeometry(0.03, 0.14, 0.3, 2, 0.01), steel, [sx * (W / 2 + 0.005), 0.34, 0]);
    for (const z of [-0.1, 0.1]) body.add(new THREE.CylinderGeometry(0.014, 0.014, 0.05, 8), steelLight, [sx * (W / 2 + 0.03), 0.38, z], [0, 0, Math.PI / 2]);
    body.add(tube([[sx * (W / 2 + 0.03), 0.38, -0.1], [sx * (W / 2 + 0.1), 0.32, -0.1], [sx * (W / 2 + 0.11), 0.26, 0], [sx * (W / 2 + 0.1), 0.32, 0.1], [sx * (W / 2 + 0.03), 0.38, 0.1]], 0.018, 20, 6), rope);
  }
  // plaquetas com texto (frente e trás)
  body.add(new THREE.PlaneGeometry(0.62, 0.155), label, [0.0, 0.27, D / 2 + 0.003]);
  body.add(new THREE.PlaneGeometry(0.62, 0.155), label, [0, 0.27, -D / 2 - 0.003], [0, Math.PI, 0]);
  const bodyG = body.build();
  root.add(bodyG);

  // ── tampa (pivô na dobradiça de trás) ──
  const lid = new THREE.Group();
  lid.position.set(0, H, -D / 2);
  root.add(lid);
  const lk = new Kit();
  const cz = D / 2; // centro da tampa em z no espaço do pivô
  lk.add(new RoundedBoxGeometry(W + 0.025, 0.15, D + 0.025, 4, 0.04), paintM, [0, 0.07, cz]);
  // nervura central e cintas
  lk.add(new RoundedBoxGeometry(W - 0.3, 0.03, 0.1, 2, 0.012), steel, [0, 0.16, cz]);
  for (const sx of [-1, 1]) lk.add(new RoundedBoxGeometry(0.1, 0.17, D + 0.04, 2, 0.015), steel, [sx * (W / 2 - 0.2), 0.075, cz]);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) lk.add(new RoundedBoxGeometry(0.15, 0.1, 0.15, 2, 0.02), steel, [sx * (W / 2 - 0.06), 0.1, cz + sz * (D / 2 - 0.06)]);
  // faixa de cor da marca e alça de transporte em cima
  lk.add(new THREE.BoxGeometry(W - 0.4, 0.012, 0.055), trimM, [0, 0.151, cz - 0.17]);
  lk.add(new THREE.BoxGeometry(W - 0.4, 0.012, 0.055), trimM, [0, 0.151, cz + 0.17]);
  lk.add(tube([[-0.17, 0.155, cz], [-0.17, 0.22, cz], [0.17, 0.22, cz], [0.17, 0.155, cz]], 0.015, 14, 6), steelLight);
  // fechos de aço na frente (gancho da tampa + presilha do corpo)
  for (const x of [-0.32, 0.32]) {
    lk.add(new RoundedBoxGeometry(0.11, 0.12, 0.045, 2, 0.01), steelLight, [x, 0.02, D + 0.03]);
    lk.add(new THREE.CylinderGeometry(0.017, 0.017, 0.07, 8), steel, [x, -0.035, D + 0.045], [0, 0, Math.PI / 2]);
    lk.add(new RoundedBoxGeometry(0.07, 0.05, 0.03, 2, 0.008), steel, [x, -0.07, D + 0.03]);
  }
  // caixa do fecho central com a luz da trava
  lk.add(new RoundedBoxGeometry(0.2, 0.1, 0.05, 2, 0.015), steel, [0, 0.0, D + 0.032]);
  lk.add(new THREE.BoxGeometry(0.12, 0.035, 0.012), lamp, [0, 0.0, D + 0.06]);
  const lidG = lk.build();
  lid.add(lidG);
  if (snowy && snow) {
    const geo = new THREE.SphereGeometry(1, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2);
    const p = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) * (0.7 + 0.3 * Math.sin(p.getX(i) * 7 + p.getZ(i) * 5) ** 2));
    geo.computeVertexNormals();
    const s = new THREE.Mesh(geo, snow());
    s.scale.set(0.5, 0.06, 0.28); s.position.set(0.04, 0.15, cz);
    lid.add(s);
  }

  const pick = bodyG.children[0] ?? bodyG;
  return { root, lid, lamp, pick };
}
