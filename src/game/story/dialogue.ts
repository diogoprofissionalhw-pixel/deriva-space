import { TOUCH } from '../core/device';
/**
 * Falas da ECO por nível de memória (0 = só avisos de sistema, 5 = ECO
 * lembra quem é e percebe o sinal da Arca Lumen). Cada gatilho tem uma
 * variação por nível; a mais alta disponível é usada.
 */
export type EcoTrigger =
  | 'intro' | 'firstScrap' | 'hookCrafted' | 'firstModule' | 'firstMeteor' | 'meteorThreat' | 'lowO2' | 'death'
  | 'fragmentComplete' | 'showerWarning' | 'showerStart' | 'showerEnd' | 'logFound' | 'moduleLost' | 'advanced' | 'memory'
  | 'tipHook' | 'tipAlgae' | 'tipScanner' | 'coreOre';

export const ECO_LINES: Record<EcoTrigger, string[]> = {
  intro: [
    'ALERTA. ALERTA. CÁPSULA 7 — INTEGRIDADE 41%. PELÍCULA DE OXIGÊNIO: ATIVA. NÃO ULTRAPASSE A PELÍCULA. NÃO SE APROXIME DA BORDA.',
  ],
  firstScrap: [
    'MATERIAL RECUPERADO. MATERIAL RECUPERADO. FABRICADOR: OPERACIONAL.',
    'Sucata. Útil. O fabricador ao lado da cápsula ainda funciona.',
  ],
  hookCrafted: [
    'MATERIAL PUXADO. GANCHO. GANCHO. GAN—',
    'Boa pescaria. A corda alcança uns quarenta metros. Eu... eu me lembro de ter calibrado esses ganchos.',
  ],
  firstModule: [
    'ESTRUTURA ADICIONADA. MASSA DA PLATAFORMA: ALTERADA.',
    'A plataforma está crescendo. Isso é bom. Isso é... conforto? Não sei se tenho essa função.',
    'Mais um módulo, Kael. A Aurora começou assim também: uma placa de cada vez.',
  ],
  firstMeteor: [
    'MINÉRIO DETECTADO NO INVENTÁRIO.',
    'Minério de meteoro. Os fabricadores avançados vão precisar disso.',
    'Ferro, níquel, gelo... os meteoros são o nosso mar, Kael. Precisamos aprender a pescar.',
  ],
  meteorThreat: [
    'OBJETO EM ROTA DE COLISÃO. OBJETO EM ROTA DE COLISÃO.',
    'Meteoro em rota de colisão. Veja o radar — a linha vermelha. Intercepte com o gancho ou o laser.',
  ],
  lowO2: [
    'O₂ CRÍTICO. RETORNE À PELÍCULA. RETORNE. RETORNE.',
    'Kael, você saiu da película de oxigênio! Volte para cima da plataforma.',
  ],
  death: [
    'SINAIS VITAIS: ZERO. PROTOCOLO DE REANIMAÇÃO... SUCESSO.',
    'Eu trouxe você de volta. Não sei quantas vezes ainda consigo fazer isso.',
    'Não faça isso comigo de novo, Kael. Por favor.',
  ],
  fragmentComplete: [
    'PLANTA RECONSTRUÍDA. ARQUIVO SALVO.',
    'O scanner reconstruiu a planta. Os bancos de dados da Aurora estão espalhados nesses destroços... como eu.',
  ],
  showerWarning: [
    'ANOMALIA DE DENSIDADE DETECTADA. CHUVA DE METEOROS ESTIMADA.',
    'Kael, o radar mostra uma frente densa de meteoros se aproximando. Prepare-se — e veja de que lado ela vem.',
    'Chuva de meteoros a caminho. Proteja o que importa. E pegue o que puder: cada pedra é uma oportunidade.',
  ],
  showerStart: [
    'IMPACTOS IMINENTES.',
    'Começou! Intercepte os que estão em rota vermelha no radar!',
  ],
  showerEnd: [
    'DENSIDADE NORMALIZADA.',
    'Passou. Você está bem? A plataforma resistiu. Nós resistimos.',
  ],
  logFound: [
    'ARQUIVO DE ÁUDIO RECUPERADO. REPRODUZINDO.',
    'Uma gravação. Outra voz da Aurora. Vou reproduzir.',
  ],
  moduleLost: [
    'MÓDULO PERDIDO.',
    'Perdemos um módulo. Podemos reconstruir.',
  ],
  advanced: [
    'FABRICAÇÃO AVANÇADA: DISPONÍVEL.',
    'Com o Fabricador Avançado podemos fazer trajes, propulsores... talvez até um motor. Talvez sair daqui.',
  ],
  memory: [
    '[RECUPERAÇÃO DE MEMÓRIA EM ANDAMENTO]',
  ],
  tipHook: [
    'SUGESTÃO: GANCHO. SUCATA.',
    `Dica: mire numa sucata que esteja passando e ${TOUCH ? 'toque em Lançar' : 'clique'} para lançar a corda com gancho. Ela alcança uns 40 metros.`,
  ],
  tipAlgae: [
    'SUPORTE DE VIDA DA CÁPSULA: FALHANDO.',
    'O suporte de vida da cápsula não vai durar. Um tanque de algas produz oxigênio para a película — e precisa de água. Derreta gelo no fabricador.',
  ],
  tipScanner: [
    'DESTROÇOS COM DADOS DETECTADOS.',
    'Aqueles destroços maiores brilhando em verde têm dados de fabricação. Fabrique um scanner [placa, fiação, painel] e escaneie-os.',
  ],
  coreOre: [
    'ASSINATURA ENERGÉTICA ANÔMALA.',
    'Esse minério de núcleo... ele pulsa. Algo lá fora pode sentir isso, Kael. Os registros chamam de Vazios.',
  ],
};

/** Falas especiais ao recuperar cada nível de memória (Ato 1 → gancho do Ato 2). */
export const MEMORY_REVEALS: string[] = [
  '',
  'Memória 1: Eu sou a ECO. Eco-sistema de Contenção Orbital da Cápsula 7. Eu... cuidava de você.',
  'Memória 2: Você se chama Kael Voss. Engenheiro de manutenção do anel C. Você sempre consertava as coisas que ninguém via.',
  'Memória 3: A Aurora tinha quatro mil pessoas. Não detecto nenhuma. Mas encontramos gravações. Alguém pode ter sobrevivido.',
  'Memória 4: O Colapso Silencioso... não houve alarme. Os sistemas simplesmente pararam, todos ao mesmo tempo. Isso não deveria ser possível.',
  'Memória 5: Kael. Há um sinal. Repetindo a cada 47 segundos, vindo do fundo do Cinturão. Identificação: ARCA LUMEN. Para chegar lá precisamos de um motor de ionização.',
];
