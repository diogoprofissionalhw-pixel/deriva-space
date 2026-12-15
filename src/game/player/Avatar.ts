import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { buildItemModel } from '../resources/itemModels';
import { TOOL_KINDS, toolInHand, type ToolKind } from '../resources/toolModels';
import { muffleBoot } from '../resources/gearModels';
import { helmetArmor, chestArmor, shoulderArmor, legArmor, bootArmor } from '../resources/armorModels';
import { GEAR, type ArmorSet } from '../resources/gear';
import { detailedItem } from '../resources/detailModels';

export type Gender = 'm' | 'f';

export interface Appearance {
  name: string;
  gender: Gender;
  suit: number;
  skin: number;
  hair: number;
  /** 0 curto · 1 longo (rabo de cavalo) · 2 coque */
  hairStyle: number;
}

export const SUIT_COLORS = [0xe8ecf1, 0xff8a2a, 0x3d8bff, 0x34c98a, 0xd64a6a, 0x9a6bff];
export const SKIN_TONES = [0xffdbc4, 0xf1c19d, 0xd9a273, 0xb07a4f, 0x8a5634, 0x5c3a22];
export const HAIR_COLORS = [0x1c1410, 0x4a2e1a, 0x8a5a2c, 0xd8b56a, 0xc0442a, 0xe8e8ec];
export const HAIR_STYLES = ['Curto', 'Longo', 'Coque'];

const KEY = 'deriva.appearance';
export function defaultAppearance(): Appearance {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return { ...baseAppearance('m'), ...JSON.parse(raw) };
  } catch { /* sem armazenamento */ }
  return baseAppearance('m');
}
export function baseAppearance(g: Gender): Appearance {
  return g === 'm'
    ? { name: 'Kael Voss', gender: 'm', suit: SUIT_COLORS[0], skin: SKIN_TONES[2], hair: HAIR_COLORS[1], hairStyle: 0 }
    : { name: 'Kaela Voss', gender: 'f', suit: SUIT_COLORS[0], skin: SKIN_TONES[1], hair: HAIR_COLORS[2], hairStyle: 1 };
}
export function saveAppearance(a: Appearance) {
  try { localStorage.setItem(KEY, JSON.stringify(a)); } catch { /* sem armazenamento */ }
}

const std = (color: number, metal = 0.2, rough = 0.55, extra: Partial<THREE.MeshPhysicalMaterialParameters> = {}) =>
  new THREE.MeshStandardMaterial({ color, metalness: metal, roughness: rough, ...extra });

/** Etiqueta com o nome, acima da cabeça. */
function nameTag(name: string, color: number) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 64;
  const g = c.getContext('2d')!;
  g.font = '600 28px Segoe UI, sans-serif';
  const w = Math.min(240, g.measureText(name).width + 28);
  g.fillStyle = 'rgba(8,14,26,0.7)';
  g.beginPath(); g.roundRect((256 - w) / 2, 10, w, 44, 22); g.fill();
  g.fillStyle = '#' + color.toString(16).padStart(6, '0');
  g.fillRect((256 - w) / 2 + 14, 28, 8, 8);
  g.fillStyle = '#fff'; g.textAlign = 'center'; g.fillText(name, 128 + 6, 42);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthWrite: false, transparent: true }));
  s.scale.set(1.2, 0.3, 1);
  return s;
}

/**
 * Astronauta em 3D (pés em y = 0, ~1,8 m): traje na cor escolhida,
 * rosto e cabelo visíveis pelo capacete, mochila de O₂, animação de
 * caminhada/pulo e o item segurado na mão.
 */
export class Avatar {
  readonly group = new THREE.Group();
  private legs: THREE.Group[] = [];
  private arms: THREE.Group[] = [];
  private head = new THREE.Group();
  private hand = new THREE.Group();
  private phase = 0;
  private heldId = '';
  private tag: THREE.Sprite | null = null;
  /** Tanques de O₂ pendurados no cinto (até 10; aparecem conforme `setBelt`). */
  private belt: THREE.Object3D[] = [];
  /** Equipamento por cima do traje (aparece conforme `setGear`). */
  private boots: THREE.Object3D[] = [];
  private suitBoots: THREE.Object3D[] = [];
  /** Mochila de suporte de vida (o cilindro das costas vai nela). */
  private pack = new THREE.Group();
  /** Peças de armadura e cilindro vestidos agora (tirados a cada `setGear`). */
  private worn: THREE.Object3D[] = [];
  private gearKey = '';

  constructor(public look: Appearance, showName = false) {
    this.build(showName);
  }

  private build(showName: boolean) {
    const a = this.look;
    const f = a.gender === 'f';
    const suit = std(a.suit, 0.12, 0.62);
    const suitSoft = std(new THREE.Color(a.suit).multiplyScalar(0.86).getHex(), 0.05, 0.8);
    const dark = std(0x2b333d, 0.4, 0.5);
    const rubber = std(0x1b1e23, 0, 0.85);
    const metal = std(0xc3ccd6, 0.85, 0.28);
    const metalDark = std(0x6b7682, 0.7, 0.4);
    const accent = std(0xff8a2a, 0.2, 0.5);
    const skin = std(a.skin, 0, 0.75);
    const hair = std(a.hair, 0, 0.85);
    const glowM = (c: number, k = 1.8) => std(0x101010, 0, 0.4, { emissive: c, emissiveIntensity: k });
    const g = this.group;
    const add = (parent: THREE.Object3D, geo: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => {
      const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); o.castShadow = true; parent.add(o); return o;
    };
    const ring = (r: number, t: number) => new THREE.TorusGeometry(r, t, 8, 28);
    /** Junta sanfonada (joelho, cotovelo): anéis empilhados. */
    const bellows = (parent: THREE.Object3D, y: number, r: number, n: number, gap: number) => {
      for (let i = 0; i < n; i++) add(parent, ring(r, r * 0.22), suitSoft, 0, y + (i - (n - 1) / 2) * gap, 0, Math.PI / 2);
    };
    /** Membro torneado (perfil de lathe): de r0 (em cima) a r1 (embaixo). */
    const limb = (r0: number, r1: number, len: number, bulge = 0.12) => {
      const pts: THREE.Vector2[] = [];
      for (let i = 0; i <= 10; i++) { const t = i / 10; pts.push(new THREE.Vector2((r0 + (r1 - r0) * t) * (1 + Math.sin(t * Math.PI) * bulge), -t * len)); }
      return new THREE.LatheGeometry(pts.reverse(), 18);
    };

    // ─── pernas (pivô no quadril) ───
    for (const side of [-1, 1]) {
      const leg = new THREE.Group();
      leg.position.set(side * (f ? 0.11 : 0.12), 0.92, 0);
      add(leg, limb(f ? 0.098 : 0.104, 0.082, 0.4), suit, 0, -0.02);
      bellows(leg, -0.45, 0.078, 3, 0.03);
      add(leg, limb(0.08, 0.07, 0.32), suit, 0, -0.5);
      // joelheira, bolso da coxa com aba e faixa refletiva
      add(leg, new RoundedBoxGeometry(0.11, 0.12, 0.04, 2, 0.015), dark, 0, -0.45, 0.075);
      add(leg, new RoundedBoxGeometry(0.08, 0.08, 0.02, 2, 0.008), accent, 0, -0.45, 0.095);
      add(leg, new RoundedBoxGeometry(0.1, 0.13, 0.05, 2, 0.015), suitSoft, side * 0.085, -0.2, 0.02, 0, side * 0.5);
      add(leg, new RoundedBoxGeometry(0.105, 0.035, 0.055, 2, 0.01), dark, side * 0.087, -0.14, 0.022, 0, side * 0.5);
      add(leg, new THREE.CylinderGeometry(0.083, 0.083, 0.025, 18, 1, true), glowM(0xdfe8f0, 0.25), 0, -0.68);
      // tornozelo e bota (cano, sola com cravos, biqueira e fivela)
      add(leg, ring(0.074, 0.014), metal, 0, -0.81, 0, Math.PI / 2);
      const boot = new THREE.Group();
      boot.position.set(0, -0.86, 0.04);
      add(boot, new RoundedBoxGeometry(0.15, 0.1, 0.25, 2, 0.04), std(0xe6e9ed, 0.1, 0.6), 0, 0.01, 0);
      add(boot, new THREE.CylinderGeometry(0.085, 0.08, 0.1, 18), std(0xe6e9ed, 0.1, 0.6), 0, 0.06, -0.04);
      add(boot, new RoundedBoxGeometry(0.16, 0.035, 0.27, 2, 0.012), rubber, 0, -0.045, 0.002);
      for (let i = 0; i < 5; i++) add(boot, new THREE.BoxGeometry(0.15, 0.012, 0.018), rubber, 0, -0.066, -0.1 + i * 0.05);
      add(boot, new RoundedBoxGeometry(0.15, 0.06, 0.07, 2, 0.02), dark, 0, 0.0, 0.095);
      add(boot, new THREE.BoxGeometry(0.155, 0.02, 0.05), accent, 0, 0.065, 0.01);
      add(boot, new THREE.BoxGeometry(0.03, 0.03, 0.012), metal, side * 0.08, 0.065, 0.01, 0, Math.PI / 2);
      leg.add(boot);
      this.suitBoots.push(boot);
      const gearBoot = muffleBoot(side);
      gearBoot.position.set(0, -0.86, 0.04);
      gearBoot.visible = false;
      leg.add(gearBoot);
      this.boots.push(gearBoot);
      g.add(leg);
      this.legs.push(leg);
    }

    // ─── quadril, cintura e tronco rígido ───
    add(g, new RoundedBoxGeometry(f ? 0.36 : 0.34, 0.2, 0.22, 3, 0.07), suit, 0, 0.98, 0);
    add(g, new THREE.TorusGeometry(f ? 0.19 : 0.2, 0.022, 8, 32), metal, 0, 1.075, 0, Math.PI / 2).scale.set(1, 0.68, 1);
    // cinto com fivela e bolsinhas
    add(g, new RoundedBoxGeometry(f ? 0.38 : 0.37, 0.055, 0.245, 2, 0.025), dark, 0, 1.03, 0);
    add(g, new RoundedBoxGeometry(0.07, 0.05, 0.02, 2, 0.008), metal, 0, 1.03, 0.125);
    for (const side of [-1, 1]) add(g, new RoundedBoxGeometry(0.08, 0.09, 0.05, 2, 0.015), suitSoft, side * 0.13, 0.98, 0.1);
    const torso = add(g, new RoundedBoxGeometry(f ? 0.4 : 0.48, 0.5, 0.27, 4, 0.11), suit, 0, 1.3, 0);
    if (f) torso.scale.set(1, 1, 1.02);
    // placa do peito (casco rígido) com bordas
    add(g, new RoundedBoxGeometry(f ? 0.34 : 0.4, 0.26, 0.05, 3, 0.04), suitSoft, 0, 1.38, 0.12);
    add(g, new THREE.BoxGeometry(f ? 0.405 : 0.485, 0.035, 0.275), accent, 0, 1.5, 0);
    // módulo de controle no peito: caixa, tela acesa, botões, botões giratórios
    const dcm = new THREE.Group();
    dcm.position.set(0, 1.27, 0.165);
    g.add(dcm);
    add(dcm, new RoundedBoxGeometry(0.22, 0.13, 0.06, 2, 0.015), dark);
    add(dcm, new THREE.PlaneGeometry(0.09, 0.05), glowM(0x6fe3ff, 1.6), -0.045, 0.02, 0.031);
    for (const [x, c] of [[0.04, 0x3cff9e], [0.065, 0xffb84d], [0.09, 0xff4d5e]] as [number, number][]) add(dcm, new THREE.SphereGeometry(0.009, 8, 6), glowM(c, 2.5), x, 0.035, 0.03);
    for (const x of [0.045, 0.085]) add(dcm, new THREE.CylinderGeometry(0.016, 0.016, 0.02, 12), metal, x, -0.025, 0.035, Math.PI / 2);
    for (let i = 0; i < 4; i++) add(dcm, new THREE.BoxGeometry(0.018, 0.012, 0.01), metalDark, -0.08 + i * 0.024, -0.04, 0.032);
    // engates das mangueiras (azul e vermelho) com as mangueiras indo para a mochila
    const hoseB = std(0x2a74d8, 0.1, 0.55), hoseR = std(0xd8402a, 0.1, 0.55);
    for (const [side, hm] of [[-1, hoseB], [1, hoseR]] as [number, THREE.Material][]) {
      add(g, new THREE.CylinderGeometry(0.026, 0.026, 0.04, 12), metal, side * 0.13, 1.22, 0.15, Math.PI / 2);
      add(g, new THREE.CylinderGeometry(0.02, 0.02, 0.03, 12), hm, side * 0.13, 1.22, 0.175, Math.PI / 2);
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.13, 1.22, 0.18), new THREE.Vector3(side * 0.2, 1.17, 0.17), new THREE.Vector3(side * 0.27, 1.14, 0.06),
        new THREE.Vector3(side * 0.27, 1.18, -0.12), new THREE.Vector3(side * 0.18, 1.2, -0.22),
      ]);
      add(g, new THREE.TubeGeometry(curve, 24, 0.016, 8, false), hm);
    }
    // ombros: rolamentos de metal e emblemas
    for (const side of [-1, 1]) {
      add(g, new THREE.PlaneGeometry(0.07, 0.045), side > 0 ? std(0x2a5ad8, 0.1, 0.5) : std(0xff8a2a, 0.1, 0.5), side * (f ? 0.205 : 0.245), 1.4, 0.0, 0, side * Math.PI / 2);
    }
    // gola rígida (anel do pescoço) — o capacete encaixa nela
    add(g, new THREE.TorusGeometry(0.15, 0.035, 10, 32), metalDark, 0, 1.56, 0, Math.PI / 2);
    add(g, new THREE.TorusGeometry(0.155, 0.012, 8, 32), accent, 0, 1.585, 0, Math.PI / 2);

    // ─── mochila de suporte de vida ───
    const pack = this.pack;
    pack.position.set(0, 1.32, -0.21);
    g.add(pack);
    const shell = std(0xd8dde3, 0.3, 0.5);
    add(pack, new RoundedBoxGeometry(0.4, 0.48, 0.16, 3, 0.05), shell);
    add(pack, new RoundedBoxGeometry(0.34, 0.12, 0.03, 2, 0.01), dark, 0, 0.15, -0.08);
    for (let i = 0; i < 6; i++) add(pack, new THREE.BoxGeometry(0.3, 0.008, 0.012), metalDark, 0, 0.11 + i * 0.016, -0.096);
    for (const x of [-0.1, 0.1]) {
      add(pack, new THREE.CapsuleGeometry(0.058, 0.28, 6, 16), std(0x6fa8c8, 0.5, 0.35), x, -0.06, -0.1);
      add(pack, ring(0.06, 0.009), rubber, x, -0.02, -0.1, Math.PI / 2);
      add(pack, ring(0.06, 0.009), rubber, x, -0.14, -0.1, Math.PI / 2);
      add(pack, new THREE.CylinderGeometry(0.022, 0.026, 0.05, 10), metal, x, 0.13, -0.1);
      add(pack, new THREE.TorusGeometry(0.022, 0.006, 6, 12), accent, x, 0.16, -0.1, Math.PI / 2);
    }
    for (const side of [-1, 1]) add(pack, new THREE.TorusGeometry(0.05, 0.012, 6, 14, Math.PI), dark, side * 0.205, 0.05, 0, 0, Math.PI / 2, Math.PI / 2);
    add(pack, new THREE.BoxGeometry(0.2, 0.014, 0.01), glowM(0x3cff9e, 1.6), 0, -0.22, -0.082);

    // cinto de tanques de O₂: dos lados e atrás, abaixo da mochila
    const tankMat = std(0x7fdcff, 0.35, 0.3, { emissive: 0x0c4a66 }), capMat = std(0xff8a2a, 0.2, 0.5);
    const tankGeo = new THREE.CapsuleGeometry(0.046, 0.13, 4, 12), capGeo = new THREE.CylinderGeometry(0.03, 0.03, 0.035, 10);
    const bandGeo = new THREE.TorusGeometry(0.047, 0.007, 6, 14);
    for (let i = 0; i < 10; i++) {
      const ang = THREE.MathUtils.degToRad(62 + (i * 236) / 9);
      const t = new THREE.Group();
      t.position.set(Math.sin(ang) * (f ? 0.235 : 0.245), 0.98, Math.cos(ang) * 0.185);
      t.add(new THREE.Mesh(tankGeo, tankMat));
      const band = new THREE.Mesh(bandGeo, rubber); band.rotation.x = Math.PI / 2; t.add(band);
      const cap = new THREE.Mesh(capGeo, capMat);
      cap.position.y = 0.13;
      t.add(cap);
      t.visible = false;
      g.add(t);
      this.belt.push(t);
    }

    // ─── braços (pivô no ombro) ───
    for (const side of [-1, 1]) {
      const arm = new THREE.Group();
      arm.position.set(side * (f ? 0.25 : 0.3), 1.5, 0);
      add(arm, limb(f ? 0.07 : 0.078, 0.064, 0.28), suit, 0, -0.03);
      // rolamento do ombro
      add(arm, ring(f ? 0.074 : 0.082, 0.018), metal, 0, -0.06, 0, Math.PI / 2);
      add(arm, new THREE.BoxGeometry(0.02, 0.2, 0.02), accent, side * 0.07, -0.17, 0);
      bellows(arm, -0.33, 0.062, 3, 0.026);
      add(arm, limb(0.064, 0.056, 0.22), suit, 0, -0.37);
      // punho: anel de engate de metal com trava laranja
      add(arm, ring(0.058, 0.014), metal, 0, -0.6, 0, Math.PI / 2);
      add(arm, ring(0.06, 0.008), accent, 0, -0.585, 0, Math.PI / 2);
      if (side === -1) {
        // computador de pulso com tela acesa
        add(arm, new RoundedBoxGeometry(0.075, 0.1, 0.035, 2, 0.01), dark, 0, -0.5, 0.06);
        add(arm, new THREE.PlaneGeometry(0.055, 0.07), glowM(0x5eead4, 1.6), 0, -0.5, 0.078);
      }
      // luva: manopla, palma, dedos e polegar
      const hand = new THREE.Group();
      hand.position.y = -0.64;
      arm.add(hand);
      add(hand, new THREE.CylinderGeometry(0.058, 0.05, 0.06, 14), rubber, 0, 0.03);
      add(hand, new RoundedBoxGeometry(0.085, 0.08, 0.05, 2, 0.02), dark, 0, -0.03, 0.005);
      for (let i = 0; i < 4; i++) add(hand, new THREE.CapsuleGeometry(0.011, 0.045, 4, 8), dark, -0.03 + i * 0.02, -0.09, 0.012, 0.25);
      add(hand, new THREE.CapsuleGeometry(0.012, 0.035, 4, 8), dark, -side * 0.045, -0.035, 0.03, 0.6, 0, side * 0.6);
      add(hand, new RoundedBoxGeometry(0.07, 0.04, 0.012, 2, 0.005), metalDark, 0, -0.02, -0.024);
      arm.rotation.z = side * 0.12;
      if (side === 1) { this.hand.position.set(0, -0.66, 0.06); arm.add(this.hand); }
      g.add(arm);
      this.arms.push(arm);
    }

    // ─── cabeça: rosto, cabelo e capacete ───
    this.head.position.y = 1.7;
    g.add(this.head);
    const face = add(this.head, new THREE.SphereGeometry(0.115, 24, 18), skin);
    face.scale.set(f ? 0.92 : 1, 1.08, 0.98);
    // olhos (branco, íris e pupila), sobrancelhas, nariz e boca
    const white = std(0xf4f4f0, 0, 0.4), iris = std(0x3a6a8a, 0, 0.3), pupil = std(0x0a0a0a, 0, 0.2);
    for (const x of [-0.04, 0.04]) {
      add(this.head, new THREE.SphereGeometry(0.018, 10, 8), white, x, 0.015, 0.098).scale.set(1, 0.75, 0.5);
      add(this.head, new THREE.SphereGeometry(0.009, 8, 6), iris, x, 0.015, 0.106);
      add(this.head, new THREE.SphereGeometry(0.0045, 6, 4), pupil, x, 0.015, 0.111);
      add(this.head, new RoundedBoxGeometry(0.035, 0.008, 0.01, 1, 0.003), hair, x, 0.04, 0.1, 0, 0, x > 0 ? -0.12 : 0.12);
    }
    add(this.head, new THREE.SphereGeometry(0.014, 8, 6), skin, 0, -0.008, 0.113).scale.set(1, 1.2, 1);
    add(this.head, new THREE.CapsuleGeometry(0.006, 0.025, 4, 6), std(0x8a4a44, 0, 0.6), 0, -0.045, 0.104, 0, 0, Math.PI / 2);
    for (const x of [-1, 1]) add(this.head, new THREE.SphereGeometry(0.02, 8, 6), skin, x * (f ? 0.105 : 0.113), 0.0, 0).scale.set(0.5, 1, 0.8);
    const cap = add(this.head, new THREE.SphereGeometry(0.125, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), hair, 0, 0.015, -0.012);
    cap.rotation.x = -0.35;
    if (a.hairStyle === 1) {
      add(this.head, new THREE.CapsuleGeometry(0.04, 0.16, 6, 10), hair, 0, -0.05, -0.12, 0.35);
    } else if (a.hairStyle === 2) {
      add(this.head, new THREE.SphereGeometry(0.055, 12, 10), hair, 0, 0.08, -0.11);
    }
    // capacete: casco rígido atrás e em cima, viseira de vidro na frente
    // casco cobre tudo menos uma janela de ~150° na frente (+z fica em phi = 90°)
    const win = THREE.MathUtils.degToRad(150);
    const shellGeo = new THREE.SphereGeometry(0.205, 32, 18, Math.PI / 2 + win / 2, Math.PI * 2 - win, 0, Math.PI * 0.64);
    add(this.head, shellGeo, std(0xe8ecf0, 0.2, 0.4, { side: THREE.DoubleSide }), 0, 0.01, 0);
    // borda da janela: dois arcos verticais e um em cima
    for (const sgn of [-1, 1]) {
      const ph = Math.PI / 2 + sgn * win / 2;
      const arc = add(this.head, new THREE.TorusGeometry(0.205, 0.013, 6, 24, Math.PI * 0.64), metalDark, 0, 0.01, 0);
      arc.rotation.set(0, ph - Math.PI / 2 + Math.PI / 2, Math.PI / 2);
      arc.rotation.order = 'YXZ';
      arc.rotation.y = -ph + Math.PI;
    }
    const visor = new THREE.Mesh(new THREE.SphereGeometry(0.2, 28, 20), new THREE.MeshPhysicalMaterial({ color: 0xbfe8ff, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.2, clearcoat: 1, depthWrite: false }));
    visor.position.y = 0.01;
    this.head.add(visor);
    // borda da viseira, anel de encaixe, lanternas dos lados, câmera e antena
    add(this.head, new THREE.CylinderGeometry(0.17, 0.165, 0.05, 32, 1, true), metal, 0, -0.17, 0);
    for (const side of [-1, 1]) {
      const lampBox = new THREE.Group();
      lampBox.position.set(side * 0.19, 0.05, 0.03);
      this.head.add(lampBox);
      add(lampBox, new RoundedBoxGeometry(0.05, 0.05, 0.1, 2, 0.012), dark);
      add(lampBox, new THREE.CircleGeometry(0.018, 14), glowM(0xfff1c0, 3), 0, 0, 0.051);
    }
    add(this.head, new THREE.CylinderGeometry(0.012, 0.012, 0.03, 10), dark, 0.12, 0.16, 0.07, Math.PI / 2);
    add(this.head, new THREE.CylinderGeometry(0.004, 0.004, 0.14, 6), metalDark, -0.12, 0.22, -0.08, -0.2);
    add(this.head, new THREE.SphereGeometry(0.01, 8, 6), glowM(0xff4d5e, 2.5), -0.12 - 0.014, 0.29, -0.094);

    if (showName) {
      this.tag = nameTag(a.name, a.suit);
      this.tag.position.y = 2.15;
      g.add(this.tag);
    }
  }

  /** Veste o equipamento (ids dos itens vestidos). */
  setGear(ids: string[]) {
    const key = [...ids].sort().join(',');
    if (key === this.gearKey) return;
    this.gearKey = key;
    for (const o of this.worn) o.removeFromParent();
    this.worn = [];
    const put = (parent: THREE.Object3D, o: THREE.Object3D) => { parent.add(o); this.worn.push(o); };
    const boots = ids.includes('bota_abafadora');
    let armorBoots = false;
    for (const id of ids) {
      const g = GEAR[id];
      if (!g) continue;
      const set = g.set as ArmorSet | undefined;
      if (set && g.slot === 'capacete') put(this.head, helmetArmor(set));
      else if (set && g.slot === 'peitoral') {
        put(this.group, chestArmor(set));
        this.arms.forEach((arm, i) => put(arm, shoulderArmor(set, i === 0 ? -1 : 1)));
      } else if (set && g.slot === 'pernas') this.legs.forEach((leg, i) => put(leg, legArmor(set, i === 0 ? -1 : 1)));
      else if (set && g.slot === 'botas') { armorBoots = true; this.legs.forEach((leg) => put(leg, bootArmor(set))); }
      else if (g.slot === 'costas') {
        // o cilindro grande preso no meio da mochila
        const t = detailedItem(id);
        if (t) { t.scale.setScalar(0.62); t.position.set(0, -0.02, -0.16); put(this.pack, t); }
      }
    }
    this.boots.forEach((b) => (b.visible = boots));
    this.suitBoots.forEach((b) => (b.visible = !boots && !armorBoots));
  }

  /** Mostra `n` tanques no cinto. */
  setBelt(n: number) { this.belt.forEach((t, i) => (t.visible = i < n)); }

  setHeld(id: string) {
    if (id === this.heldId) return;
    this.heldId = id;
    this.hand.clear();
    if (!id) return;
    if ((TOOL_KINDS as string[]).includes(id)) { this.hand.add(toolInHand(id as ToolKind)); return; }
    const m = buildItemModel(id);
    const s = new THREE.Box3().setFromObject(m).getBoundingSphere(new THREE.Sphere());
    m.position.sub(s.center);
    const w = new THREE.Group();
    w.add(m);
    w.scale.setScalar(0.16 / Math.max(0.05, s.radius));
    this.hand.add(w);
  }

  /** Anima caminhada (speed em m/s), pulo e o olhar (pitch). */
  animate(dt: number, speed: number, grounded: boolean, pitch: number) {
    const k = Math.min(1, speed / 4);
    this.phase += dt * (4 + speed * 1.6) * (k > 0.05 ? 1 : 0);
    const swing = Math.sin(this.phase) * 0.65 * k;
    const air = grounded ? 0 : 1;
    this.legs[0].rotation.x = swing - air * 0.4;
    this.legs[1].rotation.x = -swing + air * 0.2;
    this.arms[0].rotation.x = -swing * 0.8 - air * 0.6;
    this.arms[1].rotation.x = swing * 0.8 - air * 0.6 - 0.25;
    this.head.rotation.x = -pitch * 0.5;
    this.group.position.y = grounded ? Math.abs(Math.cos(this.phase)) * 0.03 * k : 0;
  }
}
