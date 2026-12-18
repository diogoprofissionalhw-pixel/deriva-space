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
  teal: { base: 0x123e48, tip: 0x66f3d2, glow: 0x72ffe2 },
  pink: { base: 0x39204f, tip: 0xf18be4, glow: 0xff91ed },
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
function leaf(len: number, width: number, yaw: number, rise: number, droop: number, base: THREE.Color, tip: THREE.Color, seg = 8): THREE.BufferGeometry {
  const pos: number[] = [], col: number[] = [], idx: number[] = [];
  const dir = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
  const side = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
  const c = new THREE.Color();
  for (let i = 0; i <= seg; i++) {
    const t = i / seg;
    const a = rise - droop * t * t;
    const along = len * t;
    const p = dir.clone().multiplyScalar(Math.cos(rise) * along * (1 + 0.2 * t)).add(new THREE.Vector3(0, Math.sin(a) * along, 0));
    p.y = Math.max(0, p.y);
    const taper = Math.pow(Math.sin(Math.PI * Math.min(1, t * 1.12 + 0.045)), 0.72);
    const w = width * taper * (1 - t * 0.42);
    c.copy(base).lerp(tip, Math.pow(t, 1.25));
    const row = i * 3;
    for (const k of [-1, 0, 1]) {
      const q = p.clone().addScaledVector(side, (w / 2) * k);
      q.y += k === 0 ? w * 0.24 : -w * 0.035;
      pos.push(q.x, q.y, q.z);
      const shade = k === 0 ? 1.24 : 0.88;
      col.push(c.r * shade, c.g * shade, c.b * shade);
    }
    if (i < seg) {
      const n = row + 3;
      idx.push(row, row + 1, n, row + 1, n + 1, n, row + 1, row + 2, n + 1, row + 2, n + 2, n + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Ponta de uma folha (onde vai o botão aceso). */
function leafTip(len: number, yaw: number, rise: number, droop: number) {
  const a = rise - droop;
  const p = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw)).multiplyScalar(Math.cos(rise) * len * 1.15);
  p.y = Math.max(0.05, Math.sin(a) * len);
  return p;
}

function bud(at: THREE.Vector3, r: number) {
  const g = new THREE.IcosahedronGeometry(r, 0);
  g.deleteAttribute('uv');
  g.translate(at.x, at.y, at.z);
  return g;
}

function build(kind: BrushKind, pink: boolean, seed: number): { leaves: THREE.BufferGeometry; buds: THREE.BufferGeometry } {
  const R = rng(seed);
  const pal = pink ? PAL.pink : PAL.teal;
  const base = new THREE.Color(pal.base), tip = new THREE.Color(pal.tip);
  const leaves: THREE.BufferGeometry[] = [], buds: THREE.BufferGeometry[] = [];
  if (kind === 'moita') {
    // moita em camadas: folhas largas, com pontas recurvadas e botões luminosos
    for (let i = 0; i < 22; i++) {
      const yaw = (i / 22) * Math.PI * 2 + R() * 0.34, rise = 0.48 + R() * 0.82, droop = 0.78 + R() * 0.92, len = 0.78 + R() * 0.62;
      leaves.push(leaf(len, 0.22 + R() * 0.13, yaw, rise, droop, base, tip, 9));
      if (i % 3 === 0) buds.push(bud(leafTip(len, yaw, rise, droop), 0.052));
    }
    // miolo vertical com folhas jovens mais claras
    for (let i = 0; i < 8; i++) leaves.push(leaf(0.92 + R() * 0.48, 0.14 + R() * 0.05, R() * Math.PI * 2, 1.12 + R() * 0.35, 0.42 + R() * 0.35, base.clone().lerp(tip, 0.16), tip, 9));
  } else if (kind === 'samambaia') {
    // samambaia alienígena: 9 frondes arqueadas, com folíolos em escada
    for (let i = 0; i < 9; i++) {
      const yaw = (i / 9) * Math.PI * 2 + R() * 0.42, rise = 0.82 + R() * 0.48, droop = 1.18 + R() * 0.58, len = 1.12 + R() * 0.62;
      leaves.push(leaf(len, 0.065, yaw, rise, droop, base, tip, 10));
      for (let j = 1; j < 7; j++) {
        const t = j / 7;
        const at = leafTip(len * t, yaw, rise, droop * t * t);
        for (const k of [-1, 1]) {
          const l = leaf(0.36 * (1 - t * 0.55), 0.095, yaw + k * 1.18, -0.08, 0.36, base.clone().lerp(tip, t * 0.68), tip, 4);
          l.translate(at.x, at.y, at.z);
          leaves.push(l);
        }
      }
      buds.push(bud(leafTip(len, yaw, rise, droop), 0.042));
    }
  } else {
    // juncos: lâminas altas e finas, quase retas, com bulbo aceso em cima
    const n = 8 + Math.floor(R() * 5);
    for (let i = 0; i < n; i++) {
      const yaw = R() * Math.PI * 2, len = 1.45 + R() * 1.05, rise = 1.3 + R() * 0.22, droop = 0.22 + R() * 0.4;
      const l = leaf(len, 0.075, yaw, rise, droop, base, tip, 7);
      const off = new THREE.Vector3((R() - 0.5) * 0.25, 0, (R() - 0.5) * 0.25);
      l.translate(off.x, 0, off.z);
      leaves.push(l);
      if (R() < 0.6) buds.push(bud(leafTip(len, yaw, rise, droop).add(off), 0.05));
    }
  }
  const lg = mergeGeometries(leaves)!;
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
  const leafMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0.025, side: THREE.DoubleSide, emissive: pal.tip, emissiveIntensity: 0.22 });
  const budMat = new THREE.MeshStandardMaterial({ color: pal.glow, emissive: pal.glow, emissiveIntensity: 2.15, roughness: 0.32, flatShading: true });
  const amp = kind === 'junco' ? 0.055 : kind === 'samambaia' ? 0.15 : 0.16;
  const parts: BrushPart[] = [[leaves, sway(leafMat, amp)], [buds, sway(budMat, amp)]];
  cache.set(key, parts);
  return parts;
}
