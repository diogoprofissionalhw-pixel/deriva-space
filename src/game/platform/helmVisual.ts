import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

const CELL = 2.4;
const BASE = -CELL / 2; // o módulo fica apoiado no piso da célula de baixo
const TILT = -0.45; // inclinação do console e da roda

const tex = (c: HTMLCanvasElement, repeat?: [number, number]) => {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); }
  return t;
};
const canvas = (w: number, h: number) => {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return { c, g: c.getContext('2d')! };
};
/** Gerador pseudo-aleatório fixo: a textura é sempre a mesma. */
const rng = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

let steelTex: THREE.Texture | null = null;
/** Aço escovado e riscado, para o pedestal e a base. */
function steelTexture() {
  if (steelTex) return steelTex;
  const { c, g } = canvas(256, 256);
  const r = rng(11);
  g.fillStyle = '#39424d'; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 700; i++) { // fios de escova
    const v = 50 + r() * 40;
    g.fillStyle = `rgba(${v},${v + 6},${v + 14},${0.12 + r() * 0.12})`;
    g.fillRect(r() * 256, r() * 256, 20 + r() * 90, 1);
  }
  for (let i = 0; i < 26; i++) { // riscos
    g.strokeStyle = `rgba(190,200,215,${0.1 + r() * 0.18})`;
    g.lineWidth = 1;
    const x = r() * 256, y = r() * 256, a = r() * Math.PI;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * (10 + r() * 30), y + Math.sin(a) * (10 + r() * 30)); g.stroke();
  }
  for (let i = 0; i < 9; i++) { // manchas de uso
    const x = r() * 256, y = r() * 256, rad = 20 + r() * 40;
    const gr = g.createRadialGradient(x, y, 0, x, y, rad);
    gr.addColorStop(0, 'rgba(10,12,16,0.35)'); gr.addColorStop(1, 'rgba(10,12,16,0)');
    g.fillStyle = gr; g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  return (steelTex = tex(c, [2, 2]));
}

let panelTex: THREE.Texture | null = null;
/** Tampo do console: placas, parafusos, medidores e letreiros. */
function panelTexture() {
  if (panelTex) return panelTex;
  const { c, g } = canvas(512, 280);
  const r = rng(29);
  const grad = g.createLinearGradient(0, 0, 0, 280);
  grad.addColorStop(0, '#46505c'); grad.addColorStop(1, '#2a323c');
  g.fillStyle = grad; g.fillRect(0, 0, 512, 280);
  for (let i = 0; i < 500; i++) { // aço escovado
    g.fillStyle = `rgba(255,255,255,${0.03 + r() * 0.05})`;
    g.fillRect(r() * 512, r() * 280, 30 + r() * 100, 1);
  }
  // emendas das placas
  g.strokeStyle = 'rgba(8,10,14,0.85)'; g.lineWidth = 3;
  g.strokeRect(6, 6, 500, 268);
  g.beginPath(); g.moveTo(170, 6); g.lineTo(170, 274); g.moveTo(342, 6); g.lineTo(342, 274); g.stroke();
  g.strokeStyle = 'rgba(255,255,255,0.12)'; g.lineWidth = 1;
  g.strokeRect(9, 9, 494, 262);
  // parafusos
  const screw = (x: number, y: number) => {
    g.fillStyle = '#1b2027'; g.beginPath(); g.arc(x, y, 5, 0, 7); g.fill();
    g.fillStyle = '#8b97a6'; g.beginPath(); g.arc(x - 0.8, y - 0.8, 3.4, 0, 7); g.fill();
    g.strokeStyle = '#1b2027'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(x - 2.5, y + 1.5); g.lineTo(x + 2.5, y - 1.5); g.stroke();
  };
  for (const x of [20, 170, 342, 492]) for (const y of [20, 260]) screw(x, y);
  // faixas de aviso nas bordas das placas laterais
  g.save(); g.beginPath(); g.rect(16, 232, 146, 16); g.rect(350, 232, 142, 16); g.clip();
  g.fillStyle = '#e0a21c'; g.fillRect(0, 226, 512, 28);
  g.fillStyle = '#15181d';
  for (let x = -30; x < 520; x += 22) { g.beginPath(); g.moveTo(x, 254); g.lineTo(x + 11, 254); g.lineTo(x + 25, 226); g.lineTo(x + 14, 226); g.fill(); }
  g.restore();
  // medidores redondos (placa esquerda)
  const gauge = (x: number, y: number, v: number, col: string) => {
    g.fillStyle = '#0a0d11'; g.beginPath(); g.arc(x, y, 30, 0, 7); g.fill();
    g.strokeStyle = '#8b97a6'; g.lineWidth = 3; g.beginPath(); g.arc(x, y, 30, 0, 7); g.stroke();
    g.strokeStyle = 'rgba(255,255,255,0.25)'; g.lineWidth = 1;
    for (let i = 0; i <= 10; i++) { const a = Math.PI * (0.8 + (i / 10) * 1.4); g.beginPath(); g.moveTo(x + Math.cos(a) * 22, y + Math.sin(a) * 22); g.lineTo(x + Math.cos(a) * 27, y + Math.sin(a) * 27); g.stroke(); }
    g.strokeStyle = col; g.lineWidth = 3; g.beginPath(); g.arc(x, y, 17, Math.PI * 0.8, Math.PI * (0.8 + v * 1.4)); g.stroke();
    const a = Math.PI * (0.8 + v * 1.4);
    g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * 24, y + Math.sin(a) * 24); g.stroke();
    g.fillStyle = col; g.beginPath(); g.arc(x, y, 3, 0, 7); g.fill();
  };
  gauge(62, 80, 0.7, '#35e0ff'); gauge(122, 150, 0.45, '#7dff9a'); gauge(62, 170, 0.25, '#ffb13b');
  // grade de botões (placa direita)
  for (let row = 0; row < 3; row++) for (let col = 0; col < 5; col++) {
    const x = 372 + col * 26, y = 150 + row * 26;
    g.fillStyle = '#12161b'; g.fillRect(x - 9, y - 9, 18, 18);
    g.strokeStyle = 'rgba(255,255,255,0.18)'; g.strokeRect(x - 9, y - 9, 18, 18);
  }
  // letreiros
  g.fillStyle = '#c5d2e0'; g.font = 'bold 20px sans-serif'; g.textAlign = 'center';
  g.fillText('LEME', 256, 258);
  g.font = 'bold 11px sans-serif'; g.fillStyle = '#9fb0c4';
  g.fillText('NAV', 62, 128); g.fillText('ENERGIA', 122, 194); g.fillText('TEMP', 62, 218);
  g.fillText('PROPULSÃO', 417, 128); g.fillText('ACEL', 85, 40); g.fillText('DIREÇÃO', 427, 40);
  // linha de ciano ao longo da placa central
  g.fillStyle = 'rgba(0,229,255,0.9)'; g.fillRect(190, 150, 132, 2); g.fillRect(190, 200, 132, 2);
  return (panelTex = tex(c));
}

let hologramTex: THREE.Texture | null = null;
/** Tela holográfica: radar, grade e linhas de dados. */
function hologramTexture() {
  if (hologramTex) return hologramTex;
  const { c, g } = canvas(256, 100);
  const r = rng(5);
  g.fillStyle = '#021218'; g.fillRect(0, 0, 256, 100);
  g.strokeStyle = 'rgba(0,229,255,0.16)'; g.lineWidth = 1;
  for (let x = 0; x <= 256; x += 16) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 100); g.stroke(); }
  for (let y = 0; y <= 100; y += 16) { g.beginPath(); g.moveTo(0, y); g.lineTo(256, y); g.stroke(); }
  // radar
  g.strokeStyle = '#00e5ff'; g.lineWidth = 1.6;
  for (const rad of [14, 27, 40]) { g.beginPath(); g.arc(52, 50, rad, 0, 7); g.stroke(); }
  g.beginPath(); g.moveTo(10, 50); g.lineTo(94, 50); g.moveTo(52, 8); g.lineTo(52, 92); g.stroke();
  g.fillStyle = 'rgba(0,229,255,0.28)'; g.beginPath(); g.moveTo(52, 50); g.arc(52, 50, 40, -1.3, -0.4); g.fill();
  g.fillStyle = '#7dff9a';
  for (const [x, y] of [[66, 34], [38, 62], [74, 58]]) { g.beginPath(); g.arc(x, y, 2.4, 0, 7); g.fill(); }
  // linhas de dados e gráfico
  g.fillStyle = '#00e5ff';
  for (let i = 0; i < 5; i++) g.fillRect(116, 14 + i * 10, 22 + r() * 70, 3);
  g.strokeStyle = '#ffb13b'; g.lineWidth = 1.8; g.beginPath();
  for (let x = 116; x <= 244; x += 8) { const y = 78 + Math.sin(x * 0.18) * 7 + (r() - 0.5) * 6; x === 116 ? g.moveTo(x, y) : g.lineTo(x, y); }
  g.stroke();
  g.strokeStyle = '#00e5ff'; g.lineWidth = 2; g.strokeRect(1, 1, 254, 98);
  return (hologramTex = tex(c));
}

let hazardTex: THREE.Texture | null = null;
function hazardTexture() {
  if (hazardTex) return hazardTex;
  const { c, g } = canvas(256, 32);
  g.fillStyle = '#e0a21c'; g.fillRect(0, 0, 256, 32);
  g.fillStyle = '#15181d';
  for (let x = -40; x < 270; x += 32) { g.beginPath(); g.moveTo(x, 32); g.lineTo(x + 16, 32); g.lineTo(x + 40, 0); g.lineTo(x + 24, 0); g.fill(); }
  return (hazardTex = tex(c));
}

/** Leme de navegação: pedestal torneado, console com painel, tela holográfica e timão de latão. */
export function buildHelmVisual(glow: THREE.MeshStandardMaterial): THREE.Group {
  const g = new THREE.Group();
  const add = <T extends THREE.Object3D>(o: T, x = 0, y = 0, z = 0, parent: THREE.Object3D = g): T => { o.position.set(x, parent === g ? BASE + y : y, z); parent.add(o); return o; };
  const mesh = (geo: THREE.BufferGeometry, mat: THREE.Material) => new THREE.Mesh(geo, mat);

  const steel = new THREE.MeshStandardMaterial({ color: 0xffffff, map: steelTexture(), metalness: 0.75, roughness: 0.42 });
  const darkSteel = new THREE.MeshStandardMaterial({ color: 0x232a33, metalness: 0.7, roughness: 0.35 });
  const rubber = new THREE.MeshStandardMaterial({ color: 0x14171b, metalness: 0.1, roughness: 0.8 });
  const brass = new THREE.MeshStandardMaterial({ color: 0xd4a85a, metalness: 0.9, roughness: 0.28 });
  const brassDark = new THREE.MeshStandardMaterial({ color: 0x8f6c33, metalness: 0.85, roughness: 0.4 });
  const led = (color: number, k = 1.8) => new THREE.MeshStandardMaterial({ color: 0x050505, emissive: color, emissiveIntensity: k, roughness: 0.4 });

  // ── base: placa chanfrada, faixa de aviso e parafusos ──
  add(mesh(new RoundedBoxGeometry(1.5, 0.12, 1.5, 3, 0.05), steel), 0, 0.06, 0);
  const strip = add(mesh(new THREE.PlaneGeometry(0.95, 0.1), new THREE.MeshStandardMaterial({ map: hazardTexture(), roughness: 0.7 })), 0, 0.123, 0.62);
  strip.rotation.x = -Math.PI / 2;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) add(mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.02, 10), brassDark), sx * 0.64, 0.125, sz * 0.64);

  // ── pedestal torneado (perfil de revolução) com anéis de luz ──
  const prof: THREE.Vector2[] = [
    [0.40, 0], [0.40, 0.05], [0.33, 0.1], [0.27, 0.2], [0.235, 0.34], [0.22, 0.55], [0.225, 0.68], [0.3, 0.74], [0.31, 0.8],
  ].map(([x, y]) => new THREE.Vector2(x!, y!));
  const column = add(mesh(new THREE.LatheGeometry(prof, 28), steel), 0, 0.12, 0);
  column.scale.set(1, 1, 1);
  for (const y of [0.32, 0.62]) {
    add(mesh(new THREE.TorusGeometry(y === 0.32 ? 0.245 : 0.23, 0.014, 8, 36), glow), 0, 0.12 + y, 0).rotation.x = Math.PI / 2;
  }
  add(mesh(new THREE.TorusGeometry(0.22, 0.03, 8, 32), darkSteel), 0, 0.12 + 0.46, 0).rotation.x = Math.PI / 2;

  // ── console inclinado ──
  const desk = new THREE.Group();
  add(desk, 0, 0.98, 0.02);
  desk.rotation.x = 0.4; // o tampo desce para quem pilota (+z)
  const deskTop = mesh(new RoundedBoxGeometry(1.14, 0.13, 0.64, 3, 0.04), [
    steel, steel, new THREE.MeshStandardMaterial({ color: 0xffffff, map: panelTexture(), metalness: 0.5, roughness: 0.45 }), steel, steel, steel,
  ] as unknown as THREE.Material);
  desk.add(deskTop);
  // moldura de borracha na frente e luz de status embaixo
  add(mesh(new THREE.BoxGeometry(1.1, 0.035, 0.05), rubber), 0, 0.01, 0.32, desk);
  const underGlow = add(mesh(new THREE.BoxGeometry(0.9, 0.012, 0.012), glow), 0, -0.07, 0.3, desk);
  void underGlow;

  // botões e LEDs na placa direita (coordenadas do tampo: x→, z para o piloto)
  const ledMats: THREE.MeshStandardMaterial[] = [];
  const palette = [0x35e0ff, 0x7dff9a, 0xffb13b, 0xff4d4d];
  const r = rng(3);
  for (let row = 0; row < 3; row++) for (let col = 0; col < 5; col++) {
    const m = led(palette[Math.floor(r() * 4)]!, 1.2);
    ledMats.push(m);
    const b = mesh(new THREE.CylinderGeometry(0.0175, 0.0175, 0.014, 10), m);
    add(b, (372 + col * 26 - 256) / 512 * 1.14 * 0.96, 0.07, (150 + row * 26 - 140) / 280 * 0.64 * 0.96, desk);
  }
  // alavancas de aceleração (esquerda)
  for (const lx of [-0.47, -0.37]) {
    add(mesh(new THREE.BoxGeometry(0.03, 0.012, 0.2), rubber), lx, 0.07, -0.02, desk);
    const stick = mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.12, 8), brass);
    stick.position.set(lx, 0.12, 0.04 * (lx < -0.4 ? 1 : -1));
    stick.rotation.x = lx < -0.4 ? 0.35 : -0.35;
    desk.add(stick);
    const knob = mesh(new THREE.SphereGeometry(0.024, 12, 10), lx < -0.4 ? led(0x7dff9a, 0.9) : led(0xff4d4d, 0.9));
    knob.position.set(lx, 0.18, 0.04 * (lx < -0.4 ? 1 : -1) + (lx < -0.4 ? 0.02 : -0.02));
    desk.add(knob);
  }
  // luz de alerta no canto do console
  const beacon = mesh(new THREE.CylinderGeometry(0.03, 0.035, 0.05, 12), led(0xff9a2a, 1.4));
  beacon.position.set(0.52, 0.09, -0.26);
  desk.add(beacon);

  // ── tela holográfica com moldura ──
  const screenGroup = new THREE.Group();
  add(screenGroup, 0, 1.4, -0.3);
  screenGroup.rotation.x = -0.22;
  const holo = mesh(new THREE.PlaneGeometry(0.92, 0.36), new THREE.MeshStandardMaterial({
    color: 0x000000, emissive: 0xffffff, emissiveMap: hologramTexture(), emissiveIntensity: 1.35, transparent: true, opacity: 0.9, side: THREE.DoubleSide, roughness: 0.3,
  }));
  screenGroup.add(holo);
  for (const [w, h, x, y] of [[0.98, 0.014, 0, 0.187], [0.98, 0.014, 0, -0.187], [0.014, 0.38, -0.49, 0], [0.014, 0.38, 0.49, 0]] as const) {
    const f = mesh(new THREE.BoxGeometry(w, h, 0.012), glow);
    f.position.set(x, y, 0);
    screenGroup.add(f);
  }
  for (const sx of [-1, 1]) { // hastes de apoio da tela
    const arm = mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.18, 8), darkSteel);
    arm.position.set(sx * 0.42, -0.12, 0.01);
    screenGroup.add(arm);
  }

  // ── timão de latão ──
  const wheel = new THREE.Group();
  add(wheel, 0, 1.34, 0.46);
  wheel.rotation.x = TILT;
  wheel.add(mesh(new THREE.TorusGeometry(0.32, 0.034, 12, 40), brass));
  wheel.add(mesh(new THREE.TorusGeometry(0.205, 0.016, 8, 32), brassDark));
  const hub = mesh(new THREE.CylinderGeometry(0.085, 0.1, 0.1, 18), brass);
  hub.rotation.x = Math.PI / 2;
  wheel.add(hub);
  const hubRing = mesh(new THREE.TorusGeometry(0.075, 0.012, 8, 20), brassDark);
  hubRing.position.z = 0.05;
  wheel.add(hubRing);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const spoke = mesh(new THREE.CylinderGeometry(0.012, 0.016, 0.3, 8), brassDark);
    spoke.position.set(Math.cos(a) * 0.17, Math.sin(a) * 0.17, 0);
    spoke.rotation.z = a - Math.PI / 2;
    wheel.add(spoke);
    const handle = mesh(new THREE.CapsuleGeometry(0.022, 0.11, 4, 10), brass); // cabo que sai da borda
    handle.position.set(Math.cos(a) * 0.4, Math.sin(a) * 0.4, 0);
    handle.rotation.z = a - Math.PI / 2;
    wheel.add(handle);
    const cap = mesh(new THREE.SphereGeometry(0.03, 10, 8), brassDark);
    cap.position.set(Math.cos(a) * 0.475, Math.sin(a) * 0.475, 0);
    wheel.add(cap);
  }
  const core = mesh(new THREE.SphereGeometry(0.05, 14, 10), glow);
  core.position.z = 0.055;
  wheel.add(core);
  // eixo que liga o timão ao console (parado: não gira com a roda)
  const axle = mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.3, 12), darkSteel);
  axle.rotation.x = Math.PI / 2;
  axle.position.z = -0.17;
  const axleHolder = new THREE.Group();
  axleHolder.add(axle);
  add(axleHolder, 0, 1.34, 0.46);
  axleHolder.rotation.x = TILT;

  g.userData.wheel = wheel;
  g.userData.animate = (t: number, eff = 1) => {
    (holo.material as THREE.MeshStandardMaterial).opacity = 0.78 + 0.16 * Math.sin(t * 3);
    wheel.rotation.z = (g.userData.steer ?? 0) * 1.2;
    ledMats.forEach((m, i) => { m.emissiveIntensity = (0.5 + 0.9 * (0.5 + 0.5 * Math.sin(t * (1.5 + (i % 4) * 0.7) + i))) * (0.35 + 0.65 * eff); });
    (beacon.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.3 + 1.6 * Math.max(0, Math.sin(t * 4));
  };
  g.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = false; });
  return g;
}
