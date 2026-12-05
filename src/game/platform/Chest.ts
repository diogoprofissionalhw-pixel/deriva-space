import type { Inventory } from '../resources/Inventory';
import { ITEMS } from '../resources/items';

/** Mini baú espacial: duas linhas da barra de itens (2 × 10 espaços). */
export const CHEST_SLOTS = 20;
/** Quantas unidades de um item cabem num espaço. */
export const CHEST_STACK = 99;

export type ChestSlot = { id: string; n: number } | null;

/** Uma operação no baú (local ou pedida pelo convidado a quem hospeda). */
export type ChestOp =
  | { op: 'put'; id: string; n: number }
  | { op: 'take'; slot: number; n: number }
  | { op: 'putAll' }
  | { op: 'takeAll' };

export const emptyChest = (): ChestSlot[] => Array.from({ length: CHEST_SLOTS }, () => null);

/** Ferramentas ficam sempre com o jogador (na barra). */
/** Ferramentas e sedimento não vão para o baú (o sedimento vai para o Silo de sedimentos). */
export const storable = (id: string) => !!ITEMS[id] && ITEMS[id].categoria !== 'ferramenta' && id !== 'sedimento';

export const usedSlots = (chest: ChestSlot[] | undefined) => (chest ?? []).filter(Boolean).length;

/** Guarda até `n` unidades de `id` (completa pilhas iguais, depois espaços vazios). Devolve quanto guardou. */
function put(inv: Inventory, chest: ChestSlot[], id: string, n: number): number {
  if (!storable(id)) return 0;
  let left = Math.min(n, Math.floor(inv.count(id)));
  let moved = 0;
  for (const s of chest) {
    if (left <= 0) break;
    if (!s || s.id !== id || s.n >= CHEST_STACK) continue;
    const k = Math.min(left, CHEST_STACK - s.n);
    s.n += k; left -= k; moved += k;
  }
  for (let i = 0; i < chest.length && left > 0; i++) {
    if (chest[i]) continue;
    const k = Math.min(left, CHEST_STACK);
    chest[i] = { id, n: k };
    left -= k; moved += k;
  }
  if (moved) inv.remove(id, moved);
  return moved;
}

/** Tira até `n` unidades do espaço `slot` para o inventário. */
function take(inv: Inventory, chest: ChestSlot[], slot: number, n: number): number {
  const s = chest[slot];
  if (!s) return 0;
  const k = Math.min(n, s.n);
  s.n -= k;
  if (s.n <= 0) chest[slot] = null;
  inv.add(s.id, k, true);
  return k;
}

/** Aplica a operação. Devolve quantas unidades mudaram de lugar. */
export function applyChestOp(inv: Inventory, chest: ChestSlot[], o: ChestOp): number {
  while (chest.length < CHEST_SLOTS) chest.push(null);
  switch (o.op) {
    case 'put': return put(inv, chest, o.id, o.n);
    case 'take': return o.slot >= 0 && o.slot < CHEST_SLOTS ? take(inv, chest, o.slot, o.n) : 0;
    case 'putAll': return Object.keys(inv.items).reduce((sum, id) => sum + put(inv, chest, id, Infinity), 0);
    case 'takeAll': return chest.reduce((sum, _, i) => sum + take(inv, chest, i, Infinity), 0);
  }
}

/** Texto curto para a rede: "sucata:40,,placa:3,...". */
export const encodeChest = (chest: ChestSlot[] | undefined) => (chest ?? []).map((s) => (s ? `${s.id}:${s.n}` : '')).join(',');

export function decodeChest(text: string): ChestSlot[] {
  const out = emptyChest();
  text.split(',').slice(0, CHEST_SLOTS).forEach((part, i) => {
    const [id, n] = part.split(':');
    const k = Math.min(CHEST_STACK, Math.floor(Number(n)));
    if (id && ITEMS[id] && k > 0) out[i] = { id, n: k };
  });
  return out;
}

/** Baú vindo de um save (descarta o que estiver estragado). */
export function cleanChest(raw: unknown): ChestSlot[] {
  const out = emptyChest();
  if (!Array.isArray(raw)) return out;
  raw.slice(0, CHEST_SLOTS).forEach((s, i) => {
    const slot = s as { id?: unknown; n?: unknown } | null;
    if (slot && typeof slot.id === 'string' && ITEMS[slot.id] && typeof slot.n === 'number' && slot.n >= 1) out[i] = { id: slot.id, n: Math.min(CHEST_STACK, Math.floor(slot.n)) };
  });
  return out;
}
