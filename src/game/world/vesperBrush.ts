import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Mato de Vesper (procedural, sem arquivos): moitas de folhas largas, samambaias
 * e juncos altos, com botões que brilham na ponta. Cada tipo tem duas cores (verde-
 * água e rosa, como os cogumelos). Folhas em fitas curvas com cor por altura; os
 * botões são uma peça à parte com material emissivo (sem luzes).
 */
export type BrushKind = 'moita' | 'samambaia' | 'junco';
/** Peça: geometria e material (o material da folha é trocado pelo que balança). */
export type BrushPart = [THREE.BufferGeometry, THREE.Material];

const PAL = {
  teal: { base: 0x1a5552, tip: 0x5ff0d0, glow: 0x3fffd8 },
  pink: { base: 0x4a2256, tip: 0xf07ad6, glow: 0xff6ae6 },
};

/** Gerador simples com semente (as peças são iguais em toda partida). */
function rng(seed: number) {
  let s = seed | 0 || 1;
  return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
}

/**
 * Fita de folha: sobe a partir do pé, abre para fora e curva para baixo na ponta.
 * `yaw` gira em volta do eixo, `rise` é o ângulo de saída (rad), `droop` a queda.
 */
function leaf(len: number, width: number, yaw: number, rise: number, droop: number, base: THREE.Color, tip: THREE.Color, seg = 6): THREE.BufferGeometry {
  const pos: number[] = [], col: number[] = [], idx: number[] = [];
  const side = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
  const c = new THREE.Color();
  // Folhas largas ganham uma nervura central. Folíolos finos ficam com duas bordas.
  const wide = width > 0.12;
  const cols = wide ? 3 : 2;
  const twist = 0.54 * Math.sin(yaw * 3.8 + len);
  for (let i = 0; i <= seg; i++) {
    const t = i / seg;
    const p = bladePoint(len, yaw, rise, droop, t);
    const w = width * (0.016 + Math.sin(Math.PI * (0.07 + t * 0.93))) * (1 - t * 0.24);
    const roll = twist * t + Math.sin(t * 6.28 + yaw) * 0.14;
    c.copy(base).lerp(tip, Math.pow(t, 1.77));
    for (let j = 0; j < cols; j++) {
      const k = j * 2 / (cols - 1) - 1;
      const off = k * w * 0.5 * (1 + k * 0.13 * Math.sin(7 * t + yaw));
      const q = p.clone().addScaledVector(side, off * Math.cos(roll));
      q.y += Math.sin(roll) * off + Math.abs(k) * w * 0.19;
      const vein = k === 0 ? 1.23 : 0.73 + 0.12 * Math.sin(13 * t + yaw + k);
      pos.push(q.x, q.y, q.z);
      col.push(c.r * vein, c.g * vein, c.b * vein);
      if (i < seg && j < cols - 1) {
        const a = i * cols + j;
        idx.push(a, a + cols, a + 1, a + 1, a + cols, a + cols + 1);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Curva usada também para a inserção dos folíolos e dos botões. */
function bladePoint(len: number, yaw: number, rise: number, droop: number, t: number) {
  const a = rise - droop * t * t;
  const reach = len * Math.cos(rise) * t * (1 + 0.15 * t);
  const height = rise < 0 ? Math.sin(a) * t : Math.max(0.055 * t, Math.sin(a) * t);
  return new THREE.Vector3(Math.sin(yaw) * reach, len * height, Math.cos(yaw) * reach);
}

function leafTip(len: number, yaw: number, rise: number, droop: number) {
  return bladePoint(len, yaw, rise, droop, 1);
}

function bud(at: THREE.Vector3, r: number) {
  const g = new THREE.IcosahedronGeometry(r, 0);
  g.deleteAttribute('uv');
  g.scale(0.82, 1.45, 0.82);
  g.translate(at.x, at.y, at.z);
  return g;
}

function build(kind: BrushKind, pink: boolean, seed: number): { leaves: THREE.BufferGeometry; buds: THREE.BufferGeometry } {
  const R = rng(seed);
  const pal = pink ? PAL.pink : PAL.teal;
  const base = new THREE.Color(pal.base), tip = new THREE.Color(pal.tip);
  const leaves: THREE.BufferGeometry[] = [], buds: THREE.BufferGeometry[] = [];
  if (kind === 'moita') {
    // moita redonda: 16 folhas largas em leque, algumas com botão
    for (let i = 0; i < 16; i++) {
      const yaw = (i / 16) * Math.PI * 2 + R() * 0.4, rise = 0.5 + R() * 0.75, droop = 0.46 + R() * 0.44, len = 0.7 + R() * 0.5;
      leaves.push(leaf(len, 0.2 + R() * 0.1, yaw, rise, droop, base, tip));
      if (i % 3 === 0) buds.push(bud(leafTip(len, yaw, rise, droop), 0.045));
    }
    // miolo mais alto
    for (let i = 0; i < 5; i++) leaves.push(leaf(0.9 + R() * 0.3, 0.16, R() * Math.PI * 2, 1.25, 0.6, base, tip));
  } else if (kind === 'samambaia') {
    // samambaia: 7 frondes, cada uma com folíolos dos dois lados
    for (let i = 0; i < 7; i++) {
      const yaw = (i / 7) * Math.PI * 2 + R() * 0.5, rise = 0.75 + R() * 0.45, droop = 0.73 + R() * 0.43, len = 1.0 + R() * 0.5;
      leaves.push(leaf(len, 0.05, yaw, rise, droop, base, tip, 8));
      for (let j = 1; j < 5; j++) {
        const t = j / 5;
        const at = bladePoint(len, yaw, rise, droop, t);
        for (const k of [-1, 1]) {
          const l = leaf(0.32 * (1 - t * 0.6), 0.09, yaw + k * 1.25, -0.1, 0.4, base.clone().lerp(tip, t * 0.6), tip, 3);
          l.translate(at.x, at.y, at.z);
          leaves.push(l);
        }
      }
      buds.push(bud(leafTip(len, yaw, rise, droop), 0.035));
    }
  } else {
    // juncos: lâminas altas e finas, quase retas, com bulbo aceso em cima
    const n = 6 + Math.floor(R() * 4);
    for (let i = 0; i < n; i++) {
      const yaw = R() * Math.PI * 2, len = 1.3 + R() * 0.9, rise = 1.32 + R() * 0.18, droop = 0.25 + R() * 0.35;
      const l = leaf(len, 0.06, yaw, rise, droop, base, tip, 5);
      const off = new THREE.Vector3((R() - 0.5) * 0.25, 0, (R() - 0.5) * 0.25);
      l.translate(off.x, 0, off.z);
      leaves.push(l);
      if (R() < 0.6) buds.push(bud(leafTip(len, yaw, rise, droop).add(off), 0.05));
    }
  }
  const lg = mergeGeometries(leaves)!;
  if (!buds.length) buds.push(bud(new THREE.Vector3(0, 0.32, 0), 0.035));
  const bg = mergeGeometries(buds)!;
  leaves.forEach((g) => g.dispose());
  buds.forEach((g) => g.dispose());
  return { leaves: lg, buds: bg };
}

const cache = new Map<string, BrushPart[]>();
/**
 * Peças de um tipo de mato numa cor. `sway` recebe o material da folha e devolve o
 * que balança com o vento (o de `Surface`), para todo o mato balançar junto.
 */
export function brushParts(kind: BrushKind, pink: boolean, sway: (m: THREE.Material, amp: number) => THREE.Material): BrushPart[] {
  const key = kind + (pink ? 'P' : 'T');
  const got = cache.get(key);
  if (got) return got;
  const pal = pink ? PAL.pink : PAL.teal;
  const { leaves, buds } = build(kind, pink, kind.length * 97 + (pink ? 13 : 7));
  const leafMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide, emissive: pal.tip, emissiveIntensity: 0.052 });
  const budMat = new THREE.MeshStandardMaterial({ color: pal.glow, emissive: pal.glow, emissiveIntensity: 1.12, roughness: 0.4, flatShading: true });
  const amp = kind === 'junco' ? 0.045 : kind === 'samambaia' ? 0.12 : 0.14;
  const parts: BrushPart[] = [[leaves, sway(leafMat, amp)], [buds, sway(budMat, amp)]];
  cache.set(key, parts);
  return parts;
}
