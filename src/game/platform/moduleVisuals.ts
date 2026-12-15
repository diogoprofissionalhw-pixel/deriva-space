import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { ModuleId } from './modules';
import { MODULES } from './modules';
import { model } from '../resources/models';
import { tecFlame } from '../resources/tecPack';
import { buildAlgaeTank } from './algaeTank';

const CELL = 2.4;
const BASE = -CELL / 2; // módulos ficam apoiados no piso da célula de baixo

/** Caixa de colisão dos módulos: largura (x/z) e altura a partir do piso. */
export const MODULE_BOX: Record<Exclude<ModuleId, 'estrutura'>, { w: number; h: number }> = {
  rede: { w: CELL, h: 0.3 }, fosso: { w: CELL, h: CELL }, bau: { w: 1.1, h: 0.85 },
  capsula: { w: 1.7, h: 2.3 }, fabricador: { w: 1.8, h: 1.25 }, painel_solar: { w: 0.5, h: 1.6 },
  gerador: { w: 1.5, h: 2.1 }, coletor_h: { w: 1.2, h: 2.2 }, tanque_algas: { w: 1.35, h: 2.2 },
  acumulador: { w: 1.6, h: 1.3 }, dormitorio: { w: 2.0, h: 2.0 }, estufa: { w: 2.0, h: 2.0 },
  oficina: { w: 1.8, h: 1.8 }, fabricador_av: { w: 1.9, h: 1.4 }, fusao: { w: 1.6, h: 2.2 }, expedicao: { w: 1.8, h: 1.6 }, motor_ion: { w: 2.0, h: 2.2 },
  leme: { w: 1.2, h: 1.35 }, propulsor: { w: 1.5, h: 1.7 },
};

const std = (color: number, metal = 0.5, rough = 0.45, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) =>
  new THREE.MeshStandardMaterial({ color, metalness: metal, roughness: rough, ...extra });
const glass = (color: number, opacity = 0.35) =>
  new THREE.MeshPhysicalMaterial({ color, metalness: 0, roughness: 0.05, transmission: 0, transparent: true, opacity, clearcoat: 1, side: THREE.DoubleSide, depthWrite: false });

/** Textura de célula solar. */
let solarTex: THREE.Texture | null = null;
function solarTexture() {
  if (solarTex) return solarTex;
  const c = document.createElement('canvas');
  c.width = 128; c.height = 64;
  const g = c.getContext('2d')!;
  g.fillStyle = '#0a1a4a'; g.fillRect(0, 0, 128, 64);
  for (let x = 0; x < 8; x++) for (let y = 0; y < 4; y++) {
    const grad = g.createLinearGradient(x * 16, y * 16, x * 16 + 16, y * 16 + 16);
    grad.addColorStop(0, '#1e4fd8'); grad.addColorStop(1, '#0d2a8a');
    g.fillStyle = grad; g.fillRect(x * 16 + 1, y * 16 + 1, 14, 14);
  }
  solarTex = new THREE.CanvasTexture(c);
  solarTex.colorSpace = THREE.SRGBColorSpace;
  return solarTex;
}

/** Tela de console com linhas de "dados". */
function screenTexture(color: string) {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 64;
  const g = c.getContext('2d')!;
  g.fillStyle = '#02141c'; g.fillRect(0, 0, 128, 64);
  g.fillStyle = color;
  for (let i = 0; i < 6; i++) g.fillRect(8, 8 + i * 9, 20 + Math.random() * 90, 3);
  g.strokeStyle = color; g.strokeRect(2, 2, 124, 60);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * Visual procedural de cada módulo. Base em y = -CELL/2 (o piso).
 * `userData.animate(time, efficiency)` anima partes (rotores, bolhas...).
 */
export function buildModuleVisual(type: ModuleId, glow: THREE.MeshStandardMaterial): THREE.Group {
  if (type === 'rede') return buildNetVisual(glow);
  if (type === 'fosso') return buildPitVisual(glow);
  const def = MODULES[type];
  const g = new THREE.Group();
  const body = std(def.cor, 0.35, 0.5);
  const dark = std(0x232a33, 0.7, 0.35);
  const white = std(0xdfe5ec, 0.2, 0.45);
  const add = <T extends THREE.Object3D>(o: T, x = 0, y = 0, z = 0): T => { o.position.set(x, BASE + y, z); g.add(o); return o; };
  const mesh = (geo: THREE.BufferGeometry, mat: THREE.Material) => new THREE.Mesh(geo, mat);
  // base comum: pedestal arredondado (o tanque de algas é fino: pedestal comprido)
  const pad = Math.min(1.9, MODULE_BOX[type as keyof typeof MODULE_BOX].w + 0.3);
  const [padX, padZ] = type === 'tanque_algas' ? [1.55, 0.7] : [pad, pad];
  add(mesh(new RoundedBoxGeometry(padX, 0.12, padZ, 2, 0.04), dark), 0, 0.06, 0);

  switch (type) {
    case 'bau': {
      // baú pequeno de carga: corpo cinza, tampa branca, cintas escuras, faixa de luz e trava na frente (+z)
      const accent = std(0xff8c1a, 0.3, 0.4);
      add(mesh(new RoundedBoxGeometry(1.0, 0.5, 0.68, 3, 0.05), body), 0, 0.37, 0);
      add(mesh(new THREE.BoxGeometry(1.02, 0.035, 0.7), glow), 0, 0.635, 0);
      add(mesh(new RoundedBoxGeometry(1.04, 0.2, 0.72, 3, 0.07), white), 0, 0.75, 0);
      for (const sx of [-1, 1]) {
        add(mesh(new THREE.BoxGeometry(0.09, 0.74, 0.74), dark), sx * 0.36, 0.5, 0);
        const handle = add(mesh(new THREE.TorusGeometry(0.09, 0.022, 8, 16, Math.PI), dark), sx * 0.53, 0.44, 0);
        handle.rotation.set(0, sx * Math.PI / 2, 0);
      }
      add(mesh(new RoundedBoxGeometry(0.2, 0.2, 0.06, 2, 0.02), accent), 0, 0.6, 0.36);
      const lock = add(mesh(new THREE.SphereGeometry(0.035, 10, 8), std(0x331a00, 0, 0.5, { emissive: 0xffb020, emissiveIntensity: 2 })), 0, 0.6, 0.4);
      g.userData.animate = (t: number) => { (lock.material as THREE.MeshStandardMaterial).emissiveIntensity = 1.2 + Math.sin(t * 2) * 0.8; };
      break;
    }
    case 'capsula':
      emergencyPod(g, glow);
      break;
    case 'fabricador':
      labBench(g, glow);
      break;
    case 'fabricador_av': {
      const adv = type === 'fabricador_av';
      add(mesh(new RoundedBoxGeometry(adv ? 1.8 : 1.6, 0.9, 1.0, 3, 0.08), body), 0, 0.57, -0.1);
      const screen = add(mesh(new THREE.PlaneGeometry(0.9, 0.45), std(0x000000, 0, 0.3, { emissive: 0xffffff, emissiveMap: screenTexture(adv ? '#c084fc' : '#00e5ff'), emissiveIntensity: 1.2 })), -0.25, 1.08, 0.25);
      screen.rotation.x = -0.9;
      add(mesh(new THREE.BoxGeometry(adv ? 1.5 : 1.2, 0.04, 0.5), glow), 0.1, 1.03, -0.25);
      // braço emissor
      add(mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.5), dark), 0.55, 1.25, -0.4);
      const tip = add(mesh(new THREE.ConeGeometry(0.1, 0.22, 10), glow), 0.55, 1.45, -0.25);
      tip.rotation.x = Math.PI / 2 + 0.6;
      if (adv) { const ring = add(mesh(new THREE.TorusGeometry(0.35, 0.03, 8, 32), glow), -0.55, 1.25, -0.35); ring.rotation.x = Math.PI / 2; g.userData.animate = (t: number) => { ring.rotation.z = t; }; }
      break;
    }
    case 'painel_solar': {
      add(mesh(new THREE.CylinderGeometry(0.07, 0.1, 1.4, 10), dark), 0, 0.75, 0);
      const arm = new THREE.Group();
      add(arm, 0, 1.45, 0);
      const panelMat = std(0xffffff, 0.8, 0.25, { map: solarTexture(), emissive: 0x0a1a66, emissiveIntensity: 0.4 });
      for (const sx of [-1, 1]) {
        const p = mesh(new THREE.BoxGeometry(1.4, 0.04, 0.9), panelMat);
        p.position.set(sx * 0.78, 0, 0);
        arm.add(p);
        const fr = mesh(new THREE.BoxGeometry(1.42, 0.05, 0.05), dark);
        fr.position.set(sx * 0.78, 0, 0.45);
        arm.add(fr);
      }
      arm.rotation.x = -0.35;
      g.userData.animate = (t: number) => { arm.rotation.y = Math.sin(t * 0.1) * 0.4; };
      break;
    }
    case 'gerador': {
      add(mesh(new THREE.CylinderGeometry(0.62, 0.7, 1.6, 20), body), 0, 0.92, 0);
      const rings: THREE.Mesh[] = [];
      for (const y of [0.55, 0.95, 1.35]) { const r = add(mesh(new THREE.TorusGeometry(0.66, 0.035, 8, 32), glow), 0, y, 0); r.rotation.x = Math.PI / 2; rings.push(r); }
      add(mesh(new THREE.CylinderGeometry(0.45, 0.62, 0.3, 20), dark), 0, 1.87, 0);
      const core = add(mesh(new THREE.SphereGeometry(0.22, 16, 10), glow), 0, 2.05, 0);
      // canos laterais
      for (const sx of [-1, 1]) { const pipe = add(mesh(new THREE.TorusGeometry(0.3, 0.06, 8, 16, Math.PI), dark), sx * 0.7, 0.6, 0); pipe.rotation.y = Math.PI / 2; }
      g.userData.animate = (t: number, e: number) => { core.scale.setScalar(1 + 0.15 * Math.sin(t * 6) * e); };
      break;
    }
    case 'coletor_h': {
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2;
        const leg = add(mesh(new THREE.CylinderGeometry(0.04, 0.05, 1.3), dark), Math.cos(a) * 0.35, 0.65, Math.sin(a) * 0.35);
        leg.rotation.set(Math.sin(a) * 0.25, 0, -Math.cos(a) * 0.25);
      }
      const dish = add(mesh(new THREE.SphereGeometry(0.75, 24, 12, 0, Math.PI * 2, 0, Math.PI / 3), std(0xd7dbe2, 0.6, 0.3, { side: THREE.DoubleSide })), 0, 2.05, 0);
      dish.rotation.x = Math.PI;
      const ring = add(mesh(new THREE.TorusGeometry(0.62, 0.03, 8, 32), glow), 0, 1.75, 0);
      ring.rotation.x = Math.PI / 2;
      add(mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.5), dark), 0, 1.75, 0);
      add(mesh(new THREE.SphereGeometry(0.07, 10, 6), glow), 0, 2.0, 0);
      g.userData.animate = (t: number) => { dish.rotation.y = t * 0.3; };
      break;
    }
    case 'tanque_algas':
      buildAlgaeTank(g, glow, BASE + 0.12);
      break;
    case 'estufa': {
      add(mesh(new THREE.CylinderGeometry(0.95, 0.95, 0.35, 28), dark), 0, 0.3, 0);
      add(mesh(new THREE.CylinderGeometry(0.88, 0.88, 0.1, 28), std(0x3b2a1a, 0, 0.9)), 0, 0.5, 0);
      const plantMat = std(0x2f9e44, 0, 0.7, { emissive: 0x0f3d18, emissiveIntensity: 0.6 });
      for (let i = 0; i < 9; i++) { const a = i * 2.4; const r = 0.2 + (i % 3) * 0.22; const p = add(mesh(new THREE.ConeGeometry(0.1, 0.35 + Math.random() * 0.3, 6), plantMat), Math.cos(a) * r, 0.75, Math.sin(a) * r); p.rotation.z = (Math.random() - 0.5) * 0.4; }
      add(mesh(new THREE.SphereGeometry(0.95, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2), glass(0xd8ffe0, 0.22)), 0, 0.48, 0);
      add(mesh(new THREE.TorusGeometry(0.4, 0.03, 8, 24), std(0x220022, 0, 0.5, { emissive: 0xd96bff, emissiveIntensity: 2 })), 0, 1.35, 0).rotation.x = Math.PI / 2;
      break;
    }
    case 'acumulador': {
      for (const [x, z] of [[-0.45, -0.3], [0.45, -0.3], [0, 0.35]]) {
        add(mesh(new THREE.CylinderGeometry(0.28, 0.28, 1.0, 16), body), x, 0.62, z);
        add(mesh(new THREE.TorusGeometry(0.285, 0.03, 6, 20), glow), x, 0.85, z).rotation.x = Math.PI / 2;
        add(mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.12, 10), white), x, 1.18, z);
      }
      break;
    }
    case 'dormitorio': {
      add(mesh(new RoundedBoxGeometry(1.9, 1.7, 1.6, 4, 0.3), white), 0, 0.97, 0);
      add(mesh(new THREE.BoxGeometry(1.4, 0.18, 0.02), std(0x000000, 0, 0.3, { emissive: 0xffd79a, emissiveIntensity: 1.2 })), 0, 1.3, 0.81);
      add(mesh(new RoundedBoxGeometry(0.6, 1.1, 0.06, 2, 0.03), std(0x3b2f5e, 0.4, 0.4)), 0.55, 0.7, 0.8);
      add(mesh(new THREE.BoxGeometry(1.92, 0.06, 1.62), glow), 0, 1.75, 0);
      break;
    }
    case 'oficina': {
      add(mesh(new RoundedBoxGeometry(1.6, 0.8, 0.9, 2, 0.05), body), 0, 0.52, -0.2);
      add(mesh(new THREE.BoxGeometry(1.5, 0.04, 0.85), dark), 0, 0.94, -0.2);
      const base = add(mesh(new THREE.CylinderGeometry(0.15, 0.2, 0.3, 12), dark), 0.55, 1.1, -0.2);
      const arm1 = new THREE.Group(); base.add(arm1); arm1.position.y = 0.15;
      const s1 = mesh(new THREE.BoxGeometry(0.1, 0.7, 0.1), std(0xffb020, 0.4, 0.4)); s1.position.y = 0.35; arm1.add(s1);
      const arm2 = new THREE.Group(); arm1.add(arm2); arm2.position.y = 0.7;
      const s2 = mesh(new THREE.BoxGeometry(0.08, 0.5, 0.08), std(0xffb020, 0.4, 0.4)); s2.position.y = 0.25; arm2.add(s2);
      const tool = mesh(new THREE.SphereGeometry(0.06, 8, 6), glow); tool.position.y = 0.5; arm2.add(tool);
      g.userData.animate = (t: number) => { arm1.rotation.z = 0.5 + Math.sin(t * 0.8) * 0.3; arm2.rotation.z = 1.2 + Math.sin(t * 1.3) * 0.4; base.rotation.y = Math.sin(t * 0.4); };
      break;
    }
    case 'expedicao': {
      // bancada de equipamento: tampo, dois cilindros de O₂ de pé, adaga num suporte e painel aceso
      add(mesh(new RoundedBoxGeometry(1.7, 0.75, 0.8, 3, 0.06), body), 0, 0.5, -0.15);
      add(mesh(new THREE.BoxGeometry(1.74, 0.05, 0.84), dark), 0, 0.9, -0.15);
      add(mesh(new THREE.BoxGeometry(1.6, 0.03, 0.06), glow), 0, 0.93, 0.24);
      const tankMat = std(0xe9eef3, 0.2, 0.35);
      const band = std(0x0b2a3a, 0.2, 0.4, { emissive: 0x7fd4ff, emissiveIntensity: 1.4 });
      for (const x of [-0.6, -0.3]) {
        add(mesh(new THREE.CapsuleGeometry(0.12, 0.42, 6, 14), tankMat), x, 1.25, -0.3);
        add(mesh(new THREE.CylinderGeometry(0.125, 0.125, 0.06, 14), band), x, 1.25, -0.3);
        add(mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.1, 10), dark), x, 1.58, -0.3);
      }
      // suporte com a adaga de pé
      add(mesh(new THREE.BoxGeometry(0.5, 0.6, 0.05), dark), 0.45, 1.25, -0.52);
      add(mesh(new THREE.BoxGeometry(0.03, 0.34, 0.012), std(0xdbe5ef, 0.8, 0.2)), 0.45, 1.33, -0.48);
      add(mesh(new THREE.BoxGeometry(0.012, 0.26, 0.016), glow), 0.45, 1.34, -0.47);
      add(mesh(new THREE.BoxGeometry(0.12, 0.025, 0.03), std(0xff8c1a, 0.15, 0.5)), 0.45, 1.15, -0.48);
      add(mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.12, 8), dark), 0.45, 1.08, -0.48);
      // kit médico e sinalizadores em cima do tampo
      add(mesh(new RoundedBoxGeometry(0.3, 0.14, 0.2, 2, 0.03), std(0xf2f4f6, 0.1, 0.5)), 0.05, 1.0, 0.05);
      add(mesh(new THREE.BoxGeometry(0.12, 0.02, 0.04), std(0xff3b4e, 0, 0.5)), 0.05, 1.075, 0.05);
      add(mesh(new THREE.BoxGeometry(0.04, 0.02, 0.12), std(0xff3b4e, 0, 0.5)), 0.05, 1.075, 0.05);
      const flare = add(mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.22, 8), std(0x331100, 0, 0.5, { emissive: 0xff6a20, emissiveIntensity: 1.5 })), 0.5, 0.97, 0.1);
      flare.rotation.z = Math.PI / 2;
      g.userData.animate = (t: number, e: number) => { band.emissiveIntensity = (0.8 + 0.6 * Math.sin(t * 2)) * (0.3 + 0.7 * e); };
      break;
    }
    case 'fusao': {
      add(mesh(new THREE.CylinderGeometry(0.6, 0.75, 0.5, 20), body), 0, 0.37, 0);
      const ring = add(mesh(new THREE.TorusGeometry(0.62, 0.11, 12, 40), dark), 0, 1.35, 0);
      const ring2 = add(mesh(new THREE.TorusGeometry(0.62, 0.03, 8, 40), glow), 0, 1.35, 0);
      const core = add(mesh(new THREE.SphereGeometry(0.28, 20, 12), glow), 0, 1.35, 0);
      for (const sx of [-1, 1]) add(mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.8), dark), sx * 0.62, 0.95, 0);
      g.userData.animate = (t: number, e: number) => { ring.rotation.y = t * 0.6; ring2.rotation.y = t * 0.6; core.scale.setScalar(1 + 0.2 * Math.sin(t * 9) * e); };
      break;
    }
    case 'leme': {
      add(mesh(new THREE.CylinderGeometry(0.22, 0.38, 0.8, 14), dark), 0, 0.5, 0);
      const desk = add(mesh(new RoundedBoxGeometry(1.1, 0.12, 0.6, 2, 0.04), body), 0, 0.98, 0.05);
      desk.rotation.x = -0.45;
      const holo = add(mesh(new THREE.PlaneGeometry(0.9, 0.35), std(0x000000, 0, 0.3, { emissive: 0xffffff, emissiveMap: screenTexture('#00e5ff'), emissiveIntensity: 1.3, transparent: true, opacity: 0.9 })), 0, 1.05, 0.08);
      holo.rotation.x = -0.45;
      // roda do leme virada para quem pilota (+Z)
      const wheel = new THREE.Group();
      add(wheel, 0, 1.22, 0.42);
      wheel.rotation.x = -0.45;
      const rim = mesh(new THREE.TorusGeometry(0.32, 0.035, 10, 32), std(0xc9a46a, 0.6, 0.35));
      wheel.add(rim);
      for (let i = 0; i < 6; i++) {
        const spoke = mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.64), dark);
        spoke.rotation.z = (i / 6) * Math.PI;
        wheel.add(spoke);
        const knob = mesh(new THREE.SphereGeometry(0.035, 8, 6), std(0xc9a46a, 0.6, 0.35));
        knob.position.set(Math.cos((i / 6) * Math.PI * 2) * 0.38, Math.sin((i / 6) * Math.PI * 2) * 0.38, 0);
        wheel.add(knob);
      }
      wheel.add(mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.08, 12), glow).rotateX(Math.PI / 2));
      g.userData.wheel = wheel;
      g.userData.animate = (t: number) => { holo.material.opacity = 0.75 + 0.2 * Math.sin(t * 3); wheel.rotation.z = (g.userData.steer ?? 0) * 1.2; };
      break;
    }
    case 'propulsor': {
      add(mesh(new RoundedBoxGeometry(1.0, 0.6, 0.9, 2, 0.08), dark), 0, 0.42, -0.1);
      const engine = model('motor', { edit: (m) => { m.color.setRGB(4.5, 4.6, 4.9); m.metalness = 0.15; m.roughness = 0.55; m.emissive.setRGB(1.6, 1.7, 1.9); m.emissiveMap = m.map; } });
      if (engine) {
        // motor espacial pronto, bocal para +z (o jato sai para trás)
        engine.scale.setScalar(1.75);
        add(engine, 0, 1.0, 0.15);
        add(mesh(new THREE.TorusGeometry(0.36, 0.035, 8, 28), glow), 0, 1.0, 1.02);
      }
      const housing = add(mesh(new THREE.CylinderGeometry(0.42, 0.48, 1.1, 20), body), 0, 1.0, -0.05);
      housing.rotation.x = Math.PI / 2;
      housing.visible = !engine;
      const bell = add(mesh(new THREE.CylinderGeometry(0.45, 0.7, 0.6, 24, 1, true), std(0x8d97a3, 0.85, 0.25, { side: THREE.DoubleSide })), 0, 1.0, 0.75);
      bell.rotation.x = Math.PI / 2;
      bell.visible = !engine;
      if (!engine) add(mesh(new THREE.TorusGeometry(0.47, 0.04, 8, 28), glow), 0, 1.0, 0.45);
      const flameMat = new THREE.MeshBasicMaterial({ color: 0xffa040, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
      const flame = add(mesh(new THREE.ConeGeometry(0.55, 2.2, 20, 1, true), flameMat), 0, 1.0, 2.1);
      flame.rotation.x = -Math.PI / 2;
      const core = add(mesh(new THREE.CircleGeometry(0.6, 24), new THREE.MeshBasicMaterial({ color: 0xfff1c0, transparent: true, opacity: 0.15 })), 0, 1.0, 1.04);
      // chama do pacote "Tecnologia de Vesper" (entra quando o modelo termina de carregar)
      let tec: ReturnType<typeof tecFlame> = null, tried = 0, lastT = 0;
      g.userData.animate = (t: number) => {
        const thrust = g.userData.thrust ?? 0;
        const dt = Math.min(0.1, Math.max(0, t - lastT)); lastT = t;
        if (!tec && t - tried > 2) { tried = t; tec = tecFlame(); if (tec) add(tec.root, 0, 1.0, 1.02); }
        if (tec) {
          tec.set(thrust, dt);
          flame.visible = false;
          (core.material as THREE.MeshBasicMaterial).opacity = 0.15 + thrust * 0.5;
          return;
        }
        flameMat.opacity = thrust * (0.55 + 0.15 * Math.sin(t * 40));
        flame.scale.set(1, 0.4 + thrust * (0.8 + 0.1 * Math.sin(t * 33)), 1);
        flame.position.z = 1.0 + 1.1 * flame.scale.y;
        (core.material as THREE.MeshBasicMaterial).opacity = 0.15 + thrust * 0.8;
      };
      break;
    }
    case 'motor_ion': {
      add(mesh(new THREE.CylinderGeometry(0.55, 0.65, 1.0, 20), body), 0, 1.1, 0.3).rotation.x = Math.PI / 2;
      const nozzle = add(mesh(new THREE.CylinderGeometry(0.55, 0.95, 1.0, 24, 1, true), std(0x9aa6b4, 0.8, 0.25, { side: THREE.DoubleSide })), 0, 1.1, -0.65);
      nozzle.rotation.x = Math.PI / 2;
      const plume = add(mesh(new THREE.CircleGeometry(0.85, 24), glow), 0, 1.1, -1.1);
      plume.rotation.y = Math.PI;
      for (const sx of [-1, 1]) add(mesh(new THREE.BoxGeometry(0.15, 1.0, 0.8), dark), sx * 0.7, 0.6, 0.3);
      break;
    }
  }
  g.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = false; } });
  return g;
}

let netTex: THREE.Texture | null = null;
/** Trama de corda em losangos (transparente entre os fios). */
function netTexture() {
  if (netTex) return netTex;
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  g.strokeStyle = '#d9c89a';
  g.lineWidth = 5;
  g.lineCap = 'round';
  for (let k = -256; k <= 512; k += 32) {
    g.beginPath(); g.moveTo(k, 0); g.lineTo(k + 256, 256); g.stroke();
    g.beginPath(); g.moveTo(k, 256); g.lineTo(k + 256, 0); g.stroke();
  }
  // nós
  g.fillStyle = '#efe0b5';
  for (let y = 0; y <= 256; y += 32) for (let x = (y / 32) % 2 ? 16 : 0; x <= 256; x += 32) { g.beginPath(); g.arc(x, y, 4, 0, Math.PI * 2); g.fill(); }
  netTex = new THREE.CanvasTexture(c);
  netTex.colorSpace = THREE.SRGBColorSpace;
  netTex.anisotropy = 4;
  return netTex;
}

/**
 * Rede coletora: moldura no nível do piso com a rede esticada (levemente
 * caída no meio) e um emissor de gravidade pulsando por baixo.
 */
export function buildNetVisual(glow: THREE.MeshStandardMaterial): THREE.Group {
  const H = CELL / 2;
  const g = new THREE.Group();
  const frame = std(0x2b333d, 0.7, 0.4);
  const accent = std(0xc98a2b, 0.4, 0.5);
  for (const [x, z, r] of [[0, H - 0.07, 0], [0, -H + 0.07, 0], [H - 0.07, 0, 1], [-H + 0.07, 0, 1]]) {
    const bar = new THREE.Mesh(new RoundedBoxGeometry(CELL * 0.99, 0.16, 0.14, 2, 0.04), frame);
    bar.position.set(x, H - 0.08, z);
    if (r) bar.rotation.y = Math.PI / 2;
    g.add(bar);
    const strip = new THREE.Mesh(new THREE.BoxGeometry(CELL * 0.8, 0.03, 0.05), glow);
    strip.position.set(x, H + 0.005, z);
    if (r) strip.rotation.y = Math.PI / 2;
    g.add(strip);
  }
  // cantoneiras laranja
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const k = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.2, 0.26), accent);
    k.position.set(sx * (H - 0.11), H - 0.08, sz * (H - 0.11));
    g.add(k);
  }
  // a rede, um pouco caída no centro
  const geo = new THREE.PlaneGeometry(CELL * 0.94, CELL * 0.94, 12, 12);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const u = pos.getX(i) / (CELL * 0.47), v = pos.getY(i) / (CELL * 0.47);
    pos.setZ(i, -0.16 * (1 - u * u) * (1 - v * v));
  }
  geo.computeVertexNormals();
  const net = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: netTexture(), alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.9, metalness: 0 }));
  net.rotation.x = -Math.PI / 2;
  net.position.y = H - 0.1;
  g.add(net);
  // emissor de gravidade por baixo, preso por quatro cabos
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.05, 8, 24), glow);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = H - 0.75;
  g.add(ring);
  const core = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 8), glow);
  core.position.y = H - 0.75;
  g.add(core);
  const cable = std(0x1d232a, 0.6, 0.4);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const from = new THREE.Vector3(sx * 0.2, H - 0.75, sz * 0.2);
    const to = new THREE.Vector3(sx * (H - 0.12), H - 0.14, sz * (H - 0.12));
    const c = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1, 5), cable);
    c.position.copy(from).lerp(to, 0.5);
    c.scale.y = from.distanceTo(to);
    c.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize());
    g.add(c);
  }
  g.userData.animate = (t: number, eff: number) => {
    const s = 1 + 0.25 * Math.sin(t * 3) * eff;
    ring.scale.set(s, s, 1);
    core.scale.setScalar(0.8 + 0.3 * Math.abs(Math.sin(t * 3)));
  };
  return g;
}

/** Brilho radial branco (as auréolas da bancada; a cor vem do material do sprite). */
let haloTex: THREE.Texture | null = null;
function haloTexture() {
  if (haloTex) return haloTex;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.25, 'rgba(255,255,255,0.45)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  haloTex = new THREE.CanvasTexture(c);
  return haloTex;
}

/** Painel de análise das telas laterais da cápsula: grade, onda, barras e mostrador. */
let podScreenTex: THREE.CanvasTexture | null = null;
function podScreenTexture(accent: THREE.Color) {
  if (podScreenTex) return podScreenTex;
  const c = document.createElement('canvas');
  c.width = 256; c.height = 192;
  const g = c.getContext('2d')!;
  const col = `#${accent.getHexString()}`;
  g.fillStyle = '#04161a'; g.fillRect(0, 0, 256, 192);
  g.strokeStyle = col; g.globalAlpha = 0.18; g.lineWidth = 1;
  for (let x = 8; x < 256; x += 16) { g.beginPath(); g.moveTo(x, 6); g.lineTo(x, 186); g.stroke(); }
  for (let y = 6; y < 192; y += 16) { g.beginPath(); g.moveTo(6, y); g.lineTo(250, y); g.stroke(); }
  g.globalAlpha = 1; g.lineWidth = 2;
  g.strokeRect(4, 4, 248, 184);
  // onda do sinal vital da cápsula
  g.beginPath();
  for (let x = 12; x < 160; x++) {
    const k = (x - 12) / 148;
    const y = 52 + Math.sin(k * 18) * 10 * Math.sin(k * 3.2) + (Math.abs(k - 0.55) < 0.03 ? -26 : 0);
    if (x === 12) g.moveTo(x, y); else g.lineTo(x, y);
  }
  g.stroke();
  // barras de leitura
  for (let i = 0; i < 9; i++) { const h = 14 + ((i * 37) % 41); g.globalAlpha = 0.45 + (i % 3) * 0.2; g.fillRect(14 + i * 16, 170 - h, 10, h); }
  g.globalAlpha = 1;
  // mostrador circular com ponteiro
  g.beginPath(); g.arc(206, 66, 30, Math.PI * 0.75, Math.PI * 2.25); g.stroke();
  g.lineWidth = 6; g.beginPath(); g.arc(206, 66, 30, Math.PI * 0.75, Math.PI * 1.9); g.stroke();
  g.lineWidth = 2; g.font = 'bold 15px monospace'; g.fillStyle = col; g.textAlign = 'center';
  g.fillText('O2', 206, 71);
  g.textAlign = 'left'; g.font = '12px monospace';
  for (let i = 0; i < 4; i++) { g.globalAlpha = 0.85 - i * 0.15; g.fillRect(176, 116 + i * 16, 30 + ((i * 23) % 40), 5); }
  g.globalAlpha = 1;
  g.fillText('SIS OK', 176, 182);
  podScreenTex = new THREE.CanvasTexture(c);
  podScreenTex.colorSpace = THREE.SRGBColorSpace;
  return podScreenTex;
}

/**
 * Cápsula de emergência (central de energia da plataforma), na paleta da bancada:
 * casco branco, frisos cinza, detalhes grafite e luz verde-água. Desenhada primeiro no
 * Blender (só para prévia) e montada aqui em geometria procedural, sem arquivos.
 * Frente = +z: escotilha com vigia, medidor de 6 células e anéis de varredura em volta.
 */
function emergencyPod(g: THREE.Group, glow: THREE.MeshStandardMaterial) {
  const root = new THREE.Group();
  root.position.y = BASE;
  g.add(root);
  const accent = glow.emissive.clone();
  const mat = (color: number, rough: number, metal = 0) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal });
  const M = {
    shell: mat(0xe4e7ea, 0.5), trim: mat(0xc8cdd4, 0.55), groove: mat(0xa3aab4, 0.7),
    dark: mat(0x48515c, 0.6), cream: mat(0xe9e3d6, 0.45), metal: mat(0xb8c0c8, 0.3, 0.5),
    glass: new THREE.MeshStandardMaterial({ color: 0x1c232c, roughness: 0.15, metalness: 0.4, emissive: accent, emissiveIntensity: 0.18 }),
  };
  const holo = new THREE.MeshBasicMaterial({ color: accent, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const holoSoft = holo.clone(); holoSoft.opacity = 0.16;
  const screenMat = new THREE.MeshBasicMaterial({ map: podScreenTexture(accent), color: 0xbfe9e2, toneMapped: false });
  const scanMat = holo.clone(); scanMat.opacity = 0.35;
  const put = <T extends THREE.Object3D>(o: T, x: number, y: number, z: number, parent: THREE.Object3D = root): T => { o.position.set(x, y, z); parent.add(o); return o; };
  const m = (geo: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = root) => put(new THREE.Mesh(geo, material), x, y, z, parent);
  const rb = (w: number, h: number, d: number, r: number) => new RoundedBoxGeometry(w, h, d, 2, Math.min(r, Math.min(w, h, d) / 2 - 0.0005));
  const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
  const ring = (R: number, r: number, y: number, material: THREE.Material, seg = 64, parent: THREE.Object3D = root) => {
    const t = m(new THREE.TorusGeometry(R, r, 8, seg), material, 0, y, 0, parent);
    t.rotation.x = Math.PI / 2;
    return t;
  };
  /** Gira um objeto para olhar para fora do eixo da cápsula, no ângulo `a` (0 = frente). */
  const around = (o: THREE.Object3D, a: number, r: number, y: number) => { o.position.set(Math.sin(a) * r, y, Math.cos(a) * r); o.rotation.y = a; return o; };

  // base: anel de acoplamento sobre o pedestal e quatro pernas de pouso
  m(new THREE.CylinderGeometry(0.62, 0.66, 0.1, 40), M.dark, 0, 0.17, 0);
  ring(0.6, 0.018, 0.225, M.cream, 48);
  ring(0.5, 0.008, 0.226, glow, 48);
  for (let k = 0; k < 4; k++) {
    const a = Math.PI / 4 + k * Math.PI / 2;
    const leg = around(new THREE.Group(), a, 0, 0);
    root.add(leg);
    const strut = m(rb(0.09, 0.5, 0.11, 0.025), M.trim, 0, 0.42, 0.66, leg);
    strut.rotation.x = -0.32;
    m(rb(0.18, 0.06, 0.24, 0.02), M.dark, 0, 0.15, 0.76, leg);
    m(new THREE.CylinderGeometry(0.03, 0.03, 0.2, 10), M.metal, 0, 0.3, 0.7, leg).rotation.x = -0.32;
  }

  // casco: perfil de cápsula girado (fundo arredondado, corpo reto, cúpula)
  const prof = [[0.001, 0.22], [0.38, 0.22], [0.55, 0.28], [0.66, 0.42], [0.7, 0.6], [0.7, 1.55], [0.66, 1.75], [0.56, 1.92], [0.4, 2.03], [0.001, 2.08]]
    .map(([r, y]) => new THREE.Vector2(r, y));
  m(new THREE.LatheGeometry(prof, 64), M.shell, 0, 0, 0);
  // frisos do casco: anéis e costuras verticais (sem passar pela escotilha)
  for (const y of [0.62, 1.53]) ring(0.703, 0.008, y, M.groove);
  for (let k = 0; k < 12; k++) {
    const a = k * Math.PI / 6;
    if (Math.cos(a) > 0.8) continue;
    around(m(box(0.008, 0.9, 0.008), M.groove, 0, 0, 0), a, 0.703, 1.08);
  }
  // cinta central com duas linhas de luz
  m(new THREE.CylinderGeometry(0.725, 0.725, 0.18, 64, 1, true), M.trim, 0, 1.08, 0);
  for (const y of [0.995, 1.165]) ring(0.73, 0.011, y, glow);
  // respiros na cúpula
  for (let k = 0; k < 6; k++) {
    const a = Math.PI / 6 + k * Math.PI / 3;
    const v = around(new THREE.Group(), a, 0.6, 1.82);
    root.add(v);
    v.rotation.x = -0.75;
    m(rb(0.16, 0.08, 0.03, 0.012), M.dark, 0, 0, 0, v);
    for (let i = 0; i < 3; i++) m(box(0.12, 0.008, 0.01), M.groove, 0, -0.022 + i * 0.022, 0.016, v);
  }

  // escotilha na frente: moldura, porta, vigia com retícula e maçaneta
  m(rb(0.66, 1.3, 0.14, 0.05), M.trim, 0, 1.05, 0.66);
  m(rb(0.56, 1.2, 0.04, 0.02), M.shell, 0, 1.05, 0.735);
  m(box(0.5, 0.006, 0.01), M.groove, 0, 1.12, 0.757);
  const port = put(new THREE.Group(), 0, 1.4, 0.76);
  m(new THREE.TorusGeometry(0.2, 0.035, 12, 40), M.dark, 0, 0, 0, port);
  m(new THREE.CircleGeometry(0.19, 40), M.glass, 0, 0, -0.005, port);
  m(new THREE.TorusGeometry(0.13, 0.004, 6, 40), glow, 0, 0, 0.004, port);
  m(box(0.24, 0.004, 0.002), holo, 0, 0, 0.006, port);
  m(box(0.004, 0.24, 0.002), holo, 0, 0, 0.006, port);
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4;
    m(new THREE.CylinderGeometry(0.012, 0.012, 0.02, 8), M.metal, Math.cos(a) * 0.2, Math.sin(a) * 0.2, 0.03, port).rotation.x = Math.PI / 2;
  }
  const sweep = m(new THREE.RingGeometry(0.02, 0.17, 24, 1, 0, Math.PI / 5), holoSoft, 0, 0, 0.007, port);
  m(rb(0.05, 0.22, 0.03, 0.012), M.dark, 0.22, 1.05, 0.77);

  // medidor da energia limpa guardada (central de energia): 6 células abaixo da vigia
  m(rb(0.44, 0.24, 0.02, 0.01), M.dark, 0, 0.8, 0.76);
  m(box(0.3, 0.008, 0.004), glow, 0, 0.955, 0.758);
  const cells: THREE.MeshStandardMaterial[] = [];
  for (let i = 0; i < 6; i++) {
    const cm = new THREE.MeshStandardMaterial({ color: 0x0a1f1d, roughness: 0.4, emissive: accent, emissiveIntensity: 0 });
    cells.push(cm);
    m(box(0.05, 0.15, 0.01), cm, -0.15 + i * 0.06, 0.8, 0.773);
  }

  // telas de análise nas laterais, com uma linha de varredura descendo
  const scans: THREE.Mesh[] = [];
  for (const sx of [-1, 1]) {
    const side = around(new THREE.Group(), sx * Math.PI / 2, 0.7, 1.36);
    root.add(side);
    m(rb(0.52, 0.42, 0.06, 0.02), M.dark, 0, 0, 0.02, side);
    m(new THREE.PlaneGeometry(0.46, 0.345), screenMat, 0, 0, 0.052, side);
    scans.push(m(new THREE.PlaneGeometry(0.46, 0.012), scanMat, 0, 0, 0.055, side));
    // sensor redondo embaixo da tela
    const sensor = around(new THREE.Group(), sx * Math.PI / 2 - sx * 0.6, 0.7, 0.75);
    root.add(sensor);
    m(new THREE.CylinderGeometry(0.08, 0.09, 0.1, 20), M.dark, 0, 0, 0.04, sensor).rotation.x = Math.PI / 2;
    m(new THREE.CircleGeometry(0.05, 20), glow, 0, 0, 0.092, sensor);
  }
  // atrás: rack de baterias com aletas
  const back = around(new THREE.Group(), Math.PI, 0.68, 0.92);
  root.add(back);
  m(rb(0.5, 0.62, 0.14, 0.03), M.dark, 0, 0, 0.04, back);
  for (let i = 0; i < 6; i++) m(box(0.4, 0.016, 0.012), M.groove, 0, -0.22 + i * 0.088, 0.115, back);
  m(box(0.012, 0.5, 0.006), glow, 0.21, 0, 0.113, back);

  // topo: colar de acoplamento, antena com farol e prato de sensor girando
  m(new THREE.CylinderGeometry(0.3, 0.32, 0.08, 40), M.dark, 0, 2.08, 0);
  m(new THREE.CylinderGeometry(0.2, 0.22, 0.07, 40), M.trim, 0, 2.15, 0);
  ring(0.315, 0.01, 2.1, glow, 48);
  m(new THREE.CylinderGeometry(0.014, 0.018, 0.42, 8), M.dark, 0.13, 2.38, -0.13);
  const beaconMat = new THREE.MeshStandardMaterial({ color: 0x331a00, roughness: 0.5, emissive: 0xffb020, emissiveIntensity: 2 });
  m(new THREE.SphereGeometry(0.04, 12, 8), beaconMat, 0.13, 2.6, -0.13);
  const dishArm = put(new THREE.Group(), -0.16, 2.18, 0.06);
  m(new THREE.CylinderGeometry(0.02, 0.025, 0.14, 8), M.dark, 0, 0.07, 0, dishArm);
  const dish = m(new THREE.SphereGeometry(0.14, 20, 8, 0, Math.PI * 2, 0, Math.PI / 3.2), M.cream, 0, 0.26, 0.02, dishArm);
  dish.material = M.cream.clone(); (dish.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
  dish.rotation.x = Math.PI - 0.9;
  m(new THREE.CylinderGeometry(0.006, 0.006, 0.12, 6), M.dark, 0, 0.22, 0.06, dishArm).rotation.x = 0.68;

  // anéis de varredura holográficos com marcas de escala
  const scanners: THREE.Group[] = [];
  for (const [y, tilt, R] of [[1.08, 0, 0.92], [1.62, 0.28, 0.86]]) {
    const s = put(new THREE.Group(), 0, y, 0);
    s.rotation.x = tilt;
    const spin = put(new THREE.Group(), 0, 0, 0, s);
    ring(R, 0.004, 0, holo, 96, spin);
    for (let i = 0; i < 24; i++) {
      const a = i * Math.PI / 12, long = i % 6 === 0;
      const tick = m(box(long ? 0.07 : 0.035, 0.004, 0.006), holo, Math.cos(a) * (R - 0.03), 0, Math.sin(a) * (R - 0.03), spin);
      tick.rotation.y = -a;
    }
    // arco grosso que dá a leitura do giro
    const arc = m(new THREE.TorusGeometry(R, 0.012, 6, 32, Math.PI / 4), holo, 0, 0, 0, spin);
    arc.rotation.x = Math.PI / 2;
    scanners.push(spin);
  }

  g.userData.animate = (t: number, eff: number, charge = 0) => {
    beaconMat.emissiveIntensity = Math.sin(t * 4) > 0.6 ? 3 : 0.2;
    const lit = charge * 6;
    cells.forEach((c, i) => { const k = Math.min(1, Math.max(0, lit - i)); c.emissiveIntensity = k * 1.8 + (k > 0 && k < 1 ? Math.sin(t * 6) * 0.4 : 0); });
    scanners[0].rotation.y = t * 0.35 * eff;
    scanners[1].rotation.y = -t * 0.22 * eff;
    sweep.rotation.z = -t * 1.6;
    dishArm.rotation.y = Math.sin(t * 0.4) * 1.2;
    const sy = ((t * 0.25) % 1) * 0.33 - 0.165;
    for (const s of scans) s.position.y = -sy;
    holo.opacity = 0.35 + 0.2 * eff;
  };
}

/**
 * Fabricador Básico: bancada de laboratório branca (tampo arredondado, duas
 * gavetas e uma porta na frente +z, pés curtos), com um cristal de energia num
 * pedestal, um projetor com holograma girando e um painel de ferramentas atrás.
 * A cor da energia é a do módulo (`glow`); sem energia o brilho quase some.
 */
function labBench(g: THREE.Group, glow: THREE.MeshStandardMaterial) {
  const S = 0.9; // o modelo tem 2 m de tampo; na célula fica com 1,8 m
  const root = new THREE.Group();
  root.scale.setScalar(S);
  root.position.y = BASE + 0.12; // em cima do pedestal comum dos módulos
  g.add(root);
  const accent = glow.emissive.clone();
  const mat = (color: number, rough: number, metal = 0) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal });
  const M = {
    shell: mat(0xe4e7ea, 0.5), top: mat(0xf0f2f4, 0.35), trim: mat(0xc8cdd4, 0.55), groove: mat(0xa3aab4, 0.7),
    dark: mat(0x48515c, 0.6), glass: mat(0x1c232c, 0.22, 0.4), cream: mat(0xe9e3d6, 0.45), metal: mat(0xb8c0c8, 0.3, 0.5),
    blue: mat(0x2e5fbf, 0.35), wrench: mat(0x2ba898, 0.4, 0.2),
  };
  // fosco o bastante para o sol forte do espaço não estourar um reflexo branco nas faces
  const crystal = new THREE.MeshStandardMaterial({ color: accent, emissive: accent, emissiveIntensity: 0.55, roughness: 0.45, transparent: true, opacity: 0.9, flatShading: true });
  const holoMat = new THREE.MeshBasicMaterial({ color: accent, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const holoLine = new THREE.LineBasicMaterial({ color: accent, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
  const beamMat = new THREE.MeshBasicMaterial({ color: accent, transparent: true, opacity: 0.12, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const put = <T extends THREE.Object3D>(o: T, x: number, y: number, z: number, parent: THREE.Object3D = root): T => { o.position.set(x, y, z); parent.add(o); return o; };
  const m = (geo: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = root) => put(new THREE.Mesh(geo, material), x, y, z, parent);
  const rb = (w: number, h: number, d: number, r: number) => new RoundedBoxGeometry(w, h, d, 2, Math.min(r, Math.min(w, h, d) / 2 - 0.0005));
  const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);

  // pés
  for (const [x, z] of [[-0.8, 0.34], [0.8, 0.34], [-0.8, -0.34], [0.8, -0.34]]) {
    m(rb(0.15, 0.2, 0.15, 0.035), M.trim, x, 0.17, z);
    m(rb(0.16, 0.075, 0.16, 0.03), M.dark, x, 0.0375, z);
  }
  // corpo, faixa e tampo
  m(rb(1.86, 0.66, 0.86, 0.07), M.shell, 0, 0.58, 0);
  m(rb(1.9, 0.05, 0.9, 0.02), M.trim, 0, 0.915, 0);
  m(rb(2.0, 0.1, 1.0, 0.045), M.top, 0, 0.98, 0);
  m(box(0.006, 0.003, 0.94), M.groove, -0.42, 1.031, 0);
  // frisos nas laterais
  for (const sx of [-1, 1]) {
    m(box(0.004, 0.52, 0.006), M.groove, sx * 0.931, 0.59, 0.05);
    m(box(0.004, 0.006, 0.38), M.groove, sx * 0.931, 0.62, -0.14);
  }
  // duas gavetas à esquerda e a porta à direita, com puxadores
  for (const y of [0.73, 0.44]) {
    m(rb(0.7, 0.26, 0.04, 0.03), M.shell, -0.5, y, 0.445);
    m(rb(0.22, 0.034, 0.03, 0.012), M.dark, -0.5, y + 0.07, 0.47);
  }
  m(rb(0.9, 0.55, 0.04, 0.03), M.shell, 0.32, 0.585, 0.445);
  m(rb(0.26, 0.034, 0.03, 0.012), M.dark, 0.32, 0.785, 0.47);
  // faixas de luz na borda do tampo
  m(rb(0.18, 0.024, 0.01, 0.004), glow, 0.62, 0.98, 0.502);
  m(rb(0.01, 0.024, 0.16, 0.004), glow, 1.002, 0.98, 0.2);

  // cristal de energia: prismas hexagonais com ponta num pedestal com anel aceso
  const prism = (r: number, h: number, tip: number) => {
    const p = new THREE.Group();
    m(new THREE.CylinderGeometry(r, r * 0.92, h, 6), crystal, 0, h / 2, 0, p);
    m(new THREE.ConeGeometry(r, tip, 6), crystal, 0, h + tip / 2, 0, p);
    return p;
  };
  const ped = put(new THREE.Group(), -0.6, 1.03, -0.02);
  m(new THREE.CylinderGeometry(0.2, 0.21, 0.06, 32), M.cream, 0, 0.03, 0, ped);
  m(new THREE.CylinderGeometry(0.15, 0.15, 0.02, 32), M.dark, 0, 0.065, 0, ped);
  m(new THREE.TorusGeometry(0.175, 0.008, 8, 48), glow, 0, 0.062, 0, ped).rotation.x = Math.PI / 2;
  const cluster = put(new THREE.Group(), 0, 0.07, 0, ped);
  [[0, 0, 0.06, 0.22, 0.12], [0.06, 0.03, 0.045, 0.15, 0.09], [-0.065, 0.01, 0.042, 0.14, 0.08], [0.01, -0.07, 0.04, 0.12, 0.08],
    [-0.03, 0.07, 0.035, 0.1, 0.07], [0.075, -0.05, 0.03, 0.08, 0.06], [-0.07, -0.06, 0.028, 0.07, 0.05]].forEach(([x, z, r, h, tip], i) => {
    const p = put(prism(r, h, tip), x, 0, z, cluster);
    p.rotation.set(z * 6, i * 0.7, -x * 6);
  });

  // projetor holográfico: caixa com visor e lente, feixe e um losango de luz girando em cima
  const proj = put(new THREE.Group(), 0.36, 1.03, 0.14);
  proj.rotation.y = -0.15;
  m(rb(0.38, 0.035, 0.27, 0.015), M.trim, 0, 0.0175, 0, proj);
  m(rb(0.36, 0.14, 0.26, 0.045), M.shell, 0, 0.1, 0, proj);
  m(rb(0.24, 0.07, 0.012, 0.006), M.glass, -0.03, 0.095, 0.131, proj);
  m(new THREE.CylinderGeometry(0.03, 0.03, 0.02, 20), glow, 0.12, 0.095, 0.132, proj).rotation.x = Math.PI / 2;
  m(new THREE.CylinderGeometry(0.06, 0.065, 0.012, 24), M.dark, 0, 0.176, 0, proj);
  m(new THREE.CylinderGeometry(0.04, 0.04, 0.008, 24), glow, 0, 0.184, 0, proj);
  m(new THREE.CylinderGeometry(0.13, 0.035, 0.25, 24, 1, true), beamMat, 0, 0.315, 0, proj);
  const holo = put(new THREE.Group(), 0, 0.62, 0, proj);
  const oct = new THREE.OctahedronGeometry(0.15, 0);
  m(oct, holoMat, 0, 0, 0, holo).scale.set(0.8, 1.35, 0.8);
  put(new THREE.LineSegments(new THREE.EdgesGeometry(oct), holoLine), 0, 0, 0, holo).scale.set(0.8, 1.35, 0.8);
  m(new THREE.OctahedronGeometry(0.045, 0), glow, 0, 0, 0, holo).scale.set(1, 1.4, 1);

  // painel de ferramentas atrás: chave inglesa e chave de fenda atrás do vidro
  const tp = put(new THREE.Group(), 0.72, 1.03, -0.33);
  tp.rotation.y = -0.3;
  m(rb(0.42, 0.04, 0.16, 0.015), M.trim, 0, 0.02, 0, tp);
  m(rb(0.4, 0.6, 0.11, 0.07), M.shell, 0, 0.33, 0, tp);
  m(rb(0.3, 0.4, 0.02, 0.02), M.glass, 0, 0.31, 0.05, tp);
  m(rb(0.26, 0.016, 0.016, 0.006), M.metal, 0, 0.47, 0.066, tp);
  const wr = put(new THREE.Group(), -0.06, 0.3, 0.068, tp);
  m(rb(0.026, 0.2, 0.012, 0.005), M.wrench, 0, -0.01, 0, wr);
  m(new THREE.TorusGeometry(0.032, 0.011, 8, 20, Math.PI * 1.5), M.wrench, 0, 0.105, 0, wr).rotation.z = Math.PI * 0.75;
  m(new THREE.TorusGeometry(0.022, 0.009, 8, 20), M.wrench, 0, -0.125, 0, wr);
  const sd = put(new THREE.Group(), 0.07, 0.3, 0.075, tp);
  m(new THREE.CylinderGeometry(0.02, 0.022, 0.11, 12), M.blue, 0, 0.09, 0, sd);
  m(new THREE.CylinderGeometry(0.012, 0.012, 0.02, 12), M.metal, 0, 0.025, 0, sd);
  m(new THREE.CylinderGeometry(0.005, 0.005, 0.15, 8), M.metal, 0, -0.06, 0, sd);
  m(box(0.012, 0.012, 0.004), M.metal, 0, -0.138, 0, sd);

  // auréolas de brilho
  const halos: THREE.Sprite[] = [];
  const halo = (parent: THREE.Object3D, x: number, y: number, z: number, s: number, op: number) => {
    const sp = put(new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTexture(), color: accent, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: op })), x, y, z, parent);
    sp.scale.set(s, s, 1);
    sp.userData.base = op;
    halos.push(sp);
  };
  halo(ped, 0, 0.18, 0, 0.75, 0.5);
  halo(holo, 0, 0, 0, 0.7, 0.45);
  halo(proj, 0, 0.2, 0, 0.25, 0.6);
  halo(proj, 0.12, 0.095, 0.16, 0.14, 0.7);
  halo(root, 0.62, 0.98, 0.52, 0.3, 0.45);
  halo(root, 1.02, 0.98, 0.2, 0.25, 0.4);

  g.userData.animate = (t: number, e: number) => {
    holo.rotation.y = t * 0.8;
    holo.position.y = 0.62 + Math.sin(t * 1.6) * 0.02;
    // sem energia (e = 0) fica só um resto de brilho
    const k = (0.2 + 0.8 * e) * (0.85 + 0.15 * Math.sin(t * 2.2));
    crystal.emissiveIntensity = 0.12 + 0.5 * k;
    beamMat.opacity = 0.13 * k;
    holoMat.opacity = 0.05 + 0.17 * k;
    holoLine.opacity = 0.25 + 0.65 * k;
    for (const sp of halos) sp.material.opacity = sp.userData.base * k;
  };
}

/** Faixa zebrada amarela e preta (borda do fosso). */
let hazardTex: THREE.Texture | null = null;
function hazardTexture() {
  if (hazardTex) return hazardTex;
  const c = document.createElement('canvas');
  c.width = 128; c.height = 16;
  const g = c.getContext('2d')!;
  g.fillStyle = '#16181c'; g.fillRect(0, 0, 128, 16);
  g.fillStyle = '#e0aa18';
  for (let x = -16; x < 144; x += 16) { g.beginPath(); g.moveTo(x, 16); g.lineTo(x + 8, 16); g.lineTo(x + 16, 0); g.lineTo(x + 8, 0); g.fill(); }
  hazardTex = new THREE.CanvasTexture(c);
  hazardTex.colorSpace = THREE.SRGBColorSpace;
  hazardTex.wrapS = THREE.RepeatWrapping;
  hazardTex.repeat.set(3, 1);
  return hazardTex;
}

/** Plaquinha "EJETAR" da alavanca. */
let leverTex: THREE.Texture | null = null;
function leverLabel() {
  if (leverTex) return leverTex;
  const c = document.createElement('canvas');
  c.width = 128; c.height = 48;
  const g = c.getContext('2d')!;
  g.fillStyle = '#1a1d22'; g.fillRect(0, 0, 128, 48);
  g.strokeStyle = '#e0aa18'; g.lineWidth = 4; g.strokeRect(3, 3, 122, 42);
  g.fillStyle = '#ffd23f'; g.font = 'bold 22px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('EJETAR \u25BC', 64, 25);
  leverTex = new THREE.CanvasTexture(c);
  leverTex.colorSpace = THREE.SRGBColorSpace;
  return leverTex;
}

/**
 * Fosso de sedimentos: peça de piso com um poço quadrado que desce abaixo do convés.
 * Grade no nível do piso (dá para andar por cima), terra dentro com a cor do mundo,
 * escotilhas no fundo e uma alavanca no canto. `userData`: fill (0..1), fillColor,
 * ready (no espaço), pull (1 = ejetou, 2 = puxou sem poder); `picks` = mira da alavanca.
 */
export function buildPitVisual(glow: THREE.MeshStandardMaterial): THREE.Group {
  const H = CELL / 2;
  const g = new THREE.Group();
  const deck = std(0x8a95a2, 0.35, 0.55);
  const dark = std(0x2c333c, 0.6, 0.45);
  const wall = std(0x4a525c, 0.6, 0.5, { side: THREE.DoubleSide });
  const O = 1.3, RIM = (CELL - O) / 2, DEPTH = 1.38, BOT = H - 0.3 - DEPTH;
  const box = (w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, z: number) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    g.add(m);
    return m;
  };
  // chapa do piso com o buraco no meio
  for (const s of [-1, 1]) {
    box(CELL * 0.995, 0.3, RIM, deck, 0, H - 0.15, s * (O / 2 + RIM / 2));
    box(RIM, 0.3, O, deck, s * (O / 2 + RIM / 2), H - 0.15, 0);
  }
  // faixa zebrada em volta da boca e luz na borda de dentro
  const zebra = new THREE.MeshStandardMaterial({ map: hazardTexture(), roughness: 0.7, metalness: 0.2 });
  for (const [x, z, r] of [[0, O / 2 + 0.07, 0], [0, -O / 2 - 0.07, 0], [O / 2 + 0.07, 0, 1], [-O / 2 - 0.07, 0, 1]]) {
    const z1 = new THREE.Mesh(new THREE.PlaneGeometry(O + 0.28, 0.14), zebra);
    z1.rotation.set(-Math.PI / 2, 0, r ? Math.PI / 2 : 0);
    z1.position.set(x, H + 0.004, z);
    g.add(z1);
    const strip = box(O, 0.025, 0.04, glow, x * (O / 2 + 0.01) / (O / 2 + 0.07), H + 0.006, z * (O / 2 + 0.01) / (O / 2 + 0.07));
    if (r) strip.rotation.y = Math.PI / 2;
  }
  // rebites nos cantos da chapa
  const bolt = std(0xb8c2cc, 0.8, 0.3);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.02, 8), bolt);
    b.position.set(sx * (H - 0.12), H + 0.005, sz * (H - 0.12));
    g.add(b);
  }
  // paredes do poço (descem abaixo do piso) e reforços por fora
  for (const s of [-1, 1]) {
    box(O + 0.12, DEPTH, 0.06, wall, 0, BOT + DEPTH / 2, s * (O / 2 + 0.03));
    box(0.06, DEPTH, O, wall, s * (O / 2 + 0.03), BOT + DEPTH / 2, 0);
    for (const t of [-1, 1]) {
      box(0.08, DEPTH, 0.08, dark, s * (O / 2 + 0.06), BOT + DEPTH / 2, t * (O / 2 + 0.06));
    }
    box(O + 0.2, 0.08, 0.1, dark, 0, BOT + 0.04, s * (O / 2 + 0.08));
    box(0.1, 0.08, O + 0.2, dark, s * (O / 2 + 0.08), BOT + 0.04, 0);
  }
  // luz de baixo (como as placas)
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), glow);
  lamp.position.set(O / 2 + 0.1, BOT + 0.1, O / 2 + 0.1);
  g.add(lamp);
  // escotilhas do fundo: duas abas presas nas laterais, abrem para baixo
  const doorMat = std(0x8a6a1a, 0.5, 0.5);
  const doors: THREE.Group[] = [];
  for (const s of [-1, 1]) {
    const hinge = new THREE.Group();
    hinge.position.set(s * (O / 2), BOT, 0);
    const d = new THREE.Mesh(new THREE.BoxGeometry(O / 2 - 0.01, 0.05, O - 0.02), doorMat);
    d.position.x = -s * (O / 4);
    hinge.add(d);
    const rib = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.03, O - 0.1), dark);
    rib.position.set(-s * (O / 4), -0.035, 0);
    hinge.add(rib);
    g.add(hinge);
    doors.push(hinge);
  }
  // terra dentro do poço: bloco + topo irregular com pedrinhas (cor do mundo)
  const dirtMat = std(0x7a5c40, 0, 0.95, { emissive: 0x000000 });
  const inner = O - 0.02;
  const dirt = new THREE.Mesh(new THREE.BoxGeometry(inner, 1, inner), dirtMat);
  g.add(dirt);
  const capGeo = new THREE.PlaneGeometry(inner, inner, 8, 8);
  const cp = capGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < cp.count; i++) {
    const x = cp.getX(i), y = cp.getY(i), edge = Math.abs(x) > inner / 2 - 0.01 || Math.abs(y) > inner / 2 - 0.01;
    cp.setZ(i, edge ? 0 : 0.03 + Math.sin(x * 9.1 + y * 3.7) * 0.025 + Math.sin(y * 7.3 - x * 2.1) * 0.02);
  }
  capGeo.computeVertexNormals();
  const cap = new THREE.Group();
  const capMesh = new THREE.Mesh(capGeo, dirtMat);
  capMesh.rotation.x = -Math.PI / 2;
  cap.add(capMesh);
  const pebble = new THREE.IcosahedronGeometry(1, 0);
  for (let i = 0; i < 9; i++) {
    const r = new THREE.Mesh(pebble, dirtMat);
    r.scale.set(0.05 + (i % 3) * 0.02, 0.04 + (i % 2) * 0.015, 0.05 + ((i + 1) % 3) * 0.015);
    r.position.set(Math.sin(i * 2.4) * 0.45, 0.05, Math.cos(i * 3.1) * 0.45);
    r.rotation.set(i, i * 2, i * 0.5);
    cap.add(r);
  }
  g.add(cap);
  // grade no nível do piso (dá para pisar)
  const grate = std(0x1d2228, 0.75, 0.35);
  for (let i = 0; i < 6; i++) box(O, 0.05, 0.03, grate, 0, H - 0.035, -O / 2 + (O * (i + 0.5)) / 6);
  for (const x of [-O / 4, O / 4]) box(0.05, 0.07, O, grate, x, H - 0.045, 0);
  // alavanca no canto (+x, +z): base, trilho, braço com manopla vermelha e luz de estado
  const LX = H - RIM / 2 + 0.02, LZ = H - RIM / 2 + 0.02;
  const base = new THREE.Mesh(new RoundedBoxGeometry(0.3, 0.14, 0.3, 2, 0.03), dark);
  base.position.set(LX, H + 0.07, LZ);
  g.add(base);
  for (const s of [-1, 1]) box(0.24, 0.2, 0.035, std(0x4a525c, 0.7, 0.35), LX, H + 0.2, LZ + s * 0.06);
  const pivot = new THREE.Group();
  pivot.position.set(LX, H + 0.22, LZ);
  // o braço se inclina para o poço ao puxar (eixo diagonal do canto)
  pivot.rotation.y = Math.PI / 4;
  g.add(pivot);
  const arm = new THREE.Group();
  pivot.add(arm);
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 0.5, 10), std(0xb8c2cc, 0.85, 0.25));
  rod.position.y = 0.25;
  arm.add(rod);
  const knobMat = std(0x500606, 0.2, 0.35, { emissive: 0xff2a2a, emissiveIntensity: 0.6 });
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.06, 14, 10), knobMat);
  knob.position.y = 0.52;
  arm.add(knob);
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.12, 10), std(0x1a1a1a, 0.2, 0.8));
  grip.position.y = 0.42;
  arm.add(grip);
  const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.16, 10), bolt);
  axle.rotation.x = Math.PI / 2;
  pivot.add(axle);
  const light = std(0x0a1a12, 0.1, 0.4, { emissive: 0xffb020, emissiveIntensity: 0.6 });
  const lamp2 = new THREE.Mesh(new THREE.SphereGeometry(0.03, 10, 8), light);
  lamp2.position.set(LX - 0.11, H + 0.15, LZ - 0.11);
  g.add(lamp2);
  const label = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.1), new THREE.MeshStandardMaterial({ map: leverLabel(), roughness: 0.6, emissive: 0xffffff, emissiveMap: leverLabel(), emissiveIntensity: 0.35 }));
  label.rotation.set(-0.9, Math.PI + Math.PI / 4, 0, 'YXZ');
  label.position.set(LX - 0.17, H + 0.05, LZ - 0.17);
  g.add(label);
  // mira da alavanca (invisível, mais fácil de acertar que o braço fino)
  const pick = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.85, 0.5), new THREE.MeshBasicMaterial({ visible: false }));
  pick.position.set(LX, H + 0.42, LZ);
  pick.userData.lever = true;
  g.add(pick);
  g.userData.picks = [pick];
  // ponto de saída dos sedimentos (fundo do poço)
  const nozzle = new THREE.Object3D();
  nozzle.position.set(0, BOT - 0.05, 0);
  g.add(nozzle);
  g.userData.nozzle = nozzle;

  const REST = -0.6, FULL = DEPTH - 0.1;
  let level = -1, last = 0, pullT = -99, pullKind = 0, color = -1;
  const ease = (k: number) => k * k * (3 - 2 * k);
  g.userData.animate = (t: number) => {
    const dt = Math.min(0.1, Math.max(0, t - last));
    last = t;
    if (g.userData.pull) { pullKind = g.userData.pull; pullT = t; g.userData.pull = 0; }
    const since = t - pullT;
    // braço: puxado até o fim (ejeta) ou só um tranco (travado)
    let a = REST;
    if (pullKind === 1 && since < 2.6) a = since < 0.18 ? REST + (0.6 - REST) * ease(since / 0.18) : since < 2 ? 0.6 : 0.6 + (REST - 0.6) * ease(Math.min(1, (since - 2) / 0.6));
    else if (pullKind === 2 && since < 0.6) a = REST + 0.45 * Math.sin(Math.min(1, since / 0.6) * Math.PI) * (since < 0.3 ? 1 : 0.7);
    arm.rotation.z = a;
    // escotilhas: abrem ao ejetar, ficam abertas enquanto as pedras caem
    let open = 0;
    if (pullKind === 1 && since < 3.4) open = since < 0.12 ? 0 : since < 0.45 ? ease((since - 0.12) / 0.33) : since < 2.7 ? 1 : 1 - ease(Math.min(1, (since - 2.7) / 0.7));
    doors[0].rotation.z = open * 1.45;
    doors[1].rotation.z = -open * 1.45;
    // terra: desce rápido quando o fundo abre, sobe aos poucos quando despeja
    const f = Math.max(0, Math.min(1, g.userData.fill ?? 0));
    const target = f;
    if (level < 0) level = target;
    else if (!(pullKind === 1 && since < 0.4 && target < level)) level += (target - level) * Math.min(1, dt * (target < level ? (open > 0.3 ? 2.2 : 6) : 4));
    const h = level * FULL;
    dirt.visible = cap.visible = h > 0.01;
    dirt.scale.y = Math.max(0.001, h);
    dirt.position.y = BOT + 0.03 + h / 2;
    cap.position.y = BOT + 0.03 + h;
    const col = g.userData.fillColor ?? 0x7a5c40;
    if (col !== color) { color = col; dirtMat.color.setHex(col); dirtMat.emissive.setHex(col).multiplyScalar(0.32); }
    // luz: verde no espaço (pode ejetar), âmbar no planeta, vermelha piscando se puxou travada
    const ready = !!g.userData.ready;
    if (pullKind === 2 && since < 1.2) { light.emissive.setHex(0xff2020); light.emissiveIntensity = Math.sin(t * 28) > 0 ? 3 : 0.3; }
    else if (pullKind === 1 && since < 2.6) { light.emissive.setHex(0x9fffd0); light.emissiveIntensity = 2.5 + Math.sin(t * 24); }
    else { light.emissive.setHex(ready ? 0x3cff9e : 0xffb020); light.emissiveIntensity = ready ? 1.4 + Math.sin(t * 3) * 0.5 : 0.7; }
    knobMat.emissiveIntensity = ready && f > 0 ? 0.9 + Math.sin(t * 4) * 0.5 : 0.35;
  };
  return g;
}
