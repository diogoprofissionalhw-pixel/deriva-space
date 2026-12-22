// Contador diário de tokens: contagem, gratuito, stream sem duplicar, meia-noite de Brasília, e a central que nunca para por gasto.
import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { Contador, UsoDoStream, diaDe, familiaDoModelo } from '../nucleo/contador.mjs';
import { Tarefas } from '../nucleo/tarefas.mjs';

const testes = path.dirname(fileURLToPath(import.meta.url));
const pasta = mkdtempSync(path.join(tmpdir(), 'predio-contador-'));

const novoContador = (inicio = Date.parse('2026-12-20T15:00:00Z')) => {
  const dados = mkdtempSync(path.join(pasta, 'd-'));
  const relogio = { t: inicio };
  const l = new Contador({ dados, agora: () => relogio.t });
  return { l, relogio, dados };
};

// ---------- contagem ----------

test('soma entrada + saída + criação de cache; a leitura de cache fica à parte', () => {
  const { l } = novoContador();
  l.registrar({ agente: 'roteirista', modelo: 'claude-haiku-5-5', entrada: 10, saida: 20, criacao: 30, leitura: 5000 });
  l.registrar({ agente: 'roteirista', modelo: 'claude-haiku-5-5', entrada: 1, saida: 2, criacao: 3, leitura: 100 });
  const r = l.resumo();
  assert.equal(r.total, 66);
  assert.equal(r.leitura, 5100);
  assert.equal(r.agentes[0].tokens, 66);
});

test('o detalhe sai em ordem de quem mais gastou', () => {
  const { l } = novoContador();
  l.registrar({ agente: 'a', entrada: 5 });
  l.registrar({ agente: 'b', entrada: 50 });
  l.registrar({ agente: 'c', entrada: 20 });
  assert.deepEqual(l.resumo().agentes.map((a) => a.nome), ['b', 'c', 'a']);
});

test('tarefa do modelo gratuito aparece à parte, fora do total do Claude', () => {
  const { l } = novoContador();
  l.registrar({ agente: 'x', entrada: 100 });
  l.registrarGratis({ agente: 'gestor-comunidade', tokens: 999_999, modelo: 'z-ai/glm:free' });
  const r = l.resumo();
  assert.equal(r.total, 100);
  assert.equal(r.gratis, 999_999);
  // a tarefa da central avisa o contador pelo mesmo caminho
  const avisos = [];
  Tarefas.prototype.contarGratis.call({ aoUsar: (u) => avisos.push(u) }, { id: 't1' }, 'relator-bugs', [{ modelo: 'm', tokens: 7 }]);
  assert.deepEqual(avisos, [{ gratis: true, agente: 'relator-bugs', tarefa: 't1', modelo: 'm', tokens: 7 }]);
});

test('o log guarda o modelo de cada registro (haiku, sonnet, opus)', () => {
  const { l, dados } = novoContador();
  l.registrar({ agente: 'a', modelo: 'claude-haiku-5-5', entrada: 1 });
  l.registrar({ agente: 'a', modelo: 'claude-sonnet-5-5', entrada: 1 });
  l.registrar({ agente: 'a', modelo: 'claude-opus-5-5', entrada: 1 });
  const linhas = readFileSync(path.join(dados, 'limite-registros.jsonl'), 'utf8').trim().split('\n').map(JSON.parse);
  assert.deepEqual(linhas.map((x) => x.modelo), ['haiku', 'sonnet', 'opus']);
  assert.equal(linhas[0].modeloCompleto, 'claude-haiku-5-5');
  assert.equal(familiaDoModelo('qualquer-coisa'), 'outro');
});

// ---------- stream-json: tempo real, sem duplicar, subagentes ----------

const lerFixture = () => readFileSync(path.join(testes, 'fixtures', 'stream-real.jsonl'), 'utf8').trim().split('\n').map(JSON.parse);
const somar = (lista) => lista.reduce((t, u) => ({ entrada: t.entrada + u.entrada, saida: t.saida + u.saida, criacao: t.criacao + u.criacao, leitura: t.leitura + u.leitura }), { entrada: 0, saida: 0, criacao: 0, leitura: 0 });

test('stream de uma tarefa real (com subagente): conta uma vez, bate com o result e não perde o subagente', () => {
  const p = new UsoDoStream('orquestrador');
  const vistos = [];
  for (const m of lerFixture()) {
    const antes = vistos.length;
    vistos.push(...p.alimentar(m));
    // o result deste teste só confere: no stream real não sobra nada para somar
    if (m.type === 'result') assert.equal(vistos.length, antes, 'o result não somou por cima do que o stream já tinha contado');
  }
  const total = somar(vistos);
  const ultimo = lerFixture().filter((m) => m.type === 'result').at(-1).modelUsage['claude-haiku-5-5'];
  assert.deepEqual(total, { entrada: ultimo.inputTokens, saida: ultimo.outputTokens, criacao: ultimo.cacheCreationInputTokens, leitura: ultimo.cacheReadInputTokens });
  // as linhas repetidas da mesma mensagem não contam duas vezes: 4 mensagens (3 principais + 1 do subagente)
  assert.equal(p.vistas.size, 4);
});

test('a mensagem repetida em várias linhas e crescendo (message_start → message_delta) soma só a diferença', () => {
  const p = new UsoDoStream('x');
  const msg = (id, saida) => ({ type: 'assistant', message: { id, model: 'claude-haiku-5-5', usage: { input_tokens: 2, output_tokens: saida, cache_creation_input_tokens: 10, cache_read_input_tokens: 0 } } });
  const a = p.alimentar(msg('m1', 5));
  const b = p.alimentar(msg('m1', 5));
  const c = p.alimentar({ type: 'stream_event', event: { type: 'message_start', message: { id: 'm1', model: 'claude-haiku-5-5', usage: { input_tokens: 2, output_tokens: 5, cache_creation_input_tokens: 10 } } } });
  const d = p.alimentar({ type: 'stream_event', event: { type: 'message_delta', usage: { input_tokens: 2, output_tokens: 80, cache_creation_input_tokens: 10 } } });
  assert.deepEqual(b, []);
  assert.deepEqual(c, []);
  assert.equal(somar([...a, ...d]).saida, 80);
  assert.equal(somar([...a, ...d]).criacao, 10);
});

test('o subagente é atribuído a ele mesmo; o que só o result mostra é somado uma vez', () => {
  const p = new UsoDoStream('orquestrador');
  p.alimentar({ type: 'system', subtype: 'task_started', tool_use_id: 'T1', subagent_type: 'roteirista' });
  const sub = p.alimentar({ type: 'assistant', parent_tool_use_id: 'T1', message: { id: 'ms', model: 'claude-sonnet-5-5', usage: { input_tokens: 3, output_tokens: 7, cache_creation_input_tokens: 40, cache_read_input_tokens: 9 } } });
  assert.equal(sub[0].agente, 'roteirista');
  assert.equal(sub[0].modelo, 'claude-sonnet-5-5');
  // o result diz mais do que o stream mostrou (ex.: pensamento do subagente): só a diferença entra
  const resto = p.alimentar({ type: 'result', modelUsage: { 'claude-sonnet-5-5': { inputTokens: 3, outputTokens: 20, cacheCreationInputTokens: 40, cacheReadInputTokens: 9 } } });
  assert.deepEqual(somar(resto), { entrada: 0, saida: 13, criacao: 0, leitura: 0 });
  assert.equal(resto[0].agente, 'orquestrador');
  // um segundo result igual (cumulativo) não soma nada
  assert.deepEqual(p.alimentar({ type: 'result', modelUsage: { 'claude-sonnet-5-5': { inputTokens: 3, outputTokens: 20, cacheCreationInputTokens: 40, cacheReadInputTokens: 9 } } }), []);
});

// ---------- meia-noite de Brasília e reinício ----------

test('o contador zera à meia-noite de Brasília (03:00 UTC) e sobrevive a reinício', () => {
  assert.equal(diaDe(Date.parse('2026-12-20T02:59:59Z')), '2026-12-19');
  assert.equal(diaDe(Date.parse('2026-12-20T03:00:00Z')), '2026-12-20');
  const { l, relogio, dados } = novoContador(Date.parse('2026-12-20T02:50:00Z'));
  l.registrar({ agente: 'a', entrada: 1500 });
  // reinício da central no mesmo dia: o contador continua
  const reaberto = new Contador({ dados, agora: () => relogio.t });
  assert.equal(reaberto.resumo().total, 1500);
  relogio.t = Date.parse('2026-12-20T02:59:59Z');
  assert.equal(reaberto.virouDia(), false);
  relogio.t = Date.parse('2026-12-20T03:00:00Z');
  assert.equal(reaberto.virouDia(), true);
  const r = reaberto.resumo();
  assert.deepEqual([r.total, r.leitura, r.gratis, r.agentes.length], [0, 0, 0, 0]);
});

test('um arquivo do antigo limite (parado, degrau, pedido) continua o total e não deixa nada parado', () => {
  const dados = mkdtempSync(path.join(pasta, 'antigo-'));
  const t = Date.parse('2026-12-20T15:00:00Z');
  writeFileSync(path.join(dados, 'limite-uso.json'), JSON.stringify({
    dia: diaDe(t), total: 900_000, leitura: 5, gratis: 7, porAgente: { a: { entrada: 900_000, saida: 0, criacao: 0, leitura: 5 } },
    degrau: 3, pausadas: ['t1'], pedido: { criado: t, de: 3 }, parado: true,
  }));
  const l = new Contador({ dados, agora: () => t });
  assert.deepEqual(l.resumo(), { dia: diaDe(t), total: 900_000, leitura: 5, gratis: 7, agentes: [{ nome: 'a', tokens: 900_000, leitura: 5 }] });
  const salvo = JSON.parse(readFileSync(path.join(dados, 'limite-uso.json'), 'utf8'));
  assert.deepEqual(Object.keys(salvo).sort(), ['dia', 'gratis', 'leitura', 'porAgente', 'total']);
});

test('node predio/tokens.mjs mostra o gasto de hoje', () => {
  const { l, dados } = novoContador(Date.now());
  l.registrar({ agente: 'roteirista', entrada: 1234 });
  const r = spawnSync(process.execPath, [path.join(testes, '..', 'tokens.mjs')], { env: { ...process.env, PREDIO_DADOS: dados }, encoding: 'utf8' });
  assert.equal(r.status, 0);
  assert.match(r.stdout, /Hoje .*1\.234 tokens/);
  assert.match(r.stdout, /roteirista: 1\.234/);
});

// ---------- a central de verdade: conta e mostra, nunca para ----------

const PORTA = 4323;
const BASE = `http://127.0.0.1:${PORTA}`;
let central;
let chave;
const LOG = path.join(pasta, 'falso.jsonl');
const centralDados = path.join(pasta, 'central-dados');
const PROJETO = path.join(pasta, 'projeto');

before(async () => {
  mkdirSync(PROJETO, { recursive: true });
  const git = (...a) => execFileSync('git', ['-C', PROJETO, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a]);
  git('init', '-q', '-b', 'main');
  writeFileSync(path.join(PROJETO, 'alvo.txt'), 'x');
  git('add', '-A');
  git('commit', '-qm', 'x');
  // um contador já alto de hoje, como se o antigo limite tivesse parado tudo
  mkdirSync(centralDados, { recursive: true });
  writeFileSync(path.join(centralDados, 'limite-uso.json'), JSON.stringify({ dia: diaDe(Date.now()), total: 5_000_000, leitura: 0, gratis: 0, porAgente: {}, degrau: 1, pausadas: [], pedido: null, parado: true }));
  const env = {
    ...process.env, PREDIO_PROJETO: PROJETO, FALSO_PROJETO: PROJETO, PREDIO_PORTA: String(PORTA), PREDIO_DADOS: centralDados,
    PREDIO_AGENDA: path.join(pasta, 'agenda.json'),
    PREDIO_CHAVES: path.join(pasta, 'sem-chaves.json'), PREDIO_MODELOS: path.join(pasta, 'sem-modelos.json'),
    PREDIO_CLAUDE: path.join(testes, 'claude-falso.mjs'), PREDIO_SEM_GH: '1', FALSO_LOG: LOG,
  };
  writeFileSync(path.join(pasta, 'agenda.json'), '[]');
  await new Promise((ok, falha) => {
    central = spawn(process.execPath, [path.join(testes, '..', 'central.mjs')], { env, stdio: ['ignore', 'pipe', 'inherit'] });
    central.stdout.on('data', (d) => { const m = /#chave=([0-9a-f]+)/.exec(String(d)); if (m) { chave = m[1]; ok(); } });
    central.on('exit', (c) => falha(new Error(`central saiu (${c})`)));
  });
});
// desliga a central e só então apaga a pasta (no Windows ela segura os arquivos enquanto roda)
after(async () => {
  await post('/api/desligar').catch(() => {});
  if (central && central.exitCode === null) {
    const saiu = new Promise((ok) => central.once('exit', ok));
    central.kill();
    await saiu;
  }
  rmSync(pasta, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

const post = (rota, corpo = {}) => fetch(BASE + rota, { method: 'POST', headers: { 'content-type': 'application/json', 'x-predio-chave': chave }, body: JSON.stringify(corpo) });
const estado = async () => (await (await fetch(`${BASE}/api/estado`)).json()).central;
const registro = () => { try { return readFileSync(LOG, 'utf8').trim().split('\n').map(JSON.parse); } catch { return []; } };
async function ate(condicao, oque) {
  for (let i = 0; i < 300; i++) {
    const r = await condicao();
    if (r) return r;
    await new Promise((ok) => setTimeout(ok, 100));
  }
  throw new Error(`não aconteceu: ${oque}`);
}

test('na central: conta cada mensagem sem duplicar e nunca para por gasto, mesmo com milhões no dia', async () => {
  const base = 5_000_000;
  assert.equal((await post('/api/modo', { pedir: false })).status, 200);
  // o antigo "parado" não segura mais nada
  assert.equal((await post('/api/ligar', { modo: 'nova', agente: 'revisor-conteudo', pedido: 'gastar 500' })).status, 200);
  // 10 + 100 + 500 (principal, repetida em 3 linhas) e 2 + 30 + 50 (subagente) = 692; leitura 1000 fica à parte
  let c = await ate(async () => { const e = await estado(); return e.tokens.total === base + 692 && e.tarefas.some((t) => t.status === 'concluida') && e; }, 'contador em +692 e tarefa concluída');
  assert.equal(c.tokens.leitura, 1000);
  assert.deepEqual(c.tokens.agentes.map((a) => [a.nome, a.tokens]), [['revisor-conteudo', 610], ['roteirista', 82]]);
  assert.deepEqual(Object.keys(c.tokens).sort(), ['agentes', 'dia', 'gratis', 'leitura', 'total'], 'sem limite, degrau ou pedido');
  // um gasto enorme também passa direto: nada é interrompido
  assert.equal((await post('/api/nova', { agente: 'testador-equilibrio', pedido: 'gastar 3000000' })).status, 200);
  c = await ate(async () => { const e = await estado(); return e.tarefas.filter((t) => t.status === 'concluida').length >= 2 && e; }, 'segunda tarefa concluída');
  assert.equal(c.tokens.total, base + 692 + 3_000_192);
  assert.equal(c.ligada, true);
  assert.equal(c.tarefas.filter((t) => t.status === 'interrompida').length, 0);
  assert.equal((await post('/api/nova', { agente: 'roteirista', pedido: 'feito' })).status, 200, 'tarefa nova continua aceita');
  // as rotas do antigo limite não existem mais
  assert.equal((await post('/api/limite/continuar')).status, 404);
  assert.equal((await post('/api/limite/parar')).status, 404);
  // o contador fica em dados/ e sobrevive a reinício
  const salvo = JSON.parse(readFileSync(path.join(centralDados, 'limite-uso.json'), 'utf8'));
  assert.equal(salvo.total, c.tokens.total);
  assert.equal(registro().filter((l) => l.args?.includes('--resume')).length, 0);
});
