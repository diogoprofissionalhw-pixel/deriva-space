import * as THREE from 'three';
import { MORPHS, scaleMat, scaleWorm } from './scaleWorm';

/**
 * Minhocas da Morte de Cinza: duas menores (`normal`) e a gigante (`rei`), que
 * tem um V vermelho aceso em cima da cabeça. As malhas vêm de `scaleWorm.ts`;
 * aqui ficam as medidas, o esqueleto (um osso a cada `S` m, que o controle
 * estica ao longo do caminho da cabeça) e a animação.
 * A frente é +z do osso da cabeça; as costas, +y.
 */
export type WormKind = 'normal' | 'rei';

export interface WormLook {
  /** Raio do corpo (m). */
  R: number;
  /** Ossos do corpo (o primeiro é a cabeça) e a distância entre eles. */
  bones: number;
  S: number;
  dorsal: number;
  flank: number;
  ventral: number;
  /** Cor dos poros de escuta (e das brasas, na rei). */
  glow: number;
  seed: number;
}

export const WORM_LOOK: Record<WormKind, WormLook> = {
  normal: { R: 3.3, bones: 28, S: 2.65, dorsal: 0x47413b, flank: 0x5f5247, ventral: 0x9c8574, glow: 0xff9a3a, seed: 11 },
  rei: { R: 7.6, bones: 30, S: 3.8, dorsal: 0x2c2522, flank: 0x46372f, ventral: 0x7d5c4e, glow: 0xff3a14, seed: 29 },
};

/** Comprimento do corpo (m). */
export const wormLength = (L: WormLook) => (L.bones - 1) * L.S;

const ss = THREE.MathUtils.smoothstep;

/** Raio do corpo a `s` m da cabeça (pescoço, corpo cheio e a cauda afinando). */
export function bodyRadius(L: WormLook, s: number) {
  const t = s / wormLength(L);
  return L.R * (0.93 + 0.07 * ss(t, 0, 0.1)) * (1 - 0.62 * ss(t, 0.55, 1));
}

/** Estado de animação (vem do controle a cada quadro). */
export interface WormAnim {
  /** Boca: 0 fechada, 1 escancarada. */
  open: number;
  /** Escutando: os poros acendem (0..1). */
  listen: number;
  /** Velocidade (m/s): onda dos anéis andando pelo corpo. */
  speed: number;
  time: number;
  /** Levou golpe agora (pisca vermelho). */
  flash: number;
  /** Morta (os poros apagam e a boca fica caída). */
  dead: number;
}

const tmpBasis = new THREE.Matrix4();
const vx = new THREE.Vector3(), vy = new THREE.Vector3(), vz = new THREE.Vector3();
const RED = new THREE.Color(0xff2a10);
const FILL = new THREE.Color(0x1f1d23);

export class DeathWormModel {
  readonly root = new THREE.Group();
  readonly bones: THREE.Bone[] = [];
  head!: THREE.Group;
  readonly look: WormLook;
  body!: THREE.SkinnedMesh;
  /** Materiais que piscam ao levar golpe. */
  readonly mats: THREE.MeshStandardMaterial[] = [];
  private glowMat!: THREE.MeshStandardMaterial;
  private gullet!: THREE.MeshBasicMaterial;
  private gulletBase!: THREE.Color;
  private headUp = new THREE.Vector3(0, 1, 0);
  private wave = 0;
  private fleshMat!: THREE.MeshStandardMaterial;
  /** Placas, boca e o V da gigante (abrem por morph). */
  private jaws: THREE.Mesh[] = [];
  /** O V vermelho da gigante. */
  private markMat: THREE.MeshBasicMaterial | null = null;

  constructor(readonly kind: WormKind) {
    const L = (this.look = WORM_LOOK[kind]);
    const skel = new THREE.Group();
    this.root.add(skel);
    for (let i = 0; i < L.bones; i++) {
      const b = new THREE.Bone();
      b.position.set(0, 0, -i * L.S);
      skel.add(b);
      this.bones.push(b);
    }
    this.fromScales();
  }

  /** Monta a minhoca de escamas (ver `scaleWorm.ts`). */
  private fromScales() {
    const L = this.look, geo = scaleWorm(L);
    const armor = scaleMat();
    this.glowMat = new THREE.MeshStandardMaterial({ color: 0x120604, emissive: L.glow, emissiveIntensity: 1, roughness: 0.5 });
    const body = (this.body = new THREE.SkinnedMesh(geo.body, armor));
    const glow = new THREE.SkinnedMesh(geo.pores, this.glowMat);
    this.root.updateMatrixWorld(true);
    const skeleton = new THREE.Skeleton(this.bones);
    for (const m of [body, glow]) { m.bind(skeleton); m.frustumCulled = false; this.root.add(m); }
    body.castShadow = true;
    body.receiveShadow = true;
    const head = (this.head = new THREE.Group());
    this.bones[0].add(head);
    const plates = new THREE.Mesh(geo.plates, armor);
    this.fleshMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, emissive: 0x3a0804, emissiveIntensity: 0.4, side: THREE.DoubleSide });
    const mouth = new THREE.Mesh(geo.mouth, this.fleshMat);
    this.gulletBase = new THREE.Color(this.kind === 'rei' ? 0x6a1204 : 0x4a1206);
    this.gullet = new THREE.MeshBasicMaterial({ color: this.gulletBase.clone() });
    head.add(plates, mouth, new THREE.Mesh(geo.gullet, this.gullet));
    plates.castShadow = plates.receiveShadow = mouth.receiveShadow = true;
    this.jaws.push(plates, mouth);
    if (geo.mark) {
      this.markMat = new THREE.MeshBasicMaterial({ vertexColors: true });
      const mark = new THREE.Mesh(geo.mark, this.markMat);
      head.add(mark);
      this.jaws.push(mark);
    }
    this.mats.push(armor);
  }

  /**
   * Estica o corpo pelos pontos (`pts[i]` = osso i, a cabeça primeiro) e vira a
   * cabeça para `dir`. As costas da cabeça são `back`; sem ele, ficam para cima sempre
   * que dá (sem torcer o corpo).
   */
  pose(pts: THREE.Vector3[], dir: THREE.Vector3, back?: THREE.Vector3) {
    const n = this.bones.length;
    // a cabeça: costas para cima; reta para cima ou para baixo, mantém a de antes
    vz.copy(dir).normalize();
    if (back) this.headUp.copy(back);
    vy.set(0, 1, 0).addScaledVector(vz, -vz.y);
    if (back || vy.lengthSq() < 0.04) vy.copy(this.headUp).addScaledVector(vz, -this.headUp.dot(vz));
    vy.normalize();
    this.headUp.lerp(vy, 0.35).addScaledVector(vz, -this.headUp.dot(vz)).normalize();
    let up = this.headUp.clone();
    for (let i = 0; i < n; i++) {
      const b = this.bones[i];
      b.position.copy(pts[i]);
      if (i === 0) vz.copy(dir).normalize();
      else {
        vz.subVectors(pts[i - 1], pts[i]);
        if (vz.lengthSq() < 1e-8) vz.copy(dir);
        vz.normalize();
      }
      // leva as costas do osso da frente para este (sem girar em volta do corpo)
      up.addScaledVector(vz, -up.dot(vz));
      if (up.lengthSq() < 1e-6) up.set(0, 1, 0).addScaledVector(vz, -vz.y);
      up.normalize();
      vy.copy(up);
      vx.crossVectors(vy, vz).normalize();
      tmpBasis.makeBasis(vx, vy, vz);
      b.quaternion.setFromRotationMatrix(tmpBasis);
    }
    this.root.updateMatrixWorld(true);
  }

  animate(dt: number, s: WormAnim) {
    // onda de contração passando pelo corpo (mais rápida andando)
    this.wave += dt * (1.2 + s.speed * 0.35);
    for (let i = 1; i < this.bones.length; i++) {
      const k = 1 + 0.055 * Math.sin(this.wave * 2.4 - i * 0.7) * (1 - s.dead);
      this.bones[i].scale.set(k, k, 1);
    }
    const open = THREE.MathUtils.clamp(s.open, 0, 1);
    for (const j of this.jaws) {
      const m = j.morphTargetInfluences!;
      // a borda ondula sem parar e a garganta torce (engolindo)
      const w = s.time * 2.3, live = (0.35 + open * 0.65) * (1 - s.dead);
      m[MORPHS.close] = Math.max(0, 1 - open - s.dead * 0.35);
      m[MORPHS.waveA] = Math.cos(w) * live;
      m[MORPHS.waveB] = Math.sin(w) * live;
      if (m.length > MORPHS.twist) m[MORPHS.twist] = Math.sin(s.time * 1.3) * live;
    }
    // poros acesos: respiram devagar e acendem quando ela ouve
    const pulse = 0.5 + 0.5 * Math.sin(s.time * (1.4 + s.listen * 5));
    this.glowMat.emissiveIntensity = (0.45 + s.listen * 1.3 + pulse * (0.25 + s.listen * 0.5)) * (1 - s.dead);
    // o V respira devagar e queima mais forte quando ela ouve ou ataca
    if (this.markMat) this.markMat.color.setScalar((0.6 + 0.2 * pulse + 0.35 * Math.max(s.listen, open)) * (1 - s.dead * 0.88));
    this.gullet.color.copy(this.gulletBase).multiplyScalar((0.2 + open * 0.9) * (1 - s.dead * 0.9));
    // um fundo de luz fria no couro (no céu preto de Cinza ela não vira só
    // uma silhueta) e o vermelho do golpe por cima
    for (const m of this.mats) {
      m.emissive.copy(FILL).lerp(RED, Math.min(1, s.flash * 1.5));
      m.emissiveIntensity = 1 - s.dead * 0.6 + s.flash * 0.9;
    }
    // a carne da boca acende com a garganta (e com o golpe)
    this.fleshMat.emissiveIntensity = (0.15 + open * 0.6) * (1 - s.dead * 0.8) + s.flash * 0.6;
  }

  dispose() {
    this.root.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
      if (m) (Array.isArray(m) ? m : [m]).forEach((x) => x.dispose());
    });
    (this.body.skeleton as THREE.Skeleton).dispose();
  }
}
