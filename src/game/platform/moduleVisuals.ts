import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { ModuleId } from './modules';
import { MODULES } from './modules';
import { model } from '../resources/models';

const CELL = 2.4;
const BASE = -CELL / 2; // módulos ficam apoiados no piso da célula de baixo

/** Caixa de colisão dos módulos: largura (x/z) e altura a partir do piso. */
export const MODULE_BOX: Record<Exclude<ModuleId, 'estrutura'>, { w: number; h: number }> = {
  rede: { w: CELL, h: 0.3 }, bau: { w: 1.1, h: 0.85 }, silo: { w: 1.5, h: 2.25 },
  capsula: { w: 1.7, h: 2.3 }, fabricador: { w: 1.8, h: 1.25 }, painel_solar: { w: 0.5, h: 1.6 },
  gerador: { w: 1.5, h: 2.1 }, coletor_h: { w: 1.2, h: 2.2 }, tanque_algas: { w: 1.5, h: 2.1 },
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
  const def = MODULES[type];
  const g = new THREE.Group();
  const body = std(def.cor, 0.35, 0.5);
  const dark = std(0x232a33, 0.7, 0.35);
  const white = std(0xdfe5ec, 0.2, 0.45);
  const add = <T extends THREE.Object3D>(o: T, x = 0, y = 0, z = 0): T => { o.position.set(x, BASE + y, z); g.add(o); return o; };
  const mesh = (geo: THREE.BufferGeometry, mat: THREE.Material) => new THREE.Mesh(geo, mat);
  // base comum: pedestal arredondado
  add(mesh(new RoundedBoxGeometry(Math.min(1.9, MODULE_BOX[type as keyof typeof MODULE_BOX].w + 0.3), 0.12, Math.min(1.9, MODULE_BOX[type as keyof typeof MODULE_BOX].w + 0.3), 2, 0.04), dark), 0, 0.06, 0);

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
    case 'silo': {
      // tanque de pé com funil em cima (onde se joga a terra), visor do nível na frente (+z),
      // painel com o botão vermelho de ejetar ao lado e a calha de saída atrás
      const accent = std(0xff8c1a, 0.3, 0.4);
      const H = 1.45, Y0 = 0.14, R = 0.58;
      add(mesh(new THREE.CylinderGeometry(R, R, H, 28), body), 0, Y0 + H / 2, 0);
      for (const y of [Y0 + 0.08, Y0 + H * 0.5, Y0 + H - 0.06]) add(mesh(new THREE.TorusGeometry(R + 0.012, 0.035, 8, 32), dark), 0, y, 0).rotation.x = Math.PI / 2;
      add(mesh(new THREE.TorusGeometry(R + 0.016, 0.022, 6, 32), accent), 0, Y0 + H * 0.5 + 0.09, 0).rotation.x = Math.PI / 2;
      // ombro e funil
      add(mesh(new THREE.CylinderGeometry(0.3, R, 0.32, 28), white), 0, Y0 + H + 0.16, 0);
      add(mesh(new THREE.CylinderGeometry(0.46, 0.26, 0.26, 28, 1, true), std(0x9aa6b4, 0.7, 0.35, { side: THREE.DoubleSide })), 0, Y0 + H + 0.45, 0);
      add(mesh(new THREE.CircleGeometry(0.26, 24), std(0x0e0c0a, 0.2, 0.9)), 0, Y0 + H + 0.33, 0).rotation.x = -Math.PI / 2;
      add(mesh(new THREE.TorusGeometry(0.46, 0.025, 8, 32), glow), 0, Y0 + H + 0.58, 0).rotation.x = Math.PI / 2;
      // visor do nível (frente): moldura, vidro escuro e a terra subindo por dentro
      const VH = 1.08, VY = Y0 + 0.2;
      add(mesh(new RoundedBoxGeometry(0.3, VH + 0.1, 0.1, 2, 0.03), dark), 0, VY + VH / 2, R - 0.02);
      add(mesh(new THREE.PlaneGeometry(0.2, VH), std(0x050608, 0.1, 0.2)), 0, VY + VH / 2, R + 0.035);
      const dirtMat = std(0x7a5c40, 0, 0.95, { emissive: 0x3a2410, emissiveIntensity: 0.25 });
      const dirt = add(mesh(new THREE.PlaneGeometry(0.2, 1), dirtMat), 0, VY, R + 0.04);
      const level = add(mesh(new THREE.PlaneGeometry(0.22, 0.018), glow), 0, VY, R + 0.045);
      for (let i = 1; i < 4; i++) add(mesh(new THREE.PlaneGeometry(0.05, 0.008), white), 0.13, VY + (VH * i) / 4, R + 0.042);
      add(mesh(new THREE.PlaneGeometry(0.2, VH), glass(0xbfe8ff, 0.18)), 0, VY + VH / 2, R + 0.05);
      // painel de ejeção (+x): botão vermelho com aro amarelo e luz de "pronto"
      add(mesh(new RoundedBoxGeometry(0.12, 0.42, 0.34, 2, 0.03), dark), R + 0.02, Y0 + 0.95, 0);
      add(mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.03, 20), std(0xffd23f, 0.3, 0.4)), R + 0.09, Y0 + 1.0, 0).rotation.z = Math.PI / 2;
      const btnMat = std(0x400404, 0.1, 0.4, { emissive: 0xff2020, emissiveIntensity: 1 });
      const btn = add(mesh(new THREE.CylinderGeometry(0.06, 0.065, 0.05, 18), btnMat), R + 0.115, Y0 + 1.0, 0);
      btn.rotation.z = Math.PI / 2;
      const ready = std(0x08202a, 0.1, 0.4, { emissive: 0x3cff9e, emissiveIntensity: 0 });
      add(mesh(new THREE.SphereGeometry(0.025, 10, 8), ready), R + 0.09, Y0 + 0.82, 0.09);
      for (let i = 0; i < 3; i++) add(mesh(new THREE.BoxGeometry(0.01, 0.012, 0.16), white), R + 0.085, Y0 + 1.12 + i * 0.03, 0);
      // calha de saída (atrás, -z): cano que sai do tanque, sobe e termina numa boca com anel
      const pipe = std(0x9aa6b4, 0.75, 0.3);
      const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(0, Y0 + 0.55, -R + 0.05), new THREE.Vector3(0, Y0 + 0.6, -R - 0.25), new THREE.Vector3(0, Y0 + 0.9, -R - 0.45), new THREE.Vector3(0, Y0 + 1.25, -R - 0.55)]);
      const tube = add(mesh(new THREE.TubeGeometry(curve, 24, 0.09, 12, false), pipe), 0, 0, 0);
      tube.position.y = BASE;
      const mouth = add(mesh(new THREE.CylinderGeometry(0.15, 0.1, 0.16, 18, 1, true), std(0x3a4049, 0.6, 0.4, { side: THREE.DoubleSide })), 0, Y0 + 1.32, -R - 0.57);
      mouth.rotation.x = -0.25;
      const ring = add(mesh(new THREE.TorusGeometry(0.15, 0.02, 8, 24), glow), 0, Y0 + 1.4, -R - 0.59);
      ring.rotation.x = Math.PI / 2 - 0.25;
      const nozzle = new THREE.Object3D();
      add(nozzle, 0, Y0 + 1.42, -R - 0.6);
      g.updateMatrixWorld(true);
      nozzle.lookAt(nozzle.position.clone().add(new THREE.Vector3(0, 0.75, -1)));
      g.userData.nozzle = nozzle;
      let shown = -1, ejectT = 0;
      g.userData.animate = (t: number) => {
        const f = Math.max(0, Math.min(1, g.userData.fill ?? 0));
        if (f !== shown) {
          shown = f;
          dirt.visible = f > 0.002;
          dirt.scale.y = Math.max(0.001, f * VH);
          dirt.position.y = BASE + VY + (f * VH) / 2;
          level.position.y = BASE + VY + f * VH;
        }
        // depois de ejetar, o botão e o anel da calha piscam por um tempo
        if (g.userData.ejected) { ejectT = t; g.userData.ejected = false; }
        const e = Math.max(0, 1 - (t - ejectT) / 2.5);
        btnMat.emissiveIntensity = e > 0 ? 3 + Math.sin(t * 30) * 1.5 : f > 0 ? 1 + Math.sin(t * 2.5) * 0.6 : 0.35;
        (ring.material as THREE.MeshStandardMaterial).emissiveIntensity = e > 0 ? 3 * e + 1 : (ring.material as THREE.MeshStandardMaterial).emissiveIntensity;
        ready.emissiveIntensity = f >= 0.999 ? (Math.sin(t * 6) > 0 ? 2 : 0.2) : f > 0 ? 1.4 : 0.15;
        ready.emissive.setHex(f >= 0.999 ? 0xff4040 : 0x3cff9e);
      };
      break;
    }
    case 'capsula': {
      add(mesh(new THREE.CapsuleGeometry(0.72, 0.8, 8, 24), white), 0, 1.15, 0);
      const band = add(mesh(new THREE.TorusGeometry(0.74, 0.06, 8, 32), std(0xff8c1a, 0.3, 0.4)), 0, 1.15, 0);
      band.rotation.x = Math.PI / 2;
      const win = add(mesh(new THREE.CircleGeometry(0.32, 24), std(0x0b2a3a, 0.2, 0.1, { emissive: 0x2ec8ff, emissiveIntensity: 0.9 })), 0, 1.35, 0.735);
      win.lookAt(win.position.clone().add(new THREE.Vector3(0, 0, 1)));
      add(mesh(new THREE.TorusGeometry(0.34, 0.04, 8, 24), dark), 0, 1.35, 0.72);
      add(mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.6), dark), 0.3, 2.3, 0);
      const beacon = add(mesh(new THREE.SphereGeometry(0.06, 10, 6), std(0x330000, 0, 0.5, { emissive: 0xff2030, emissiveIntensity: 2 })), 0.3, 2.62, 0);
      for (const sx of [-1, 1]) add(mesh(new THREE.BoxGeometry(0.12, 0.5, 0.3), dark), sx * 0.8, 0.35, 0);
      // medidor da energia limpa guardada (central de energia): 6 barras abaixo da janela
      add(mesh(new RoundedBoxGeometry(0.62, 0.2, 0.06, 2, 0.02), dark), 0, 0.84, 0.69);
      const cells: THREE.MeshStandardMaterial[] = [];
      for (let i = 0; i < 6; i++) {
        const m = std(0x08202a, 0.1, 0.4, { emissive: 0x2ee6ff, emissiveIntensity: 0 });
        cells.push(m);
        add(mesh(new THREE.BoxGeometry(0.07, 0.13, 0.02), m), -0.225 + i * 0.09, 0.84, 0.725);
      }
      g.userData.animate = (t: number, _eff: number, charge = 0) => {
        (beacon.material as THREE.MeshStandardMaterial).emissiveIntensity = Math.sin(t * 4) > 0.6 ? 3 : 0.2;
        const lit = charge * 6;
        cells.forEach((m, i) => { const k = Math.min(1, Math.max(0, lit - i)); m.emissiveIntensity = k * 1.8 + (k > 0 && k < 1 ? Math.sin(t * 6) * 0.4 : 0); });
      };
      break;
    }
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
    case 'tanque_algas': {
      add(mesh(new THREE.CylinderGeometry(0.66, 0.66, 0.2, 24), dark), 0, 0.22, 0);
      add(mesh(new THREE.CylinderGeometry(0.6, 0.6, 1.4, 24, 1, true), glass(0x3cff9e, 0.28)), 0, 1.02, 0);
      add(mesh(new THREE.CylinderGeometry(0.56, 0.56, 1.3, 20), std(0x0b4d2a, 0, 0.6, { emissive: 0x13a64f, emissiveIntensity: 0.5, transparent: true, opacity: 0.75 })), 0, 1.0, 0);
      add(mesh(new THREE.CylinderGeometry(0.66, 0.66, 0.2, 24), dark), 0, 1.8, 0);
      const bubbles: THREE.Mesh[] = [];
      const bMat = std(0xffffff, 0, 0.2, { emissive: 0xb8ffd8, emissiveIntensity: 1 });
      for (let i = 0; i < 10; i++) { const b = add(mesh(new THREE.SphereGeometry(0.04, 8, 6), bMat), (Math.random() - 0.5) * 0.7, 0.4 + Math.random() * 1.2, (Math.random() - 0.5) * 0.7); bubbles.push(b); }
      g.userData.animate = (_t: number, e: number) => { for (const b of bubbles) { b.position.y += 0.012 * (0.3 + e); if (b.position.y > BASE + 1.65) b.position.y = BASE + 0.4; } };
      break;
    }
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
      g.userData.animate = (t: number) => {
        const thrust = g.userData.thrust ?? 0;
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
