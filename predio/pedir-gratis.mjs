// O orquestrador pede à central que rode uma tarefa de texto num modelo gratuito:
//   node predio/pedir-gratis.mjs relator-bugs qa/desempenho/2026-12-15.md
// Vão só o nome do agente e os caminhos. Quem lê o material, chama o modelo e grava é a central:
// as chaves não passam por aqui.
const [agente, ...arquivos] = process.argv.slice(2);
const { PREDIO_CENTRAL: central, PREDIO_SEGREDO: segredo } = process.env;

async function pedir() {
  if (!agente) return 'USE O AGENTE: diga qual agente.';
  if (!central || !segredo) return 'USE O AGENTE: esta sessão não é uma tarefa da central.';
  try {
    const resposta = await fetch(`${central}/api/gratis`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-predio-pedido': segredo },
      body: JSON.stringify({ agente, arquivos }),
    });
    const r = await resposta.json();
    if (!resposta.ok) return `USE O AGENTE: a central recusou o pedido (HTTP ${resposta.status}).`;
    if (!r.feito) return `USE O AGENTE: ${r.motivo}`;
    return `FEITO por ${r.modelo}. ${r.resumo}\nArquivos:\n${r.arquivos.map((a) => `- ${a}`).join('\n')}`;
  } catch {
    return 'USE O AGENTE: não consegui falar com a central.';
  }
}

console.log(await pedir());
