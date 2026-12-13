// Gera eventos falsos para ver o prédio funcionando sem gastar uso:
//   PREDIO_DADOS=predio/dados/simulacao node predio/central.mjs
//   PREDIO_DADOS=predio/dados/simulacao node predio/testes/simular.mjs
import { appendFileSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const pasta = process.env.PREDIO_DADOS || path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'dados', 'simulacao');
mkdirSync(pasta, { recursive: true });
const arquivo = path.join(pasta, 'eventos.jsonl');
writeFileSync(arquivo, '');
rmSync(path.join(pasta, 'historico.json'), { force: true });

const emitir = (ev, s, ag, extra = {}) => appendFileSync(arquivo, JSON.stringify({ t: Date.now(), ev, s, ag, aid: ag && ag !== 'orquestrador' && !extra.tarefa ? `a-${ag}` : undefined, ...extra }) + '\n');
const chamar = (ag, desc) => { emitir('PreToolUse', 'principal', 'orquestrador', { f: 'Agent', alvo: ag, desc, d: desc }); emitir('SubagentStart', 'principal', ag); };
const usar = (ag, f, d, extra = {}, s = 'principal') => { emitir('PreToolUse', s, ag, { f, d, ...extra }); emitir('PostToolUse', s, ag, { f, d, ...extra }); };

// ---------- já entregues, para o mural ----------
const HORA = 3_600_000;
let relogio;
const passado = (ev, s, ag, extra = {}) => emitir(ev, s, ag, { t: (relogio += 90_000), ...extra });
function entregue({ id, horasAtras, pedido, fluxo, etapas, fim, erro, negada }) {
  relogio = Date.now() - horasAtras * HORA;
  const c = { tarefa: id };
  passado('UserPromptSubmit', id, fluxo ? 'orquestrador' : etapas[0][0], { ...c, desc: pedido, pedido });
  for (const [i, [ag, desc, res, arq]] of etapas.entries()) {
    const aid = fluxo ? `${id}-${i}` : undefined;
    if (fluxo) {
      passado('PreToolUse', id, 'orquestrador', { ...c, f: 'Agent', alvo: ag, desc, d: desc });
      passado('SubagentStart', id, ag, { ...c, aid });
    }
    if (arq) passado('PostToolUse', id, ag, { ...c, aid, f: 'Write', d: arq, arq });
    passado('Decisao', id, ag, { ...c, ok: true, auto: true, d: 'git status' });
    if (fluxo) passado('SubagentStop', id, ag, { ...c, aid, texto: res });
  }
  if (negada) passado('Decisao', id, etapas[0][0], { ...c, ok: false, d: negada });
  passado(erro ? 'StopFailure' : 'TarefaFim', id, fluxo ? 'orquestrador' : etapas[0][0], erro ? { ...c, erro } : { ...c, texto: fim });
}
const fecho = (titulo, resumo, problemas, situacao) => `TÍTULO: ${titulo}\nRESUMO: ${resumo}\nPROBLEMAS: ${problemas}\nSITUAÇÃO: ${situacao}`;

entregue({
  id: 'qa-ontem', horasAtras: 30, fluxo: 'qa', pedido: 'Rode o QA do save e do chefe de Hydra.',
  etapas: [['lider-qa', 'Plano de testes', 'Plano pronto, com dois testadores.', 'qa/plano.md'], ['testador-save-compatibilidade', 'Testar save', 'O save abriu certo em todos os casos.'], ['relator-bugs', 'Registrar os achados', 'Nenhum bug novo.']],
  fim: fecho('QA do save', 'O save funciona em todos os casos testados.', 'nenhum', 'concluída'),
});
entregue({
  id: 'post-hydra', horasAtras: 6, fluxo: 'marketing', pedido: 'Faça um post sobre Hydra e revise antes de me mostrar.',
  etapas: [['roteirista', 'Roteiro sobre Hydra', 'Roteiro pronto.', 'marketing/LEIAME.md'], ['revisor-conteudo', 'Revisar o pacote', '**REPROVADO**: o vídeo mostra criaturas, e Hydra não tem.']],
  fim: fecho('post sobre Hydra', 'A revisão reprovou o vídeo porque mostra o que não existe no jogo.', 'O vídeo mostra criaturas em Hydra.', 'reprovada'),
});
entregue({
  id: 'metrica', horasAtras: 3, pedido: 'Registrar as métricas da semana.', etapas: [['analista-metricas']],
  erro: 'o limite de uso foi atingido', negada: 'npm install -D sharp',
});
entregue({
  id: 'video-planetas', horasAtras: 1, fluxo: 'marketing', pedido: 'Quero um vídeo dos três planetas para o Instagram, só com animação.',
  etapas: [['diretor-marketing', 'Tema e briefing', 'Tema definido: os três planetas.'], ['roteirista', 'Roteiro dos planetas', 'Roteiro pronto.'], ['produtor-video', 'Montar o vídeo', 'Vídeo de 20 segundos renderizado.', 'marketing/calendario.md'], ['publicador-instagram', 'Montar o post', 'Post pronto para aprovar.']],
  fim: fecho('vídeo dos planetas', 'O vídeo de 20 segundos e o texto do post estão prontos. Falta só o seu OK.', 'nenhum', 'aguardando sua aprovação'),
});

// ---------- tarefas paradas, para o LIGAR ----------
const parada = (id, agente, pedido, horasAtras, fluxo) => ({ id, agente, pedido, fluxo, origem: 'pedido', sessao: id, status: 'interrompida', criada: Date.now() - (horasAtras + 1) * HORA, parou: Date.now() - horasAtras * HORA });
const paradas = [
  parada('p-video', 'orquestrador', 'Faça um vídeo sobre o Ermitão-Guardião, com cenas do jogo, e pare para eu aprovar.', 2, 'marketing'),
  parada('p-fps', 'testador-desempenho', 'Meça o FPS em Vesper nos três níveis de qualidade.', 5),
  parada('p-roteiro', 'roteirista', 'Escreva três ganchos diferentes para o vídeo do cofre do HX-2.', 26),
];
writeFileSync(path.join(pasta, 'tarefas.json'), JSON.stringify(paradas, null, 1));
relogio = Date.now() - 2 * HORA - 600_000;
passado('UserPromptSubmit', 'p-video', 'orquestrador', { tarefa: 'p-video', desc: paradas[0].pedido });
for (const [aid, ag, desc] of [['v1', 'diretor-marketing', 'Tema e briefing'], ['v2', 'captador-cenas', 'Capturar o chefe de Hydra']]) {
  passado('PreToolUse', 'p-video', 'orquestrador', { tarefa: 'p-video', f: 'Agent', alvo: ag, desc });
  passado('SubagentStart', 'p-video', ag, { tarefa: 'p-video', aid });
  if (aid === 'v1') passado('SubagentStop', 'p-video', ag, { tarefa: 'p-video', aid, texto: 'Briefing pronto.' });
}
passado('PreToolUse', 'p-video', 'captador-cenas', { tarefa: 'p-video', aid: 'v2', f: 'Bash', d: 'node marketing/scripts/capturar.mjs' });
passado('TarefaInterrompida', 'p-video', 'orquestrador', { tarefa: 'p-video' });
for (const t of paradas.slice(1)) {
  relogio = t.parou - 180_000;
  passado('UserPromptSubmit', t.id, t.agente, { tarefa: t.id, desc: t.pedido });
  passado('TarefaInterrompida', t.id, t.agente, { tarefa: t.id });
}

emitir('UserPromptSubmit', 'principal', 'orquestrador', { desc: 'Preparar o vídeo sobre o Ermitão-Guardião e revisar o save' });
chamar('roteirista', 'Roteiro do vídeo do Ermitão-Guardião');
usar('roteirista', 'Write', 'marketing/roteiros/exemplo.md', { arq: 'marketing/roteiros/exemplo.md' });
chamar('testador-save-compatibilidade', 'Testar save e carregamento');
usar('testador-save-compatibilidade', 'Bash', 'node qa/save-compatibilidade/scripts/ida-e-volta.mjs');
chamar('testador-jogabilidade', 'Jogar até o chefe de Hydra');
emitir('PermissionRequest', 'principal', 'testador-jogabilidade', { f: 'Bash', d: 'npx playwright install webkit', aid: 'a-testador-jogabilidade' });
// tarefa autônoma (agendada), numa sessão própria
emitir('UserPromptSubmit', 'auto-1', 'analista-metricas', { tarefa: 'metricas', desc: 'Registrar as métricas da semana' });
usar('analista-metricas', 'Read', 'marketing/metricas.md', { tarefa: 'metricas' }, 'auto-1');
emitir('UserPromptSubmit', 'auto-2', 'revisor-conteudo', { tarefa: 'revisao', desc: 'Revisar o pacote do post' });
emitir('StopFailure', 'auto-2', 'revisor-conteudo', { tarefa: 'revisao', erro: 'rate_limit' });

setTimeout(() => {
  emitir('SubagentStop', 'principal', 'roteirista', { res: 'Roteiro pronto em marketing/roteiros/exemplo.md' });
  chamar('analista-skills-video', 'Escolher o estilo do vídeo');
  usar('analista-skills-video', 'Skill', 'anthropic-skills:motion-neon-glitch');
}, Number(process.env.PREDIO_PASSAGEM_MS) || 8000);
console.log('eventos em', arquivo);
