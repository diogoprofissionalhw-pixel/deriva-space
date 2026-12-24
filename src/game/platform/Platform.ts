import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { Collider } from '../player/Player';
import { MODULES, type ModuleId } from './modules';
import { bus } from '../core/EventBus';
import { buildModuleVisual, MODULE_BOX } from './moduleVisuals';
import { Wires } from './Wires';
import { batchModule, disposeBatch } from './batch';
import type { ChestSlot } from './Chest';
import type { SedMix } from '../world/Digging';

export const CELL = 2.4;
const HALF = CELL / 2;

export interface Cell {
  key: string;
  x: number; y: number; z: number;
  type: ModuleId;
  hp: number;
  efficiency: number;
  issue: string;
  mesh: THREE.Group;
  /** Material luminoso próprio (pisca quando danificado). */
  glow: THREE.MeshStandardMaterial;
  /** Corpo invisível de mira (= caixa de colisão). */
  hit?: THREE.Object3D;
  edges?: THREE.Group;
  /** Rede coletora: o que ela pegou (tipo da sucata e carga). */
  store?: { kind: string; loot: Record<string, number> }[];
  storeView?: THREE.Group;
  /** Mini baú espacial: 20 espaços. */
  chest?: ChestSlot[];
  /** Fosso de sedimentos: quanto guarda de cada mundo. */
  sed?: SedMix;
  /** Mira extra (alavanca do fosso). */
  picks?: THREE.Object3D[];
}

/** Já montados com poucas malhas, ou com partes que só se mexem quando alguém usa (portas do fosso). */
const NO_BATCH: ModuleId[] = ['fosso', 'rede', 'tanque_algas'];

const key = (x: number, y: number, z: number) => `${x},${y},${z}`;
export const NEIGHBORS: [number, number, number][] = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
export const SIDES: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1]];

/** Textura procedural de chapa metálica com emendas e rebites. */
function deckTexture(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  const grad = g.createLinearGradient(0, 0, 256, 256);
  grad.addColorStop(0, '#7d8894'); grad.addColorStop(1, '#5c6670');
  g.fillStyle = grad; g.fillRect(0, 0, 256, 256);
  // ruído de desgaste
  for (let i = 0; i < 1400; i++) { g.fillStyle = `rgba(${Math.random() < 0.5 ? '0,0,0' : '255,255,255'},${Math.random() * 0.05})`; g.fillRect(Math.random() * 256, Math.random() * 256, 2, 2); }
  // padrão antiderrapante
  g.strokeStyle = 'rgba(255,255,255,0.06)'; g.lineWidth = 2;
  for (let y = 18; y < 256; y += 16) for (let x = 18; x < 256; x += 16) { g.beginPath(); g.moveTo(x - 4, y + (x % 32 ? 3 : -3)); g.lineTo(x + 4, y + (x % 32 ? -3 : 3)); g.stroke(); }
  // emendas
  g.strokeStyle = 'rgba(20,25,30,0.9)'; g.lineWidth = 3;
  g.strokeRect(4, 4, 248, 248); g.beginPath(); g.moveTo(128, 4); g.lineTo(128, 252); g.moveTo(4, 128); g.lineTo(252, 128); g.stroke();
  // rebites
  g.fillStyle = 'rgba(200,210,220,0.7)';
  for (const p of [12, 116, 140, 244]) for (const q of [12, 116, 140, 244]) { g.beginPath(); g.arc(p, q, 2.5, 0, Math.PI * 2); g.fill(); }
  // faixa de segurança num canto
  g.save(); g.beginPath(); g.rect(140, 140, 108, 22); g.clip();
  for (let x = 120; x < 260; x += 16) { g.fillStyle = '#d9a514'; g.beginPath(); g.moveTo(x, 162); g.lineTo(x + 8, 162); g.lineTo(x + 30, 140); g.lineTo(x + 22, 140); g.fill(); }
  g.restore();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/**
 * A "jangada": grade 3D. Placas estruturais formam o piso (com gravidade
 * artificial); módulos ficam apoiados sobre as placas, uma célula acima.
 */
export class Platform implements Collider {
  readonly group = new THREE.Group();
  readonly cells = new Map<string, Cell>();
  readonly pickables: THREE.Object3D[] = [];
  /** Fios de energia entre os módulos. */
  readonly wires = new Wires(this);
  /** Fração da energia guardada (medidor da cápsula). */
  chargeOf: () => number = () => 0;
  private mats: Record<string, THREE.Material> = {};
  private geos: Record<string, THREE.BufferGeometry> = {};

  constructor(scene: THREE.Scene) {
    scene.add(this.group);
    const tex = deckTexture();
    this.mats = {
      deck: new THREE.MeshStandardMaterial({ map: tex, metalness: 0.45, roughness: 0.55, bumpMap: tex, bumpScale: 0.6 }),
      frame: new THREE.MeshStandardMaterial({ color: 0x2b333d, metalness: 0.7, roughness: 0.4 }),
      strut: new THREE.MeshStandardMaterial({ color: 0x46505c, metalness: 0.6, roughness: 0.5 }),
      post: new THREE.MeshStandardMaterial({ color: 0x1d232a, metalness: 0.6, roughness: 0.4 }),
    };
    this.geos = {
      deck: new RoundedBoxGeometry(CELL * 0.995, 0.3, CELL * 0.995, 2, 0.06),
      hub: new THREE.CylinderGeometry(0.32, 0.45, CELL - 0.35, 12),
      strut: new THREE.CylinderGeometry(0.05, 0.05, 1, 6),
      edge: new THREE.BoxGeometry(CELL * 0.9, 0.05, 0.08),
      post: new THREE.CylinderGeometry(0.035, 0.05, 0.32, 8),
      cap: new THREE.SphereGeometry(0.045, 10, 6),
      hit: new THREE.BoxGeometry(1, 1, 1),
    };
  }

  cellCenter(x: number, y: number, z: number) {
    return new THREE.Vector3(x * CELL, y * CELL, z * CELL).applyMatrix4(this.group.matrixWorld);
  }

  /** Ponto no topo de uma célula (para posicionar o jogador): o piso estrutural ou, num módulo, o topo da caixa dele. */
  floorTop(c: Cell) { return this.cellCenter(c.x, c.y, c.z).add(new THREE.Vector3(0, Math.max(HALF, this.box(c).max.y - c.y * CELL), 0)); }

  get(x: number, y: number, z: number) { return this.cells.get(key(x, y, z)); }

  isFloor(x: number, y: number, z: number) { return this.get(x, y, z)?.type === 'estrutura'; }

  /** Peça de piso (placa, rede ou fosso): encaixa só ao lado de outra placa. */
  isTile(x: number, y: number, z: number) { const t = this.get(x, y, z)?.type; return t === 'estrutura' || t === 'rede' || t === 'fosso'; }

  count(type: ModuleId) {
    let n = 0;
    for (const c of this.cells.values()) if (c.type === type) n++;
    return n;
  }

  /** Módulo recebe energia (ligado por fios à cápsula)? */
  powered(c: Cell) { return this.wires.powered(c); }

  /** Quantos módulos desse tipo estão ligados à rede elétrica. */
  poweredCount(type: ModuleId) {
    let n = 0;
    for (const c of this.cells.values()) if (c.type === type && this.wires.powered(c)) n++;
    return n;
  }

  /** Caixa de colisão (coordenadas locais da plataforma). */
  box(c: Cell): THREE.Box3 {
    const cx = c.x * CELL, cy = c.y * CELL, cz = c.z * CELL;
    if (c.type === 'estrutura' || c.type === 'fosso') return new THREE.Box3(new THREE.Vector3(cx - HALF, cy - HALF, cz - HALF), new THREE.Vector3(cx + HALF, cy + HALF, cz + HALF));
    if (c.type === 'rede') return new THREE.Box3(new THREE.Vector3(cx - HALF, cy + HALF - 0.3, cz - HALF), new THREE.Vector3(cx + HALF, cy + HALF, cz + HALF));
    const b = MODULE_BOX[c.type];
    return new THREE.Box3(new THREE.Vector3(cx - b.w / 2, cy - HALF, cz - b.w / 2), new THREE.Vector3(cx + b.w / 2, cy - HALF + b.h, cz + b.w / 2));
  }

  add(x: number, y: number, z: number, type: ModuleId, hpFraction = 1): Cell | null {
    const k = key(x, y, z);
    if (this.cells.has(k)) return null;
    const def = MODULES[type];
    const glow = new THREE.MeshStandardMaterial({ color: 0x111111, emissive: def.brilho, emissiveIntensity: 1.6 });
    const mesh = type === 'estrutura' ? this.buildFloor(glow) : buildModuleVisual(type, glow);
    if (!NO_BATCH.includes(type)) batchModule(mesh);
    // corpo invisível usado para mira/raycast, exatamente a caixa de colisão
    const cell: Cell = { key: k, x, y, z, type, hp: def.hp * hpFraction, efficiency: 1, issue: '', mesh, glow };
    const box = this.box(cell);
    const size = box.getSize(new THREE.Vector3());
    const hit = new THREE.Mesh(this.geos.hit, new THREE.MeshBasicMaterial({ visible: false }));
    hit.scale.copy(size);
    hit.position.copy(box.getCenter(new THREE.Vector3())).sub(new THREE.Vector3(x * CELL, y * CELL, z * CELL));
    mesh.add(hit);
    cell.hit = hit;
    mesh.position.set(x * CELL, y * CELL, z * CELL);
    mesh.traverse((o) => { o.userData.cell = cell; });
    this.group.add(mesh);
    this.pickables.push(hit);
    const picks = mesh.userData.picks as THREE.Object3D[] | undefined;
    if (picks?.length) { cell.picks = picks; this.pickables.push(...picks); }
    this.cells.set(k, cell);
    this.refreshEdgesAround(x, y, z);
    this.wires.markDirty();
    return cell;
  }

  remove(cell: Cell) {
    if (!this.cells.has(cell.key)) return;
    this.wires.removeAllOf(cell);
    this.cells.delete(cell.key);
    this.group.remove(cell.mesh);
    disposeBatch(cell.mesh);
    for (const o of [cell.hit, ...(cell.picks ?? [])]) {
      const i = o ? this.pickables.indexOf(o) : -1;
      if (i >= 0) this.pickables.splice(i, 1);
    }
    this.refreshEdgesAround(cell.x, cell.y, cell.z);
  }

  /** Dano; destruir uma placa derruba o módulo apoiado nela. A cápsula resiste. */
  damage(cell: Cell, amount: number) {
    cell.hp -= amount;
    if (cell.hp > 0) return;
    if (cell.type === 'capsula') { cell.hp = 1; return; }
    if (cell.type === 'estrutura') {
      const above = this.get(cell.x, cell.y + 1, cell.z);
      if (above?.type === 'capsula') { cell.hp = 1; return; }
      if (above && above.type !== 'estrutura') { this.remove(above); bus.emit('moduleDestroyed', { moduleId: above.type }); }
    }
    this.remove(cell);
    bus.emit('moduleDestroyed', { moduleId: cell.type });
  }

  worldToGrid(p: THREE.Vector3) {
    const local = this.group.worldToLocal(p.clone());
    return { x: Math.round(local.x / CELL), y: Math.round(local.y / CELL), z: Math.round(local.z / CELL) };
  }

  lowestY() {
    let min = Infinity;
    for (const c of this.cells.values()) min = Math.min(min, c.y * CELL - HALF);
    return min + this.group.position.y;
  }

  distanceTo(p: THREE.Vector3): number {
    const local = this.group.worldToLocal(p.clone());
    let best = Infinity;
    for (const c of this.cells.values()) best = Math.min(best, this.box(c).distanceToPoint(local));
    return best;
  }

  cellHitBySphere(p: THREE.Vector3, r: number): Cell | null {
    const local = this.group.worldToLocal(p.clone());
    for (const c of this.cells.values()) if (this.box(c).distanceToPoint(local) < r) return c;
    return null;
  }

  resolveSphere(pos: THREE.Vector3, radius: number, vel: THREE.Vector3): number {
    let up = -Infinity;
    const local = this.group.worldToLocal(pos.clone());
    const q = new THREE.Vector3();
    for (let iter = 0; iter < 2; iter++) {
      for (const c of this.cells.values()) {
        const b = this.box(c);
        if (local.x < b.min.x - radius || local.x > b.max.x + radius || local.y < b.min.y - radius || local.y > b.max.y + radius || local.z < b.min.z - radius || local.z > b.max.z + radius) continue;
        b.clampPoint(local, q);
        const d = local.clone().sub(q);
        const len = d.length();
        if (len >= radius) continue;
        let n: THREE.Vector3;
        if (len > 1e-5) n = d.divideScalar(len);
        else {
          const center = b.getCenter(new THREE.Vector3());
          const half = b.getSize(new THREE.Vector3()).multiplyScalar(0.5);
          const o = new THREE.Vector3(half.x - Math.abs(local.x - center.x), half.y - Math.abs(local.y - center.y), half.z - Math.abs(local.z - center.z));
          n = o.y <= o.x && o.y <= o.z ? new THREE.Vector3(0, Math.sign(local.y - center.y) || 1, 0)
            : o.x < o.z ? new THREE.Vector3(Math.sign(local.x - center.x) || 1, 0, 0) : new THREE.Vector3(0, 0, Math.sign(local.z - center.z) || 1);
        }
        local.addScaledVector(n, radius - len);
        const vn = vel.dot(n);
        if (vn < 0) vel.addScaledVector(n, -vn);
        up = Math.max(up, n.y);
      }
    }
    if (up !== -Infinity) pos.copy(this.group.localToWorld(local));
    return up;
  }

  // ─── Visual ────────────────────────────────────────────────────────

  /** Placa de piso: chapa com textura, cubo central e treliça por baixo. */
  private buildFloor(glow: THREE.MeshStandardMaterial): THREE.Group {
    const g = new THREE.Group();
    const deck = new THREE.Mesh(this.geos.deck, this.mats.deck);
    deck.position.y = HALF - 0.15;
    g.add(deck);
    const hub = new THREE.Mesh(this.geos.hub, this.mats.frame);
    hub.position.y = -0.17;
    g.add(hub);
    // escoras diagonais do cubo até os cantos da chapa
    for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const from = new THREE.Vector3(0, -HALF + 0.25, 0);
      const to = new THREE.Vector3(sx * (HALF - 0.12), HALF - 0.32, sz * (HALF - 0.12));
      const s = new THREE.Mesh(this.geos.strut, this.mats.strut);
      s.position.copy(from).lerp(to, 0.5);
      s.scale.y = from.distanceTo(to);
      s.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize());
      g.add(s);
    }
    // luz de baixo do cubo
    const lamp = new THREE.Mesh(this.geos.cap, glow);
    lamp.position.y = -HALF + 0.05;
    lamp.scale.setScalar(1.6);
    g.add(lamp);
    return g;
  }

  /** Recalcula faixas luminosas e postes nas bordas expostas das placas. */
  private refreshEdgesAround(x: number, y: number, z: number) {
    for (const [dx, dz] of [[0, 0], ...SIDES]) {
      const c = this.get(x + dx, y, z + dz);
      if (c?.type === 'estrutura') this.refreshEdges(c);
    }
  }

  private refreshEdges(c: Cell) {
    if (c.edges) { c.mesh.remove(c.edges); disposeBatch(c.edges); }
    const e = new THREE.Group();
    for (const [dx, dz] of SIDES) {
      if (this.isTile(c.x + dx, c.y, c.z + dz)) continue;
      const strip = new THREE.Mesh(this.geos.edge, c.glow);
      strip.position.set(dx * (HALF - 0.04), HALF + 0.005, dz * (HALF - 0.04));
      if (dx !== 0) strip.rotation.y = Math.PI / 2;
      e.add(strip);
      // postes só nos cantos externos (evita poste duplicado)
      for (const t of [-1, 1]) {
        const ox = dx !== 0 ? 0 : t, oz = dz !== 0 ? 0 : t;
        if (this.isTile(c.x + ox, c.y, c.z + oz)) continue;
        const px = dx !== 0 ? dx * (HALF - 0.1) : t * (HALF - 0.12);
        const pz = dz !== 0 ? dz * (HALF - 0.1) : t * (HALF - 0.12);
        const post = new THREE.Mesh(this.geos.post, this.mats.post);
        post.position.set(px, HALF + 0.16, pz);
        const cap = new THREE.Mesh(this.geos.cap, c.glow);
        cap.position.set(px, HALF + 0.34, pz);
        e.add(post, cap);
      }
    }
    batchModule(e);
    e.traverse((o) => { o.userData.cell = c; });
    c.edges = e;
    c.mesh.add(e);
  }

  animate(time: number) {
    for (const c of this.cells.values()) {
      const damaged = c.hp < MODULES[c.type].hp * 0.35;
      const flick = damaged ? (Math.sin(time * 14 + c.x * 3) > 0 ? 1 : 0.1) : (0.55 + 0.45 * c.efficiency) * (0.9 + 0.1 * Math.sin(time * 2 + c.z));
      c.glow.emissiveIntensity = 1.6 * flick;
      c.mesh.userData.animate?.(time, c.efficiency, this.chargeOf());
    }
  }
}
