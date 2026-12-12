// O que está aberto nos arquivos do projeto: bugs por gravidade e posts esperando o dono.
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

const markdowns = (pasta) => {
  try {
    return readdirSync(pasta).filter((f) => f.endsWith('.md')).map((f) => readFileSync(path.join(pasta, f), 'utf8'));
  } catch { return []; }
};

export function pendencias(raiz) {
  const bugs = { critica: 0, alta: 0, media: 0, baixa: 0 };
  for (const texto of markdowns(path.join(raiz, 'qa', 'bugs'))) {
    if (/\*\*Status:\*\*\s*(resolvido|não é bug)/i.test(texto)) continue;
    const g = /\*\*Gravidade:\*\*\s*(\p{L}+)/u.exec(texto)?.[1].normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
    if (g in bugs) bugs[g]++;
  }
  const posts = markdowns(path.join(raiz, 'marketing', 'posts')).filter((t) => /AGUARDANDO APROVA/i.test(t)).length;
  return { bugs, posts };
}
