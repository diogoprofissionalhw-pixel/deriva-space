import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

/**
 * Modelos detalhados (sucata, destroço, painel, tanques de O₂...). Cada modelo junta
 * as peças por material numa malha só (poucas chamadas de desenho mesmo com muita
 * peça flutuando) e fica em cache: quem pede recebe uma cópia que divide geometria
 * e material.
 */

const mats = new Map<string, THREE.Material>();
function mat(key: string, make: () => THREE.Material) {
  let m = mats.get(key);
  if (!m) { m = make(); mats.set(key, m); }
  return m;
}
export const dstd = (key: string, p: THREE.MeshStandardMaterialParameters) => mat('d_' + key, () => new THREE.MeshStandardMaterial(p));

export function rng(seed: number) {
  let s = seed % 2147483647 || 1;
  return () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
}

/** Junta geometrias por material: `add(geo, mat, matrix)` e no fim `build()`. */
export class Kit {
  private parts = new Map<THREE.Material, THREE.BufferGeometry[]>();
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();
  add(geo: THREE.BufferGeometry, material: THREE.Material, pos: [number, number, number] = [0, 0, 0], rot: [number, number, number] = [0, 0, 0], scale: [number, number, number] | number = 1) {
    const s = typeof scale === 'number' ? [scale, scale, scale] : scale;
    this.m.compose(new THREE.Vector3(...pos), this.q.setFromEuler(this.e.set(...rot)), new THREE.Vector3(s[0], s[1], s[2]));
    return this.addM(geo, material, this.m);
  }
  addM(geo: THREE.BufferGeometry, material: THREE.Material, matrix: THREE.Matrix4) {
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv' && k !== 'color') g.deleteAttribute(k);
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    if (!g.attributes.normal) g.computeVertexNormals();
    g = g.applyMatrix4(matrix);
    let list = this.parts.get(material);
    if (!list) this.parts.set(material, (list = []));
    list.push(g);
    return this;
  }
  build(): THREE.Group {
    const out = new THREE.Group();
    for (const [m, list] of this.parts) {
      const withColor = (m as THREE.MeshStandardMaterial).vertexColors;
      if (withColor) for (const g of list) if (!g.attributes.color) {
        const c = new Float32Array(g.attributes.position.count * 3).fill(1);
        g.setAttribute('color', new THREE.BufferAttribute(c, 3));
      }
      if (!withColor) for (const g of list) if (g.attributes.color) g.deleteAttribute('color');
      const merged = mergeGeometries(list);
      if (!merged) continue;
      const mesh = new THREE.Mesh(merged, m);
      mesh.castShadow = true;
      out.add(mesh);
    }
    return out;
  }
}

// ─── Materiais compartilhados ───────────────────────────────────────────
const hullPaint = () => dstd('hullPaint', { vertexColors: true, metalness: 0.45, roughness: 0.55 });
const steel = () => dstd('steel', { color: 0xb7c1cc, metalness: 0.6, roughness: 0.35 });
const steelDark = () => dstd('steelDark', { color: 0x6d7884, metalness: 0.55, roughness: 0.45 });
const dark = () => dstd('dark', { color: 0x262c34, metalness: 0.4, roughness: 0.55 });
const rubber = () => dstd('rubber', { color: 0x1a1d22, metalness: 0, roughness: 0.85 });
const orange = () => dstd('orange', { color: 0xff8a2a, metalness: 0.15, roughness: 0.5 });
const copper = () => dstd('copper', { color: 0xc8743a, metalness: 0.8, roughness: 0.35 });
const wireR = () => dstd('wireR', { color: 0xd8402a, metalness: 0.1, roughness: 0.6 });
const wireY = () => dstd('wireY', { color: 0xf2c23a, metalness: 0.1, roughness: 0.6 });
const wireB = () => dstd('wireB', { color: 0x2a74d8, metalness: 0.1, roughness: 0.6 });
export const glowD = (key: string, color: number, k = 2) => dstd('glow_' + key, { color: 0x101010, emissive: color, emissiveIntensity: k });

/** Tubo seguindo pontos (cabos, mangueiras, canos tortos). */
export function tube(pts: [number, number, number][], r: number, seg = 24, radial = 6) {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
  return new THREE.TubeGeometry(curve, seg, r, radial, false);
}

/**
 * Chapa de casco: caixa subdividida, curvada, com uma borda rasgada (dentes
 * irregulares) e pintura gasta por vértice (tinta, faixa de aviso, ferrugem, queimado).
 */
function hullPlate(w: number, d: number, t: number, seed: number, opts: { bend?: number; tear?: number; stripe?: boolean; paint?: number } = {}) {
  const R = rng(seed);
  const g = new THREE.BoxGeometry(w, t, d, 18, 1, 12);
  const pos = g.attributes.position as THREE.BufferAttribute;
  const col = new Float32Array(pos.count * 3);
  const paint = new THREE.Color(opts.paint ?? 0xd9dee4), rust = new THREE.Color(0x8a4f2c), bare = new THREE.Color(0x8a939c), soot = new THREE.Color(0x1d1a18);
  const warn = new THREE.Color(0xff8a2a), c = new THREE.Color();
  const bend = opts.bend ?? 0.15, tear = opts.tear ?? 0.25;
  const teeth = Array.from({ length: 9 }, () => R());
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const u = x / w + 0.5, v = z / d + 0.5;
    // borda rasgada no lado +x: recua em dentes
    const k = THREE.MathUtils.clamp(Math.floor(v * (teeth.length - 1)), 0, teeth.length - 1);
    const bite = (teeth[k] * 0.7 + 0.3 * Math.sin(v * 40 + seed)) * tear * w;
    if (u > 0.6) x = Math.min(x, w / 2 - bite * Math.max(0, (u - 0.6) / 0.4));
    // curvatura (casco) e amassado
    y += Math.sin(u * Math.PI) * bend * w * 0.5 - bend * w * 0.25;
    y += Math.sin(u * 9 + v * 5 + seed) * 0.012 * w;
    pos.setXYZ(i, x, y, z);
    // pintura
    const n = Math.sin(u * 13.1 + seed) * Math.sin(v * 11.7 - seed) + Math.sin(u * 31 + v * 23) * 0.4;
    c.copy(paint);
    if (opts.stripe && v > 0.18 && v < 0.32) c.copy(((u * 8 + v * 4) % 1) < 0.5 ? warn : soot);
    if (n > 0.55) c.lerp(bare, 0.8);
    if (n < -0.6) c.lerp(rust, 0.85);
    if (u > 0.86) c.lerp(soot, Math.min(0.85, (u - 0.86) * 5)); // borda queimada do rasgo
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

/** Viga em L (reforço por trás das chapas). */
function lBeam(len: number, a: number, t: number) {
  const s = new THREE.Shape();
  s.moveTo(0, 0); s.lineTo(a, 0); s.lineTo(a, t); s.lineTo(t, t); s.lineTo(t, a); s.lineTo(0, a); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: len, bevelEnabled: false });
  g.translate(-a / 2, -a / 2, -len / 2);
  return g;
}

function rivetRow(kit: Kit, m: THREE.Material, from: [number, number, number], to: [number, number, number], n: number, r = 0.018) {
  const geo = new THREE.SphereGeometry(r, 6, 4, 0, Math.PI * 2, 0, Math.PI / 2);
  for (let i = 0; i < n; i++) {
    const t = n === 1 ? 0.5 : i / (n - 1);
    kit.add(geo, m, [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t, from[2] + (to[2] - from[2]) * t]);
  }
}

// ─── Sucata ─────────────────────────────────────────────────────────────
function sucata(): THREE.Group {
  const k = new Kit();
  // chapa principal pintada e rasgada, com a viga e rebites
  k.add(hullPlate(0.95, 0.6, 0.035, 11, { bend: 0.18, tear: 0.18, stripe: true }), hullPaint(), [0, 0, 0], [0.05, 0.2, 0.08]);
  k.add(lBeam(0.58, 0.07, 0.012), steelDark(), [-0.18, -0.06, 0], [0.05, 0.2, 0.08]);
  k.add(lBeam(0.5, 0.06, 0.01), steelDark(), [0.12, -0.05, 0.02], [0.05, 0.2 + 0.1, 0.08]);
  // rebites seguindo a curva da chapa (mesma rotação dela)
  const pm = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0.05, 0.2, 0.08));
  const rgeo = new THREE.SphereGeometry(0.016, 6, 4, 0, Math.PI * 2, 0, Math.PI / 2);
  const onPlate = (u: number, v: number) => {
    const y = Math.sin(u * Math.PI) * 0.18 * 0.95 * 0.5 - 0.18 * 0.95 * 0.25 + 0.0175;
    return new THREE.Matrix4().makeTranslation((u - 0.5) * 0.95, y, (v - 0.5) * 0.6).premultiply(pm);
  };
  for (let i = 0; i < 7; i++) k.addM(rgeo, steel(), onPlate(0.08, 0.08 + i * 0.14));
  for (let i = 0; i < 5; i++) k.addM(rgeo, steel(), onPlate(0.14 + i * 0.1, 0.92));
  for (let i = 0; i < 5; i++) k.addM(rgeo, steel(), onPlate(0.14 + i * 0.1, 0.08));
  // segunda chapa menor, enferrujada, presa torta
  k.add(hullPlate(0.5, 0.38, 0.03, 23, { bend: -0.1, tear: 0.12, paint: 0x8f969d }), hullPaint(), [0.16, 0.1, -0.05], [-0.4, -0.7, 0.42]);
  // pedaço de cano torto com flange
  k.add(tube([[-0.38, 0.02, -0.18], [-0.2, 0.08, -0.12], [-0.05, 0.05, 0.02], [0.08, 0.15, 0.1]], 0.035, 20, 10), steelDark());
  k.add(new THREE.CylinderGeometry(0.058, 0.058, 0.02, 14), steel(), [-0.38, 0.02, -0.18], [0, 0, Math.PI / 2 - 0.3]);
  // feixe de fios soltos com pontas de cobre
  const wires: [THREE.Material, number][] = [[wireR(), 0], [wireY(), 0.02], [wireB(), -0.02]];
  for (const [m, o] of wires) {
    k.add(tube([[0.3, 0.0, 0.2 + o], [0.4, 0.06, 0.25 + o], [0.48, 0.02, 0.33 + o], [0.53, 0.09, 0.42 + o * 2]], 0.009, 16, 5), m);
    k.add(new THREE.CylinderGeometry(0.006, 0.006, 0.04, 5), copper(), [0.54, 0.1, 0.43 + o * 2], [0.5, 0, 0.6]);
  }
  // parafusos e porca
  k.add(new THREE.CylinderGeometry(0.03, 0.03, 0.02, 6), steel(), [0.0, 0.07, -0.2]);
  k.add(new THREE.CylinderGeometry(0.012, 0.012, 0.09, 8), steel(), [0.0, 0.03, -0.2]);
  return k.build();
}

// ─── Painel solar danificado ───────────────────────────────────────────
let solar: THREE.Texture | null = null;
function solarTex() {
  if (solar) return solar;
  const c = document.createElement('canvas');
  c.width = 256; c.height = 160;
  const g = c.getContext('2d')!;
  g.fillStyle = '#b8c2ce'; g.fillRect(0, 0, 256, 160);
  for (let x = 0; x < 8; x++) for (let y = 0; y < 5; y++) {
    const gr = g.createLinearGradient(0, y * 32, 32, y * 32 + 30);
    gr.addColorStop(0, '#2c5ae0'); gr.addColorStop(0.5, '#1a3a9e'); gr.addColorStop(1, '#2747b8');
    g.fillStyle = gr; g.fillRect(4 + x * 31.5, 4 + y * 31, 29, 28);
    g.strokeStyle = 'rgba(190,210,255,0.35)'; g.lineWidth = 1;
    for (let l = 1; l < 4; l++) { g.beginPath(); g.moveTo(4 + x * 31.5 + l * 7.2, 4 + y * 31); g.lineTo(4 + x * 31.5 + l * 7.2, 32 + y * 31); g.stroke(); }
  }
  // rachaduras em teia saindo de um impacto
  g.strokeStyle = 'rgba(255,255,255,0.9)'; g.lineWidth = 1.6;
  const cx = 170, cy = 70;
  for (let i = 0; i < 9; i++) {
    let x = cx, y = cy; const a = (i / 9) * Math.PI * 2;
    g.beginPath(); g.moveTo(x, y);
    for (let s = 0; s < 5; s++) { x += Math.cos(a + Math.sin(s * 3 + i) * 0.5) * 14; y += Math.sin(a + Math.cos(s * 2 + i) * 0.5) * 14; g.lineTo(x, y); }
    g.stroke();
  }
  g.fillStyle = 'rgba(20,20,30,0.85)'; g.beginPath(); g.arc(cx, cy, 9, 0, Math.PI * 2); g.fill();
  solar = new THREE.CanvasTexture(c);
  solar.colorSpace = THREE.SRGBColorSpace;
  return solar;
}

function painel(): THREE.Group {
  const k = new Kit();
  const cells = dstd('solarCells', { map: solarTex(), metalness: 0.5, roughness: 0.22 });
  k.add(new THREE.PlaneGeometry(0.96, 0.6), cells, [0, 0.026, 0], [-Math.PI / 2, 0, 0]);
  // moldura de alumínio
  for (const z of [-0.31, 0.31]) k.add(new THREE.BoxGeometry(1.0, 0.05, 0.025), steel(), [0, 0.01, z]);
  for (const x of [-0.49, 0.49]) k.add(new THREE.BoxGeometry(0.025, 0.05, 0.6), steel(), [x, 0.01, 0]);
  k.add(new THREE.BoxGeometry(0.96, 0.012, 0.6), steelDark(), [0, -0.01, 0]);
  // cantoneiras
  for (const x of [-0.48, 0.48]) for (const z of [-0.3, 0.3]) k.add(new THREE.BoxGeometry(0.06, 0.055, 0.06), dark(), [x, 0.012, z]);
  // braço da dobradiça arrancado e a caixa de junção com fios
  k.add(new THREE.CylinderGeometry(0.03, 0.03, 0.16, 12), steelDark(), [-0.52, -0.02, 0], [Math.PI / 2, 0, 0]);
  k.add(new THREE.BoxGeometry(0.28, 0.03, 0.05), steelDark(), [-0.64, -0.05, 0.02], [0, 0.3, -0.35]);
  k.add(new RoundedBoxGeometry(0.14, 0.05, 0.1, 2, 0.01), dark(), [0.25, -0.04, 0.1]);
  k.add(tube([[0.3, -0.05, 0.12], [0.45, -0.1, 0.2], [0.58, -0.06, 0.36]], 0.008, 12, 5), wireR());
  k.add(tube([[0.3, -0.05, 0.1], [0.47, -0.12, 0.14], [0.6, -0.1, 0.25]], 0.008, 12, 5), dark());
  // escoras de trás
  k.add(new THREE.BoxGeometry(0.9, 0.02, 0.02), steelDark(), [0, -0.03, -0.12]);
  k.add(new THREE.BoxGeometry(0.9, 0.02, 0.02), steelDark(), [0, -0.03, 0.12]);
  return k.build();
}

// ─── Destroço de nave (escaneável) ─────────────────────────────────────
function destroco(): THREE.Group {
  const k = new Kit();
  const R = rng(77);
  // meia seção do casco (cilindro aberto) com bordas rasgadas
  const shell = new THREE.CylinderGeometry(0.62, 0.62, 2.1, 28, 10, true, Math.PI * 0.15, Math.PI * 1.25);
  const pos = shell.attributes.position as THREE.BufferAttribute;
  const col = new Float32Array(pos.count * 3);
  const paint = new THREE.Color(0x8b97a5), dk = new THREE.Color(0x3a414a), rust = new THREE.Color(0x7a4a2c), soot = new THREE.Color(0x15120f), stripe = new THREE.Color(0xe06a24), c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const a = Math.atan2(x, z);
    const tearL = Math.sin(a * 7) * 0.12 + Math.sin(a * 17) * 0.05;
    const ny = y > 0.9 ? Math.min(y, 0.9 + tearL) : y < -0.9 ? Math.max(y, -0.9 - tearL * 0.8) : y;
    const dent = Math.exp(-((a - 1.8) ** 2) * 4 - ((y - 0.3) ** 2) * 6) * 0.14;
    pos.setXYZ(i, x * (1 - dent), ny, z * (1 - dent));
    const n = Math.sin(a * 5 + y * 3) * Math.sin(y * 7 - a * 2);
    c.copy(Math.abs(y - 0.2) < 0.08 ? stripe : paint);
    if (Math.abs(((y + 1.05) % 0.42) - 0.21) > 0.2) c.lerp(dk, 0.6); // linhas de painel
    if (n > 0.6) c.lerp(rust, 0.8);
    if (Math.abs(ny) > 0.78) c.lerp(soot, Math.min(1, (Math.abs(ny) - 0.78) * 6));
    if (dent > 0.05) c.lerp(soot, 0.5);
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  shell.setAttribute('color', new THREE.BufferAttribute(col, 3));
  shell.computeVertexNormals();
  const hp = dstd('hullShell', { vertexColors: true, metalness: 0.5, roughness: 0.5, side: THREE.DoubleSide });
  k.add(shell, hp, [0, 0, 0], [0, 0, Math.PI / 2]);
  // costelas por dentro
  for (const x of [-0.75, -0.25, 0.25, 0.75]) k.add(new THREE.TorusGeometry(0.585, 0.03, 6, 28, Math.PI * 1.25), steelDark(), [x, 0, 0], [0, Math.PI / 2, Math.PI * 0.15 - Math.PI / 2 + Math.PI / 2]);
  // longarinas
  for (const a of [0.8, 1.6, 2.6]) k.add(lBeam(2.0, 0.07, 0.014), steelDark(), [0, Math.cos(a) * 0.56, Math.sin(a) * 0.56], [0, Math.PI / 2, 0]);
  // console com telas acesas (é o que o scanner lê)
  k.add(new RoundedBoxGeometry(0.7, 0.32, 0.22, 2, 0.03), dark(), [-0.3, -0.36, 0.18], [0.4, 0, 0]);
  k.add(new THREE.PlaneGeometry(0.28, 0.16), glowD('fragScreen', 0x5eead4, 2.4), [-0.45, -0.26, 0.31], [-1.17, 0, 0]);
  k.add(new THREE.PlaneGeometry(0.22, 0.16), glowD('fragScreen2', 0x3fb8ff, 2), [-0.12, -0.26, 0.31], [-1.17, 0, 0]);
  for (let i = 0; i < 6; i++) k.add(new THREE.BoxGeometry(0.03, 0.015, 0.03), glowD(i % 2 ? 'btnR' : 'btnY', i % 2 ? 0xff4040 : 0xffc040, 2), [-0.5 + i * 0.07, -0.37, 0.36]);
  // janela com moldura e vidro rachado
  k.add(new THREE.TorusGeometry(0.16, 0.035, 8, 20), steel(), [0.55, 0.42, 0.42], [0.9, 0.3, 0]);
  k.add(new THREE.CircleGeometry(0.15, 20), dstd('glassCrack', { color: 0x223344, metalness: 0.9, roughness: 0.05, emissive: 0x0a3040, emissiveIntensity: 0.6 }), [0.56, 0.41, 0.41], [0.9 - Math.PI / 2 + Math.PI / 2, 0.3, 0]);
  // canos e cabos pendurados
  k.add(tube([[-1.0, 0.3, -0.3], [-0.4, 0.35, -0.38], [0.2, 0.28, -0.4], [0.9, 0.36, -0.35]], 0.04, 24, 10), copper());
  k.add(tube([[-1.0, 0.15, -0.42], [0.0, 0.2, -0.47], [0.95, 0.12, -0.42]], 0.03, 20, 8), steelDark());
  for (let i = 0; i < 5; i++) {
    const x = -0.8 + i * 0.4, m = [wireR(), wireY(), wireB(), dark(), wireR()][i];
    k.add(tube([[x, 0.5, -0.1], [x + 0.05, 0.25, 0.05 + R() * 0.1], [x - 0.04, 0.0, 0.12], [x + 0.08, -0.15 - R() * 0.2, 0.2]], 0.012, 16, 5), m);
  }
  // tubeira de um propulsor de manobra
  k.add(new THREE.CylinderGeometry(0.1, 0.2, 0.3, 16, 1, true), dstd('nozzle', { color: 0x4a3a30, metalness: 0.8, roughness: 0.4, side: THREE.DoubleSide }), [1.15, -0.3, -0.25], [0, 0, -Math.PI / 2]);
  k.add(new THREE.TorusGeometry(0.2, 0.02, 6, 16), steel(), [1.3, -0.3, -0.25], [0, Math.PI / 2, 0]);
  // marcador de dados (ponto teal piscando no lado)
  k.add(new THREE.BoxGeometry(0.02, 0.4, 0.5), glowD('fragPanel', 0x5eead4, 2.2), [1.06, 0.1, 0.1], [0, 0, 0]);
  return k.build();
}

// ─── Tanques de O₂ ─────────────────────────────────────────────────────
function tankLabel(text: string, color: string) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#e9edf1'; g.fillRect(0, 0, 256, 128);
  g.fillStyle = color; g.fillRect(0, 0, 256, 26); g.fillRect(0, 102, 256, 26);
  g.fillStyle = '#1b2430'; g.font = 'bold 44px sans-serif'; g.textAlign = 'center'; g.fillText('O₂', 128, 80);
  g.font = '600 14px sans-serif'; g.fillText(text, 128, 98);
  g.fillStyle = '#ffcc33'; for (let i = 0; i < 8; i++) { g.fillRect(8 + i * 30, 6, 14, 14); }
  g.fillStyle = '#1b2430'; for (let i = 0; i < 8; i++) { g.fillRect(22 + i * 30, 6, 2, 14); }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  return t;
}

export interface TankLook { r: number; h: number; shell: number; band: number; label: string; key: string; cage?: boolean; twin?: boolean }
export const TANK_LOOKS: Record<string, TankLook> = {
  tanque_o2: { r: 0.15, h: 0.62, shell: 0xeef2f6, band: 0x7fd4ff, label: 'BÁSICO · 60 s', key: 'basico' },
  tanque_o2_reforcado: { r: 0.17, h: 0.7, shell: 0xf0a030, band: 0x7fd4ff, label: 'REFORÇADO · 150 s', key: 'reforcado', cage: true },
  tanque_o2_criogenico: { r: 0.14, h: 0.72, shell: 0x2f4a66, band: 0x9ff0ff, label: 'CRIOGÊNICO · 300 s', key: 'crio', cage: true, twin: true },
};

function oneTank(k: Kit, L: TankLook, x: number) {
  const r = L.r, h = L.h;
  // corpo torneado (fundo e ombro arredondados, gargalo)
  const pts: THREE.Vector2[] = [];
  pts.push(new THREE.Vector2(0, -h / 2));
  for (let i = 0; i <= 6; i++) { const a = (i / 6) * Math.PI / 2; pts.push(new THREE.Vector2(Math.sin(a) * r, -h / 2 + r * 0.6 - Math.cos(a) * r * 0.6)); }
  for (let i = 0; i <= 8; i++) { const a = (i / 8) * Math.PI / 2; pts.push(new THREE.Vector2(Math.cos(a) * r * 0.82 + r * 0.18 * (1 - i / 8), h / 2 - r * 0.9 + Math.sin(a) * r * 0.75)); }
  pts.push(new THREE.Vector2(r * 0.3, h / 2 - 0.08)); pts.push(new THREE.Vector2(r * 0.3, h / 2));
  const shell = dstd('tankShell_' + L.key, { color: L.shell, metalness: 0.45, roughness: 0.3 });
  k.add(new THREE.LatheGeometry(pts, 28), shell, [x, 0, 0]);
  // rótulo
  const lbl = dstd('tankLabel_' + L.key, { map: tankLabel(L.label, '#' + L.band.toString(16).padStart(6, '0')), metalness: 0.1, roughness: 0.5 });
  k.add(new THREE.CylinderGeometry(r * 1.005, r * 1.005, h * 0.34, 28, 1, true), lbl, [x, -h * 0.05, 0]);
  // faixas acesas e anéis de borracha
  k.add(new THREE.CylinderGeometry(r * 1.012, r * 1.012, 0.025, 28, 1, true), glowD('tankBand_' + L.key, L.band, 1.8), [x, h * 0.2, 0]);
  for (const y of [-h * 0.3, h * 0.13]) k.add(new THREE.TorusGeometry(r * 1.01, 0.012, 6, 28), rubber(), [x, y, 0], [Math.PI / 2, 0, 0]);
  // proteção de base
  k.add(new THREE.CylinderGeometry(r * 0.92, r * 0.98, 0.05, 28), rubber(), [x, -h / 2 + 0.02, 0]);
  if (L.cage) {
    // gaiola de proteção: aros e hastes
    for (const y of [-h * 0.38, h * 0.32]) k.add(new THREE.TorusGeometry(r * 1.12, 0.01, 6, 28), steelDark(), [x, y, 0], [Math.PI / 2, 0, 0]);
    for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; k.add(new THREE.CylinderGeometry(0.008, 0.008, h * 0.7, 6), steelDark(), [x + Math.cos(a) * r * 1.12, -h * 0.03, Math.sin(a) * r * 1.12]); }
  }
}

function tank(id: string): THREE.Group {
  const L = TANK_LOOKS[id];
  const k = new Kit();
  const h = L.h, xs = L.twin ? [-L.r * 1.05, L.r * 1.05] : [0];
  for (const x of xs) oneTank(k, L, x);
  const top = h / 2;
  // válvula: corpo, volante com raios, manômetro com mostrador aceso e engate rápido
  const vx = L.twin ? 0 : 0;
  if (L.twin) {
    k.add(new THREE.CylinderGeometry(0.03, 0.03, L.r * 2.1, 12), steel(), [0, top + 0.02, 0], [0, 0, Math.PI / 2]);
    for (const x of xs) k.add(new THREE.CylinderGeometry(0.035, 0.035, 0.06, 12), steel(), [x, top + 0.0, 0]);
    // cintas segurando os dois
    for (const y of [-h * 0.2, h * 0.1]) for (const z of [-L.r * 1.02, L.r * 1.02]) k.add(new THREE.BoxGeometry(L.r * 4.2, 0.04, 0.012), dstd('strap', { color: 0x30343a, roughness: 0.8 }), [0, y, z]);
  }
  k.add(new THREE.CylinderGeometry(0.035, 0.045, 0.07, 14), steel(), [vx, top + 0.05, 0]);
  k.add(new THREE.BoxGeometry(0.06, 0.05, 0.06), steel(), [vx, top + 0.1, 0]);
  k.add(new THREE.TorusGeometry(0.055, 0.011, 8, 20), orange(), [vx, top + 0.15, 0], [Math.PI / 2, 0, 0]);
  for (let i = 0; i < 3; i++) k.add(new THREE.BoxGeometry(0.1, 0.01, 0.012), orange(), [vx, top + 0.15, 0], [0, (i / 3) * Math.PI, 0]);
  k.add(new THREE.CylinderGeometry(0.012, 0.012, 0.05, 8), steel(), [vx, top + 0.13, 0]);
  // manômetro de lado
  k.add(new THREE.CylinderGeometry(0.008, 0.008, 0.05, 6), steel(), [vx + 0.05, top + 0.1, 0], [0, 0, Math.PI / 2]);
  k.add(new THREE.CylinderGeometry(0.035, 0.035, 0.02, 18), dark(), [vx + 0.085, top + 0.1, 0], [0, 0, Math.PI / 2]);
  k.add(new THREE.CircleGeometry(0.028, 18), glowD('gauge_' + L.key, L.band, 1.6), [vx + 0.096, top + 0.1, 0], [0, Math.PI / 2, 0]);
  k.add(new THREE.BoxGeometry(0.002, 0.003, 0.022), dark(), [vx + 0.098, top + 0.105, 0.004], [0.6, 0, 0]);
  // engate rápido e mangueira curta
  k.add(new THREE.CylinderGeometry(0.02, 0.02, 0.05, 10), copper(), [vx - 0.05, top + 0.1, 0], [0, 0, Math.PI / 2]);
  k.add(tube([[vx - 0.07, top + 0.1, 0], [vx - 0.14, top + 0.06, 0.02], [vx - 0.17, top - 0.06, 0.05], [vx - L.r - 0.02, top - 0.16, 0.06]], 0.012, 16, 6), rubber());
  return k.build();
}

/** Fragmento da carapaça do Ermitão: placa curva laranja com espinhos de osso e a borda quebrada. */
function concha(): THREE.Group {
  const k = new Kit();
  const r = rng(77);
  const geo = new THREE.SphereGeometry(0.42, 28, 16, 0, Math.PI * 0.75, Math.PI * 0.22, Math.PI * 0.42);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const col: number[] = [];
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    // sulcos de crescimento e borda irregular
    const ring = Math.sin(v.y * 38) * 0.008;
    const s2 = 1 + ring + Math.sin(v.x * 21 + v.z * 13) * 0.012;
    v.multiplyScalar(s2);
    pos.setXYZ(i, v.x, v.y, v.z);
    const t = (v.y + 0.42) / 0.84;
    const c = new THREE.Color(0xc8542a).lerp(new THREE.Color(0xf0b070), Math.max(0, Math.sin(v.y * 38)) * 0.35 + (1 - t) * 0.15);
    col.push(c.r, c.g, c.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.computeVertexNormals();
  const shellM = dstd('hermitShell', { color: 0xffffff, vertexColors: true, roughness: 0.42, metalness: 0.05, side: THREE.DoubleSide });
  geo.translate(0, 0, -0.3); geo.rotateY(-Math.PI * 0.375);
  k.add(geo, shellM, [0, 0, 0]);
  const bone = dstd('hermitBone', { color: 0xf0dcb8, roughness: 0.55 });
  for (let i = 0; i < 6; i++) {
    const a = (r() - 0.5) * 1.6, b = 0.25 + r() * 0.5;
    const n = new THREE.Vector3(Math.sin(a) * Math.sin(b * Math.PI), Math.cos(b * Math.PI), Math.cos(a) * Math.sin(b * Math.PI));
    const p = n.clone().multiplyScalar(0.42).add(new THREE.Vector3(0, 0, -0.3));
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), n);
    const e = new THREE.Euler().setFromQuaternion(q);
    k.add(new THREE.ConeGeometry(0.025, 0.1 + r() * 0.06, 6), bone, [p.x, p.y, p.z], [e.x, e.y, e.z]);
  }
  k.add(new THREE.SphereGeometry(0.03, 10, 8), glowD('hermitEmber', 0xffa040, 1.6), [0.05, 0.02, 0.11]);
  return k.build();
}

const BUILDERS: Record<string, () => THREE.Group> = {
  sucata, painel, destroco,
  concha_ermitao: concha,
  tanque_o2: () => tank('tanque_o2'),
  tanque_o2_reforcado: () => tank('tanque_o2_reforcado'),
  tanque_o2_criogenico: () => tank('tanque_o2_criogenico'),
};
const cache = new Map<string, THREE.Group>();

/** Modelo detalhado do item (cópia), ou null se o item não tem um. */
export function detailedItem(id: string): THREE.Group | null {
  const b = BUILDERS[id];
  if (!b) return null;
  let src = cache.get(id);
  if (!src) cache.set(id, (src = b()));
  return src.clone(true);
}
