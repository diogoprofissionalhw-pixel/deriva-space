/** Catálogo de itens. Ferramentas/equipamentos são itens com quantidade 1. */
export type ItemCategory = 'sucata' | 'meteoro' | 'processado' | 'ferramenta' | 'especial';

export interface ItemDef {
  id: string;
  nome: string;
  cor: string;
  categoria: ItemCategory;
  descricao: string;
}

import { VESPER_FRUITS } from './vesperFruits';
import { SET_TOTAL } from './gear';

const I = (id: string, nome: string, cor: string, categoria: ItemCategory, descricao: string): ItemDef => ({ id, nome, cor, categoria, descricao });

export const ITEMS: Record<string, ItemDef> = Object.fromEntries([
  // sucata (recurso inicial e seguro)
  I('sucata', 'Sucata metálica', '#9aa7b4', 'sucata', 'Fragmentos de casco. Base de quase tudo.'),
  I('cabo', 'Cabos', '#ff9f43', 'sucata', 'Cabos elétricos recuperados.'),
  I('painel', 'Painel solar danificado', '#4d7cff', 'sucata', 'Ainda gera alguma energia.'),
  I('racao', 'Ração de emergência', '#ffd166', 'sucata', 'Comida em pacote. Vira estoque de comida da plataforma.'),
  // meteoros
  I('ferro', 'Ferro', '#c9b8a8', 'meteoro', 'Metal de meteoros ferrosos.'),
  I('niquel', 'Níquel', '#9de0b0', 'meteoro', 'Metal resistente para ligas.'),
  I('gelo', 'Gelo', '#a9ecff', 'meteoro', 'Água congelada.'),
  I('hidrogenio', 'Hidrogênio', '#ffb3f0', 'meteoro', 'Combustível do gerador.'),
  I('cristal', 'Cristal de energia', '#7dffea', 'meteoro', 'Armazena energia. Instável.'),
  I('nucleo', 'Minério do Núcleo', '#ff5edb', 'meteoro', 'Minério raro. Atrai os Vazios.'),
  I('valva', 'Fragmento de valva', '#8f7fc4', 'meteoro', 'Placa da carapaça do Escaravelho-Núcleo: leve e duríssima (material de armadura).'),
  I('fragmento_anel', 'Fragmento do Anel', '#f2f2ff', 'especial', 'Um pedaço de algo que não deveria existir.'),
  // do mundo vivo de Alísia
  I('madeira', 'Madeira de âmbar', '#c98a4a', 'meteoro', 'Nó de tronco de Alísia, com seiva acesa correndo nos veios. Solte com a picareta e puxe com o gancho.'),
  I('pedra', 'Pedra rachada', '#a8a498', 'meteoro', 'Rocha de Alísia com luz nas rachaduras. Leve, dura e um pouco explosiva perto de cristais.'),
  I('bomba', 'Bomba de pedra', '#4affe0', 'especial', 'Arremesse com um clique: explode ao bater, solta minérios presos e acorda o que dorme. Cuidado com o próprio pé.'),
  // sobrevivência fora da nave (Bancada de Expedição): na mão, clique para usar
  I('tanque_o2', 'Tanque de O₂ básico', '#7fd4ff', 'especial', '+60 s de ar no traje. Clique com ele na mão; é usado sozinho quando o ar acaba.'),
  I('kit_medico', 'Kit médico', '#ff6b7a', 'especial', 'Recupera 40 de saúde. Clique com ele na mão.'),
  I('sinalizador', 'Sinalizador', '#ff8a3d', 'especial', 'Arremessa uma luz que queima por 60 s. Ótimo para cavernas. Clique com ele na mão.'),
  I('bolsa_termica', 'Bolsa térmica', '#ffb020', 'especial', 'Mantém o corpo aquecido por 2 minutos no frio. Clique com ela na mão.'),
  // das Minhocas da Morte de Cinza
  // escavação: terra solta tirada do chão dos planetas
  I('timpano', 'Tímpano de Minhoca', '#c49058', 'especial', 'A membrana com que a Minhoca da Morte ouve os passos. Só sai de uma minhoca abatida. Vira a Bota Abafadora na Bancada de Expedição.'),
  I('bota_abafadora', 'Bota Abafadora', '#7a6a5a', 'especial', 'Equipamento (pés): sola com almofadas de tímpano. Passos 70% mais silenciosos e pulos bem mais abafados — as minhocas quase não ouvem. Vista no personagem [Tab].'),
  // armaduras (vestidas no personagem [Tab]; ver `gear.ts`) e o que só os chefes dão
  I('concha_ermitao', 'Placa de concha do Ermitão', '#d0603a', 'especial', 'Pedaço da concha do Caranguejo-Ermitão de Hydra. Só nos baús-cofre do HX-2, depois que o guardião cai. A armadura mais forte sai daqui.'),
  ...(['liga', 'valva', 'ermitao'] as const).flatMap((set) => {
    const cor = { liga: '#b8c2cc', valva: '#8a6ad8', ermitao: '#d0603a' }[set];
    const nome = { liga: 'de Liga', valva: 'de Valva', ermitao: 'do Ermitão' }[set];
    const pct = (k: number) => Math.round(SET_TOTAL[set] * k * 100);
    const extra = set === 'ermitao' ? ' O peitoral isola do frio.' : set === 'valva' ? ' Leve: placas da carapaça do Escaravelho-Núcleo de Vesper.' : ' Placas de ferro-níquel com bordas laranja.';
    return [
      I(`capacete_${set}`, `Capacete ${nome}`, cor, 'especial', `Armadura (cabeça): bloqueia ${pct(0.2)}% do dano.${extra} Conjunto completo: +4%. Vista no personagem [Tab].`),
      I(`peitoral_${set}`, `Peitoral ${nome}`, cor, 'especial', `Armadura (peito e ombros): bloqueia ${pct(0.37)}% do dano.${extra} Conjunto completo: +4%. Vista no personagem [Tab].`),
      I(`pernas_${set}`, `Coxais ${nome}`, cor, 'especial', `Armadura (pernas): bloqueia ${pct(0.28)}% do dano.${extra} Conjunto completo: +4%. Vista no personagem [Tab].`),
      I(`botas_${set}`, `Grevas ${nome}`, cor, 'especial', `Armadura (botas): bloqueia ${pct(0.15)}% do dano.${extra} Conjunto completo: +4%. Vista no personagem [Tab].`),
    ];
  }),
  // cilindros de O₂ das costas: mais ar no traje fora da película
  I('tanque_o2_reforcado', 'Cilindro de O₂ reforçado', '#f0a030', 'especial', 'Equipamento (costas): cilindro grande preso na mochila. O traje passa a guardar +90 s de ar (150 s ao todo) fora da película. Vista no personagem [Tab].'),
  I('tanque_o2_criogenico', 'Cilindro de O₂ criogênico', '#5f9fd8', 'especial', 'Equipamento (costas): dois cilindros de oxigênio líquido. O traje passa a guardar +240 s de ar (300 s ao todo). Vista no personagem [Tab].'),
  // processados
  I('placa', 'Placa de metal', '#b8c4d0', 'processado', 'Estrutura básica.'),
  I('fiacao', 'Fiação', '#ffb86b', 'processado', 'Cabos trançados e isolados.'),
  I('agua', 'Água', '#38bdf8', 'processado', 'Para estufas e tanques de algas.'),
  I('bateria', 'Bateria', '#5effc8', 'processado', 'Célula de cristal de energia.'),
  I('liga', 'Liga ferro-níquel', '#e0e6ee', 'processado', 'Fundida na Estação de Fusão.'),
  I('supercondutor', 'Supercondutor', '#c084fc', 'processado', 'Liga + cristal. Tecnologia avançada.'),
  I('nucleo_ion', 'Núcleo iônico', '#ff7ae0', 'processado', 'Coração do motor de ionização.'),
  // ferramentas e equipamentos
  I('martelo', 'Martelo de construção', '#ff8c1a', 'ferramenta', 'Constrói e repara módulos da plataforma.'),
  I('adaga', 'Adaga de expedição', '#5eead4', 'ferramenta', 'Lâmina curta com fio de energia, feita na Bancada de Expedição. Defende você dos bichos dos planetas [clique para golpear].'),
  I('espada', 'Lâmina de plasma', '#5eead4', 'ferramenta', 'Espada longa de liga com um canal de plasma no meio da lâmina. Dano 40 (adaga: 26), alcance maior [clique para golpear].'),
  I('lanca', 'Lança de valva', '#b07aff', 'ferramenta', 'Haste de liga com a ponta feita de valva do Escaravelho-Núcleo. Dano 34 e o maior alcance: acerta antes de o bicho chegar [clique].'),
  I('machado', 'Machado do Ermitão', '#ff8a3a', 'ferramenta', 'Lâmina em meia-lua tirada da concha do Caranguejo-Ermitão. Lento, mas dano 62 por golpe [clique].'),
  I('gancho', 'Lançador de gancho', '#00e5ff', 'ferramenta', 'Dispara uma garra magnética presa a um cabo: puxa sucata e meteoros pequenos até a plataforma.'),
  I('scanner', 'Scanner de fragmentos', '#5eead4', 'ferramenta', 'Escaneia destroços para descobrir receitas.'),
  I('laser', 'Laser de corte', '#ff5078', 'ferramenta', 'Minera meteoros. Cuidado com cristais.'),
  I('picareta', 'Picareta de expedição', '#ffa94d', 'ferramenta', 'Bico de aço para cavar o chão dos planetas [clique]. Cada golpe abre um buraco; a terra fica por ali (para levar terra, use o Sugador de solo).'),
  I('sugador', 'Sugador de solo', '#ffb020', 'ferramenta', 'Suga o chão dos planetas e abre buracos rápido [segure o clique]. A terra fica guardada dentro do tanque da arma (até 60), com a cor do mundo de onde veio: despeje no Fosso de sedimentos da nave [E].'),
  I('rede', 'Rede de captura', '#a78bfa', 'ferramenta', 'Captura meteoros de qualquer tamanho com segurança.'),
  I('cabo_longo', 'Cabo de ancoragem longo', '#ffb347', 'ferramenta', 'Cabo de 55 m.'),
  I('traje', 'Traje reforçado', '#9ef0ff', 'ferramenta', 'Tanque de O₂ maior e isolamento térmico.'),
  I('propulsores', 'Propulsores melhorados', '#ffd23f', 'ferramenta', 'Jatos mais fortes e econômicos.'),
  // frutos de Vesper (Vesper 2.0: 14 frutos; ver `vesperFruits.ts`)
  ...Object.entries(VESPER_FRUITS).map(([id, f]) => I(id, f.nome, f.cor, 'especial', f.descricao)),
].map((d) => [d.id, d]));

export const itemName = (id: string) => ITEMS[id]?.nome ?? id;
