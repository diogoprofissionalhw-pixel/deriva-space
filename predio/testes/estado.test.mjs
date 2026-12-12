// node --test predio/testes/
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { resumirEvento } from '../nucleo/resumo.mjs';
import { aplicar, criarEstado, fotografar } from '../nucleo/estado.mjs';

const agentes = [{ nome: 'roteirista', area: 'marketing' }, { nome: 'lider-qa', area: 'qa' }];
const rodar = (eventos, agora = 10_000) => {
  const e = criarEstado(agentes);
  eventos.forEach((ev, n) => aplicar(e, { t: 1000 + n, s: 's1', ...ev }));
  return Object.fromEntries(fotografar(e, agora).map((a) => [a.id, a]));
};

test('ciclo de um subagente com aprovação e passagem de tarefa', () => {
  const base = [
    { ev: 'PreToolUse', f: 'Agent', alvo: 'roteirista', desc: 'Roteiro' },
    { ev: 'SubagentStart', ag: 'roteirista', aid: 'a1' },
    { ev: 'PermissionRequest', ag: 'roteirista', aid: 'a1', f: 'Bash', d: 'git push' },
  ];
  assert.equal(rodar(base).roteirista.estado, 'esperando');
  assert.equal(rodar(base).roteirista.tarefa, 'Roteiro');
  const depois = rodar([...base,
    { ev: 'PostToolUse', ag: 'roteirista', aid: 'a1', f: 'Write', arq: 'marketing/x.md' },
    { ev: 'SubagentStop', ag: 'roteirista', aid: 'a1', res: 'pronto' },
    { ev: 'SubagentStart', ag: 'lider-qa', aid: 'a2' },
  ]);
  assert.equal(depois.roteirista.estado, 'passando');
  assert.equal(depois.roteirista.passandoPara, 'lider-qa');
  assert.equal(depois.roteirista.resultado, 'pronto');
  assert.equal(depois.roteirista.arquivos[0].arquivo, 'marketing/x.md');
  assert.equal(depois['lider-qa'].estado, 'trabalhando');
});

test('erro, origem autônoma, falta de sinal e visitante', () => {
  const r = rodar([{ ev: 'StopFailure', ag: 'roteirista', erro: 'rate_limit', tarefa: 't1' }, { ev: 'SubagentStart', ag: 'Explore', aid: 'x' }]);
  assert.equal(r.roteirista.estado, 'erro');
  assert.equal(r.roteirista.origem, 'autonoma');
  assert.equal(r.Explore.area, 'visitante');
  const tarde = rodar([{ ev: 'SubagentStart', ag: 'roteirista', aid: 'a1' }], 60 * 60_000);
  assert.equal(tarde.roteirista.estado, 'parado');
});

test('o resumo não leva conteúdo de arquivo nem segredo', () => {
  const l = resumirEvento({ hook_event_name: 'PreToolUse', session_id: 's', tool_name: 'Write', tool_input: { file_path: 'C:/p/qa/a.md', content: 'CONTEUDO' } }, {}, 'C:/p');
  assert.ok(!JSON.stringify(l).includes('CONTEUDO'));
  const c = resumirEvento({ hook_event_name: 'PreToolUse', session_id: 's', tool_name: 'Bash', tool_input: { command: 'curl -H "Authorization: Bearer abcdef123456" x?token=zzzzzzzzz gho_abcdefghij1234 a@b.com' } });
  for (const s of ['abcdef123456', 'zzzzzzzzz', 'gho_abc', 'a@b.com']) assert.ok(!c.d.includes(s), c.d);
});

test('tarefa da central: nome estável, selo pelo tipo e nada reabre depois do fim', () => {
  const estado = criarEstado([{ nome: 'roteirista', area: 'marketing' }]);
  const base = { s: 'x', ag: 'roteirista', tarefa: 't1', orig: 'agenda' };
  const t = Date.now();
  const ver = () => fotografar(estado, t + 100).find((a) => a.id === 'roteirista');
  aplicar(estado, { ...base, t, ev: 'UserPromptSubmit', desc: 'Escrever o roteiro' });
  aplicar(estado, { ...base, t: t + 1, ev: 'UserPromptSubmit' });
  assert.equal(ver().tarefa, 'Escrever o roteiro');
  assert.equal(ver().origem, 'autonoma');
  aplicar(estado, { ...base, t: t + 2, ev: 'TarefaFim', res: 'pronto' });
  aplicar(estado, { ...base, t: t + 2, ev: 'PostToolUse', f: 'Read' });
  assert.equal(ver().estado, 'parado');
  aplicar(estado, { ...base, t: t + 3, orig: 'pedido', ev: 'UserPromptSubmit', desc: 'De novo' });
  assert.equal(ver().estado, 'trabalhando');
  assert.equal(ver().origem, 'manual');
});

test('o orquestrador distribui da cobertura e ninguém passa tarefa de colega', () => {
  const eventos = [
    { ev: 'PreToolUse', ag: 'orquestrador', f: 'Agent', alvo: 'roteirista', desc: 'Roteiro' },
    { ev: 'SubagentStart', ag: 'roteirista', aid: 'a1' },
    { ev: 'SubagentStop', ag: 'roteirista', aid: 'a1', res: 'pronto' },
    { ev: 'PreToolUse', ag: 'orquestrador', f: 'Agent', alvo: 'lider-qa', desc: 'Plano' },
    { ev: 'SubagentStart', ag: 'lider-qa', aid: 'a2' },
  ];
  const r = rodar(eventos);
  assert.equal(r.orquestrador.area, 'direcao');
  assert.equal(r.orquestrador.estado, 'trabalhando');
  assert.equal(r.orquestrador.distribuindo.para, 'lider-qa');
  assert.equal(r.roteirista.estado, 'parado');
  assert.equal(rodar(eventos, 60_000).orquestrador.distribuindo, undefined);
});
