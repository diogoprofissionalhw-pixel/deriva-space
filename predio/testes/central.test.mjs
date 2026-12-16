// A central de verdade com um claude falso: chave, liga/desliga, processos, aprovação e agenda.
import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, request } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const testes = path.dirname(fileURLToPath(import.meta.url));
const PORTA = 4319;
const BASE = `http://127.0.0.1:${PORTA}`;
const PEDIR = ['Bash(node predio/pedir-aprovacao.mjs:*)', 'PowerShell(node predio/pedir-aprovacao.mjs:*)'];
const pasta = mkdtempSync(path.join(tmpdir(), 'predio-'));
const LOG = path.join(pasta, 'falso.jsonl');
const AGENDA = path.join(pasta, 'agenda.json');
writeFileSync(AGENDA, JSON.stringify([
  { id: 'qa-inteiro', fluxo: 'qa', horario: '09:00', ativa: false, pedido: 'feito' },
  { id: 'sem-fluxo', agente: 'roteirista', horario: '09:00', ativa: true, pedido: 'feito' },
  { id: 'um', fluxo: 'marketing', agente: 'analista-metricas', horario: '09:00', ativa: false, pedido: 'feito' },
  { id: 'proibido', fluxo: 'qa', agente: 'corretor-bugs', horario: '09:00', ativa: true, pedido: 'feito' },
]));
// projeto de mentira para os pontos de restauração e o push: nada aqui mexe no repositório de verdade
const PROJETO = path.join(pasta, 'projeto');
const REMOTO = path.join(pasta, 'remoto.git');
const gitDe = (dir, ...a) => execFileSync('git', ['-C', dir, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { encoding: 'utf8' });
mkdirSync(PROJETO);
execFileSync('git', ['init', '-q', '--bare', '-b', 'main', REMOTO]);
execFileSync('git', ['init', '-q', '-b', 'main', PROJETO]);
writeFileSync(path.join(PROJETO, 'alvo.txt'), 'original');
gitDe(PROJETO, 'add', '-A');
gitDe(PROJETO, 'commit', '-qm', 'x');
gitDe(PROJETO, 'remote', 'add', 'origin', REMOTO);
const env = {
  ...process.env, PREDIO_PROJETO: PROJETO, FALSO_PROJETO: PROJETO, PREDIO_PORTA: String(PORTA), PREDIO_DADOS: path.join(pasta, 'dados'), PREDIO_AGENDA: AGENDA,
  // os testes nunca usam as chaves de verdade
  PREDIO_CHAVES: path.join(pasta, 'sem-chaves.json'), PREDIO_MODELOS: path.join(pasta, 'sem-modelos.json'),
  PREDIO_CLAUDE: path.join(testes, 'claude-falso.mjs'), PREDIO_SEM_GH: '1', FALSO_LOG: LOG,
};
let central;
let chave;

const abrir = () => new Promise((ok, falha) => {
  central = spawn(process.execPath, [path.join(testes, '..', 'central.mjs')], { env, stdio: ['ignore', 'pipe', 'inherit'] });
  central.stdout.on('data', (d) => {
    const m = /#chave=([0-9a-f]+)/.exec(String(d));
    if (m) { chave = m[1]; ok(); }
  });
  central.on('exit', (c) => falha(new Error(`central saiu (${c})`)));
});

const post = (rota, corpo = {}, cabecalhos = { 'x-predio-chave': chave }) =>
  fetch(BASE + rota, { method: 'POST', headers: { 'content-type': 'application/json', ...cabecalhos }, body: JSON.stringify(corpo) });
const estado = async () => (await (await fetch(`${BASE}/api/estado`)).json()).central;
const pedidos = async () => (await fetch(`${BASE}/api/pedidos`, { headers: { 'x-predio-chave': chave } })).json();
const registro = () => { try { return readFileSync(LOG, 'utf8').trim().split('\n').map(JSON.parse); } catch { return []; } };
const vivo = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
async function ate(condicao, oque) {
  for (let i = 0; i < 200; i++) {
    const r = await condicao();
    if (r) return r;
    await new Promise((ok) => setTimeout(ok, 100));
  }
  throw new Error(`não aconteceu: ${oque}`);
}
const ultima = async (status) => ate(async () => (await estado()).tarefas.at(-1)?.status === status, `tarefa ${status}`);
const sessaoDe = (args, opcao) => args[args.indexOf(opcao) + 1];

before(abrir);
after(async () => {
  await post('/api/desligar').catch(() => {});
  central.kill();
  rmSync(pasta, { recursive: true, force: true });
});

test('sem a chave, de fora ou por outro nome, nada muda', async () => {
  for (const rota of ['/api/ligar', '/api/desligar', '/api/nova', '/api/decidir', '/api/agenda', '/api/rodar']) {
    assert.equal((await post(rota, {}, {})).status, 401, rota);
    assert.equal((await post(rota, {}, { 'x-predio-chave': 'f'.repeat(48) })).status, 401, rota);
  }
  assert.equal((await post('/api/ligar', {}, { 'x-predio-chave': chave, origin: 'http://site.example' })).status, 403);
  const comHostErrado = await new Promise((ok) => {
    request({ host: '127.0.0.1', port: PORTA, path: '/api/estado', headers: { host: 'site.example' } }, (r) => ok(r.statusCode)).end();
  });
  assert.equal(comHostErrado, 403);
  assert.equal((await fetch(`${BASE}/api/pedidos`)).status, 401);
  assert.equal((await post('/api/pedido', {}, {})).status, 401);
});

test('desligada não aceita tarefa; desligar mata o processo e o que ele abriu; continuar retoma a mesma sessão', async () => {
  assert.equal((await post('/api/nova', { agente: 'roteirista', pedido: 'feito' })).status, 400);
  assert.equal((await post('/api/ligar', { modo: 'nova', agente: 'roteirista', pedido: 'dormir' })).status, 200);
  const neto = await ate(() => registro().find((l) => l.neto)?.neto, 'o falso abrir um filho');
  const { pid, args } = registro().find((l) => l.args);
  assert.equal(args.includes('default') && args.includes('--strict-mcp-config'), true);
  assert.deepEqual(args.slice(args.indexOf('--allowedTools') + 1), [...PEDIR, 'Edit(marketing/**)']);
  assert.equal((await post('/api/nova', { agente: 'roteirista', pedido: 'feito' })).status, 400, 'mesmo agente duas vezes');

  assert.equal((await post('/api/desligar')).status, 200);
  await ate(() => !vivo(pid) && !vivo(neto), 'processo e filho encerrados');
  assert.equal((await estado()).interrompidas, 1);

  assert.equal((await post('/api/ligar', { modo: 'continuar' })).status, 200);
  await ultima('concluida');
  const retomada = registro().filter((l) => l.args).at(-1);
  assert.equal(sessaoDe(retomada.args, '--resume'), sessaoDe(args, '--session-id'));
  assert.equal((await estado()).interrompidas, 0);
});

test('a ação só acontece se o dono aprovar, e a primeira resposta vale', async () => {
  for (const permitir of [true, false]) {
    assert.equal((await post('/api/nova', { agente: 'testador-desempenho', pedido: 'aprovar' })).status, 200);
    const [p] = await ate(async () => { const l = await pedidos(); return l.length && l; }, 'pedido na mesa');
    assert.equal(p.detalhe, 'git push origin main');
    assert.equal(p.agente, 'testador-desempenho');
    assert.equal((await post('/api/decidir', { id: p.id, permitir }, {})).status, 401);
    assert.equal((await post('/api/decidir', { id: p.id, permitir })).status, 200);
    assert.equal((await post('/api/decidir', { id: p.id, permitir: !permitir })).status, 400);
    await ultima('concluida');
    assert.equal(registro().filter((l) => l.decisao).at(-1).decisao, permitir ? 'allow' : 'deny');
  }
});

test('desligar com pedido aberto cancela o pedido', async () => {
  await post('/api/nova', { agente: 'testador-desempenho', pedido: 'aprovar' });
  await ate(async () => (await pedidos()).length, 'pedido na mesa');
  await post('/api/desligar');
  assert.deepEqual(await pedidos(), []);
  assert.equal(registro().filter((l) => l.decisao).length, 2, 'o hook morreu sem receber aprovação');
});

test('falha vira erro', async () => {
  await post('/api/ligar', { modo: 'nova', agente: 'revisor-conteudo', pedido: 'falhar' });
  await ultima('erro');
});

test('agenda: corretor fora, ativar grava e "rodar agora" é autônoma', async () => {
  assert.deepEqual((await estado()).agenda.map((i) => i.id), ['qa-inteiro', 'um']);
  assert.equal((await post('/api/agenda', { id: 'um', ativa: true })).status, 200);
  assert.equal((await estado()).agenda.find((i) => i.id === 'um').ativa, true);
  await post('/api/agenda', { id: 'um', ativa: false });
  assert.equal((await post('/api/rodar', { id: 'um' })).status, 200);
  await ultima('concluida');
  assert.equal((await estado()).tarefas.at(-1).origem, 'agenda');
  assert.equal((await estado()).tarefas.at(-1).agente, 'orquestrador');
  let feita = registro().filter((l) => l.args).at(-1);
  assert.equal(sessaoDe(feita.args, '--agent'), 'orquestrador');
  assert.equal(feita.pedido, 'Fluxo: marketing\nEtapa única: analista-metricas\nPedido: feito');
  assert.deepEqual(feita.args.slice(feita.args.indexOf('--allowedTools') + 1), [...PEDIR, 'Bash(node predio/pedir-gratis.mjs:*)', 'Edit(marketing/**)']);

  assert.equal((await post('/api/rodar', { id: 'qa-inteiro' })).status, 200);
  await ultima('concluida');
  feita = registro().filter((l) => l.args).at(-1);
  assert.equal(feita.pedido, 'Fluxo: qa\nFluxo completo\nPedido: feito');
  assert.deepEqual(feita.args.slice(feita.args.indexOf('--allowedTools') + 1), [...PEDIR, 'Bash(node predio/pedir-gratis.mjs:*)', 'Edit(qa/**)']);
});

test('reunião: pausa, uma única chamada haiku sem ferramentas, pergunta só leitura e retoma', async () => {
  assert.equal((await post('/api/reuniao/iniciar', {}, {})).status, 401);
  await post('/api/nova', { agente: 'testador-equilibrio', pedido: 'dormir' });
  const filhos = registro().filter((l) => l.neto).length;
  const neto = await ate(() => registro().filter((l) => l.neto)[filhos]?.neto, 'filho aberto');
  const { pid, args: daTarefa } = registro().filter((l) => l.args).at(-1);
  const antes = registro().filter((l) => l.args).length;

  assert.equal((await post('/api/reuniao/iniciar')).status, 200);
  await ate(() => !vivo(pid) && !vivo(neto), 'tarefa pausada');
  const reuniao = await ate(async () => { const r = (await estado()).reuniao; return r && !r.preparando && r; }, 'falas prontas');
  assert.equal(Object.keys(reuniao.falas).length, 19, 'todos têm fala');
  assert.equal(reuniao.falas['corretor-bugs'].parado, true);
  assert.equal(reuniao.falas['revisor-conteudo'].problema, true, 'o erro de antes aparece');
  assert.equal(reuniao.falas['testador-equilibrio'].problema, false, 'pausa não é problema');
  const chamadas = registro().filter((l) => l.args).slice(antes);
  assert.equal(chamadas.length, 1);
  assert.equal(chamadas[0].args[chamadas[0].args.indexOf('--model') + 1], 'haiku');
  assert.equal(chamadas[0].args[chamadas[0].args.indexOf('--tools') + 1], '');

  for (const rota of ['/api/ligar', '/api/nova', '/api/rodar', '/api/reuniao/iniciar']) {
    assert.equal((await post(rota, { id: 'um', agente: 'roteirista', pedido: 'feito' })).status, 400, rota);
  }
  assert.equal((await post('/api/reuniao/perguntar', { agente: 'ninguem', pergunta: 'oi' })).status, 400);
  assert.equal((await post('/api/reuniao/perguntar', { agente: 'revisor-conteudo', pergunta: 'O que houve?' })).status, 200);
  await ate(async () => (await estado()).reuniao.conversa[0]?.resposta, 'resposta');
  const pergunta = registro().filter((l) => l.args).at(-1);
  assert.equal(pergunta.args[pergunta.args.indexOf('--tools') + 1], 'Read,Grep,Glob');
  assert.match(pergunta.pedido, /O que houve\?/);

  assert.equal((await post('/api/reuniao/encerrar')).status, 200);
  await ultima('concluida');
  const retomada = registro().filter((l) => l.args).at(-1);
  assert.equal(sessaoDe(retomada.args, '--resume'), sessaoDe(daTarefa, '--session-id'));
  assert.equal((await estado()).reuniao, null);
});

test('pedir aprovação: começa ligado; desligado aprova tudo e registra', async () => {
  assert.equal((await estado()).pedirAprovacao, true);
  assert.equal((await post('/api/modo', { pedir: false }, {})).status, 401);
  assert.equal((await post('/api/modo', { pedir: 'nao' })).status, 400);
  await post('/api/ligar', { modo: 'so' });

  // ligado: até a rotina pede
  await post('/api/nova', { agente: 'testador-desempenho', pedido: 'rotina' });
  const [na] = await ate(async () => { const l = await pedidos(); return l.length && l; }, 'pedido na mesa');
  assert.equal(na.detalhe, 'git status');
  // desligar o modo resolve o que já esperava
  assert.equal((await post('/api/modo', { pedir: false })).status, 200);
  await ultima('concluida');
  assert.equal(registro().filter((l) => l.decisao).at(-1).decisao, 'allow');

  await post('/api/nova', { agente: 'testador-desempenho', pedido: 'rotina' });
  await ultima('concluida');
  assert.deepEqual(await pedidos(), []);
  const feitas = (await estado()).automaticas;
  assert.deepEqual(feitas.map((a) => a.detalhe), ['git status', 'git status']);
  assert.equal(readFileSync(path.join(env.PREDIO_DADOS, 'aprovacoes-automaticas.jsonl'), 'utf8').trim().split('\n').length, 2);
  await ate(() => readFileSync(path.join(env.PREDIO_DADOS, 'eventos.jsonl'), 'utf8').includes('"auto":true'), 'evento no histórico');

  await post('/api/nova', { agente: 'testador-desempenho', pedido: 'aprovar' });
  await ultima('concluida');
  assert.deepEqual(await pedidos(), []);
  assert.equal(registro().filter((l) => l.decisao).at(-1).decisao, 'allow');
  const mural = await (await fetch(`${BASE}/api/mural`)).json();
  assert.deepEqual(mural[0].automaticos.map((a) => a.comando), ['git push origin main']);
});

test('apagar: com a aprovação desligada o agente ainda pede, e só apaga com o seu sim', async () => {
  const alvo = path.join(PROJETO, 'alvo.txt');
  for (const permitir of [false, true]) {
    await post('/api/nova', { agente: 'revisor-conteudo', pedido: 'apagar o alvo' });
    const [p] = await ate(async () => { const l = await pedidos(); return l.length && l; }, 'pedido do agente na mesa');
    assert.equal(p.ferramenta, 'Pedido');
    assert.equal(p.agente, 'revisor-conteudo');
    assert.equal(p.detalhe, 'apagar alvo.txt, que sobrou de um teste');
    // ligar e desligar o interruptor não decide o pedido sozinho
    await post('/api/modo', { pedir: true });
    await post('/api/modo', { pedir: false });
    assert.equal((await pedidos()).length, 1);
    assert.ok(existsSync(alvo), 'não apaga antes da resposta');
    await post('/api/decidir', { id: p.id, permitir });
    await ultima('concluida');
    const feito = registro().filter((l) => l.pediu).at(-1);
    assert.match(feito.pediu, permitir ? /^APROVADO/ : /^NEGADO/);
    assert.equal(existsSync(alvo), !permitir);
  }
  writeFileSync(alvo, 'original');
});

test('git push na main pergunta mesmo com a aprovação desligada; outra branch passa', async () => {
  const noRemoto = (ref) => { try { gitDe(REMOTO, 'rev-parse', '--verify', '-q', ref); return true; } catch { return false; } };
  for (const permitir of [false, true]) {
    await post('/api/nova', { agente: 'testador-desempenho', pedido: 'empurrar' });
    const [p] = await ate(async () => { const l = await pedidos(); return l.length && l; }, 'push na mesa');
    assert.equal(p.ferramenta, 'PushNaMain');
    assert.match(p.detalhe, /git push na main \(refs\/heads\/main\)/);
    assert.equal(noRemoto('refs/heads/main'), false);
    await post('/api/decidir', { id: p.id, permitir });
    await ultima('concluida');
    const feito = registro().filter((l) => 'fix' in l).at(-1);
    assert.equal(feito.fix, 0, 'push em fix/ não pergunta');
    assert.equal(feito.main === 0, permitir, feito.erro);
    assert.equal(noRemoto('refs/heads/main'), permitir);
  }
});

const cabeca = () => gitDe(PROJETO, 'rev-parse', 'main').trim();

test('merge na main pelo git pergunta mesmo dentro de um script; fora da main passa', async () => {
  for (const permitir of [false, true]) {
    const antes = cabeca();
    await post('/api/nova', { agente: 'testador-desempenho', pedido: 'mesclar' });
    const [p] = await ate(async () => { const l = await pedidos(); return l.length && l; }, 'merge na mesa');
    assert.equal(p.ferramenta, 'MergeNaMain');
    assert.equal(cabeca(), antes);
    await post('/api/decidir', { id: p.id, permitir });
    await ultima('concluida');
    const feito = registro().filter((l) => 'merge' in l).at(-1);
    assert.equal(feito.fora, 0, 'merge em fix/ não pergunta');
    assert.equal(feito.merge === 0, permitir, feito.erro);
    assert.equal(cabeca() !== antes, permitir);
  }
});

test('git merge na main como comando: pergunta antes, uma vez só', async () => {
  for (const permitir of [false, true]) {
    const antes = cabeca();
    await post('/api/nova', { agente: 'testador-desempenho', pedido: 'mesclar por comando' });
    const [p] = await ate(async () => { const l = await pedidos(); return l.length && l; }, 'comando na mesa');
    assert.equal(p.ferramenta, 'Bash');
    assert.equal(p.porque, 'merge na main sempre pergunta');
    await post('/api/decidir', { id: p.id, permitir });
    await ultima('concluida');
    assert.deepEqual(await pedidos(), []);
    assert.equal(registro().filter((l) => 'merge' in l).at(-1).merge, permitir ? 0 : 'não rodou');
    assert.equal(cabeca() !== antes, permitir);
  }
});

test('cada tarefa tem ponto de restauração e pode ser desfeita pelo mural', async () => {
  const alvo = path.join(PROJETO, 'alvo.txt');
  await post('/api/nova', { agente: 'roteirista', pedido: 'criar' });
  await ultima('concluida');
  const [r] = await (await fetch(`${BASE}/api/mural`)).json();
  assert.equal(r.desfazer, true);
  assert.equal(readFileSync(alvo, 'utf8'), 'estragado');
  const url = `${BASE}/api/desfazer?tarefa=${r.tarefa}`;
  assert.equal((await fetch(url)).status, 401);
  const m = await (await fetch(url, { headers: { 'x-predio-chave': chave } })).json();
  assert.deepEqual(m.arquivos, [{ arquivo: 'alvo.txt', acao: 'voltar' }, { arquivo: 'criado.txt', acao: 'apagar' }]);
  assert.equal((await post('/api/desfazer', { tarefa: r.tarefa }, {})).status, 401);
  assert.equal((await post('/api/desfazer', { tarefa: r.tarefa })).status, 200);
  assert.equal(readFileSync(alvo, 'utf8'), 'original');
  assert.equal(existsSync(path.join(PROJETO, 'criado.txt')), false);
  assert.equal((await (await fetch(`${BASE}/api/mural`)).json())[0].desfeita, true);
});

test('se a central cair, a próxima encerra o que sobrou', async () => {
  const antes = registro().filter((l) => l.neto).length;
  await post('/api/nova', { agente: 'roteirista', pedido: 'dormir' });
  const neto = await ate(() => registro().filter((l) => l.neto)[antes]?.neto, 'filho aberto');
  const { pid } = registro().filter((l) => l.args).at(-1);
  await ate(() => readFileSync(path.join(env.PREDIO_DADOS, 'tarefas.json'), 'utf8').includes(`${neto},`), 'família anotada');
  central.removeAllListeners('exit');
  central.kill();
  await abrir();
  await ate(() => !vivo(pid) && !vivo(neto), 'sobras encerradas');
  assert.equal((await estado()).ligada, false);
  assert.equal((await estado()).pedirAprovacao, false, 'lembra a escolha');
  assert.equal((await post('/api/modo', { pedir: true })).status, 200);
  assert.equal(JSON.parse(readFileSync(path.join(env.PREDIO_DADOS, 'modo.json'), 'utf8')).pedirAprovacao, true);
  const ultimaTarefa = (await estado()).tarefas.at(-1);
  assert.deepEqual([ultimaTarefa.agente, ultimaTarefa.status], ['roteirista', 'interrompida']);
});

test('tarefas paradas: continuar as marcadas, fila, excluir e mural', async () => {
  const completo = async () => (await estado());
  const mural = async () => (await fetch(`${BASE}/api/mural`)).json();
  // sobra do teste anterior: sai da lista
  await post('/api/excluir', { ids: (await completo()).paradas.map((t) => t.id) });
  await post('/api/ligar', { modo: 'so' });
  const agentes = ['roteirista', 'lider-qa', 'relator-bugs'];
  for (const agente of agentes) assert.equal((await post('/api/nova', { agente, pedido: 'dormir' })).status, 200);
  await post('/api/desligar');
  let { paradas } = await completo();
  assert.deepEqual(paradas.map((t) => t.agente), agentes);
  for (const t of paradas) {
    assert.equal(t.pedido, 'dormir');
    assert.ok(t.parou >= t.parou - 1 && t.etapa);
  }

  const arquivosAntes = readFileSync(path.join(env.PREDIO_DADOS, 'eventos.jsonl'), 'utf8').length;
  assert.equal((await post('/api/excluir', { ids: [paradas[2].id] }, {})).status, 401);
  assert.equal((await post('/api/excluir', { ids: [paradas[2].id] })).status, 200);
  assert.ok(readFileSync(path.join(env.PREDIO_DADOS, 'eventos.jsonl'), 'utf8').length > arquivosAntes);
  assert.equal((await post('/api/excluir', { ids: [paradas[2].id] })).status, 400, 'já excluída');
  assert.equal((await post('/api/ligar', { modo: 'continuar', ids: ['nada'] })).status, 400);
  assert.equal((await completo()).ligada, false);

  // três vagas, duas ocupadas por tarefas novas: das marcadas, uma entra e a outra espera na fila
  await post('/api/ligar', { modo: 'so' });
  await post('/api/nova', { agente: 'testador-desempenho', pedido: 'aprovar' });
  await post('/api/nova', { agente: 'testador-equilibrio', pedido: 'aprovar' });
  assert.equal((await post('/api/continuar', { ids: [paradas[0].id, paradas[1].id] })).status, 200);
  assert.deepEqual((await completo()).paradas.map((t) => t.status), ['fila']);
  for (const p of await ate(async () => { const l = await pedidos(); return l.length === 2 && l; }, 'os dois pedidos')) await post('/api/decidir', { id: p.id, permitir: true });
  await ate(async () => (await completo()).paradas.length === 0, 'a fila andar');
  await ate(async () => (await completo()).tarefas.every((t) => t.status === 'concluida' || t.status === 'erro'), 'tudo terminar');

  const lista = await ate(async () => { const l = await mural(); return l.length >= 4 && l[0].resumo && l; }, 'mural');
  assert.ok(!lista.some((r) => r.quem === 'relator-bugs'), 'a excluída não aparece');
  const retomada = lista.find((r) => r.quem === 'lider-qa');
  assert.equal(retomada.pedido, 'dormir');
  assert.equal(retomada.area, 'qa');
  assert.ok((await completo()).avisos.some((a) => a.texto === 'Líder de QA: dormir, concluído.'));
  assert.equal(lista.find((r) => r.quem === 'testador-desempenho').aprovacoes.total, 1);
  assert.equal((await fetch(`${BASE}/api/arquivo?tarefa=${lista[0].id}&n=0`)).status, 401);
  assert.equal((await fetch(`${BASE}/api/arquivo?tarefa=${lista[0].id}&n=0`, { headers: { 'x-predio-chave': chave } })).status, 404);
  assert.ok(registro().filter((l) => l.args).at(-1).args.includes('--append-system-prompt'));

  // o histórico sobrevive à central
  const antes = lista.map((r) => [r.id, r.status, r.duracao]);
  central.removeAllListeners('exit');
  central.kill();
  await abrir();
  assert.deepEqual((await mural()).map((r) => [r.id, r.status, r.duracao]), antes);
  assert.deepEqual((await completo()).avisos, [], 'o que já passou não é avisado de novo');
});

test('sem central, o hook nega', () => {
  const r = spawnSync(process.execPath, [path.join(testes, '..', 'hooks', 'aprovar.mjs')], {
    input: '{"tool_name":"Bash"}', encoding: 'utf8',
    env: { ...process.env, PREDIO_CENTRAL: 'http://127.0.0.1:9', PREDIO_SEGREDO: 'x' },
  });
  assert.equal(JSON.parse(r.stdout).hookSpecificOutput.decision.behavior, 'deny');
});

test('o corretor-bugs chamado pelo orquestrador sempre pergunta ao dono', () => {
  const guarda = (agente, subagent_type) => spawnSync(process.execPath, [path.join(testes, '..', '..', '.claude', 'hooks', 'guard-writes.mjs')], {
    input: JSON.stringify({ agent_type: agente, tool_name: 'Agent', tool_input: { subagent_type } }), encoding: 'utf8',
  });
  const pede = guarda('orquestrador', 'corretor-bugs');
  assert.equal(JSON.parse(pede.stdout).hookSpecificOutput.permissionDecision, 'ask');
  for (const r of [guarda('orquestrador', 'roteirista'), guarda(undefined, 'corretor-bugs')]) assert.deepEqual([r.status, r.stdout], [0, '']);
});

test('o hook da central só segura o corretor chamado pelo orquestrador, e nega sem central', () => {
  const hook = (subagent_type) => spawnSync(process.execPath, [path.join(testes, '..', 'hooks', 'aprovar.mjs')], {
    input: JSON.stringify({ hook_event_name: 'PreToolUse', agent_type: 'orquestrador', tool_name: 'Agent', tool_input: { subagent_type } }), encoding: 'utf8',
    env: { ...process.env, PREDIO_CENTRAL: 'http://127.0.0.1:9', PREDIO_SEGREDO: 'x' },
  });
  assert.equal(hook('roteirista').stdout, '');
  assert.equal(JSON.parse(hook('corretor-bugs').stdout).hookSpecificOutput.permissionDecision, 'deny');
});

test('aprovado na mesa, o hook libera o corretor no formato do PreToolUse', async () => {
  const falsa = createServer((req, res) => res.end(JSON.stringify(req.method === 'POST' ? { id: 'p1' } : { decisao: 'allow' })));
  await new Promise((ok) => falsa.listen(0, '127.0.0.1', ok));
  const filho = spawn(process.execPath, [path.join(testes, '..', 'hooks', 'aprovar.mjs')], {
    env: { ...process.env, PREDIO_CENTRAL: `http://127.0.0.1:${falsa.address().port}`, PREDIO_SEGREDO: 'x' },
  });
  let saida = '';
  filho.stdout.on('data', (d) => { saida += d; });
  filho.stdin.end(JSON.stringify({ hook_event_name: 'PreToolUse', agent_type: 'orquestrador', tool_name: 'Agent', tool_input: { subagent_type: 'corretor-bugs' } }));
  await new Promise((ok) => filho.on('close', ok));
  falsa.close();
  assert.equal(JSON.parse(saida).hookSpecificOutput.permissionDecision, 'allow');
});

test('escrever em marketing/scripts ou qa/lib sempre pede; fora disso o hook não se mete', () => {
  const hook = (file_path) => spawnSync(process.execPath, [path.join(testes, '..', 'hooks', 'aprovar.mjs')], {
    input: JSON.stringify({ hook_event_name: 'PreToolUse', agent_type: 'produtor-video', tool_name: 'Write', tool_input: { file_path } }), encoding: 'utf8',
    env: { ...process.env, PREDIO_CENTRAL: 'http://127.0.0.1:9', PREDIO_SEGREDO: 'x' },
  });
  assert.equal(hook('marketing/videos/a.md').stdout, '');
  for (const f of ['marketing/scripts/novo.mjs', 'qa/lib/rodar.mjs']) assert.equal(JSON.parse(hook(f).stdout).hookSpecificOutput.permissionDecision, 'deny', f);
});
