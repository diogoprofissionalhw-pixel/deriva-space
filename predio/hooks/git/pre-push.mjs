// A trava técnica que sobra com "Pedir aprovação" desligado: push na main sempre pergunta ao dono.
// O git entrega aqui o destino de verdade, venha o push de um comando, de um apelido ou de um script.
import { readFileSync } from 'node:fs';
import { pedirNaMesa } from '../../nucleo/pedido.mjs';

const naMain = readFileSync(0, 'utf8').split('\n')
  .map((l) => l.trim().split(/\s+/)[2])
  .filter((ref) => /^refs\/heads\/(main|master)$/.test(ref ?? ''));

if (naMain.length) {
  // sem usuário e senha que possam vir no endereço
  const destino = String(process.argv[3] ?? process.argv[2] ?? '').replace(/\/\/[^/@]*@/, '//');
  let resposta;
  try {
    resposta = await pedirNaMesa({ ferramenta: 'PushNaMain', entrada: { motivo: `git push na main (${naMain.join(', ')}) para ${destino}` } });
  } catch (e) {
    resposta = { decisao: 'deny', motivo: e.message };
  }
  if (resposta.decisao !== 'allow') {
    console.error(`Push na main barrado: ${resposta.motivo ?? 'negado pelo dono'}. Não tente outro caminho; registre o que ficou pendente.`);
    process.exitCode = 1;
  }
}
