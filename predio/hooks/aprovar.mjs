// Hook só das tarefas da central: manda o pedido à mesa e espera o dono. Qualquer falha nega.
// PermissionRequest: tudo o que o Claude Code perguntaria.
// PreToolUse: o que o Claude Code não perguntaria, mas é do dono: o orquestrador chamando o
// corretor-bugs e a escrita nos scripts compartilhados (marketing/scripts/ e qa/lib/).
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { protegido } from '../nucleo/automatico.mjs';
import { pedirNaMesa } from '../nucleo/pedido.mjs';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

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
  const resposta = await pedirNaMesa({
    sessao: dados.session_id, agente: dados.agent_type, idAgente: dados.agent_id,
    ferramenta: dados.tool_name, entrada: dados.tool_input,
  });
  if (resposta.decisao === 'allow') responder('allow');
  else responder('deny', `O dono não aprovou (${resposta.motivo ?? 'sem resposta'}). Não tente outro caminho para fazer a mesma coisa: registre o que ficou pendente.`);
} catch (e) {
  responder('deny', `Não foi possível pedir aprovação no prédio (${e.message}). Não faça a ação; registre o que ficou pendente.`);
}
