import * as THREE from 'three';

/**
 * Modelos 3D dos bichos dos planetas, todos procedurais (low-poly, flat shading):
 *  - Minhocão de Cinza: verme gigante segmentado, boca circular com dentes;
 *  - Mímico de minério: uma pedra de minério com patas, olhos e pinças escondidos;
 *  - Aranha-de-gelo (Hydra): corpo de gelo translúcido, oito patas;
 *  - Escorpião-lume (Vesper): carapaça escura com manchas que brilham e ferrão rosa.
 * A frente de cada bicho é +z do grupo (como `Object3D.lookAt`).
 */
export interface RigState {
  /** Velocidade no chão (m/s), para o passo das patas. */
  speed: number;
  /** 0..1 durante o ataque (abre a boca, dá o bote). */
  attack: number;
  /** Mímico: 0 = disfarçado de pedra, 1 = com as patas de fora. */
  reveal: number;
  time: number;
}

export interface Rig {
  root: THREE.Group;
  update(dt: number, s: RigState): void;
  /** Materiais (para piscar ao levar golpe). */
  mats: THREE.MeshStandardMaterial[];
}

const mat = (color: number, o: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.75, ...o });
const glowMat = (color: number, intensity = 2) => new THREE.MeshStandardMaterial({ color: 0x0a0a0f, emissive: color, emissiveIntensity: intensity, roughness: 0.4 });

function mesh(geo: THREE.BufferGeometry, m: THREE.Material, p: [number, number, number] = [0, 0, 0], r: [number, number, number] = [0, 0, 0], s: [number, number, number] = [1, 1, 1]) {
  const o = new THREE.Mesh(geo, m);
  o.position.set(...p);
  o.rotation.set(...r);
  o.scale.set(...s);
  return o;
}

/** Materiais padrão de um objeto (sem repetir). */
export function collectMats(root: THREE.Object3D) {
  const out: THREE.MeshStandardMaterial[] = [];
  root.traverse((o) => {
    const m = (o as THREE.Mesh).material;
    if (m instanceof THREE.MeshStandardMaterial && !out.includes(m)) out.push(m);
  });
  return out;
}

// ─── Minhocão ──────────────────────────────────────────────────────────
export const WORM_SEGS = 16;
export const WORM_SPACING = 0.9;
export const wormRadius = (i: number) => 1.05 * (1 - (i / WORM_SEGS) * 0.55);

/** Segmentos soltos (o controle posiciona cada um no mundo); o primeiro é a cabeça. */
export function buildWorm(): Rig & { segs: THREE.Group[]; jaws: THREE.Group[] } {
  const root = new THREE.Group();
  const flesh = mat(0xb8a48c, { roughness: 0.85 });
  const plate = mat(0x5a5047, { roughness: 0.6, metalness: 0.15 });
  const spikeM = mat(0x2e2925, { roughness: 0.5 });
  const throat = glowMat(0xff4a1f, 1.6);
  const tooth = mat(0xece2cf, { roughness: 0.4 });
  const body = new THREE.IcosahedronGeometry(1, 1);
  const shell = new THREE.SphereGeometry(1, 9, 4, 0, Math.PI * 2, 0, Math.PI / 2);
  const spike = new THREE.ConeGeometry(0.16, 0.6, 5);
  spike.translate(0, 0.3, 0);
  const segs: THREE.Group[] = [];
  const jaws: THREE.Group[] = [];
  for (let i = 0; i < WORM_SEGS; i++) {
    const r = wormRadius(i);
    const g = new THREE.Group();
    g.add(mesh(body, flesh, [0, 0, 0], [0, 0, 0], [r, r * 0.92, r * 1.05]));
    g.add(mesh(shell, plate, [0, r * 0.18, -r * 0.05], [0, 0, 0], [r * 1.08, r * 0.78, r * 0.92]));
    // dois espinhos nas placas (só na parte do meio do corpo)
    if (i > 0 && i < WORM_SEGS - 3) for (const sx of [-0.45, 0.45]) g.add(mesh(spike, spikeM, [sx * r, r * 0.85, 0], [0, 0, -sx * 0.9], [r, r, r]));
    if (i === 0) {
      // boca redonda virada para a frente (+z): anel, dentes para dentro, garganta acesa e três mandíbulas
      const mouth = new THREE.Group();
      mouth.position.z = r * 0.82;
      mouth.add(mesh(new THREE.TorusGeometry(0.62, 0.17, 6, 14), plate));
      mouth.add(mesh(new THREE.CircleGeometry(0.55, 14), throat, [0, 0, -0.12]));
      for (let t = 0; t < 12; t++) {
        const a = (t / 12) * Math.PI * 2;
        const tooth1 = mesh(new THREE.ConeGeometry(0.07, 0.32, 4), tooth, [Math.cos(a) * 0.5, Math.sin(a) * 0.5, 0.02]);
        tooth1.rotation.z = a + Math.PI / 2;
        mouth.add(tooth1);
      }
      for (let t = 0; t < 3; t++) {
        const a = (t / 3) * Math.PI * 2 + Math.PI / 2;
        const hinge = new THREE.Group();
        hinge.position.set(Math.cos(a) * 0.7, Math.sin(a) * 0.7, 0);
        hinge.rotation.z = a - Math.PI / 2;
        const petal = mesh(new THREE.BoxGeometry(0.5, 0.12, 0.9), plate, [0, 0, 0.42]);
        hinge.add(petal);
        hinge.add(mesh(new THREE.ConeGeometry(0.08, 0.35, 4), tooth, [0, -0.1, 0.8], [Math.PI, 0, 0]));
        mouth.add(hinge);
        jaws.push(hinge);
      }
      g.add(mouth);
      // olhinhos cegos
      for (const sx of [-0.55, 0.55]) g.add(mesh(new THREE.SphereGeometry(0.09, 6, 4), glowMat(0xffc070, 1.2), [sx * r, r * 0.45, r * 0.55]));
    }
    root.add(g);
    segs.push(g);
  }
  return {
    root, segs, jaws, mats: collectMats(root),
    update(_dt, s) {
      const open = 0.25 + s.attack * 0.9 + Math.sin(s.time * 3) * 0.08;
      for (const j of jaws) j.rotation.x = -open;
    },
  };
}

// ─── Patas (aranha, escorpião, mímico) ─────────────────────────────────
interface Leg { hip: THREE.Group; up: THREE.Group; knee: THREE.Group; yaw: number; phase: number; lift: number }

function makeLeg(L1: number, L2: number, r: number, m: THREE.Material, yaw: number, phase: number): Leg {
  const hip = new THREE.Group();
  const up = new THREE.Group();
  hip.add(up);
  const ug = new THREE.CylinderGeometry(r * 0.75, r, L1, 5);
  ug.rotateZ(-Math.PI / 2);
  ug.translate(L1 / 2, 0, 0);
  up.add(new THREE.Mesh(ug, m));
  const knee = new THREE.Group();
  knee.position.x = L1;
  up.add(knee);
  knee.add(new THREE.Mesh(new THREE.SphereGeometry(r * 1.05, 6, 4), m));
  const lg = new THREE.CylinderGeometry(r * 0.25, r * 0.75, L2, 5);
  lg.rotateZ(-Math.PI / 2);
  lg.translate(L2 / 2, 0, 0);
  knee.add(new THREE.Mesh(lg, m));
  hip.rotation.y = yaw;
  return { hip, up, knee, yaw, phase, lift: 0.75 };
}

/** Passo alternado: cada pata balança para a frente e para trás e levanta no meio. */
function stepLegs(legs: Leg[], phase: number, amount: number, raise = 0.75, bend = -1.95) {
  for (const l of legs) {
    const p = phase + l.phase;
    l.hip.rotation.y = l.yaw + Math.sin(p) * 0.32 * amount;
    l.up.rotation.z = raise + Math.max(0, Math.cos(p)) * 0.35 * amount;
    l.knee.rotation.z = bend;
  }
}

// ─── Aranha-de-gelo ────────────────────────────────────────────────────
export function buildSpider(): Rig {
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 0.95;
  root.add(body);
  const ice = mat(0xbfe8ff, { roughness: 0.12, emissive: 0x2a7ab0, emissiveIntensity: 0.3, transparent: true, opacity: 0.9 });
  const dark = mat(0x1d3a52, { roughness: 0.3 });
  const legM = mat(0x8fc8ea, { roughness: 0.2, emissive: 0x1d4a6a, emissiveIntensity: 0.4 });
  body.add(mesh(new THREE.IcosahedronGeometry(0.85, 1), ice, [0, 0.25, -0.95], [0, 0, 0], [1, 0.85, 1.25]));
  body.add(mesh(new THREE.IcosahedronGeometry(0.55, 1), dark, [0, 0.05, 0.25], [0, 0, 0], [1, 0.7, 1.1]));
  // cristais nas costas
  const shard = new THREE.OctahedronGeometry(0.22, 0);
  for (let i = 0; i < 6; i++) body.add(mesh(shard, ice, [(i % 2 ? 1 : -1) * 0.25 * ((i >> 1) % 2 ? 1 : 0.5), 0.9, -0.6 - (i >> 1) * 0.28], [0.3, i, 0.2], [0.7, 1.8, 0.7]));
  // olhos e presas
  const eye = glowMat(0x7ff3ff, 2);
  for (const [x, y] of [[-0.2, 0.22], [0.2, 0.22], [-0.11, 0.33], [0.11, 0.33], [-0.3, 0.12], [0.3, 0.12]]) body.add(mesh(new THREE.SphereGeometry(0.06, 6, 4), eye, [x, y, 0.75]));
  const fangs: THREE.Mesh[] = [];
  for (const sx of [-0.13, 0.13]) { const f = mesh(new THREE.ConeGeometry(0.06, 0.35, 4), dark, [sx, -0.15, 0.78], [Math.PI * 0.85, 0, 0]); body.add(f); fangs.push(f); }
  const legs: Leg[] = [];
  for (let i = 0; i < 8; i++) {
    const side = i < 4 ? 1 : -1, k = i % 4;
    const yaw = side > 0 ? -0.9 + k * 0.6 : Math.PI + 0.9 - k * 0.6;
    const leg = makeLeg(1.1, 1.45, 0.07, legM, yaw, (k % 2 === 0) === (side > 0) ? 0 : Math.PI);
    leg.hip.position.set(side * 0.3, 0, 0.25 - k * 0.22);
    body.add(leg.hip);
    legs.push(leg);
  }
  let phase = 0;
  return {
    root, mats: collectMats(root),
    update(dt, s) {
      phase += dt * (2 + s.speed * 2.6);
      stepLegs(legs, phase, Math.min(1, s.speed / 3), 0.75, -1.95);
      body.position.y = 0.95 + Math.abs(Math.sin(phase)) * 0.05 * Math.min(1, s.speed / 3);
      body.rotation.x = -s.attack * 0.35;
      for (const f of fangs) f.rotation.x = Math.PI * 0.85 - s.attack * 0.5;
    },
  };
}

// ─── Escorpião-lume ────────────────────────────────────────────────────
export function buildScorpion(): Rig {
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 0.75;
  root.add(body);
  const shell = mat(0x2b1b3d, { roughness: 0.35, metalness: 0.2 });
  const under = mat(0x1a1026, { roughness: 0.7 });
  const spot = glowMat(0x3fffd8, 2.2);
  const sting = glowMat(0xff4fd8, 3);
  for (let i = 0; i < 3; i++) body.add(mesh(new THREE.SphereGeometry(0.62 - i * 0.06, 9, 6), shell, [0, 0, 0.35 - i * 0.55], [0, 0, 0], [1.05, 0.42, 0.75]));
  body.add(mesh(new THREE.SphereGeometry(0.55, 8, 5), under, [0, -0.12, -0.2], [0, 0, 0], [1, 0.3, 1.6]));
  for (let i = 0; i < 8; i++) body.add(mesh(new THREE.SphereGeometry(0.07, 6, 4), spot, [(i % 2 ? 1 : -1) * (0.25 + (i >> 2) * 0.1), 0.24, 0.5 - (i >> 1) * 0.35]));
  for (const sx of [-0.15, 0.15]) body.add(mesh(new THREE.SphereGeometry(0.07, 6, 4), glowMat(0xb6ff5e, 3), [sx, 0.22, 0.85]));
  // pinças
  const arms: THREE.Group[] = [];
  for (const side of [-1, 1]) {
    const arm = new THREE.Group();
    arm.position.set(side * 0.45, 0, 0.7);
    arm.rotation.y = side * 0.5;
    arm.add(mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.8, 5), shell, [0, 0, 0.4], [Math.PI / 2, 0, 0]));
    const claw = new THREE.Group();
    claw.position.z = 0.85;
    claw.rotation.y = -side * 0.6;
    claw.add(mesh(new THREE.SphereGeometry(0.22, 7, 5), shell, [0, 0, 0.15], [0, 0, 0], [0.9, 0.6, 1.3]));
    claw.add(mesh(new THREE.ConeGeometry(0.08, 0.5, 4), shell, [0.08, 0, 0.5], [Math.PI / 2, 0, 0]));
    claw.add(mesh(new THREE.ConeGeometry(0.07, 0.42, 4), shell, [-0.08, 0, 0.46], [Math.PI / 2, 0, 0]));
    arm.add(claw);
    body.add(arm);
    arms.push(arm);
  }
  // cauda: sete gomos em arco por cima das costas
  const tail = new THREE.Group();
  tail.position.set(0, 0.1, -1.0);
  body.add(tail);
  const tailSegs: THREE.Group[] = [];
  let parent: THREE.Object3D = tail;
  for (let i = 0; i < 7; i++) {
    const seg = new THREE.Group();
    seg.position.z = i === 0 ? 0 : -0.34;
    seg.add(mesh(new THREE.SphereGeometry(0.2 - i * 0.012, 7, 5), shell, [0, 0, -0.17], [0, 0, 0], [1, 0.85, 1.25]));
    if (i % 2 === 0) seg.add(mesh(new THREE.SphereGeometry(0.05, 5, 4), spot, [0, 0.15, -0.17]));
    parent.add(seg);
    parent = seg;
    tailSegs.push(seg);
  }
  const stinger = mesh(new THREE.ConeGeometry(0.1, 0.45, 5), sting, [0, 0, -0.45], [-Math.PI / 2, 0, 0]);
  parent.add(stinger);
  const legM = mat(0x3a2652, { roughness: 0.5 });
  const legs: Leg[] = [];
  for (let i = 0; i < 6; i++) {
    const side = i < 3 ? 1 : -1, k = i % 3;
    const yaw = side > 0 ? -0.5 + k * 0.5 : Math.PI + 0.5 - k * 0.5;
    const leg = makeLeg(0.65, 0.85, 0.06, legM, yaw, (k % 2 === 0) === (side > 0) ? 0 : Math.PI);
    leg.hip.position.set(side * 0.4, -0.05, 0.25 - k * 0.45);
    body.add(leg.hip);
    legs.push(leg);
  }
  let phase = 0;
  return {
    root, mats: collectMats(root),
    update(dt, s) {
      phase += dt * (2 + s.speed * 3);
      stepLegs(legs, phase, Math.min(1, s.speed / 2.5), 0.6, -1.7);
      // cauda curvada para cima; no ataque ela chicoteia para a frente
      const a = s.attack;
      tailSegs.forEach((seg, i) => { seg.rotation.x = (i === 0 ? -0.9 : -0.42) - (i === 0 ? a * 0.8 : a * 0.12) + Math.sin(s.time * 2 + i) * 0.03; });
      for (const [k, arm] of arms.entries()) arm.rotation.x = Math.sin(s.time * 1.7 + k) * 0.1 - a * 0.2;
    },
  };
}

// ─── Mímico de minério ─────────────────────────────────────────────────
/** `disguise`: o próprio modelo do minério (já em escala), que vira a carapaça. */
export function buildMimic(disguise: THREE.Object3D): Rig {
  const root = new THREE.Group();
  const lift = new THREE.Group();
  root.add(lift);
  lift.add(disguise);
  const hidden = new THREE.Group();
  lift.add(hidden);
  const flesh = mat(0x3b2f2a, { roughness: 0.6 });
  hidden.add(mesh(new THREE.SphereGeometry(0.55, 8, 5), flesh, [0, 0.15, 0], [0, 0, 0], [1.2, 0.5, 1.3]));
  const eye = glowMat(0xff8a1f, 3);
  const eyes = [mesh(new THREE.SphereGeometry(0.09, 6, 4), eye, [-0.2, 0.25, 0.62]), mesh(new THREE.SphereGeometry(0.09, 6, 4), eye, [0.2, 0.25, 0.62])];
  eyes.forEach((e) => hidden.add(e));
  const pincers: THREE.Group[] = [];
  for (const side of [-1, 1]) {
    const p = new THREE.Group();
    p.position.set(side * 0.35, 0.1, 0.55);
    p.add(mesh(new THREE.ConeGeometry(0.09, 0.55, 4), flesh, [0, 0, 0.27], [Math.PI / 2, 0, 0]));
    p.add(mesh(new THREE.ConeGeometry(0.06, 0.4, 4), mat(0xd8c2a0), [side * -0.08, 0, 0.5], [Math.PI / 2, 0, side * 0.4]));
    hidden.add(p);
    pincers.push(p);
  }
  const legs: Leg[] = [];
  for (let i = 0; i < 6; i++) {
    const side = i < 3 ? 1 : -1, k = i % 3;
    const yaw = side > 0 ? -0.6 + k * 0.6 : Math.PI + 0.6 - k * 0.6;
    const leg = makeLeg(0.6, 0.85, 0.06, flesh, yaw, (k % 2 === 0) === (side > 0) ? 0 : Math.PI);
    leg.hip.position.set(side * 0.35, 0.1, 0.3 - k * 0.3);
    hidden.add(leg.hip);
    legs.push(leg);
  }
  let phase = 0;
  return {
    root, mats: collectMats(root),
    update(dt, s) {
      const r = s.reveal;
      hidden.visible = r > 0.02;
      hidden.scale.setScalar(Math.max(0.01, r));
      lift.position.y = r * 0.85 + (r > 0.5 ? Math.abs(Math.sin(phase)) * 0.06 * Math.min(1, s.speed / 3) : 0);
      lift.rotation.x = -s.attack * 0.3;
      phase += dt * (2 + s.speed * 3.2);
      stepLegs(legs, phase, Math.min(1, s.speed / 3), 0.55 + (1 - r) * 1.2, -1.75);
      for (const [k, p] of pincers.entries()) p.rotation.y = (k ? -1 : 1) * (0.2 + Math.sin(s.time * 6 + k) * 0.1 + s.attack * 0.5);
    },
  };
}
