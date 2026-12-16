// Checagem do pre-commit: bloqueia o commit se algum arquivo no stage tiver chave secreta.
// Chaves públicas do Supabase passam (sb_publishable_... e o JWT de role "anon").
// Nunca imprime o valor encontrado: só o arquivo, a linha e o tipo.
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const REGRAS = [
  ['chave secreta do Supabase (sb_secret_)', /\bsb_secret_[\w-]{16,}/],
  ['chave sk- (OpenAI, Anthropic, OpenRouter...)', /(?<![\w-])sk-(?=[\w-]*\d)[\w-]{20,}/],
  ['chave secreta do Stripe', /\b[sr]k_(?:live|test)_[A-Za-z0-9]{16,}/],
  ['chave da NVIDIA', /(?<![\w-])nvapi-[\w-]{20,}/],
  ['token do GitHub', /\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_\w{30,})/],
  ['chave da AWS', /\bAKIA[0-9A-Z]{16}\b/],
  ['chave do Google', /\bAIza[\w-]{35}/],
  ['token do Slack', /\bxox[baprs]-[\w-]{10,}/],
  ['chave privada', /-----BEGIN (?:[A-Z]+ )*PRIVATE KEY-----/],
];
const JWT = /\beyJ[\w-]{10,}\.(eyJ[\w-]{10,})\.[\w-]{10,}/g;
// Em arquivos de ambiente, o nome da variável também denuncia.
const ARQUIVO_DE_AMBIENTE = /(?:^|\/)(?:\.env(?:\..*)?|[^/]*\.env|\.dev\.vars)$/i;
const VARIAVEL_SECRETA = /^\s*(?:export\s+)?\w*(?:SECRET|SERVICE_ROLE|TOKEN|PASSWORD|PRIVATE|API_KEY)\w*\s*=\s*["']?([^"'\s#]+)/i;

export function achados(arquivo, texto) {
  const lista = [];
  texto.split('\n').forEach((linha, i) => {
    const tipos = new Set(REGRAS.filter(([, r]) => r.test(linha)).map(([t]) => t));
    for (const m of linha.matchAll(JWT)) {
      let role = null;
      try { role = JSON.parse(Buffer.from(m[1], 'base64url').toString()).role; } catch { /* não é JSON */ }
      if (role === 'service_role') tipos.add('service_role do Supabase');
      else if (role !== 'anon') tipos.add('token JWT');
    }
    const v = ARQUIVO_DE_AMBIENTE.test(arquivo) && VARIAVEL_SECRETA.exec(linha);
    if (v && !/^sb_publishable_/.test(v[1]) && !(v[1].startsWith('eyJ') && !tipos.size)) tipos.add('variável com nome de segredo preenchida');
    for (const t of tipos) lista.push(`${arquivo}:${i + 1}  ${t}`);
  });
  return lista;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const git = (args) => execFileSync('git', args, { maxBuffer: 256 * 1024 * 1024 });
  const lista = [];
  try {
    const nomes = git(['diff', '--cached', '--name-only', '-z', '--diff-filter=ACMRT']).toString().split('\0').filter(Boolean);
    for (const nome of nomes) {
      const blob = git(['cat-file', 'blob', `:${nome}`]);
      if (blob.subarray(0, 8000).includes(0)) continue; // binário
      lista.push(...achados(nome, blob.toString('utf8')));
    }
  } catch (e) {
    console.error(`Commit bloqueado: a checagem de chaves secretas não conseguiu rodar (${e.code ?? e.status ?? 'erro'}).`);
    process.exit(1);
  }
  if (lista.length) {
    console.error(`Commit bloqueado: parece haver chave secreta nestes arquivos (os valores não são mostrados):\n  ${lista.join('\n  ')}\nTire a chave do arquivo (e, se ela já foi para o GitHub, troque a chave). Se for alarme falso, fale com o dono.`);
    process.exit(1);
  }
}
