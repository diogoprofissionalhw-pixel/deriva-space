import type { Game } from './Game';
import type { ModuleId } from '../platform/modules';
import type { StationId } from '../crafting/recipes';
import type { Job } from '../crafting/Crafting';
import { planetById } from '../world/planets';

const KEY = 'deriva.save.v2';

interface SaveData {
  version: 2;
  time: number;
  player: { pos: number[]; yaw: number; pitch: number };
  inventory: Record<string, number>;
  cells: { x: number; y: number; z: number; type: ModuleId; hp: number; store?: { kind: string; loot: Record<string, number> }[] }[];
  survival: Record<string, number>;
  crafting: { queues: Record<StationId, Job[]>; recipes: string[]; modules: ModuleId[]; scans: Record<string, number> };
  eco: { memory: number; flags: string[]; logs: string[]; objective: number };
  events: { phase: string; timer: number; showers: number };
  attraction: number;
  platform?: { pos: number[]; rotY: number; visited: string[]; landed?: string | null };
  /** Fios de energia [ax, ay, az, bx, by, bz]. Saves antigos não têm. */
  wires?: number[][];
  cruise?: number;
}

const SURVIVAL_KEYS = ['energy', 'oxygen', 'food', 'capsuleHealth', 'health', 'suitO2', 'satiety', 'temperature'] as const;

/** Salvamento local (localStorage). Mundo transitório (sucata/meteoros) é regenerado. */
export const Save = {
  has(): boolean {
    try { return !!localStorage.getItem(KEY); } catch { return false; }
  },

  /** Resumo do jogo salvo para a tela inicial (null se não houver ou estiver ilegível). */
  summary(): { time: number; pieces: number; planet: string | null } | null {
    try {
      const data = JSON.parse(localStorage.getItem(KEY) ?? 'null') as SaveData | null;
      if (data?.version !== 2) return null;
      const landed = data.platform?.landed ? planetById(data.platform.landed) : null;
      return { time: data.time, pieces: data.cells.length, planet: landed?.nome ?? null };
    } catch { return null; }
  },

  write(g: Game): boolean {
    const s = g.survival as unknown as Record<string, number>;
    const data: SaveData = {
      version: 2,
      time: g.time,
      player: { pos: g.player.position.toArray(), yaw: g.player.yaw, pitch: g.player.pitch },
      inventory: { ...g.inventory.items },
      cells: [...g.platform.cells.values()].map((c) => ({ x: c.x, y: c.y, z: c.z, type: c.type, hp: c.hp, ...(c.store?.length ? { store: c.store } : {}) })),
      survival: Object.fromEntries(SURVIVAL_KEYS.map((k) => [k, s[k]])),
      crafting: { queues: g.crafting.queues, recipes: [...g.crafting.unlockedRecipes], modules: [...g.crafting.unlockedModules], scans: g.crafting.scanProgress },
      eco: { memory: g.eco.memory, flags: [...g.eco.flags], logs: g.eco.logsFound, objective: g.eco.objectiveIndex },
      events: { phase: g.events.phase === 'shower' ? 'calm' : g.events.phase, timer: Math.max(g.events.timer, 90), showers: g.events.showersSurvived },
      attraction: g.meteors.attraction,
      platform: { pos: g.platform.group.position.toArray(), rotY: g.platform.group.rotation.y, visited: [...g.nav.visited], landed: g.surface.planet?.id ?? null },
      wires: g.platform.wires.serialize(),
      cruise: g.nav.cruise,
    };
    try { localStorage.setItem(KEY, JSON.stringify(data)); return true; } catch { return false; }
  },

  read(g: Game): boolean {
    let data: SaveData;
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return false;
      data = JSON.parse(raw);
    } catch { return false; }
    if (data?.version !== 2) return false;
    g.time = data.time;
    if (data.platform) {
      g.platform.group.position.fromArray(data.platform.pos);
      g.platform.group.rotation.y = data.platform.rotY;
      g.platform.group.updateMatrixWorld(true);
      g.nav.visited = new Set(data.platform.visited);
      const landed = data.platform.landed ? planetById(data.platform.landed) : null;
      if (landed) g.land(landed, true);
    }
    for (const c of [...g.platform.cells.values()]) g.platform.remove(c);
    for (const c of data.cells) {
      const cell = g.platform.add(c.x, c.y, c.z, c.type);
      if (!cell) continue;
      cell.hp = c.hp;
      if (c.store?.length) { cell.store = c.store; g.nets.refreshView(cell); }
    }
    // saves de antes dos fios: liga tudo automaticamente para nada parar de funcionar
    if (data.wires) g.platform.wires.apply(data.wires);
    else g.platform.wires.autoWire();
    g.nav.cruise = data.cruise ?? 0;
    g.player.position.fromArray(data.player.pos);
    g.player.velocity.set(0, 0, 0);
    g.player.yaw = data.player.yaw;
    g.player.pitch = data.player.pitch;
    g.inventory.items = { ...data.inventory };
    const s = g.survival as unknown as Record<string, number>;
    for (const k of SURVIVAL_KEYS) if (typeof data.survival[k] === 'number') s[k] = data.survival[k];
    g.crafting.queues = data.crafting.queues;
    g.crafting.unlockedRecipes = new Set(data.crafting.recipes);
    g.crafting.unlockedModules = new Set(data.crafting.modules);
    g.crafting.scanProgress = data.crafting.scans;
    g.eco.memory = data.eco.memory;
    g.eco.flags = new Set(data.eco.flags);
    g.eco.logsFound = data.eco.logs;
    g.eco.objectiveIndex = data.eco.objective;
    g.events.phase = data.events.phase as typeof g.events.phase;
    g.events.timer = data.events.timer;
    g.events.showersSurvived = data.events.showers;
    g.meteors.attraction = data.attraction;
    return true;
  },

  clear() { try { localStorage.removeItem(KEY); } catch { /* sem armazenamento */ } },
};
