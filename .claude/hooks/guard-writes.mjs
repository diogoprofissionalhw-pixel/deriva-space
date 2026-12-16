// Hook PreToolUse: limita onde os subagentes de QA e de marketing podem escrever.
// - testadores, lider-qa, relator-bugs e marketing: no repositório, só em qa/ e marketing/
//   (a pasta temporária do sistema também é liberada, para scripts de teste);
// - corretor-bugs: altera código só numa branch fix/;
// - conversa principal e demais agentes: sem restrição.
// Write/Edit são conferidos pelo caminho. Em Bash/PowerShell a checagem é por padrões de
// comando: pega os casos comuns, mas não um script que grave arquivos por dentro.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RESTRITOS = new Set([
  'orquestrador',
  // QA
  'lider-qa', 'testador-jogabilidade', 'analista-codigo-console', 'testador-visual-3d',
  'testador-desempenho', 'testador-equilibrio', 'testador-save-compatibilidade', 'relator-bugs',
  // marketing
  'analista-metricas', 'analista-skills-video', 'captador-cenas', 'diretor-marketing',
  'gestor-comunidade', 'produtor-video', 'publicador-instagram', 'revisor-conteudo', 'roteirista',
]);
const CORRETOR = 'corretor-bugs';
// o orquestrador só tem Bash para falar com a central: estes comandos, inteiros, e mais nada
const DO_ORQUESTRADOR = [
  /^node predio\/pedir-gratis\.mjs (gestor-comunidade|analista-metricas|relator-bugs)( (qa|marketing)\/[\w./-]+\.md)*$/,
  /^node predio\/pedir-aprovacao\.mjs "[^"$`\\\r\n]*"$/,
];
const LIVRES = ['qa', 'marketing'];

const WIN = process.platform === 'win32';
const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

class Bloqueio extends Error {}
const negar = (msg) => { throw new Bloqueio(msg); };

/** Troca $VAR, ${VAR}, $env:VAR e %VAR% por valores conhecidos; o que não conhece fica como está. */
function expandir(texto, vars) {
  return texto.replace(/\$env:(\w+)|\$\{(\w+)\}|\$(\w+)|%(\w+)%/gi, (tudo, a, b, c, d) => vars.get((a ?? b ?? c ?? d).toUpperCase()) ?? tudo);
}

/** Variáveis de ambiente que apontam pastas, mais as atribuídas no próprio comando. */
function variaveisIniciais() {
  const vars = new Map([['TEMP', os.tmpdir()], ['TMP', os.tmpdir()], ['TMPDIR', os.tmpdir()], ['HOME', os.homedir()], ['USERPROFILE', os.homedir()]]);
  vars.set('CLAUDE_PROJECT_DIR', RAIZ);
  return vars;
}

/** Caminho do Git Bash (/c/x, /tmp/x, ~/x) → caminho do sistema. */
function nativo(p, base) {
  let s = p;
  if (s === '~' || s.startsWith('~/')) s = os.homedir() + s.slice(1);
  if (WIN) {
    if (s === '/tmp' || s.startsWith('/tmp/')) s = os.tmpdir() + s.slice(4);
    s = s.replace(/^\/([a-zA-Z])(\/|$)/, '$1:/');
  }
  return path.resolve(base, s);
}

const norm = (p) => (WIN ? path.resolve(p).toLowerCase() : path.resolve(p));
function dentro(alvo, pasta) {
  const a = norm(alvo);
  const b = norm(pasta);
  return a === b || a.startsWith(b + path.sep);
}

/** Branch do repositório que contém `p` ('' fora de um repositório ou com HEAD solto). */
function branchDe(p) {
  let dir = p;
  while (!existsSync(dir) && path.dirname(dir) !== dir) dir = path.dirname(dir);
  for (const d of [dir, path.dirname(dir)]) {
    try {
      return execFileSync('git', ['-C', d, 'branch', '--show-current'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    } catch { /* não é pasta ou não é repositório */ }
  }
  return '';
}

function conferirEscrita(agente, alvo) {
  if (LIVRES.some((d) => dentro(alvo, path.join(RAIZ, d)))) return;
  const temp = dentro(alvo, os.tmpdir()) || /^\/dev\//.test(alvo);
  if (agente === CORRETOR) {
    if (branchDe(alvo).startsWith('fix/')) return;
    if (temp && !branchDe(alvo)) return;
    negar(`corretor-bugs só altera arquivos numa branch fix/ (alvo: ${alvo}). Crie um worktree com "git worktree add <pasta temporária> -b fix/BUG-NNN-descricao origin/main".`);
  }
  if (temp && !dentro(alvo, RAIZ)) return;
  negar(`${agente} só pode escrever em qa/, marketing/ ou na pasta temporária (alvo: ${alvo}). Registre o achado em vez de alterar o código.`);
}

/** Separa o comando em comandos simples, respeitando aspas; `>` vira um token próprio. */
function separar(cmd) {
  // o corpo de um heredoc é texto, não comando
  const texto = cmd.replace(/<<-?\s*(['"]?)(\w+)\1([^\n]*)\n[\s\S]*?\n\s*\2(?=\n|$)/g, '$3');
  const partes = [[]];
  let tok = '';
  let temTok = false;
  let aspas = '';
  const fecha = () => { if (temTok) partes.at(-1).push({ v: tok }); tok = ''; temTok = false; };
  const corta = () => { fecha(); if (partes.at(-1).length) partes.push([]); };
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (aspas) {
      if (c === aspas) aspas = '';
      else tok += c;
    } else if (c === '"' || c === "'") { aspas = c; temTok = true; }
    else if (c === '>') {
      if (/^\d$/.test(tok)) { tok = ''; temTok = false; }
      fecha();
      if (texto[i + 1] === '>') i++;
      if (texto[i + 1] === '&') { i += 2; continue; } // 2>&1
      partes.at(-1).push({ v: '>', redir: true });
    } else if (c === '&' && texto[i + 1] === '>') { fecha(); }
    else if (c === ';' || c === '|' || c === '&' || c === '\n' || c === '(' || c === ')') corta();
    else if (/\s/.test(c)) fecha();
    else { tok += c; temTok = true; }
  }
  fecha();
  return partes.filter((p) => p.length);
}

const APAGA_OU_CRIA = new Set(['rm', 'rmdir', 'mv', 'touch', 'mkdir', 'tee', 'truncate', 'del', 'move', 'ren',
  'remove-item', 'move-item', 'rename-item', 'new-item', 'set-content', 'add-content', 'out-file', 'clear-content', 'tee-object']);
const COPIA = new Set(['cp', 'copy', 'copy-item', 'ln', 'install']);
const GIT_MUDA = new Set(['add', 'am', 'apply', 'branch', 'checkout', 'cherry-pick', 'clean', 'commit', 'merge', 'mv', 'pull',
  'push', 'rebase', 'reset', 'restore', 'revert', 'rm', 'stash', 'switch', 'tag', 'worktree', 'update-ref']);
const GIT_SO_LE = { branch: /^(--show-current|--list|-a|-r|-v|-vv|--all)$/, worktree: /^list$/, stash: /^(list|show)$/, tag: /^(-l|--list)$/ };

function conferirGit(agente, args, cwd) {
  let dir = cwd;
  let i = 0;
  while (i < args.length && args[i].startsWith('-')) {
    if (args[i] === '-C') { dir = nativo(args[i + 1] ?? '.', dir); i += 2; }
    else if (args[i] === '-c') i += 2;
    else i += 1;
  }
  const sub = args[i];
  const resto = args.slice(i + 1);
  if (!GIT_MUDA.has(sub)) return;
  if (GIT_SO_LE[sub] && (resto.length ? resto.every((a) => GIT_SO_LE[sub].test(a)) : sub === 'branch' || sub === 'tag')) return;
  if (agente !== CORRETOR) negar(`${agente} não pode executar "git ${sub}": só o corretor-bugs mexe no git.`);

  // criar o worktree ou a branch de correção parte de qualquer branch
  if (sub === 'worktree') {
    if (resto[0] === 'add' && !resto.some((a) => a.startsWith('fix/'))) negar('O worktree do corretor-bugs precisa usar uma branch fix/.');
    return;
  }
  if ((sub === 'checkout' || sub === 'switch') && resto.some((a) => a.startsWith('fix/'))) return;
  const branch = branchDe(dir);
  if (!branch.startsWith('fix/')) negar(`"git ${sub}" só numa branch fix/ (em ${dir} a branch é "${branch || 'nenhuma'}"). Use git -C <worktree>.`);
  if (sub === 'merge') negar('corretor-bugs não faz merge. O merge é decisão do dono.');
  if (sub === 'push') {
    if (resto.some((a) => /^(-f|--force.*|--mirror|--all|--delete|-d)$/.test(a) || a.startsWith('+'))) negar('Force push e exclusão remota são proibidos.');
    const refs = resto.filter((a) => !a.startsWith('-')).slice(1);
    if (refs.some((r) => !(r.split(':').at(-1) === 'HEAD' || r.split(':').at(-1).replace(/^refs\/heads\//, '').startsWith('fix/')))) {
      negar('corretor-bugs só faz push de branches fix/.');
    }
  }
}

function conferirComando(agente, cmd, cwdInicial) {
  let cwd = cwdInicial;
  const vars = variaveisIniciais();
  for (const parte of separar(cmd)) {
    for (const t of parte) if (!t.redir) t.v = expandir(t.v, vars);
    // VAR=valor (bash) e $VAR = valor (PowerShell) valem para o resto do comando
    const bash = /^(?:export )?([A-Za-z_]\w*)=(.*)$/s.exec(parte.map((t) => t.v).join(' '));
    if (bash && parte.length <= 2) vars.set(bash[1].toUpperCase(), bash[2]);
    if (parte.length === 3 && parte[1].v === '=' && /^\$(env:)?\w+$/i.test(parte[0].v)) {
      vars.set(parte[0].v.replace(/^\$(env:)?/i, '').toUpperCase(), parte[2].v);
    }
    const alvos = [];
    const palavras = [];
    for (let i = 0; i < parte.length; i++) {
      if (parte[i].redir) { if (parte[i + 1]) alvos.push(parte[++i].v); }
      else palavras.push(parte[i].v);
    }
    while (palavras.length && (/^[A-Za-z_]\w*=/.test(palavras[0]) || ['sudo', 'env', 'time', 'do', 'then', 'else'].includes(palavras[0]))) palavras.shift();
    const nome = path.basename(palavras[0] ?? '').toLowerCase().replace(/\.(exe|cmd)$/, '');
    const args = palavras.slice(1);
    const soltos = args.filter((a) => !a.startsWith('-'));

    if (['cd', 'pushd', 'set-location', 'sl'].includes(nome)) { if (soltos[0]) cwd = nativo(soltos[0], cwd); }
    else if (nome === 'git') conferirGit(agente, args, cwd);
    else if (APAGA_OU_CRIA.has(nome)) alvos.push(...soltos);
    else if (COPIA.has(nome)) { if (soltos.length) alvos.push(soltos.at(-1)); }
    else if (nome === 'sed' && args.some((a) => /^(-[a-z]*i|--in-place)/.test(a))) alvos.push(...soltos.slice(1));
    else if (nome === 'gh' && args[0] === 'pr' && args[1] === 'merge') negar('Merge de PR só com o dono: nenhum subagente de QA ou marketing faz isso.');

    if (agente !== CORRETOR) {
      const linha = [nome, ...args].join(' ');
      if (/\b(eslint\b.*--fix|prettier\b.*(--write|-w)\b|run (format|lint\b.*--fix))/.test(linha)) negar(`${agente} não pode reformatar o código.`);
      const pre = args.indexOf('--prefix');
      const destino = pre >= 0 && args[pre + 1] ? nativo(args[pre + 1], cwd) : cwd;
      if (nome === 'npm' && /^(i|install|add|uninstall|remove|update|ci)$/.test(args[0] ?? '') && dentro(destino, RAIZ)
        && args[0] !== 'ci' && !args.some((a) => a === '--no-package-lock' || a === '--no-save')) {
        negar('No repositório use "npm install --no-package-lock"; ferramentas extras vão para a pasta temporária.');
      }
    }

    for (const alvo of alvos) {
      // variáveis não dá para resolver aqui; nul e /dev/null não gravam nada
      if (/[$%`]/.test(alvo) || /^(nul|\/dev\/null)$/i.test(alvo)) continue;
      conferirEscrita(agente, nativo(alvo, cwd));
    }
  }
}

let agente;
try {
  const dados = JSON.parse(readFileSync(0, 'utf8'));
  agente = dados.agent_type;
  if (agente !== CORRETOR && !RESTRITOS.has(agente)) process.exit(0);
  // o orquestrador só chama o corretor com o dono aprovando: no terminal vira pergunta, na central vai para a mesa
  // (nas tarefas da central, quem pergunta é o predio/hooks/aprovar.mjs: aqui um "ask" viraria recusa sem passar pela mesa)
  if (agente === 'orquestrador' && dados.tool_input?.subagent_type === CORRETOR && !process.env.PREDIO_SEGREDO) {
    process.stdout.write(JSON.stringify({
      hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'ask', permissionDecisionReason: 'O orquestrador quer chamar o corretor-bugs, que altera código e abre PR.' },
    }));
    process.exit(0);
  }
  const entrada = dados.tool_input ?? {};
  const cwd = dados.cwd ?? RAIZ;
  if (typeof entrada.command === 'string') {
    if (agente === 'orquestrador' && !DO_ORQUESTRADOR.some((r) => r.test(entrada.command.trim()))) {
      negar('O orquestrador só usa o terminal para "node predio/pedir-gratis.mjs <agente> [arquivos .md]" e "node predio/pedir-aprovacao.mjs". O resto é trabalho dos agentes.');
    }
    conferirComando(agente, entrada.command, cwd);
  }
  else {
    const alvo = entrada.file_path ?? entrada.notebook_path;
    if (alvo) conferirEscrita(agente, nativo(alvo, cwd));
  }
} catch (e) {
  // exit 2 bloqueia a ferramenta; um erro do próprio hook também bloqueia os agentes limitados
  process.stderr.write(e instanceof Bloqueio ? e.message : `Falha no hook guard-writes: ${e.message}`);
  process.exit(2);
}
