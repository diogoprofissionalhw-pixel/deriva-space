// Hook só das tarefas da central: manda o pedido à mesa e espera o dono. Qualquer falha nega.
// PermissionRequest: tudo o que o Claude Code perguntaria.
// PreToolUse: o que o Claude Code não perguntaria, mas é do dono: o orquestrador chamando o
// corretor-bugs e a escrita nos scripts compartilhados (marketing/scripts/ e qa/lib/).
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { protegido } from '../nucleo/automatico.mjs';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

const PRAZO = 31 * 60_000;

let evento = 'PermissionRequest';

function responder(behavior, message) {
  process.stdout.write(JSON.stringify({
    hookSpecificOutput: evento === 'PreToolUse'
      ? { hookEventName: evento, permissionDecision: behavior, permissionDecisionReason: message }
      : { hookEventName: evento, decision: behavior === 'allow' ? { behavior } : { behavior, message } },
  }));
}

try {
  const dados = JSON.parse(readFileSync(0, 'utf8'));
  if (dados.hook_event_name === 'PreToolUse') {
    const arquivo = dados.tool_input?.file_path ?? dados.tool_input?.notebook_path;
    const corretor = dados.agent_type === 'orquestrador' && dados.tool_input?.subagent_type === 'corretor-bugs';
    if (!corretor && !(arquivo && protegido(RAIZ, path.resolve(dados.cwd ?? RAIZ, arquivo)))) process.exit(0);
    evento = 'PreToolUse';
  }
  const { PREDIO_CENTRAL: central, PREDIO_SEGREDO: segredo } = process.env;
  if (!central || !segredo) throw new Error('sem central');
  const cabecalhos = { 'content-type': 'application/json', 'x-predio-pedido': segredo };
  const criado = await fetch(`${central}/api/pedido`, {
    method: 'POST',
    headers: cabecalhos,
    body: JSON.stringify({
      sessao: dados.session_id, agente: dados.agent_type, idAgente: dados.agent_id,
      ferramenta: dados.tool_name, entrada: dados.tool_input,
    }),
  });
  if (!criado.ok) throw new Error(`central respondeu ${criado.status}`);
  const { id } = await criado.json();
  const fim = Date.now() + PRAZO;
  let falhas = 0;
  let resposta;
  while (Date.now() < fim && falhas < 5) {
    await new Promise((r) => setTimeout(r, 1000));
    try {
      const r = await fetch(`${central}/api/pedido/${id}`, { headers: cabecalhos });
      if (!r.ok) { falhas++; continue; }
      falhas = 0;
      resposta = await r.json();
      if (resposta.decisao) break;
    } catch { falhas++; }
  }
  if (resposta?.decisao === 'allow') responder('allow');
  else responder('deny', `O dono não aprovou (${resposta?.motivo ?? 'sem resposta'}). Não tente outro caminho para fazer a mesma coisa: registre o que ficou pendente.`);
} catch (e) {
  responder('deny', `Não foi possível pedir aprovação no prédio (${e.message}). Não faça a ação; registre o que ficou pendente.`);
}
