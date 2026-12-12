// Lista de agentes do projeto, lida de .claude/agents/*.md.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

// agente → [área, pasta onde os resultados dele ficam]
const CONHECIDOS = {
  orquestrador: ['direcao', null],
  'diretor-marketing': ['marketing', 'marketing'],
  roteirista: ['marketing', 'marketing/roteiros'],
  'analista-skills-video': ['marketing', 'marketing'],
  'captador-cenas': ['marketing', 'marketing/cenas'],
  'produtor-video': ['marketing', 'marketing/videos'],
  'revisor-conteudo': ['marketing', 'marketing/revisoes'],
  'publicador-instagram': ['marketing', 'marketing/posts'],
  'gestor-comunidade': ['marketing', 'marketing/comunidade'],
  'analista-metricas': ['marketing', 'marketing'],
  'lider-qa': ['qa', 'qa'],
  'testador-jogabilidade': ['qa', 'qa/jogabilidade'],
  'analista-codigo-console': ['qa', 'qa/codigo-console'],
  'testador-visual-3d': ['qa', 'qa/visual'],
  'testador-desempenho': ['qa', 'qa/desempenho'],
  'testador-equilibrio': ['qa', 'qa/equilibrio'],
  'testador-save-compatibilidade': ['qa', 'qa/save-compatibilidade'],
  'relator-bugs': ['qa', 'qa/bugs'],
  'corretor-bugs': ['qa', 'qa/bugs'],
};

export function lerAgentes(raiz) {
  const pasta = path.join(raiz, '.claude', 'agents');
  return readdirSync(pasta).filter((f) => f.endsWith('.md')).map((f) => {
    const texto = readFileSync(path.join(pasta, f), 'utf8');
    const nome = /^name:\s*(.+)$/m.exec(texto)?.[1].trim() ?? f.slice(0, -3);
    const descricao = /^description:\s*(.+)$/m.exec(texto)?.[1].trim() ?? '';
    const [area, saida] = CONHECIDOS[nome] ?? ['outros', null];
    return { nome, area, saida, descricao };
  }).sort((a, b) => Object.keys(CONHECIDOS).indexOf(a.nome) - Object.keys(CONHECIDOS).indexOf(b.nome));
}

/** Arquivos mais recentes da pasta de resultados de um agente. */
export function arquivosDaPasta(raiz, saida, limite = 15) {
  if (!saida) return [];
  const achados = [];
  const andar = (rel, nivel) => {
    let itens = [];
    try { itens = readdirSync(path.join(raiz, rel), { withFileTypes: true }); } catch { return; }
    for (const i of itens) {
      const filho = `${rel}/${i.name}`;
      if (i.isDirectory()) { if (nivel < 1 && !['prints', 'tmp', 'scripts'].includes(i.name)) andar(filho, nivel + 1); }
      else if (i.name !== '.gitkeep') {
        try { achados.push({ arquivo: filho, t: statSync(path.join(raiz, filho)).mtimeMs }); } catch { /* sumiu */ }
      }
    }
  };
  andar(saida, 0);
  return achados.sort((a, b) => b.t - a.t).slice(0, limite);
}
