// Transforma a entrada de um hook numa linha curta e sem segredos.
import path from 'node:path';

export function mascarar(texto) {
  return String(texto)
    .replace(/\b(sk-[\w-]{8,}|nvapi-[\w-]{8,}|gh[pousr]_\w{10,}|github_pat_\w+|AKIA[0-9A-Z]{12,}|eyJ[\w-]{10,}\.[\w-]+\.[\w-]+)/g, '[segredo]')
    .replace(/((?:api[_-]?key|token|secret|senha|chave|password|authorization)["']?\s*[:=]\s*(?:bearer\s+)?)["']?[^\s"']{6,}/gi, '$1[segredo]')
    .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '[email]');
}

export function curto(texto, n = 140) {
  if (texto === undefined || texto === null) return undefined;
  // mascara antes de cortar, para um segredo não escapar pela metade
  const s = mascarar(texto).replace(/\s+/g, ' ').trim();
  return s.length > n ? s.slice(0, n - 1) + '…' : s;
}

function relativo(arquivo, raiz) {
  const r = path.relative(raiz, arquivo);
  return r && !r.startsWith('..') && !path.isAbsolute(r) ? r.replaceAll('\\', '/') : path.basename(arquivo);
}

export function resumirEvento(dados, env = {}, raiz = process.cwd()) {
  const e = dados.tool_input ?? {};
  const linha = {
    t: Date.now(),
    ev: dados.hook_event_name,
    s: dados.session_id,
    ag: dados.agent_type || undefined,
    aid: dados.agent_id || undefined,
    tarefa: env.PREDIO_TAREFA || undefined,
    orig: env.PREDIO_ORIGEM || undefined,
  };
  if (dados.tool_name) {
    linha.f = dados.tool_name;
    const alvo = e.file_path ?? e.notebook_path;
    if (alvo) linha.d = relativo(alvo, raiz);
    else linha.d = curto(e.command ?? e.pattern ?? e.url ?? e.query ?? e.skill ?? e.description, 160);
    if (dados.tool_name === 'Agent' || dados.tool_name === 'Task') {
      linha.alvo = e.subagent_type;
      linha.desc = curto(e.description, 100);
    }
    if (alvo && /^(Write|Edit|NotebookEdit)$/.test(dados.tool_name)) linha.arq = relativo(alvo, raiz);
  }
  // tarefa da central: ela já anota o pedido (e o texto de retomada não vira nome de tarefa)
  if (dados.prompt && !env.PREDIO_TAREFA) {
    linha.desc = curto(dados.prompt, 160);
    linha.pedido = mascarar(dados.prompt).slice(0, 4000); // o mural mostra o pedido inteiro
  }
  if (dados.last_assistant_message) {
    linha.res = curto(dados.last_assistant_message, 400);
    linha.texto = mascarar(dados.last_assistant_message).slice(0, 4000);
  }
  if (dados.error) linha.erro = curto(dados.error, 200);
  return linha;
}
