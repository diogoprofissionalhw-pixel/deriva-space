// Guarda as chaves da OpenRouter e da NVIDIA em %USERPROFILE%\.deriva\chaves.json, fora do repositório.
// Rode no SEU terminal, fora do Claude Code: node predio/chaves.mjs
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir, userInfo } from 'node:os';
import path from 'node:path';
import { PROVEDORES } from './nucleo/gratis.mjs';

if (process.env.CLAUDECODE || !process.stdin.isTTY) {
  console.error('Rode este comando num terminal seu (PowerShell ou Terminal do Windows), fora do Claude Code.');
  process.exit(1);
}

/** Lê uma linha sem mostrar o que foi digitado ou colado. */
function perguntar(texto) {
  process.stdout.write(texto);
  return new Promise((ok) => {
    let valor = '';
    const ouvir = (dados) => {
      for (const c of dados.toString('utf8').replace(/\x1b\[20[01]~/g, '')) {
        if (c === '\u0003') { process.stdout.write('\n'); process.exit(130); }
        if (c === '\r' || c === '\n') {
          process.stdin.off('data', ouvir);
          process.stdin.setRawMode(false);
          process.stdin.pause();
          process.stdout.write('\n');
          return ok(valor.trim());
        }
        if (c === '\u007f' || c === '\b') valor = valor.slice(0, -1);
        else if (c >= ' ') valor += c;
      }
    };
    process.stdin.setRawMode(true);
    process.stdin.resume();
    process.stdin.on('data', ouvir);
  });
}

// o primeiro pedido à NVIDIA pode esperar o modelo acordar; é o mesmo prazo que a central usa
const ESPERA = 120_000;

async function testar(provedor, chave) {
  const [url, opcoes] = provedor === 'openrouter'
    ? ['https://openrouter.ai/api/v1/key', {}]
    : ['https://integrate.api.nvidia.com/v1/chat/completions', { method: 'POST', body: JSON.stringify({ model: 'z-ai/glm-5.3-flash', max_tokens: 1, messages: [{ role: 'user', content: 'ok' }] }) }];
  const inicio = Date.now();
  const levou = () => `${Math.round((Date.now() - inicio) / 1000)}s`;
  try {
    const r = await fetch(url, { ...opcoes, redirect: 'error', signal: AbortSignal.timeout(ESPERA), headers: { authorization: `Bearer ${chave}`, 'content-type': 'application/json' } });
    const significa = {
      401: 'chave RECUSADA - confira se colou inteira',
      402: 'sem créditos na conta',
      403: 'acesso NEGADO - a chave não tem permissão para esta API',
      404: 'modelo do teste não encontrado ou não liberado para a sua conta',
      410: 'o modelo do teste foi desativado',
      429: 'no limite de uso agora, tente mais tarde',
    }[r.status] ?? (r.ok ? 'funcionando' : r.status >= 500 ? 'erro do lado do provedor, tente de novo' : 'não consegui confirmar');
    return `${significa} (HTTP ${r.status}, em ${levou()})`;
  } catch (e) {
    if (e.name === 'TimeoutError') return `não consegui confirmar (timeout: sem resposta em ${levou()})`;
    // só o código do erro: a mensagem do fetch pode trazer o cabeçalho, e com ele a chave
    const codigo = [e.cause?.code, e.code].find((c) => typeof c === 'string' && /^[A-Z][A-Z0-9_]*$/.test(c));
    return `não consegui confirmar (falha antes de chegar uma resposta: ${codigo ?? 'sem código'}, em ${levou()})`;
  }
}

const pasta = path.join(homedir(), '.deriva');
const arquivo = path.join(pasta, 'chaves.json');
let chaves = {};
try { chaves = JSON.parse(readFileSync(arquivo, 'utf8')); } catch { /* primeira vez */ }

console.log('As chaves não aparecem na tela. Cole e aperte Enter. Enter vazio mantém a que já existe.\n');
for (const [id, nome, onde] of [['openrouter', 'OpenRouter', 'sk-or-...'], ['nvidia', 'NVIDIA NIM', 'nvapi-...']]) {
  if (!PROVEDORES[id].ativo) continue;
  const nova = await perguntar(`${nome} (${onde})${chaves[id] ? ' [já salva]' : ''}: `);
  if (nova) chaves[id] = nova;
}

mkdirSync(pasta, { recursive: true });
writeFileSync(arquivo, JSON.stringify(chaves, null, 2), { mode: 0o600 });
if (process.platform === 'win32') {
  try {
    execFileSync('icacls', [arquivo, '/inheritance:r', '/grant:r', `${userInfo().username}:F`], { stdio: 'ignore' });
  } catch { console.log('Aviso: não consegui restringir o arquivo ao seu usuário; ele ficou com as permissões padrão da sua pasta.'); }
}

console.log(`\nSalvo em ${arquivo}\n`);
for (const [id, nome] of [['openrouter', 'OpenRouter'], ['nvidia', 'NVIDIA NIM']]) {
  if (!PROVEDORES[id].ativo) { console.log(`${nome}: desativada (predio/nucleo/gratis.mjs)`); continue; }
  if (!chaves[id]) { console.log(`${nome}: sem chave`); continue; }
  console.log(`${nome}: testando (pode levar até ${ESPERA / 1000}s)...`);
  console.log(`${nome}: ${await testar(id, chaves[id])}`);
}
