// Hook PreToolUse: quem lê texto de fora (comentários, métricas) só usa Read, Write e Edit, e só na
// comunidade e nas métricas. Um comentário que tente dar ordens não alcança o resto do projeto.
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const AGENTES = new Set(['gestor-comunidade', 'analista-metricas']);
const PERMITIDOS = ['marketing/comunidade', 'marketing/metricas.md'];
const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

const norm = (p) => (process.platform === 'win32' ? p.toLowerCase() : p);
const dentro = (alvo, base) => norm(alvo) === norm(base) || norm(alvo).startsWith(norm(base) + path.sep);

/** Caminho real, seguindo atalhos do pedaço que já existe. */
function real(p) {
  let existe = p;
  const resto = [];
  while (!existsSync(existe) && path.dirname(existe) !== existe) { resto.unshift(path.basename(existe)); existe = path.dirname(existe); }
  return path.join(realpathSync.native(existe), ...resto);
}

function barrar(texto) {
  process.stderr.write(texto);
  process.exit(2); // exit 2 bloqueia a ferramenta
}

let agente;
try {
  const dados = JSON.parse(readFileSync(0, 'utf8'));
  agente = dados.agent_type;
  if (!AGENTES.has(agente)) process.exit(0);
  const alvo = ['Read', 'Write', 'Edit'].includes(dados.tool_name) ? dados.tool_input?.file_path : undefined;
  const completo = alvo && real(path.resolve(dados.cwd ?? RAIZ, alvo));
  if (!completo || !PERMITIDOS.some((p) => dentro(completo, path.join(real(RAIZ), p)))) {
    barrar(`${agente} só usa Read, Write e Edit em marketing/comunidade/ e marketing/metricas.md (${alvo ?? dados.tool_name}). Não tente outro caminho: se precisar de mais, diga ao dono.`);
  }
} catch (e) {
  barrar(`Falha no hook so-pastas: ${e.message}`);
}
