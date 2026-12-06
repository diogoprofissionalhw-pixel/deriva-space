import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Tanque de algas: o modelo do artefato "Tanque de algas" do jogador (estrutura preta
 * com grade, vidros, água esverdeada, algas que balançam, bolhas, LEDs roxos e um
 * filtro do lado com mangueiras). Medidas do modelo em metros: 1 m de largura, 1,87 m
 * de altura e 0,44 m de fundo; a frente (vidro) é +z e o filtro fica do lado +x.
 *
 * No jogo: sem luzes pontuais (o brilho vem de materiais emissivos, dos feixes e das
 * cáusticas), as peças paradas são juntadas por material e montadas uma vez só para
 * todos os tanques, e luzes, bomba e bolhas seguem a energia do módulo (`efficiency`).
 */
const W = 1.0, H = 1.865, D = 0.44;
const FLOOR = 0.272, LEVEL = 1.72;
const IZ0 = -0.18, IZ1 = 0.15, IZM = (IZ0 + IZ1) / 2;
const GY = (0.27 + 1.785) / 2, GH = 1.515; // vão dos vidros
const NB = 110; // bolhas por tanque
const NPT = 220; // partículas em suspensão
const LED_X = [-0.3, 0, 0.3];
const LED_COR = [0xb07cff, 0x7fb2ff, 0xb07cff];
const SRCS: [number, number][] = [[-0.26, 0.05], [0.04, -0.09], [0.29, 0.03], [-0.05, 0.08]];

function seeded(s: number) {
  return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const cvs = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const tex = (c: HTMLCanvasElement, srgb: boolean, rep = 0) => {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (rep) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep, rep); }
  return t;
};
const rb = (w: number, h: number, d: number, r: number) => new RoundedBoxGeometry(w, h, d, 2, Math.min(r, Math.min(w, h, d) / 2 - 0.0005));

/** Junta peças por material (só posição, normal e uv). */
class Batch {
  readonly parts = new Map<string, THREE.BufferGeometry[]>();
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();
  add(key: string, geo: THREE.BufferGeometry, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
    this.q.setFromEuler(this.e.set(rx, ry, rz));
    return this.put(key, geo, new THREE.Vector3(x, y, z), this.q, new THREE.Vector3(sx, sy, sz));
  }
  put(key: string, geo: THREE.BufferGeometry, p: THREE.Vector3, q: THREE.Quaternion, s = new THREE.Vector3(1, 1, 1)) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    geo.dispose();
    g.applyMatrix4(this.m.compose(p, q, s));
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
    g.clearGroups();
    let arr = this.parts.get(key);
    if (!arr) this.parts.set(key, (arr = []));
    arr.push(g);
  }
  merged(key: string) {
    const g = mergeGeometries(this.parts.get(key)!)!;
    g.computeBoundingSphere();
    return g;
  }
}

interface Kit {
  stat: { geo: THREE.BufferGeometry; mat: THREE.Material; inner: boolean }[];
  glass: THREE.BufferGeometry[];
  glassMat: THREE.Material;
  kelp: THREE.BufferGeometry[];
  kelpMaps: THREE.Texture[];
  water: THREE.BufferGeometry;
  surf: THREE.BufferGeometry;
  surfBase: Float32Array;
  surfMat: THREE.Material;
  lines: THREE.BufferGeometry;
  lineMat: THREE.Material;
  caus: THREE.BufferGeometry;
  causTex: THREE.Texture[];
  led: THREE.BufferGeometry[];
  rays: THREE.BufferGeometry[];
  rayTex: THREE.Texture;
  strip: THREE.BufferGeometry;
  red: THREE.BufferGeometry;
  bubble: THREE.BufferGeometry;
  bubbleMat: THREE.Material;
  pts: THREE.BufferGeometry;
  ptPos: Float32Array;
  ptPh: Float32Array;
  ptMat: THREE.Material;
  uT: { value: number };
  lastT: number;
}

let KIT: Kit | null = null;

function noiseCanvas(rnd: () => number, size: number, cell: number, oct: number) {
  const c = cvs(size, size), g = c.getContext('2d')!, img = g.createImageData(size, size), d = img.data;
  const acc = new Float32Array(size * size);
  let amp = 1, tot = 0, n = Math.max(2, Math.round(size / cell));
  for (let o = 0; o < oct; o++) {
    const grid = new Float32Array(n * n);
    for (let i = 0; i < n * n; i++) grid[i] = rnd();
    for (let y = 0; y < size; y++) {
      const gy = (y / size) * n, y0 = Math.floor(gy), fy = gy - y0, sy = fy * fy * (3 - 2 * fy), ya = (y0 % n) * n, yb = ((y0 + 1) % n) * n;
      for (let x = 0; x < size; x++) {
        const gx = (x / size) * n, x0 = Math.floor(gx), fx = gx - x0, sx = fx * fx * (3 - 2 * fx), xa = x0 % n, xb = (x0 + 1) % n;
        const top = grid[ya + xa] + (grid[ya + xb] - grid[ya + xa]) * sx;
        const bot = grid[yb + xa] + (grid[yb + xb] - grid[yb + xa]) * sx;
        acc[y * size + x] += amp * (top + (bot - top) * sy);
      }
    }
    tot += amp; amp *= 0.5; n *= 2;
  }
  for (let i = 0; i < size * size; i++) { const v = Math.round((acc[i] / tot) * 255); d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v; d[i * 4 + 3] = 255; }
  g.putImageData(img, 0, 0);
  return c;
}

function dots(rnd: () => number, g: CanvasRenderingContext2D, n: number, cols: string[], rMin: number, rMax: number, w: number, h: number) {
  for (let i = 0; i < n; i++) { g.fillStyle = cols[Math.floor(rnd() * cols.length)]; g.beginPath(); g.arc(rnd() * w, rnd() * h, rMin + rnd() * (rMax - rMin), 0, 6.283); g.fill(); }
}

function kelpCanvas(rnd: () => number, kind: 'kelp' | 'grass' | 'frond', c1: string, c2: string) {
  const Wc = 64, Hc = 512, c = cvs(Wc, Hc), g = c.getContext('2d')!;
  const half = (y: number) => {
    const t = 1 - y / Hc;
    let w: number;
    if (kind === 'grass') w = 11 * (1 - t * 0.8);
    else if (kind === 'frond') w = 28 * Math.pow(Math.sin(Math.PI * Math.min(0.98, t * 1.02 + 0.02)), 0.6) * (0.7 + 0.3 * Math.abs(Math.sin(y * 0.16)));
    else w = 29 * Math.pow(Math.sin(Math.PI * Math.min(0.98, t + 0.03)), 0.5) + Math.sin(y * 0.09) * 2.5;
    return Math.max(1.5, w);
  };
  const grd = g.createLinearGradient(0, Hc, 0, 0); grd.addColorStop(0, c1); grd.addColorStop(1, c2);
  g.fillStyle = grd; g.beginPath(); g.moveTo(32, Hc);
  for (let y = Hc; y >= 0; y -= 4) g.lineTo(32 - half(y), y);
  for (let y = 0; y <= Hc; y += 4) g.lineTo(32 + half(y), y);
  g.closePath(); g.fill();
  g.globalCompositeOperation = 'source-atop';
  g.strokeStyle = 'rgba(215,245,170,0.4)'; g.lineWidth = 2; g.beginPath(); g.moveTo(32, Hc); g.lineTo(32, 0); g.stroke();
  for (let y = Hc; y > 0; y -= 14) { g.strokeStyle = 'rgba(15,45,18,0.28)'; g.lineWidth = 1; g.beginPath(); g.moveTo(32, y); g.lineTo(3, y - 16); g.moveTo(32, y); g.lineTo(61, y - 16); g.stroke(); }
  for (let i = 0; i < 60; i++) { g.fillStyle = rnd() < 0.5 ? 'rgba(20,50,20,0.25)' : 'rgba(190,230,140,0.2)'; g.beginPath(); g.arc(rnd() * Wc, rnd() * Hc, 1 + rnd() * 3, 0, 6.283); g.fill(); }
  return tex(c, true);
}

/** Monta (uma vez) as geometrias, texturas e materiais em comum de todos os tanques. */
function kit(): Kit {
  if (KIT) return KIT;
  const rnd = seeded(41);
  const std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(o);
  // estrutura preta (a cor escolhida no modelo); pouco metal, para não ficar chapada sem reflexo
  const M: Record<string, THREE.Material> = {
    frame: std({ color: 0x1b1e22, roughness: 0.45, metalness: 0.35 }),
    panel: std({ color: 0x272b31, roughness: 0.45, metalness: 0.35 }),
    frameD: std({ color: 0x0e0f12, roughness: 0.5, metalness: 0.35 }),
    slot: std({ color: 0x2a3038, roughness: 0.7, metalness: 0.2 }),
    hose: std({ color: 0x38434e, roughness: 0.45, metalness: 0.2 }),
    cable: std({ color: 0x2e8b4a, roughness: 0.38, metalness: 0 }),
    can: std({ color: 0x4c5c6c, roughness: 0.32, metalness: 0.5 }),
    box: std({ color: 0x6e7a86, roughness: 0.5, metalness: 0.3 }),
    wall: std({ color: 0x2c4537, roughness: 0.92 }),
    moss: std({ color: 0x3e6e33, roughness: 0.95 }),
  };
  const nz = noiseCanvas(rnd, 256, 64, 5);
  const B = new Batch();

  // ---------- estrutura ----------
  for (const [qx, qz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) B.add('frame', rb(0.08, H, 0.08, 0.022), qx * (W / 2 - 0.04), H / 2, qz * (D / 2 - 0.04));
  B.add('frame', rb(W, 0.08, D, 0.025), 0, H - 0.04, 0);
  B.add('frameD', rb(W - 0.06, 0.012, D - 0.06, 0.005), 0, H + 0.004, 0);
  B.add('frame', rb(W, 0.27, D, 0.025), 0, 0.135, 0);
  for (const x of [-0.3, 0, 0.3]) B.add('panel', rb(0.26, 0.08, 0.012, 0.004), x, 0.17, D / 2 + 0.004);
  for (const y of [0.4525, 0.9275, 1.4925]) {
    B.add('frame', rb(W - 0.08, 0.045, 0.06, 0.012), 0, y, D / 2 - 0.03);
    B.add('frame', rb(W - 0.08, 0.045, 0.06, 0.012), 0, y, -D / 2 + 0.03);
    for (const s of [-1, 1]) B.add('frame', rb(0.06, 0.045, D - 0.08, 0.012), s * (W / 2 - 0.03), y, 0);
  }
  for (const x of [-0.1575, 0.1575]) B.add('frame', rb(0.045, 1.785 - 0.27, 0.06, 0.012), x, GY, D / 2 - 0.03);
  // costas: chapa com painéis em relevo e diagonais
  B.add('frame', rb(W - 0.08, GH, 0.03, 0.01), 0, GY, -D / 2 + 0.02);
  const rowsB = [[0.27, 0.43], [0.475, 0.905], [0.95, 1.47], [1.515, 1.785]];
  const colsB = [[-0.42, -0.18], [-0.135, 0.135], [0.18, 0.42]];
  rowsB.forEach((r, ri) => colsB.forEach((c, ci) => {
    const w = c[1] - c[0], h = r[1] - r[0], cx = (c[0] + c[1]) / 2, cy = (r[0] + r[1]) / 2;
    B.add('panel', rb(w - 0.03, h - 0.03, 0.012, 0.006), cx, cy, -D / 2 - 0.004);
    if ((ri === 0 || ri === 3) && ci !== 1) {
      const len = Math.hypot(w - 0.04, h - 0.04), ang = Math.atan2(h - 0.04, w - 0.04) * (ci === 0 ? 1 : -1) * (ri === 3 ? 1 : -1);
      B.add('frameD', rb(len, 0.018, 0.016, 0.006), cx, cy, -D / 2 - 0.012, 0, 0, ang);
    }
    if (ri === 1 && ci === 1) B.add('frameD', rb(w - 0.08, h * 0.45, 0.016, 0.008), cx, cy, -D / 2 - 0.012);
  }));
  // suportes dos LEDs no teto
  for (const x of LED_X) B.add('frameD', rb(0.2, 0.03, 0.08, 0.01), x, 1.79, -0.02);

  // ---------- interior ----------
  B.add('wall', new THREE.PlaneGeometry(W - 0.08, GH), 0, GY, IZ0 - 0.004);
  const grav = cvs(512, 512), gg = grav.getContext('2d')!;
  gg.fillStyle = '#4A4A3A'; gg.fillRect(0, 0, 512, 512);
  gg.globalCompositeOperation = 'multiply'; gg.globalAlpha = 0.5; gg.drawImage(nz, 0, 0, 512, 512);
  gg.globalAlpha = 1; gg.globalCompositeOperation = 'source-over';
  dots(rnd, gg, 9000, ['#6B6A55', '#2E2F27', '#7D7660', '#3D4A36', '#585747'], 1, 4, 512, 512);
  M.gravel = std({ map: tex(grav, true), roughness: 0.95 });
  B.add('gravel', new THREE.PlaneGeometry(W - 0.08, IZ1 - IZ0 + 0.02), 0, FLOOR, IZM, -Math.PI / 2);
  // pedras com musgo
  const rockC = cvs(256, 256), rg = rockC.getContext('2d')!;
  rg.fillStyle = '#7A7A6A'; rg.fillRect(0, 0, 256, 256);
  rg.globalCompositeOperation = 'multiply'; rg.globalAlpha = 0.6; rg.drawImage(nz, 0, 0);
  rg.globalAlpha = 1; rg.globalCompositeOperation = 'source-over';
  for (let i = 0; i < 40; i++) { rg.fillStyle = `rgba(70,120,50,${(0.3 + rnd() * 0.5).toFixed(2)})`; rg.beginPath(); rg.ellipse(rnd() * 256, rnd() * 128, 8 + rnd() * 30, 6 + rnd() * 20, rnd() * 3, 0, 6.283); rg.fill(); }
  dots(rnd, rg, 1500, ['rgba(30,30,24,0.5)', 'rgba(200,200,180,0.4)'], 0.5, 1.6, 256, 256);
  M.rock = std({ map: tex(rockC, true), roughness: 0.85 });
  const rockGeo = () => {
    const g = new THREE.SphereGeometry(1, 20, 14), p = g.attributes.position, v = new THREE.Vector3();
    const waves: [THREE.Vector3, number, number][] = [];
    for (let i = 0; i < 5; i++) waves.push([new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize().multiplyScalar(1.5 + rnd() * 3), rnd() * 6, 0.05 + rnd() * 0.08]);
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); let d = 1; for (const w of waves) d += w[2] * Math.sin(v.dot(w[0]) + w[1]); p.setXYZ(i, v.x * d, v.y * d * 0.72, v.z * d); }
    g.computeVertexNormals();
    return g;
  };
  [[-0.3, 0.02, 0.13], [-0.13, -0.09, 0.1], [0.3, -0.07, 0.12], [0.1, 0.07, 0.07], [-0.36, -0.1, 0.085], [0.37, 0.08, 0.06], [0.0, -0.12, 0.09], [-0.22, 0.09, 0.06]].forEach((q, i) => {
    B.add('rock', rockGeo(), q[0], FLOOR + q[2] * 0.5 + (i === 4 ? 0.12 : 0), q[1], 0, rnd() * 6, 0, q[2], q[2], Math.min(q[2], 0.14));
  });
  for (let i = 0; i < 16; i++) {
    const g = new THREE.IcosahedronGeometry(1, 2), p = g.attributes.position, v = new THREE.Vector3();
    for (let k = 0; k < p.count; k++) { v.fromBufferAttribute(p, k); const d = 0.85 + 0.3 * Math.abs(Math.sin(v.x * 9 + v.y * 7) * Math.sin(v.z * 8)); p.setXYZ(k, v.x * d, v.y * d * 0.7, v.z * d); }
    g.computeVertexNormals();
    const r = 0.025 + rnd() * 0.05;
    B.add('moss', g, -0.4 + rnd() * 0.8, FLOOR + r * 0.4, IZ0 + 0.03 + rnd() * (IZ1 - IZ0 - 0.06), 0, 0, 0, r, r, r);
  }
  // saídas das bolhas
  for (const [x, z] of SRCS) B.add('slot', new THREE.CylinderGeometry(0.022, 0.026, 0.02, 14), x, FLOOR + 0.01, z);

  // ---------- filtro do lado (+x) ----------
  const E = W / 2;
  B.add('frameD', rb(0.02, 0.95, 0.24, 0.008), E + 0.01, 1.0, 0);
  const prof: THREE.Vector2[] = [];
  for (let i = 0; i <= 24; i++) { const t = i / 24, a = t * Math.PI, y = -Math.cos(a) * 0.19; const r = t < 0.2 || t > 0.8 ? 0.075 * Math.sin(Math.min(t, 1 - t) / 0.2 * Math.PI / 2) : 0.075; prof.push(new THREE.Vector2(Math.max(0.001, r), y)); }
  B.add('can', new THREE.LatheGeometry(prof, 32), E + 0.105, 1.12, 0);
  for (const y of [-0.1, 0.1]) B.add('hose', new THREE.TorusGeometry(0.078, 0.008, 8, 32), E + 0.105, 1.12 + y, 0, Math.PI / 2);
  B.add('frameD', new THREE.CylinderGeometry(0.035, 0.035, 0.03, 18), E + 0.105, 1.325, 0);
  B.add('frameD', new THREE.CylinderGeometry(0.03, 0.03, 0.03, 18), E + 0.105, 0.915, 0);
  for (const z of [-0.06, 0.06]) B.add('frameD', rb(0.09, 0.03, 0.02, 0.006), E + 0.06, 1.12, z * 1.2);
  const lab = cvs(128, 192), lg = lab.getContext('2d')!;
  lg.fillStyle = '#3E4E60'; lg.fillRect(0, 0, 128, 192);
  lg.fillStyle = 'rgba(220,230,240,0.85)'; lg.font = '600 16px Arial, sans-serif'; lg.textAlign = 'center'; lg.fillText('FILTRO', 64, 36);
  lg.font = 'bold 96px Arial, sans-serif'; lg.fillText('7', 64, 140);
  lg.fillStyle = 'rgba(220,230,240,0.4)'; lg.fillRect(24, 160, 80, 3);
  M.label = std({ map: tex(lab, true), roughness: 0.5, metalness: 0.2 });
  B.add('label', new THREE.PlaneGeometry(0.075, 0.11), E + 0.105 + 0.0765, 1.12, 0, 0, Math.PI / 2);
  const Z = new THREE.Vector3(0, 0, 1), ONE = new THREE.Vector3(1, 1, 1);
  const hose = (pts: number[][], r = 0.014) => {
    const c = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(E + p[0], p[1], p[2])));
    B.add('cable', new THREE.TubeGeometry(c, 40, r, 8, false));
    for (const t of [0, 1]) B.put('frameD', new THREE.TorusGeometry(r + 0.004, 0.004, 6, 16), c.getPoint(t), new THREE.Quaternion().setFromUnitVectors(Z, c.getTangent(t)), ONE);
  };
  hose([[0.1, 1.33, 0.02], [0.12, 1.48, 0.06], [0.09, 1.68, 0.09], [0.02, 1.8, 0.08], [-0.005, 1.82, 0.08]]);
  hose([[0.11, 1.33, -0.02], [0.19, 1.46, -0.07], [0.17, 1.64, -0.04], [0.06, 1.73, -0.07], [0.0, 1.75, -0.1]]);
  hose([[0.1, 0.91, 0.02], [0.14, 0.78, 0.06], [0.1, 0.6, 0.08], [0.08, 0.46, 0.075]]);
  hose([[0.11, 0.91, -0.02], [0.05, 0.78, -0.08], [0.1, 0.6, -0.1], [0.075, 0.47, -0.08]]);
  hose([[0.02, 1.2, 0.16], [0.11, 1.05, 0.17], [0.13, 0.86, 0.13], [0.06, 0.72, 0.16], [0.0, 0.66, 0.16]], 0.011);
  B.add('box', rb(0.1, 0.17, 0.11, 0.012), E + 0.065, 0.37, 0.075);
  for (let i = 0; i < 5; i++) B.add('slot', rb(0.004, 0.012, 0.07, 0.002), E + 0.116, 0.32 + i * 0.022, 0.075);
  B.add('box', rb(0.1, 0.19, 0.12, 0.012), E + 0.065, 0.38, -0.08);
  B.add('slot', rb(0.006, 0.05, 0.07, 0.003), E + 0.117, 0.43, -0.08);

  const INNER = new Set(['wall', 'gravel', 'rock', 'moss']);
  const stat = [...B.parts.keys()].map((k) => ({ geo: B.merged(k), mat: M[k], inner: INNER.has(k) }));

  // ---------- vidros ----------
  const glassMat = new THREE.MeshPhysicalMaterial({ color: 0xeaf6ff, roughness: 0.04, metalness: 0, transparent: true, opacity: 0.13, clearcoat: 1, clearcoatRoughness: 0.03, depthWrite: false, side: THREE.DoubleSide });
  const gf = new THREE.PlaneGeometry(W - 0.08, GH); gf.translate(0, GY, D / 2 - 0.065);
  const glass = [gf];
  for (const s of [-1, 1]) { const g = new THREE.PlaneGeometry(D - 0.08, GH); g.rotateY(s * Math.PI / 2); g.translate(s * (W / 2 - 0.035), GY, 0); glass.push(g); }

  // ---------- algas (4 tipos, cada tipo juntado numa malha; aRoot = pé da alga) ----------
  const kelpMaps = [
    kelpCanvas(rnd, 'kelp', '#1E4A24', '#7DB24A'),
    kelpCanvas(rnd, 'grass', '#24502A', '#8DC45C'),
    kelpCanvas(rnd, 'frond', '#2A5A2C', '#62A242'),
    kelpCanvas(rnd, 'kelp', '#163A1C', '#4F8C3A'),
  ];
  const kelpParts: THREE.BufferGeometry[][] = [[], [], [], []];
  for (let i = 0; i < 52; i++) {
    const kind = Math.floor(rnd() * 4);
    const h0 = kind === 1 ? 0.25 + rnd() * 0.55 : 0.45 + rnd() * 0.95;
    const w = kind === 1 ? 0.025 + rnd() * 0.02 : 0.05 + rnd() * 0.06;
    const z = IZ0 + 0.03 + rnd() * (IZ1 - IZ0 - 0.07);
    const h = Math.min(h0, LEVEL - FLOOR - 0.06), tw = (rnd() - 0.5) * 3, bend = (rnd() - 0.5) * 0.06;
    const g = new THREE.PlaneGeometry(w, h, 1, 18); g.translate(0, h / 2, 0);
    const p = g.attributes.position;
    for (let k = 0; k < p.count; k++) { const x = p.getX(k), y = p.getY(k), t = y / h, a = tw * t; p.setXYZ(k, x * Math.cos(a), y, x * Math.sin(a) + bend * t * t); }
    g.computeVertexNormals();
    const x = -0.4 + rnd() * 0.8, y = FLOOR - 0.01;
    g.rotateY(rnd() * Math.PI); g.translate(x, y, z);
    const root = new Float32Array(p.count * 3);
    for (let k = 0; k < p.count; k++) { root[k * 3] = x; root[k * 3 + 1] = y; root[k * 3 + 2] = z; }
    g.setAttribute('aRoot', new THREE.BufferAttribute(root, 3));
    kelpParts[kind].push(g);
  }
  const kelp = kelpParts.map((parts) => { const g = mergeGeometries(parts)!; g.computeBoundingSphere(); return g; });

  // ---------- água, superfície e linha d'água ----------
  const water = new THREE.BoxGeometry(0.9, LEVEL - FLOOR, IZ1 - IZ0); water.translate(0, (LEVEL + FLOOR) / 2, IZM);
  const surf = new THREE.PlaneGeometry(0.9, IZ1 - IZ0, 40, 14); surf.rotateX(-Math.PI / 2); surf.translate(0, LEVEL, IZM);
  const surfBase = Float32Array.from(surf.attributes.position.array as Float32Array);
  const surfMat = new THREE.MeshStandardMaterial({ color: 0xa6ebcc, roughness: 0.05, transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false, emissive: 0x2b7a5a, emissiveIntensity: 0.5 });
  const lineParts = [new THREE.PlaneGeometry(0.88, 0.007).translate(0, LEVEL, IZ1 + 0.001)];
  for (const s of [-1, 1]) lineParts.push(new THREE.PlaneGeometry(IZ1 - IZ0, 0.007).rotateY(s * Math.PI / 2).translate(s * 0.451, LEVEL, IZM));
  const lines = mergeGeometries(lineParts)!;
  const lineMat = new THREE.MeshBasicMaterial({ color: 0xd8fff0, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });

  // ---------- cáusticas (no fundo e no chão) ----------
  const S = 256, cc = cvs(S, S), cg = cc.getContext('2d')!, img = cg.createImageData(S, S), d = img.data;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = (x / S) * Math.PI * 2, v = (y / S) * Math.PI * 2;
    const a = Math.sin(u * 3 + Math.sin(v * 2) * 1.5) + Math.sin(v * 4 + Math.sin(u * 3) * 1.2) + Math.sin((u + v) * 2 + Math.sin(u * 5 - v) * 0.8);
    const k = Math.round(Math.pow(1 - Math.min(1, Math.abs(a) / 1.1), 5) * 255), i = (y * S + x) * 4;
    d[i] = d[i + 1] = d[i + 2] = k; d[i + 3] = 255;
  }
  cg.putImageData(img, 0, 0);
  const caus = mergeGeometries([
    new THREE.PlaneGeometry(W - 0.08, LEVEL - FLOOR).translate(0, (LEVEL + FLOOR) / 2, IZ0 - 0.001),
    new THREE.PlaneGeometry(W - 0.08, IZ1 - IZ0).rotateX(-Math.PI / 2).translate(0, FLOOR + 0.002, IZM),
  ])!;

  // ---------- LEDs, feixes, faixa de status e botão da bomba ----------
  const led = LED_X.map((x) => rb(0.16, 0.012, 0.05, 0.005).translate(x, 1.772, -0.02));
  const rays = LED_X.map((x, i) => { const g = new THREE.CylinderGeometry(0.06, i === 1 ? 0.2 : 0.14, 1.3, 20, 1, true); g.scale(1, 1, 0.6); g.translate(x, 1.765 - 0.65, -0.02); return g; });
  const rc = cvs(8, 128), rcg = rc.getContext('2d')!, rgr = rcg.createLinearGradient(0, 0, 0, 128);
  rgr.addColorStop(0, '#ffffff'); rgr.addColorStop(1, '#000000'); rcg.fillStyle = rgr; rcg.fillRect(0, 0, 8, 128);
  const strip = rb(0.72, 0.022, 0.01, 0.004).translate(0, 0.05, D / 2 + 0.003);
  const red = new THREE.CylinderGeometry(0.014, 0.014, 0.008, 16).rotateZ(Math.PI / 2).translate(E + 0.118, 0.35, -0.08);

  // ---------- bolhas e partículas ----------
  const bubble = new THREE.SphereGeometry(1, 8, 6);
  const bubbleMat = new THREE.MeshStandardMaterial({ color: 0xeffff8, roughness: 0, transparent: true, opacity: 0.55, emissive: 0x9fe8c8, emissiveIntensity: 0.35, depthWrite: false });
  const ptPos = new Float32Array(NPT * 3), ptPh = new Float32Array(NPT);
  for (let i = 0; i < NPT; i++) { ptPos[i * 3] = -0.43 + rnd() * 0.86; ptPos[i * 3 + 1] = FLOOR + rnd() * (LEVEL - FLOOR); ptPos[i * 3 + 2] = IZ0 + rnd() * (IZ1 - IZ0); ptPh[i] = rnd() * 6.28; }
  const pts = new THREE.BufferGeometry(); pts.setAttribute('position', new THREE.BufferAttribute(ptPos, 3));
  pts.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, (LEVEL + FLOOR) / 2, IZM), 0.9);
  const ptMat = new THREE.PointsMaterial({ color: 0xd8f5c8, size: 0.007, transparent: true, opacity: 0.55, depthWrite: false });

  KIT = {
    stat, glass, glassMat, kelp, kelpMaps, water, surf, surfBase, surfMat, lines, lineMat, caus,
    causTex: [tex(cc, false, 2), tex(cc, false, 3)], led, rays, rayTex: new THREE.CanvasTexture(rc), strip, red,
    bubble, bubbleMat, pts, ptPos, ptPh, ptMat, uT: { value: 0 }, lastT: -1,
  };
  return KIT;
}

/** Partes animadas que todos os tanques dividem (água, partículas, cáusticas): uma vez por quadro. */
function animateShared(k: Kit, t: number) {
  if (k.lastT === t) return;
  const dt = k.lastT < 0 ? 0 : Math.min(0.05, Math.max(0, t - k.lastT));
  k.lastT = t;
  k.uT.value = t;
  k.causTex[0].offset.set(t * 0.02, t * 0.013);
  k.causTex[1].offset.set(-t * 0.015, t * 0.022);
  const pa = k.surf.attributes.position as THREE.BufferAttribute, b = k.surfBase;
  for (let i = 0; i < pa.count; i++) {
    const x = b[i * 3], z = b[i * 3 + 2] - IZM;
    pa.setY(i, LEVEL + (Math.sin(x * 18 + t * 2.2) * 0.003 + Math.cos(z * 30 + t * 1.7) * 0.002 + Math.sin((x + z) * 40 - t * 3) * 0.0015) * 1.3);
  }
  pa.needsUpdate = true;
  const p = k.ptPos, ph = k.ptPh;
  for (let i = 0; i < NPT; i++) {
    p[i * 3] += Math.sin(t * 0.3 + ph[i]) * 0.006 * dt;
    p[i * 3 + 1] += Math.cos(t * 0.25 + ph[i] * 1.3) * 0.006 * dt;
    p[i * 3 + 2] += Math.sin(t * 0.2 + ph[i] * 0.7) * 0.003 * dt;
  }
  k.pts.attributes.position.needsUpdate = true;
}

/**
 * Monta o tanque de algas em `g` (base em `baseY`, em cima do pedestal comum).
 * `glow` (cor do módulo) vira a faixa de status na frente da base.
 */
export function buildAlgaeTank(g: THREE.Group, glow: THREE.MeshStandardMaterial, baseY: number) {
  const k = kit();
  const S = 1.1;
  const root = new THREE.Group();
  root.scale.setScalar(S);
  root.position.set(-0.1 * S, baseY, 0); // tanque + filtro centrados na célula
  g.add(root);
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, inner = false) => {
    const m = new THREE.Mesh(geo, mat);
    if (inner) m.userData.noShadow = true;
    root.add(m);
    return m;
  };
  for (const s of k.stat) add(s.geo, s.mat, s.inner);
  add(k.strip, glow);

  // materiais deste tanque (brilho segue a energia dele)
  const ledMats = LED_COR.map((c) => new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: c, emissiveIntensity: 2.2 }));
  ledMats.forEach((m, i) => add(k.led[i], m));
  const rayMats = LED_COR.map((c) => new THREE.MeshBasicMaterial({ map: k.rayTex, color: c, transparent: true, opacity: 0.09, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  rayMats.forEach((m, i) => add(k.rays[i], m, true));
  const redMat = new THREE.MeshStandardMaterial({ color: 0xe0403a, emissive: 0xff2a20, emissiveIntensity: 1.5 });
  add(k.red, redMat);
  const causMats = [
    new THREE.MeshBasicMaterial({ map: k.causTex[0], color: 0x7fffd0, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false }),
    new THREE.MeshBasicMaterial({ map: k.causTex[1], color: 0x9fd8ff, transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false }),
  ];
  for (const m of causMats) add(k.caus, m, true);
  const uA = { value: 1 };
  const kelpMats = k.kelpMaps.map((map) => {
    const m = new THREE.MeshStandardMaterial({ map, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.6, emissive: 0x1d4a16, emissiveIntensity: 0.5 });
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uT = k.uT; sh.uniforms.uA = uA;
      sh.vertexShader = 'attribute vec3 aRoot;\nuniform float uT;\nuniform float uA;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
  float hh = max(position.y - aRoot.y, 0.0);
  float kk = hh * hh * uA;
  transformed.x += sin(uT * 1.3 + aRoot.x * 7.0 + aRoot.z * 3.0 + hh * 3.0) * 0.05 * kk;
  transformed.z += cos(uT * 1.1 + aRoot.z * 9.0 + aRoot.x * 2.0 + hh * 2.5) * 0.025 * kk;`);
    };
    m.customProgramCacheKey = () => 'tanque-algas-alga';
    return m;
  });
  kelpMats.forEach((m, i) => add(k.kelp[i], m, true));
  const waterMat = new THREE.MeshStandardMaterial({ color: 0x2e8c58, roughness: 0.15, transparent: true, opacity: 0.48, depthWrite: false, emissive: 0x14663a, emissiveIntensity: 0.7 });
  add(k.water, waterMat, true);
  add(k.surf, k.surfMat, true);
  add(k.lines, k.lineMat, true);
  for (const gl of k.glass) add(gl, k.glassMat, true);
  const pts = new THREE.Points(k.pts, k.ptMat);
  root.add(pts);

  // bolhas deste tanque
  const bubbles = new THREE.InstancedMesh(k.bubble, k.bubbleMat, NB);
  bubbles.userData.noShadow = true;
  bubbles.frustumCulled = false;
  root.add(bubbles);
  type Bub = { x: number; y: number; z: number; v: number; r: number; ph: number };
  const B: Bub[] = [];
  const spawn = (b: Bub, anywhere: boolean) => {
    const s0 = SRCS[Math.floor(Math.random() * SRCS.length)];
    b.x = s0[0] + (Math.random() - 0.5) * 0.02; b.z = s0[1] + (Math.random() - 0.5) * 0.02;
    b.y = anywhere ? FLOOR + Math.random() * (LEVEL - FLOOR) : FLOOR + 0.02;
    b.v = 0.14 + Math.random() * 0.22; b.r = 0.003 + Math.random() * 0.009; b.ph = Math.random() * 6.28;
  };
  for (let i = 0; i < NB; i++) { const b = { x: 0, y: 0, z: 0, v: 0, r: 0, ph: 0 }; spawn(b, true); B.push(b); }
  const dmy = new THREE.Object3D();

  let last = -1, lightV = 1, pumpV = 1;
  g.userData.animate = (t: number, eff: number) => {
    animateShared(k, t);
    const dt = last < 0 ? 0 : Math.min(0.05, Math.max(0, t - last));
    last = t;
    const on = eff > 0.05 ? 1 : 0;
    lightV += (on - lightV) * Math.min(1, dt * 5);
    pumpV += (on * (0.5 + 0.5 * eff) - pumpV) * Math.min(1, dt * 2);
    const flick = 0.96 + 0.04 * Math.sin(t * 13) * Math.sin(t * 3.1);
    for (const m of ledMats) m.emissiveIntensity = 0.1 + 2.3 * lightV * flick;
    for (const m of rayMats) m.opacity = 0.09 * lightV;
    waterMat.emissiveIntensity = 0.25 + 0.55 * lightV;
    causMats[0].opacity = 0.35 * lightV; causMats[1].opacity = 0.25 * lightV;
    for (const m of kelpMats) m.emissiveIntensity = 0.15 + 0.45 * lightV;
    uA.value = 0.45 + 0.6 * pumpV;
    redMat.emissiveIntensity = on ? (Math.sin(t * 4) > 0 ? 1.8 : 0.3) : 0.05;
    // bolhas: sobem mais rápido com a bomba ligada; sem energia param de nascer
    for (let i = 0; i < NB; i++) {
      const b = B[i];
      b.y += b.v * dt * (0.6 + 0.6 * pumpV);
      if (b.y > LEVEL - b.r && b.y < 50) { if (on) spawn(b, false); else b.y = 99; }
      if (b.y > 50 && on && Math.random() < 0.02) spawn(b, false);
      dmy.position.set(b.x + Math.sin(t * 4 + b.ph) * 0.006, b.y, b.z + Math.cos(t * 3 + b.ph) * 0.004);
      dmy.scale.setScalar(b.y > 50 ? 0.00001 : b.r);
      dmy.updateMatrix();
      bubbles.setMatrixAt(i, dmy.matrix);
    }
    bubbles.instanceMatrix.needsUpdate = true;
  };
}
