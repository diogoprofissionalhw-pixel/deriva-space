import { bus } from '../core/EventBus';
import type { Inventory } from '../resources/Inventory';
import { RECIPES, RECIPE_MAP, type Recipe, type StationId } from './recipes';
import { FRAGMENTS } from './fragments';
import { MODULES, type ModuleId } from '../platform/modules';

/** `who`: dono do pedido em grupo (chave do jogador em `Game.bags`); sem `who` é de quem hospeda. */
export interface Job { recipeId: string; progress: number; who?: string }

/**
 * Filas de fabricação por estação, desbloqueios e progresso do scanner.
 * A fabricação continua enquanto você está longe da bancada.
 */
export class Crafting {
  queues: Record<StationId, Job[]> = { basico: [], avancado: [], fusao: [], expedicao: [] };
  unlockedRecipes = new Set<string>();
  unlockedModules = new Set<ModuleId>();
  scanProgress: Record<string, number> = {};
  /** Multiplicador de velocidade (oficina). */
  speed = 1;
  /** Fornecido pelo jogo: a estação existe e tem energia? */
  canWork: (s: StationId) => boolean = () => true;
  /** Convidado no modo dupla: pedidos vão para quem hospeda. */
  remote: ((a: { k: 'craft'; r: string; n: number } | { k: 'cancel'; s: StationId; i: number }) => void) | null = null;
  /** Inventário de outro jogador da sala (pedidos feitos por ele). */
  invOf: (who: string) => Inventory = () => this.inventory;

  constructor(private inventory: Inventory) {}

  private bag(who?: string) { return who ? this.invOf(who) : this.inventory; }

  isUnlocked(r: Recipe) { return !r.bloqueada || this.unlockedRecipes.has(r.id); }
  moduleUnlocked(id: ModuleId) { return !MODULES[id].bloqueado || this.unlockedModules.has(id); }

  recipesFor(s: StationId) { return RECIPES.filter((r) => r.estacao === s); }

  /** Motivo pelo qual não dá para fabricar (ou null). `who`: pedido de outro jogador da sala. */
  blocker(r: Recipe, n = 1, who?: string): string | null {
    if (!this.isUnlocked(r)) return 'Bloqueada — escaneie fragmentos';
    const inv = this.bag(who);
    if (r.unica) {
      const out = Object.keys(r.produz)[0];
      // o convidado vê a fila de todos: "já possui" só conta os pedidos dele
      const mine = (j: Job) => j.recipeId === r.id && (this.remote ? j.who === this.me : j.who === who);
      if (inv.has(out) || Object.values(this.queues).some((q) => q.some(mine))) return 'Já possui';
    }
    for (const [k, v] of Object.entries(r.custo)) if (!inv.has(k, v * n)) return 'Recursos insuficientes';
    if (this.queues[r.estacao].length + n > 10) return 'Fila cheia';
    return null;
  }

  /** Convidado: a própria chave na sala (para reconhecer os pedidos dele na fila). */
  me = '';

  /** O pedido é de quem está jogando aqui (os outros não podem ser cancelados por ele). */
  isMine(j: Job) { return this.remote ? j.who === this.me : !j.who; }

  enqueue(recipeId: string, n = 1, who?: string): boolean {
    if (this.remote) { const r = RECIPE_MAP[recipeId]; if (!r || this.blocker(r, n)) return false; this.remote({ k: 'craft', r: recipeId, n }); return true; }
    const r = RECIPE_MAP[recipeId];
    if (!r || this.blocker(r, n, who)) return false;
    const inv = this.bag(who);
    for (let i = 0; i < n; i++) {
      inv.spend(r.custo);
      this.queues[r.estacao].push(who ? { recipeId, progress: 0, who } : { recipeId, progress: 0 });
    }
    return true;
  }

  /** Cancela um pedido da fila e devolve o custo a quem pediu (cada um só cancela os seus). */
  cancel(station: StationId, index: number, who?: string) {
    if (this.remote) { this.remote({ k: 'cancel', s: station, i: index }); return; }
    const job = this.queues[station][index];
    if (!job || job.who !== who) return;
    const inv = this.bag(job.who);
    for (const [k, v] of Object.entries(RECIPE_MAP[job.recipeId].custo)) inv.add(k, v, true);
    this.queues[station].splice(index, 1);
  }

  /** Registra um escaneamento; retorna true se completou o fragmento. */
  scan(fragmentId: string): boolean {
    const f = FRAGMENTS[fragmentId];
    if (!f || this.fragmentDone(fragmentId)) return false;
    this.scanProgress[fragmentId] = (this.scanProgress[fragmentId] ?? 0) + 1;
    const done = this.scanProgress[fragmentId] >= f.scans;
    if (done) {
      f.receitas?.forEach((r) => { this.unlockedRecipes.add(r); bus.emit('unlocked', { recipeId: r }); });
      f.modulos?.forEach((m) => { this.unlockedModules.add(m); bus.emit('unlocked', { recipeId: m }); });
    }
    bus.emit('scanned', { fragmentId, complete: done });
    return done;
  }

  fragmentDone(id: string) { return (this.scanProgress[id] ?? 0) >= FRAGMENTS[id].scans; }
  pendingFragments() { return Object.keys(FRAGMENTS).filter((id) => !this.fragmentDone(id)); }

  update(dt: number) {
    for (const station of Object.keys(this.queues) as StationId[]) {
      const q = this.queues[station];
      const job = q[0];
      if (!job || !this.canWork(station)) continue;
      const r = RECIPE_MAP[job.recipeId];
      job.progress += dt * this.speed;
      if (job.progress >= r.tempo) {
        q.shift();
        const inv = this.bag(job.who);
        for (const [k, v] of Object.entries(r.produz)) inv.add(k, v);
        bus.emit('crafted', { recipeId: r.id });
      }
    }
  }
}
