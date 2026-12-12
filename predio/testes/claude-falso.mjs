// Faz o papel do `claude` nos testes: sem rede e sem custo. O pedido diz o que simular.
import { spawn, spawnSync } from 'node:child_process';
import { appendFileSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const pedido = readFileSync(0, 'utf8');
const anotar = (x) => process.env.FALSO_LOG && appendFileSync(process.env.FALSO_LOG, JSON.stringify(x) + '\n');
const terminar = (result) => { console.log(JSON.stringify({ type: 'result', result })); process.exit(0); };
anotar({ args, pedido, pid: process.pid });

if (pedido.includes('dormir') || args.includes('--resume')) {
  if (pedido.includes('dormir')) {
    // um "servidor" deixado rodando, como um teste de jogo faria
    const neto = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });
    anotar({ neto: neto.pid });
    setInterval(() => {}, 1000);
  } else terminar('continuei de onde parei');
} else if (pedido.includes('aprovar')) {
  const hook = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'hooks', 'aprovar.mjs');
  const r = spawnSync(process.execPath, [hook], {
    input: JSON.stringify({ session_id: 'falsa', tool_name: 'Bash', tool_input: { command: 'git push origin main' } }),
    encoding: 'utf8',
  });
  const decisao = JSON.parse(r.stdout).hookSpecificOutput.decision.behavior;
  anotar({ decisao });
  terminar(`decisão: ${decisao}`);
} else if (pedido.includes('falhar')) {
  console.error('deu errado de propósito');
  process.exit(1);
} else terminar('feito');
