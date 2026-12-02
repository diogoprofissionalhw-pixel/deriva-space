/** Gravações deixadas por outros sobreviventes, encontradas na sucata (Ato 1). */
export interface VoiceLog { id: string; autor: string; texto: string }

export const LOGS: VoiceLog[] = [
  { id: 'log1', autor: 'Tenente Ada Reyes', texto: 'Dia 2 após o Colapso. Doze de nós na cápsula de carga. Sem energia, sem resposta da ponte. Se alguém ouvir isso: os geradores pararam ANTES das explosões. Antes.' },
  { id: 'log2', autor: 'Mika Tanaka, técnica', texto: 'Os meteoros de gelo derretem se você chega perto do reator. Aprendi do jeito difícil. Pegue-os longe do calor.' },
  { id: 'log3', autor: 'Dr. Ilya Hollis', texto: 'Os cristais. Não toquem nos cristais com ferramentas de corte. Perdemos o Jonas assim. Use redes. Por favor, usem redes.' },
  { id: 'log4', autor: 'Desconhecido', texto: '...Lumen. A Arca Lumen está chamando. Ela vai nos levar para casa. Todos para a Arca. Todos para a— [estática]' },
  { id: 'log5', autor: 'Tenente Ada Reyes', texto: 'Algo está comendo nossa energia. Não é falha. As baterias se esvaziam quando ELES chegam perto. Sombras sem estrelas atrás. Os outros chamam de Vazios.' },
  { id: 'log6', autor: 'Capitã Irina Varga', texto: 'Aqui é a capitã Varga. Este é um registro oficial. O Colapso não foi um acidente. Repito: não foi um acidente. O comando sabia sobre o Anel. Eu—' },
  { id: 'log7', autor: 'Lira', texto: 'Se você é mais um catador procurando a Arca, desista. Eu fui até a borda. Ninguém volta da Arca Lumen. Ninguém.' },
  { id: 'log8', autor: 'Mika Tanaka, técnica', texto: 'Montei um motor de ionização com peças do Cemitério de Naves. Núcleo iônico, supercondutores. Se você achar meu esquema, termine o que eu comecei.' },
];
