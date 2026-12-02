import * as THREE from 'three';
import type { Game } from '../core/Game';
import type { Cell } from './Platform';
import { CELL } from './Platform';
import type { DebrisPiece } from '../world/Debris';
import { buildItemModel } from '../resources/itemModels';
import { bus } from '../core/EventBus';

const HALF = CELL / 2;
/** Quantas peças cabem numa rede antes de ser esvaziada. */
export const NET_CAP = 8;
/** Alcance da gravidade da rede: a coluna acima e abaixo dela. */
const REACH_SIDE = HALF + 0.9;
const REACH_UP = 6;
const REACH_DOWN = 5;
const SLOTS: [number, number][] = [[-0.6, -0.6], [0.6, 0.55], [0.05, -0.1], [-0.55, 0.6], [0.6, -0.6], [0, 0.7], [-0.7, 0], [0.7, 0.05]];

type NetPiece = DebrisPiece & { net?: string };

/**
 * Redes coletoras (estilo Raft): peças de piso na borda da plataforma.
 * A sucata que passa na coluna acima ou abaixo de uma rede é puxada para
 * ela e fica presa ali até alguém recolher com [E].
 * Quem hospeda a sala decide as capturas; o convidado só vê o resultado.
 */
export class Nets {
  constructor(private game: Game) {}

  list(): Cell[] { return [...this.game.platform.cells.values()].filter((c) => c.type === 'rede'); }

  private topOf(c: Cell) { return this.game.platform.cellCenter(c.x, c.y, c.z).add(new THREE.Vector3(0, HALF + 0.1, 0).applyQuaternion(this.game.platform.group.quaternion)); }

  update() {
    const g = this.game;
    const nets = this.list();
    const pieces = g.debris.pieces as NetPiece[];
    // peças a caminho: segue a rede (a plataforma se move) ou solta se ela sumiu
    const incoming = new Map<string, number>();
    for (const p of pieces) {
      if (!p.net) continue;
      const c = g.platform.cells.get(p.net);
      if (!c || c.type !== 'rede') { p.net = undefined; p.hooked = false; p.pullTo = undefined; continue; }
      p.pullTo!.copy(this.topOf(c));
      incoming.set(c.key, (incoming.get(c.key) ?? 0) + 1);
    }
    if (!nets.length) return;
    const P = g.platform;
    for (const p of pieces) {
      if (p.hooked || p.net || !p.hookable || p.dead) continue;
      const l = P.group.worldToLocal(p.object.position.clone());
      for (const c of nets) {
        const used = (c.store?.length ?? 0) + (incoming.get(c.key) ?? 0);
        if (used >= NET_CAP) continue;
        const cx = c.x * CELL, cy = c.y * CELL + HALF, cz = c.z * CELL;
        if (Math.abs(l.x - cx) > REACH_SIDE || Math.abs(l.z - cz) > REACH_SIDE || l.y > cy + REACH_UP || l.y < cy - REACH_DOWN) continue;
        p.net = c.key;
        p.hooked = true;
        p.pullTo = this.topOf(c);
        incoming.set(c.key, used + 1 - (c.store?.length ?? 0));
        break;
      }
    }
  }

  /** Uma peça puxada chegou na rede: fica presa nela. Retorna false se não era de rede. */
  deposit(p: DebrisPiece): boolean {
    const np = p as NetPiece;
    if (!np.net) return false;
    const c = this.game.platform.cells.get(np.net);
    if (!c) return false;
    (c.store ??= []).push({ kind: p.kind, loot: { ...p.loot } });
    this.refreshView(c);
    this.game.effects.burst(this.topOf(c), 0x3cff9e, 10, 1.5, 0.5, 0.18);
    if (c.store.length === NET_CAP) bus.emit('toast', { text: 'Uma rede coletora está cheia — recolha com [E]', tone: 'warn' });
    return true;
  }

  /** Recolhe tudo o que a rede pegou para o inventário. */
  collect(c: Cell) {
    const g = this.game;
    if (!c.store?.length) return;
    const got: Record<string, number> = {};
    for (const s of c.store) {
      for (const [id, n] of Object.entries(s.loot)) { g.inventory.add(id, n); got[id] = (got[id] ?? 0) + n; }
      if (s.kind === 'gravador') bus.emit('logFound', { logId: '' });
    }
    c.store = [];
    this.refreshView(c);
    g.effects.burst(this.topOf(c), 0x9fe8ff, 16, 2, 0.5, 0.2);
  }

  /** Mostra as peças presas na rede (mesmo modelo 3D do ícone). */
  refreshView(c: Cell) {
    if (c.storeView) c.mesh.remove(c.storeView);
    const v = new THREE.Group();
    (c.store ?? []).forEach((s, i) => {
      const m = buildItemModel(s.kind);
      const [x, z] = SLOTS[i % SLOTS.length];
      m.position.set(x, HALF - 0.12, z);
      m.rotation.set(0, i * 2.1, (i % 3) * 0.3);
      m.scale.multiplyScalar(s.kind === 'gravador' ? 1.4 : 0.95);
      v.add(m);
    });
    v.traverse((o) => { o.userData.cell = c; });
    c.storeView = v;
    c.mesh.add(v);
  }

  /** Estado para a rede (convidado): só os tipos, para o visual. */
  setKinds(c: Cell, kinds: string[]) {
    const cur = (c.store ?? []).map((s) => s.kind).join(',');
    if (cur === kinds.join(',')) return;
    c.store = kinds.map((kind) => ({ kind, loot: {} }));
    this.refreshView(c);
  }
}
