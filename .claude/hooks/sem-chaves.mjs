// Hook PreToolUse: nenhum agente lê o arquivo de chaves dos modelos gratuitos. Só a central lê.
// Confere o caminho e o comando, por padrão de texto: barra o acesso direto, não um script feito para burlar.
import { readFileSync } from 'node:fs';

const e = JSON.parse(readFileSync(0, 'utf8')).tool_input ?? {};
const alvo = [e.file_path, e.notebook_path, e.path, e.pattern, e.glob, e.command].filter(Boolean).join('\n');
if (/\.deriva(?![\w-])/i.test(alvo)) {
  process.stderr.write('A pasta .deriva guarda as chaves dos modelos gratuitos e só a central a lê. Não tente outro caminho.');
  process.exit(2); // exit 2 bloqueia a ferramenta
}
