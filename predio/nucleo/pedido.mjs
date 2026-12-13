// Um pedido à mesa do dono, do lado da tarefa: cria na central e espera a resposta.
const PRAZO = 31 * 60_000;

/** `{ decisao: 'allow'|'deny', motivo }`. Lança se a central não responder: quem chama nega. */
export async function pedirNaMesa(pedido, env = process.env) {
  const { PREDIO_CENTRAL: central, PREDIO_SEGREDO: segredo } = env;
  if (!central || !segredo) throw new Error('sem central');
  const cabecalhos = { 'content-type': 'application/json', 'x-predio-pedido': segredo };
  const criado = await fetch(`${central}/api/pedido`, { method: 'POST', headers: cabecalhos, body: JSON.stringify(pedido) });
  if (!criado.ok) throw new Error(`central respondeu ${criado.status}`);
  const { id } = await criado.json();
  const fim = Date.now() + PRAZO;
  let falhas = 0;
  while (Date.now() < fim && falhas < 5) {
    await new Promise((r) => setTimeout(r, 1000));
    try {
      const r = await fetch(`${central}/api/pedido/${id}`, { headers: cabecalhos });
      if (!r.ok) { falhas++; continue; }
      falhas = 0;
      const resposta = await r.json();
      if (resposta.decisao) return resposta;
    } catch { falhas++; }
  }
  return { decisao: 'deny', motivo: falhas ? 'a central parou de responder' : 'sem resposta em 30 minutos' };
}
