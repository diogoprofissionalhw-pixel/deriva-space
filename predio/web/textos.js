export const ESTADOS = {
  trabalhando: 'trabalhando', passando: 'passando tarefa', parado: 'parado', esperando: 'esperando sua aprovação', erro: 'erro',
};
export const STATUS = {
  concluida: 'concluída', reprovada: 'reprovada', aprovacao: 'aguardando aprovação', erro: 'com erro',
};
export const AREAS = { direcao: 'Orquestrador', marketing: 'Marketing', qa: 'QA', visitante: 'Visitantes' };

export const NOMES = {
  voce: 'Você',
  orquestrador: 'Orquestrador',
  'diretor-marketing': 'Diretor de Marketing',
  roteirista: 'Roteirista',
  'analista-skills-video': 'Analista de Vídeo',
  'captador-cenas': 'Captador de Cenas',
  'produtor-video': 'Produtor de Vídeo',
  'revisor-conteudo': 'Revisor de Conteúdo',
  'publicador-instagram': 'Publicador',
  'gestor-comunidade': 'Gestor de Comunidade',
  'analista-metricas': 'Analista de Métricas',
  'lider-qa': 'Líder de QA',
  'testador-jogabilidade': 'Testador de Jogabilidade',
  'analista-codigo-console': 'Analista de Código',
  'testador-visual-3d': 'Testador Visual',
  'testador-desempenho': 'Testador de Desempenho',
  'testador-equilibrio': 'Testador de Equilíbrio',
  'testador-save-compatibilidade': 'Testador de Save',
  'relator-bugs': 'Relator de Bugs',
  'corretor-bugs': 'Corretor de Bugs',
};
export const nomeDe = (id) => NOMES[id] ?? id;

/** Nome curto da placa na porta (o completo aparece ao passar o mouse). */
const CURTOS = {
  'diretor-marketing': 'Diretor', 'analista-skills-video': 'Vídeo', 'captador-cenas': 'Captador', 'produtor-video': 'Produtor',
  'revisor-conteudo': 'Revisor', 'gestor-comunidade': 'Comunidade', 'analista-metricas': 'Métricas', 'lider-qa': 'Líder QA',
  'testador-jogabilidade': 'Jogabilidade', 'analista-codigo-console': 'Código', 'testador-visual-3d': 'Visual 3D',
  'testador-desempenho': 'Desempenho', 'testador-equilibrio': 'Equilíbrio', 'testador-save-compatibilidade': 'Save',
  'relator-bugs': 'Relator', 'corretor-bugs': 'Corretor',
};
export const curtoDe = (id) => CURTOS[id] ?? nomeDe(id);

export function duracao(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  return m < 60 ? `${m}min ${s % 60}s` : `${Math.floor(m / 60)}h ${m % 60}min`;
}
