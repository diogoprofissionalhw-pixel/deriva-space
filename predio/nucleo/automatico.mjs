// O que a central aprova sozinha quando "Pedir aprovação" está desligado: tudo o que o Claude Code
// perguntaria, inclusive comandos com recursos de shell e caminhos fora do projeto. O que vale então
// são as regras de conduta no topo de cada agente. A trava que sobra é o push na main, no hook
// pre-push do git (hooks/git/); aqui só se segura o que desligaria essa trava.
import { existsSync, realpathSync } from 'node:fs';
import path from 'node:path';

const WIN = process.platform === 'win32';
// scripts compartilhados: com a aprovação ligada, mudar pede o dono
export const PROTEGIDAS = ['marketing/scripts', 'qa/lib'];

const norm = (p) => (WIN ? p.toLowerCase() : p);
const dentro = (alvo, pasta) => norm(alvo) === norm(pasta) || norm(alvo).startsWith(norm(pasta) + path.sep);

/** Caminho real, seguindo atalhos do pedaço que já existe. */
function real(p) {
  let existe = p;
  const resto = [];
  while (!existsSync(existe) && path.dirname(existe) !== existe) { resto.unshift(path.basename(existe)); existe = path.dirname(existe); }
  try { return path.join(realpathSync.native(existe), ...resto); } catch { return p; }
}

export function protegido(raiz, alvo) {
  const base = real(path.resolve(raiz));
  const caminho = real(path.resolve(base, alvo));
  return PROTEGIDAS.some((p) => dentro(caminho, path.join(base, p)));
}

const DESLIGA_A_TRAVA = /hooksPath|GIT_CONFIG_(COUNT|KEY|VALUE|PARAMETERS)/i;
const PULA_A_TRAVA = /\bpush\b[\s\S]*--no-verify|--no-verify[\s\S]*\bpush\b/i;

const MERGE_DE_PR = /\bgh\b[^;&|\n]*\b(pr\s+merge\b|api\b[^;&|\n]*\/merges?\b)/i;
const MERGE_NO_GIT = /\bgit\b[^;&|\n]*?\s(merge|pull)(?![-\w])/i;
const VAI_PARA_A_MAIN = /\b(checkout|switch)\b[^;&|\n]*\b(main|master)\b/i;

/** Um merge (ou pull) feito na main: `branch` é a do projeto, ou o próprio comando troca para a main. */
export function mergeNaMain(comando, branch) {
  return MERGE_NO_GIT.test(comando) && (/^(main|master)$/.test(branch) || VAI_PARA_A_MAIN.test(comando));
}

/** `{ auto: true }` ou `{ auto: false, motivo }`. */
export function avaliar({ ferramenta, entrada = {}, branch = '' }) {
  if (ferramenta === 'Pedido') return { auto: false, motivo: 'o agente pediu a sua aprovação' };
  if (ferramenta === 'PushNaMain') return { auto: false, motivo: 'push na main sempre pergunta' };
  if (ferramenta === 'MergeNaMain') return { auto: false, motivo: 'merge na main sempre pergunta' };
  const comando = String(entrada.command ?? '');
  if (MERGE_DE_PR.test(comando)) return { auto: false, motivo: 'merge de PR sempre pergunta' };
  if (mergeNaMain(comando, branch)) return { auto: false, motivo: 'merge na main sempre pergunta' };
  if (DESLIGA_A_TRAVA.test(comando) || PULA_A_TRAVA.test(comando)) return { auto: false, motivo: 'contorna a trava do push na main' };
  return { auto: true };
}
