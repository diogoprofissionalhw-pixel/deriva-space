import type { Bag } from '../resources/Inventory';

export type StationId = 'basico' | 'avancado' | 'fusao';

export interface Recipe {
  id: string;
  nome: string;
  estacao: StationId;
  custo: Bag;
  produz: Bag;
  /** Segundos de fabricação. */
  tempo: number;
  descricao: string;
  /** Precisa ser desbloqueada pelo Scanner de Fragmentos. */
  bloqueada?: boolean;
  /** Ferramenta/equipamento: só se fabrica uma vez. */
  unica?: boolean;
}

export const STATION_NAME: Record<StationId, string> = {
  basico: 'Fabricador Básico', avancado: 'Fabricador Avançado', fusao: 'Estação de Fusão',
};

export const RECIPES: Recipe[] = [
  // ── Fabricador Básico (só sucata) ─────────────────────────────────
  { id: 'placa', nome: 'Placa de metal', estacao: 'basico', custo: { sucata: 2 }, produz: { placa: 1 }, tempo: 2, descricao: 'Estrutura básica para módulos.' },
  { id: 'fiacao', nome: 'Fiação', estacao: 'basico', custo: { cabo: 2 }, produz: { fiacao: 1 }, tempo: 2, descricao: 'Cabos trançados.' },
  { id: 'agua', nome: 'Derreter gelo', estacao: 'basico', custo: { gelo: 1 }, produz: { agua: 2 }, tempo: 2, descricao: 'Gelo → água.' },
  { id: 'scanner', nome: 'Scanner de fragmentos', estacao: 'basico', custo: { placa: 2, fiacao: 2, painel: 1 }, produz: { scanner: 1 }, tempo: 8, unica: true, descricao: 'Escaneia destroços de naves para desbloquear receitas.' },
  { id: 'bateria', nome: 'Bateria', estacao: 'basico', custo: { cristal: 1, fiacao: 1 }, produz: { bateria: 1 }, tempo: 5, descricao: 'Célula de cristal de energia.' },
  { id: 'laser', nome: 'Laser de corte', estacao: 'basico', custo: { placa: 3, fiacao: 3, painel: 1 }, produz: { laser: 1 }, tempo: 10, unica: true, descricao: 'Minera meteoros à distância. Consome energia da plataforma.' },
  { id: 'cabo_longo', nome: 'Cabo de ancoragem longo', estacao: 'basico', custo: { fiacao: 4, placa: 1 }, produz: { cabo_longo: 1 }, tempo: 6, unica: true, descricao: 'Alcance do cabo: 28 m → 55 m.' },

  // ── Estação de Fusão ──────────────────────────────────────────────
  { id: 'liga', nome: 'Liga ferro-níquel', estacao: 'fusao', custo: { ferro: 2, niquel: 1 }, produz: { liga: 1 }, tempo: 6, descricao: 'Liga resistente para tecnologia avançada.' },
  { id: 'liga_sucata', nome: 'Liga (reciclagem)', estacao: 'fusao', custo: { sucata: 6, ferro: 1 }, produz: { liga: 1 }, tempo: 8, descricao: 'Menos eficiente, mas usa sucata.' },
  { id: 'supercondutor', nome: 'Supercondutor', estacao: 'fusao', custo: { liga: 1, cristal: 1 }, produz: { supercondutor: 1 }, tempo: 8, descricao: 'Condutor perfeito em temperatura do vácuo.' },
  { id: 'nucleo_ion', nome: 'Núcleo iônico', estacao: 'fusao', custo: { nucleo: 3, supercondutor: 1, liga: 2 }, produz: { nucleo_ion: 1 }, tempo: 15, bloqueada: true, descricao: 'Coração do motor de ionização.' },

  // ── Fabricador Avançado ───────────────────────────────────────────
  { id: 'rede', nome: 'Rede de captura', estacao: 'avancado', custo: { liga: 2, fiacao: 3, placa: 2 }, produz: { rede: 1 }, tempo: 10, unica: true, bloqueada: true, descricao: 'Captura meteoros de qualquer tamanho (inclusive cristalinos) com segurança.' },
  { id: 'traje', nome: 'Traje reforçado', estacao: 'avancado', custo: { liga: 3, placa: 4, bateria: 1 }, produz: { traje: 1 }, tempo: 14, unica: true, bloqueada: true, descricao: 'O₂ do traje 60 → 150 s e isolamento térmico.' },
  { id: 'propulsores', nome: 'Propulsores melhorados', estacao: 'avancado', custo: { liga: 2, bateria: 2, fiacao: 2 }, produz: { propulsores: 1 }, tempo: 12, unica: true, bloqueada: true, descricao: 'Jatos 60% mais fortes e mais econômicos.' },
];

export const RECIPE_MAP = Object.fromEntries(RECIPES.map((r) => [r.id, r]));
