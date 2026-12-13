// O que a central pode aprovar sozinha quando "Pedir aprovação" está desligado.
// É uma lista do que PODE: tudo o que não for reconhecido com segurança vai para a mesa.
// Fica no código, não em configuração: uma tarefa não consegue ampliar sem passar pela mesa.
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';

const WIN = process.platform === 'win32';
const AREAS = ['marketing', 'qa'];
// scripts que rodam sozinhos: mudar pede o dono, e só roda sozinho o que está commitado
export const PROTEGIDAS = ['marketing/scripts', 'qa/lib'];

// vale para comando, caminho e endereço: na dúvida, é com o dono
const SENSIVEL = /senha|password|passwd|secret|segredo|token|api[_-]?key|credential|credencia|\.env\b|\.dev\.vars|\.npmrc|payment|pagamento|billing|cart[aã]o|\blogin\b/i;
// sinais, dentro de um script, de que ele faz algo que é do dono
const SCRIPT_DO_DONO = /graph\.(facebook|instagram)\.com|api\.(twitter|x)\.com|tiktokapis\.com|googleapis\.com\/(upload\/)?youtube|\bgit\b['"`,\s[\]]+(push|merge|commit)\b|\bgh\b['"`,\s[\]]+(pr|issue|release|api)\b|\bnpm\b['"`,\s[\]]+publish\b|process\.env\.\w*(KEY|TOKEN|SECRET|PASSWORD)/i;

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

export function protegido(raiz, alvo) {
  const base = real(path.resolve(raiz));
  const caminho = real(path.resolve(base, alvo));
  return PROTEGIDAS.some((p) => dentro(caminho, path.join(base, p)));
}

/** Igual ao último commit. Um agente não faz commit sem passar pela mesa. */
function commitado(ctx, arquivo) {
  const git = (...args) => execFileSync('git', ['-C', ctx.raiz, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true });
  try {
    git('ls-files', '--error-unmatch', '--', arquivo);
    return git('status', '--porcelain', '--', arquivo) === '';
  } catch { return false; }
}

// ---------- leitura das skills de motion ----------
const LEITORES_DE_MOTION = new Set(['diretor-marketing', 'analista-skills-video', 'produtor-video']);

/** Projeto para todos; para alguns agentes, também as pastas motion-* sincronizadas na conta. */
function paraLer(ctx, p) {
  if (LEITORES_DE_MOTION.has(ctx.agente)) {
    let s = String(p);
    if (WIN) s = s.replace(/^\/([a-zA-Z])(\/|$)/, '$1:/');
    const base = real(path.join(homedir(), '.claude', 'plugins', 'synced'));
    const alvo = real(path.resolve(ctx.cwd, s));
    // base/<conta>/motion-*/...
    if (dentro(alvo, base) && /^motion-/.test(path.relative(base, alvo).split(path.sep)[1] ?? '') && !SENSIVEL.test(path.relative(base, alvo))) return alvo;
  }
  return resolver(ctx, p);
}

/** Só marketing/ e qa/. */
function naArea(ctx, p) {
  const alvo = resolver(ctx, p);
  if (!AREAS.some((a) => dentro(alvo, path.join(ctx.raiz, a)))) mesa(`fora de marketing/ e qa/: ${path.relative(ctx.raiz, alvo).replaceAll('\\', '/') || 'raiz do projeto'}`);
  return alvo;
}

/** Onde se pode gravar sozinho. */
function paraGravar(ctx, p) {
  const alvo = naArea(ctx, p);
  if (protegido(ctx.raiz, alvo)) mesa('script compartilhado: criar ou alterar pede o seu aval');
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
  if (protegido(ctx.raiz, arquivo) && !commitado(ctx, arquivo)) mesa('script novo ou alterado em marketing/scripts ou qa/lib: só roda sozinho depois do commit');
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
  if (/[\\/]|\.\w{1,5}$/.test(valor)) paraGravar(ctx, valor);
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

// ---------- ffmpeg ----------
// O oficial (winget, Gyan.FFmpeg), só para quem faz vídeo.
const AGENTES_DE_VIDEO = new Set(['captador-cenas', 'produtor-video']);
const SEM_VALOR = new Set(['-version', '-encoders', '-decoders', '-filters', '-codecs', '-formats', '-y', '-n', '-an', '-vn', '-sn', '-dn', '-shortest', '-hide_banner', '-nostats', '-nostdin']);
// opção que não está aqui vai para a mesa: várias do ffmpeg gravam arquivos
const COM_VALOR = /^-(i|f|ss|t|to|r|s|vf|af|filter_complex|map|c|codec|b|crf|preset|pix_fmt|frames|vframes|q|qscale|loop|framerate|ar|ac|movflags|v|loglevel|g|profile|level|tune|threads|itsoffset|stream_loop|aspect|vsync|fps_mode)(:[av](:\d+)?)?$/;
// filtros que leem ou gravam arquivo por fora dos -i
const FILTRO_COM_ARQUIVO = /movie|subtitles|\bass\b|sendcmd|zmq|(file|filename|path|log)\s*=/i;

function ehFfmpeg(programa) {
  if (/^ffmpeg(\.exe)?$/i.test(programa)) return true;
  const base = process.env.ProgramFiles;
  if (!base) return false;
  const p = WIN ? programa.replace(/^\/([a-zA-Z])(\/|$)/, '$1:/') : programa;
  if (!path.isAbsolute(p)) return false;
  const rel = path.relative(path.join(base, 'WinGet'), path.resolve(p)).replaceAll('\\', '/');
  return /^(Links|Packages\/Gyan\.FFmpeg_[\w.]+\/ffmpeg-[\w.-]+\/bin)\/ffmpeg\.exe$/i.test(rel);
}

/** Entradas só do projeto; saídas só em marketing/ e qa/. */
function conferirFfmpeg(ctx, args) {
  let formato = '';
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a.includes('://')) mesa('ffmpeg com endereço de rede');
    if (a === '-' || SEM_VALOR.has(a)) continue;
    if (!a.startsWith('-')) { paraGravar(ctx, a); formato = ''; continue; }
    if (!COM_VALOR.test(a)) mesa(`ffmpeg com opção fora da lista: ${a}`);
    const valor = args[++i] ?? mesa('ffmpeg com opção sem valor');
    if (a === '-f') {
      if (valor === 'tee') mesa('ffmpeg gravando em vários destinos');
      formato = valor;
    } else if (a === '-i') {
      if (formato === 'lavfi') { if (FILTRO_COM_ARQUIVO.test(valor)) mesa('filtro do ffmpeg que mexe em arquivo'); }
      else if (/^[a-z][a-z0-9+.-]+:/i.test(valor)) mesa('ffmpeg lendo por protocolo');
      else resolver(ctx, valor);
      formato = '';
    } else if (/^-(vf|af|filter)/.test(a) && FILTRO_COM_ARQUIVO.test(valor)) mesa('filtro do ffmpeg que mexe em arquivo');
  }
}

function conferirComando(ctx, programa, args) {
  const nome = programa.toLowerCase();
  if (ehFfmpeg(programa)) {
    if (!AGENTES_DE_VIDEO.has(ctx.agente)) mesa('ffmpeg só é liberado para os agentes de vídeo');
    conferirFfmpeg(ctx, args);
  } else if (nome === 'cd' || nome === 'set-location') {
    if (args.length !== 1) mesa('cd sem um destino claro');
    ctx.cwd = resolver(ctx, args[0]);
  } else if (nome === 'echo') { /* só escreve na saída */ }
  else if (LEITURA.has(nome)) {
    for (const a of args) {
      if (!a.startsWith('-')) paraLer(ctx, a);
      else if (/[\\/=:]/.test(a)) mesa('opção com caminho embutido');
    }
  } else if (nome === 'mkdir') {
    const pastas = args.filter((a) => a !== '-p');
    if (pastas.some((a) => a.startsWith('-'))) mesa('mkdir com opção');
    pastas.forEach((a) => paraGravar(ctx, a));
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
    const script = naArea(ctx, lista[0]);
    conferirScript(ctx, script);
    // o montar-video roda o render.mjs do tema: ele também é lido
    if (norm(script) === norm(path.join(ctx.raiz, 'marketing', 'scripts', 'montar-video.mjs'))) {
      if (!/^[\w-]+$/.test(lista[1] ?? '')) mesa('montar-video sem um tema claro');
      conferirScript(ctx, naArea(ctx, path.join(ctx.raiz, 'marketing', 'videos', lista[1], 'render.mjs')));
    }
    lista.slice(1).forEach((a) => argumentoDeScript(ctx, a));
  } else if (nome === 'npm') conferirNpm(ctx, args);
  else if (nome === 'npx') {
    const linha = args.join(' ');
    if (!/^(tsc --noEmit|vitest run|eslint( \.)?)$/.test(linha) || !naRaiz(ctx)) mesa(`npx ${args[0] ?? ''}`.trim());
    if (args[0] === 'vitest') conferirTestes(ctx);
  } else mesa(`comando que não está na lista de rotina: ${programa}`);
}

/** `{ auto: true }` ou `{ auto: false, motivo }`. Um erro na conferência também vai para a mesa. */
export function avaliar({ ferramenta, entrada = {}, raiz, agente }) {
  try {
    const base = real(path.resolve(raiz));
    const ctx = { raiz: base, cwd: base, agente };
    if (['Write', 'Edit', 'NotebookEdit'].includes(ferramenta)) {
      paraGravar(ctx, entrada.file_path ?? entrada.notebook_path ?? mesa('sem caminho'));
    } else if (['Read', 'Glob', 'Grep'].includes(ferramenta)) {
      paraLer(ctx, entrada.file_path ?? entrada.path ?? '.');
      // no Glob o padrão é um caminho e pode apontar para fora (no Grep é o texto procurado)
      if (ferramenta === 'Glob') {
        const padrao = String(entrada.pattern ?? '');
        if (padrao.includes('..')) mesa('busca que sai da pasta');
        if (path.isAbsolute(padrao) || padrao.startsWith('~')) paraLer(ctx, padrao.split(/[*?[{]/)[0]);
      }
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
