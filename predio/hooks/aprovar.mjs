// Hook PermissionRequest só das tarefas da central: manda o pedido à mesa e espera o dono.
// Qualquer falha nega.
import { readFileSync } from 'node:fs';

const PRAZO = 31 * 60_000;

function responder(behavior, message) {
  process.stdout.write(JSON.stringify({
    hookSpecificOutput: { hookEventName: 'PermissionRequest', decision: behavior === 'allow' ? { behavior } : { behavior: 'deny', message } },
  }));
}

try {
  const { PREDIO_CENTRAL: central, PREDIO_SEGREDO: segredo } = process.env;
  if (!central || !segredo) throw new Error('sem central');
  const dados = JSON.parse(readFileSync(0, 'utf8'));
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
