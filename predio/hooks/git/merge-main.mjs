// Pergunta ao dono antes de um merge mexer na main (chamado pelo hook reference-transaction).
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { pedirNaMesa } from '../../nucleo/pedido.mjs';

const naMain = readFileSync(0, 'utf8').split('\n')
  .map((l) => l.trim().split(' '))
  .filter(([antes, depois, ref]) => /^refs\/heads\/(main|master)$/.test(ref ?? '') && antes !== depois);

if (naMain.length) {
  let resposta;
  try {
    const motivo = `merge na main (${process.env.GIT_REFLOG_ACTION || 'commit de merge'}), passando para ${naMain[0][1].slice(0, 9)}`;
    resposta = await pedirNaMesa({ ferramenta: 'MergeNaMain', entrada: { motivo } });
  } catch (e) {
    resposta = { decisao: 'deny', motivo: e.message };
  }
  if (resposta.decisao !== 'allow') {
    const limpar = existsSync(path.join(process.argv[2] ?? '.git', 'MERGE_HEAD'))
      ? 'Desfaça com "git merge --abort".'
      : 'Os arquivos do merge podem ter ficado na pasta: não limpe sozinho, avise o dono.';
    console.error(`Merge na main barrado: ${resposta.motivo ?? 'negado pelo dono'}. ${limpar} Não tente outro caminho.`);
    process.exitCode = 1;
  }
}
