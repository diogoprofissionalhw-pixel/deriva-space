import * as THREE from 'three';
import type { Cell, Platform } from './Platform';
import { MODULES, type ModuleId } from './modules';
import { MODULE_BOX } from './moduleVisuals';

const CELL = 2.4;
const HALF = CELL / 2;
/** Custo de cada fio. */
export const WIRE_COST = { cabo: 1 };
/** Distância máxima entre os centros de dois módulos ligados (3 placas). */
export const WIRE_MAX = CELL * 3 + 0.1;

/** Módulos que fazem parte da rede elétrica (geram, guardam ou gastam energia). */
export function isElectric(t: ModuleId): boolean {
  const d = MODULES[t];
  return !!(d.energia || d.armazenaEnergia) || t === 'propulsor';
}

export interface Wire { a: string; b: string; mesh: THREE.Group }

const wireId = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

/**
 * Fios de energia: a energia sai da cápsula e só chega a um módulo por
 * fios (direto ou passando por outros módulos). Módulo sem fio = desligado.
 */
export class Wires {
  readonly list = new Map<string, Wire>();
  /** Chaves das células ligadas à cápsula. */
  readonly energized = new Set<string>();
  private dirty = true;
  private matOn = new THREE.MeshStandardMaterial({ color: 0x1d232b, metalness: 0.3, roughness: 0.5, emissive: 0x18c8ff, emissiveIntensity: 0.9 });
  private matOff = new THREE.MeshStandardMaterial({ color: 0x1d232b, metalness: 0.3, roughness: 0.5, emissive: 0xff3b5c, emissiveIntensity: 0.35 });
  private plugMat = new THREE.MeshStandardMaterial({ color: 0x3b4450, metalness: 0.7, roughness: 0.35 });
  private plugGeo = new THREE.CylinderGeometry(0.07, 0.07, 0.12, 10);

  constructor(private platform: Platform) {}

  markDirty() { this.dirty = true; }

  has(a: Cell, b: Cell) { return this.list.has(wireId(a.key, b.key)); }

  of(c: Cell): Wire[] { return [...this.list.values()].filter((w) => w.a === c.key || w.b === c.key); }

  /** Motivo para não poder ligar (null = pode). */
  canWire(a: Cell, b: Cell): string | null {
    if (a === b) return 'escolha outro módulo';
    if (!isElectric(a.type) || !isElectric(b.type)) return 'só módulos que usam ou geram energia';
    if (this.has(a, b)) return 'já estão ligados';
    if (Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) * CELL > WIRE_MAX) return 'longe demais (máx. 3 placas)';
    return null;
  }

  /** `anyLength`: ignora a distância máxima (só para saves antigos). */
  add(a: Cell, b: Cell, anyLength = false): Wire | null {
    const why = this.canWire(a, b);
    if (why && !(anyLength && why.startsWith('longe'))) return null;
    const w: Wire = { a: a.key, b: b.key, mesh: this.buildMesh(a, b) };
    this.platform.group.add(w.mesh);
    this.list.set(wireId(a.key, b.key), w);
    this.dirty = true;
    return w;
  }

  remove(w: Wire) {
    this.platform.group.remove(w.mesh);
    w.mesh.traverse((o) => { if ((o as THREE.Mesh).isMesh && (o as THREE.Mesh).geometry !== this.plugGeo) (o as THREE.Mesh).geometry.dispose(); });
    this.list.delete(wireId(w.a, w.b));
    this.dirty = true;
  }

  /** Remove todos os fios de um módulo; devolve quantos eram. */
  removeAllOf(c: Cell): number {
    const ws = this.of(c);
    for (const w of ws) this.remove(w);
    return ws.length;
  }

  /** Módulo recebe energia? (peças sem parte elétrica sempre "sim"). */
  powered(c: Cell): boolean {
    if (!isElectric(c.type)) return true;
    this.refresh();
    return this.energized.has(c.key);
  }

  /** Recalcula quem está ligado à cápsula e a cor dos fios. */
  refresh() {
    if (!this.dirty) return;
    this.dirty = false;
    this.energized.clear();
    const root = [...this.platform.cells.values()].find((c) => c.type === 'capsula');
    if (root) {
      const adj = new Map<string, string[]>();
      for (const w of this.list.values()) {
        (adj.get(w.a) ?? adj.set(w.a, []).get(w.a)!).push(w.b);
        (adj.get(w.b) ?? adj.set(w.b, []).get(w.b)!).push(w.a);
      }
      const queue = [root.key];
      this.energized.add(root.key);
      while (queue.length) {
        const k = queue.shift()!;
        for (const n of adj.get(k) ?? []) if (!this.energized.has(n) && this.platform.cells.has(n)) { this.energized.add(n); queue.push(n); }
      }
    }
    for (const w of this.list.values()) {
      const mat = this.energized.has(w.a) ? this.matOn : this.matOff;
      w.mesh.traverse((o) => { if ((o as THREE.Mesh).isMesh && o.userData.cable) (o as THREE.Mesh).material = mat; });
    }
  }

  /** Tomada na lateral do módulo, virada para o outro (coordenadas locais). */
  private socket(c: Cell, toward: THREE.Vector3) {
    const center = new THREE.Vector3(c.x * CELL, c.y * CELL - HALF, c.z * CELL);
    const dir = toward.clone().sub(center).setY(0);
    if (dir.lengthSq() < 1e-6) dir.set(1, 0, 0);
    dir.normalize();
    const w = c.type === 'estrutura' ? CELL : MODULE_BOX[c.type as Exclude<ModuleId, 'estrutura'>].w;
    // caixa quadrada: sai pela face, não pelo canto
    const k = (w / 2) / Math.max(Math.abs(dir.x), Math.abs(dir.z));
    return { at: center.clone().addScaledVector(dir, k + 0.03).setY(center.y + 0.38), floor: center.y, dir };
  }

  /** Cabo deitado no piso, subindo até as tomadas dos dois módulos. */
  private buildMesh(a: Cell, b: Cell): THREE.Group {
    const ca = new THREE.Vector3(a.x * CELL, a.y * CELL - HALF, a.z * CELL);
    const cb = new THREE.Vector3(b.x * CELL, b.y * CELL - HALF, b.z * CELL);
    const sa = this.socket(a, cb);
    const sb = this.socket(b, ca);
    const lift = 0.045;
    const fa = sa.at.clone().addScaledVector(sa.dir, 0.22).setY(sa.floor + lift);
    const fb = sb.at.clone().addScaledVector(sb.dir, 0.22).setY(sb.floor + lift);
    const pts = [sa.at, sa.at.clone().addScaledVector(sa.dir, 0.12).setY(sa.floor + 0.2), fa];
    const run = fa.distanceTo(fb);
    for (let i = 1; i < 4; i++) pts.push(fa.clone().lerp(fb, i / 4).setY(sa.floor + lift + (sb.floor - sa.floor) * (i / 4)));
    pts.push(fb, sb.at.clone().addScaledVector(sb.dir, 0.12).setY(sb.floor + 0.2), sb.at);
    const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
    const g = new THREE.Group();
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, Math.max(24, Math.round(run * 10)), 0.032, 6, false), this.matOff);
    tube.userData.cable = true;
    g.add(tube);
    for (const s of [sa, sb]) {
      const plug = new THREE.Mesh(this.plugGeo, this.plugMat);
      plug.position.copy(s.at);
      plug.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), s.dir);
      g.add(plug);
    }
    return g;
  }

  /** [ax, ay, az, bx, by, bz] por fio (salvar / modo dupla). */
  serialize(): number[][] {
    return [...this.list.values()].map((w) => [...w.a.split(',').map(Number), ...w.b.split(',').map(Number)]);
  }

  /** Substitui todos os fios pela lista recebida. */
  apply(list: number[][]) {
    const want = new Set<string>();
    for (const [ax, ay, az, bx, by, bz] of list) {
      const a = this.platform.get(ax, ay, az), b = this.platform.get(bx, by, bz);
      if (!a || !b) continue;
      want.add(wireId(a.key, b.key));
      if (!this.has(a, b)) this.add(a, b, true);
    }
    for (const [id, w] of [...this.list]) if (!want.has(id)) this.remove(w);
  }

  /** Saves antigos (sem fios): liga tudo pela menor rede possível a partir da cápsula. */
  autoWire() {
    const elec = [...this.platform.cells.values()].filter((c) => isElectric(c.type));
    const root = elec.find((c) => c.type === 'capsula');
    if (!root) return;
    const linked = [root];
    const rest = elec.filter((c) => c !== root);
    while (rest.length) {
      let best: [Cell, Cell, number] | null = null;
      for (const r of rest) for (const l of linked) {
        const d = Math.hypot(r.x - l.x, r.y - l.y, r.z - l.z);
        if (!best || d < best[2]) best = [r, l, d];
      }
      if (!best) break;
      this.add(best[0], best[1], true);
      linked.push(best[0]);
      rest.splice(rest.indexOf(best[0]), 1);
    }
  }
}
