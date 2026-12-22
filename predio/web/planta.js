// A planta do escritório: um andar só, medidas em metros. x cresce para a direita, z para a frente
// (para a câmera). Sem three.js: o 3D, a navegação e a prévia em SVG leem daqui.

export const PISO = { x0: -35, x1: 35, z0: -12, z1: 16 };
export const CORREDOR = { x0: -33, x1: 33, z0: -2, z1: 2 };
export const PAREDE = { altura: 1.05, espessura: 0.16 };
export const PORTA = 1.5;

// sala de cada agente, na ordem em que aparecem (fileira de cima: porta ao sul; de baixo: porta ao norte)
const CIMA = { z0: -8, z1: -2, porta: 'sul' };
const BAIXO = { z0: 2, z1: 8, porta: 'norte' };
const sala = (id, area, x0, fileira, extra = {}) => ({ id, area, x0, x1: x0 + 6, ...fileira, ...extra });

export const SALAS = [
  sala('diretor-marketing', 'marketing', -33, CIMA),
  sala('analista-skills-video', 'marketing', -27, CIMA),
  sala('roteirista', 'marketing', -21, CIMA),
  sala('captador-cenas', 'marketing', -15, CIMA),
  sala('produtor-video', 'marketing', -9, CIMA),
  sala('analista-metricas', 'marketing', -33, BAIXO),
  sala('gestor-comunidade', 'marketing', -27, BAIXO),
  sala('publicador-instagram', 'marketing', -21, BAIXO),
  sala('revisor-conteudo', 'marketing', -15, BAIXO),
  sala('orquestrador', 'direcao', -3, { z0: -10, z1: -2, porta: 'sul' }),
  sala('lider-qa', 'qa', 3, CIMA),
  sala('testador-jogabilidade', 'qa', 9, CIMA),
  sala('analista-codigo-console', 'qa', 15, CIMA),
  sala('testador-visual-3d', 'qa', 21, CIMA),
  sala('testador-desempenho', 'qa', 27, CIMA),
  sala('testador-equilibrio', 'qa', 9, BAIXO),
  sala('testador-save-compatibilidade', 'qa', 15, BAIXO),
  sala('relator-bugs', 'qa', 21, BAIXO),
  sala('corretor-bugs', 'qa', 27, BAIXO),
];

export const DONO = { id: 'dono', x0: -9, x1: -3, z0: 2, z1: 10, porta: 'norte', portaX: -7.6 };
export const HALL = { id: 'hall', x0: -3, x1: 3, z0: 2, z1: 14, aberto: 'norte', entrada: 'sul' };
export const REUNIAO = { id: 'reuniao', x0: 3, x1: 9, z0: 2, z1: 14, porta: 'norte', portaX: 4.6 };

/** Onde fica a porta de uma sala de agente (x do meio do vão e z da parede). */
export function portaDe(s) {
  if (s.portaX !== undefined) return { x: s.portaX, z: s.porta === 'sul' ? s.z1 : s.z0 };
  // na fileira de baixo a porta fica à esquerda, para a mesa caber junto da parede do fundo
  const x = s.porta === 'sul' ? (s.x0 + s.x1) / 2 : s.x0 + 1.3;
  return { x, z: s.porta === 'sul' ? s.z1 : s.z0 };
}

export const CORES = {
  marketing: { piso: '#f3d6e1', borda: '#c2487c', faixa: '#a2327c' },
  qa: { piso: '#d3e4f3', borda: '#2f7fc1', faixa: '#1a6aa0' },
  direcao: { piso: '#f4e4b8', borda: '#c99a1e', faixa: '#8a6a10' },
  dono: { piso: '#d6ecd9', borda: '#2f8a52', faixa: '#2f7a46' },
  reuniao: { piso: '#f6dfcb', borda: '#c4692a', faixa: '#b8571f' },
  hall: { piso: '#ebe6dc', borda: '#8a8270', faixa: '#5b5446' },
  corredor: '#d9c7a6',
  parede: '#f6f2ea',
};

export const ESTADO_COR = {
  trabalhando: '#3fcf6e', passando: '#2fb3a0', parado: '#9aa3b5', esperando: '#f5a623', erro: '#e5483f',
};
