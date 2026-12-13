// O agente pede a sua aprovação e espera:   node predio/pedir-aprovacao.mjs "o que quer fazer e por quê"
// Só "APROVADO" (saída 0) autoriza. Negado, sem resposta em 30 minutos ou sem central: saída 1.
import { pedirNaMesa } from './nucleo/pedido.mjs';

const motivo = process.argv.slice(2).join(' ').trim();

async function pedir() {
  if (!motivo) return [1, 'NEGADO: escreva o que quer fazer e por quê, entre aspas.'];
  if (!process.env.PREDIO_CENTRAL) return [1, 'NEGADO: esta sessão não é uma tarefa da central, não há mesa para responder. Pergunte ao dono na conversa e espere a resposta.'];
  try {
    const r = await pedirNaMesa({ ferramenta: 'Pedido', entrada: { motivo } });
    if (r.decisao === 'allow') return [0, 'APROVADO pelo dono. Vale só para o que você descreveu.'];
    return [1, `NEGADO: ${r.motivo ?? 'o dono negou'}. Não faça a ação nem tente outro caminho; registre o que ficou pendente.`];
  } catch (e) {
    return [1, `NEGADO: não consegui falar com a central (${e.message}). Não faça a ação.`];
  }
}

const [codigo, texto] = await pedir();
console.log(texto);
process.exitCode = codigo;
