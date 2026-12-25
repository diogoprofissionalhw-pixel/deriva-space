import * as THREE from 'three';
import type { Game } from './Game';
import { MODULES, type ModuleId } from '../platform/modules';
import type { StationId } from '../crafting/recipes';
import type { Job } from '../crafting/Crafting';
import { planetById } from '../world/planets';
import type { SurfaceGround } from '../world/Surface';
import type { WormMarks } from '../world/Worms';
import { cleanChest, usedSlots, type ChestSlot } from '../platform/Chest';
import type { DigMarks } from '../world/groundDigs';
import { cleanMix, fossoFill, type SedMix } from '../world/Digging';

/** Dados de cada jogo: `deriva.save.v2:<id>`. Antes havia um único jogo em `deriva.save.v2`. */
const OLD_KEY = 'deriva.save.v2';
const dataKey = (id: string) => `${OLD_KEY}:${id}`;
/** Lista dos jogos salvos (nome, resumo, miniatura). */
const INDEX_KEY = 'deriva.saves.v1';

/** Um jogo salvo, como aparece na tela inicial. */
export interface SaveSlot {
  id: string;
  name: string;
  /** Datas (ms desde 1970) de criação e do último salvamento. */
  created: number;
  updated: number;
  /** Tempo de jogo em segundos. */
  time: number;
  pieces: number;
  planet: string | null;
  /** Último salvamento foi hospedando uma dupla. */
  duo: boolean;
  /** Miniatura JPEG (data URL) da cena no último salvamento. */
  thumb?: string;
}

interface SaveIndex { next: number; slots: SaveSlot[] }

interface SaveData {
  version: 2;
  time: number;
  /** Semente do mundo (o relevo e as cavernas dos planetas). */
  world?: number;
  player: { pos: number[]; yaw: number; pitch: number };
  inventory: Record<string, number>;
  /** Onde cada item fica (barra 0–9 e mochila). Saves antigos não têm. */
  slots?: (string | null)[];
  /** Equipamento vestido (espaço → item). */
  gear?: Record<string, string | null>;
  /** Buracos e túneis das minhocas da morte, por planeta (coordenadas do mapa). */
  worms?: Record<string, WormMarks>;
  /** Chão cavado com a picareta e o sugador, por planeta (ver `GroundDigs`). */
  digs?: DigMarks;
  /** Veios de minério já tirados, por planeta (casas da grade do mapa). */
  veins?: Record<string, string[]>;
  /** Recursos de Alísia já colhidos: [índice, segundos até crescer de novo]. */
  alisia?: [number, number][];
  /** Inventário de cada convidado do jogo em grupo, pelo nome (quem hospeda guarda). */
  players?: Record<string, Record<string, number>>;
  cells: { x: number; y: number; z: number; type: ModuleId; hp: number; store?: { kind: string; loot: Record<string, number> }[]; chest?: ChestSlot[]; sed?: SedMix }[];
  survival: Record<string, number>;
  crafting: { queues: Record<StationId, Job[]>; recipes: string[]; modules: ModuleId[]; scans: Record<string, number> };
  eco: { memory: number; flags: string[]; logs: string[]; objective: number };
  events: { phase: string; timer: number; showers: number };
  attraction: number;
  /** `space`: onde a plataforma volta ao decolar (pousada depois de descer). */
  platform?: { pos: number[]; rotY: number; visited: string[]; landed?: string | null; space?: number[] | null; ground?: SurfaceGround | null };
  /** Fios de energia [ax, ay, az, bx, by, bz]. Saves antigos não têm. */
  wires?: number[][];
  cruise?: number;
}

const SURVIVAL_KEYS = ['energy', 'oxygen', 'food', 'capsuleHealth', 'health', 'suitO2', 'satiety', 'temperature', 'o2Tanks'] as const;

function readIndex(): SaveIndex {
  let idx: SaveIndex | null = null;
  try { idx = JSON.parse(localStorage.getItem(INDEX_KEY) ?? 'null'); } catch { /* corrompido: refaz */ }
  if (!idx || !Array.isArray(idx.slots)) { idx = { next: 1, slots: [] }; recover(idx); }
  // um item ruim (null, sem id, sem nome...) não pode derrubar a tela inicial inteira
  idx.slots = idx.slots.map(cleanSlot).filter((s): s is SaveSlot => !!s);
  if (typeof idx.next !== 'number' || !Number.isFinite(idx.next)) idx.next = idx.slots.length + 1;
  migrateOld(idx);
  return idx;
}

/** Lista ilegível ou apagada: refaz a partir dos jogos que ainda estão guardados (`deriva.save.v2:<id>`). */
function recover(idx: SaveIndex) {
  const prefix = dataKey('');
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k?.startsWith(prefix) || k.length === prefix.length) continue;
      let data: SaveData | null = null;
      try { data = JSON.parse(localStorage.getItem(k) ?? 'null'); } catch { /* ilegível: fica de fora */ }
      if (data?.version !== 2 || !Array.isArray(data.cells)) continue;
      const now = Date.now();
      idx.slots.push({ id: k.slice(prefix.length), name: `Jogo ${idx.next++}`, created: now, updated: now, duo: false, ...summarize(data) });
    }
  } catch { return; /* sem armazenamento */ }
  if (idx.slots.length) writeIndex(idx);
}

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

/** Item da lista com os campos no tipo certo; null se nem o id serve. */
function cleanSlot(s: unknown): SaveSlot | null {
  if (!s || typeof s !== 'object') return null;
  const o = s as Partial<Record<keyof SaveSlot, unknown>>;
  if (typeof o.id !== 'string' || !o.id) return null;
  return {
    id: o.id,
    name: typeof o.name === 'string' && o.name.trim() ? o.name : 'Jogo sem nome',
    created: num(o.created), updated: num(o.updated), time: num(o.time), pieces: num(o.pieces),
    planet: typeof o.planet === 'string' ? o.planet : null,
    duo: o.duo === true,
    ...(typeof o.thumb === 'string' ? { thumb: o.thumb } : {}),
  };
}

function writeIndex(idx: SaveIndex): boolean {
  try { localStorage.setItem(INDEX_KEY, JSON.stringify(idx)); return true; } catch { return false; }
}

/** Jogo do formato antigo (um só): vira o "Jogo 1" da lista. */
function migrateOld(idx: SaveIndex) {
  let raw: string | null = null;
  try { raw = localStorage.getItem(OLD_KEY); } catch { return; }
  if (!raw) return;
  let data: SaveData | null = null;
  try { data = JSON.parse(raw); } catch { /* ilegível */ }
  if (data?.version !== 2) return;
  const id = newId();
  try { localStorage.setItem(dataKey(id), raw); } catch { return; }
  const now = Date.now();
  idx.slots.push({ id, name: `Jogo ${idx.next++}`, created: now, updated: now, duo: false, ...summarize(data) });
  try { localStorage.removeItem(writeIndex(idx) ? OLD_KEY : dataKey(id)); } catch { /* sem armazenamento */ }
}

function summarize(data: SaveData) {
  const landed = data.platform?.landed ? planetById(data.platform.landed) : null;
  return { time: num(data.time), pieces: Array.isArray(data.cells) ? data.cells.length : 0, planet: landed?.nome ?? null };
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isVec = (v: unknown) => Array.isArray(v) && v.length >= 3 && v.every(isNum);

/** Confere os campos obrigatórios (todos existem desde o primeiro save v2) antes de mexer no jogo. */
function isValid(d: unknown): d is SaveData {
  if (!isObj(d) || d.version !== 2 || !isNum(d.time)) return false;
  const { player: p, crafting: cr, eco, events: ev, platform: pl } = d as Record<string, Record<string, unknown>>;
  if (!isObj(p) || !isVec(p.pos) || !isNum(p.yaw) || !isNum(p.pitch)) return false;
  if (!isObj(d.inventory) || !isObj(d.survival) || !isNum(d.attraction)) return false;
  if (!Array.isArray(d.cells) || !d.cells.every((c) => isObj(c) && isNum(c.x) && isNum(c.y) && isNum(c.z) && typeof c.type === 'string')) return false;
  if (!isObj(cr) || !isObj(cr.queues) || !Array.isArray(cr.recipes) || !Array.isArray(cr.modules) || !isObj(cr.scans)) return false;
  if (!isObj(eco) || !Array.isArray(eco.flags) || !Array.isArray(eco.logs) || !isNum(eco.memory) || !isNum(eco.objective)) return false;
  if (!isObj(ev) || typeof ev.phase !== 'string' || !isNum(ev.timer) || !isNum(ev.showers)) return false;
  if (pl != null && (!isObj(pl) || !isVec(pl.pos) || !isNum(pl.rotY) || !Array.isArray(pl.visited))) return false;
  return true;
}

function newId() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

function hasData(id: string) {
  try { return localStorage.getItem(dataKey(id)) !== null; } catch { return false; }
}

/**
 * Salvamento local (localStorage), vários jogos lado a lado.
 * Mundo transitório (sucata/meteoros) é regenerado.
 */
export const Save = {
  /** Jogos salvos, do mais recente ao mais antigo. */
  list(): SaveSlot[] {
    return readIndex().slots.filter((s) => hasData(s.id)).sort((a, b) => b.updated - a.updated);
  },

  latest(): SaveSlot | null { return Save.list()[0] ?? null; },

  /** Identificador para um jogo novo (só aparece na lista depois do primeiro salvamento). */
  newId,

  rename(id: string, name: string) {
    const idx = readIndex();
    const slot = idx.slots.find((s) => s.id === id);
    const clean = name.replace(/\s+/g, ' ').trim().slice(0, 32);
    if (!slot || !clean) return;
    slot.name = clean;
    writeIndex(idx);
  },

  remove(id: string) {
    const idx = readIndex();
    idx.slots = idx.slots.filter((s) => s.id !== id);
    writeIndex(idx);
    try { localStorage.removeItem(dataKey(id)); } catch { /* sem armazenamento */ }
  },

  /** Salva o jogo `id` (cria na lista se for novo). */
  write(g: Game, id: string): boolean {
    const s = g.survival as unknown as Record<string, number>;
    // no meio da descida: salva como se estivesse logo antes de entrar na atmosfera
    const gp = g.platform.group.position;
    const rewind = g.descent.busy && g.descent.spacePos ? g.descent.spacePos : null;
    const platPos = rewind ?? gp;
    const playerPos = rewind ? rewind.clone().add(g.player.position.clone().sub(gp)) : g.player.position;
    const data: SaveData = {
      version: 2,
      time: g.time,
      world: g.worldSeed,
      player: { pos: playerPos.toArray(), yaw: g.player.yaw, pitch: g.player.pitch },
      inventory: { ...g.inventory.items },
      slots: [...g.inventory.slots],
      gear: { ...g.inventory.gear },
      worms: g.worms.marks,
      digs: g.surface.digs.save(),
      veins: g.surface.veins.save(),
      ...(g.surface.colhidos.size ? { alisia: [...g.surface.colhidos].map(([i, t]) => [i, Math.ceil(t)] as [number, number]) } : {}),
      ...(g.bags.size ? { players: Object.fromEntries([...g.bags].map(([k, inv]) => [k, { ...inv.items }])) } : {}),
      cells: [...g.platform.cells.values()].map((c) => ({ x: c.x, y: c.y, z: c.z, type: c.type, hp: c.hp, ...(c.store?.length ? { store: c.store } : {}), ...(usedSlots(c.chest) ? { chest: c.chest } : {}), ...(c.sed && Object.keys(c.sed).length ? { sed: c.sed } : {}) })),
      survival: Object.fromEntries(SURVIVAL_KEYS.map((k) => [k, s[k]])),
      crafting: { queues: g.crafting.queues, recipes: [...g.crafting.unlockedRecipes], modules: [...g.crafting.unlockedModules], scans: g.crafting.scanProgress },
      eco: { memory: g.eco.memory, flags: [...g.eco.flags], logs: g.eco.logsFound, objective: g.eco.objectiveIndex },
      events: { phase: g.events.phase === 'shower' ? 'calm' : g.events.phase, timer: Math.max(g.events.timer, 90), showers: g.events.showersSurvived },
      attraction: g.meteors.attraction,
      platform: {
        pos: platPos.toArray(), rotY: g.platform.group.rotation.y, visited: [...g.nav.visited],
        landed: rewind ? null : g.surface.planet?.id ?? null, space: g.surface.active ? g.descent.spacePos?.toArray() ?? null : null,
        ground: rewind ? null : g.surface.groundState(),
      },
      wires: g.platform.wires.serialize(),
      cruise: g.nav.cruise,
    };
    try { localStorage.setItem(dataKey(id), JSON.stringify(data)); } catch { return false; }
    const idx = readIndex();
    let slot = idx.slots.find((s) => s.id === id);
    const isNew = !slot;
    if (!slot) {
      slot = { id, name: `Jogo ${idx.next++}`, created: Date.now(), updated: 0, time: 0, pieces: 0, planet: null, duo: false };
      idx.slots.push(slot);
    }
    Object.assign(slot, summarize(data), { updated: Date.now(), duo: !!g.net });
    const thumb = g.snapshot();
    if (thumb) slot.thumb = thumb;
    // armazenamento quase cheio: tenta de novo sem a miniatura
    if (writeIndex(idx)) return true;
    delete slot.thumb;
    if (writeIndex(idx) || !isNew) return true;
    // jogo novo que não coube na lista: não deixa dados perdidos para trás
    try { localStorage.removeItem(dataKey(id)); } catch { /* sem armazenamento */ }
    return false;
  },

  /** Planeta em que o jogo `id` está pousado (para baixar o mundo antes de abrir). */
  landedOn(id: string): string | null {
    try { return (JSON.parse(localStorage.getItem(dataKey(id)) ?? 'null') as Partial<SaveData> | null)?.platform?.landed ?? null; } catch { return null; }
  },

  /** Carrega o jogo `id`. Falso (sem mexer no jogo) se não existe, está danificado ou é de outra versão. */
  read(g: Game, id: string): boolean {
    let data: unknown;
    try {
      const raw = localStorage.getItem(dataKey(id));
      if (!raw) return false;
      data = JSON.parse(raw);
    } catch { return false; }
    if (!isValid(data)) return false;
    g.time = data.time;
    // saves de antes da semente do mundo ficam com a sorteada agora (e passam a guardá-la)
    if (data.world) g.worldSeed = data.world;
    let landed: ReturnType<typeof planetById> | null = null;
    let ground: SurfaceGround | null = null;
    if (data.platform) {
      g.platform.group.position.fromArray(data.platform.pos);
      g.platform.group.rotation.y = data.platform.rotY;
      g.platform.group.updateMatrixWorld(true);
      g.nav.visited = new Set(data.platform.visited);
      landed = data.platform.landed ? planetById(data.platform.landed) ?? null : null;
      ground = data.platform.ground ?? null;
      if (data.platform.space) g.descent.spacePos = new THREE.Vector3().fromArray(data.platform.space);
    }
    for (const c of [...g.platform.cells.values()]) g.platform.remove(c);
    // peças que não existem mais (o Silo de sedimentos virou o Fosso): devolve o custo
    const refund: Record<string, number> = {};
    for (const c of data.cells) {
      if (!MODULES[c.type]) {
        if ((c.type as string) === 'silo') for (const [k, v] of Object.entries({ placa: 4, sucata: 6, fiacao: 1 })) refund[k] = (refund[k] ?? 0) + v;
        continue;
      }
      const cell = g.platform.add(c.x, c.y, c.z, c.type);
      if (!cell) continue;
      cell.hp = c.hp;
      if (c.store?.length) { cell.store = c.store; g.nets.refreshView(cell); }
      if (c.chest) cell.chest = cleanChest(c.chest);
      if (cell.type === 'fosso') { cell.sed = cleanMix(c.sed); fossoFill(cell); }
    }
    // saves de antes dos fios: liga tudo automaticamente para nada parar de funcionar
    if (data.wires) g.platform.wires.apply(data.wires);
    else g.platform.wires.autoWire();
    // buracos e túneis das minhocas (antes de montar o chão)
    g.worms.marks = data.worms && typeof data.worms === 'object' ? data.worms : {};
    g.surface.digs.load(data.digs);
    g.surface.veins.load(data.veins);
    g.surface.colhidos.clear();
    if (Array.isArray(data.alisia)) for (const [i, t] of data.alisia) if (Number.isFinite(i) && Number.isFinite(t)) g.surface.colhidos.set(i, t);
    // pousado: o chão é montado depois das peças (a área plana cobre a plataforma inteira)
    if (landed) g.land(landed, true, undefined, ground);
    // o planeta não existe ou não carregou (Alísia sem internet): a nave fica no espaço, perto dele
    const solta = !!data.platform?.landed && !g.surface.active && !!g.descent.spacePos;
    if (solta) { g.platform.group.position.copy(g.descent.spacePos!); g.platform.group.updateMatrixWorld(true); }
    g.nav.cruise = data.cruise ?? 0;
    g.player.position.fromArray(data.player.pos);
    g.player.velocity.set(0, 0, 0);
    if (solta) { const f = g.freeFloorNear(0, 0, 1); if (f) g.player.placeAt(g.platform.floorTop(f)); }
    g.player.yaw = data.player.yaw;
    g.player.pitch = data.player.pitch;
    g.inventory.items = { ...data.inventory };
    // a espada antiga (de graça no começo) virou a adaga. O id voltou na Lâmina de plasma, então
    // só se apaga de saves antigos: `veins` é gravado desde 06/12/2026, antes de a Lâmina existir.
    if (!data.veins) delete g.inventory.items.espada;
    // o sedimento antigo ia para a mochila; agora fica dentro do sugador (por mundo)
    delete g.inventory.items.sedimento;
    for (const [k, v] of Object.entries(refund)) g.inventory.add(k, v, true);
    g.inventory.gear = data.gear && typeof data.gear === 'object' ? { ...data.gear } : {};
    g.inventory.setSlots(data.slots);
    g.bags.clear();
    for (const [k, items] of Object.entries(data.players ?? {})) if (items && typeof items === 'object') { const b = g.bagOf(k, items); delete b.items.sedimento; }
    const s = g.survival as unknown as Record<string, number>;
    s.o2Tanks = 0;
    for (const k of SURVIVAL_KEYS) if (typeof data.survival[k] === 'number') s[k] = data.survival[k];
    g.crafting.queues = { basico: [], avancado: [], fusao: [], expedicao: [], ...(data.crafting.queues as Partial<typeof g.crafting.queues>) };
    g.crafting.unlockedRecipes = new Set(data.crafting.recipes);
    g.crafting.unlockedModules = new Set(data.crafting.modules);
    // quem já construiu a Estação de Fusão quando ela era livre continua podendo construí-la
    if (g.platform.count('fusao') > 0) g.crafting.unlockedModules.add('fusao');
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
};
