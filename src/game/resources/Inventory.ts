import { bus } from '../core/EventBus';

export type Bag = Record<string, number>;

/** Espaços da barra de itens (o que vai na mão) e da mochila. */
export const HOTBAR_SIZE = 10;
export const BAG_SIZE = 30;

/** O que um jogador novo na sala recebe. */
export const STARTER_KIT: Bag = { gancho: 1, martelo: 1 };

/**
 * Inventário sem limite de peso (decisão de simplicidade — ver README).
 * `items` guarda as quantidades; `slots` guarda onde cada item fica — barra
 * (0–9) e mochila. Em grupo cada jogador tem o seu: quem hospeda guarda as
 * quantidades de todos (`Game.bags`) e cada um arruma os próprios espaços.
 */
/** Carga escondida, guardada dentro de uma ferramenta (sedimento no tanque do sugador: `sed_<planeta>`): não aparece na mochila. */
export const isHidden = (id: string) => id.startsWith('sed_');

export class Inventory {
  items: Bag = {};
  /** Inventário de outro jogador (guardado por quem hospeda): sem avisos na tela de quem hospeda. */
  quiet = false;
  /** Um item por espaço; 0–9 é a barra de itens. Cresce se a mochila lotar. */
  slots: (string | null)[] = Array(HOTBAR_SIZE + BAG_SIZE).fill(null);
  /** Sempre têm espaço, mesmo fora de `items` (o martelo de construção). */
  pinned = new Set<string>();
  /** Ordem para quem chega sem lugar (ferramentas primeiro). */
  rank: (id: string) => number = () => 0;
  /**
   * Equipamento vestido (por cima do traje): espaço → item. O item continua
   * contando em `items` (quem hospeda manda nas quantidades), mas sai da barra e
   * da mochila. Se acabar (morte), o espaço esvazia sozinho.
   */
  gear: Record<string, string | null> = {};
  /** Último espaço de cada item que acabou: volta para lá quando reaparece. */
  private home: Record<string, number> = {};

  private present(id: string) { return this.pinned.has(id) || this.count(id) >= 1; }

  /** Arruma os espaços: tira o que acabou e põe o que chegou (no espaço antigo ou no primeiro livre, barra primeiro). */
  layout(): (string | null)[] {
    const s = this.slots;
    const seen = new Set<string>();
    for (const k in this.gear) {
      const id = this.gear[k];
      if (!id) continue;
      if (this.count(id) >= 1) seen.add(id);
      else this.gear[k] = null;
    }
    for (let i = 0; i < s.length; i++) {
      const id = s[i];
      if (!id) continue;
      if (!this.present(id) || seen.has(id)) { s[i] = null; if (!seen.has(id)) this.home[id] = i; }
      else seen.add(id);
    }
    let fresh: string[] | null = null;
    for (const id of this.pinned) if (!seen.has(id)) (fresh ??= []).push(id);
    for (const id in this.items) if (!seen.has(id) && !this.pinned.has(id) && !isHidden(id) && this.count(id) >= 1) (fresh ??= []).push(id);
    if (!fresh) return s;
    fresh.sort((a, b) => this.rank(a) - this.rank(b));
    for (const id of fresh) {
      const h = this.home[id];
      let i = h !== undefined && h < s.length && !s[h] ? h : s.indexOf(null);
      if (i < 0) { i = s.length; for (let k = 0; k < HOTBAR_SIZE; k++) s.push(null); }
      s[i] = id;
      delete this.home[id];
    }
    return s;
  }

  /** Veste `id` no espaço `slot` (o que estava lá volta para a mochila). null = tira. */
  wear(slot: string, id: string | null) {
    if (id && this.count(id) < 1) return;
    for (const k in this.gear) if (id && this.gear[k] === id) this.gear[k] = null;
    const i = id ? this.slots.indexOf(id) : -1;
    if (i >= 0) this.slots[i] = null;
    this.gear[slot] = id;
    this.layout();
  }

  /** Troca o conteúdo de dois espaços (arrastar e soltar). */
  move(from: number, to: number) {
    const s = this.layout();
    if (from === to || from < 0 || to < 0 || from >= s.length || to >= s.length) return;
    [s[from], s[to]] = [s[to], s[from]];
  }

  /** Carrega a arrumação salva (saves antigos não têm: tudo entra na ordem de `rank`). */
  setSlots(list: (string | null)[] | undefined) {
    const n = Math.max(HOTBAR_SIZE + BAG_SIZE, Math.ceil((list?.length ?? 0) / HOTBAR_SIZE) * HOTBAR_SIZE);
    this.slots = Array.from({ length: n }, (_, i) => (typeof list?.[i] === 'string' ? list[i] : null));
    this.home = {};
    this.layout();
  }

  count(id: string) { return this.items[id] ?? 0; }
  has(id: string, n = 1) { return this.count(id) >= n; }

  add(id: string, n = 1, silent = false) {
    if (n <= 0) return;
    this.items[id] = this.count(id) + n;
    if (!silent && !this.quiet && !isHidden(id)) bus.emit('itemGained', { id, amount: n });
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
      if (keep(k) || isHidden(k)) continue;
      const lost = Math.floor(v * f);
      if (lost > 0) this.remove(k, lost);
    }
  }
}
