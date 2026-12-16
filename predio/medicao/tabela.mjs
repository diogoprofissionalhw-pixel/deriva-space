// Compara predio/dados/medicao/antes.json com depois.json e grava a tabela em comparacao.md.
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const media = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
const reducao = (a, d) => {
  if (!a) return '—';
  const p = Math.round((1 - d / a) * 100);
  return p >= 0 ? `-${p}%` : `+${-p}%`;
};
const mil = (n) => Math.round(n).toLocaleString('pt-BR');
const usd = (n) => `US$ ${n.toFixed(4).replace('.', ',')}`;
const seg = (n) => `${n.toFixed(1).replace('.', ',')} s`;

export function imprimir(pasta) {
  const ler = (nome) => { try { return JSON.parse(readFileSync(path.join(pasta, `${nome}.json`), 'utf8')); } catch { return null; } };
  const antes = ler('antes');
  const depois = ler('depois');
  if (!antes || !depois) {
    console.log(`Falta a medição "${antes ? 'depois' : 'antes'}".`);
    return;
  }
  const linhas = [
    '| Tarefa | Tokens Claude (antes → depois) | Tempo (antes → depois) | Custo equivalente (antes → depois) | Qualidade (antes → depois) | Modelo depois |',
    '|---|---|---|---|---|---|',
  ];
  const tot = { ta: 0, td: 0, sa: 0, sd: 0, ca: 0, cd: 0, qa: [0, 0], qd: [0, 0] };
  const falhas = [];
  for (const [id, a] of Object.entries(antes.tarefas)) {
    const d = depois.tarefas[id];
    if (!d) continue;
    const m = (t, k) => media(t.rodadas.map((r) => r[k]));
    const q = (t) => [t.rodadas.reduce((n, r) => n + r.checagens.filter((c) => c.ok).length, 0), t.rodadas.reduce((n, r) => n + r.checagens.length, 0)];
    const [ta, td, sa, sd, ca, cd] = [m(a, 'tokens'), m(d, 'tokens'), m(a, 'segundos'), m(d, 'segundos'), m(a, 'custo'), m(d, 'custo')];
    const [qa, qd] = [q(a), q(d)];
    tot.ta += ta; tot.td += td; tot.sa += sa; tot.sd += sd; tot.ca += ca; tot.cd += cd;
    tot.qa[0] += qa[0]; tot.qa[1] += qa[1]; tot.qd[0] += qd[0]; tot.qd[1] += qd[1];
    const usados = new Map();
    for (const r of d.rodadas) {
      const nome = r.modelo ? `${r.modelo.modelo} (${r.modelo.provedor})` : 'Claude (voltou)';
      usados.set(nome, (usados.get(nome) ?? 0) + 1);
    }
    linhas.push(`| ${a.nome} | ${mil(ta)} → ${mil(td)} (${reducao(ta, td)}) | ${seg(sa)} → ${seg(sd)} (${reducao(sa, sd)}) | ${usd(ca)} → ${usd(cd)} (${reducao(ca, cd)}) | ${qa[0]}/${qa[1]} → ${qd[0]}/${qd[1]} | ${[...usados].map(([n, v]) => `${n} ×${v}`).join(', ')} |`);
    for (const [quando, t] of [['antes', a], ['depois', d]]) {
      t.rodadas.forEach((r, i) => r.checagens.filter((c) => !c.ok).forEach((c) => falhas.push(`- ${a.nome}, ${quando}, rodada ${i + 1}: ${c.nome}`)));
    }
  }
  linhas.push(`| **Total, uma vez cada** | **${mil(tot.ta)} → ${mil(tot.td)} (${reducao(tot.ta, tot.td)})** | **${seg(tot.sa)} → ${seg(tot.sd)} (${reducao(tot.sa, tot.sd)})** | **${usd(tot.ca)} → ${usd(tot.cd)} (${reducao(tot.ca, tot.cd)})** | **${tot.qa[0]}/${tot.qa[1]} → ${tot.qd[0]}/${tot.qd[1]}** | |`);
  const texto = [
    `Médias de 3 rodadas. Antes: ${antes.quando.slice(0, 10)}. Depois: ${depois.quando.slice(0, 10)}.`,
    'Tokens do Claude = entrada + cache + saída. Se uma rodada voltou para o Claude, o gasto dela está no "depois".',
    '', ...linhas, '',
    falhas.length ? `Checagens de qualidade que falharam:\n${falhas.join('\n')}` : 'Todas as checagens de qualidade passaram.',
    '', `Respostas completas para ler lado a lado: ${path.join(pasta, 'antes')} e ${path.join(pasta, 'depois')}`, '',
  ].join('\n');
  writeFileSync(path.join(pasta, 'comparacao.md'), texto);
  console.log(`\n${texto}`);
}
