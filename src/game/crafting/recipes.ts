import type { Bag } from '../resources/Inventory';

export type StationId = 'basico' | 'avancado' | 'fusao' | 'expedicao';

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
  basico: 'Fabricador Básico', avancado: 'Fabricador Avançado', fusao: 'Estação de Fusão', expedicao: 'Bancada de Expedição',
};

export const RECIPES: Recipe[] = [
  // ── Fabricador Básico (só sucata) ─────────────────────────────────
  { id: 'placa', nome: 'Placa de metal', estacao: 'basico', custo: { sucata: 2 }, produz: { placa: 1 }, tempo: 2, descricao: 'Estrutura básica para módulos.' },
  { id: 'fiacao', nome: 'Fiação', estacao: 'basico', custo: { cabo: 2 }, produz: { fiacao: 1 }, tempo: 2, descricao: 'Cabos trançados.' },
  { id: 'agua', nome: 'Derreter gelo', estacao: 'basico', custo: { gelo: 1 }, produz: { agua: 2 }, tempo: 2, descricao: 'Gelo → água.' },
  { id: 'scanner', nome: 'Scanner de fragmentos', estacao: 'basico', custo: { placa: 2, fiacao: 2, painel: 1 }, produz: { scanner: 1 }, tempo: 8, unica: true, descricao: 'Escaneia destroços de naves para desbloquear receitas.' },
  { id: 'bateria', nome: 'Bateria', estacao: 'basico', custo: { cristal: 1, fiacao: 1 }, produz: { bateria: 1 }, tempo: 5, descricao: 'Célula de cristal de energia.' },
  { id: 'laser', nome: 'Laser de corte', estacao: 'basico', custo: { placa: 3, fiacao: 3, painel: 1 }, produz: { laser: 1 }, tempo: 10, unica: true, descricao: 'Minera meteoros à distância. Consome energia da plataforma.' },
  { id: 'picareta', nome: 'Picareta de expedição', estacao: 'basico', custo: { placa: 2, sucata: 3 }, produz: { picareta: 1 }, tempo: 6, unica: true, descricao: 'Cava o chão dos planetas: cada golpe abre um buraco.' },
  { id: 'cabo_longo', nome: 'Cabo de ancoragem longo', estacao: 'basico', custo: { fiacao: 4, placa: 1 }, produz: { cabo_longo: 1 }, tempo: 6, unica: true, descricao: 'Alcance do cabo: 28 m → 55 m.' },

  // ── Estação de Fusão ──────────────────────────────────────────────
  { id: 'liga', nome: 'Liga ferro-níquel', estacao: 'fusao', custo: { ferro: 2, niquel: 1 }, produz: { liga: 1 }, tempo: 6, descricao: 'Liga resistente para tecnologia avançada.' },
  { id: 'liga_sucata', nome: 'Liga (reciclagem)', estacao: 'fusao', custo: { sucata: 6, ferro: 1 }, produz: { liga: 1 }, tempo: 8, descricao: 'Menos eficiente, mas usa sucata.' },
  { id: 'supercondutor', nome: 'Supercondutor', estacao: 'fusao', custo: { liga: 1, cristal: 1 }, produz: { supercondutor: 1 }, tempo: 8, descricao: 'Condutor perfeito em temperatura do vácuo.' },
  { id: 'nucleo_ion', nome: 'Núcleo iônico', estacao: 'fusao', custo: { nucleo: 3, supercondutor: 1, liga: 2 }, produz: { nucleo_ion: 1 }, tempo: 15, bloqueada: true, descricao: 'Coração do motor de ionização.' },

  // ── Bancada de Expedição (sobreviver fora da nave) ─────────────────
  { id: 'tanque_o2', nome: 'Tanque de O₂ básico', estacao: 'expedicao', custo: { placa: 1, agua: 2 }, produz: { tanque_o2: 1 }, tempo: 6, descricao: 'Eletrólise de água num cilindro: +60 s de ar no traje. Vai sozinho quando o ar acaba.' },
  { id: 'adaga', nome: 'Adaga de expedição', estacao: 'expedicao', custo: { placa: 2, sucata: 4, fiacao: 1 }, produz: { adaga: 1 }, tempo: 8, unica: true, descricao: 'Lâmina curta e rápida com fio de energia. Para os bichos dos planetas.' },
  { id: 'sugador', nome: 'Sugador de solo', estacao: 'expedicao', custo: { placa: 3, fiacao: 2, bateria: 1, sucata: 4 }, produz: { sugador: 1 }, tempo: 10, unica: true, descricao: 'Segure o clique para sugar o chão: buracos maiores e mais rápidos. A terra fica dentro do tanque da arma (até 60) até você despejar no Fosso de sedimentos.' },
  { id: 'kit_medico', nome: 'Kit médico', estacao: 'expedicao', custo: { agua: 1, cabo: 2, sucata: 1 }, produz: { kit_medico: 1 }, tempo: 5, descricao: 'Curativos e estimulante: +40 de saúde.' },
  { id: 'sinalizador', nome: 'Sinalizador (×3)', estacao: 'expedicao', custo: { sucata: 2, cabo: 1, cristal: 1 }, produz: { sinalizador: 3 }, tempo: 5, descricao: 'Luz de arremesso que queima por 60 s. Ilumina cavernas e espanta o escuro.' },
  { id: 'bolsa_termica', nome: 'Bolsa térmica', estacao: 'expedicao', custo: { placa: 1, fiacao: 1, hidrogenio: 1 }, produz: { bolsa_termica: 1 }, tempo: 5, descricao: 'Reação química que aquece o traje por 2 minutos (contra a hipotermia).' },
  { id: 'bota_abafadora', nome: 'Bota Abafadora', estacao: 'expedicao', custo: { timpano: 1, placa: 2, fiacao: 1 }, produz: { bota_abafadora: 1 }, tempo: 10, unica: true, descricao: 'Couro e tímpano de uma Minhoca da Morte sobre a bota do traje: passos quase sem barulho em Cinza. Só com o tímpano de uma minhoca abatida. Vista no personagem [Tab].' },
  { id: 'racao', nome: 'Ração de campanha (×2)', estacao: 'expedicao', custo: { fruta: 1, agua: 1 }, produz: { racao: 2 }, tempo: 4, descricao: 'Fruto de Vesper desidratado e embalado. Coma com [F].' },

  // ── Fabricador Avançado ───────────────────────────────────────────
  { id: 'rede', nome: 'Rede de captura', estacao: 'avancado', custo: { liga: 2, fiacao: 3, placa: 2 }, produz: { rede: 1 }, tempo: 10, unica: true, bloqueada: true, descricao: 'Captura meteoros de qualquer tamanho (inclusive cristalinos) com segurança.' },
  { id: 'traje', nome: 'Traje reforçado', estacao: 'avancado', custo: { liga: 3, placa: 4, bateria: 1 }, produz: { traje: 1 }, tempo: 14, unica: true, bloqueada: true, descricao: 'O₂ do traje 60 → 150 s e isolamento térmico.' },
  { id: 'propulsores', nome: 'Propulsores melhorados', estacao: 'avancado', custo: { liga: 2, bateria: 2, fiacao: 2 }, produz: { propulsores: 1 }, tempo: 12, unica: true, bloqueada: true, descricao: 'Jatos 60% mais fortes e mais econômicos.' },
];

export const RECIPE_MAP = Object.fromEntries(RECIPES.map((r) => [r.id, r]));
