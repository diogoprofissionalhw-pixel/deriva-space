import * as THREE from 'three';
import { Merge, RichMerge, mulberry, rock, type Piece } from './relicKit';
import { tecChest } from '../resources/tecPack';
import { buildCargoChest, CARGO_LOOKS } from '../resources/cargoChest';
import { crate, hullPanel, KEEL_SNOW, pipe, ribs, snowCap, snowMat, snowMound, wreckMat, WRECK_COLORS } from './wrecks';
import { DECAL, decalUV, HULL_TILE, screenTexture, wreckMats } from './wreckLook';
import { ITEMS, itemName } from '../resources/items';

/**
 * Naves caídas de Hydra, para explorar por dentro: o cargueiro partido em três
 * (cabine, porão sem teto cheio de neve, sala de máquinas), naves pequenas e
 * montes de sucata. O chão de dentro é o próprio gelo (com chapas de piso por
 * cima); as paredes são segmentos (`Wall`), então dá para entrar pelas pontas
 * quebradas. Cada nave tem baús com poucos itens.
 *
 * Por dentro é escuro de propósito (o jogador pediu naves assustadoras): o
 * casco tapa o sol (ver `Ctx.occAt`), a lanterna do capacete acende sozinha e
 * só as luzes de emergência vermelhas e uma tela ainda funcionam. A tripulação
 * ficou lá: trajes congelados, sangue congelado, recados nas paredes, uma
 * escotilha soldada que alguém (ou alguma coisa) estufou por dentro e pegadas
 * que somem na neve. Os sons e os registros de voz ficam em `Relics`.
 */

export interface WreckHost {
  /** `ground`: o relevo liso; `mesh`: o terreno como é desenhado (pontos locais da peça). */
  piece(at: THREE.Vector3, r: number): { g: THREE.Group; p: Piece; ground: (lx: number, lz: number) => number; mesh: (lx: number, lz: number) => number };
  /** Fora das cavernas (ponto local da peça)? */
  caveFree(at: THREE.Vector3, lx: number, lz: number): boolean;
  beacon(g: THREE.Group, pos: THREE.Vector3, color: number, rand: () => number): void;
  /** `kind`: baú-cofre do HX-2 (trancado até o guardião morrer) ou o cofre grande do fundo. */
  chest(g: THREE.Group, pos: THREE.Vector3, yaw: number, snowy?: boolean, kind?: ChestKind): void;
  /** Luz de emergência que falha de vez em quando. */
  flicker(mat: THREE.MeshBasicMaterial): void;
  /** Casco que tapa a visão (não se abre baú através da parede). */
  blocker(mesh: THREE.Mesh): void;
  /** Nave por onde se anda: o escuro de dentro e os pontos dos sustos. */
  ship(at: THREE.Vector3, info: ShipInfo): void;
}

/** Dados de uma nave (posições locais da peça). */
export interface ShipInfo {
  /** Luz do dia num ponto (1 do lado de fora, ~0,05 no fundo de uma parte fechada). */
  occ: (x: number, y: number, z: number) => number;
  r: number;
  /** O cargueiro (o sinal de socorro e os registros de voz são dele). */
  big: boolean;
  bodies: THREE.Vector3[];
  /** Escotilha soldada (batidas do outro lado). */
  hatch?: THREE.Vector3;
  /** Tela que ainda liga, na cabine. */
  screen?: THREE.Vector3;
  /** Onde as pegadas na neve acabam. */
  trailEnd?: THREE.Vector3;
}

// ─── Baús ───────────────────────────────────────────────────────────────

/** Baú comum de nave, baú-cofre do HX-2 ou o cofre grande do fundo do porão. */
export type ChestKind = 'nave' | 'cofre' | 'cofre-grande';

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

/** O que vem nos baús-cofre do HX-2: material avançado, e muito. [item, peso, máximo] */
const TREASURE: [string, number, number][] = [
  ['supercondutor', 2, 3], ['bateria', 4, 5], ['liga', 4, 8], ['cristal', 4, 6], ['nucleo', 3, 4], ['placa', 3, 10],
  ['fiacao', 3, 10], ['tanque_o2', 3, 4], ['kit_medico', 3, 3], ['hidrogenio', 3, 8], ['niquel', 2, 10], ['nucleo_ion', 1, 1],
  ['concha_ermitao', 5, 3],
];

/** Baú-cofre: 4 ou 5 tipos de item, de metade ao máximo de cada; o grande leva 6 tipos cheios e o que só ele tem. */
export function rollTreasure(rand: () => number, big: boolean): [string, number][] {
  const pool = TREASURE.filter(([id]) => ITEMS[id]);
  const kinds = big ? 6 : 4 + Math.floor(rand() * 2);
  const out: [string, number][] = [];
  while (out.length < kinds && pool.length) {
    let k = rand() * pool.reduce((t, [, w]) => t + w, 0), i = 0;
    for (; i < pool.length - 1; i++) { k -= pool[i][1]; if (k <= 0) break; }
    const max = pool[i][2];
    out.push([pool[i][0], big ? max : Math.max(1, Math.ceil(max * (0.5 + rand() * 0.5)))]);
    pool.splice(i, 1);
  }
  if (big) {
    for (const [id, n] of [['nucleo_ion', 2], ['fragmento_anel', 1], ['concha_ermitao', 6]] as [string, number][]) {
      if (!ITEMS[id]) continue;
      const have = out.find((o) => o[0] === id);
      if (have) have[1] = Math.max(have[1], n); else out.push([id, n]);
    }
  }
  return out;
}

/** Nome do baú na dica e no aviso. */
export const chestTitle = (k: ChestKind) => (k === 'nave' ? 'Baú da nave' : k === 'cofre' ? 'Baú-cofre do HX-2' : 'Cofre do HX-2');

export const lootText = (got: [string, number][], title = 'Baú da nave') => `${title}: ${got.map(([id, n]) => `+${n} ${itemName(id)}`).join(', ')}`;

/** Baú de carga (a tampa abre para trás; a luz da trava fica âmbar até abrir). O baú-cofre é preto com faixas douradas. */
export function chestModel(snowy: boolean, kind: ChestKind = 'nave', look: 'bau' | 'caixa' = 'bau'): { root: THREE.Group; lid: THREE.Object3D; lamp: THREE.MeshBasicMaterial; pick: THREE.Object3D; scrub?: (k: number) => void } {
  // baús comuns: o baú verde ou a caixa laranja do pacote "Tecnologia de Vesper", se hospedados
  if (kind === 'nave') { const t = tecChest(look, snowy, snowMat); if (t) return t; }
  const vault = kind !== 'nave';
  // baú comum sem o pacote do usuário: o baú de carga detalhado em código
  if (!vault) { const c = buildCargoChest(CARGO_LOOKS.nave, snowy, snowMat); return c; }
  const root = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: vault ? 0x1d2228 : 0x3b444f, roughness: vault ? 0.4 : 0.55, metalness: vault ? 0.6 : 0.35, flatShading: true });
  const band = vault ? new THREE.MeshStandardMaterial({ color: 0xc99a2e, roughness: 0.32, metalness: 0.85, flatShading: true }) : wreckMat(WRECK_COLORS.paint);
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

const smooth = THREE.MathUtils.smoothstep;
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const Y_AX = new THREE.Vector3(0, 1, 0), Z_AX = new THREE.Vector3(0, 0, 1);
/** Tinta laranja de aviso sobre a textura cinza do casco (cor por vértice). */
const ORANGE = new THREE.Color(1.36, 0.7, 0.32);
const STEEL = new THREE.Color(0.78, 0.86, 1);

/** Eixo de uma nave: u ao longo do casco (nariz em +u), v para o lado. */
class Frame {
  readonly c: number;
  readonly s: number;
  constructor(readonly ox: number, readonly oz: number, readonly yaw: number) { this.c = Math.cos(yaw); this.s = Math.sin(yaw); }
  x(u: number, v: number) { return this.ox + this.c * u + this.s * v; }
  z(u: number, v: number) { return this.oz - this.s * u + this.c * v; }
  v3(u: number, y: number, v: number) { return new THREE.Vector3(this.x(u, v), y, this.z(u, v)); }
  /** Direção (u, y, v) do eixo para a peça. */
  dir(u: number, y: number, v: number) { return new THREE.Vector3(this.c * u + this.s * v, y, -this.s * u + this.c * v); }
  /** Giro: `roll` em volta do eixo, `pitch` sobe o nariz, depois o rumo. */
  rot(roll = 0, pitch = 0, turn = 0) { return new THREE.Euler(roll, this.yaw + turn, pitch, 'YZX'); }
  sub(u: number, v: number, turn: number) { return new Frame(this.x(u, v), this.z(u, v), this.yaw + turn); }
}

/** Giro que leva x → `X` e y → `Y` (direções da peça; z sai do produto). */
function basis(X: THREE.Vector3, Y: THREE.Vector3) {
  const x = X.clone().normalize(), z = x.clone().cross(Y).normalize(), y = z.clone().cross(x);
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
}

interface Vtx { p: THREE.Vector3 | number[]; n: THREE.Vector3 | number[]; uv: number[]; c: number[] }

/** Triângulos soltos (posição, normal, uv, cor) para o `RichMerge`. */
class GeoBuf {
  private p: number[] = []; private n: number[] = []; private t: number[] = []; private c: number[] = [];
  private static arr(v: THREE.Vector3 | number[]) { return v instanceof THREE.Vector3 ? [v.x, v.y, v.z] : v; }
  /** Quadrilátero a-b-c-d; a ordem dos cantos é acertada pela normal pedida. */
  quad(q: Vtx[]) {
    const P = q.map((v) => GeoBuf.arr(v.p)), N = q.map((v) => GeoBuf.arr(v.n));
    const ex = P[2][0] - P[0][0], ey = P[2][1] - P[0][1], ez = P[2][2] - P[0][2];
    const fx = P[3][0] - P[1][0], fy = P[3][1] - P[1][1], fz = P[3][2] - P[1][2];
    const cx = ey * fz - ez * fy, cy = ez * fx - ex * fz, cz = ex * fy - ey * fx;
    const nx = N[0][0] + N[2][0], ny = N[0][1] + N[2][1], nz = N[0][2] + N[2][2];
    const order = cx * nx + cy * ny + cz * nz < 0 ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3];
    for (const i of order) { this.p.push(...P[i]); this.n.push(...N[i]); this.t.push(...q[i].uv); this.c.push(...q[i].c); }
  }
  get empty() { return this.p.length === 0; }
  geo() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.t, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    return g;
  }
}

/**
 * Casco de um pedaço de nave no eixo x, com rasgo `open` (rad) em cima: a pele
 * de fora (chapas com fuligem perto das pontas rasgadas, sujeira embaixo e a
 * faixa pintada em `band`), o forro de dentro (um pouco menor, com as mesmas
 * pontas) e a borda queimada que junta os dois onde o metal rasgou.
 */
function hullTube(R: number, len: number, open: number, jagA: boolean, jagB: boolean, band: number | null, rand: () => number) {
  const cols = 28, th0 = -Math.PI / 2 + open / 2, TH = Math.PI * 2 - open, D = 2.4, Ri = R * 0.972;
  const per = (on: boolean, fn: () => number) => {
    const a: number[] = [];
    for (let j = 0; j <= cols; j++) a.push(on ? fn() : 0);
    if (!open) a[cols] = a[0];
    return a;
  };
  const ja = per(jagA, () => Math.pow(rand(), 0.7) * 1.7), jb = per(jagB, () => Math.pow(rand(), 0.7) * 1.7);
  const ca = per(jagA, () => (rand() - 0.5) * 0.12), cb = per(jagB, () => (rand() - 0.5) * 0.12);
  // anéis ao longo do eixo (dois iguais em cada borda da faixa: a cor muda seco)
  const rows: { x: number; b: boolean }[] = [];
  const nRow = Math.max(6, Math.ceil(len / 1.1));
  const e1 = band === null ? NaN : band - 0.75, e2 = band === null ? NaN : band + 0.75;
  let s1 = band === null, s2 = s1;
  for (let i = 0; i <= nRow; i++) {
    const x = -len / 2 + (len * i) / nRow;
    if (!s1 && x > e1) { rows.push({ x: e1, b: false }, { x: e1, b: true }); s1 = true; }
    if (!s2 && x > e2) { rows.push({ x: e2, b: true }, { x: e2, b: false }); s2 = true; }
    rows.push({ x, b: x > e1 && x < e2 });
  }
  const vtx = (row: { x: number; b: boolean }, j: number, r0: number, outer: boolean): Vtx => {
    const da = row.x + len / 2, db = len / 2 - row.x;
    let x = row.x, r = r0;
    if (da < D) { const k = 1 - da / D; x += ja[j] * k; r *= 1 + ca[j] * k * k; }
    if (db < D) { const k = 1 - db / D; x -= jb[j] * k; r *= 1 + cb[j] * k * k; }
    const th = th0 + (TH * j) / cols, sn = Math.sin(th), cs = Math.cos(th);
    // fuligem perto das pontas rasgadas, sujeira embaixo e manchas queimadas
    const edge = Math.min(jagA ? da : 99, jagB ? db : 99);
    let k = 0.3 + 0.7 * smooth(edge, 0.2, 3.4);
    if (outer) {
      k *= 0.84 + 0.16 * clamp01((0.7 - sn) / 1.2);
      const n = Math.sin(row.x * 0.83 + j * 0.61 + R) * Math.sin(row.x * 0.31 - j * 1.37);
      if (n > 0.55) k *= 1 - (n - 0.55) * 1.1;
    } else k *= 0.82 + 0.18 * Math.sin(j * 2.1 + row.x * 0.4);
    const c = outer && row.b ? [ORANGE.r * k, ORANGE.g * k, ORANGE.b * k] : [k, k, k];
    return { p: [x, -r * sn, r * cs], n: [0, -sn, cs], uv: [x / HULL_TILE, (r0 * TH * j) / cols / HULL_TILE], c };
  };
  const outer = new GeoBuf(), inner = new GeoBuf(), rim = new GeoBuf();
  for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < cols; j++) {
    outer.quad([vtx(rows[i], j, R, true), vtx(rows[i + 1], j, R, true), vtx(rows[i + 1], j + 1, R, true), vtx(rows[i], j + 1, R, true)]);
    inner.quad([vtx(rows[i], j, Ri, false), vtx(rows[i + 1], j, Ri, false), vtx(rows[i + 1], j + 1, Ri, false), vtx(rows[i], j + 1, Ri, false)]);
  }
  const char = (v: Vtx, n: number[]): Vtx => ({ ...v, n, c: [0.55, 0.5, 0.48] });
  for (const [on, row, nx] of [[jagA, rows[0], -1], [jagB, rows[rows.length - 1], 1]] as [boolean, { x: number; b: boolean }, number][]) {
    if (!on) continue;
    const n = [nx, 0, 0];
    for (let j = 0; j < cols; j++) rim.quad([char(vtx(row, j, R, true), n), char(vtx(row, j + 1, R, true), n), char(vtx(row, j + 1, Ri, false), n), char(vtx(row, j, Ri, false), n)]);
  }
  if (open) for (const [j, sg] of [[0, 1], [cols, -1]]) {
    const th = th0 + (TH * j) / cols, n = [0, sg * Math.cos(th), sg * Math.sin(th)];
    for (let i = 0; i < rows.length - 1; i++) rim.quad([char(vtx(rows[i], j, R, true), n), char(vtx(rows[i + 1], j, R, true), n), char(vtx(rows[i + 1], j, Ri, false), n), char(vtx(rows[i], j, Ri, false), n)]);
  }
  return { outer: outer.geo(), inner: inner.geo(), rim: rim.empty ? null : rim.geo() };
}

/** Costela (anel) por dentro do forro, com o mesmo rasgo. */
function ribGeo(r: number, open: number) {
  const geo = new THREE.TorusGeometry(r, 0.11, 4, 28, Math.PI * 2 - open);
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

type End = 'open' | 'closed' | 'cone';
interface SecSpec {
  u0: number; u1: number; v?: number; turn?: number;
  R: number; c: number; pitch: number; roll: number; open: number;
  a: End; b: End; cone?: number; headroom: number; lights?: number;
}
interface Sec {
  f: Frame; len: number; R: number; open: number; a: End; b: End; cone: number;
  y: (w: number) => number; floor: (w: number, v: number) => number; hw: (w: number) => number; rot: THREE.Euler;
  /** Ponto da peça a partir do eixo (x ao longo, Y para cima, Z para o lado), com ou sem o `roll`. */
  at: (x: number, Y: number, Z: number, roll?: boolean) => THREE.Vector3;
  /** Direção da peça a partir do eixo. */
  dir: (x: number, Y: number, Z: number, roll?: boolean) => THREE.Vector3;
  /** Altura do chão mais alto em volta de (w, v) num raio `r`. */
  top: (w: number, v: number, r: number) => number;
}

/** Tudo de uma nave: as malhas juntas por material, as colisões e o escuro de dentro. */
class Ctx {
  skin = new RichMerge(); liner = new RichMerge(); bulk = new RichMerge(); deck = new RichMerge(); floor = new RichMerge();
  frame = new RichMerge(); burnt = new RichMerge(); decal = new RichMerge(); suit = new RichMerge(); visor = new RichMerge();
  screen = new RichMerge();
  snow = new Merge(true); lights = new Merge(); screens = new Merge(); glass = new Merge();
  secs: Sec[] = [];
  info: ShipInfo;
  constructor(readonly host: WreckHost, readonly g: THREE.Group, readonly p: Piece, readonly at: THREE.Vector3, readonly ground: (lx: number, lz: number) => number, readonly mesh: (lx: number, lz: number) => number, ship: boolean, big = false) {
    this.info = { occ: (x, y, z) => this.occAt(x, y, z), r: p.r, big, bodies: [] };
    if (ship) host.ship(at, this.info);
  }
  gr(f: Frame, u: number, v: number) { return this.ground(f.x(u, v), f.z(u, v)); }
  /** O mais alto entre o relevo e a malha desenhada do terreno. */
  grTop(f: Frame, u: number, v: number) { const x = f.x(u, v), z = f.z(u, v); return Math.max(this.ground(x, z), this.mesh(x, z)); }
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
  /**
   * Luz do dia num ponto local: 1 fora do casco; dentro de uma parte fechada
   * quase nada (o fundo de uma caverna), mais claro perto das pontas abertas e
   * no porão sem teto.
   */
  occAt(x: number, y: number, z: number) {
    let o = 1;
    for (const s of this.secs) {
      const f = s.f, dx = x - f.ox, dz = z - f.oz;
      const u = f.c * dx - f.s * dz, v = f.s * dx + f.c * dz, half = s.len / 2;
      const lo = s.a === 'closed' ? -half + 0.05 : -half, hi = s.b === 'cone' ? half + s.cone : s.b === 'closed' ? half - 0.05 : half;
      if (u < lo || u > hi) continue;
      const h = y - s.y(u), rr = u > half ? s.R * (1 - (u - half) / s.cone) : s.R;
      if (h * h + v * v > rr * rr * 0.97) continue;
      let k = s.open ? 0.3 + 0.42 * clamp01((h + s.R * 0.3) / (s.R * 1.2)) : 0.04;
      const de = Math.min(s.a === 'open' ? u + half : 99, s.b === 'open' ? half - u : 99);
      k += (1 - k) * (1 - smooth(de, 0.3, 5.5));
      o = Math.min(o, k);
    }
    return o;
  }
  finish(lightMat: THREE.MeshBasicMaterial) {
    const M = wreckMats(), occ = (x: number, y: number, z: number) => this.occAt(x, y, z);
    const put = (m: RichMerge | Merge, mat: THREE.Material, blocks = false, shade = true) => {
      if (m.empty) return;
      const mesh = m.mesh(mat, shade ? occ : undefined);
      this.g.add(mesh);
      if (blocks) this.host.blocker(mesh);
    };
    put(this.skin, M.skin, true);
    put(this.liner, M.liner, true);
    put(this.bulk, M.bulk, true);
    put(this.frame, M.frame, true);
    put(this.burnt, M.burnt, true);
    put(this.deck, M.deck);
    put(this.floor, M.floor);
    put(this.suit, M.suit);
    put(this.visor, M.visor);
    put(this.snow, M.snow);
    put(this.decal, M.decal);
    put(this.lights, lightMat, false, false);
    put(this.screens, new THREE.MeshBasicMaterial({ color: 0x123a42 }), false, false);
    put(this.glass, M.glass, false, false);
    if (!this.screen.empty) {
      const mat = new THREE.MeshBasicMaterial({ map: screenTexture() });
      this.host.flicker(mat);
      put(this.screen, mat, false, false);
    }
  }
}

/** Um pedaço de casco que dá para atravessar a pé (o chão é o gelo). */
function section(ctx: Ctx, f0: Frame, s: SecSpec, rand: () => number): Sec {
  const len = s.u1 - s.u0, um = (s.u0 + s.u1) / 2;
  const f = f0.sub(um, s.v ?? 0, s.turn ?? 0);
  const sp = Math.sin(s.pitch), R = s.R;
  const floor = (w: number, v: number) => ctx.gr(f, w, v);
  /** Chão de dentro: o gelo mais alto em volta (a malha do terreno é grossa e não pode furar o piso). */
  const fm = (w: number, v: number) => ctx.grTop(f, w, v);
  const deckY = (w: number, v: number) => Math.max(fm(w, v), fm(w - 0.6, v), fm(w + 0.6, v), fm(w, v - 0.6), fm(w, v + 0.6)) + 0.06;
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
  const rot = f.rot(s.roll, s.pitch), rotNR = f.rot(0, s.pitch), center = f.v3(0, yc, 0);
  /** Meia largura livre na altura dos pés. */
  const hw = (w: number) => { const d = Math.max(floor(w, 0), floor(w, -R * 0.5), floor(w, R * 0.5)) - y(w) + 0.45; return d * d < R * R ? Math.sqrt(R * R - d * d) - 0.2 : 0; };
  const sec: Sec = {
    f, len, R, open: s.open, a: s.a, b: s.b, cone: s.cone ?? R * 2, y, floor, hw, rot,
    at: (x, Y, Z, roll = false) => new THREE.Vector3(x, Y, Z).applyEuler(roll ? rot : rotNR).add(center),
    dir: (x, Y, Z, roll = false) => new THREE.Vector3(x, Y, Z).applyEuler(roll ? rot : rotNR).normalize(),
    top: (w, v, r) => Math.max(deckY(w, v), deckY(w - r, v), deckY(w + r, v), deckY(w, v - r), deckY(w, v + r)),
  };
  ctx.secs.push(sec);

  const tube = hullTube(R, len, s.open, s.a === 'open', s.b === 'open', s.open ? null : len * 0.18, rand);
  ctx.skin.add(tube.outer, center, rot);
  ctx.liner.add(tube.inner, center, rot);
  if (tube.rim) ctx.burnt.add(tube.rim, center, rot);
  ctx.clear(f, -len / 2, 0, len / 2 + (s.b === 'cone' ? (s.cone ?? R * 2) * 0.8 : 0), 0, R + 0.8);
  // costelas por dentro e o encanamento nas paredes
  const rib = ribGeo(R * 0.972 - 0.1, s.open);
  for (let w = -len / 2 + 1.8; w <= len / 2 - 1.6; w += 3.2) ctx.frame.add(rib, f.v3(w, y(w), 0), rot, 1, { tint: 0.85 });
  const tube1 = new THREE.CylinderGeometry(0.13, 0.13, 1, 8, 1, true);
  tube1.rotateZ(Math.PI / 2);
  const cable = new THREE.CylinderGeometry(0.045, 0.045, 1, 5, 1, true);
  cable.rotateZ(Math.PI / 2);
  for (const side of [-1, 1]) {
    const hh = 3.1 - (yc - floor(0, 0));
    if (Math.abs(hh) >= R - 0.4) continue;
    const lat = Math.sqrt(R * R - hh * hh) - 0.42;
    ctx.frame.add(tube1, f.v3(0, yc + hh, side * lat), f.rot(0, s.pitch), new THREE.Vector3(len - 3, 1, 1), { tint: 0.7 });
    // feixe de cabos logo abaixo (um deles caído no meio)
    for (let k = 0; k < 3; k++) ctx.burnt.add(cable, f.v3(0, yc + hh - 0.3 - k * 0.1, side * (lat + 0.08 - k * 0.02)), f.rot(0, s.pitch), new THREE.Vector3(len - 3.4, 1, 1), { tint: k === 1 ? 1.6 : 1 });
  }
  // luzes de emergência nas paredes
  const lights = s.lights ?? 3;
  for (let i = 0; i < lights; i++) {
    const w = -len / 2 + (len * (i + 0.5)) / lights, side = i % 2 ? 1 : -1;
    const hh = floor(w, 0) + 2.3 - y(w);
    if (Math.abs(hh) >= R - 0.2) continue;
    const lat = Math.sqrt(R * R - hh * hh) - 0.16;
    ctx.lights.add(BOX(), f.v3(w, y(w) + hh, side * lat), f.rot(), new THREE.Vector3(0.7, 0.1, 0.1));
    ctx.frame.add(BOX(), f.v3(w, y(w) + hh, side * (lat + 0.05)), f.rot(), new THREE.Vector3(0.82, 0.18, 0.08), { tint: 0.5 });
  }
  // neve por cima (num casco aberto, dos dois lados do rasgo)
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
  // pontas: anteparo (parede inteira, forro por dentro e casco por fora) ou nariz
  for (const [end, side] of [[s.a, -1], [s.b, 1]] as [End, number][]) {
    if (end === 'open') continue;
    const w = (side * len) / 2, h = hw(w - side * 0.4);
    ctx.wall(f, w - side * 0.3, -h - 0.4, w - side * 0.3, h + 0.4, 0.35, y(w) + R);
    const disc = new THREE.CircleGeometry(R * 0.975, 28);
    const din = disc.clone().rotateY(-side * Math.PI / 2);
    ctx.bulk.add(din, f.v3(w - side * 0.15, y(w), 0), rot, 1, { uv: [R / 2, R / 2], tint: 0.9 });
    if (end === 'closed') ctx.skin.add(disc.clone().rotateY(side * Math.PI / 2), f.v3(w, y(w), 0), rot, 1, { uv: [R / 2, R / 2], tint: 0.8 });
    if (end === 'cone') {
      const L = s.cone ?? R * 2;
      const nose = new THREE.ConeGeometry(R, L, 28, 4, true);
      nose.rotateZ(-Math.PI / 2);
      ctx.skin.add(nose, f.v3(w + L / 2, y(w + L / 2), 0), rot, 1, { uv: [(R * Math.PI * 2) / HULL_TILE, L / HULL_TILE] });
      // para-brisa curvo da cabine (uma faixa do cone, um pouco por fora)
      const t0 = 0.1, t1 = 0.36;
      const shield = new THREE.CylinderGeometry(R * (1 - t1) * 1.012, R * (1 - t0) * 1.012, L * (t1 - t0), 16, 1, true, -Math.PI / 2 - 0.85, 1.7);
      shield.rotateZ(-Math.PI / 2);
      ctx.glass.add(shield, f.v3(w + L * (t0 + t1) / 2, y(w + L * (t0 + t1) / 2), 0), rot);
      const strut = new THREE.BoxGeometry(L * (t1 - t0) * 1.08, 0.12, 0.14);
      for (const a of [-0.85, -0.3, 0.3, 0.85]) {
        const th = -Math.PI / 2 + a, tm = (t0 + t1) / 2, rr = R * (1 - tm) * 1.02;
        const slope = Math.atan(R / L);
        ctx.frame.add(strut, sec.at(w + L * tm, -rr * Math.sin(th), rr * Math.cos(th), true), new THREE.Euler(th + Math.PI / 2 + s.roll, f.yaw, s.pitch - slope * -Math.sin(th), 'YZX'), 1, { tint: 0.55 });
      }
      ctx.snow.add(rock(rand), f.v3(w + L * 0.42, y(w + L * 0.42) + R * 0.5, 0), f.rot(0, s.pitch - 0.3), new THREE.Vector3(L * 0.22, R * 0.16, R * 0.45));
      for (let k = 1; k <= 3; k++) { const ww = w + (L * k) / 4, rr = R * (1 - k / 4); if (rr > 0.6) ctx.col(f, ww, 0, rr * 0.95, y(ww) + rr); }
    }
  }
  // piso de chapas (algumas faltando) por cima do gelo sujo, e neve entrando pelas pontas abertas
  const plate = BOX();
  for (let w = -len / 2 + 1.4; w < len / 2 - 1.2; w += 2.2) {
    const h = hw(w) - 0.5;
    for (let v = -h + 1.1; v <= h - 1.1 + 0.01; v += 2.2) {
      if (rand() < 0.16) continue;
      const c4 = [deckY(w - 1, v - 1), deckY(w + 1, v - 1), deckY(w - 1, v + 1), deckY(w + 1, v + 1), deckY(w, v)];
      const top = Math.max(...c4), low = Math.min(...c4);
      if (top - low > 0.4) continue; // rampa demais: o gelo aparece
      ctx.deck.add(plate, f.v3(w, top + 0.01, v), f.rot(0, 0, (rand() - 0.5) * 0.04), new THREE.Vector3(2.12, 0.1, 2.12), { tint: 0.8 + rand() * 0.25 });
    }
  }
  {
    const buf = new GeoBuf(), nu = Math.max(2, Math.ceil(len / 0.7)), nv = 10;
    const pt = (w: number, k: number): Vtx => {
      const d = floor(w, 0) - y(w), cw = (d * d < R * R ? Math.sqrt(R * R - d * d) : 0.6) - 0.05;
      const v = (k / nv - 0.5) * 2 * cw;
      const t = (s.open ? 1.35 : 0.42) + (s.open ? 0.2 : 0.12) * Math.sin(w * 1.7 + v * 2.3) * Math.sin(w * 0.6 - v);
      return { p: f.v3(w, deckY(w, v), v), n: [0, 1, 0], uv: [w / 2, v / 2], c: [t, t, t * 1.04] };
    };
    for (let i = 0; i < nu; i++) for (let k = 0; k < nv; k++) {
      const w0 = -len / 2 + 0.1 + ((len - 0.2) * i) / nu, w1 = -len / 2 + 0.1 + ((len - 0.2) * (i + 1)) / nu;
      buf.quad([pt(w0, k), pt(w1, k), pt(w1, k + 1), pt(w0, k + 1)]);
    }
    ctx.floor.raw(buf.geo());
  }
  for (const [end, side] of [[s.a, -1], [s.b, 1]] as [End, number][]) {
    if (end !== 'open') continue;
    const w = (side * len) / 2;
    for (let k = 0; k < 3; k++) ctx.drift(f, w - side * (0.3 + rand() * 2.2), (rand() - 0.5) * hw(w) * 1.4, 2 + rand() * 2.5, 0.3 + rand() * 0.35, 1.6 + rand() * 1.8, rand);
    tornEnd(ctx, sec, side, rand);
  }
  if (!s.open) hullDetail(ctx, sec, rand);
  return sec;
}

/** Ponta rasgada: longarinas tortas saindo do metal, cabos pendurados e fuligem por fora. */
function tornEnd(ctx: Ctx, s: Sec, side: number, rand: () => number) {
  const e = (side * s.len) / 2, R = s.R;
  const beam = new THREE.BoxGeometry(1, 0.16, 0.12);
  for (let i = 0; i < 5; i++) {
    const th = -Math.PI / 2 + (s.open ? (rand() < 0.5 ? -1 : 1) * (s.open / 2 + 0.3 + rand() * 1.2) : (rand() - 0.5) * 3.4);
    const l = 0.8 + rand() * 1.6, rr = R * 0.985, bend = (rand() - 0.5) * 0.7;
    ctx.frame.add(beam, s.at(e + side * (l / 2 - 0.9), -rr * Math.sin(th), rr * Math.cos(th), true), new THREE.Euler(th + Math.PI / 2, s.f.yaw, bend * side, 'YZX'), new THREE.Vector3(l, 1, 1), { tint: 0.6 });
  }
  // cabos pendurados do teto, logo depois do rasgo
  for (let i = 0; i < 4; i++) {
    const w = e - side * (0.8 + rand() * 2.5), v = (rand() - 0.5) * R;
    const top = s.y(w) + Math.sqrt(Math.max(0.5, R * R - v * v)) * 0.95;
    if (s.open && Math.abs(v) < R * Math.sin(s.open / 2) + 0.3) continue;
    const l = 0.8 + rand() * 2.2;
    ctx.burnt.add(new THREE.CylinderGeometry(0.035, 0.035, l, 4), s.f.v3(w, top - l / 2, v), new THREE.Euler((rand() - 0.5) * 0.35, 0, (rand() - 0.5) * 0.35), 1, { tint: 1.4 });
  }
  // fuligem do lado de fora, perto do rasgo
  for (const sd of [-1, 1]) if (rand() < 0.8) wallDecal(ctx, s, e - side * (1 + rand() * 1.5), sd, 0, DECAL.scorch, 4 + rand() * 2, 3.4 + rand() * 1.5, { outside: true, elev: 0.15 + rand() * 0.5 });
}

/** Detalhes do casco por fora: grades de ventilação, corrimão com suportes e escotilhas de vidro. */
function hullDetail(ctx: Ctx, s: Sec, rand: () => number) {
  const R = s.R, e = s.len / 2;
  const vent = BOX(), rail = new THREE.CylinderGeometry(0.04, 0.04, 1, 5), post = new THREE.CylinderGeometry(0.035, 0.035, 0.2, 4);
  rail.rotateZ(Math.PI / 2);
  for (const sd of [-1, 1]) {
    const thV = -Math.PI / 2 + sd * 1.05, thR = -Math.PI / 2 + sd * 0.62;
    for (let w = -e + 2.5; w < e - 2.5; w += 3.4) {
      if (rand() < 0.3) continue;
      ctx.skin.add(vent, s.at(w, -(R + 0.04) * Math.sin(thV), (R + 0.04) * Math.cos(thV), true), new THREE.Euler(thV + Math.PI / 2, s.f.yaw, 0, 'YZX'), new THREE.Vector3(0.9, 0.1, 0.55), { uvTile: 0.6, tint: 0.62 });
    }
    // corrimão (para quem andava por fora em órbita)
    const rr = R + 0.17;
    ctx.frame.add(rail, s.at(0, -rr * Math.sin(thR), rr * Math.cos(thR), true), s.rot, new THREE.Vector3(s.len - 4, 1, 1), { tint: 0.9 });
    for (let w = -e + 2.2; w <= e - 2; w += 2.6) ctx.frame.add(post, s.at(w, -(R + 0.08) * Math.sin(thR), (R + 0.08) * Math.cos(thR), true), new THREE.Euler(thR + Math.PI / 2, s.f.yaw, 0, 'YZX'), 1, { tint: 0.9 });
    // escotilhas redondas (escuras: lá dentro não tem luz)
    const thW = -Math.PI / 2 + sd * 1.32;
    for (let w = -e + 3; w < e - 3; w += 2.6) {
      const p = s.at(w, -(R + 0.02) * Math.sin(thW), (R + 0.02) * Math.cos(thW), true), q = new THREE.Euler(thW + Math.PI / 2, s.f.yaw, 0, 'YZX');
      ctx.glass.add(new THREE.CylinderGeometry(0.2, 0.2, 0.06, 12), p, q);
      ctx.frame.add(new THREE.TorusGeometry(0.24, 0.05, 4, 12).rotateX(Math.PI / 2), p, q, 1, { tint: 0.8 });
    }
  }
}

// ─── Decalques ──────────────────────────────────────────────────────────

/** Quadrilátero de textura: centro, direita e cima (direções da peça), tamanho e casa do atlas. */
function texQuad(m: RichMerge, c: THREE.Vector3, right: THREE.Vector3, up: THREE.Vector3, w: number, h: number, uv: [number, number, number, number], tint = 1) {
  const n = right.clone().cross(up).normalize(), buf = new GeoBuf(), col = [tint, tint, tint];
  const P = (a: number, b: number) => c.clone().addScaledVector(right, a * w).addScaledVector(up, b * h);
  const T = (a: number, b: number) => [uv[0] + (uv[2] - uv[0]) * (a + 0.5), uv[1] + (uv[3] - uv[1]) * (b + 0.5)];
  buf.quad([
    { p: P(-0.5, -0.5), n, uv: T(-0.5, -0.5), c: col }, { p: P(0.5, -0.5), n, uv: T(0.5, -0.5), c: col },
    { p: P(0.5, 0.5), n, uv: T(0.5, 0.5), c: col }, { p: P(-0.5, 0.5), n, uv: T(-0.5, 0.5), c: col },
  ]);
  m.raw(buf.geo());
}

/**
 * Decalque curvo no casco: por dentro (no forro) ou por fora. `w` no eixo, lado
 * ±1, `hUp` acima do chão (ou `elev`, o ângulo acima da horizontal). O texto lê
 * da esquerda para a direita para quem olha a parede.
 */
function wallDecal(ctx: Ctx, s: Sec, w: number, side: number, hUp: number, tile: number, wide: number, tall: number, o: { outside?: boolean; elev?: number; tint?: number } = {}) {
  const r = o.outside ? s.R * 1.006 : s.R * 0.962;
  let phc = o.elev ?? 0;
  if (o.elev === undefined) {
    const fy = Math.max(s.floor(w, 0), s.floor(w, side * Math.max(0, s.hw(w) - 0.3)));
    phc = Math.asin(THREE.MathUtils.clamp((fy + hUp - s.y(w)) / r, -0.85, 0.85));
  }
  const [u0, v0, u1, v1] = decalUV(tile), buf = new GeoBuf(), NU = 6, NV = 4, t = o.tint ?? 1;
  const flip = o.outside ? side > 0 : side < 0;
  const vt = (i: number, k: number): Vtx => {
    const a = (i / NU - 0.5) * wide, b = (k / NV - 0.5) * tall, ph = phc + b / r;
    const n = s.dir(0, -Math.sin(ph), -side * Math.cos(ph));
    if (o.outside) n.negate();
    const tu = flip ? i / NU : 1 - i / NU, tv = k / NV;
    return { p: s.at(w + a, r * Math.sin(ph), side * r * Math.cos(ph)), n, uv: [u0 + (u1 - u0) * tu, v0 + (v1 - v0) * tv], c: [t, t, t] };
  };
  for (let i = 0; i < NU; i++) for (let k = 0; k < NV; k++) buf.quad([vt(i, k), vt(i + 1, k), vt(i + 1, k + 1), vt(i, k + 1)]);
  ctx.decal.raw(buf.geo());
}

/**
 * Decalque no chão: o "para cima" da textura aponta para `ang` (0 = +u).
 * Com `y`, fica reto nessa altura (dentro, por cima das chapas); sem, segue o gelo.
 */
function floorDecal(ctx: Ctx, f: Frame, u: number, v: number, ang: number, tile: number, wide: number, deep: number, y: number | null, tint = 1) {
  const fu = Math.cos(ang), fv = Math.sin(ang), ru = -fv, rv = fu;
  const [u0, v0, u1, v1] = decalUV(tile), buf = new GeoBuf(), N = y === null ? 3 : 1, c = [tint, tint, tint];
  const vt = (i: number, k: number): Vtx => {
    const a = (i / N - 0.5) * wide, b = (k / N - 0.5) * deep, uu = u + ru * a + fu * b, vv = v + rv * a + fv * b;
    return { p: f.v3(uu, y ?? ctx.gr(f, uu, vv) + 0.06, vv), n: [0, 1, 0], uv: [u0 + ((u1 - u0) * i) / N, v0 + ((v1 - v0) * k) / N], c };
  };
  for (let i = 0; i < N; i++) for (let k = 0; k < N; k++) buf.quad([vt(i, k), vt(i + 1, k), vt(i + 1, k + 1), vt(i, k + 1)]);
  ctx.decal.raw(buf.geo());
}

/** Chão de dentro da nave mais alto em volta (para um decalque reto por cima das chapas). */
const floorTop = (s: Sec, w: number, v: number, r: number) => s.top(w, v, r) + 0.1;

// ─── Tripulação ─────────────────────────────────────────────────────────

type J = [number, number, number];
/** Pose (metros, frente em +x, direita em +z, chão em y = 0): pernas e braços da esquerda e da direita. */
interface Pose { pelvis: J; neck: J; head: J; face: J; side: J; legs: ([J, J, J] | null)[]; arms: ([J, J, J] | null)[] }
const POSES: Record<'sentado' | 'rastejando' | 'piloto' | 'enterrado', Pose> = {
  // encostado na parede, a cabeça caída para o lado
  sentado: {
    pelvis: [0.05, 0.17, 0], neck: [-0.12, 0.7, 0.03], head: [0, 0.84, 0.12], face: [0.7, -0.65, 0.4], side: [0.15, 0, 1],
    legs: [[[0.38, 0.42, -0.16], [0.62, 0.1, -0.2], [0.7, 0.26, -0.22]], [[0.5, 0.12, 0.17], [0.92, 0.09, 0.22], [0.97, 0.27, 0.25]]],
    arms: [[[0.02, 0.38, -0.36], [0.2, 0.11, -0.44], [0.3, 0.08, -0.46]], [[0.12, 0.4, 0.3], [0.32, 0.36, 0.06], [0.41, 0.34, -0.02]]],
  },
  // de bruços, um braço esticado para a frente: tentou chegar até a saída
  rastejando: {
    pelvis: [0, 0.16, 0], neck: [0.6, 0.2, 0], head: [0.8, 0.22, -0.04], face: [0.2, -1, -0.55], side: [0, 0.1, 1],
    legs: [[[-0.45, 0.12, -0.14], [-0.9, 0.1, -0.2], [-0.96, 0.03, -0.21]], [[-0.38, 0.14, 0.24], [-0.78, 0.12, 0.36], [-0.84, 0.04, 0.37]]],
    arms: [[[0.88, 0.14, -0.3], [1.15, 0.1, -0.28], [1.26, 0.08, -0.28]], [[0.4, 0.12, 0.38], [0.62, 0.1, 0.42], [0.72, 0.08, 0.42]]],
  },
  // na cadeira, tombado para a frente
  piloto: {
    pelvis: [0, 0.62, 0], neck: [0.28, 1.08, 0.02], head: [0.47, 1.05, 0.06], face: [1, -0.75, 0.1], side: [0, 0, 1],
    legs: [[[0.45, 0.6, -0.14], [0.5, 0.12, -0.16], [0.68, 0.08, -0.17]], [[0.45, 0.6, 0.14], [0.5, 0.12, 0.16], [0.68, 0.08, 0.17]]],
    arms: [[[0.36, 0.72, -0.34], [0.42, 0.45, -0.38], [0.45, 0.36, -0.38]], [[0.35, 0.85, 0.3], [0.5, 0.7, 0.2], [0.58, 0.66, 0.16]]],
  },
  // enterrado na neve do lado de fora, só o capacete e um braço para cima
  enterrado: {
    pelvis: [-0.05, -0.45, 0], neck: [0.12, 0.18, 0], head: [0.25, 0.33, 0.06], face: [0.7, 0.3, 0.25], side: [0.2, 0, 1],
    legs: [null, null],
    arms: [[[0.3, 0.05, -0.38], [0.55, 0.06, -0.42], [0.65, 0.07, -0.42]], [[0.15, 0.55, 0.32], [0.19, 1.02, 0.36], [0.2, 1.16, 0.37]]],
  },
};

const VISOR = new THREE.SphereGeometry(0.176, 14, 8, Math.PI / 2 - 0.95, 1.9, Math.PI / 2 - 0.62, 1.1);
const HELMET = new THREE.SphereGeometry(0.17, 14, 10);
const KNOB = new THREE.SphereGeometry(1, 8, 6);

/** Tripulante congelado no traje: `base` no chão (local da peça), virado para `yaw`. */
function corpse(ctx: Ctx, pose: Pose, base: THREE.Vector3, yaw: number, rand: () => number, frost = 1) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const P = (j: J) => new THREE.Vector3(base.x + c * j[0] + s * j[2], base.y + j[1], base.z - s * j[0] + c * j[2]);
  const D = (j: J) => new THREE.Vector3(c * j[0] + s * j[2], j[1], -s * j[0] + c * j[2]).normalize();
  const pel = P(pose.pelvis), neck = P(pose.neck), head = P(pose.head);
  const U = neck.clone().sub(pel).normalize(), F = U.clone().cross(D(pose.side)).normalize(), S = F.clone().cross(U).normalize();
  const qT = basis(F, U), L = neck.distanceTo(pel), mid = pel.clone().lerp(neck, 0.5);
  const white = new THREE.Color().setScalar(0.88 + rand() * 0.1), dark = new THREE.Color(0.3, 0.31, 0.33);
  const limb = (a: THREE.Vector3, b: THREE.Vector3, r: number, tint: THREE.Color) => {
    const d = b.clone().sub(a), l = d.length();
    ctx.suit.add(new THREE.CapsuleGeometry(r, Math.max(0.01, l), 3, 8), a.clone().add(b).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(Y_AX, d.normalize()), 1, { tint });
  };
  ctx.suit.add(new THREE.CapsuleGeometry(0.15, Math.max(0.05, L - 0.1), 4, 10), mid, qT, new THREE.Vector3(0.85, 1, 1.3), { tint: white });
  ctx.suit.add(BOX(), pel.clone().lerp(neck, 0.68).addScaledVector(F, 0.13), qT, new THREE.Vector3(0.07, 0.16, 0.24), { tint: ORANGE });
  ctx.suit.add(BOX(), mid.clone().addScaledVector(F, -0.24).addScaledVector(U, 0.04), qT, new THREE.Vector3(0.18, 0.52, 0.4), { tint: 0.62 });
  ctx.suit.add(new THREE.CylinderGeometry(0.12, 0.13, 0.08, 12), neck.clone().addScaledVector(U, 0.03), qT, 1, { tint: 0.4 });
  ctx.suit.add(HELMET, head, qT, 1, { tint: white });
  ctx.visor.add(VISOR, head, new THREE.Quaternion().setFromUnitVectors(Z_AX, D(pose.face)));
  for (let k = 0; k < 2; k++) {
    const sd = k ? 1 : -1;
    const leg = pose.legs[k];
    if (leg) {
      const hip = pel.clone().addScaledVector(S, sd * 0.1), kn = P(leg[0]), an = P(leg[1]), toe = P(leg[2]);
      limb(hip, kn, 0.085, white);
      limb(kn, an, 0.074, white);
      limb(an, toe, 0.08, dark);
      ctx.suit.add(KNOB, kn, qT, 0.095, { tint: ORANGE });
    }
    const arm = pose.arms[k];
    if (arm) {
      const sh = neck.clone().addScaledVector(U, -0.08).addScaledVector(S, sd * 0.21), el = P(arm[0]), wr = P(arm[1]), hd = P(arm[2]);
      limb(sh, el, 0.068, white);
      limb(el, wr, 0.061, white);
      limb(wr, hd, 0.064, dark);
      ctx.suit.add(KNOB, sh, qT, 0.09, { tint: ORANGE });
      // geada no ombro
      if (frost) ctx.snow.add(snowMound(rand), sh.clone().add(new THREE.Vector3(0, 0.06, 0)), new THREE.Euler(0, rand() * 6.3, 0), new THREE.Vector3(0.11, 0.05 * frost, 0.1));
    }
  }
  if (frost) ctx.snow.add(snowMound(rand), head.clone().add(new THREE.Vector3(0, 0.13, 0)), new THREE.Euler(0, rand() * 6.3, 0), new THREE.Vector3(0.13, 0.06 * frost, 0.12));
  ctx.info.bodies.push(head.clone());
}

// ─── Peças de dentro ────────────────────────────────────────────────────

/** Cadeira de piloto. */
function seat(ctx: Ctx, f: Frame, u: number, v: number, floorY: number, face: number) {
  ctx.frame.add(BOX(), f.v3(u, floorY + 0.45, v), f.rot(0, 0, face), new THREE.Vector3(0.6, 0.12, 0.6), { tint: 0.7 });
  ctx.frame.add(BOX(), f.v3(u - 0.3 * Math.cos(face), floorY + 0.85, v + 0.3 * Math.sin(face)), f.rot(0, 0, face), new THREE.Vector3(0.1, 0.8, 0.58), { tint: 0.7 });
  ctx.frame.add(BOX(), f.v3(u, floorY + 0.2, v), f.rot(0, 0, face), new THREE.Vector3(0.18, 0.4, 0.18));
  ctx.col(f, u, v, 0.4, floorY + 1.2);
}

/** Painel de controle encostado no anteparo da frente, com telas apagadas (e uma que ainda liga). */
function console_(ctx: Ctx, sec: Sec, w: number, width: number, rand: () => number, live = false) {
  const f = sec.f, fy = Math.max(sec.floor(w, -width / 2), sec.floor(w, width / 2), sec.floor(w, 0));
  ctx.burnt.add(BOX(), f.v3(w, fy + 0.5, 0), f.rot(), new THREE.Vector3(0.8, 1, width));
  ctx.frame.add(BOX(), f.v3(w - 0.2, fy + 1.08, 0), f.rot(0, 0.55), new THREE.Vector3(0.55, 0.08, width), { tint: 0.6 });
  const n = Math.max(2, Math.round(width / 0.9));
  for (let i = 0; i < n; i++) {
    const v = -width / 2 + (width * (i + 0.5)) / n;
    if (live && i === Math.floor(n / 2)) {
      // a tela do meio: sinal de socorro, sinais vitais e "movimento no porão"
      const up = f.dir(Math.cos(0.55), Math.sin(0.55), 0), right = f.dir(0, 0, 1);
      const c = f.v3(w - 0.24, fy + 1.13, v).addScaledVector(right.clone().cross(up), 0.015);
      texQuad(ctx.screen, c, right, up, Math.min(1, width / n - 0.08), 0.42, [0, 0, 1, 1]);
      ctx.info.screen = c.clone();
    } else if (rand() < 0.8) ctx.screens.add(BOX(), f.v3(w - 0.24, fy + 1.13, v), f.rot(0, 0.55), new THREE.Vector3(0.36, 0.02, width / n - 0.12));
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

/** Tripulante sentado no chão, encostado na parede `side`, olhando para o meio; poça embaixo. */
function slumped(ctx: Ctx, s: Sec, w: number, side: number, rand: () => number) {
  const v = side * Math.max(0.6, s.hw(w) - 0.32), y = floorTop(s, w, v, 0.5) - 0.06;
  floorDecal(ctx, s.f, w + 0.35, v - side * 0.5, rand() * 6.3, DECAL.pool, 1.7, 1.7, y + 0.02);
  corpse(ctx, POSES.sentado, s.f.v3(w, y, v), s.f.yaw + side * Math.PI / 2, rand);
  ctx.col(s.f, w, v - side * 0.35, 0.45, y + 0.8);
}

/** Painel do forro caído no chão, torto. */
function fallenPanel(ctx: Ctx, s: Sec, w: number, v: number, rand: () => number) {
  const y = s.top(w, v, 0.6);
  ctx.bulk.add(BOX(), s.f.v3(w, y + 0.12, v), s.f.rot((rand() - 0.5) * 0.5, (rand() - 0.5) * 0.4, rand() * 3), new THREE.Vector3(1.6, 0.06, 1.1), { uvTile: 4, tint: 0.8 });
}

/**
 * Escotilha soldada no anteparo de trás (a ponta `a`), no lado `v`: a chapa
 * estufou para cá, como se alguma coisa tivesse batido do outro lado.
 */
function sealedHatch(ctx: Ctx, s: Sec, v: number, rand: () => number) {
  const f = s.f, w = -s.len / 2 + 0.3, fy = Math.max(s.floor(w, v - 0.6), s.floor(w, v + 0.6), s.floor(w, v), s.floor(w + 0.6, v));
  const H = 1.9, W = 1.05;
  // batente
  for (const sd of [-1, 1]) ctx.frame.add(BOX(), f.v3(w + 0.02, fy + H / 2 + 0.05, v + sd * (W / 2 + 0.08)), f.rot(), new THREE.Vector3(0.24, H + 0.3, 0.16), { tint: 0.75 });
  ctx.frame.add(BOX(), f.v3(w + 0.02, fy + H + 0.17, v), f.rot(), new THREE.Vector3(0.24, 0.16, W + 0.32), { tint: 0.75 });
  ctx.frame.add(BOX(), f.v3(w + 0.02, fy + 0.04, v), f.rot(), new THREE.Vector3(0.26, 0.1, W + 0.32), { tint: 0.75 });
  // a porta, estufada no meio (para +u, para dentro da sala)
  const door = new THREE.BoxGeometry(0.08, H, W, 1, 8, 6);
  const dp = door.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < dp.count; i++) {
    const yy = dp.getY(i) / (H / 2), zz = dp.getZ(i) / (W / 2);
    const k = Math.max(0, 1 - yy * yy) * Math.max(0, 1 - zz * zz);
    dp.setX(i, dp.getX(i) + k * 0.2 + (k > 0.1 ? (rand() - 0.5) * 0.03 : 0));
  }
  door.computeVertexNormals();
  ctx.burnt.add(door, f.v3(w + 0.06, fy + 0.1 + H / 2, v), f.rot(), 1, { tint: 1.6 });
  // volante da trava, torto
  const wheel = new THREE.TorusGeometry(0.2, 0.035, 5, 14).rotateY(Math.PI / 2);
  ctx.frame.add(wheel, f.v3(w + 0.3, fy + 1.05, v), f.rot(0.3, 0, 0), 1, { tint: 0.6 });
  for (const a of [0.3, 0.3 + Math.PI / 2]) ctx.frame.add(BOX(), f.v3(w + 0.3, fy + 1.05, v), f.rot(a, 0, 0), new THREE.Vector3(0.04, 0.4, 0.04), { tint: 0.6 });
  // cordão de solda em volta (gotas tortas)
  const bead = KNOB;
  const ring: [number, number][] = [];
  for (let i = 0; i <= 10; i++) { const t = i / 10; ring.push([-W / 2, t * H], [W / 2, t * H]); }
  for (let i = 1; i < 6; i++) { const t = i / 6; ring.push([-W / 2 + t * W, 0.02], [-W / 2 + t * W, H]); }
  for (const [dv, dy] of ring) ctx.frame.add(bead, f.v3(w + 0.12, fy + 0.1 + dy + (rand() - 0.5) * 0.04, v + dv + (rand() - 0.5) * 0.03), new THREE.Euler(rand(), rand(), rand()), new THREE.Vector3(0.05, 0.035, 0.05), { tint: 0.45 });
  // "NÃO ABRA" e mãos na porta; faixa de perigo no chão
  const right = f.dir(0, 0, -1), up = new THREE.Vector3(0, 1, 0);
  texQuad(ctx.decal, f.v3(w + 0.33, fy + 1.45, v), right, up, 0.95, 0.95, decalUV(DECAL.naoAbra));
  texQuad(ctx.decal, f.v3(w + 0.33, fy + 0.62, v + 0.05), right, up, 0.9, 0.9, decalUV(DECAL.hands));
  floorDecal(ctx, f, w + 0.95, v, Math.PI / 2, DECAL.hazard, 1.6, 1.4, floorTop(s, w + 0.95, v, 0.8));
  ctx.info.hatch = f.v3(w + 0.2, fy + 1.1, v);
}

/** Pegadas na neve saindo da nave que, de repente, acabam. */
function footprints(ctx: Ctx, f: Frame, u: number, v: number, ang: number, n: number, rand: () => number) {
  let a = ang;
  for (let i = 0; i < n; i++) {
    a += (rand() - 0.5) * 0.16;
    u += Math.cos(a) * 1.35; v += Math.sin(a) * 1.35;
    if (!ctx.host.caveFree(ctx.at, f.x(u, v), f.z(u, v))) break;
    floorDecal(ctx, f, u, v, a + (rand() - 0.5) * 0.08, DECAL.footprints, 1.1, 1.1, null, 1 - (i / n) * 0.25);
  }
  ctx.info.trailEnd = f.v3(u, ctx.gr(f, u, v) + 1, v);
}

/** Asa de chapa com neve por cima. */
function wing(ctx: Ctx, pos: THREE.Vector3, rot: THREE.Euler, size: THREE.Vector3, stripe: boolean) {
  ctx.skin.add(BOX(), pos, rot, size, { uvTile: HULL_TILE, tint: 0.92 });
  if (stripe) ctx.skin.add(BOX(), pos.clone().add(new THREE.Vector3(size.x * 0.32, 0.02, 0).applyEuler(rot)), rot, new THREE.Vector3(size.x * 0.14, size.y * 1.1, size.z * 1.01), { uvTile: HULL_TILE, tint: ORANGE });
  ctx.snow.add(BOX(), pos.clone().add(new THREE.Vector3(0, size.y * 0.5 + 0.12, 0).applyEuler(rot)), rot, new THREE.Vector3(size.x * 0.86, 0.32, size.z * 0.9));
}

// ─── Cargueiro ──────────────────────────────────────────────────────────

/**
 * Cargueiro Kestrel-9, que perdeu a órbita no cinturão e caiu de bico no gelo,
 * partido em três: cabine na frente (o piloto ainda na cadeira e a tela do
 * socorro ligada), porão sem teto (cheio de neve e contêineres, alguém que se
 * arrastou até morrer) e sala de máquinas atrás, com a escotilha soldada.
 * Um baú em cada parte. `seed` dá a semente própria da nave.
 */
export function buildFreighter(host: WreckHost, at: THREE.Vector3, seed: () => number) {
  const rand = mulberry(Math.floor(seed() * 4294967296));
  const { g, p, ground, mesh } = host.piece(at, 54);
  const ctx = new Ctx(host, g, p, at, ground, mesh, true, true);
  const f0 = new Frame(0, 0, rand() * Math.PI * 2);
  const R = 5.5, H = 3.6;
  const front = section(ctx, f0, { u0: 6, u1: 28, R, c: 1.4, pitch: -0.05, roll: 0.12, open: 0, a: 'open', b: 'cone', cone: 13, headroom: H }, rand);
  const mid = section(ctx, f0, { u0: -20, u1: 2, R, c: 1.2, pitch: 0.02, roll: 0.2, open: 1.9, a: 'open', b: 'open', headroom: H, lights: 2 }, rand);
  const rear = section(ctx, f0, { u0: -44, u1: -24, v: 1, turn: 0.12, R, c: 1.5, pitch: 0.04, roll: -0.1, open: 0, a: 'closed', b: 'open', headroom: H }, rand);

  // cabine: painel (uma tela ainda liga), duas cadeiras com o piloto tombado numa, o baú e os recados
  {
    const s = front, f = s.f, e = s.len / 2;
    console_(ctx, s, e - 0.9, Math.min(5, s.hw(e - 0.9) * 1.4), rand, true);
    for (const v of [-1.4, 1.4]) seat(ctx, f, e - 3, v, Math.max(s.floor(e - 3, v), s.floor(e - 3.3, v)), 0);
    const sy = Math.max(s.floor(e - 3, 1.4), s.floor(e - 3.3, 1.4));
    corpse(ctx, POSES.piloto, f.v3(e - 3.05, sy - 0.04, 1.4), f.yaw, rand, 0.6);
    chestAt(ctx, s, e - 6, -1);
    wallDecal(ctx, s, e - 5.2, 1, 1.45, DECAL.dias, 1.5, 1.5);
    wallDecal(ctx, s, e - 8.4, -1, 1.2, DECAL.hands, 1.3, 1.3);
    wallDecal(ctx, s, -1.5, 1, 1.5, DECAL.splatter, 1.8, 1.8);
    wallDecal(ctx, s, -4.5, -1, 1.55, DECAL.sos, 1.6, 1.6);
    // alguém foi arrastado da cabine para fora, pela ponta rasgada
    for (let k = 0; k < 3; k++) { const w = -2.5 - k * 2.6; floorDecal(ctx, f, w, 0.4 - k * 0.15, Math.PI / 2, DECAL.drag, 2.7, 1.1, floorTop(s, w, 0.3, 1.3), 1 - k * 0.22); }
    // cabos soltos pendurados do teto e um painel do forro caído
    for (let i = 0; i < 4; i++) {
      const w = -e + 3 + rand() * (s.len - 8), v = (rand() - 0.5) * 3, l = 1 + rand() * 1.6;
      const top = s.y(w) + R * 0.92;
      ctx.burnt.add(new THREE.CylinderGeometry(0.04, 0.04, l, 4), f.v3(w, top - l / 2, v), new THREE.Euler((rand() - 0.5) * 0.3, 0, (rand() - 0.5) * 0.3), 1, { tint: 1.4 });
    }
    fallenPanel(ctx, s, 1.5, -1.6, rand);
    // por fora: o nome da nave dos dois lados e o rasgo de garra enorme
    for (const sd of [-1, 1]) wallDecal(ctx, s, -1, sd, 0, DECAL.kestrel, 7.5, 1.9, { outside: true, elev: 0.42 });
    wallDecal(ctx, s, 5.5, 1, 0, DECAL.gash, 4.6, 4.2, { outside: true, elev: -0.05 });
  }
  // porão: contêineres nas paredes, um tombado no meio, muita neve, o baú e quem se arrastou
  {
    const s = mid, f = s.f, cr = crate(7);
    for (const side of [-1, 1]) for (const w of [-8, -3.2, 5.2, 9]) {
      if (rand() < 0.2) continue;
      const v = side * (s.hw(w) - 1.2), k = 1.25;
      const y = Math.min(s.floor(w - 1.4, v), s.floor(w + 1.4, v)) - 0.12;
      const turn = (rand() - 0.5) * 0.12, stacked = rand() < 0.45;
      ctx.skin.add(cr, f.v3(w, y, v), f.rot(0, 0, turn), k, { uvTile: HULL_TILE, tint: ORANGE });
      if (stacked) ctx.skin.add(cr, f.v3(w, y + 1.2 * k, v), f.rot(0, 0, turn), k, { uvTile: HULL_TILE, tint: STEEL });
      ctx.wall(f, w - 1.5, v, w + 1.5, v, 0.85, y + (stacked ? 2.4 : 1.2) * k);
      if (rand() < 0.75) ctx.snow.add(BOX(), f.v3(w, y + (stacked ? 2.3 : 1.1) * k + 0.1, v), f.rot(0, 0, turn), new THREE.Vector3(2.5 * k, 0.22, 1.2 * k));
    }
    const ty = s.floor(0.5, 0.8) - 0.1;
    ctx.skin.add(cr, f.v3(0.5, ty, 0.8), f.rot(0.25, 0, 0.7), 1.2, { uvTile: HULL_TILE, tint: STEEL });
    ctx.col(f, 0.5, 0.8, 1.5, ty + 1.6);
    for (let i = 0; i < 10; i++) ctx.drift(f, (rand() - 0.5) * (s.len - 3), (rand() - 0.5) * s.hw(0) * 1.3, 2.5 + rand() * 3.5, 0.25 + rand() * 0.4, 2 + rand() * 2.5, rand);
    chestAt(ctx, s, 1.2, -1, true);
    // de bruços, a mão esticada para a cabine; o rastro de sangue vem lá de trás
    {
      const w = -5.5, v = 0.3, y = floorTop(s, w, v, 1.2) - 0.08;
      corpse(ctx, POSES.rastejando, f.v3(w, y, v), f.yaw, rand, 1.4);
      for (let k = 0; k < 2; k++) floorDecal(ctx, f, w - 2.1 - k * 2.5, v + 0.05 * k, -Math.PI / 2, DECAL.drag, 2.6, 1.1, floorTop(s, w - 2.1 - k * 2.5, v, 1.3), 1 - k * 0.3);
      floorDecal(ctx, f, w + 0.9, v - 0.1, 0.4, DECAL.splatter, 1.3, 1.3, y + 0.1);
      ctx.col(f, w + 0.2, v, 0.6, y + 0.4);
    }
    wallDecal(ctx, s, -1, 1, 1.5, DECAL.contagem, 2.2, 2.2);
    wallDecal(ctx, s, 7, -1, 1.1, DECAL.claws, 1.8, 1.8);
    wallDecal(ctx, s, -6, 1, 0, DECAL.gash, 5, 4.5, { outside: true, elev: 0.0 });
  }
  // sala de máquinas: reator apagado, canos, o baú, alguém encostado na parede e a escotilha soldada
  {
    const s = rear, f = s.f, e = s.len / 2;
    const rw = -e + 4, fy = s.floor(rw, 0);
    ctx.burnt.add(new THREE.CylinderGeometry(1.3, 1.45, 4.6, 16), f.v3(rw, fy + 2.3, 0), f.rot());
    ctx.frame.add(new THREE.CylinderGeometry(1.5, 1.5, 0.35, 16), f.v3(rw, fy + 1.2, 0), f.rot());
    ctx.frame.add(new THREE.CylinderGeometry(1.5, 1.5, 0.35, 16), f.v3(rw, fy + 3.6, 0), f.rot());
    ctx.screens.add(new THREE.CylinderGeometry(1.33, 1.33, 0.5, 16, 1, true), f.v3(rw, fy + 2.4, 0), f.rot());
    ctx.col(f, rw, 0, 1.6, fy + 4.6);
    for (const side of [-1, 1]) {
      const len = s.hw(rw) - 1.4;
      ctx.frame.add(new THREE.CylinderGeometry(0.22, 0.22, len, 8), f.v3(rw, fy + 3.2, side * (1.3 + len / 2)), new THREE.Euler(Math.PI / 2, f.yaw, 0, 'YXZ'));
    }
    chestAt(ctx, s, rw + 3.4, 1);
    sealedHatch(ctx, s, -Math.min(3.1, s.hw(-e + 0.6) - 1.1), rand);
    slumped(ctx, s, 1.5, -1, rand);
    wallDecal(ctx, s, 1.5, -1, 1.95, DECAL.eleOuve, 1.6, 1.6);
    wallDecal(ctx, s, -2.6, -1, 1.25, DECAL.claws, 1.9, 1.9);
    wallDecal(ctx, s, 4.8, 1, 1.4, DECAL.hands, 1.3, 1.3);
    fallenPanel(ctx, s, 5.5, 1.2, rand);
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
    ctx.skin.add(finGeo, finPos, finRot, 1, { uvTile: HULL_TILE, tint: 0.9 });
    ctx.snow.add(BOX(), finPos.clone().add(new THREE.Vector3(-2.05, 7.6, 0).applyEuler(finRot)), finRot, new THREE.Vector3(3.1, 0.3, 0.75));
  }
  // mastro com a luz de emergência
  ctx.frame.add(new THREE.CylinderGeometry(0.12, 0.16, 7, 6), front.f.v3(-3, front.y(-3) + R + 3, 0.8), f0.rot(0.18, 0.1));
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
  // um tripulante enterrado na neve perto do nariz, com o braço para cima
  {
    const u = 31, v = -9.5, y = gr0(u, v);
    const yaw = f0.yaw + 2.2;
    ctx.drift(f0, u - Math.cos(2.2) * 0.5, v + Math.sin(2.2) * 0.5, 2.2, 0.3, 1.7, rand);
    corpse(ctx, POSES.enterrado, f0.v3(u, y, v), yaw, rand, 1.6);
    ctx.col(f0, u, v, 0.6, y + 1.1);
  }
  // pegadas saindo pela fenda entre o porão e a cabine, que somem no meio do gelo
  footprints(ctx, f0, 4, R + 0.8, 1.1 + rand() * 0.3, 30, rand);
  // rastro do arrasto: pedaços de casco, vigas, sucata e neve revirada
  const plate = BOX(), beam = new THREE.BoxGeometry(1, 0.35, 0.35);
  for (let i = 0; i < 52; i++) {
    const u = -52 - Math.pow(rand(), 0.7) * 75, v = (rand() - 0.5) * (10 + (-u - 50) * 0.35);
    const x = f0.x(u, v), z = f0.z(u, v);
    if (!host.caveFree(at, x, z)) continue;
    const k = 0.5 + rand() * 1.3, y = ground(x, z) + 0.1;
    const e = new THREE.Euler((rand() - 0.5) * 1.2, rand() * Math.PI * 2, (rand() - 0.5) * 1.2);
    const pick = rand();
    if (pick < 0.4) ctx.skin.add(plate, new THREE.Vector3(x, y, z), e, new THREE.Vector3(2.4 * k, 0.22, 1.6 * k), { uvTile: HULL_TILE, tint: 0.55 + rand() * 0.4 });
    else if (pick < 0.55) ctx.skin.add(plate, new THREE.Vector3(x, y, z), e, new THREE.Vector3(1.8 * k, 0.22, 1.2 * k), { uvTile: HULL_TILE, tint: ORANGE });
    else if (pick < 0.72) ctx.frame.add(beam, new THREE.Vector3(x, y, z), e, new THREE.Vector3(3 * k, 1, 1), { tint: 0.8 });
    else if (pick < 0.86) ctx.burnt.add(rock(rand), new THREE.Vector3(x, y, z), e, 0.6 * k);
    else ctx.snow.add(rock(rand), new THREE.Vector3(x, y - 0.3 * k, z), new THREE.Euler(0, e.y, 0), new THREE.Vector3(2.2 * k, 0.7 * k, 1.6 * k));
  }
  const lights = new THREE.MeshBasicMaterial({ color: 0xc0281c });
  host.flicker(lights);
  ctx.finish(lights);
}

// ─── Nave pequena ───────────────────────────────────────────────────────

/** Nave de transporte caída e meio enterrada: entra-se pela traseira arrancada. Ninguém saiu dela. */
export function buildShuttle(host: WreckHost, at: THREE.Vector3, seed: () => number) {
  const rand = mulberry(Math.floor(seed() * 4294967296));
  const { g, p, ground, mesh } = host.piece(at, 16);
  const ctx = new Ctx(host, g, p, at, ground, mesh, true);
  const f0 = new Frame(0, 0, rand() * Math.PI * 2);
  const R = 2.9 + rand() * 0.4, len = 10 + rand() * 3;
  const s = section(ctx, f0, { u0: -len / 2, u1: len / 2, R, c: 0.9, pitch: (rand() - 0.5) * 0.08, roll: (rand() - 0.5) * 0.25, open: 0, a: 'open', b: 'cone', cone: R * 1.7, headroom: 2.6, lights: 2 }, rand);
  const f = s.f, e = len / 2;
  console_(ctx, s, e - 0.7, Math.min(3, s.hw(e - 0.7) * 1.3), rand);
  for (const v of [-0.95, 0.95]) seat(ctx, f, e - 2.2, v, s.floor(e - 2.2, v), 0);
  const chestSide = rand() < 0.5 ? -1 : 1;
  chestAt(ctx, s, -0.8, chestSide);
  // um tripulante (na cadeira ou encostado na parede) e um recado
  if (rand() < 0.5) {
    const v = rand() < 0.5 ? -0.95 : 0.95, sy = s.floor(e - 2.2, v);
    corpse(ctx, POSES.piloto, f.v3(e - 2.25, sy - 0.04, v), f.yaw, rand, 0.7);
  } else slumped(ctx, s, -3, -chestSide, rand);
  const notes = [DECAL.hands, DECAL.splatter, DECAL.sos, DECAL.eleOuve, DECAL.dias, DECAL.claws];
  wallDecal(ctx, s, 1.2, chestSide, 1.4, notes[Math.floor(rand() * notes.length)], 1.3, 1.3);
  floorDecal(ctx, f, 0.6, 0, rand() * 6.3, DECAL.pool, 1.5, 1.5, floorTop(s, 0.6, 0, 0.8), 0.9);
  // o registro dos dois lados
  for (const sd of [-1, 1]) wallDecal(ctx, s, -0.6, sd, 0, DECAL.shuttleReg, 3.6, 0.95, { outside: true, elev: 0.45 });
  // o motor arrancado ficou para trás, e uma asa cravada ao lado
  const bu = -e - 5 - rand() * 3, bv = (rand() - 0.5) * 4;
  ctx.frame.add(BELL(), f.v3(bu, s.floor(bu, bv) + 0.35, bv), f.rot(0.3, -0.5, rand()), R * 0.5, { tint: 0.7 });
  ctx.drift(f, bu + 0.6, bv, 3.4, 0.7, 3, rand);
  ctx.col(f, bu + 0.7, bv, 1, s.floor(bu, bv) + 1.2);
  const side = rand() < 0.5 ? -1 : 1, wu = (rand() - 0.5) * 4, wv = side * (R + 3.2);
  wing(ctx, f.v3(wu, s.floor(wu, wv) + 1.4, wv), f.rot(side * 0.95, 0.1, 0.3 * side), new THREE.Vector3(4.5, 0.4, 5.5), true);
  ctx.col(f, wu, wv, 1.5, s.floor(wu, wv) + 3);
  // sucata em volta e neve no pé do casco
  const plate = BOX();
  for (let i = 0; i < 10; i++) {
    const a = rand() * Math.PI * 2, d = R + 2 + rand() * 7, x = Math.cos(a) * d, z = Math.sin(a) * d;
    ctx.skin.add(plate, new THREE.Vector3(x, ground(x, z) + 0.08, z), new THREE.Euler((rand() - 0.5) * 1, rand() * 6.28, (rand() - 0.5) * 1), new THREE.Vector3(0.8 + rand() * 1.6, 0.16, 0.6 + rand()), { uvTile: HULL_TILE, tint: rand() < 0.7 ? 0.6 + rand() * 0.35 : ORANGE });
  }
  for (let i = 0; i < 6; i++) ctx.drift(f, -e + rand() * len * 1.2, (rand() < 0.5 ? -1 : 1) * (R + 0.3 + rand()), 2 + rand() * 2.5, 0.8 + rand() * 0.9, 1.4 + rand() * 1.4, rand);
  if (rand() < 0.7) host.beacon(g, f.v3(-0.5, s.y(-0.5) + R + 0.6, 0), rand() < 0.5 ? 0xffa020 : 0xff3a2a, rand);
  const lights = new THREE.MeshBasicMaterial({ color: 0xc0281c });
  host.flicker(lights);
  ctx.finish(lights);
}

// ─── Monte de sucata ────────────────────────────────────────────────────

/** Costelas de casco, chapas cravadas, contêineres e canos, com neve. */
export function buildScrapPile(host: WreckHost, at: THREE.Vector3, seed: () => number) {
  const rand = mulberry(Math.floor(seed() * 4294967296));
  const { g, p, ground, mesh } = host.piece(at, 10);
  const ctx = new Ctx(host, g, p, at, ground, mesh, false);
  const f = new Frame(0, 0, rand() * Math.PI * 2);
  const k0 = 1.8 + rand() * 1.2;
  const ry = new THREE.Euler(0, f.yaw, 0), base = new THREE.Vector3(0, ground(0, 0) - 0.4, 0);
  ctx.frame.add(ribs(Math.floor(rand() * 100)), base, ry, k0, { tint: 0.85 });
  ctx.snow.add(BOX(), base.clone().add(new THREE.Vector3(0, KEEL_SNOW.y * k0, KEEL_SNOW.z * k0).applyEuler(ry)), new THREE.Euler(KEEL_SNOW.ang, f.yaw, 0, 'YXZ'), new THREE.Vector3(0.45 * k0, 0.16 * k0, KEEL_SNOW.len * k0));
  const n = 5 + Math.floor(rand() * 5);
  for (let i = 0; i < n; i++) {
    const a = rand() * Math.PI * 2, d = 3 + rand() * 6, x = Math.cos(a) * d, z = Math.sin(a) * d, y = ground(x, z);
    const e = new THREE.Euler((rand() - 0.5) * 0.8, rand() * 6.28, (rand() - 0.5) * 0.8);
    const kind = rand();
    if (kind < 0.5) {
      ctx.skin.add(hullPanel(1 + i), new THREE.Vector3(x, y, z), e, 1 + rand() * 0.9, { uvTile: HULL_TILE, tint: rand() < 0.75 ? 0.6 + rand() * 0.35 : ORANGE });
      p.cols.push({ x: at.x + x, z: at.z + z, r: 1.3, top: at.y + y + 2.2 });
    } else if (kind < 0.75) {
      const k = 1 + rand() * 0.5, ey = e.y;
      ctx.skin.add(crate(2 + i), new THREE.Vector3(x, y - 0.1, z), new THREE.Euler(0, ey, 0), k, { uvTile: HULL_TILE, tint: ORANGE });
      ctx.snow.add(BOX(), new THREE.Vector3(x, y - 0.1 + 1.1 * k + 0.1, z), new THREE.Euler(0, ey, 0), new THREE.Vector3(2.5 * k, 0.22, 1.2 * k));
      p.cols.push({ x: at.x + x, z: at.z + z, r: 1.5, top: at.y + y + 1.4 });
    } else ctx.frame.add(pipe(3 + i), new THREE.Vector3(x, y, z), new THREE.Euler(0, e.y, 0), 1 + rand() * 0.8, { tint: 0.75 });
  }
  for (let i = 0; i < 4; i++) { const a = rand() * Math.PI * 2, d = 2 + rand() * 6; ctx.drift(f, Math.cos(a) * d, Math.sin(a) * d, 2 + rand() * 2.5, 0.6 + rand() * 0.7, 1.4 + rand() * 1.5, rand); }
  ctx.finish(new THREE.MeshBasicMaterial({ color: 0xc0281c }));
}

// ─── Cofre do HX-2 (o tesouro do Ermitão-Guardião) ──────────────────────

/** Onde o guardião dorme (no mundo) e para onde fica virado (rumo: frente = (sen, cos)). */
export interface Lair { x: number; z: number; yaw: number }

/** Baú-cofre encostado na parede `side` (ou, com `side` 0, no meio do anteparo do fundo). */
function vaultChest(ctx: Ctx, sec: Sec, w: number, side: number, big = false) {
  const f = sec.f, v = side ? side * (sec.hw(w) - 0.8) : 0;
  const y = Math.max(sec.floor(w - 0.7, v), sec.floor(w + 0.7, v), sec.floor(w, v - 0.5), sec.floor(w, v + 0.5)) - 0.04;
  const yaw = side ? f.yaw + (side < 0 ? 0 : Math.PI) : f.yaw + Math.PI / 2;
  ctx.host.chest(ctx.g, f.v3(w, y, v), yaw, false, big ? 'cofre-grande' : 'cofre');
  ctx.col(f, w, v, big ? 0.95 : 0.6, y + (big ? 1 : 0.7));
  // faixa de perigo no chão, na frente de cada baú-cofre
  const fu = side ? 0 : 1, fv = side ? -side : 0;
  floorDecal(ctx, f, w + fu * (big ? 1.5 : 1.1), v + fv * 1.1, side ? (side < 0 ? Math.PI / 2 : -Math.PI / 2) : 0, DECAL.hazard, big ? 2.2 : 1.5, 1.2, floorTop(sec, w + fu * 1.2, v + fv * 1.1, 0.8));
}

/**
 * Porão blindado do transporte HX-2, que levava o Lote 4471: o casco partiu na
 * frente (a cápsula do nariz foi arrancada; é a concha que o caranguejo veste,
 * com os mesmos códigos pintados) e lá dentro ficaram os baús-cofre, presos por
 * uma trava magnética ligada ao módulo que ele carrega nas costas. Na frente do
 * rasgo, o ninho: neve batida, chapas mordidas e quem tentou entrar.
 * Devolve a toca do guardião (no mundo).
 */
export function buildVault(host: WreckHost, at: THREE.Vector3, seed: () => number): Lair {
  const rand = mulberry(Math.floor(seed() * 4294967296));
  const { g, p, ground, mesh } = host.piece(at, 30);
  const ctx = new Ctx(host, g, p, at, ground, mesh, true);
  const f0 = new Frame(0, 0, rand() * Math.PI * 2);
  const R = 5;
  const hold = section(ctx, f0, { u0: -22, u1: 0, R, c: 1.3, pitch: 0.03, roll: 0.06, open: 0, a: 'closed', b: 'open', headroom: 3.6, lights: 4 }, rand);
  {
    const s = hold, f = s.f, e = s.len / 2;
    // baús-cofre nas paredes e o cofre grande no anteparo do fundo
    for (const [w, side] of [[-7, -1], [-7, 1], [-2.5, -1], [-2.5, 1], [2.5, 1]]) vaultChest(ctx, s, w, side);
    vaultChest(ctx, s, -e + 1.5, 0, true);
    // carga do Lote 4471: contêineres com faixa dourada, um tombado
    const cr = crate(11), GOLD = new THREE.Color(1.3, 1.02, 0.5);
    for (const [w, side, stacked] of [[2.5, -1, 1], [6.5, 1, 0], [-4.8, 1, 0]] as [number, number, number][]) {
      const v = side * (s.hw(w) - 1.2), y = Math.min(s.floor(w - 1.4, v), s.floor(w + 1.4, v)) - 0.12, turn = (rand() - 0.5) * 0.1;
      ctx.skin.add(cr, f.v3(w, y, v), f.rot(0, 0, turn), 1.2, { uvTile: HULL_TILE, tint: GOLD });
      if (stacked) ctx.skin.add(cr, f.v3(w, y + 1.44, v), f.rot(0, 0, turn), 1.2, { uvTile: HULL_TILE, tint: STEEL });
      ctx.wall(f, w - 1.5, v, w + 1.5, v, 0.85, y + (stacked ? 2.9 : 1.45));
    }
    const ty = s.floor(5, -0.6) - 0.1;
    ctx.skin.add(cr, f.v3(5, ty, -0.6), f.rot(0.3, 0, 0.9), 1.1, { uvTile: HULL_TILE, tint: GOLD });
    ctx.col(f, 5, -0.6, 1.4, ty + 1.5);
    // recados: quem trancou o cofre e o que viu lá fora
    wallDecal(ctx, s, -e + 3.2, -1, 1.5, DECAL.naoAbra, 1.6, 1.6);
    wallDecal(ctx, s, -4.8, -1, 1.3, DECAL.claws, 2, 2);
    wallDecal(ctx, s, 0.5, 1, 1.6, DECAL.contagem, 2, 2);
    wallDecal(ctx, s, 6.5, -1, 1.2, DECAL.hands, 1.3, 1.3);
    fallenPanel(ctx, s, -0.5, 0.8, rand);
    // alguém se arrastou para dentro e não chegou ao cofre
    {
      const w = 7.5, v = 0.6, y = floorTop(s, w, v, 1.2) - 0.08;
      corpse(ctx, POSES.rastejando, f.v3(w, y, v), f.yaw + Math.PI, rand, 1.2);
      for (let k = 0; k < 2; k++) floorDecal(ctx, f, w + 2.1 + k * 2.5, v, Math.PI / 2, DECAL.drag, 2.6, 1.1, floorTop(s, w + 2.1 + k * 2.5, v, 1.3), 1 - k * 0.3);
      ctx.col(f, w, v, 0.6, y + 0.4);
    }
    // por fora: o casco arranhado e a fuligem do rasgo
    for (const sd of [-1, 1]) wallDecal(ctx, s, -3, sd, 0, DECAL.gash, 5, 4.4, { outside: true, elev: 0.05 * sd });
    wallDecal(ctx, s, 4, 1, 0, DECAL.claws, 3.2, 3.2, { outside: true, elev: 0.3 });
    host.beacon(g, f.v3(-e + 2, s.y(-e + 2) + R + 0.5, 0), 0xffa020, rand);
  }
  // o ninho, na frente do rasgo: chão batido (sem decoração), chapas mordidas e montes de neve em roda
  const LU = 14;
  ctx.clear(f0, LU - 9, 0, LU + 9, 0, 9);
  const plate = BOX();
  for (let i = 0; i < 14; i++) {
    const a = rand() * Math.PI * 2, d = 6 + rand() * 9, u = LU + Math.cos(a) * d, v = Math.sin(a) * d;
    const x = f0.x(u, v), z = f0.z(u, v);
    if (!host.caveFree(at, x, z)) continue;
    const y = ground(x, z) + 0.05, e = new THREE.Euler((rand() - 0.5) * 1.1, rand() * Math.PI * 2, (rand() - 0.5) * 1.1), k = 0.6 + rand() * 0.9;
    ctx.skin.add(plate, new THREE.Vector3(x, y, z), e, new THREE.Vector3(2.2 * k, 0.2, 1.5 * k), { uvTile: HULL_TILE, tint: rand() < 0.3 ? ORANGE : 0.55 + rand() * 0.4 });
  }
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + rand() * 0.4, d = 11 + rand() * 4;
    ctx.drift(f0, LU + Math.cos(a) * d, Math.sin(a) * d, 3 + rand() * 4, 0.9 + rand() * 1.3, 2 + rand() * 2.5, rand);
  }
  // marcas de garra arrastada no gelo, saindo do porão
  for (let k = 0; k < 4; k++) floorDecal(ctx, f0, 2 + k * 2.6, (rand() - 0.5) * 1.5, 0, DECAL.claws, 2.4, 2.4, null, 0.9 - k * 0.12);
  // quem tentou: um enterrado com o braço para cima e pegadas que chegam e não voltam
  {
    const u = LU + 7, v = -8, y = ctx.gr(f0, u, v), yaw = f0.yaw + 0.6;
    ctx.drift(f0, u, v, 2.2, 0.3, 1.7, rand);
    corpse(ctx, POSES.enterrado, f0.v3(u, y, v), yaw, rand, 1.6);
    ctx.col(f0, u, v, 0.6, y + 1.1);
  }
  footprints(ctx, f0, LU + 30, 7, Math.PI + 0.3, 14, rand);
  ctx.finish(new THREE.MeshBasicMaterial({ color: 0xffa020 }));
  return { x: at.x + f0.x(LU, 0), z: at.z + f0.z(LU, 0), yaw: f0.yaw + Math.PI / 2 };
}
