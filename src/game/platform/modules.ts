import type { Bag } from '../resources/Inventory';

export type ModuleId =
  | 'estrutura' | 'rede' | 'fosso' | 'bau' | 'capsula' | 'fabricador' | 'painel_solar' | 'gerador' | 'coletor_h' | 'tanque_algas'
  | 'acumulador' | 'dormitorio' | 'estufa' | 'oficina' | 'fabricador_av' | 'fusao' | 'expedicao' | 'motor_ion' | 'leme' | 'propulsor';

export interface ModuleDef {
  id: ModuleId;
  nome: string;
  descricao: string;
  cor: number;
  /** Cor da emissão (luzes/faixas). */
  brilho: number;
  custo: Bag;
  /** Por segundo, com o módulo operando. Positivo produz, negativo consome. */
  energia?: number;
  oxigenio?: number;
  comida?: number;
  /** Recursos de inventário consumidos/produzidos por segundo. */
  consomeItem?: Bag;
  produzItem?: Bag;
  armazenaEnergia?: number;
  hp: number;
  /** Receita precisa ser desbloqueada (scanner) antes de construir. */
  bloqueado?: boolean;
  unico?: boolean;
  interativo?: boolean;
}

export const MODULES: Record<ModuleId, ModuleDef> = {
  estrutura: { id: 'estrutura', nome: 'Placa estrutural', descricao: 'Expande a plataforma para os lados (encaixa na borda de outra placa).', cor: 0x5a6470, brilho: 0x00e5ff, custo: { placa: 2 }, hp: 80 },
  rede: { id: 'rede', nome: 'Rede coletora', descricao: 'Placa de rede para a borda. Sua gravidade puxa a sucata que passa por cima ou por baixo; recolha com [E].', cor: 0x8a7a5a, brilho: 0x3cff9e, custo: { placa: 1, cabo: 3, sucata: 2 }, hp: 50, interativo: true },
  bau: { id: 'bau', nome: 'Mini baú espacial', descricao: 'Guarda 20 pilhas de itens (duas linhas da barra), até 99 de cada. [E] para abrir.', cor: 0x4a5563, brilho: 0xffb020, custo: { sucata: 5, placa: 1 }, hp: 60, interativo: true },
  fosso: { id: 'fosso', nome: 'Fosso de sedimentos', descricao: 'Mini fosso quadrado no piso, abaixo do convés (encaixa do lado de uma placa). Aperte [E] em cima dele para despejar o tanque do Sugador de solo (cabe 200). No espaço, puxe a alavanca: o fundo abre e os sedimentos caem no vácuo.', cor: 0x6c7682, brilho: 0xffb020, custo: { placa: 4, sucata: 6, fiacao: 1 }, hp: 80, interativo: true },
  capsula: { id: 'capsula', nome: 'Cápsula de emergência', descricao: 'Onde você acordou e a central de energia da plataforma: guarda 60 de energia. A energia dos painéis e geradores chega suja pelos fios e só fica limpa (e pode ser usada pelas máquinas) depois de passar por ela.', cor: 0xd8dde3, brilho: 0xffb020, custo: {}, energia: 0.6, oxigenio: 0.35, armazenaEnergia: 60, hp: 200, unico: true },
  fabricador: { id: 'fabricador', nome: 'Fabricador Básico', descricao: 'Bancada de fabricação com sucata. [E] para usar.', cor: 0xe4e7ea, brilho: 0x2fd4be, custo: { sucata: 8, cabo: 3 }, energia: -0.2, hp: 80, interativo: true },
  painel_solar: { id: 'painel_solar', nome: 'Painel solar', descricao: '+1,5 energia/s.', cor: 0x1e3a8a, brilho: 0x4d7cff, custo: { painel: 1, placa: 1, fiacao: 1 }, energia: 1.5, hp: 30 },
  gerador: { id: 'gerador', nome: 'Gerador de energia', descricao: 'Queima hidrogênio: +5 energia/s. Derrete meteoros de gelo próximos.', cor: 0x6b2f1a, brilho: 0xff7a1a, custo: { placa: 4, fiacao: 3, bateria: 1 }, energia: 5, consomeItem: { hidrogenio: 0.08 }, hp: 90 },
  coletor_h: { id: 'coletor_h', nome: 'Coletor de hidrogênio', descricao: 'Filtra hidrogênio do vento solar.', cor: 0x5b2a5e, brilho: 0xffb3f0, custo: { placa: 3, fiacao: 2, painel: 1 }, energia: -0.6, produzItem: { hidrogenio: 0.05 }, hp: 50 },
  tanque_algas: { id: 'tanque_algas', nome: 'Tanque de algas', descricao: 'Algas produzem oxigênio e um pouco de comida. Consome água.', cor: 0x14532d, brilho: 0x3cff9e, custo: { placa: 3, fiacao: 1, gelo: 3 }, energia: -0.5, oxigenio: 0.6, comida: 0.03, consomeItem: { agua: 0.02 }, hp: 50 },
  acumulador: { id: 'acumulador', nome: 'Acumulador', descricao: '+150 de armazenamento de energia.', cor: 0x134e4a, brilho: 0x5effc8, custo: { placa: 2, bateria: 2 }, armazenaEnergia: 150, hp: 60 },
  dormitorio: { id: 'dormitorio', nome: 'Dormitório', descricao: 'Ponto de renascimento. Regenera saúde quando você está perto.', cor: 0x3b2f5e, brilho: 0xc084fc, custo: { placa: 6, fiacao: 2, racao: 1 }, energia: -0.3, hp: 70 },
  estufa: { id: 'estufa', nome: 'Estufa', descricao: 'Cultivo sob luz artificial. Bastante comida.', cor: 0x1f5130, brilho: 0xb8ff5e, custo: { placa: 4, painel: 1, agua: 3 }, energia: -1, comida: 0.12, oxigenio: 0.1, consomeItem: { agua: 0.03 }, hp: 50, bloqueado: true },
  oficina: { id: 'oficina', nome: 'Oficina', descricao: 'Fabricação 40% mais rápida e reparo automático de módulos.', cor: 0x4a3b1f, brilho: 0xffd23f, custo: { placa: 6, fiacao: 4, liga: 2 }, energia: -0.8, hp: 80, bloqueado: true },
  fabricador_av: { id: 'fabricador_av', nome: 'Fabricador Avançado', descricao: 'Fabrica equipamentos e módulos complexos. [E] para usar.', cor: 0x2a1f4a, brilho: 0xa78bfa, custo: { placa: 6, fiacao: 4, bateria: 2, liga: 2 }, energia: -1.2, hp: 90, bloqueado: true, interativo: true },
  fusao: { id: 'fusao', nome: 'Estação de Fusão', descricao: 'Funde minérios de meteoro em ligas. [E] para usar.', cor: 0x5a1f1f, brilho: 0xff4040, custo: { placa: 5, fiacao: 3, ferro: 6, cristal: 1 }, energia: -1.5, hp: 90, bloqueado: true, interativo: true },
  expedicao: { id: 'expedicao', nome: 'Bancada de Expedição', descricao: 'Equipamento para sobreviver fora da nave: tanques de O₂, adaga, kit médico, sinalizadores e bolsas térmicas. [E] para usar.', cor: 0x2e4a3a, brilho: 0x7fd4ff, custo: { placa: 5, fiacao: 3, bateria: 1, sucata: 6 }, energia: -0.4, hp: 80, interativo: true },
  leme: { id: 'leme', nome: 'Leme de navegação', descricao: 'Assuma o leme [E] para pilotar a plataforma. [R] liga a navegação automática: ela segue em frente sozinha. Precisa de propulsores.', cor: 0x2c3e50, brilho: 0x00e5ff, custo: { placa: 4, fiacao: 3, painel: 1 }, hp: 70, unico: true, interativo: true },
  propulsor: { id: 'propulsor', nome: 'Propulsor', descricao: 'Empurra a plataforma. Precisa de um fio de energia. Quanto mais propulsores ligados, mais rápida ela fica. Gasta energia ao acelerar.', cor: 0x4a4f57, brilho: 0xff8a1a, custo: { placa: 3, fiacao: 2, sucata: 4 }, hp: 60 },
  motor_ion: { id: 'motor_ion', nome: 'Motor de ionização', descricao: 'Permite navegar a plataforma entre regiões do Cinturão.', cor: 0x1f2f5a, brilho: 0x7ae0ff, custo: { placa: 8, nucleo_ion: 1, supercondutor: 2, liga: 4 }, energia: -2, hp: 120, bloqueado: true, unico: true },
};

/** Ordem exibida no menu de construção. */
export const BUILD_ORDER: ModuleId[] = ['estrutura', 'rede', 'fosso', 'bau', 'leme', 'propulsor', 'painel_solar', 'tanque_algas', 'coletor_h', 'gerador', 'acumulador', 'dormitorio', 'expedicao', 'estufa', 'fusao', 'fabricador_av', 'oficina', 'motor_ion', 'fabricador'];
