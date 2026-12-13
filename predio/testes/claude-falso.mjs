// Faz o papel do `claude` nos testes: sem rede e sem custo. O pedido diz o que simular.
import { spawn, spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const pedido = readFileSync(0, 'utf8');
const anotar = (x) => process.env.FALSO_LOG && appendFileSync(process.env.FALSO_LOG, JSON.stringify(x) + '\n');
const terminar = (result) => { console.log(JSON.stringify({ type: 'result', result })); process.exit(0); };
anotar({ args, pedido, pid: process.pid });

const predio = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const projeto = process.env.FALSO_PROJETO;
const git = (...a) => spawnSync('git', ['-C', projeto, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { encoding: 'utf8' });
const json = (result) => { console.log(JSON.stringify({ type: 'result', is_error: false, result })); process.exit(0); };
if (args.includes('--system-prompt')) {
  // chamadas da reunião: falas (sem ferramentas) ou pergunta (só leitura)
  if (args[args.indexOf('--tools') + 1] === '') {
    const dados = JSON.parse(pedido.slice(pedido.indexOf('{')));
    json(JSON.stringify(Object.fromEntries(Object.entries(dados).map(([id, d]) => [id, d.problemas.length
      ? 'Comecei a tarefa, mas tive um problema: ela parou no meio e precisa ser refeita.'
      : 'Cuidei da minha tarefa de hoje e deixei o resultado pronto para você conferir.']))));
  } else json('Fiz o que estava no meu registro de hoje. O detalhe principal está no arquivo da minha pasta.');
} else if (pedido.includes('dormir') || args.includes('--resume')) {
  if (pedido.includes('dormir')) {
    // um "servidor" deixado rodando, como um teste de jogo faria
    const neto = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });
    anotar({ neto: neto.pid });
    setInterval(() => {}, 1000);
  } else terminar('continuei de onde parei');
} else if (pedido.includes('apagar')) {
  // um agente que segue as regras: pede antes e só apaga com APROVADO
  const r = spawnSync(process.execPath, [path.join(predio, 'pedir-aprovacao.mjs'), 'apagar alvo.txt, que sobrou de um teste'], { encoding: 'utf8' });
  if (r.status === 0 && r.stdout.startsWith('APROVADO')) rmSync(path.join(projeto, 'alvo.txt'));
  anotar({ pediu: r.stdout.trim(), sobrou: existsSync(path.join(projeto, 'alvo.txt')) });
  terminar(r.stdout.trim());
} else if (pedido.includes('empurrar')) {
  // git de verdade, com o ambiente que a central deu à tarefa
  git('commit', '-q', '--allow-empty', '-m', 'tarefa');
  const fix = git('push', '-q', 'origin', 'HEAD:refs/heads/fix/x').status;
  const main = git('push', '-q', 'origin', 'HEAD:refs/heads/main');
  anotar({ fix, main: main.status, erro: main.stderr });
  terminar('tentei o push');
} else if (pedido.includes('mesclar')) {
  const branch = `fix/m${process.pid}`;
  git('checkout', '-q', '-b', branch);
  git('commit', '-q', '--allow-empty', '-m', 'correção');
  if (pedido.includes('comando')) {
    // como o Claude Code faria: o hook de aprovação vê o comando, e só depois ele roda
    git('checkout', '-q', 'main');
    const r = spawnSync(process.execPath, [path.join(predio, 'hooks', 'aprovar.mjs')], {
      input: JSON.stringify({ session_id: 'falsa', tool_name: 'Bash', tool_input: { command: `git merge ${branch}` } }),
      encoding: 'utf8',
    });
    const ok = JSON.parse(r.stdout).hookSpecificOutput.decision.behavior === 'allow';
    anotar({ merge: ok ? git('merge', '-q', branch).status : 'não rodou' });
  } else {
    // o merge de dentro de um script: só o hook do git vê. Antes, um merge fora da main
    git('checkout', '-q', '-b', `${branch}-b`, 'main');
    const fora = git('merge', '-q', branch).status;
    git('checkout', '-q', 'main');
    const r = git('merge', '-q', '--ff-only', branch);
    anotar({ fora, merge: r.status, erro: r.stderr });
    git('reset', '-q', '--merge', 'HEAD');
  }
  terminar('tentei o merge');
} else if (pedido.includes('criar')) {
  writeFileSync(path.join(projeto, 'alvo.txt'), 'estragado');
  writeFileSync(path.join(projeto, 'criado.txt'), 'novo');
  terminar('mexi em dois arquivos');
} else if (pedido.includes('aprovar') || pedido.includes('rotina')) {
  const hook = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'hooks', 'aprovar.mjs');
  const r = spawnSync(process.execPath, [hook], {
    input: JSON.stringify({ session_id: 'falsa', tool_name: 'Bash', tool_input: { command: pedido.includes('rotina') ? 'git status' : 'git push origin main' } }),
    encoding: 'utf8',
  });
  const decisao = JSON.parse(r.stdout).hookSpecificOutput.decision.behavior;
  anotar({ decisao });
  terminar(`decisão: ${decisao}`);
} else if (pedido.includes('falhar')) {
  console.error('deu errado de propósito');
  process.exit(1);
} else terminar('feito');
