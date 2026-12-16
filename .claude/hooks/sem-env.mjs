// Hook PreToolUse: nenhum agente lê .env, .env.* nem arquivos de credenciais, por ferramenta de arquivo ou por comando.
// Confere o caminho e o comando, por padrão de texto: barra o acesso direto, não um script feito para burlar.
import { readFileSync } from 'node:fs';

const e = JSON.parse(readFileSync(0, 'utf8')).tool_input ?? {};
// No Grep, `pattern` é o texto procurado (pode ser ".env"); no Glob, é o caminho.
const caminhos = [e.file_path, e.notebook_path, e.path, e.glob, e.output_mode ? null : e.pattern].filter(Boolean).join('\n');
// Aspas, crases e escapes no meio do nome (.e'n'v, .e\nv) não servem de atalho.
const comando = String(e.command ?? '');
const alvos = [caminhos, comando, comando.replace(/['"`^\\]/g, '')];

const FIM = String.raw`(?=$|[\s/\\'"\x60;|&<>(),:=*?\]}])`;
const INI = String.raw`(?:^|[\s/\\'"\x60;|&<>(),:=@{\[])`;
const regras = [
  /(?<!\bprocess|\bmeta|\bDeno|\bBun)\.env(?![\w-])/i, // .env, .env.local, prod.env, HEAD:.env
  new RegExp(INI + String.raw`\.(?:e|en)[*?[]`, 'i'), // .e*, .en?
  new RegExp(INI + String.raw`\.(?:dev\.vars|npmrc|netrc|pgpass|git-credentials)` + FIM, 'i'),
  new RegExp(String.raw`(?:credentials?|secrets?|service[-_]?account[\w.-]*)\.(?:json|ya?ml|toml|ini)` + FIM, 'i'),
  new RegExp(String.raw`\bid_(?:rsa|ed25519|ecdsa|dsa)\b`, 'i'),
  new RegExp(String.raw`[\w*-]\.(?:pem|p12|pfx)` + FIM, 'i'),
];
// .key só em caminho: num comando, `obj.key` é código comum.
if (alvos.some((t) => regras.some((r) => r.test(t))) || /\.key$/im.test(caminhos)) {
  process.stderr.write('Arquivos .env e de credenciais deste projeto são bloqueados para os agentes. Não tente outro caminho: se precisar de algo deles, peça ao dono.');
  process.exit(2); // exit 2 bloqueia a ferramenta
}
