// Histórico, mural e avisos com eventos simulados, sem central e sem claude.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { fraseDe, Historico, lerFecho, simplificar } from '../nucleo/historico.mjs';

const raiz = mkdtempSync(path.join(tmpdir(), 'predio-hist-'));
after(() => rmSync(raiz, { recursive: true, force: true }));
mkdirSync(path.join(raiz, 'marketing', 'posts'), { recursive: true });
const AGENTES = [
  { nome: 'roteirista', area: 'marketing' }, { nome: 'produtor-video', area: 'marketing' }, { nome: 'revisor-conteudo', area: 'marketing' },
  { nome: 'publicador-instagram', area: 'marketing' }, { nome: 'lider-qa', area: 'qa' },
];
const tarefas = {
  t1: { pedido: 'Faça um vídeo dos planetas.\nSem pressa.', agente: null, origem: 'pedido' },
  t2: { pedido: 'Fluxo: marketing\nFluxo completo\nPedido: vídeo dos planetas', agente: 'orquestrador', fluxo: 'marketing', origem: 'agenda' },
};
const novo = (dados = raiz) => new Historico({ dados, raiz, agentes: AGENTES, tarefa: (id) => tarefas[id] });
let relogio = 1_800_000_000_000;
const ev = (tipo, s, extra = {}) => ({ t: (relogio += 1000), ev: tipo, s, ...extra });
const tudo = (h, eventos) => eventos.flatMap((e) => h.aplicar(e));

const FECHO = 'Fiz o vídeo.\n\nTÍTULO: vídeo dos planetas\nRESUMO: Montei um vídeo de 20 segundos com os três planetas.\n**PROBLEMAS:** nenhum\nSITUAÇÃO: aguardando sua aprovação';

test('o fecho dá título, resumo e situação; sem ele, o texto é simplificado', () => {
  assert.deepEqual(lerFecho(FECHO), { titulo: 'vídeo dos planetas', resumo: 'Montei um vídeo de 20 segundos com os três planetas.', problemas: 'nenhum', status: 'aprovacao' });
  assert.equal(simplificar('## Feito\n- **Vídeo** pronto\n```\nnpm test\n```\n| a | b |'), 'Vídeo pronto.');
  assert.equal(fraseDe({ nome: 'Produtor de Vídeo', titulo: 'vídeo dos planetas', status: 'aprovacao' }), 'Produtor de Vídeo: vídeo dos planetas, pronto para sua aprovação.');
});

test('fluxo: etapas, avisos, aprovações, arquivos, duração com pausa e status que segue o post', () => {
  const h = novo();
  const c = { tarefa: 't2', ag: 'orquestrador' };
  const chamar = (ag, desc, aid) => [
    ev('PreToolUse', 's2', { ...c, f: 'Agent', alvo: ag, desc }),
    ev('SubagentStart', 's2', { tarefa: 't2', ag, aid }),
  ];
  let avisos = tudo(h, [
    ev('UserPromptSubmit', 's2', { ...c, desc: 'Fluxo: marketing' }),
    ev('UserPromptSubmit', 's2', c), // o hook repete sem o texto
    ...chamar('roteirista', 'Roteiro dos planetas', 'a1'),
    ev('Decisao', 's2', { ...c, ag: 'roteirista', ok: true, auto: true, d: 'git status' }),
    ev('PermissionRequest', 's2', { tarefa: 't2', ag: 'roteirista', aid: 'a1' }),
    ev('Decisao', 's2', { ...c, ok: false, d: 'git push' }),
    ev('SubagentStop', 's2', { tarefa: 't2', ag: 'roteirista', aid: 'a1', texto: 'Roteiro pronto.' }),
    ...chamar('publicador-instagram', 'Montar o post', 'a2'),
    ev('PreToolUse', 's2', { tarefa: 't2', ag: 'publicador-instagram', aid: 'a2', f: 'Write', d: 'marketing/posts/p.md' }),
    ev('TarefaInterrompida', 's2', c),
  ]);
  assert.deepEqual(avisos.map((a) => a.texto), ['Roteirista: terminei minha parte. Roteiro dos planetas.']);
  assert.deepEqual(h.mural(), [], 'interrompida não vai para o mural');
  assert.equal(h.etapaDe('t2'), 'etapa 2, Publicador (Montar o post) · fazendo: Write marketing/posts/p.md · já prontas: Roteirista');

  relogio += 3_600_000; // parada por uma hora: não conta na duração
  writeFileSync(path.join(raiz, 'marketing', 'posts', 'p.md'), 'Status: AGUARDANDO APROVAÇÃO\n');
  avisos = tudo(h, [
    ev('UserPromptSubmit', 's2', { ...c, desc: 'Fluxo: marketing' }),
    ev('PostToolUse', 's2', { tarefa: 't2', ag: 'publicador-instagram', aid: 'a3', arq: 'marketing/posts/p.md' }),
    ev('TarefaFim', 's2', { ...c, texto: FECHO }),
  ]);
  assert.deepEqual(avisos.map((a) => [a.quem, a.texto]), [['orquestrador', 'Fluxo de marketing: vídeo dos planetas, pronto para sua aprovação.']]);
  const [r] = h.mural();
  assert.equal(r.status, 'aprovacao');
  assert.equal(r.area, 'marketing');
  assert.equal(r.pedido, tarefas.t2.pedido);
  assert.ok(r.duracao < 60_000);
  assert.deepEqual(r.arquivos, ['marketing/posts/p.md']);
  assert.deepEqual(r.aprovacoes, { total: 2, automaticas: 1, aprovadas: 0, negadas: 1 });
  assert.deepEqual(r.problemas, ['Uma aprovação foi negada: git push']);
  assert.deepEqual(r.etapas.map((e) => e.nome), ['Roteirista', 'Publicador']);

  writeFileSync(path.join(raiz, 'marketing', 'posts', 'p.md'), 'Status: APROVADO PELO DONO em 13/12\n');
  assert.equal(h.mural()[0].status, 'concluida');
  assert.ok(h.caminhoDe(r.id, 0).endsWith('p.md'));
  assert.equal(h.caminhoDe(r.id, 9), null);
  h.registros.at(-1).arquivos.push({ arquivo: '../fora.txt' }, { arquivo: '.claude/settings.local.json' });
  assert.equal(h.caminhoDe(r.id, 1), null);
  assert.equal(h.caminhoDe(r.id, 2), null);
});

test('um agente só: a voz é dele; erro, reprovação e conversa comum', () => {
  const h = novo();
  const terminal = [
    ev('UserPromptSubmit', 'x1', { desc: 'oi', pedido: 'oi' }),
    ev('Stop', 'x1', { texto: 'Olá!' }),
    ev('UserPromptSubmit', 'x2', { desc: 'faça o vídeo', pedido: 'faça o vídeo dos planetas' }),
    ev('PreToolUse', 'x2', { f: 'Agent', alvo: 'produtor-video', desc: 'Montar o vídeo dos planetas' }),
    ev('SubagentStart', 'x2', { ag: 'produtor-video', aid: 'p' }),
    ev('Stop', 'x2', { texto: 'Deixei rodando.' }), // ainda há quem trabalhe
  ];
  assert.deepEqual(tudo(h, terminal), []);
  assert.deepEqual(h.mural(), []);
  const avisos = tudo(h, [
    ev('UserPromptSubmit', 'x2', { desc: 'aviso do agente' }),
    ev('SubagentStop', 'x2', { ag: 'produtor-video', aid: 'p', texto: 'Vídeo pronto.' }),
    ev('Stop', 'x2', { texto: 'Pronto.' }),
  ]);
  assert.equal(avisos.at(-1).quem, 'produtor-video');
  assert.equal(h.mural().length, 1);
  assert.equal(h.mural()[0].pedido, 'faça o vídeo dos planetas');

  const revisao = tudo(h, [
    ev('UserPromptSubmit', 'x3', { pedido: 'revise' }),
    ev('SubagentStart', 'x3', { ag: 'revisor-conteudo', aid: 'r' }),
    ev('SubagentStop', 'x3', { ag: 'revisor-conteudo', aid: 'r', texto: '**REPROVADO**: a legenda tem erro.' }),
    ev('Stop', 'x3', { texto: 'A revisão não passou.' }),
    ev('UserPromptSubmit', 's1', { tarefa: 't1', desc: 'Faça um vídeo' }),
    ev('StopFailure', 's1', { tarefa: 't1', erro: 'rate_limit' }),
  ]);
  assert.equal(revisao.at(-1).status, 'erro');
  assert.deepEqual(h.mural().map((r) => r.status), ['erro', 'reprovada', 'concluida']);
});

test('excluir some com o registro; o histórico volta depois de reabrir, sem contar em dobro', () => {
  const dados = mkdtempSync(path.join(raiz, 'd-'));
  const h = novo(dados);
  const eventos = [
    ev('UserPromptSubmit', 's1', { tarefa: 't1', desc: 'x' }),
    ev('Decisao', 's1', { tarefa: 't1', ok: true, d: 'y' }),
    ev('TarefaFim', 's1', { tarefa: 't1', texto: 'Feito.' }),
    ev('UserPromptSubmit', 's2', { tarefa: 't2', desc: 'x' }),
    ev('TarefaInterrompida', 's2', { tarefa: 't2' }),
    ev('TarefaExcluida', 's2', { tarefa: 't2' }),
  ];
  tudo(h, eventos);
  h.salvar();
  const outro = novo(dados);
  assert.deepEqual(eventos.flatMap((e) => outro.aplicar(e, { antigo: true })), []);
  assert.equal(outro.registros.length, 1);
  assert.deepEqual(outro.mural()[0].aprovacoes, { total: 1, automaticas: 0, aprovadas: 1, negadas: 0 });
  assert.equal(outro.mural()[0].titulo, 'Faça um vídeo dos planetas.');
});
