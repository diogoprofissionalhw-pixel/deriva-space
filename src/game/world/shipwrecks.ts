import * as THREE from 'three';
import { Merge, rock, type Piece } from './relicKit';
import { crate, hullPanel, pipe, ribs, snowCap, snowMat, snowMound, wreckMat, WRECK_COLORS } from './wrecks';
import { ITEMS, itemName } from '../resources/items';

/**
 * Naves caídas de Hydra, para explorar por dentro: o cargueiro partido em três
 * (cabine, porão sem teto cheio de neve, sala de máquinas), naves pequenas e
 * montes de sucata. O chão de dentro é o próprio gelo (com chapas de piso por
 * cima); as paredes são segmentos (`Wall`), então dá para entrar pelas pontas
 * quebradas. Cada nave tem baús com poucos itens.
 */

export interface WreckHost {
  piece(at: THREE.Vector3, r: number): { g: THREE.Group; p: Piece; ground: (lx: number, lz: number) => number };
  /** Fora das cavernas (ponto local da peça)? */
  caveFree(at: THREE.Vector3, lx: number, lz: number): boolean;
  beacon(g: THREE.Group, pos: THREE.Vector3, color: number, rand: () => number): void;
  chest(g: THREE.Group, pos: THREE.Vector3, yaw: number, snowy?: boolean): void;
  /** Luz de emergência que falha de vez em quando. */
  flicker(mat: THREE.MeshBasicMaterial): void;
  /** Casco que tapa a visão (não se abre baú através da parede). */
  blocker(mesh: THREE.Mesh): void;
}

// ─── Baús ───────────────────────────────────────────────────────────────

/** O que pode vir num baú de nave (pesos): coisas simples, nada de mais. */
const LOOT: [string, number][] = [
  ['sucata', 6], ['cabo', 5], ['placa', 4], ['fiacao', 4], ['racao', 3], ['ferro', 3], ['gelo', 2],
  ['niquel', 2], ['bateria', 1], ['tanque_o2', 1], ['sinalizador', 1], ['kit_medico', 1],
];

/** No máximo 3 tipos de item, de 1 a 3 de cada (os raros, de peso 1, vêm só 1). */
export function rollLoot(rand: () => number): [string, number][] {
  const pool = LOOT.filter(([id]) => ITEMS[id]);
  const kinds = 1 + Math.floor(rand() * 3);
  const out: [string, number][] = [];
  while (out.length < kinds && pool.length) {
    let k = rand() * pool.reduce((t, [, w]) => t + w, 0), i = 0;
    for (; i < pool.length - 1; i++) { k -= pool[i][1]; if (k <= 0) break; }
    const n = 1 + Math.floor(rand() * 3);
    out.push([pool[i][0], pool[i][1] > 1 ? n : 1]);
    pool.splice(i, 1);
  }
  return out;
}

export const lootText = (got: [string, number][]) => `Baú da nave: ${got.map(([id, n]) => `+${n} ${itemName(id)}`).join(', ')}`;

/** Baú de carga (a tampa abre para trás; a luz da trava fica âmbar até abrir). */
export function chestModel(snowy: boolean) {
  const root = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x3b444f, roughness: 0.55, metalness: 0.35, flatShading: true });
  const band = wreckMat(WRECK_COLORS.paint);
  const box = (w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = root) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  };
  const body = box(1.2, 0.58, 0.72, bodyMat, 0, 0.29, 0);
  box(0.12, 0.6, 0.76, band, -0.42, 0.3, 0);
  box(0.12, 0.6, 0.76, band, 0.42, 0.3, 0);
  const lid = new THREE.Group();
  lid.position.set(0, 0.58, -0.37);
  root.add(lid);
  box(1.24, 0.16, 0.76, bodyMat, 0, 0.08, 0.37, lid);
  box(0.13, 0.18, 0.8, band, -0.42, 0.08, 0.37, lid);
  box(0.13, 0.18, 0.8, band, 0.42, 0.08, 0.37, lid);
  if (snowy) box(1.12, 0.1, 0.66, snowMat(), 0, 0.2, 0.37, lid);
  const lamp = new THREE.MeshBasicMaterial({ color: 0xffb020 });
  box(0.16, 0.1, 0.04, lamp, 0, 0.46, 0.375);
  return { root, lid, lamp, pick: body };
}

// ─── Geometria ──────────────────────────────────────────────────────────

/** Eixo de uma nave: u ao longo do casco (nariz em +u), v para o lado. */
class Frame {
  readonly c: number;
  readonly s: number;
  constructor(readonly ox: number, readonly oz: number, readonly yaw: number) { this.c = Math.cos(yaw); this.s = Math.sin(yaw); }
  x(u: number, v: number) { return this.ox + this.c * u + this.s * v; }
  z(u: number, v: number) { return this.oz - this.s * u + this.c * v; }
  v3(u: number, y: number, v: number) { return new THREE.Vector3(this.x(u, v), y, this.z(u, v)); }
  /** Giro: `roll` em volta do eixo, `pitch` sobe o nariz, depois o rumo. */
  rot(roll = 0, pitch = 0, turn = 0) { return new THREE.Euler(roll, this.yaw + turn, pitch, 'YZX'); }
  sub(u: number, v: number, turn: number) { return new Frame(this.x(u, v), this.z(u, v), this.yaw + turn); }
}

/** Tubo do casco no eixo x, com rasgo `open` (rad) em cima e pontas rasgadas. */
function tubeGeo(R: number, len: number, open: number, jagA: boolean, jagB: boolean, rand: () => number) {
  const geo = new THREE.CylinderGeometry(R, R, len, 22, 4, true, -Math.PI / 2 + open / 2, Math.PI * 2 - open);
  geo.rotateZ(-Math.PI / 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const jag = new Map<string, number>();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const end = x > len / 2 - 0.01 ? (jagB ? 1 : 0) : x < -len / 2 + 0.01 ? (jagA ? -1 : 0) : 0;
    if (!end) continue;
    const key = `${pos.getY(i).toFixed(2)},${pos.getZ(i).toFixed(2)},${end}`;
    let d = jag.get(key);
    if (d === undefined) { d = rand() * 1.6; jag.set(key, d); }
    pos.setX(i, x - end * d);
  }
  geo.computeVertexNormals();
  return geo;
}

/** Costela (anel) por dentro do casco, com o mesmo rasgo. */
function ribGeo(r: number, open: number) {
  const geo = new THREE.TorusGeometry(r, 0.17, 4, 22, Math.PI * 2 - open);
  geo.rotateZ(Math.PI / 2 + open / 2);
  geo.rotateY(Math.PI / 2);
  return geo;
}

const BOX = () => new THREE.BoxGeometry(1, 1, 1);
const BELL = () => {
  const g = new THREE.LatheGeometry([[0.42, 1.5], [0.46, 1.25], [0.62, 0.9], [0.9, 0.45], [1.15, 0]].map(([x, y]) => new THREE.Vector2(x, y)), 14);
  g.rotateZ(-Math.PI / 2);
  return g;
};

// ─── Montagem ───────────────────────────────────────────────────────────

/** Tudo de uma nave: as malhas juntas por material e as colisões. */
class Ctx {
  hull = new Merge(); paint = new Merge(); burnt = new Merge(); frame = new Merge(); deck = new Merge();
  snow = new Merge(true); lights = new Merge(); screens = new Merge(); glass = new Merge();
  constructor(readonly host: WreckHost, readonly g: THREE.Group, readonly p: Piece, readonly at: THREE.Vector3, readonly ground: (lx: number, lz: number) => number) {}
  gr(f: Frame, u: number, v: number) { return this.ground(f.x(u, v), f.z(u, v)); }
  wall(f: Frame, u1: number, v1: number, u2: number, v2: number, r: number, top: number) {
    const a = this.at;
    this.p.walls.push({ x1: a.x + f.x(u1, v1), z1: a.z + f.z(u1, v1), x2: a.x + f.x(u2, v2), z2: a.z + f.z(u2, v2), r, top: a.y + top });
  }
  /** Área ocupada de `u1` a `u2` no eixo (a decoração do chão fica de fora). */
  clear(f: Frame, u1: number, v1: number, u2: number, v2: number, r: number) {
    const a = this.at;
    this.p.clear.push({ x1: a.x + f.x(u1, v1), z1: a.z + f.z(u1, v1), x2: a.x + f.x(u2, v2), z2: a.z + f.z(u2, v2), r });
  }
  col(f: Frame, u: number, v: number, r: number, top: number) {
    this.p.cols.push({ x: this.at.x + f.x(u, v), z: this.at.z + f.z(u, v), r, top: this.at.y + top });
  }
  /** Monte de neve no chão (a borda um pouco enterrada, mesmo em rampa). */
  drift(f: Frame, u: number, v: number, w: number, h: number, d: number, rand: () => number) {
    const y = Math.min(this.gr(f, u, v), this.gr(f, u - w / 2, v), this.gr(f, u + w / 2, v), this.gr(f, u, v - d / 2), this.gr(f, u, v + d / 2)) - 0.1;
    this.snow.add(snowMound(rand), f.v3(u, y, v), f.rot(0, 0, rand() * 0.6 - 0.3), new THREE.Vector3(w / 2, h, d / 2));
  }
  finish(lightMat: THREE.MeshBasicMaterial) {
    const add = (m: Merge, mat: THREE.Material, blocks = false) => {
      if (m.empty) return;
      const mesh = m.mesh(mat);
      this.g.add(mesh);
      if (blocks) this.host.blocker(mesh);
    };
    add(this.hull, wreckMat(WRECK_COLORS.hull), true);
    add(this.paint, wreckMat(WRECK_COLORS.paint), true);
    add(this.burnt, wreckMat(WRECK_COLORS.burnt, { roughness: 0.85 }), true);
    add(this.frame, wreckMat(WRECK_COLORS.frame, { metalness: 0.4 }), true);
    add(this.deck, wreckMat(0x4a525c, { metalness: 0.45, roughness: 0.7 }));
    add(this.snow, snowMat());
    add(this.lights, lightMat);
    add(this.screens, new THREE.MeshBasicMaterial({ color: 0x1f6f7c }));
    add(this.glass, new THREE.MeshStandardMaterial({ color: 0x0c1a22, roughness: 0.1, metalness: 0.6, emissive: 0x0a3040, emissiveIntensity: 0.5, flatShading: true }));
  }
}

type End = 'open' | 'closed' | 'cone';
interface SecSpec {
  u0: number; u1: number; v?: number; turn?: number;
  R: number; c: number; pitch: number; roll: number; open: number;
  a: End; b: End; cone?: number; headroom: number; lights?: number;
}
interface Sec { f: Frame; len: number; R: number; y: (w: number) => number; floor: (w: number, v: number) => number; hw: (w: number) => number; rot: THREE.Euler }

/** Um pedaço de casco que dá para atravessar a pé (o chão é o gelo). */
function section(ctx: Ctx, f0: Frame, s: SecSpec, rand: () => number): Sec {
  const len = s.u1 - s.u0, um = (s.u0 + s.u1) / 2;
  const f = f0.sub(um, s.v ?? 0, s.turn ?? 0);
  const sp = Math.sin(s.pitch), R = s.R;
  const floor = (w: number, v: number) => ctx.gr(f, w, v);
  // altura do eixo: o fundo enterrado no gelo e espaço para andar dentro
  let lo = -Infinity, hi = Infinity, sum = 0, n = 0;
  for (let w = -len / 2; w <= len / 2 + 0.01; w += 2) for (const v of [-R * 0.6, 0, R * 0.6]) {
    const a = floor(w, v) - w * sp;
    lo = Math.max(lo, a - R + s.headroom);
    hi = Math.min(hi, a + R - 0.6);
    sum += a; n++;
  }
  const yc = lo <= hi ? THREE.MathUtils.clamp(sum / n + s.c, lo, hi) : (lo + hi) / 2;
  const y = (w: number) => yc + w * sp;
  const rot = f.rot(s.roll, s.pitch);
  /** Meia largura livre na altura dos pés. */
  const hw = (w: number) => { const d = Math.max(floor(w, 0), floor(w, -R * 0.5), floor(w, R * 0.5)) - y(w) + 0.45; return d * d < R * R ? Math.sqrt(R * R - d * d) - 0.2 : 0; };

  ctx.hull.add(tubeGeo(R, len, s.open, s.a === 'open', s.b === 'open', rand), f.v3(0, yc, 0), rot);
  ctx.clear(f, -len / 2, 0, len / 2 + (s.b === 'cone' ? (s.cone ?? R * 2) * 0.8 : 0), 0, R + 0.8);
  // costelas por dentro e o encanamento nas paredes
  const rib = ribGeo(R * 0.965, s.open);
  for (let w = -len / 2 + 1.8; w <= len / 2 - 1.6; w += 3.2) ctx.frame.add(rib, f.v3(w, y(w), 0), rot);
  const tube = new THREE.CylinderGeometry(0.13, 0.13, 1, 6, 1, true);
  tube.rotateZ(Math.PI / 2);
  for (const side of [-1, 1]) {
    const hh = 3.1 - (yc - floor(0, 0));
    if (Math.abs(hh) >= R - 0.4) continue;
    const lat = Math.sqrt(R * R - hh * hh) - 0.3;
    ctx.frame.add(tube, f.v3(0, yc + hh, side * lat), f.rot(0, s.pitch), new THREE.Vector3(len - 3, 1, 1));
  }
  // luzes de emergência nas paredes
  const lights = s.lights ?? 3;
  for (let i = 0; i < lights; i++) {
    const w = -len / 2 + (len * (i + 0.5)) / lights, side = i % 2 ? 1 : -1;
    const hh = floor(w, 0) + 2.3 - y(w);
    if (Math.abs(hh) >= R - 0.2) continue;
    const lat = Math.sqrt(R * R - hh * hh) - 0.12;
    ctx.lights.add(BOX(), f.v3(w, y(w) + hh, side * lat), f.rot(), new THREE.Vector3(0.7, 0.1, 0.1));
  }
  // faixa pintada e neve por cima (num casco aberto, dos dois lados do rasgo)
  if (!s.open) ctx.paint.add(tubeGeo(R * 1.025, 1.5, 0, false, false, rand), f.v3(len * 0.18, y(len * 0.18), 0), rot);
  const inset = (s.a === 'open' ? 1.6 : 0.3) + (s.b === 'open' ? 1.6 : 0.3), shift = ((s.a === 'open' ? 1.6 : 0.3) - (s.b === 'open' ? 1.6 : 0.3)) / 2;
  const capLen = len - inset;
  if (!s.open) ctx.snow.add(snowCap(R, capLen, -Math.PI / 2 - s.roll, 0.95, 0.55, rand), f.v3(shift, y(shift), 0), rot);
  else for (const side of [-1, 1]) ctx.snow.add(snowCap(R, capLen, -Math.PI / 2 + side * (s.open / 2 + 0.45), 0.45, 0.35, rand), f.v3(shift, y(shift), 0), rot);

  // paredes dos lados (segmentos a cada 3 m)
  const topAt = (w: number) => (s.open ? y(w) + R * Math.cos(s.open / 2 + Math.abs(s.roll)) : y(w) + R);
  let pw = -len / 2, ph = hw(pw);
  for (let w = -len / 2 + 3; ; w += 3) {
    const ww = Math.min(w, len / 2), h = hw(ww);
    if (ph > 0 && h > 0) for (const side of [-1, 1]) ctx.wall(f, pw, side * ph, ww, side * h, 0.3, topAt(ww));
    pw = ww; ph = h;
    if (ww >= len / 2) break;
  }
  // pontas: anteparo (parede inteira) ou nariz
  for (const [end, side] of [[s.a, -1], [s.b, 1]] as [End, number][]) {
    if (end === 'open') continue;
    const w = (side * len) / 2, h = hw(w - side * 0.4);
    ctx.wall(f, w - side * 0.3, -h - 0.4, w - side * 0.3, h + 0.4, 0.35, y(w) + R);
    const disc = new THREE.CircleGeometry(R * 0.985, 22);
    disc.rotateY(Math.PI / 2);
    ctx.frame.add(disc, f.v3(w - side * 0.15, y(w), 0), rot);
    if (end === 'cone') {
      const L = s.cone ?? R * 2;
      const nose = new THREE.ConeGeometry(R, L, 22, 3, true);
      nose.rotateZ(-Math.PI / 2);
      ctx.hull.add(nose, f.v3(w + L / 2, y(w + L / 2), 0), rot);
      // vidros da cabine no nariz
      const pane = new THREE.BoxGeometry(L * 0.22, 0.12, R * 0.5);
      ctx.glass.add(pane, f.v3(w + L * 0.2, y(w + L * 0.2) + R * 0.72, 0), f.rot(s.roll, s.pitch - 0.42), new THREE.Vector3(1, 1, 1));
      ctx.snow.add(rock(rand), f.v3(w + L * 0.42, y(w + L * 0.42) + R * 0.5, 0), f.rot(0, s.pitch - 0.3), new THREE.Vector3(L * 0.22, R * 0.16, R * 0.45));
      for (let k = 1; k <= 3; k++) { const ww = w + (L * k) / 4, rr = R * (1 - k / 4); if (rr > 0.6) ctx.col(f, ww, 0, rr * 0.95, y(ww) + rr); }
    }
  }
  // piso de chapas (algumas faltando) e neve entrando pelas pontas abertas
  const plate = BOX();
  for (let w = -len / 2 + 1.4; w < len / 2 - 1.2; w += 2.2) {
    const h = hw(w) - 0.5;
    for (let v = -h + 1.1; v <= h - 1.1 + 0.01; v += 2.2) {
      if (rand() < 0.16) continue;
      const c4 = [floor(w - 1, v - 1), floor(w + 1, v - 1), floor(w - 1, v + 1), floor(w + 1, v + 1), floor(w, v)];
      const top = Math.max(...c4), low = Math.min(...c4);
      if (top - low > 0.4) continue; // rampa demais: o gelo aparece
      ctx.deck.add(plate, f.v3(w, top + 0.03, v), f.rot(0, 0, (rand() - 0.5) * 0.04), new THREE.Vector3(2.12, 0.1, 2.12));
    }
  }
  for (const [end, side] of [[s.a, -1], [s.b, 1]] as [End, number][]) {
    if (end !== 'open') continue;
    const w = (side * len) / 2;
    for (let k = 0; k < 3; k++) ctx.drift(f, w - side * (0.3 + rand() * 2.2), (rand() - 0.5) * hw(w) * 1.4, 2 + rand() * 2.5, 0.3 + rand() * 0.35, 1.6 + rand() * 1.8, rand);
  }
  return { f, len, R, y, floor, hw, rot };
}

/** Cadeira de piloto. */
function seat(ctx: Ctx, f: Frame, u: number, v: number, floorY: number, face: number) {
  ctx.frame.add(BOX(), f.v3(u, floorY + 0.45, v), f.rot(0, 0, face), new THREE.Vector3(0.6, 0.12, 0.6));
  ctx.frame.add(BOX(), f.v3(u - 0.3 * Math.cos(face), floorY + 0.85, v + 0.3 * Math.sin(face)), f.rot(0, 0, face), new THREE.Vector3(0.1, 0.8, 0.58));
  ctx.frame.add(BOX(), f.v3(u, floorY + 0.2, v), f.rot(0, 0, face), new THREE.Vector3(0.18, 0.4, 0.18));
  ctx.col(f, u, v, 0.4, floorY + 1.2);
}

/** Painel de controle encostado no anteparo da frente, com telas apagadas. */
function console_(ctx: Ctx, sec: Sec, w: number, width: number, rand: () => number) {
  const f = sec.f, fy = Math.max(sec.floor(w, -width / 2), sec.floor(w, width / 2), sec.floor(w, 0));
  ctx.burnt.add(BOX(), f.v3(w, fy + 0.5, 0), f.rot(), new THREE.Vector3(0.8, 1, width));
  ctx.frame.add(BOX(), f.v3(w - 0.2, fy + 1.08, 0), f.rot(0, 0.55), new THREE.Vector3(0.55, 0.08, width));
  const n = Math.max(2, Math.round(width / 0.9));
  for (let i = 0; i < n; i++) if (rand() < 0.8) {
    const v = -width / 2 + (width * (i + 0.5)) / n;
    ctx.screens.add(BOX(), f.v3(w - 0.24, fy + 1.13, v), f.rot(0, 0.55), new THREE.Vector3(0.36, 0.02, width / n - 0.12));
  }
  ctx.wall(f, w, -width / 2, w, width / 2, 0.45, fy + 1.1);
}

/** Baú no chão, encostado na parede `side` e virado para o meio. */
function chestAt(ctx: Ctx, sec: Sec, w: number, side: number, snowy = false) {
  const f = sec.f, v = side * (sec.hw(w) - 0.75);
  const y = Math.max(sec.floor(w - 0.6, v), sec.floor(w + 0.6, v), sec.floor(w, v - 0.4), sec.floor(w, v + 0.4)) - 0.04;
  ctx.host.chest(ctx.g, f.v3(w, y, v), f.yaw + (side < 0 ? 0 : Math.PI), snowy);
  ctx.col(f, w, v, 0.6, y + 0.7);
}

/** Asa de chapa com neve por cima. */
function wing(ctx: Ctx, pos: THREE.Vector3, rot: THREE.Euler, size: THREE.Vector3, stripe: boolean) {
  ctx.hull.add(BOX(), pos, rot, size);
  if (stripe) ctx.paint.add(BOX(), pos.clone().add(new THREE.Vector3(size.x * 0.32, 0.02, 0).applyEuler(rot)), rot, new THREE.Vector3(size.x * 0.14, size.y * 1.1, size.z * 1.01));
  ctx.snow.add(BOX(), pos.clone().add(new THREE.Vector3(0, size.y * 0.5 + 0.12, 0).applyEuler(rot)), rot, new THREE.Vector3(size.x * 0.86, 0.32, size.z * 0.9));
}

// ─── Cargueiro ──────────────────────────────────────────────────────────

/**
 * Cargueiro que perdeu a órbita no cinturão e caiu de bico no gelo, partido em
 * três: cabine na frente, porão sem teto (cheio de neve e contêineres) no meio e
 * sala de máquinas atrás. Um baú em cada parte.
 */
export function buildFreighter(host: WreckHost, at: THREE.Vector3, rand: () => number) {
  const { g, p, ground } = host.piece(at, 54);
  const ctx = new Ctx(host, g, p, at, ground);
  const f0 = new Frame(0, 0, rand() * Math.PI * 2);
  const R = 5.5, H = 3.6;
  const front = section(ctx, f0, { u0: 6, u1: 28, R, c: 1.4, pitch: -0.05, roll: 0.12, open: 0, a: 'open', b: 'cone', cone: 13, headroom: H }, rand);
  const mid = section(ctx, f0, { u0: -20, u1: 2, R, c: 1.2, pitch: 0.02, roll: 0.2, open: 1.9, a: 'open', b: 'open', headroom: H, lights: 2 }, rand);
  const rear = section(ctx, f0, { u0: -44, u1: -24, v: 1, turn: 0.12, R, c: 1.5, pitch: 0.04, roll: -0.1, open: 0, a: 'closed', b: 'open', headroom: H }, rand);

  // cabine: painel, duas cadeiras e o baú
  {
    const s = front, f = s.f, e = s.len / 2;
    console_(ctx, s, e - 0.9, Math.min(5, s.hw(e - 0.9) * 1.4), rand);
    for (const v of [-1.4, 1.4]) seat(ctx, f, e - 3, v, Math.max(s.floor(e - 3, v), s.floor(e - 3.3, v)), 0);
    chestAt(ctx, s, e - 6, -1);
    // cabos soltos pendurados do teto
    for (let i = 0; i < 4; i++) {
      const w = -e + 3 + rand() * (s.len - 8), v = (rand() - 0.5) * 3, l = 1 + rand() * 1.6;
      const top = s.y(w) + R * 0.92;
      ctx.burnt.add(new THREE.CylinderGeometry(0.04, 0.04, l, 4), f.v3(w, top - l / 2, v), new THREE.Euler((rand() - 0.5) * 0.3, 0, (rand() - 0.5) * 0.3));
    }
  }
  // porão: contêineres nas paredes, um tombado no meio, muita neve e o baú
  {
    const s = mid, f = s.f, cr = crate(7);
    for (const side of [-1, 1]) for (const w of [-8, -3.2, 5.2, 9]) {
      if (rand() < 0.2) continue;
      const v = side * (s.hw(w) - 1.2), k = 1.25;
      const y = Math.min(s.floor(w - 1.4, v), s.floor(w + 1.4, v)) - 0.12;
      const turn = (rand() - 0.5) * 0.12, stacked = rand() < 0.45;
      ctx.paint.add(cr, f.v3(w, y, v), f.rot(0, 0, turn), k);
      if (stacked) ctx.hull.add(cr, f.v3(w, y + 1.2 * k, v), f.rot(0, 0, turn), k);
      ctx.wall(f, w - 1.5, v, w + 1.5, v, 0.85, y + (stacked ? 2.4 : 1.2) * k);
      if (rand() < 0.75) ctx.snow.add(BOX(), f.v3(w, y + (stacked ? 2.3 : 1.1) * k + 0.1, v), f.rot(0, 0, turn), new THREE.Vector3(2.5 * k, 0.22, 1.2 * k));
    }
    const ty = s.floor(0.5, 0.8) - 0.1;
    ctx.hull.add(cr, f.v3(0.5, ty, 0.8), f.rot(0.25, 0, 0.7), 1.2);
    ctx.col(f, 0.5, 0.8, 1.5, ty + 1.6);
    for (let i = 0; i < 10; i++) ctx.drift(f, (rand() - 0.5) * (s.len - 3), (rand() - 0.5) * s.hw(0) * 1.3, 2.5 + rand() * 3.5, 0.25 + rand() * 0.4, 2 + rand() * 2.5, rand);
    chestAt(ctx, s, 1.2, -1, true);
  }
  // sala de máquinas: reator apagado, canos e o baú
  {
    const s = rear, f = s.f, e = s.len / 2;
    const rw = -e + 4, fy = s.floor(rw, 0);
    ctx.burnt.add(new THREE.CylinderGeometry(1.3, 1.45, 4.6, 14), f.v3(rw, fy + 2.3, 0), f.rot());
    ctx.frame.add(new THREE.CylinderGeometry(1.5, 1.5, 0.35, 14), f.v3(rw, fy + 1.2, 0), f.rot());
    ctx.frame.add(new THREE.CylinderGeometry(1.5, 1.5, 0.35, 14), f.v3(rw, fy + 3.6, 0), f.rot());
    ctx.screens.add(new THREE.CylinderGeometry(1.33, 1.33, 0.5, 14, 1, true), f.v3(rw, fy + 2.4, 0), f.rot());
    ctx.col(f, rw, 0, 1.6, fy + 4.6);
    for (const side of [-1, 1]) {
      const len = s.hw(rw) - 1.4;
      ctx.frame.add(new THREE.CylinderGeometry(0.22, 0.22, len, 8), f.v3(rw, fy + 3.2, side * (1.3 + len / 2)), new THREE.Euler(Math.PI / 2, f.yaw, 0, 'YXZ'));
    }
    chestAt(ctx, s, rw + 3.4, 1);
    // motores atrás do anteparo
    const bell = BELL();
    ctx.clear(f, -e - 4.5, 0, -e, 0, 4.5);
    for (const [v, dy] of [[-2.9, -1.4], [3.1, -1.2], [0.3, 2.0]]) {
      ctx.burnt.add(bell, f.v3(-e - 3.6, s.y(-e) + dy - 0.2, v), s.rot, 2.4);
      ctx.col(f, -e - 2.2, v, 2.6, s.y(-e) + dy + 2.6);
      ctx.snow.add(rock(rand), f.v3(-e - 2.4, s.y(-e) + dy + 2.3, v), f.rot(), new THREE.Vector3(2.2, 0.35, 1.6));
    }
    // leme quebrado em cima, com neve
    const finShape = new THREE.Shape([new THREE.Vector2(-4.5, 0), new THREE.Vector2(4.5, 0), new THREE.Vector2(-0.5, 7.5), new THREE.Vector2(-3.6, 7.5)]);
    const finGeo = new THREE.ExtrudeGeometry(finShape, { depth: 0.5, bevelEnabled: false });
    finGeo.translate(0, 0, -0.25);
    const finPos = f.v3(-3, s.y(-3) + R - 0.6, 0.4), finRot = f.rot(-0.1 + 0.25, 0.04);
    ctx.hull.add(finGeo, finPos, finRot);
    ctx.snow.add(BOX(), finPos.clone().add(new THREE.Vector3(-2.05, 7.6, 0).applyEuler(finRot)), finRot, new THREE.Vector3(3.1, 0.3, 0.75));
  }
  // mastro com a luz de emergência
  ctx.frame.add(new THREE.CylinderGeometry(0.12, 0.16, 7, 5), front.f.v3(-3, front.y(-3) + R + 3, 0.8), f0.rot(0.18, 0.1));
  host.beacon(g, front.f.v3(-2.5, front.y(-3) + R + 6.6, 1.4), 0xff3a2a, rand);
  // asa arrancada cravada no chão e a outra caída quase reta, as duas com neve
  const gr0 = (u: number, v: number) => ctx.gr(f0, u, v);
  wing(ctx, f0.v3(-6, gr0(-6, 18) + 4.5, 18), f0.rot(1.05, 0.08, -0.2), new THREE.Vector3(10, 0.8, 19), true);
  for (let k = -2; k <= 2; k++) ctx.col(f0, -6 + k * 0.7, 18 + k * 3.6, 1.6, gr0(-6, 18) + 4.5 + 4.5 + k * 3.2);
  ctx.clear(f0, -7.4, 11, -4.6, 25, 4);
  ctx.clear(f0, -12.5, -19.5, -9.5, -9.5, 4.5);
  wing(ctx, f0.v3(-11, gr0(-11, -14) + 0.7, -14.5), f0.rot(-0.12, 0.05, 0.25), new THREE.Vector3(9, 0.7, 15), false);
  for (let k = -1; k <= 1; k++) ctx.col(f0, -11 + k * 1.5, -14.5 + k * 5, 2.8, gr0(-11, -14) + 2);
  // neve acumulada em volta do casco (mais do lado do vento)
  for (let i = 0; i < 22; i++) {
    const u = -46 + rand() * 88, side = rand() < 0.65 ? 1 : -1, v = side * (R + 0.6 + rand() * 2.6);
    ctx.drift(f0, u, v, 3 + rand() * 5, 1.1 + rand() * 1.6, 2 + rand() * 2.5, rand);
  }
  ctx.drift(f0, 41, 0, 9, 3.4, 9, rand);
  // rastro do arrasto: pedaços de casco, vigas, sucata e neve revirada
  const plate = BOX(), beam = new THREE.BoxGeometry(1, 0.35, 0.35);
  for (let i = 0; i < 52; i++) {
    const u = -52 - Math.pow(rand(), 0.7) * 75, v = (rand() - 0.5) * (10 + (-u - 50) * 0.35);
    const x = f0.x(u, v), z = f0.z(u, v);
    if (!host.caveFree(at, x, z)) continue;
    const k = 0.5 + rand() * 1.3, y = ground(x, z) + 0.1;
    const e = new THREE.Euler((rand() - 0.5) * 1.2, rand() * Math.PI * 2, (rand() - 0.5) * 1.2);
    const pick = rand();
    if (pick < 0.4) ctx.hull.add(plate, new THREE.Vector3(x, y, z), e, new THREE.Vector3(2.4 * k, 0.22, 1.6 * k));
    else if (pick < 0.55) ctx.paint.add(plate, new THREE.Vector3(x, y, z), e, new THREE.Vector3(1.8 * k, 0.22, 1.2 * k));
    else if (pick < 0.72) ctx.frame.add(beam, new THREE.Vector3(x, y, z), e, new THREE.Vector3(3 * k, 1, 1));
    else if (pick < 0.86) ctx.burnt.add(rock(rand), new THREE.Vector3(x, y, z), e, 0.6 * k);
    else ctx.snow.add(rock(rand), new THREE.Vector3(x, y - 0.3 * k, z), new THREE.Euler(0, e.y, 0), new THREE.Vector3(2.2 * k, 0.7 * k, 1.6 * k));
  }
  const lights = new THREE.MeshBasicMaterial({ color: 0xc0281c });
  host.flicker(lights);
  ctx.finish(lights);
}

// ─── Nave pequena ───────────────────────────────────────────────────────

/** Nave de transporte caída e meio enterrada: entra-se pela traseira arrancada. */
export function buildShuttle(host: WreckHost, at: THREE.Vector3, rand: () => number) {
  const { g, p, ground } = host.piece(at, 16);
  const ctx = new Ctx(host, g, p, at, ground);
  const f0 = new Frame(0, 0, rand() * Math.PI * 2);
  const R = 2.9 + rand() * 0.4, len = 10 + rand() * 3;
  const s = section(ctx, f0, { u0: -len / 2, u1: len / 2, R, c: 0.9, pitch: (rand() - 0.5) * 0.08, roll: (rand() - 0.5) * 0.25, open: 0, a: 'open', b: 'cone', cone: R * 1.7, headroom: 2.6, lights: 2 }, rand);
  const f = s.f, e = len / 2;
  console_(ctx, s, e - 0.7, Math.min(3, s.hw(e - 0.7) * 1.3), rand);
  for (const v of [-0.95, 0.95]) seat(ctx, f, e - 2.2, v, s.floor(e - 2.2, v), 0);
  chestAt(ctx, s, -0.8, rand() < 0.5 ? -1 : 1);
  // o motor arrancado ficou para trás, e uma asa cravada ao lado
  const bu = -e - 5 - rand() * 3, bv = (rand() - 0.5) * 4;
  ctx.frame.add(BELL(), f.v3(bu, s.floor(bu, bv) + 0.35, bv), f.rot(0.3, -0.5, rand()), R * 0.5);
  ctx.drift(f, bu + 0.6, bv, 3.4, 0.7, 3, rand);
  ctx.col(f, bu + 0.7, bv, 1, s.floor(bu, bv) + 1.2);
  const side = rand() < 0.5 ? -1 : 1, wu = (rand() - 0.5) * 4, wv = side * (R + 3.2);
  wing(ctx, f.v3(wu, s.floor(wu, wv) + 1.4, wv), f.rot(side * 0.95, 0.1, 0.3 * side), new THREE.Vector3(4.5, 0.4, 5.5), true);
  ctx.col(f, wu, wv, 1.5, s.floor(wu, wv) + 3);
  // sucata em volta e neve no pé do casco
  const plate = BOX();
  for (let i = 0; i < 10; i++) {
    const a = rand() * Math.PI * 2, d = R + 2 + rand() * 7, x = Math.cos(a) * d, z = Math.sin(a) * d;
    (rand() < 0.7 ? ctx.hull : ctx.paint).add(plate, new THREE.Vector3(x, ground(x, z) + 0.08, z), new THREE.Euler((rand() - 0.5) * 1, rand() * 6.28, (rand() - 0.5) * 1), new THREE.Vector3(0.8 + rand() * 1.6, 0.16, 0.6 + rand()));
  }
  for (let i = 0; i < 6; i++) ctx.drift(f, -e + rand() * len * 1.2, (rand() < 0.5 ? -1 : 1) * (R + 0.3 + rand()), 2 + rand() * 2.5, 0.8 + rand() * 0.9, 1.4 + rand() * 1.4, rand);
  if (rand() < 0.7) host.beacon(g, f.v3(-0.5, s.y(-0.5) + R + 0.6, 0), rand() < 0.5 ? 0xffa020 : 0xff3a2a, rand);
  const lights = new THREE.MeshBasicMaterial({ color: 0xc0281c });
  host.flicker(lights);
  ctx.finish(lights);
}

// ─── Monte de sucata ────────────────────────────────────────────────────

/** Costelas de casco, chapas cravadas, contêineres e canos, com neve. */
export function buildScrapPile(host: WreckHost, at: THREE.Vector3, rand: () => number) {
  const { g, p, ground } = host.piece(at, 10);
  const ctx = new Ctx(host, g, p, at, ground);
  const f = new Frame(0, 0, rand() * Math.PI * 2);
  const k0 = 1.8 + rand() * 1.2;
  const ry = new THREE.Euler(0, f.yaw, 0), base = new THREE.Vector3(0, ground(0, 0) - 0.4, 0);
  ctx.frame.add(ribs(Math.floor(rand() * 100)), base, ry, k0);
  ctx.snow.add(BOX(), base.clone().add(new THREE.Vector3(0, 1.94 * k0, -0.7 * k0).applyEuler(ry)), ry, new THREE.Vector3(0.45 * k0, 0.16 * k0, 4.4 * k0));
  const n = 5 + Math.floor(rand() * 5);
  for (let i = 0; i < n; i++) {
    const a = rand() * Math.PI * 2, d = 3 + rand() * 6, x = Math.cos(a) * d, z = Math.sin(a) * d, y = ground(x, z);
    const e = new THREE.Euler((rand() - 0.5) * 0.8, rand() * 6.28, (rand() - 0.5) * 0.8);
    const kind = rand();
    if (kind < 0.5) {
      (rand() < 0.75 ? ctx.hull : ctx.paint).add(hullPanel(1 + i), new THREE.Vector3(x, y, z), e, 1 + rand() * 0.9);
      p.cols.push({ x: at.x + x, z: at.z + z, r: 1.3, top: at.y + y + 2.2 });
    } else if (kind < 0.75) {
      const k = 1 + rand() * 0.5, ey = e.y;
      ctx.paint.add(crate(2 + i), new THREE.Vector3(x, y - 0.1, z), new THREE.Euler(0, ey, 0), k);
      ctx.snow.add(BOX(), new THREE.Vector3(x, y - 0.1 + 1.1 * k + 0.1, z), new THREE.Euler(0, ey, 0), new THREE.Vector3(2.5 * k, 0.22, 1.2 * k));
      p.cols.push({ x: at.x + x, z: at.z + z, r: 1.5, top: at.y + y + 1.4 });
    } else ctx.frame.add(pipe(3 + i), new THREE.Vector3(x, y, z), new THREE.Euler(0, e.y, 0), 1 + rand() * 0.8);
  }
  for (let i = 0; i < 4; i++) { const a = rand() * Math.PI * 2, d = 2 + rand() * 6; ctx.drift(f, Math.cos(a) * d, Math.sin(a) * d, 2 + rand() * 2.5, 0.6 + rand() * 0.7, 1.4 + rand() * 1.5, rand); }
  ctx.finish(new THREE.MeshBasicMaterial({ color: 0xc0281c }));
}
