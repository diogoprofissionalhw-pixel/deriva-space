// Limite diário de tokens: contagem, gratuito, meia-noite de Brasília, parada, escolhas, prazo e regra de 3.
import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { Limite, PRAZO_PEDIDO, UsoDoStream, diaDe, familiaDoModelo, lerConfig, regraDeTres, somarLog } from '../nucleo/limite.mjs';
import { Tarefas } from '../nucleo/tarefas.mjs';

const testes = path.dirname(fileURLToPath(import.meta.url));
const pasta = mkdtempSync(path.join(tmpdir(), 'predio-limite-'));
after(() => rmSync(pasta, { recursive: true, force: true }));

const novoLimite = (config = { limite_base_tokens: 1000, percentual_base: 15, degrau: 15 }, inicio = Date.parse('2026-12-20T15:00:00Z')) => {
  const dados = mkdtempSync(path.join(pasta, 'd-'));
  const relogio = { t: inicio };
  const l = new Limite({ dados, configuracao: () => config, agora: () => relogio.t });
  return { l, relogio, dados };
};

// ---------- contagem ----------

test('soma entrada + saída + criação de cache; a leitura de cache fica à parte', () => {
  const { l } = novoLimite();
  l.registrar({ agente: 'roteirista', modelo: 'claude-haiku-5-5', entrada: 10, saida: 20, criacao: 30, leitura: 5000 });
  l.registrar({ agente: 'roteirista', modelo: 'claude-haiku-5-5', entrada: 1, saida: 2, criacao: 3, leitura: 100 });
  const r = l.resumo();
  assert.equal(r.total, 66);
  assert.equal(r.leitura, 5100);
  assert.equal(r.agentes[0].tokens, 66);
});

test('o detalhe sai em ordem de quem mais gastou', () => {
  const { l } = novoLimite();
  l.registrar({ agente: 'a', entrada: 5 });
  l.registrar({ agente: 'b', entrada: 50 });
  l.registrar({ agente: 'c', entrada: 20 });
  assert.deepEqual(l.resumo().agentes.map((a) => a.nome), ['b', 'c', 'a']);
});

test('tarefa do modelo gratuito aparece à parte e nunca entra no limite', () => {
  const { l } = novoLimite();
  l.registrar({ agente: 'x', entrada: 100 });
  l.registrarGratis({ agente: 'gestor-comunidade', tokens: 999_999, modelo: 'z-ai/glm:free' });
  const r = l.resumo();
  assert.equal(r.total, 100);
  assert.equal(r.gratis, 999_999);
  assert.equal(r.parado, false);
  assert.equal(l.registrar({ agente: 'x', entrada: 1 }), false, 'gratuito não faz estourar');
  // a tarefa da central avisa o contador pelo mesmo caminho
  const avisos = [];
  Tarefas.prototype.contarGratis.call({ aoUsar: (u) => avisos.push(u) }, { id: 't1' }, 'relator-bugs', [{ modelo: 'm', tokens: 7 }]);
  assert.deepEqual(avisos, [{ gratis: true, agente: 'relator-bugs', tarefa: 't1', modelo: 'm', tokens: 7 }]);
});

test('o log guarda o modelo de cada registro (haiku, sonnet, opus)', () => {
  const { l, dados } = novoLimite();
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

// ---------- degraus e config ----------

test('o limite do dia sobe em degraus: 15%, 30%, 45%, cada um vale limite_base_tokens', () => {
  const { l } = novoLimite({ limite_base_tokens: 1000, percentual_base: 15, degrau: 15 });
  assert.equal(l.limite, 1000);
  assert.equal(l.percentual(), 15);
  l.registrar({ agente: 'a', entrada: 1000 });
  l.estourar([]);
  l.continuar();
  assert.equal(l.limite, 2000);
  assert.equal(l.resumo().degrau, 30);
  assert.equal(l.resumo().proximoDegrau, 45);
});

test('limite.json inválido ou ausente cai no padrão', () => {
  assert.deepEqual(lerConfig(path.join(pasta, 'nao-existe.json')), { limite_base_tokens: 300_000, percentual_base: 15, degrau: 15 });
  const ruim = path.join(pasta, 'ruim.json');
  writeFileSync(ruim, JSON.stringify({ limite_base_tokens: -5, percentual_base: 'x', degrau: 10 }));
  assert.deepEqual(lerConfig(ruim), { limite_base_tokens: 300_000, percentual_base: 15, degrau: 10 });
  assert.deepEqual(JSON.parse(readFileSync(path.join(testes, '..', 'limite.json'), 'utf8')), { limite_base_tokens: 300_000, percentual_base: 15, degrau: 15 });
});

// ---------- meia-noite de Brasília ----------

test('o contador zera à meia-noite de Brasília (03:00 UTC), volta ao 1º degrau e sobrevive a reinício', () => {
  assert.equal(diaDe(Date.parse('2026-12-20T02:59:59Z')), '2026-12-19');
  assert.equal(diaDe(Date.parse('2026-12-20T03:00:00Z')), '2026-12-20');
  const { l, relogio, dados } = novoLimite(undefined, Date.parse('2026-12-20T02:50:00Z'));
  l.registrar({ agente: 'a', entrada: 1500 });
  l.estourar(['t1']);
  l.continuar();
  assert.equal(l.resumo().degrau, 30);
  // reinício da central no mesmo dia: o contador continua
  const reaberto = new Limite({ dados, configuracao: () => l.config, agora: () => relogio.t });
  assert.equal(reaberto.resumo().total, 1500);
  assert.equal(reaberto.resumo().degrau, 30);
  // 23:59 de Brasília ainda é o mesmo dia
  relogio.t = Date.parse('2026-12-20T02:59:59Z');
  assert.equal(reaberto.virouDia(), false);
  // meia-noite
  relogio.t = Date.parse('2026-12-20T03:00:00Z');
  assert.equal(reaberto.virouDia(), true);
  const r = reaberto.resumo();
  assert.deepEqual([r.total, r.degrau, r.leitura, r.gratis, r.agentes.length, r.parado, r.pedido], [0, 15, 0, 0, 0, false, null]);
});

// ---------- estourar, escolhas e prazo ----------

test('bater no limite abre o pedido uma vez só; continuar sobe o degrau e devolve as pausadas', () => {
  const { l } = novoLimite();
  assert.equal(l.registrar({ agente: 'a', entrada: 999 }), false);
  assert.equal(l.registrar({ agente: 'a', entrada: 1 }), true, 'bateu em 1000');
  l.estourar(['t1', 't2']);
  assert.equal(l.registrar({ agente: 'a', entrada: 50 }), false, 'não pede de novo enquanto há pedido');
  assert.equal(l.bloqueado, true);
  assert.equal(l.resumo().pedido !== null, true);
  const voltar = l.continuar();
  assert.deepEqual(voltar, ['t1', 't2']);
  assert.equal(l.bloqueado, false);
  assert.equal(l.limite, 2000);
  assert.equal(l.registrar({ agente: 'a', entrada: 950 }), true, 'no novo degrau, estoura de novo em 2000');
});

test('"Parar até amanhã" mantém tudo parado até o contador zerar', () => {
  const { l, relogio } = novoLimite();
  l.registrar({ agente: 'a', entrada: 1000 });
  l.estourar(['t1']);
  l.pararAteAmanha();
  assert.equal(l.bloqueado, true);
  assert.equal(l.resumo().pedido, null);
  assert.throws(() => l.continuar(), /pedido/);
  relogio.t += 12 * 3_600_000; // 03:00 UTC do dia seguinte já passou
  assert.equal(l.bloqueado, false);
  assert.equal(l.resumo().total, 0);
});

test('sem resposta em 30 minutos vale "Parar até amanhã"', () => {
  const { l, relogio } = novoLimite();
  l.registrar({ agente: 'a', entrada: 1000 });
  l.estourar(['t1']);
  relogio.t += PRAZO_PEDIDO - 1;
  assert.equal(l.vencer(), false);
  assert.notEqual(l.resumo().pedido, null);
  relogio.t += 1;
  assert.equal(l.vencer(), true);
  assert.equal(l.resumo().pedido, null);
  assert.equal(l.bloqueado, true);
  assert.throws(() => l.continuar(), /pedido/);
});

// ---------- regra de 3 e calibração ----------

test('regra de 3: tokens_por_1_porcento e limite_base_tokens', () => {
  const r = regraDeTres(42_000, 10, 14);
  assert.equal(r.por1, 10_500);
  assert.equal(r.base, 157_500); // 10.500 × 15
  assert.throws(() => regraDeTres(1000, 14, 14), /maior/);
  assert.throws(() => regraDeTres(1000, 20, 10), /maior/);
  assert.throws(() => regraDeTres(0, 10, 14), /tokens/);
});

test('somarLog conta só o intervalo e ignora o gratuito', () => {
  const arq = path.join(pasta, 'log.jsonl');
  writeFileSync(arq, [
    { t: 100, entrada: 5 }, { t: 200, entrada: 10, saida: 10, criacao: 10, leitura: 999 }, { t: 250, gratis: 5000 }, { t: 400, entrada: 7 },
  ].map((x) => JSON.stringify(x)).join('\n'));
  assert.equal(somarLog(arq, 150, 300), 30);
});

test('calibrar mostra o valor, pede confirmação e só grava com "s"', () => {
  const { dados } = novoLimite();
  const config = path.join(pasta, 'cal.json');
  writeFileSync(config, JSON.stringify({ limite_base_tokens: 300_000, percentual_base: 15, degrau: 15 }));
  writeFileSync(path.join(dados, 'limite-marcador.json'), JSON.stringify({ t: 1000 }));
  writeFileSync(path.join(dados, 'limite-registros.jsonl'), [{ t: 2000, entrada: 40_000, saida: 1000, criacao: 1000 }, { t: 3000, gratis: 99_999 }].map((x) => JSON.stringify(x)).join('\n'));
  const env = { ...process.env, PREDIO_DADOS: dados, PREDIO_LIMITE: config };
  const cli = path.join(testes, '..', 'limite.mjs');
  const rodar = (entrada) => spawnSync(process.execPath, [cli, 'calibrar', '10', '12'], { env, input: entrada, encoding: 'utf8' });

  let r = rodar('n\n');
  assert.match(r.stdout, /42\.000/); // tokens do intervalo
  assert.match(r.stdout, /21\.000/); // por 1%
  assert.match(r.stdout, /315\.000/); // × 15
  assert.equal(JSON.parse(readFileSync(config, 'utf8')).limite_base_tokens, 300_000, 'sem confirmação não grava');
  r = rodar('s\n');
  assert.equal(r.status ?? 0, 0);
  const gravado = JSON.parse(readFileSync(config, 'utf8'));
  assert.deepEqual(gravado, { limite_base_tokens: 315_000, percentual_base: 15, degrau: 15 });
  r = spawnSync(process.execPath, [cli, 'calibrar', '12', '12'], { env, input: 's\n', encoding: 'utf8' });
  assert.notEqual(r.status, 0);
  r = spawnSync(process.execPath, [cli, 'mostrar'], { env, encoding: 'utf8' });
  assert.match(r.stdout, /Hoje/);
});

// ---------- a central de verdade: parada em tempo real, continuar e parar ----------

const PORTA = 4320;
const BASE = `http://127.0.0.1:${PORTA}`;
let central;
let chave;
const LOG = path.join(pasta, 'falso.jsonl');
const centralDados = path.join(pasta, 'central-dados');
const PROJETO = path.join(pasta, 'projeto');
const configCentral = path.join(pasta, 'central-limite.json');

before(async () => {
  mkdirSync(PROJETO, { recursive: true });
  const git = (...a) => execFileSync('git', ['-C', PROJETO, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a]);
  git('init', '-q', '-b', 'main');
  writeFileSync(path.join(PROJETO, 'alvo.txt'), 'x');
  git('add', '-A');
  git('commit', '-qm', 'x');
  writeFileSync(configCentral, JSON.stringify({ limite_base_tokens: 1000, percentual_base: 15, degrau: 15 }));
  const env = {
    ...process.env, PREDIO_PROJETO: PROJETO, FALSO_PROJETO: PROJETO, PREDIO_PORTA: String(PORTA), PREDIO_DADOS: centralDados,
    PREDIO_AGENDA: path.join(pasta, 'agenda.json'), PREDIO_LIMITE: configCentral,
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
after(async () => {
  await post('/api/desligar').catch(() => {});
  central?.kill();
});

const post = (rota, corpo = {}) => fetch(BASE + rota, { method: 'POST', headers: { 'content-type': 'application/json', 'x-predio-chave': chave }, body: JSON.stringify(corpo) });
const estado = async () => (await (await fetch(`${BASE}/api/estado`)).json()).central;
const registro = () => { try { return readFileSync(LOG, 'utf8').trim().split('\n').map(JSON.parse); } catch { return []; } };
const vivo = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
async function ate(condicao, oque) {
  for (let i = 0; i < 300; i++) {
    const r = await condicao();
    if (r) return r;
    await new Promise((ok) => setTimeout(ok, 100));
  }
  throw new Error(`não aconteceu: ${oque}`);
}

test('na central: conta cada mensagem sem duplicar, para em tempo real ao estourar e a mesa aparece mesmo sem "Pedir aprovação"', async () => {
  assert.equal((await post('/api/modo', { pedir: false })).status, 200);
  assert.equal((await post('/api/ligar', { modo: 'nova', agente: 'revisor-conteudo', pedido: 'gastar 500 dormir' })).status, 200);
  // 10 + 100 + 500 (principal, repetida em 3 linhas) e 2 + 30 + 50 (subagente) = 692; leitura 1000 não conta
  let c = await ate(async () => { const e = await estado(); return e.limite.total === 692 && e; }, 'contador em 692');
  assert.equal(c.limite.leitura, 1000);
  assert.equal(c.limite.percentual, 69);
  assert.deepEqual(c.limite.agentes.map((a) => [a.nome, a.tokens]), [['revisor-conteudo', 610], ['roteirista', 82]]);
  assert.equal(c.limite.parado, false);
  const primeiro = registro().find((l) => l.pid).pid;

  // a segunda tarefa leva o contador a 692 + 592 = 1284 > 1000, ainda sem nenhum result: a parada é em tempo real
  assert.equal((await post('/api/nova', { agente: 'testador-equilibrio', pedido: 'gastar 400 dormir' })).status, 200);
  c = await ate(async () => { const e = await estado(); return e.limite.pedido && e; }, 'pedido do limite aberto');
  const pids = registro().filter((l) => l.pid).map((l) => l.pid);
  await ate(() => pids.every((p) => !vivo(p)), 'os dois processos mortos');
  assert.equal(primeiro && !vivo(primeiro), true);
  assert.equal(c.ligada, false);
  assert.equal(c.pedirAprovacao, false, 'o pedido aparece com "Pedir aprovação" desligado');
  // a parada vem na mensagem que cruza o limite, não no fim da tarefa: o total fica entre 1000 e 1284
  assert.ok(c.limite.total >= 1000 && c.limite.total <= 1284, `total ${c.limite.total}`);
  assert.equal(c.limite.proximoDegrau, 30);
  assert.equal(c.tarefas.filter((t) => t.status === 'interrompida').length, 2);
  // bloqueado: nada novo começa
  assert.equal((await post('/api/ligar', { modo: 'continuar' })).status, 400);
  assert.equal((await post('/api/nova', { agente: 'roteirista', pedido: 'feito' })).status, 400);
});

test('na central: "Continuar até 30%" sobe um degrau e retoma as pausadas; depois "Parar até amanhã" segura tudo', async () => {
  assert.equal((await post('/api/limite/continuar')).status, 200);
  let c = await ate(async () => { const e = await estado(); return e.tarefas.filter((t) => t.status === 'concluida').length >= 2 && e; }, 'as duas tarefas retomadas e concluídas');
  assert.equal(c.limite.degrau, 30);
  assert.equal(c.limite.limite, 2000);
  assert.equal(c.limite.pedido, null);
  assert.equal(c.ligada, true);
  assert.equal(registro().filter((l) => l.args?.includes('--resume')).length, 2);

  // passa de 2000 de novo
  assert.equal((await post('/api/nova', { agente: 'analista-metricas', pedido: 'gastar 1500 dormir' })).status, 200);
  c = await ate(async () => { const e = await estado(); return e.limite.pedido && e; }, 'segundo pedido');
  assert.ok(c.limite.total >= 2000, `total ${c.limite.total}`);
  assert.equal(c.ligada, false);

  assert.equal((await post('/api/limite/parar')).status, 200);
  c = await estado();
  assert.equal(c.limite.pedido, null);
  assert.equal(c.limite.parado, true);
  assert.equal(c.ligada, false);
  assert.equal(c.tarefas.at(-1).status, 'interrompida');
  assert.equal((await post('/api/ligar', { modo: 'continuar' })).status, 400, 'segue parado até amanhã');
  assert.equal((await post('/api/limite/continuar')).status, 400, 'não há mais pedido para responder');
  // o contador sobrevive a reinício: está em dados/
  const salvo = JSON.parse(readFileSync(path.join(centralDados, 'limite-uso.json'), 'utf8'));
  assert.equal(salvo.total, c.limite.total);
});
