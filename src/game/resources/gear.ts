/**
 * Equipamento vestido por cima do traje (aba do personagem [Tab]): armaduras em
 * conjuntos (reduzem o dano que você leva) e os cilindros de O₂ das costas (aumentam o
 * ar do traje fora da película).
 *
 * - Liga: ferro-níquel da Estação de Fusão — a primeira, feita com material do espaço.
 * - Valva: placas da carapaça do Escaravelho-Núcleo de Vesper (leve e duríssima).
 * - Ermitão: placas da concha do Caranguejo-Ermitão de Hydra (só nos baús-cofre do HX-2,
 *   que abrem quando o chefe morre). A mais forte, e isola do frio.
 */
export type GearSlot = 'capacete' | 'peitoral' | 'pernas' | 'botas' | 'costas';
export type ArmorSet = 'liga' | 'valva' | 'ermitao';

export interface GearDef { slot: GearSlot; set?: ArmorSet; /** fração do dano bloqueada (0..1) */ defesa?: number; /** segundos de ar a mais no traje */ o2?: number }

const PIECES: [GearSlot, string, number][] = [['capacete', 'capacete', 0.2], ['peitoral', 'peitoral', 0.37], ['pernas', 'pernas', 0.28], ['botas', 'botas', 0.15]];
/** Defesa total de cada conjunto completo (as peças dividem: peitoral > pernas > capacete > botas). */
export const SET_TOTAL: Record<ArmorSet, number> = { liga: 0.22, valva: 0.34, ermitao: 0.48 };
export const SET_NAME: Record<ArmorSet, string> = { liga: 'de Liga', valva: 'de Valva', ermitao: 'do Ermitão' };

export const GEAR: Record<string, GearDef> = {
  bota_abafadora: { slot: 'botas' },
  tanque_o2_reforcado: { slot: 'costas', o2: 90 },
  tanque_o2_criogenico: { slot: 'costas', o2: 240 },
};
for (const set of Object.keys(SET_TOTAL) as ArmorSet[]) {
  for (const [slot, part, share] of PIECES) GEAR[`${part}_${set}`] = { slot, set, defesa: +(SET_TOTAL[set] * share).toFixed(3) };
}

export const gearSlotOf = (id: string): GearSlot | null => GEAR[id]?.slot ?? null;

/** Fração do dano bloqueada pelo que está vestido (máx. 60%). Conjunto completo ganha +4%. */
export function armorDefense(worn: Record<string, string | null>): number {
  let d = 0;
  const sets = new Map<ArmorSet, number>();
  for (const id of Object.values(worn)) {
    const g = id ? GEAR[id] : null;
    if (!g?.defesa) continue;
    d += g.defesa;
    if (g.set) sets.set(g.set, (sets.get(g.set) ?? 0) + 1);
  }
  for (const n of sets.values()) if (n >= 4) d += 0.04;
  return Math.min(0.6, d);
}

/** Segundos de ar a mais no traje (cilindro das costas). */
export function o2Bonus(worn: Record<string, string | null>): number {
  let s = 0;
  for (const id of Object.values(worn)) if (id) s += GEAR[id]?.o2 ?? 0;
  return s;
}

/** O conjunto do Ermitão isola do frio (peitoral vestido). */
export const coldProof = (worn: Record<string, string | null>) => worn.peitoral === 'peitoral_ermitao';
