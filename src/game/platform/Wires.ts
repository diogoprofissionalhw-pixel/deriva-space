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

/** Geradores (painel solar, gerador): a energia sai deles "suja" e só serve depois de passar pela cápsula. */
export function isProducer(t: ModuleId): boolean {
  return t !== 'capsula' && (MODULES[t].energia ?? 0) > 0;
}

/** Situação de um módulo na rede: limpa (pode usar), enviando (gerador ligado à cápsula), suja (só recebe energia suja) ou sem energia. */
export type PowerState = 'limpa' | 'enviando' | 'suja' | 'sem';

export interface Wire { a: string; b: string; mesh: THREE.Group }

const wireId = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

/**
 * Fios de energia. O caminho é sempre gerador → cápsula → máquina:
 *  - a energia dos painéis e geradores sai suja e só conta se chegar à cápsula
 *    (fio direto ou passando por outros geradores);
 *  - na cápsula ela fica limpa e é guardada (60, mais os acumuladores);
 *  - as máquinas só usam energia limpa: precisam de um caminho até a cápsula
 *    que não passe por um gerador. Máquina ligada só num gerador = energia suja.
 */
export class Wires {
  readonly list = new Map<string, Wire>();
  /** Módulos que contam na rede: os do lado limpo e os geradores que alimentam a cápsula. */
  readonly energized = new Set<string>();
  /** Lado limpo: a cápsula e o que recebe energia dela sem passar por gerador. */
  readonly clean = new Set<string>();
  /** Geradores cuja energia chega à cápsula. */
  readonly feeding = new Set<string>();
  /** Máquinas que só recebem energia suja (ligadas direto num gerador). */
  readonly dirtyOnly = new Set<string>();
  private dirty = true;
  private matOn = new THREE.MeshStandardMaterial({ color: 0x1d232b, metalness: 0.3, roughness: 0.5, emissive: 0x18c8ff, emissiveIntensity: 0.9 });
  private matDirty = new THREE.MeshStandardMaterial({ color: 0x2b2318, metalness: 0.3, roughness: 0.5, emissive: 0xff9a1a, emissiveIntensity: 0.9 });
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

  /** Situação do módulo na rede (para os avisos). */
  state(c: Cell): PowerState {
    this.refresh();
    if (this.clean.has(c.key)) return 'limpa';
    if (this.feeding.has(c.key)) return 'enviando';
    if (this.dirtyOnly.has(c.key)) return 'suja';
    return 'sem';
  }

  /** Por que o módulo não está na rede ('' = está). */
  why(c: Cell): string {
    if (!isElectric(c.type)) return '';
    const st = this.state(c);
    if (st === 'limpa' || st === 'enviando') return '';
    if (isProducer(c.type)) return this.of(c).length ? 'energia suja sem caminho até a cápsula — ligue o fio direto nela' : 'sem fio — ligue até a cápsula para a energia ficar limpa';
    if (st === 'suja') return 'só recebe energia suja — ligue o fio na cápsula, não no gerador';
    return 'sem energia — ligue um fio até a cápsula';
  }

  /** Recalcula os lados limpo e sujo da rede e a cor dos fios. */
  refresh() {
    if (!this.dirty) return;
    this.dirty = false;
    this.energized.clear();
    this.clean.clear();
    this.feeding.clear();
    this.dirtyOnly.clear();
    const cells = this.platform.cells;
    const root = [...cells.values()].find((c) => c.type === 'capsula');
    const adj = new Map<string, string[]>();
    for (const w of this.list.values()) {
      (adj.get(w.a) ?? adj.set(w.a, []).get(w.a)!).push(w.b);
      (adj.get(w.b) ?? adj.set(w.b, []).get(w.b)!).push(w.a);
    }
    const spread = (into: Set<string>, ok: (t: ModuleId) => boolean) => {
      const queue = [root!.key];
      const seen = new Set(queue);
      while (queue.length) {
        const k = queue.shift()!;
        for (const n of adj.get(k) ?? []) {
          const c = cells.get(n);
          if (!c || seen.has(n) || !ok(c.type)) continue;
          seen.add(n);
          into.add(n);
          queue.push(n);
        }
      }
    };
    if (root) {
      this.clean.add(root.key);
      // limpa: da cápsula para as máquinas, sem atravessar geradores
      spread(this.clean, (t) => !isProducer(t));
      // suja: dos geradores até a cápsula, só passando por outros geradores
      spread(this.feeding, isProducer);
    }
    // máquina ligada num gerador sem um caminho limpo: só recebe energia suja
    for (const w of this.list.values()) {
      for (const [x, y] of [[w.a, w.b], [w.b, w.a]]) {
        const cx = cells.get(x), cy = cells.get(y);
        if (cx && cy && isProducer(cx.type) && !isProducer(cy.type) && !this.clean.has(y)) this.dirtyOnly.add(y);
      }
    }
    for (const k of this.clean) this.energized.add(k);
    for (const k of this.feeding) this.energized.add(k);
    // cores: laranja = energia suja (sai de um gerador), azul = limpa (depois da cápsula), vermelho = sem energia
    for (const w of this.list.values()) {
      const ta = cells.get(w.a)?.type, tb = cells.get(w.b)?.type;
      const mat = (ta && isProducer(ta)) || (tb && isProducer(tb)) ? this.matDirty
        : this.clean.has(w.a) && this.clean.has(w.b) ? this.matOn : this.matOff;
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

  /** Saves antigos (sem fios): liga tudo pela menor rede possível a partir da cápsula (geradores por um lado, máquinas pelo outro). */
  autoWire() {
    const elec = [...this.platform.cells.values()].filter((c) => isElectric(c.type));
    const root = elec.find((c) => c.type === 'capsula');
    if (!root) return;
    const linked = [root];
    const rest = elec.filter((c) => c !== root);
    while (rest.length) {
      let best: [Cell, Cell, number] | null = null;
      for (const r of rest) for (const l of linked) {
        if (l !== root && isProducer(l.type) !== isProducer(r.type)) continue;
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
