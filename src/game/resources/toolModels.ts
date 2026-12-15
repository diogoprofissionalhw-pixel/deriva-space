import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

/**
 * Ferramentas com cara de equipamento espacial: casco branco, estrutura grafite,
 * detalhes laranja (como a faixa do traje) e luzes ciano. O mesmo modelo é usado na
 * mão (primeira pessoa), no ícone da barra e na mão do parceiro da dupla.
 *
 * Convenção: o cabo (empunhadura) fica na origem, de pé no eixo +y — é ali que o punho
 * fecha —, e a frente da ferramenta aponta para -z.
 */
export type ToolKind = 'gancho' | 'martelo' | 'adaga' | 'laser' | 'scanner' | 'rede' | 'picareta' | 'sugador' | 'espada' | 'lanca' | 'machado';
export const TOOL_KINDS: ToolKind[] = ['gancho', 'martelo', 'adaga', 'laser', 'scanner', 'rede', 'picareta', 'sugador', 'espada', 'lanca', 'machado'];
/** Armas brancas (golpe com o clique, como a adaga). */
export const BLADES = ['adaga', 'espada', 'lanca', 'machado'] as const;

/** `fill`: quanto o tanque da ferramenta está cheio (0..1; o sugador mostra a terra no vidro); `fillColor`: cor dessa terra. */
export interface ToolState { time: number; dt: number; firing: boolean; hookOut: boolean; fill?: number; fillColor?: number }
export interface ToolModel {
  group: THREE.Group;
  /** De onde sai a corda, o feixe ou a rede. */
  tip: THREE.Object3D;
  /** Só no lançador de gancho: a cabeça que voa (some da mão enquanto está fora). */
  hookHead?: THREE.Group;
  /** Animação das luzes e peças móveis. */
  update(s: ToolState): void;
}

// ---------- materiais ----------
const cache = new Map<string, THREE.Material>();
function shared<T extends THREE.Material>(key: string, make: () => T): T {
  let m = cache.get(key) as T | undefined;
  if (!m) { m = make(); cache.set(key, m); }
  return m;
}
const std = (color: number, metalness: number, roughness: number) => new THREE.MeshStandardMaterial({ color, metalness, roughness });
const SHELL = () => shared('shell', () => std(0xe9eef3, 0.1, 0.42));
const FRAME = () => shared('frame', () => std(0x3b4450, 0.45, 0.45));
const STEEL = () => shared('steel', () => std(0xa9b5c2, 0.4, 0.32));
const RUBBER = () => shared('rubber', () => std(0x20252c, 0, 0.85));
const ORANGE = () => shared('orange', () => std(0xff8c1a, 0.15, 0.5));
const CABLE = () => shared('cable', () => std(0x8fa3b8, 0.3, 0.5));
const GLASS = () => shared('glass', () => new THREE.MeshStandardMaterial({ color: 0xbff6ff, metalness: 0, roughness: 0.1, transparent: true, opacity: 0.35, depthWrite: false }));
/** Luz (emissiva). Com `own`, o material é só deste modelo (para animar). */
const glow = (color: number, intensity: number, own = false) => {
  const make = () => new THREE.MeshStandardMaterial({ color: 0x0b0d10, emissive: color, emissiveIntensity: intensity });
  return own ? make() : shared(`glow-${color}-${intensity}`, make);
};

// ---------- ajudantes de geometria ----------
type V3 = [number, number, number];
function add(parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, p: V3 = [0, 0, 0], r: V3 = [0, 0, 0]) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(...p);
  m.rotation.set(...r);
  parent.add(m);
  return m;
}
const box = (w: number, h: number, d: number, r = 0.012) => new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2 - 1e-4, h / 2 - 1e-4, d / 2 - 1e-4));
const cyl = (rt: number, rb: number, h: number, seg = 16) => new THREE.CylinderGeometry(rt, rb, h, seg);
/** Cilindro deitado ao longo de z (o lado `rt` para a frente, -z). */
const alongZ: V3 = [-Math.PI / 2, 0, 0];

/** Empunhadura emborrachada com frisos e pomo laranja. `tilt` inclina o topo para a frente. */
function grip(g: THREE.Object3D, tilt = 0) {
  const gr = new THREE.Group();
  gr.rotation.x = -tilt;
  add(gr, cyl(0.024, 0.026, 0.17, 16), RUBBER());
  for (let i = 0; i < 4; i++) add(gr, new THREE.TorusGeometry(0.025, 0.0035, 5, 18), FRAME(), [0, -0.055 + i * 0.034, 0], [Math.PI / 2, 0, 0]);
  add(gr, cyl(0.03, 0.026, 0.024, 16), ORANGE(), [0, -0.094, 0]);
  add(gr, cyl(0.02, 0.02, 0.006, 12), glow(0x5eead4, 1.6), [0, -0.107, 0]);
  g.add(gr);
}

/** Gatilho laranja e guarda-mato (ferramentas de pistola). */
function trigger(g: THREE.Object3D) {
  add(g, box(0.014, 0.032, 0.014, 0.005), ORANGE(), [0, 0.064, -0.05], [0.25, 0, 0]);
  add(g, new THREE.TorusGeometry(0.03, 0.005, 5, 14, Math.PI), FRAME(), [0, 0.075, -0.045], [0, Math.PI / 2, Math.PI]);
}

// ---------- cabeça do gancho ----------
/** Garra magnética de três dedos. Base (onde o cabo prende) em y=0, garras para +y. */
export function makeHookHead(): THREE.Group {
  const g = new THREE.Group();
  add(g, new THREE.TorusGeometry(0.011, 0.004, 6, 12), FRAME(), [0, -0.002, 0], [0, 0, 0]);
  add(g, cyl(0.019, 0.024, 0.036, 12), FRAME(), [0, 0.02, 0]);
  add(g, cyl(0.027, 0.027, 0.012, 16), ORANGE(), [0, 0.042, 0]);
  add(g, new THREE.SphereGeometry(0.024, 16, 12), glow(0x5eead4, 2.2), [0, 0.06, 0]);
  add(g, new THREE.TorusGeometry(0.028, 0.007, 8, 20), SHELL(), [0, 0.06, 0], [Math.PI / 2, 0, 0]);
  add(g, new THREE.ConeGeometry(0.016, 0.04, 12), STEEL(), [0, 0.097, 0]);
  for (let i = 0; i < 3; i++) {
    const claw = new THREE.Group();
    claw.rotation.y = (i / 3) * Math.PI * 2;
    // arco que sai da base, abre para fora e fecha para dentro na ponta
    const arc = new THREE.TorusGeometry(0.04, 0.0075, 6, 14, (150 * Math.PI) / 180);
    arc.rotateZ((-70 * Math.PI) / 180);
    arc.translate(0.02, 0.07, 0);
    add(claw, arc, SHELL());
    const a = (80 * Math.PI) / 180;
    add(claw, new THREE.SphereGeometry(0.01, 10, 8), ORANGE(), [0.02 + Math.cos(a) * 0.04, 0.07 + Math.sin(a) * 0.04, 0]);
    add(claw, box(0.016, 0.022, 0.014, 0.005), FRAME(), [0.03, 0.036, 0], [0, 0, -0.5]);
    g.add(claw);
  }
  return g;
}

// ---------- holograma do scanner ----------
let holoTex: THREE.CanvasTexture | null = null;
function hologramTexture() {
  if (holoTex) return holoTex;
  const c = document.createElement('canvas');
  c.width = 256; c.height = 192;
  const x = c.getContext('2d')!;
  x.strokeStyle = 'rgba(94,234,212,0.9)';
  x.fillStyle = 'rgba(94,234,212,0.08)';
  x.lineWidth = 3;
  x.fillRect(6, 6, 244, 180);
  x.strokeRect(6, 6, 244, 180);
  x.lineWidth = 1;
  x.strokeStyle = 'rgba(94,234,212,0.25)';
  for (let i = 1; i < 8; i++) { x.beginPath(); x.moveTo(6 + i * 30.5, 6); x.lineTo(6 + i * 30.5, 186); x.stroke(); }
  for (let i = 1; i < 6; i++) { x.beginPath(); x.moveTo(6, 6 + i * 30); x.lineTo(250, 6 + i * 30); x.stroke(); }
  x.strokeStyle = 'rgba(94,234,212,0.85)';
  x.lineWidth = 2;
  for (const r of [26, 52, 76]) { x.beginPath(); x.arc(96, 96, r, 0, Math.PI * 2); x.stroke(); }
  x.fillStyle = 'rgba(255,176,32,0.95)';
  for (const [bx, by] of [[130, 70], [70, 126], [112, 140]]) { x.beginPath(); x.arc(bx, by, 5, 0, Math.PI * 2); x.fill(); }
  x.fillStyle = 'rgba(94,234,212,0.95)';
  x.font = 'bold 18px monospace';
  x.fillText('SCAN', 186, 40);
  for (let i = 0; i < 5; i++) x.fillRect(186, 58 + i * 18, 20 + ((i * 37) % 40), 8);
  holoTex = new THREE.CanvasTexture(c);
  holoTex.colorSpace = THREE.SRGBColorSpace;
  return holoTex;
}
const additive = (map: THREE.Texture | null, color: number, opacity: number) =>
  new THREE.MeshBasicMaterial({ map, color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });

// ---------- ferramentas ----------
function buildHookLauncher(): ToolModel {
  const g = new THREE.Group();
  grip(g, 0.18);
  trigger(g);
  add(g, box(0.074, 0.084, 0.25, 0.02), SHELL(), [0, 0.125, -0.06]);
  add(g, box(0.064, 0.03, 0.2, 0.01), FRAME(), [0, 0.083, -0.07]);
  add(g, box(0.002, 0.01, 0.13, 0.001), ORANGE(), [-0.0375, 0.112, -0.08]);
  const strip = glow(0x5eead4, 1.2, true);
  add(g, box(0.002, 0.006, 0.1, 0.001), strip, [-0.0375, 0.142, -0.085]);
  // carretel do cabo, aparente do lado esquerdo
  const drum = new THREE.Group();
  drum.position.set(-0.052, 0.13, 0.005);
  g.add(drum);
  add(drum, cyl(0.054, 0.054, 0.012, 28), FRAME(), [0.012, 0, 0], [0, 0, Math.PI / 2]);
  const spool = new THREE.Group();
  drum.add(spool);
  add(spool, cyl(0.045, 0.045, 0.026, 28), CABLE(), [-0.006, 0, 0], [0, 0, Math.PI / 2]);
  for (let i = 0; i < 4; i++) add(spool, box(0.03, 0.006, 0.094, 0.002), FRAME(), [-0.008, 0, 0], [i * Math.PI / 4, 0, 0]);
  add(drum, new THREE.TorusGeometry(0.047, 0.006, 8, 28), SHELL(), [-0.02, 0, 0], [0, Math.PI / 2, 0]);
  add(drum, cyl(0.014, 0.014, 0.036, 16), glow(0x5eead4, 2), [-0.008, 0, 0], [0, 0, Math.PI / 2]);
  // cano e boca
  add(g, cyl(0.028, 0.031, 0.12, 20), FRAME(), [0, 0.13, -0.24], alongZ);
  add(g, cyl(0.033, 0.033, 0.016, 20), ORANGE(), [0, 0.13, -0.205], alongZ);
  const muzzle = add(g, new THREE.TorusGeometry(0.029, 0.006, 8, 24), glow(0x5eead4, 1.8), [0, 0.13, -0.3]);
  // mira
  add(g, box(0.016, 0.02, 0.06, 0.005), FRAME(), [0, 0.176, -0.02]);
  add(g, new THREE.SphereGeometry(0.005, 8, 6), glow(0xff8c1a, 2.5), [0, 0.18, 0.011]);
  const head = makeHookHead();
  head.position.set(0, 0.13, -0.3);
  head.rotation.x = -Math.PI / 2;
  g.add(head);
  return {
    group: g, tip: muzzle, hookHead: head,
    update(s) {
      head.visible = !s.hookOut;
      spool.rotation.x += s.dt * (s.hookOut ? 18 : 0);
      strip.emissiveIntensity = s.hookOut ? 1.5 + Math.sin(s.time * 20) * 0.8 : 1.2;
    },
  };
}

function buildHammer(): ToolModel {
  const g = new THREE.Group();
  grip(g, 0);
  add(g, cyl(0.03, 0.03, 0.022, 16), ORANGE(), [0, 0.096, 0]);
  add(g, cyl(0.017, 0.02, 0.22, 14), FRAME(), [0, 0.215, 0]);
  const strip = glow(0x5eead4, 1.2, true);
  add(g, box(0.005, 0.17, 0.006, 0.002), strip, [-0.018, 0.215, 0]);
  add(g, cyl(0.025, 0.025, 0.028, 16), SHELL(), [0, 0.31, 0]);
  const head = new THREE.Group();
  head.position.y = 0.362;
  g.add(head);
  // corpo sextavado, ao longo de x
  add(head, cyl(0.052, 0.052, 0.13, 6), SHELL(), [-0.012, 0, 0], [Math.PI / 6, 0, Math.PI / 2]);
  add(head, box(0.13, 0.01, 0.05, 0.003), ORANGE(), [-0.012, 0.047, 0]);
  for (let i = 0; i < 3; i++) add(head, box(0.006, 0.012, 0.07, 0.002), FRAME(), [-0.045 + i * 0.033, 0.0, 0.046]);
  // lado da batida: placa de impacto com anel de energia
  add(head, cyl(0.048, 0.052, 0.03, 24), FRAME(), [-0.092, 0, 0], [0, 0, Math.PI / 2]);
  add(head, cyl(0.04, 0.04, 0.008, 24), STEEL(), [-0.11, 0, 0], [0, 0, Math.PI / 2]);
  add(head, new THREE.TorusGeometry(0.043, 0.005, 8, 28), glow(0x5eead4, 2.2), [-0.108, 0, 0], [0, Math.PI / 2, 0]);
  // lado de trás: bloco afunilado laranja
  add(head, cyl(0.046, 0.028, 0.06, 6), ORANGE(), [0.082, 0, 0], [Math.PI / 6, 0, Math.PI / 2]);
  add(head, cyl(0.022, 0.022, 0.014, 12), FRAME(), [0.118, 0, 0], [0, 0, Math.PI / 2]);
  const tip = new THREE.Object3D();
  tip.position.set(-0.11, 0.362, 0);
  g.add(tip);
  return { group: g, tip, update(s) { strip.emissiveIntensity = 1 + Math.sin(s.time * 2.2) * 0.35; } };
}

/**
 * Adaga de expedição: lâmina curta e larga de aço claro com fio de energia ciano,
 * guarda pequena grafite e laranja. A lâmina sobe no eixo +y; o fio fica de frente (-z).
 */
function buildDagger(): ToolModel {
  const g = new THREE.Group();
  grip(g, 0);
  // guarda
  add(g, box(0.048, 0.022, 0.11, 0.007), FRAME(), [0, 0.1, 0]);
  add(g, box(0.052, 0.007, 0.124, 0.003), ORANGE(), [0, 0.111, 0]);
  for (const z of [-0.058, 0.058]) add(g, cyl(0.012, 0.012, 0.03, 10), glow(0x5eead4, 2), [0, 0.1, z], [0, 0, Math.PI / 2]);
  add(g, box(0.018, 0.036, 0.032, 0.004), STEEL(), [0, 0.13, 0]);
  // lâmina curta: perfil em folha, com a ponta levemente curvada
  const shape = new THREE.Shape();
  shape.moveTo(-0.022, 0);
  shape.lineTo(0.022, 0);
  shape.quadraticCurveTo(0.03, 0.14, 0.012, 0.24);
  shape.lineTo(0, 0.28);
  shape.quadraticCurveTo(-0.02, 0.16, -0.022, 0);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.006, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.0035, bevelSegments: 1 });
  geo.translate(0, 0, -0.003);
  geo.rotateY(Math.PI / 2);
  const blade = shared('blade', () => std(0xdbe5ef, 0.8, 0.2));
  add(g, geo, blade, [0, 0.148, 0]);
  // fio de energia (aparece dos dois lados da lâmina)
  const edge = glow(0x5eead4, 1.6, true);
  add(g, box(0.014, 0.19, 0.008, 0.002), edge, [0, 0.15 + 0.11, 0]);
  const tip = new THREE.Object3D();
  tip.position.set(0, 0.44, 0);
  g.add(tip);
  return {
    group: g, tip,
    update(s) { edge.emissiveIntensity = s.firing ? 3.2 : 1.4 + Math.sin(s.time * 2.6) * 0.3; },
  };
}

/** Lâmina de plasma: espada longa de liga com um canal de plasma vazado no meio. */
function buildPlasmaSword(): ToolModel {
  const g = new THREE.Group();
  grip(g, 0);
  // guarda em asa com dois emissores e anel
  add(g, box(0.05, 0.026, 0.17, 0.008), FRAME(), [0, 0.1, 0]);
  for (const z of [-1, 1]) {
    add(g, box(0.03, 0.018, 0.06, 0.006), SHELL(), [0, 0.112, z * 0.1], [z * 0.35, 0, 0]);
    add(g, cyl(0.011, 0.011, 0.03, 10), glow(0x5eead4, 2.2), [0, 0.115, z * 0.13], [0, 0, Math.PI / 2]);
  }
  add(g, new THREE.TorusGeometry(0.026, 0.006, 8, 18), ORANGE(), [0, 0.12, 0], [Math.PI / 2, 0, 0]);
  // lâmina: duas metades (com o vão do plasma entre elas) e a ponta
  const bladeM = shared('plasmaBlade', () => std(0xdde6ef, 0.85, 0.18));
  const half = (side: number) => {
    const sh = new THREE.Shape();
    sh.moveTo(0, 0); sh.lineTo(0.022, 0); sh.lineTo(0.02, 0.5); sh.lineTo(0, 0.56); sh.closePath();
    const geo = new THREE.ExtrudeGeometry(sh, { depth: 0.008, bevelEnabled: true, bevelThickness: 0.003, bevelSize: 0.003, bevelSegments: 1 });
    geo.translate(0.006, 0, -0.004);
    if (side < 0) geo.scale(-1, 1, 1);
    geo.rotateY(Math.PI / 2);
    return geo;
  };
  add(g, half(1), bladeM, [0, 0.13, 0]);
  add(g, half(-1), bladeM, [0, 0.13, 0]);
  const tipGeo = new THREE.ConeGeometry(0.03, 0.12, 4); tipGeo.scale(0.35, 1, 1);
  add(g, tipGeo, bladeM, [0, 0.72, 0], [0, Math.PI / 2, 0]);
  const plasma = glow(0x5eead4, 2.2, true);
  add(g, box(0.008, 0.5, 0.012, 0.003), plasma, [0, 0.4, 0]);
  // aletas do lado (dissipação) e linha laranja
  for (let i = 0; i < 3; i++) add(g, box(0.014, 0.012, 0.03, 0.003), FRAME(), [0, 0.16 + i * 0.03, -0.034]);
  add(g, box(0.003, 0.3, 0.004, 0.001), ORANGE(), [0.008, 0.3, 0.028]);
  const tip = new THREE.Object3D(); tip.position.set(0, 0.78, 0); g.add(tip);
  return { group: g, tip, update(s) { plasma.emissiveIntensity = s.firing ? 4 : 1.9 + Math.sin(s.time * 5) * 0.4; } };
}

/** Lança de valva: haste de liga com ponta de placas de valva (roxa iridescente). */
function buildValveSpear(): ToolModel {
  const g = new THREE.Group();
  grip(g, 0);
  const shaft = shared('spearShaft', () => std(0x6a7480, 0.7, 0.35));
  add(g, cyl(0.016, 0.016, 1.05, 12), shaft, [0, 0.32, 0]);
  add(g, cyl(0.02, 0.016, 0.1, 12), FRAME(), [0, -0.24, 0]);
  add(g, cyl(0.012, 0.02, 0.06, 12), ORANGE(), [0, -0.31, 0]);
  // amarrações
  for (const y of [0.15, 0.62, 0.68]) add(g, new THREE.TorusGeometry(0.018, 0.005, 6, 14), ORANGE(), [0, y, 0], [Math.PI / 2, 0, 0]);
  const valve = shared('valveSpear', () => new THREE.MeshPhysicalMaterial({ color: 0x8a6ad8, metalness: 0.35, roughness: 0.2, iridescence: 1, clearcoat: 0.8 }));
  // ponta em folha com duas placas laterais (farpas)
  const leaf = new THREE.Shape();
  leaf.moveTo(-0.035, 0); leaf.quadraticCurveTo(-0.05, 0.12, 0, 0.26); leaf.quadraticCurveTo(0.05, 0.12, 0.035, 0); leaf.closePath();
  const lg = new THREE.ExtrudeGeometry(leaf, { depth: 0.008, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 2 });
  lg.translate(0, 0, -0.004); lg.rotateY(Math.PI / 2);
  add(g, lg, valve, [0, 0.84, 0]);
  for (const z of [-1, 1]) {
    const b = new THREE.ConeGeometry(0.014, 0.09, 4);
    add(g, b, valve, [0, 0.86, z * 0.04], [z * -0.7, 0, 0]);
  }
  const core = glow(0xd08bff, 2, true);
  add(g, new THREE.SphereGeometry(0.018, 12, 8), core, [0, 0.84, 0]);
  add(g, box(0.004, 0.16, 0.01, 0.002), core, [0, 0.95, 0]);
  const tip = new THREE.Object3D(); tip.position.set(0, 1.1, 0); g.add(tip);
  return { group: g, tip, update(s) { core.emissiveIntensity = s.firing ? 3.5 : 1.6 + Math.sin(s.time * 3) * 0.4; } };
}

/** Machado do Ermitão: cabo curto e lâmina em meia-lua de concha com espinhos de osso. */
function buildHermitAxe(): ToolModel {
  const g = new THREE.Group();
  grip(g, 0);
  const shaft = shared('axeShaft', () => std(0x4a3a30, 0.4, 0.5));
  add(g, cyl(0.02, 0.022, 0.5, 12), shaft, [0, 0.3, 0]);
  for (const y of [0.12, 0.2]) add(g, new THREE.TorusGeometry(0.023, 0.005, 6, 14), FRAME(), [0, y, 0], [Math.PI / 2, 0, 0]);
  const shellM = shared('axeShell', () => new THREE.MeshPhysicalMaterial({ color: 0xc8542a, metalness: 0.1, roughness: 0.4, clearcoat: 0.8 }));
  const bone = shared('axeBone', () => std(0xf0dcb8, 0, 0.55));
  // lâmina em meia-lua (para -z, a frente) e o contrapeso atrás
  const blade = new THREE.Shape();
  blade.moveTo(0, -0.05); blade.quadraticCurveTo(0.12, -0.14, 0.2, -0.1); blade.quadraticCurveTo(0.26, 0.02, 0.2, 0.14);
  blade.quadraticCurveTo(0.12, 0.18, 0, 0.07); blade.closePath();
  const bg = new THREE.ExtrudeGeometry(blade, { depth: 0.016, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.006, bevelSegments: 2 });
  bg.translate(0, 0, -0.008); bg.rotateY(Math.PI / 2);
  add(g, bg, shellM, [0, 0.5, 0]);
  add(g, box(0.05, 0.09, 0.07, 0.015), FRAME(), [0, 0.51, 0]);
  add(g, cyl(0.022, 0.03, 0.08, 8), shellM, [0, 0.51, 0.06], [Math.PI / 2, 0, 0]);
  // fio de osso e espinhos
  for (let i = 0; i < 4; i++) {
    const a = -0.9 + i * 0.6;
    add(g, new THREE.ConeGeometry(0.01, 0.05, 5), bone, [0, 0.52 + Math.sin(a) * 0.12, -0.2 - Math.cos(a) * 0.05], [-Math.PI / 2 + a * 0.5, 0, 0]);
  }
  add(g, new THREE.ConeGeometry(0.012, 0.08, 5), bone, [0, 0.6, 0], [0, 0, 0]);
  const ember = glow(0xffa040, 1.8, true);
  add(g, new THREE.SphereGeometry(0.014, 10, 8), ember, [0.028, 0.51, 0]);
  add(g, new THREE.SphereGeometry(0.014, 10, 8), ember, [-0.028, 0.51, 0]);
  const tip = new THREE.Object3D(); tip.position.set(0, 0.5, -0.22); g.add(tip);
  return { group: g, tip, update(s) { ember.emissiveIntensity = s.firing ? 3.2 : 1.4 + Math.sin(s.time * 2.2) * 0.5; } };
}

function buildLaser(): ToolModel {
  const g = new THREE.Group();
  grip(g, 0.2);
  trigger(g);
  add(g, box(0.07, 0.08, 0.22, 0.02), SHELL(), [0, 0.12, -0.05]);
  add(g, box(0.06, 0.03, 0.17, 0.01), FRAME(), [0, 0.082, -0.06]);
  add(g, box(0.002, 0.012, 0.15, 0.001), ORANGE(), [-0.0355, 0.132, -0.05]);
  // célula de energia (vidro com núcleo verde) em cima, à esquerda
  const cell = glow(0x4dffb0, 1.6, true);
  add(g, cyl(0.009, 0.009, 0.1, 10), cell, [-0.022, 0.168, -0.04], alongZ);
  add(g, cyl(0.017, 0.017, 0.11, 14), GLASS(), [-0.022, 0.168, -0.04], alongZ);
  for (const z of [0.018, -0.098]) add(g, cyl(0.019, 0.019, 0.012, 14), FRAME(), [-0.022, 0.168, z], alongZ);
  // carcaça do cano com aletas de dissipação
  add(g, cyl(0.026, 0.03, 0.1, 18), FRAME(), [0, 0.125, -0.205], alongZ);
  for (let i = 0; i < 4; i++) add(g, cyl(0.038, 0.038, 0.006, 20), STEEL(), [0, 0.125, -0.17 - i * 0.02], alongZ);
  add(g, cyl(0.015, 0.019, 0.06, 14), STEEL(), [0, 0.125, -0.28], alongZ);
  // coroa de foco com três dentes e a ponta que brilha ao cortar
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + Math.PI / 2;
    add(g, box(0.008, 0.008, 0.04, 0.002), FRAME(), [Math.cos(a) * 0.024, 0.125 + Math.sin(a) * 0.024, -0.305]);
  }
  const hot = glow(0xff3060, 0.8, true);
  const tip = add(g, cyl(0.012, 0.012, 0.01, 14), hot, [0, 0.125, -0.312], alongZ);
  add(g, new THREE.SphereGeometry(0.005, 8, 6), glow(0x4dffb0, 2.5), [-0.036, 0.1, 0.03]);
  return {
    group: g, tip,
    update(s) {
      hot.emissiveIntensity = s.firing ? 4 + Math.random() * 2 : 0.8;
      cell.emissiveIntensity = s.firing ? 2 + Math.random() : 1.4 + Math.sin(s.time * 3) * 0.2;
    },
  };
}

function buildScanner(): ToolModel {
  const g = new THREE.Group();
  grip(g, 0.1);
  add(g, box(0.1, 0.075, 0.13, 0.02), SHELL(), [0, 0.125, -0.03]);
  add(g, box(0.104, 0.02, 0.134, 0.006), FRAME(), [0, 0.098, -0.03]);
  add(g, box(0.06, 0.006, 0.002, 0.001), ORANGE(), [0, 0.14, 0.036]);
  // sensor na frente
  add(g, cyl(0.04, 0.03, 0.03, 24), FRAME(), [0, 0.125, -0.108], alongZ);
  const lens = glow(0x5eead4, 1.8, true);
  const tip = add(g, cyl(0.03, 0.03, 0.006, 24), lens, [0, 0.125, -0.124], alongZ);
  add(g, new THREE.TorusGeometry(0.035, 0.004, 6, 24), ORANGE(), [0, 0.125, -0.122]);
  // projetor e holograma virado para o jogador
  add(g, cyl(0.012, 0.017, 0.016, 14), FRAME(), [0, 0.17, -0.02]);
  add(g, cyl(0.009, 0.009, 0.004, 14), glow(0x5eead4, 2.5), [0, 0.179, -0.02]);
  const beam = additive(null, 0x5eead4, 0.1);
  add(g, new THREE.CylinderGeometry(0.08, 0.008, 0.075, 4, 1, true), beam, [0, 0.215, -0.02], [0, Math.PI / 4, 0]);
  const holoMat = additive(hologramTexture(), 0xffffff, 0.85);
  const holo = add(g, new THREE.PlaneGeometry(0.17, 0.125), holoMat, [0, 0.3, -0.02], [-0.12, 0, 0]);
  const sweepMat = additive(null, 0x5eead4, 0.55);
  const sweep = add(holo, new THREE.PlaneGeometry(0.05, 0.003), sweepMat, [-0.025, 0, 0.001]);
  sweep.geometry.translate(0.025, 0, 0);
  return {
    group: g, tip,
    update(s) {
      holoMat.opacity = 0.78 + Math.sin(s.time * 7) * 0.06 + (Math.random() < 0.03 ? -0.3 : 0);
      sweep.rotation.z = -s.time * 2.6;
      lens.emissiveIntensity = 1.5 + Math.sin(s.time * 6) * 0.5;
    },
  };
}

function buildNetLauncher(): ToolModel {
  const g = new THREE.Group();
  grip(g, 0.2);
  trigger(g);
  add(g, box(0.076, 0.085, 0.16, 0.02), SHELL(), [0, 0.125, -0.03]);
  add(g, box(0.066, 0.03, 0.13, 0.01), FRAME(), [0, 0.083, -0.04]);
  // cartucho de redes em cima, com janela violeta
  add(g, cyl(0.026, 0.026, 0.11, 18), FRAME(), [0, 0.186, -0.02], alongZ);
  const charge = glow(0xa78bfa, 1.6, true);
  add(g, box(0.03, 0.008, 0.07, 0.003), charge, [0, 0.211, -0.02]);
  // boca larga com anel de energia e quatro pesos da rede
  add(g, cyl(0.064, 0.048, 0.1, 28), SHELL(), [0, 0.13, -0.15], alongZ);
  add(g, new THREE.TorusGeometry(0.064, 0.006, 8, 28), ORANGE(), [0, 0.13, -0.12]);
  add(g, new THREE.CircleGeometry(0.056, 28), FRAME(), [0, 0.13, -0.199], [0, Math.PI, 0]);
  const ring = glow(0xa78bfa, 1.8, true);
  const tip = add(g, new THREE.TorusGeometry(0.052, 0.007, 8, 28), ring, [0, 0.13, -0.201]);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    add(g, new THREE.SphereGeometry(0.012, 10, 8), glow(0xa78bfa, 2.2), [Math.cos(a) * 0.066, 0.13 + Math.sin(a) * 0.066, -0.205]);
  }
  return {
    group: g, tip,
    update(s) {
      ring.emissiveIntensity = 1.6 + Math.sin(s.time * 4) * 0.5;
      charge.emissiveIntensity = 1.3 + Math.sin(s.time * 2) * 0.4;
    },
  };
}

/**
 * Picareta de expedição: cabo longo grafite, cabeça de aço escuro com bico curvo para a
 * frente (-z) e enxó larga atrás, faixa laranja e fio ciano no cabo.
 */
function buildPickaxe(): ToolModel {
  const g = new THREE.Group();
  grip(g, 0);
  add(g, cyl(0.03, 0.03, 0.022, 16), ORANGE(), [0, 0.096, 0]);
  add(g, cyl(0.016, 0.019, 0.3, 14), FRAME(), [0, 0.255, 0]);
  const strip = glow(0x5eead4, 1.2, true);
  add(g, box(0.005, 0.22, 0.006, 0.002), strip, [-0.017, 0.25, 0]);
  add(g, cyl(0.025, 0.025, 0.03, 16), SHELL(), [0, 0.392, 0]);
  const head = new THREE.Group();
  head.position.y = 0.43;
  g.add(head);
  const metal = shared('pickSteel', () => std(0x8a96a3, 0.75, 0.3));
  // olho da cabeça (onde o cabo entra)
  add(head, box(0.05, 0.064, 0.074, 0.012), SHELL());
  add(head, box(0.054, 0.012, 0.078, 0.004), ORANGE(), [0, 0.026, 0]);
  add(head, cyl(0.02, 0.02, 0.006, 12), FRAME(), [0, 0.034, 0]);
  for (const x of [-0.026, 0.026]) add(head, cyl(0.009, 0.009, 0.006, 10), glow(0x5eead4, 1.8), [x, -0.004, 0], [0, 0, Math.PI / 2]);
  // bico: perfil curvo que desce até a ponta (lado da frente)
  const pick = new THREE.Shape();
  pick.moveTo(0.02, 0.026);
  pick.quadraticCurveTo(0.15, 0.03, 0.25, -0.06);
  pick.lineTo(0.244, -0.07);
  pick.quadraticCurveTo(0.14, -0.006, 0.02, -0.024);
  pick.closePath();
  const pg = new THREE.ExtrudeGeometry(pick, { depth: 0.02, bevelEnabled: true, bevelThickness: 0.007, bevelSize: 0.005, bevelSegments: 1, curveSegments: 12 });
  pg.translate(0, 0, -0.01);
  pg.rotateY(Math.PI / 2);
  add(head, pg, metal);
  // enxó (lado de trás): lâmina larga e curta
  const adze = new THREE.Shape();
  adze.moveTo(0.02, 0.024);
  adze.quadraticCurveTo(0.09, 0.02, 0.14, -0.035);
  adze.lineTo(0.137, -0.05);
  adze.quadraticCurveTo(0.08, -0.014, 0.02, -0.022);
  adze.closePath();
  const ag = new THREE.ExtrudeGeometry(adze, { depth: 0.05, bevelEnabled: true, bevelThickness: 0.005, bevelSize: 0.004, bevelSegments: 1, curveSegments: 10 });
  ag.translate(0, 0, -0.025);
  ag.rotateY(-Math.PI / 2);
  add(head, ag, metal);
  const tip = new THREE.Object3D();
  tip.position.set(0, 0.43 - 0.065, -0.25);
  g.add(tip);
  return { group: g, tip, update(s) { strip.emissiveIntensity = 1 + Math.sin(s.time * 2.2) * 0.35; } };
}

/**
 * Sugador de solo: pistola com motor, tubo comprido e boca larga com hélice e anel
 * âmbar; o tanque de vidro em cima mostra a terra sugada (sobe com `fill`).
 */
function buildSoilVacuum(): ToolModel {
  const g = new THREE.Group();
  grip(g, 0.2);
  trigger(g);
  // motor
  add(g, box(0.082, 0.092, 0.2, 0.022), SHELL(), [0, 0.13, -0.02]);
  add(g, box(0.07, 0.03, 0.16, 0.01), FRAME(), [0, 0.084, -0.03]);
  for (let i = 0; i < 4; i++) add(g, box(0.086, 0.006, 0.012, 0.002), FRAME(), [0, 0.104 + i * 0.016, 0.075]);
  add(g, box(0.086, 0.014, 0.03, 0.004), ORANGE(), [0, 0.13, -0.095]);
  const led = glow(0x5eead4, 2, true);
  add(g, box(0.006, 0.012, 0.024, 0.002), led, [-0.043, 0.15, 0.02]);
  // tanque de vidro de pé com a terra dentro
  const ty = 0.235, th = 0.1;
  add(g, cyl(0.032, 0.032, th, 20), GLASS(), [0, ty, 0.025]);
  for (const y of [ty - th / 2, ty + th / 2]) add(g, cyl(0.036, 0.036, 0.014, 20), FRAME(), [0, y, 0.025]);
  add(g, cyl(0.012, 0.012, 0.02, 10), ORANGE(), [0, ty + th / 2 + 0.014, 0.025]);
  const dirtMat = new THREE.MeshStandardMaterial({ color: 0x7a5c40, roughness: 0.95, metalness: 0 });
  const dirt = add(g, cyl(0.028, 0.028, 1, 18), dirtMat, [0, ty - th / 2, 0.025]);
  // mangueira do tanque até o tubo
  const hose = new THREE.CatmullRomCurve3([new THREE.Vector3(0, ty + th / 2 + 0.02, 0.025), new THREE.Vector3(0, ty + 0.08, -0.06), new THREE.Vector3(0, 0.2, -0.17), new THREE.Vector3(0, 0.15, -0.2)]);
  add(g, new THREE.TubeGeometry(hose, 20, 0.009, 8, false), RUBBER());
  // tubo e boca
  add(g, cyl(0.026, 0.03, 0.15, 18), FRAME(), [0, 0.13, -0.185], alongZ);
  for (const z of [-0.14, -0.2]) add(g, new THREE.TorusGeometry(0.029, 0.005, 6, 18), STEEL(), [0, 0.13, z]);
  const mouthMat = shared('shell2', () => { const m = std(0xe9eef3, 0.1, 0.42); m.side = THREE.DoubleSide; return m; });
  add(g, new THREE.CylinderGeometry(0.075, 0.032, 0.09, 26, 1, true), mouthMat, [0, 0.13, -0.3], alongZ);
  add(g, new THREE.CircleGeometry(0.032, 20), RUBBER(), [0, 0.13, -0.256], [0, Math.PI, 0]);
  const ring = glow(0xffb020, 1.4, true);
  const tip = add(g, new THREE.TorusGeometry(0.073, 0.006, 8, 30), ring, [0, 0.13, -0.346]);
  const fan = new THREE.Group();
  fan.position.set(0, 0.13, -0.27);
  g.add(fan);
  for (let i = 0; i < 4; i++) add(fan, box(0.05, 0.012, 0.004, 0.002), STEEL(), [0, 0, 0], [0, 0.3, (i / 4) * Math.PI]);
  add(fan, cyl(0.01, 0.01, 0.012, 10), ORANGE(), [0, 0, 0], alongZ);
  let spin = 0, color = -1;
  return {
    group: g, tip,
    update(s) {
      if (s.fillColor !== undefined && s.fillColor !== color) { color = s.fillColor; dirtMat.color.setHex(color); }
      spin += s.dt * (s.firing ? 26 : 1.5);
      fan.rotation.z = spin;
      ring.emissiveIntensity = s.firing ? 2.6 + Math.sin(s.time * 30) * 0.6 : 1.1 + Math.sin(s.time * 2) * 0.3;
      const f = Math.max(0, Math.min(1, s.fill ?? 0));
      dirt.visible = f > 0.01;
      dirt.scale.y = Math.max(0.001, f * (th - 0.006));
      dirt.position.y = ty - th / 2 + 0.003 + (f * (th - 0.006)) / 2;
      led.emissive.setHex(f >= 0.999 ? 0xff4040 : f > 0.75 ? 0xffb020 : 0x5eead4);
    },
  };
}

export function buildTool(id: ToolKind): ToolModel {
  switch (id) {
    case 'picareta': return buildPickaxe();
    case 'sugador': return buildSoilVacuum();
    case 'gancho': return buildHookLauncher();
    case 'martelo': return buildHammer();
    case 'adaga': return buildDagger();
    case 'espada': return buildPlasmaSword();
    case 'lanca': return buildValveSpear();
    case 'machado': return buildHermitAxe();
    case 'laser': return buildLaser();
    case 'scanner': return buildScanner();
    case 'rede': return buildNetLauncher();
  }
}

/** Direção de onde a câmera dos ícones olha o item (usada em ui/icons). */
export const ICON_VIEW = new THREE.Vector3(0.55, 0.7, 1).normalize();

/**
 * Pose de vitrine para o ícone: o lado com mais detalhes virado para a câmera dos ícones
 * e o cabo quase na vertical da imagem (girado `roll` rad no plano da tela).
 */
export function toolDisplayModel(id: ToolKind): THREE.Group {
  const t = buildTool(id);
  t.update({ time: 0.4, dt: 0, firing: false, hookOut: false, fill: id === 'sugador' ? 0.55 : 0 });
  const D = ICON_VIEW;
  const Y = new THREE.Vector3(0, 1, 0).addScaledVector(D, -D.y).normalize();
  const X = new THREE.Vector3().crossVectors(Y, D);
  const roll = id === 'martelo' || id === 'picareta' || id === 'machado' ? -0.55 : id === 'adaga' || id === 'espada' || id === 'lanca' ? -0.75 : id === 'scanner' ? 0 : 0.12;
  const up = Y.clone().multiplyScalar(Math.cos(roll)).addScaledVector(X, Math.sin(roll));
  const m = new THREE.Matrix4();
  if (id === 'martelo' || id === 'scanner') {
    // lado +z (aberturas do martelo, holograma do scanner) para a câmera
    m.makeBasis(new THREE.Vector3().crossVectors(up, D), up, D.clone());
  } else {
    // lado esquerdo (-x: carretel, célula de energia) para a câmera
    const negD = D.clone().negate();
    m.makeBasis(negD, up, new THREE.Vector3().crossVectors(negD, up));
  }
  t.group.quaternion.setFromRotationMatrix(m);
  // no ícone (fundo transparente) a luz aditiva quase some: holograma com mistura normal
  t.group.traverse((o) => {
    const mat = (o as THREE.Mesh).material as THREE.MeshBasicMaterial | undefined;
    if (mat && mat.blending === THREE.AdditiveBlending) { mat.blending = THREE.NormalBlending; mat.opacity = Math.min(1, mat.opacity * 2.2); }
  });
  const g = new THREE.Group();
  g.add(t.group);
  return g;
}

/** Ferramenta no tamanho real na mão do avatar (braço caído): abaixada, frente para baixo. */
export function toolInHand(id: ToolKind): THREE.Group {
  const t = buildTool(id);
  t.update({ time: 0.4, dt: 0, firing: false, hookOut: false });
  t.group.rotation.set(Math.PI / 2, id === 'martelo' || id === 'picareta' || (BLADES as readonly string[]).includes(id) ? 0 : Math.PI, 0);
  return t.group;
}
