import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { buildItemModel } from '../resources/itemModels';
import { TOOL_KINDS, toolInHand, type ToolKind } from '../resources/toolModels';
import { muffleBoot } from '../resources/gearModels';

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

  constructor(public look: Appearance, showName = false) {
    this.build(showName);
  }

  private build(showName: boolean) {
    const a = this.look;
    const f = a.gender === 'f';
    const suit = std(a.suit, 0.15, 0.6);
    const dark = std(0x2b333d, 0.4, 0.5);
    const accent = std(0xff8a2a, 0.2, 0.5);
    const skin = std(a.skin, 0, 0.75);
    const hair = std(a.hair, 0, 0.85);
    const g = this.group;

    // pernas (pivô no quadril)
    for (const side of [-1, 1]) {
      const leg = new THREE.Group();
      leg.position.set(side * (f ? 0.11 : 0.12), 0.92, 0);
      const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(f ? 0.085 : 0.09, 0.38, 6, 12), suit);
      thigh.position.y = -0.24;
      leg.add(thigh);
      const shin = new THREE.Mesh(new THREE.CapsuleGeometry(0.08, 0.3, 6, 12), suit);
      shin.position.y = -0.62;
      leg.add(shin);
      const boot = new THREE.Mesh(new RoundedBoxGeometry(0.16, 0.12, 0.26, 2, 0.04), dark);
      boot.position.set(0, -0.86, 0.04);
      leg.add(boot);
      this.suitBoots.push(boot);
      const gearBoot = muffleBoot(side);
      gearBoot.position.set(0, -0.86, 0.04);
      gearBoot.visible = false;
      leg.add(gearBoot);
      this.boots.push(gearBoot);
      const knee = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), accent);
      knee.position.set(0, -0.44, 0.07);
      leg.add(knee);
      g.add(leg);
      this.legs.push(leg);
    }
    // quadril e tronco
    const hips = new THREE.Mesh(new RoundedBoxGeometry(f ? 0.36 : 0.34, 0.2, 0.22, 3, 0.07), suit);
    hips.position.y = 0.98;
    g.add(hips);
    const torso = new THREE.Mesh(new RoundedBoxGeometry(f ? 0.4 : 0.48, 0.5, 0.26, 3, 0.1), suit);
    torso.position.y = 1.3;
    if (f) torso.scale.set(1, 1, 1.02);
    g.add(torso);
    const belt = new THREE.Mesh(new RoundedBoxGeometry(f ? 0.38 : 0.36, 0.06, 0.24, 2, 0.03), dark);
    belt.position.y = 1.07;
    g.add(belt);
    const panel = new THREE.Mesh(new RoundedBoxGeometry(0.18, 0.12, 0.03, 2, 0.01), dark);
    panel.position.set(0, 1.34, 0.135);
    g.add(panel);
    for (const [x, c] of [[-0.05, 0x3cff9e], [0, 0x6fe3ff], [0.05, 0xffb84d]] as [number, number][]) {
      const l = new THREE.Mesh(new THREE.SphereGeometry(0.013, 8, 6), new THREE.MeshBasicMaterial({ color: c }));
      l.position.set(x, 1.34, 0.152);
      g.add(l);
    }
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(f ? 0.405 : 0.485, 0.04, 0.265), accent);
    stripe.position.y = 1.47;
    g.add(stripe);
    // mochila com tanques de O₂
    const pack = new THREE.Mesh(new RoundedBoxGeometry(0.36, 0.44, 0.16, 3, 0.05), std(0xd8dde3, 0.3, 0.5));
    pack.position.set(0, 1.32, -0.2);
    g.add(pack);
    for (const x of [-0.09, 0.09]) {
      const tank = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.3, 6, 12), std(0x6fa8c8, 0.5, 0.35));
      tank.position.set(x, 1.32, -0.29);
      g.add(tank);
    }
    // cinto de tanques de O₂: dos lados e atrás, abaixo da mochila
    const tankMat = std(0x7fdcff, 0.35, 0.3, { emissive: 0x0c4a66 }), capMat = std(0xff8a2a, 0.2, 0.5);
    const tankGeo = new THREE.CapsuleGeometry(0.046, 0.13, 4, 12), capGeo = new THREE.CylinderGeometry(0.03, 0.03, 0.035, 10);
    for (let i = 0; i < 10; i++) {
      const ang = THREE.MathUtils.degToRad(62 + (i * 236) / 9);
      const t = new THREE.Group();
      t.position.set(Math.sin(ang) * (f ? 0.235 : 0.245), 0.98, Math.cos(ang) * 0.185);
      t.add(new THREE.Mesh(tankGeo, tankMat));
      const cap = new THREE.Mesh(capGeo, capMat);
      cap.position.y = 0.13;
      t.add(cap);
      t.visible = false;
      g.add(t);
      this.belt.push(t);
    }
    // braços (pivô no ombro)
    for (const side of [-1, 1]) {
      const arm = new THREE.Group();
      arm.position.set(side * (f ? 0.25 : 0.3), 1.5, 0);
      const upper = new THREE.Mesh(new THREE.CapsuleGeometry(f ? 0.065 : 0.072, 0.26, 6, 12), suit);
      upper.position.y = -0.17;
      arm.add(upper);
      const lower = new THREE.Mesh(new THREE.CapsuleGeometry(0.062, 0.22, 6, 12), suit);
      lower.position.y = -0.45;
      arm.add(lower);
      const glove = new THREE.Mesh(new RoundedBoxGeometry(0.1, 0.12, 0.1, 2, 0.04), dark);
      glove.position.y = -0.64;
      arm.add(glove);
      arm.rotation.z = side * 0.12;
      if (side === 1) { this.hand.position.set(0, -0.66, 0.06); arm.add(this.hand); }
      g.add(arm);
      this.arms.push(arm);
    }
    // cabeça: rosto, cabelo e capacete
    this.head.position.y = 1.7;
    g.add(this.head);
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.04, 8, 24), suit);
    collar.rotation.x = Math.PI / 2;
    collar.position.y = -0.14;
    this.head.add(collar);
    const face = new THREE.Mesh(new THREE.SphereGeometry(0.115, 20, 16), skin);
    face.scale.set(f ? 0.92 : 1, 1.08, 0.98);
    this.head.add(face);
    for (const x of [-0.04, 0.04]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.014, 8, 6), new THREE.MeshBasicMaterial({ color: 0x1a1a1a }));
      eye.position.set(x, 0.015, 0.105);
      this.head.add(eye);
    }
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.125, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), hair);
    cap.rotation.x = -0.35;
    cap.position.set(0, 0.015, -0.012);
    this.head.add(cap);
    if (a.hairStyle === 1) {
      const tail = new THREE.Mesh(new THREE.CapsuleGeometry(0.04, 0.16, 6, 10), hair);
      tail.position.set(0, -0.05, -0.12);
      tail.rotation.x = 0.35;
      this.head.add(tail);
    } else if (a.hairStyle === 2) {
      const bun = new THREE.Mesh(new THREE.SphereGeometry(0.055, 12, 10), hair);
      bun.position.set(0, 0.08, -0.11);
      this.head.add(bun);
    }
    const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.2, 28, 20), new THREE.MeshPhysicalMaterial({ color: 0xbfe8ff, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.22, clearcoat: 1, depthWrite: false }));
    helmet.position.y = 0.01;
    this.head.add(helmet);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.018, 8, 32), dark);
    rim.position.set(0, 0.01, 0);
    rim.rotation.y = Math.PI / 2;
    this.head.add(rim);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 6), new THREE.MeshBasicMaterial({ color: 0xfff1c0 }));
    lamp.position.set(0.13, 0.12, 0.08);
    this.head.add(lamp);

    if (showName) {
      this.tag = nameTag(a.name, a.suit);
      this.tag.position.y = 2.15;
      g.add(this.tag);
    }
  }

  /** Veste o equipamento (ids dos itens vestidos). */
  setGear(ids: string[]) {
    const boots = ids.includes('bota_abafadora');
    this.boots.forEach((b) => (b.visible = boots));
    this.suitBoots.forEach((b) => (b.visible = !boots));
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
