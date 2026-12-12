// O que a central pode aprovar sozinha quando "Pedir aprovação" está desligado.
// É uma lista do que PODE: tudo o que não for reconhecido com segurança vai para a mesa.
// Fica no código, não em configuração: uma tarefa não consegue ampliar sem passar pela mesa.
import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs';
import path from 'node:path';

const WIN = process.platform === 'win32';
const AREAS = ['marketing', 'qa'];

// vale para comando, caminho e endereço: na dúvida, é com o dono
const SENSIVEL = /senha|password|passwd|secret|segredo|token|api[_-]?key|credential|credencia|\.env\b|\.dev\.vars|\.npmrc|payment|pagamento|billing|cart[aã]o|\blogin\b/i;
// sinais, dentro de um script, de que ele faz algo que é do dono
const SCRIPT_DO_DONO = /graph\.(facebook|instagram)\.com|api\.(twitter|x)\.com|tiktokapis\.com|googleapis\.com\/(upload\/)?youtube|\bgit\b['"`,\s[\]]+(push|merge)\b|\bgh\b['"`,\s[\]]+(pr|issue|release|api)\b|\bnpm\b['"`,\s[\]]+publish\b|process\.env\.\w*(KEY|TOKEN|SECRET|PASSWORD)/i;

class NaMesa extends Error {}
const mesa = (motivo) => { throw new NaMesa(motivo); };

const norm = (p) => (WIN ? p.toLowerCase() : p);
const dentro = (alvo, pasta) => norm(alvo) === norm(pasta) || norm(alvo).startsWith(norm(pasta) + path.sep);

/** Caminho real, seguindo atalhos do pedaço que já existe. */
function real(p) {
  let existe = p;
  const resto = [];
  while (!existsSync(existe) && path.dirname(existe) !== existe) { resto.unshift(path.basename(existe)); existe = path.dirname(existe); }
  try { return path.join(realpathSync.native(existe), ...resto); } catch { return p; }
}

function resolver(ctx, p) {
  let s = String(p);
  if (s.startsWith('~')) mesa('caminho fora da pasta do projeto');
  if (WIN) s = s.replace(/^\/([a-zA-Z])(\/|$)/, '$1:/');
  const alvo = real(path.resolve(ctx.cwd, s));
  if (!dentro(alvo, ctx.raiz)) mesa('caminho fora da pasta do projeto');
  const relativo = path.relative(ctx.raiz, alvo).replaceAll('\\', '/');
  if (SENSIVEL.test(relativo) || /(^|\/)\.git(\/|$)/i.test(relativo)) mesa('arquivo sensível (senha, chave ou git)');
  return alvo;
}

/** Só marketing/ e qa/. */
function naArea(ctx, p) {
  const alvo = resolver(ctx, p);
  if (!AREAS.some((a) => dentro(alvo, path.join(ctx.raiz, a)))) mesa(`fora de marketing/ e qa/: ${path.relative(ctx.raiz, alvo).replaceAll('\\', '/') || 'raiz do projeto'}`);
  return alvo;
}

/**
 * Separa em comandos simples. Qualquer recurso de shell que mude o sentido do texto
 * (variável, substituição, redirecionamento, curinga, bloco) manda para a mesa.
 */
function separar(comando, powershell) {
  const texto = comando.replace(/(^|\s)(2>&1|[12]?>\s*(\/dev\/null|\$null))(?=\s|$|;|\|)/g, '$1');
  const partes = [[]];
  let tok = '';
  let tem = false;
  let aspas = '';
  const fecha = () => { if (tem) partes.at(-1).push(tok); tok = ''; tem = false; };
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (aspas) {
      if (c === aspas) { aspas = ''; continue; }
      if (aspas === '"' && (c === '$' || c === '`' || (c === '\\' && !powershell))) mesa('comando com variável ou substituição');
      tok += c;
    } else if (c === '"' || c === "'") { aspas = c; tem = true; }
    else if (c === ' ' || c === '\t' || c === '\r') fecha();
    else if (c === '\n' || c === ';' || c === '|' || (c === '&' && texto[i + 1] === '&')) {
      if (c === '&' || (c === '|' && texto[i + 1] === '|')) i++;
      fecha();
      if (partes.at(-1).length) partes.push([]);
    } else if ('$`<>(){}&*?[]#@~'.includes(c) && !(c === '@' && (tem || !powershell))) mesa('comando com recurso de shell que não dá para conferir');
    else if (c === '\\' && !powershell) mesa('comando com escape');
    else if (c === ',' && powershell) mesa('comando com lista de valores');
    else { tok += c; tem = true; }
  }
  if (aspas) mesa('comando com aspas abertas');
  fecha();
  return partes.filter((p) => p.length);
}

/** Lê o script e os que ele importa de dentro do projeto. */
function conferirScript(ctx, arquivo, vistos = new Set()) {
  if (vistos.has(arquivo)) return;
  vistos.add(arquivo);
  if (vistos.size > 30 || !existsSync(arquivo) || !statSync(arquivo).isFile() || statSync(arquivo).size > 500_000) mesa('script que não dá para conferir');
  const codigo = readFileSync(arquivo, 'utf8');
  if (SCRIPT_DO_DONO.test(codigo)) mesa('o script mexe com publicação, git, PR/issue ou chaves');
  for (const [, alvo] of codigo.matchAll(/(?:from\s*|import\s*\(?\s*)['"](\.{1,2}\/[^'"]+)['"]/g)) {
    const importado = path.resolve(path.dirname(arquivo), alvo);
    if (!dentro(importado, ctx.raiz)) mesa('o script importa código de fora do projeto');
    conferirScript(ctx, importado, vistos);
  }
}

const ENDERECO_DO_JOGO = /^https?:\/\/(localhost|127\.0\.0\.1|deriva-space\.lovable\.app)(:\d+)?(\/|\?|$)/i;

function argumentoDeScript(ctx, arg) {
  const valor = arg.startsWith('-') ? (arg.includes('=') ? arg.slice(arg.indexOf('=') + 1) : '') : arg;
  if (!valor) return;
  if (/^[a-z][a-z0-9+.-]+:\/\//i.test(valor)) { if (!ENDERECO_DO_JOGO.test(valor)) mesa('endereço de fora'); return; }
  if (/[\\/]|\.\w{1,5}$/.test(valor)) naArea(ctx, valor);
}

const LEITURA = new Set(['ls', 'dir', 'cat', 'head', 'tail', 'wc', 'grep', 'pwd', 'which', 'get-childitem', 'get-content', 'get-item', 'test-path', 'select-string', 'select-object', 'measure-object']);
const GIT_LEITURA = new Set(['status', 'log', 'diff', 'show', 'rev-parse', 'ls-files']);
const NPM_RODAR = new Set(['dev', 'build', 'build:dev', 'preview', 'test', 'lint']);
// nome de pacote do registro, com versão opcional: sem endereço, pasta ou git
const PACOTE = /^(@[a-z0-9][\w.-]*\/)?[a-z0-9][\w.-]*(@[\w.^~<>=-]+)?$/i;

/** O vitest roda sozinho os testes que achar: os das pastas dos agentes também são lidos. */
function conferirTestes(ctx) {
  for (const area of AREAS) {
    const pasta = path.join(ctx.raiz, area);
    if (!existsSync(pasta)) continue;
    for (const f of readdirSync(pasta, { recursive: true })) {
      if (/\.(test|spec)\.[cm]?[jt]sx?$/i.test(f) && !f.includes('node_modules')) conferirScript(ctx, path.join(pasta, f));
    }
  }
}

// só na raiz: um package.json criado em qa/ ou marketing/ poderia rodar qualquer coisa
const naRaiz = (ctx) => norm(ctx.cwd) === norm(ctx.raiz);

function conferirNpm(ctx, args) {
  const [sub, ...resto] = args;
  if (!naRaiz(ctx)) mesa('npm fora da raiz do projeto');
  if (sub === 'test' && !resto.length) return conferirTestes(ctx);
  if (sub === 'run' && NPM_RODAR.has(resto[0])) {
    const extras = resto.slice(1);
    if (extras.some((a) => !/^(--|--port|--host|--strictPort|\d+|127\.0\.0\.1|localhost)$/.test(a))) mesa('npm run com opções extras');
    if (resto[0] === 'test') conferirTestes(ctx);
    return;
  }
  if (sub === 'install' || sub === 'i') {
    const opcoes = resto.filter((a) => a.startsWith('-'));
    const pacotes = resto.filter((a) => !a.startsWith('-'));
    if (opcoes.some((a) => !['-D', '--save-dev', '--no-save', '--no-package-lock', '--no-audit', '--no-fund'].includes(a))) mesa('instalação com opção que não é de desenvolvimento local');
    if (!pacotes.every((p) => PACOTE.test(p))) mesa('instalação de origem que não é o registro do npm');
    const dev = opcoes.includes('-D') || opcoes.includes('--save-dev');
    if (pacotes.length && !dev) mesa('instalação que não é dependência de desenvolvimento');
    if (!pacotes.length && !opcoes.includes('--no-package-lock') && !opcoes.includes('--no-save')) mesa('npm install que pode alterar o lockfile');
    return;
  }
  mesa(`npm ${sub ?? ''}`.trim());
}

function conferirComando(ctx, programa, args) {
  const nome = programa.toLowerCase();
  if (nome === 'cd' || nome === 'set-location') {
    if (args.length !== 1) mesa('cd sem um destino claro');
    ctx.cwd = resolver(ctx, args[0]);
  } else if (nome === 'echo') { /* só escreve na saída */ }
  else if (LEITURA.has(nome)) {
    for (const a of args) {
      if (!a.startsWith('-')) resolver(ctx, a);
      else if (/[\\/=:]/.test(a)) mesa('opção com caminho embutido');
    }
  } else if (nome === 'mkdir') {
    const pastas = args.filter((a) => a !== '-p');
    if (pastas.some((a) => a.startsWith('-'))) mesa('mkdir com opção');
    pastas.forEach((a) => naArea(ctx, a));
  } else if (nome === 'git') {
    const [sub, ...resto] = args;
    const soLe = GIT_LEITURA.has(sub) || (sub === 'branch' && resto.join(' ') === '--show-current');
    if (!soLe || resto.some((a) => /^--(output|ext-diff|textconv|no-index)/.test(a))) mesa(`git ${sub ?? ''}`.trim());
  } else if (nome === 'node') {
    if (args.length === 1 && (args[0] === '--version' || args[0] === '-v')) return;
    const testes = args[0] === '--test';
    const lista = testes ? args.slice(1) : args;
    if (!lista.length || lista[0].startsWith('-') && !testes) mesa('node com código na linha de comando ou opção própria');
    if (testes) {
      for (const a of lista) {
        if (/^--test-concurrency=\d+$/.test(a)) continue;
        if (a.startsWith('-') || a.includes('..')) mesa('node --test com opção');
        const alvo = naArea(ctx, a.replace(/\*.*$/, '') || '.');
        if (!a.includes('*')) conferirScript(ctx, alvo);
        else mesa('node --test com curinga: os arquivos não são conferidos');
      }
      return;
    }
    if (!/\.(mjs|cjs|js)$/i.test(lista[0])) mesa('node sem um script claro');
    conferirScript(ctx, naArea(ctx, lista[0]));
    lista.slice(1).forEach((a) => argumentoDeScript(ctx, a));
  } else if (nome === 'npm') conferirNpm(ctx, args);
  else if (nome === 'npx') {
    const linha = args.join(' ');
    if (!/^(tsc --noEmit|vitest run|eslint( \.)?)$/.test(linha) || !naRaiz(ctx)) mesa(`npx ${args[0] ?? ''}`.trim());
    if (args[0] === 'vitest') conferirTestes(ctx);
  } else mesa(`comando que não está na lista de rotina: ${programa}`);
}

/** `{ auto: true }` ou `{ auto: false, motivo }`. Um erro na conferência também vai para a mesa. */
export function avaliar({ ferramenta, entrada = {}, raiz }) {
  try {
    const base = real(path.resolve(raiz));
    const ctx = { raiz: base, cwd: base };
    if (['Write', 'Edit', 'NotebookEdit'].includes(ferramenta)) {
      naArea(ctx, entrada.file_path ?? entrada.notebook_path ?? mesa('sem caminho'));
    } else if (['Read', 'Glob', 'Grep'].includes(ferramenta)) {
      resolver(ctx, entrada.file_path ?? entrada.path ?? '.');
      if (String(entrada.pattern ?? '').includes('..')) mesa('busca que sai da pasta');
    } else if (ferramenta === 'Bash' || ferramenta === 'PowerShell') {
      const comando = String(entrada.command ?? '');
      if (!comando.trim() || comando.length > 4000) mesa('comando vazio ou longo demais para conferir');
      if (SENSIVEL.test(comando)) mesa('menciona senha, chave, conta ou pagamento');
      if (entrada.dangerouslyDisableSandbox) mesa('pede para sair da proteção');
      for (const [programa, ...args] of separar(comando, ferramenta === 'PowerShell')) conferirComando(ctx, programa, args);
    } else mesa(`ferramenta que não é de rotina: ${ferramenta}`);
    return { auto: true };
  } catch (e) {
    return { auto: false, motivo: e instanceof NaMesa ? e.message : 'não consegui conferir' };
  }
}
