// Gera eventos falsos para ver o prédio funcionando sem gastar uso:
//   PREDIO_DADOS=predio/dados/simulacao node predio/central.mjs
//   PREDIO_DADOS=predio/dados/simulacao node predio/testes/simular.mjs
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const pasta = process.env.PREDIO_DADOS || path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'dados', 'simulacao');
mkdirSync(pasta, { recursive: true });
const arquivo = path.join(pasta, 'eventos.jsonl');
writeFileSync(arquivo, '');

const emitir = (ev, s, ag, extra = {}) => appendFileSync(arquivo, JSON.stringify({ t: Date.now(), ev, s, ag, aid: ag && ag !== 'orquestrador' && !extra.tarefa ? `a-${ag}` : undefined, ...extra }) + '\n');
const chamar = (ag, desc) => { emitir('PreToolUse', 'principal', 'orquestrador', { f: 'Agent', alvo: ag, desc, d: desc }); emitir('SubagentStart', 'principal', ag); };
const usar = (ag, f, d, extra = {}, s = 'principal') => { emitir('PreToolUse', s, ag, { f, d, ...extra }); emitir('PostToolUse', s, ag, { f, d, ...extra }); };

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
