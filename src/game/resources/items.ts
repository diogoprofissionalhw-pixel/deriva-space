/** Catálogo de itens. Ferramentas/equipamentos são itens com quantidade 1. */
export type ItemCategory = 'sucata' | 'meteoro' | 'processado' | 'ferramenta' | 'especial';

export interface ItemDef {
  id: string;
  nome: string;
  cor: string;
  categoria: ItemCategory;
  descricao: string;
}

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
  I('fruta', 'Fruto luminoso', '#4dffd2', 'especial', 'Fruto de Vesper. Comestível [F].'),
  I('fragmento_anel', 'Fragmento do Anel', '#f2f2ff', 'especial', 'Um pedaço de algo que não deveria existir.'),
  // sobrevivência fora da nave (Bancada de Expedição): na mão, clique para usar
  I('tanque_o2', 'Tanque de O₂ básico', '#7fd4ff', 'especial', '+60 s de ar no traje. Clique com ele na mão; é usado sozinho quando o ar acaba.'),
  I('kit_medico', 'Kit médico', '#ff6b7a', 'especial', 'Recupera 40 de saúde. Clique com ele na mão.'),
  I('sinalizador', 'Sinalizador', '#ff8a3d', 'especial', 'Arremessa uma luz que queima por 60 s. Ótimo para cavernas. Clique com ele na mão.'),
  I('bolsa_termica', 'Bolsa térmica', '#ffb020', 'especial', 'Mantém o corpo aquecido por 2 minutos no frio. Clique com ela na mão.'),
  // das Minhocas da Morte de Cinza
  // escavação: terra solta tirada do chão dos planetas
  I('sedimento', 'Sedimento', '#8a6d4f', 'especial', 'Terra e pedrisco tirados do chão com a picareta ou o sugador. Pesa no bolso: até 20 só com a picareta, 60 no tanque do Sugador de solo. Descarregue no Silo de sedimentos da nave [E] e, no espaço, jogue tudo para fora pelo botão do silo.'),
  I('timpano', 'Tímpano de Minhoca', '#c49058', 'especial', 'A membrana com que a Minhoca da Morte ouve os passos. Só sai de uma minhoca abatida. Vira a Bota Abafadora na Bancada de Expedição.'),
  I('bota_abafadora', 'Bota Abafadora', '#7a6a5a', 'especial', 'Equipamento (pés): sola com almofadas de tímpano. Passos 70% mais silenciosos e pulos bem mais abafados — as minhocas quase não ouvem. Vista no personagem [Tab].'),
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
  I('gancho', 'Lançador de gancho', '#00e5ff', 'ferramenta', 'Dispara uma garra magnética presa a um cabo: puxa sucata e meteoros pequenos até a plataforma.'),
  I('scanner', 'Scanner de fragmentos', '#5eead4', 'ferramenta', 'Escaneia destroços para descobrir receitas.'),
  I('laser', 'Laser de corte', '#ff5078', 'ferramenta', 'Minera meteoros. Cuidado com cristais.'),
  I('picareta', 'Picareta de expedição', '#ffa94d', 'ferramenta', 'Bico de aço para cavar o chão dos planetas [clique]. Cada golpe abre um buraco e solta sedimento (cabem 20 no bolso).'),
  I('sugador', 'Sugador de solo', '#ffb020', 'ferramenta', 'Suga o chão dos planetas e abre buracos rápido [segure o clique]. O tanque guarda até 60 de sedimento: descarregue no Silo de sedimentos da nave.'),
  I('rede', 'Rede de captura', '#a78bfa', 'ferramenta', 'Captura meteoros de qualquer tamanho com segurança.'),
  I('cabo_longo', 'Cabo de ancoragem longo', '#ffb347', 'ferramenta', 'Cabo de 55 m.'),
  I('traje', 'Traje reforçado', '#9ef0ff', 'ferramenta', 'Tanque de O₂ maior e isolamento térmico.'),
  I('propulsores', 'Propulsores melhorados', '#ffd23f', 'ferramenta', 'Jatos mais fortes e econômicos.'),
].map((d) => [d.id, d]));

export const itemName = (id: string) => ITEMS[id]?.nome ?? id;
