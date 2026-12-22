// A planta do prédio: três andares iguais de 24 x 17 m, medidas em metros. x cresce para a direita,
// z para a frente (a fachada da entrada), y para cima. Sem three.js: o 3D e a navegação leem daqui.

export const PISO = { x0: -12, x1: 12, z0: -8.5, z1: 8.5 };
export const ALTURA_ANDAR = 3.4;
export const PAREDE = { altura: 1.05, espessura: 0.16 };
export const PORTA = 1.5;
export const CELULA = 4.8;
/** Fileira de trás (porta para a frente), área comum e fileira da frente (porta para trás). */
export const CIMA = { z0: -8.5, z1: -2.5, porta: 'sul' };
export const MEIO = { z0: -2.5, z1: 2.5 };
export const BAIXO = { z0: 2.5, z1: 8.5, porta: 'norte' };

export const ANDARES = [
  { n: 0, nome: 'Térreo', curto: 'Térreo' },
  { n: 1, nome: '1º andar · Marketing', curto: 'Marketing' },
  { n: 2, nome: '2º andar · QA', curto: 'QA' },
];
export const yDoAndar = (n) => n * ALTURA_ANDAR;

const x0 = (i) => PISO.x0 + i * CELULA;
const sala = (id, area, andar, i, fileira, extra = {}) => ({ id, area, andar, x0: x0(i), x1: x0(i + (extra.celulas ?? 1)), ...fileira, ...extra });

// a 4ª célula da fileira da frente é o elevador e a escada, igual nos três andares
export const NUCLEO = { x0: x0(3), x1: x0(4), ...BAIXO };

export const SALAS = [
  sala('orquestrador', 'direcao', 0, 2, CIMA),
  sala('diretor-marketing', 'marketing', 1, 0, CIMA),
  sala('analista-skills-video', 'marketing', 1, 1, CIMA),
  sala('roteirista', 'marketing', 1, 2, CIMA),
  sala('captador-cenas', 'marketing', 1, 3, CIMA),
  sala('produtor-video', 'marketing', 1, 4, CIMA),
  sala('analista-metricas', 'marketing', 1, 0, BAIXO),
  sala('gestor-comunidade', 'marketing', 1, 1, BAIXO),
  sala('publicador-instagram', 'marketing', 1, 2, BAIXO),
  sala('revisor-conteudo', 'marketing', 1, 4, BAIXO),
  sala('lider-qa', 'qa', 2, 0, CIMA),
  sala('testador-jogabilidade', 'qa', 2, 1, CIMA),
  sala('analista-codigo-console', 'qa', 2, 2, CIMA),
  sala('testador-visual-3d', 'qa', 2, 3, CIMA),
  sala('testador-desempenho', 'qa', 2, 4, CIMA),
  sala('testador-equilibrio', 'qa', 2, 0, BAIXO),
  sala('testador-save-compatibilidade', 'qa', 2, 1, BAIXO),
  sala('relator-bugs', 'qa', 2, 2, BAIXO),
  sala('corretor-bugs', 'qa', 2, 4, BAIXO),
];

// térreo
export const DONO = { id: 'dono', andar: 0, x0: x0(0), x1: x0(2), ...CIMA, portaX: x0(2) - 1.1 };
export const REUNIAO = { id: 'reuniao', andar: 0, x0: x0(3), x1: x0(5), ...CIMA, portaX: x0(3) + 1.1 };
export const VISITANTES = { id: 'visitantes', andar: 0, x0: x0(0), x1: x0(2), ...BAIXO, aberta: true };
export const ENTRADA = { id: 'entrada', andar: 0, x0: x0(2), x1: x0(3), ...BAIXO, aberta: true };
export const COPA = { id: 'copa', andar: 0, x0: x0(4), x1: x0(5), ...BAIXO, aberta: true };

/** Onde fica a porta de uma sala (x do meio do vão e z da parede). */
export function portaDe(s) {
  if (s.portaX !== undefined) return { x: s.portaX, z: s.porta === 'sul' ? s.z1 : s.z0 };
  // na fileira da frente a porta fica à esquerda, para a mesa caber junto da parede
  const x = s.porta === 'sul' ? (s.x0 + s.x1) / 2 : s.x0 + 1.3;
  return { x, z: s.porta === 'sul' ? s.z1 : s.z0 };
}

/** Elevador: onde se entra em cada andar (na frente das portas, na área comum). */
export const ELEVADOR = { x: (NUCLEO.x0 + NUCLEO.x1) / 2 - 0.6, z: MEIO.z1 - 0.7 };

export const CORES = {
  marketing: { piso: '#f3d6e1', borda: '#c2487c', faixa: '#a2327c' },
  qa: { piso: '#d3e4f3', borda: '#2f7fc1', faixa: '#1a6aa0' },
  direcao: { piso: '#f4e4b8', borda: '#c99a1e', faixa: '#8a6a10' },
  dono: { piso: '#d6ecd9', borda: '#2f8a52', faixa: '#2f7a46' },
  reuniao: { piso: '#f6dfcb', borda: '#c4692a', faixa: '#b8571f' },
  hall: { piso: '#ebe6dc', borda: '#8a8270', faixa: '#5b5446' },
  parede: '#f6f2ea',
};

export const ESTADO_COR = {
  trabalhando: '#3fcf6e', passando: '#2fb3a0', parado: '#9aa3b5', esperando: '#f5a623', erro: '#e5483f',
};
