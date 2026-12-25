import type { Bag } from '../resources/Inventory';
import { alisiaHospedada } from '../resources/alisiaPack';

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

export const RECIPES: Recipe[] = ([
  // ── Fabricador Básico (só sucata) ─────────────────────────────────
  { id: 'placa', nome: 'Placa de metal', estacao: 'basico', custo: { sucata: 2 }, produz: { placa: 1 }, tempo: 2, descricao: 'Estrutura básica para módulos.' },
  { id: 'fiacao', nome: 'Fiação', estacao: 'basico', custo: { cabo: 2 }, produz: { fiacao: 1 }, tempo: 2, descricao: 'Cabos trançados.' },
  { id: 'agua', nome: 'Derreter gelo', estacao: 'basico', custo: { gelo: 1 }, produz: { agua: 2 }, tempo: 2, descricao: 'Gelo → água.' },
  { id: 'scanner', nome: 'Scanner de fragmentos', estacao: 'basico', custo: { placa: 2, fiacao: 2, painel: 1 }, produz: { scanner: 1 }, tempo: 8, unica: true, descricao: 'Escaneia destroços de naves para desbloquear receitas.' },
  { id: 'bateria', nome: 'Bateria', estacao: 'basico', custo: { cristal: 1, fiacao: 1 }, produz: { bateria: 1 }, tempo: 5, descricao: 'Célula de cristal de energia.' },
  { id: 'laser', nome: 'Laser de corte', estacao: 'basico', custo: { placa: 3, fiacao: 3, painel: 1 }, produz: { laser: 1 }, tempo: 10, unica: true, descricao: 'Minera meteoros à distância. Consome energia da plataforma.' },
  { id: 'picareta', nome: 'Picareta de expedição', estacao: 'basico', custo: { placa: 2, sucata: 3 }, produz: { picareta: 1 }, tempo: 6, unica: true, descricao: 'Cava o chão dos planetas: cada golpe abre um buraco.' },
  { id: 'cabo_longo', nome: 'Cabo de ancoragem longo', estacao: 'basico', custo: { fiacao: 4, placa: 1 }, produz: { cabo_longo: 1 }, tempo: 6, unica: true, descricao: 'Alcance do cabo: 28 m → 55 m.' },
  { id: 'placa_viga', nome: 'Placa de viga e pedra', estacao: 'basico', custo: { madeira: 3, pedra: 2 }, produz: { placa: 1 }, tempo: 4, descricao: 'Madeira de âmbar prensada com pedra de Alísia: vale por uma placa de metal.' },
  { id: 'racao_seiva', nome: 'Ração de seiva', estacao: 'basico', custo: { madeira: 2, agua: 1 }, produz: { racao: 1 }, tempo: 4, descricao: 'A seiva da madeira de Alísia, cozida: comida para a viagem.' },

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
  { id: 'bomba', nome: 'Bomba de pedra (×2)', estacao: 'expedicao', custo: { pedra: 2, madeira: 1, cristal: 1 }, produz: { bomba: 2 }, tempo: 6, descricao: 'Cristal instável preso em pedra e madeira de Alísia. Explode ao bater: é o que acorda (e fere) o titã.' },
  { id: 'bolsa_termica', nome: 'Bolsa térmica', estacao: 'expedicao', custo: { placa: 1, fiacao: 1, hidrogenio: 1 }, produz: { bolsa_termica: 1 }, tempo: 5, descricao: 'Reação química que aquece o traje por 2 minutos (contra a hipotermia).' },
  { id: 'bota_abafadora', nome: 'Bota Abafadora', estacao: 'expedicao', custo: { timpano: 1, placa: 2, fiacao: 1 }, produz: { bota_abafadora: 1 }, tempo: 10, unica: true, descricao: 'Couro e tímpano de uma Minhoca da Morte sobre a bota do traje: passos quase sem barulho em Cinza. Só com o tímpano de uma minhoca abatida. Vista no personagem [Tab].' },
  // armas
  { id: 'espada', nome: 'Lâmina de plasma', estacao: 'expedicao', custo: { liga: 3, cristal: 2, supercondutor: 1, fiacao: 1 }, produz: { espada: 1 }, tempo: 12, unica: true, descricao: 'Espada longa com canal de plasma: dano 40 e alcance maior que a adaga.' },
  { id: 'lanca', nome: 'Lança de valva', estacao: 'expedicao', custo: { valva: 3, liga: 2, cristal: 1 }, produz: { lanca: 1 }, tempo: 12, unica: true, descricao: 'Ponta de valva do Escaravelho-Núcleo de Vesper: dano 34 e o maior alcance.' },
  { id: 'machado', nome: 'Machado do Ermitão', estacao: 'expedicao', custo: { concha_ermitao: 2, liga: 2, supercondutor: 1 }, produz: { machado: 1 }, tempo: 15, unica: true, descricao: 'Lâmina da concha do chefe de Hydra: lento, dano 62 por golpe.' },
  // cilindros de O₂ das costas
  { id: 'tanque_o2_reforcado', nome: 'Cilindro de O₂ reforçado', estacao: 'expedicao', custo: { liga: 2, placa: 2, agua: 4, fiacao: 1 }, produz: { tanque_o2_reforcado: 1 }, tempo: 10, unica: true, descricao: 'Vai nas costas: o traje guarda 150 s de ar fora da película (em vez de 60).' },
  { id: 'tanque_o2_criogenico', nome: 'Cilindro de O₂ criogênico', estacao: 'expedicao', custo: { gelo: 6, supercondutor: 1, liga: 2, bateria: 1 }, produz: { tanque_o2_criogenico: 1 }, tempo: 14, unica: true, descricao: 'Oxigênio líquido do gelo de Hydra: o traje guarda 300 s de ar.' },
  // armaduras (Liga: material do espaço; Valva: Vesper; Ermitão: chefe de Hydra)
  { id: 'capacete_liga', nome: 'Capacete de Liga', estacao: 'expedicao', custo: { liga: 2, placa: 1 }, produz: { capacete_liga: 1 }, tempo: 8, unica: true, descricao: 'Armadura de ferro-níquel para a cabeça.' },
  { id: 'peitoral_liga', nome: 'Peitoral de Liga', estacao: 'expedicao', custo: { liga: 4, placa: 2, fiacao: 1 }, produz: { peitoral_liga: 1 }, tempo: 10, unica: true, descricao: 'Placa do peito e ombreiras de ferro-níquel.' },
  { id: 'pernas_liga', nome: 'Coxais de Liga', estacao: 'expedicao', custo: { liga: 3, placa: 1 }, produz: { pernas_liga: 1 }, tempo: 9, unica: true, descricao: 'Coxais e joelheiras de ferro-níquel.' },
  { id: 'botas_liga', nome: 'Grevas de Liga', estacao: 'expedicao', custo: { liga: 2, placa: 1 }, produz: { botas_liga: 1 }, tempo: 8, unica: true, descricao: 'Grevas e biqueiras de ferro-níquel.' },
  { id: 'capacete_valva', nome: 'Capacete de Valva', estacao: 'expedicao', custo: { valva: 2, liga: 1 }, produz: { capacete_valva: 1 }, tempo: 9, unica: true, descricao: 'Escamas da carapaça do Escaravelho-Núcleo de Vesper.' },
  { id: 'peitoral_valva', nome: 'Peitoral de Valva', estacao: 'expedicao', custo: { valva: 4, liga: 2, fiacao: 1 }, produz: { peitoral_valva: 1 }, tempo: 12, unica: true, descricao: 'Escamas de valva no peito e nos ombros.' },
  { id: 'pernas_valva', nome: 'Coxais de Valva', estacao: 'expedicao', custo: { valva: 3, liga: 1 }, produz: { pernas_valva: 1 }, tempo: 10, unica: true, descricao: 'Coxais de valva.' },
  { id: 'botas_valva', nome: 'Grevas de Valva', estacao: 'expedicao', custo: { valva: 2, liga: 1 }, produz: { botas_valva: 1 }, tempo: 9, unica: true, descricao: 'Grevas de valva.' },
  { id: 'capacete_ermitao', nome: 'Capacete do Ermitão', estacao: 'expedicao', custo: { concha_ermitao: 1, supercondutor: 1, liga: 1 }, produz: { capacete_ermitao: 1 }, tempo: 10, unica: true, descricao: 'Concha do chefe de Hydra com espinhos.' },
  { id: 'peitoral_ermitao', nome: 'Peitoral do Ermitão', estacao: 'expedicao', custo: { concha_ermitao: 3, supercondutor: 1, liga: 2 }, produz: { peitoral_ermitao: 1 }, tempo: 14, unica: true, descricao: 'A armadura mais forte; isola do frio.' },
  { id: 'pernas_ermitao', nome: 'Coxais do Ermitão', estacao: 'expedicao', custo: { concha_ermitao: 2, liga: 2 }, produz: { pernas_ermitao: 1 }, tempo: 12, unica: true, descricao: 'Coxais da concha do Ermitão.' },
  { id: 'botas_ermitao', nome: 'Grevas do Ermitão', estacao: 'expedicao', custo: { concha_ermitao: 1, liga: 2 }, produz: { botas_ermitao: 1 }, tempo: 10, unica: true, descricao: 'Grevas da concha do Ermitão.' },
  { id: 'racao', nome: 'Ração de campanha (×2)', estacao: 'expedicao', custo: { fruta: 1, agua: 1 }, produz: { racao: 2 }, tempo: 4, descricao: 'Fruto de Vesper desidratado e embalado. Coma com [F].' },

  // ── Fabricador Avançado ───────────────────────────────────────────
  { id: 'rede', nome: 'Rede de captura', estacao: 'avancado', custo: { liga: 2, fiacao: 3, placa: 2 }, produz: { rede: 1 }, tempo: 10, unica: true, bloqueada: true, descricao: 'Captura meteoros de qualquer tamanho (inclusive cristalinos) com segurança.' },
  { id: 'traje', nome: 'Traje reforçado', estacao: 'avancado', custo: { liga: 3, placa: 4, bateria: 1 }, produz: { traje: 1 }, tempo: 14, unica: true, bloqueada: true, descricao: 'O₂ do traje 60 → 150 s e isolamento térmico.' },
  { id: 'propulsores', nome: 'Propulsores melhorados', estacao: 'avancado', custo: { liga: 2, bateria: 2, fiacao: 2 }, produz: { propulsores: 1 }, tempo: 12, unica: true, bloqueada: true, descricao: 'Jatos 60% mais fortes e mais econômicos.' },
] as Recipe[]).filter((r) => alisiaHospedada || !('madeira' in r.custo)); // sem Alísia no ar não há madeira nem pedra

export const RECIPE_MAP = Object.fromEntries(RECIPES.map((r) => [r.id, r]));
