import { bus } from '../core/EventBus';

export type Bag = Record<string, number>;

/** Inventário sem limite de peso (decisão de simplicidade — ver README). */
export class Inventory {
  items: Bag = {};

  count(id: string) { return this.items[id] ?? 0; }
  has(id: string, n = 1) { return this.count(id) >= n; }

  add(id: string, n = 1, silent = false) {
    if (n <= 0) return;
    this.items[id] = this.count(id) + n;
    if (!silent) bus.emit('itemGained', { id, amount: n });
  }

  remove(id: string, n = 1): boolean {
    if (!this.has(id, n)) return false;
    this.items[id] -= n;
    if (this.items[id] <= 0) delete this.items[id];
    return true;
  }

  canAfford(cost: Bag) { return Object.entries(cost).every(([k, v]) => this.has(k, v)); }

  spend(cost: Bag): boolean {
    if (!this.canAfford(cost)) return false;
    for (const [k, v] of Object.entries(cost)) this.remove(k, v);
    return true;
  }

  /** Perde uma fração de tudo que não é ferramenta (ao morrer). */
  loseFraction(f: number, keep: (id: string) => boolean) {
    for (const [k, v] of Object.entries(this.items)) {
      if (keep(k)) continue;
      const lost = Math.floor(v * f);
      if (lost > 0) this.remove(k, lost);
    }
  }
}
