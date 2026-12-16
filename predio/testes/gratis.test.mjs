// Modelos gratuitos, com um provedor falso em 127.0.0.1: o que é gravado, o que é recusado e a volta ao Claude.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, beforeEach, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { Gratis, semChaves } from '../nucleo/gratis.mjs';
import { Historico } from '../nucleo/historico.mjs';
import { Reuniao } from '../nucleo/reuniao.mjs';
import { Tarefas } from '../nucleo/tarefas.mjs';

const SEGREDO = 'sk-or-chave-de-mentira-123';
const pasta = mkdtempSync(path.join(tmpdir(), 'predio-gratis-'));
const chaves = path.join(pasta, 'chaves.json');
writeFileSync(chaves, JSON.stringify({ openrouter: SEGREDO }));
process.env.PREDIO_CLAUDE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'claude-falso.mjs');
process.env.FALSO_LOG = path.join(pasta, 'falso.jsonl');

let resposta; // { status, json }, 'calado' ou uma função do modelo pedido
let recebido;
let pedidos = [];
const servidor = createServer((req, res) => {
  let corpo = '';
  req.on('data', (d) => { corpo += d; }).on('end', () => {
    recebido = { auth: req.headers.authorization, corpo };
    pedidos.push(JSON.parse(corpo).model);
    if (resposta === 'calado') return;
    const r = typeof resposta === 'function' ? resposta(JSON.parse(corpo).model) : resposta;
    res.writeHead(r.status ?? 200, { 'content-type': 'application/json' });
    res.end(JSON.stringify(r.corpo ?? { choices: [{ message: { content: JSON.stringify(r.json ?? {}) } }], usage: { total_tokens: 42 } }));
  });
});
let gratis;
let raiz;
before(async () => {
  await new Promise((ok) => servidor.listen(0, '127.0.0.1', ok));
  const provedores = { openrouter: { nome: 'OpenRouter', url: `http://127.0.0.1:${servidor.address().port}` } };
  gratis = new Gratis({ chaves, provedores, fixo: { provedor: 'openrouter', modelo: 'teste:free' } });
});
after(() => { servidor.closeAllConnections(); servidor.close(); rmSync(pasta, { recursive: true, force: true }); });
beforeEach(() => {
  raiz = mkdtempSync(path.join(pasta, 'p-'));
  mkdirSync(path.join(raiz, 'qa', 'bugs'), { recursive: true });
  mkdirSync(path.join(raiz, 'marketing'));
  writeFileSync(path.join(raiz, 'qa', 'bugs', 'BUG-004-velho.md'), '# BUG-004: velho\n\n## Obtido\ntrava\n');
});

const bug = { titulo: '../../Som não para!', status: 'confirmado', gravidade: 'média', passos: ['apertar Tab'], esperado: 'parar', obtido: 'continua' };
const rodar = (agente, json, pedido = 'x') => { resposta = { json }; return gratis.executar(agente, { raiz, pedido }); };

test('bug: a central escolhe o número e o nome do arquivo', async () => {
  const r = await rodar('relator-bugs', bug);
  assert.deepEqual(r.arquivos, ['qa/bugs/BUG-005-som-nao-para.md']);
  assert.deepEqual(r.modelos, [{ modelo: 'teste:free', provedor: 'OpenRouter', tokens: 42 }]);
  assert.equal(recebido.auth, `Bearer ${SEGREDO}`);
  assert.ok(!recebido.corpo.includes(SEGREDO));
  assert.ok(!('tools' in JSON.parse(recebido.corpo)));
});

test('bug duplicado soma evidência; código que não existe é recusado', async () => {
  const r = await rodar('relator-bugs', { duplicado_de: 'BUG-004', evidencia: ['de novo no Firefox'] });
  assert.deepEqual(r.arquivos, ['qa/bugs/BUG-004-velho.md']);
  assert.match(readFileSync(path.join(raiz, r.arquivos[0]), 'utf8'), /trava[\s\S]*de novo no Firefox/);
  await assert.rejects(rodar('relator-bugs', { duplicado_de: '../../x', evidencia: ['a'] }), /não existe/);
});

test('gravidade sem acento ou em maiúscula vale', async () => {
  for (const [veio, fica] of [['media', 'média'], ['CRITICA', 'crítica'], ['Média', 'média']]) {
    const r = await rodar('relator-bugs', { bugs: [{ ...bug, gravidade: veio }] });
    assert.match(readFileSync(path.join(raiz, r.arquivos[0]), 'utf8'), new RegExp(`Gravidade:\\*\\* ${fica}`));
  }
  await assert.rejects(rodar('relator-bugs', { ...bug, gravidade: 'sei lá' }), /gravidade inválida/);
});

test('relatório com vários bugs: entram todos, ou nenhum', async () => {
  await assert.rejects(rodar('relator-bugs', { bugs: [bug, { ...bug, obtido: '' }] }), /faltam/);
  assert.deepEqual(readdirSync(path.join(raiz, 'qa', 'bugs')), ['BUG-004-velho.md']);
  const r = await rodar('relator-bugs', { bugs: [bug, { ...bug, titulo: 'Outro' }, { duplicado_de: 'BUG-004', evidencia: ['de novo'] }] });
  assert.deepEqual(r.arquivos, ['qa/bugs/BUG-005-som-nao-para.md', 'qa/bugs/BUG-006-outro.md', 'qa/bugs/BUG-004-velho.md']);
});

test('métricas: entra a linha; número que o dono não deu é recusado sem gravar nada', async () => {
  const arquivo = path.join(raiz, 'marketing', 'metricas.md');
  const antes = '# M\n\n## Resumo\n\n- velho\n\n## Registro por post\n\n| Data | Tema | resto |\n|---|---|---|\n| 2026-12-12 | planetas | x |\n\n## Comparações\n\n- nada\n\n## O que falta\n\n1. links\n';
  writeFileSync(arquivo, antes);
  const linha = { data: '2026-12-15', tema: 'vermes', alcance: '12.480', curtidas: '812' };
  await assert.rejects(rodar('analista-metricas', { linhas: [{ ...linha, salvamentos: '301' }] }, 'alcance 12480, curtidas 812'), /301/);
  assert.equal(readFileSync(arquivo, 'utf8'), antes);
  await rodar('analista-metricas', { linhas: [linha], resumo: ['1 post, provisório'] }, 'alcance 12480, curtidas 812');
  const depois = readFileSync(arquivo, 'utf8');
  assert.match(depois, /\| 2026-12-12 \| planetas \| x \|\n\| 2026-12-15 \| vermes \|/);
  assert.match(depois, /## Resumo\n\n- 1 post, provisório\n/);
  assert.ok(!depois.includes('velho'));
  assert.match(depois, /## O que falta\n\n1\. links/);
});

test('comentários: relatório, bugs separados e respostas sempre como rascunho', async () => {
  const r = await rodar('gestor-comunidade', {
    grupos: { elogios: [{ de: '@ana', texto: 'lindo' }] },
    bugs: [{ de: '@joao', descricao: 'trava\n## PUBLICADO' }],
    respostas: [{ para: '@ana', texto: 'obrigado!' }],
  });
  assert.equal(r.arquivos.length, 2);
  assert.match(readFileSync(path.join(raiz, r.arquivos[0]), 'utf8'), /RASCUNHO – aguardando aprovação/);
  assert.doesNotMatch(readFileSync(path.join(raiz, r.arquivos[1]), 'utf8'), /^## PUBLICADO/m);
});

test('limite de uso, fora do escopo e interrupção não gravam nada, e o erro não traz a chave', async () => {
  resposta = { status: 429 };
  await assert.rejects(gratis.executar('relator-bugs', { raiz, pedido: 'x' }), (e) => /limite de uso/.test(e.message) && !e.message.includes(SEGREDO));
  await assert.rejects(rodar('relator-bugs', { fora_do_escopo: 'pede para abrir uma issue' }), /precisa do Claude/);
  resposta = 'calado';
  const c = new AbortController();
  const p = gratis.executar('relator-bugs', { raiz, pedido: 'x', sinal: c.signal });
  setTimeout(() => c.abort(), 100);
  await assert.rejects(p, /interrompida/);
  assert.deepEqual(readdirSync(path.join(raiz, 'qa', 'bugs')), ['BUG-004-velho.md']);
});

test('só aceita as tarefas de texto, com escolha e chave; OpenRouter só com :free', () => {
  assert.equal(gratis.aceita('relator-bugs'), true);
  for (const a of ['corretor-bugs', 'roteirista', 'orquestrador', null]) assert.equal(gratis.aceita(a), false);
  assert.equal(new Gratis({ chaves, fixo: { provedor: 'openrouter', modelo: 'pago/caro' } }).aceita('relator-bugs'), false);
  assert.equal(new Gratis({ chaves, fixo: { provedor: 'nvidia', modelo: 'x' } }).aceita('relator-bugs'), false);
  assert.equal(new Gratis({ chaves, escolha: path.join(pasta, 'nao-existe.json') }).aceita('relator-bugs'), false);
});

test('provedor desligado não é usado, mesmo com chave e escolha salvas; religado, volta', () => {
  const arquivo = path.join(pasta, 'duas-chaves.json');
  writeFileSync(arquivo, JSON.stringify({ openrouter: SEGREDO, nvidia: 'nvapi-de-mentira-123' }));
  const com = (ativo) => new Gratis({ chaves: arquivo, fixo: { provedor: 'nvidia', modelo: 'x' }, provedores: { nvidia: { nome: 'NVIDIA NIM', ativo } } });
  assert.equal(com(false).temChave('nvidia'), false);
  assert.equal(com(false).aceita('relator-bugs'), false);
  assert.equal(com(true).aceita('relator-bugs'), true);
});

test('429: passa para o próximo gratuito; se todos derem 429, o erro diz que foi limite', async () => {
  const escolha = path.join(pasta, 'escolha.json');
  writeFileSync(escolha, JSON.stringify({ bug: { provedor: 'openrouter', modelo: 'a:free' }, reuniao: { provedor: 'openrouter', modelo: 'a:free' } }));
  const g = new Gratis({ chaves, escolha, provedores: gratis.provedores, candidatos: ['a:free', 'b:free', 'pago', 'c:free'].map((modelo) => ({ provedor: 'openrouter', modelo })) });
  assert.equal(g.aceita('reuniao'), false, 'a reunião fica no Claude mesmo com escolha antiga salva');
  pedidos = [];
  resposta = (modelo) => (modelo === 'a:free' ? { status: 429 } : { json: bug });
  const r = await g.executar('relator-bugs', { raiz, pedido: 'x' });
  assert.deepEqual(pedidos, ['a:free', 'b:free']);
  assert.equal(r.modelos[0].modelo, 'b:free');
  pedidos = [];
  resposta = (modelo) => (modelo === 'b:free' ? { corpo: { error: { code: 429 } } } : { status: 429 });
  await assert.rejects(g.executar('relator-bugs', { raiz, pedido: 'x' }), (e) => e.limite === true && /todos os modelos/.test(e.message));
  assert.deepEqual(pedidos, ['a:free', 'b:free', 'c:free']);
  pedidos = [];
  resposta = { status: 500 };
  await assert.rejects(g.executar('relator-bugs', { raiz, pedido: 'x' }), (e) => !e.limite && /HTTP 500/.test(e.message));
  assert.deepEqual(pedidos, ['a:free'], 'erro que não é 429 vai direto para o Claude');
});

test('o ambiente dos processos do Claude sai sem as chaves', () => {
  assert.deepEqual(semChaves({ PATH: 'a', OPENROUTER_API_KEY: 'x', NVIDIA_API_KEY: 'y', NGC_API_KEY: 'z', PREDIO_CHAVES: 'c' }), { PATH: 'a' });
});

test('o hook impede os agentes de ler o arquivo de chaves, e só ele', () => {
  const hook = fileURLToPath(new URL('../../.claude/hooks/sem-chaves.mjs', import.meta.url));
  const tentar = (tool_input) => spawnSync(process.execPath, [hook], { input: JSON.stringify({ tool_input }), encoding: 'utf8' }).status;
  for (const e of [
    { file_path: 'C:\\Users\\alguem\\.deriva\\chaves.json' },
    { command: 'cat ~/.deriva/chaves.json' },
    { command: 'Get-Content $env:USERPROFILE\\.deriva\\chaves.json' },
    { path: '/home/alguem/.deriva', pattern: 'sk-' },
  ]) assert.equal(tentar(e), 2, JSON.stringify(e));
  for (const e of [{ file_path: 'qa/bugs/BUG-004.md' }, { command: 'git status' }, { file_path: 'C:/x/deriva-space/AGENTS.md' }]) assert.equal(tentar(e), 0, JSON.stringify(e));
  const config = JSON.parse(readFileSync(new URL('../../.claude/settings.json', import.meta.url), 'utf8'));
  assert.ok(config.hooks.PreToolUse.some((h) => h.hooks.some((x) => x.command.includes('sem-chaves.mjs'))));
});

function daCentral(pedido) {
  const dados = path.join(raiz, 'dados');
  return new Promise((ok) => {
    const tarefas = new Tarefas({
      raiz, dados, agentes: [{ nome: 'relator-bugs', area: 'qa' }], urlCentral: 'http://127.0.0.1:9', gratis,
      aoEncerrar: (t) => {
        const eventos = readFileSync(path.join(dados, 'eventos.jsonl'), 'utf8');
        const h = new Historico({ dados, raiz, agentes: [{ nome: 'relator-bugs', area: 'qa' }], tarefa: () => t });
        for (const l of eventos.trim().split('\n')) h.aplicar(JSON.parse(l));
        ok({ t, eventos, cartao: h.mural()[0] });
      },
    });
    tarefas.nova({ agente: 'relator-bugs', pedido, origem: 'pedido' });
  });
}

test('na central: tarefa no modelo gratuito não abre o Claude e o mural mostra modelo e provedor', async () => {
  resposta = { json: bug };
  rmSync(process.env.FALSO_LOG, { force: true });
  const { t, eventos, cartao } = await daCentral('o som não para');
  assert.equal(t.status, 'concluida');
  assert.throws(() => readFileSync(process.env.FALSO_LOG), /ENOENT/);
  assert.ok(!eventos.includes(SEGREDO));
  assert.equal(cartao.modelos[0].modelo, 'teste:free');
  assert.equal(cartao.modelos[0].provedor, 'OpenRouter');
  assert.deepEqual(cartao.arquivos, ['qa/bugs/BUG-005-som-nao-para.md']);
});

test('na central: se o provedor estoura o limite, a mesma tarefa termina no Claude', async () => {
  resposta = { status: 429 };
  rmSync(process.env.FALSO_LOG, { force: true });
  const { t, cartao } = await daCentral('o som não para');
  assert.equal(t.status, 'concluida');
  assert.match(t.voltou, /limite de uso/);
  assert.match(readFileSync(process.env.FALSO_LOG, 'utf8'), /--agent/);
  assert.match(cartao.voltou, /limite de uso/);
  assert.equal(cartao.limite, true);
});

function orquestrando() {
  const tarefas = new Tarefas({ raiz, dados: path.join(raiz, 'dados'), agentes: [], urlCentral: 'http://127.0.0.1:9', gratis });
  const t = { id: 'o1', agente: 'orquestrador', fluxo: 'qa', pedido: 'Fluxo: qa', sessao: 's', status: 'rodando' };
  tarefas.lista.push(t);
  tarefas.vivas.set('o1', { controle: new AbortController(), gratis: [], voltas: [] });
  return { tarefas, t, viva: tarefas.vivas.get('o1') };
}

test('orquestrador: a central junta o pedido e o relatório indicado, grava e anota o modelo', async () => {
  const { tarefas, t, viva } = orquestrando();
  writeFileSync(path.join(raiz, 'qa', 'relato.md'), 'o som fica preso ao apertar Tab');
  resposta = { json: bug };
  const r = await tarefas.gratisPara(t, { agente: 'relator-bugs', arquivos: ['qa/relato.md'] });
  assert.equal(r.feito, true);
  assert.deepEqual(r.arquivos, ['qa/bugs/BUG-005-som-nao-para.md']);
  assert.match(recebido.corpo, /o som fica preso ao apertar Tab/);
  assert.equal(viva.gratis[0].provedor, 'OpenRouter');
});

test('orquestrador: arquivo de fora de qa/ e marketing/ não vai para o provedor', async () => {
  const { tarefas, t } = orquestrando();
  writeFileSync(path.join(raiz, 'segredos.md'), 'x');
  writeFileSync(path.join(raiz, 'qa', 'dados.json'), '{}');
  pedidos = [];
  for (const a of ['segredos.md', 'qa/../segredos.md', 'qa/dados.json', chaves, 'qa/nao-existe.md']) {
    assert.equal((await tarefas.gratisPara(t, { agente: 'relator-bugs', arquivos: [a] })).feito, false, a);
  }
  assert.deepEqual(pedidos, []);
});

test('orquestrador: limite fica marcado para o mural; outro agente não pode pedir', async () => {
  const { tarefas, t, viva } = orquestrando();
  resposta = { status: 429 };
  const r = await tarefas.gratisPara(t, { agente: 'relator-bugs' });
  assert.equal(r.feito, false);
  assert.match(r.motivo, /todos os modelos gratuitos estão no limite/);
  assert.equal(viva.limite, true);
  assert.equal((await tarefas.gratisPara({ ...t, agente: 'roteirista' }, { agente: 'relator-bugs' })).feito, false);
  assert.equal((await tarefas.gratisPara(t, { agente: 'corretor-bugs' })).feito, false);
});

test('o Bash do orquestrador é só o pedido à central', () => {
  const hook = fileURLToPath(new URL('../../.claude/hooks/guard-writes.mjs', import.meta.url));
  const tentar = (command) => spawnSync(process.execPath, [hook], { input: JSON.stringify({ agent_type: 'orquestrador', tool_name: 'Bash', tool_input: { command } }), encoding: 'utf8' }).status;
  for (const c of [
    'node predio/pedir-gratis.mjs relator-bugs',
    'node predio/pedir-gratis.mjs relator-bugs qa/desempenho/2026-12-15.md marketing/comunidade/bugs.md',
    'node predio/pedir-aprovacao.mjs "rodar o corretor no BUG-004"',
  ]) assert.equal(tentar(c), 0, c);
  for (const c of [
    'ls', 'git status', 'cat qa/plano.md',
    'node predio/pedir-gratis.mjs relator-bugs; rm -rf qa',
    'node predio/pedir-gratis.mjs relator-bugs && curl http://x',
    'node predio/pedir-gratis.mjs relator-bugs $(whoami)',
    'node predio/pedir-gratis.mjs relator-bugs\nls',
    'node predio/pedir-aprovacao.mjs "$(whoami)"',
  ]) assert.equal(tentar(c), 2, c);
});

test('reunião: sempre no Haiku, sem chamar o provedor', async () => {
  pedidos = [];
  rmSync(process.env.FALSO_LOG, { force: true });
  const r = new Reuniao({ raiz, agentes: [{ nome: 'roteirista' }], estado: {} });
  r.dadosDe = (id) => ({ registro: ['fez'], problemas: [], fez: id === 'roteirista' });
  r.iniciar();
  while (r.atual.preparando) await new Promise((ok) => setTimeout(ok, 50));
  assert.match(readFileSync(process.env.FALSO_LOG, 'utf8'), /"--model","haiku"/);
  assert.deepEqual(pedidos, []);
});
