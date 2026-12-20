// Central do Prédio dos Agentes. Escuta só em 127.0.0.1.
//   node predio/central.mjs     (abra o endereço com #chave=... que ela imprimir)
import { execFile } from 'node:child_process';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { appendFileSync, closeSync, createReadStream, mkdirSync, openSync, readdirSync, readFileSync, readSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { StringDecoder } from 'node:string_decoder';
import { fileURLToPath } from 'node:url';
import { Agenda, pedidoDoFluxo } from './nucleo/agenda.mjs';
import { arquivosDaPasta, lerAgentes } from './nucleo/agentes.mjs';
import { Aprovacoes } from './nucleo/aprovacoes.mjs';
import { avaliar, mergeNaMain } from './nucleo/automatico.mjs';
import { aplicar, criarEstado, diaDe, fotografar, ORQUESTRADOR } from './nucleo/estado.mjs';
import { Gratis } from './nucleo/gratis.mjs';
import { Historico } from './nucleo/historico.mjs';
import { Limite, lerConfig } from './nucleo/limite.mjs';
import { pendencias } from './nucleo/pendencias.mjs';
import { curto, mascarar } from './nucleo/resumo.mjs';
import { Restauracao } from './nucleo/restauracao.mjs';
import { Reuniao } from './nucleo/reuniao.mjs';
import { Tarefas } from './nucleo/tarefas.mjs';

const PREDIO = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.resolve(PREDIO, '..');
const PORTA = Number(process.env.PREDIO_PORTA) || 4317;
const DADOS = path.resolve(process.env.PREDIO_DADOS || path.join(PREDIO, 'dados'));
const EVENTOS = path.join(DADOS, 'eventos.jsonl');
const URL_CENTRAL = `http://127.0.0.1:${PORTA}`;
// quem tem esta chave manda na central. Só existe na memória e no endereço impresso abaixo.
const CHAVE = randomBytes(24).toString('hex');

const agentes = lerAgentes(RAIZ);
const agenda = new Agenda(process.env.PREDIO_AGENDA || path.join(PREDIO, 'agenda.json'));
let ligada = false;
// os testes apontam os pontos de restauração para um projeto de mentira
const restauracao = new Restauracao({ projeto: path.resolve(process.env.PREDIO_PROJETO || RAIZ), dados: DADOS });
// "Pedir aprovação": a última escolha fica em dados/modo.json. Sem o arquivo, ou ilegível, pede.
const MODO = path.join(DADOS, 'modo.json');
let pedirAprovacao = true;
try { pedirAprovacao = JSON.parse(readFileSync(MODO, 'utf8')).pedirAprovacao !== false; } catch { /* ainda não foi escolhido */ }
const AUTOMATICAS = path.join(DADOS, 'aprovacoes-automaticas.jsonl');
let automaticas = [];
try {
  automaticas = readFileSync(AUTOMATICAS, 'utf8').trim().split('\n').slice(-30).map((l) => JSON.parse(l));
} catch { /* ainda não há registro */ }
let aviso = '';

const estado = criarEstado(agentes);
const saidas = new Map(agentes.map((a) => [a.nome, a.saida]));
mkdirSync(DADOS, { recursive: true });
const historico = new Historico({
  dados: DADOS, raiz: RAIZ, agentes,
  tarefa: (id) => tarefas.lista.find((t) => t.id === id),
  // só pastas próprias: a pasta geral de uma área misturaria o trabalho dos outros
  arquivosDe: (ag) => (saidas.get(ag)?.includes('/') && ag !== 'corretor-bugs' ? arquivosDaPasta(RAIZ, saidas.get(ag), 100) : []),
});
// avisos de entrega desta abertura da central; a página fala os que ainda não viu
const INICIO = Date.now();
let avisos = [];
let numeroDoAviso = 0;
let primeiraLeitura = true;
let lido = 0;
let resto = '';
let decodificador = new StringDecoder('utf8');

/** Lê só o que entrou no arquivo desde a última vez. */
function acompanhar() {
  let tamanho;
  try { tamanho = statSync(EVENTOS).size; } catch { return; }
  if (tamanho < lido) { lido = 0; resto = ''; decodificador = new StringDecoder('utf8'); } // o arquivo foi trocado
  if (tamanho === lido) return;
  const fd = openSync(EVENTOS, 'r');
  try {
    const buf = Buffer.alloc(tamanho - lido);
    const n = readSync(fd, buf, 0, buf.length, lido);
    lido += n;
    const linhas = (resto + decodificador.write(buf.subarray(0, n))).split('\n');
    resto = linhas.pop();
    const eventos = [];
    for (const l of linhas) { try { eventos.push(JSON.parse(l)); } catch { /* linha cortada */ } }
    for (const ev of eventos.sort((a, b) => a.t - b.t)) {
      aplicar(estado, ev);
      for (const a of historico.aplicar(ev, { antigo: primeiraLeitura })) {
        if (ev.t >= INICIO) avisos = [...avisos, { n: ++numeroDoAviso, ...a }].slice(-20);
      }
    }
    historico.salvar();
  } finally {
    closeSync(fd);
    primeiraLeitura = false;
  }
}

/** A branch do projeto agora; '' se não der para saber. */
function branchAtual() {
  try { return restauracao.git(['branch', '--show-current']).trim(); } catch { return ''; }
}
// você aprovou o comando do merge: o hook do git não pergunta a mesma coisa em seguida
const mergeAprovado = new Map(); // tarefa → validade
const aprovacoes = new Aprovacoes((p) => {
  const t = tarefas.lista.find((x) => x.id === p.tarefa);
  if (t && p.decisao === 'allow' && !p.auto && mergeNaMain(String(p.entrada?.command ?? ''), branchAtual())) {
    mergeAprovado.set(t.id, Date.now() + 2 * 60_000);
  }
  // pedido cancelado por DESLIGAR não é uma decisão sua
  if (t && p.motivo !== 'tarefa interrompida' && !p.repetido) {
    const cmd = p.auto ? mascarar(p.detalhe).slice(0, 600) : undefined;
    tarefas.evento(t, 'Decisao', { ag: p.agente, aid: p.idAgente, ok: p.decisao === 'allow', auto: p.auto, d: curto(p.resumo, 160), cmd, ferr: p.ferramenta });
  }
});
// modelos gratuitos para as tarefas só de texto; sem chaves ou sem escolha feita, tudo fica no Claude
const gratis = new Gratis();
// limite diário de tokens do Claude (todos os agentes juntos); a configuração é lida a cada conta
const limite = new Limite({ dados: DADOS, configuracao: () => lerConfig(process.env.PREDIO_LIMITE || path.join(PREDIO, 'limite.json')) });

/** Cada mensagem de cada tarefa passa por aqui; ao bater no limite, tudo para na hora. */
function contarUso(u) {
  try {
    if (u.gratis) { limite.registrarGratis(u); return; }
    if (limite.registrar(u)) estourar();
  } catch (e) { aviso = `Contador de tokens: ${e.message}`; }
}

const tarefas = new Tarefas({
  raiz: RAIZ, dados: DADOS, agentes, urlCentral: URL_CENTRAL, restauracao, gratis, aoUsar: contarUso,
  avisar: (texto) => { aviso = texto; },
  aoEncerrar: (t) => {
    aprovacoes.cancelarDaTarefa(t.id);
    if (ligada) tarefas.puxarFila();
  },
});

/**
 * Com "Pedir aprovação" desligado, aprova o que é rotina e anota no histórico.
 * Se não der para anotar, não aprova: nada passa sem registro.
 */
function decidirSozinha(p) {
  if (pedirAprovacao || p.decisao) return;
  const { auto, motivo } = avaliar({ ferramenta: p.ferramenta, entrada: p.entrada, branch: branchAtual() });
  if (!auto) { p.porque = motivo; return; }
  const linha = { t: Date.now(), agente: p.agente ?? null, tarefa: p.tarefa, ferramenta: p.ferramenta, detalhe: mascarar(p.detalhe).slice(0, 2000) };
  try {
    appendFileSync(AUTOMATICAS, JSON.stringify(linha) + '\n');
  } catch (e) {
    p.porque = `não consegui registrar no histórico (${e.message})`;
    return;
  }
  automaticas = [...automaticas, linha].slice(-30);
  p.auto = true;
  aprovacoes.decidir(p.id, true, 'automático');
}

const reuniao = new Reuniao({ raiz: RAIZ, agentes, estado, aoUsar: contarUso });
let pausadas = [];
let daAgenda = []; // horários que chegaram durante a reunião

// PRs de correção abertos, só para mostrar na mesa
let prs = [];
function olharPRs() {
  if (process.env.PREDIO_SEM_GH) return;
  execFile('gh', ['pr', 'list', '--state', 'open', '--json', 'number,title,headRefName,url'], { cwd: RAIZ, windowsHide: true, timeout: 20_000 }, (e, out) => {
    if (e) return;
    try { prs = JSON.parse(out).filter((p) => p.headRefName.startsWith('fix/')); } catch { /* resposta inesperada */ }
  });
}

function postsEsperando() {
  const pasta = path.join(RAIZ, 'marketing', 'posts');
  try {
    return readdirSync(pasta).filter((f) => f.endsWith('.md') && /AGUARDANDO APROVA/i.test(readFileSync(path.join(pasta, f), 'utf8')));
  } catch { return []; }
}

/** O que vai em toda foto: o bastante para a parede; a lista inteira sai de /api/mural. */
function resumoDoMural() {
  const lista = historico.terminadas();
  return {
    total: lista.length,
    versao: lista.map((r) => `${r.id}:${historico.statusDe(r)}:${r.fim}:${restauracao.desfeita(r.tarefa)}`).join('|'),
    recentes: lista.slice(0, 6).map((r) => ({ id: r.id, titulo: r.titulo, nome: historico.nomeDoCartao(r), status: historico.statusDe(r), fim: r.fim })),
  };
}

function foto() {
  const agora = Date.now();
  const porNome = new Map(agentes.map((a) => [a.nome, a]));
  const atores = fotografar(estado, agora).map((a) => ({
    ...a,
    descricao: porNome.get(a.id)?.descricao,
    pasta: arquivosDaPasta(RAIZ, porNome.get(a.id)?.saida),
  }));
  const hoje = estado.dia.data === diaDe(agora) ? estado.dia : { concluidas: 0, erros: 0 };
  const resumo = {
    concluidas: hoje.concluidas,
    erros: hoje.erros,
    trabalhando: atores.filter((a) => a.estado === 'trabalhando').length,
    esperando: atores.filter((a) => a.estado === 'esperando').length,
    ...pendencias(RAIZ),
  };
  const central = {
    reuniao: reuniao.atual,
    ligada,
    aviso,
    pedirAprovacao,
    automaticas: automaticas.slice().reverse(),
    tarefas: tarefas.resumo(),
    interrompidas: tarefas.interrompidas().length,
    paradas: tarefas.paradas().map((t) => ({
      id: t.id, agente: t.agente, fluxo: t.fluxo, origem: t.origem, status: t.status,
      pedido: mascarar(t.pedido).slice(0, 1200),
      parou: t.parou ?? historico.vistoEm(t.id) ?? t.criada,
      etapa: historico.etapaDe(t.id) ?? 'sem registro da etapa',
    })),
    inicio: INICIO,
    avisos,
    mural: resumoDoMural(),
    pedidos: aprovacoes.abertos().length,
    limite: limite.resumo(),
    agenda: agenda.ler().map((i) => ({ id: i.id, nome: i.nome ?? i.id, fluxo: i.fluxo, agente: i.agente, horario: i.horario, dias: i.dias, ativa: i.ativa === true })),
    agentes: agentes.map((a) => a.nome),
    esperandoEmArquivo: { posts: postsEsperando(), prs },
  };
  return { agora, atores, resumo, central };
}

const ouvintes = new Set();
let ultima = '';
let atual;
function publicar() {
  acompanhar();
  atual = foto();
  const corpo = JSON.stringify([atual.atores, atual.resumo, atual.central]);
  if (corpo === ultima) return;
  ultima = corpo;
  for (const r of ouvintes) r.write(`data: ${JSON.stringify(atual)}\n\n`);
}

// ---------- ações do dono ----------
const foraDaReuniao = () => {
  if (reuniao.aberta) throw new Error('Encerre a reunião primeiro.');
};

/** As tarefas paradas escolhidas; sem `ids`, todas as interrompidas. */
function escolhidas(ids) {
  if (!Array.isArray(ids)) return tarefas.interrompidas();
  const lista = tarefas.paradas().filter((t) => ids.includes(t.id));
  if (!lista.length) throw new Error('Marque pelo menos uma tarefa parada.');
  return lista;
}

function retomar(lista) {
  const falhas = [];
  for (const t of lista) {
    try { tarefas.retomar(t); } catch (e) { falhas.push(e.message); }
  }
  if (falhas.length) aviso = `Algumas tarefas não voltaram: ${falhas[0]}`;
}

/** Tudo o que vem da agenda passa pelo orquestrador. */
function rodarDaAgenda(item) {
  tarefas.nova({ agente: ORQUESTRADOR, fluxo: item.fluxo, pedido: pedidoDoFluxo(item), origem: 'agenda', agenda: item.id });
}

function daAgendaAgora(item) {
  try { rodarDaAgenda(item); } catch (e) { aviso = `Agenda: ${e.message}`; }
}

/** Bateu no limite: mesmo caminho do DESLIGAR (mata a árvore de processos), mas guarda as tarefas para retomar. */
function estourar() {
  ligada = false;
  reuniao.encerrar();
  const paradas = tarefas.interromperTudo('TarefaPausada');
  pausadas = [];
  daAgenda = [];
  limite.estourar(paradas);
  const r = limite.resumo();
  aviso = `Limite de ${r.limite.toLocaleString('pt-BR')} tokens atingido: ${paradas.length} tarefa(s) pausada(s). Decida na mesa.`;
}

function foraDoLimite() {
  if (limite.bloqueado) throw new Error('O limite diário de tokens foi atingido. Os agentes ficam parados até a meia-noite de Brasília, ou até você escolher continuar na mesa.');
}

function desligar() {
  ligada = false;
  reuniao.encerrar();
  const n = tarefas.interromperTudo().length + pausadas.length;
  pausadas = [];
  daAgenda = [];
  aviso = n ? `${n} tarefa(s) interrompida(s), prontas para continuar.` : 'Central desligada.';
}

const ACOES = {
  '/api/modo': ({ pedir }) => {
    if (typeof pedir !== 'boolean') throw new Error('Diga se é para pedir aprovação.');
    pedirAprovacao = pedir;
    try {
      mkdirSync(DADOS, { recursive: true });
      writeFileSync(MODO, JSON.stringify({ pedirAprovacao }));
    } catch (e) { aviso = `Não consegui salvar a escolha (${e.message}); vale até fechar a central.`; }
    // o que já estava esperando segue a regra nova
    if (!pedir) aprovacoes.abertos().forEach(decidirSozinha);
    else aprovacoes.abertos().forEach((p) => { delete p.porque; });
  },
  '/api/desligar': () => desligar(),
  '/api/reuniao/iniciar': () => {
    if (reuniao.aberta) throw new Error('A reunião já está aberta.');
    acompanhar();
    reuniao.iniciar(); // lê o que cada um fez antes de pausar
    pausadas = tarefas.interromperTudo('TarefaPausada');
    aviso = pausadas.length ? `${pausadas.length} tarefa(s) pausada(s) para a reunião.` : '';
  },
  '/api/reuniao/perguntar': ({ agente, pergunta }) => reuniao.perguntar(agente, pergunta),
  '/api/reuniao/encerrar': () => {
    if (!reuniao.aberta) return;
    reuniao.encerrar();
    aviso = 'Reunião encerrada.';
    const voltar = tarefas.interrompidas().filter((t) => pausadas.includes(t.id));
    pausadas = [];
    if (!ligada) return;
    retomar(voltar);
    daAgenda.splice(0).forEach(daAgendaAgora);
  },
  '/api/limite/continuar': () => {
    const voltar = limite.continuar();
    ligada = true;
    aviso = `Limite subiu para ${limite.percentual()}%. Central ligada.`;
    retomar(tarefas.interrompidas().filter((t) => voltar.includes(t.id)));
  },
  '/api/limite/parar': () => {
    limite.pararAteAmanha();
    aviso = 'Tudo parado até o contador zerar, à meia-noite de Brasília.';
  },
  '/api/ligar': ({ modo, agente, pedido, ids }) => {
    foraDaReuniao();
    foraDoLimite();
    const voltar = modo === 'continuar' ? escolhidas(ids) : [];
    if (modo === 'nova') tarefas.nova({ agente, pedido, origem: 'pedido' });
    ligada = true;
    aviso = 'Central ligada.';
    retomar(voltar);
  },
  '/api/continuar': ({ ids }) => {
    foraDaReuniao();
    foraDoLimite();
    if (!ligada) throw new Error('A central está desligada.');
    aviso = '';
    retomar(escolhidas(ids ?? []));
  },
  '/api/excluir': ({ ids }) => {
    if (!Array.isArray(ids) || !ids.length) throw new Error('Marque pelo menos uma tarefa parada.');
    ids.forEach((id) => tarefas.excluir(id));
    pausadas = pausadas.filter((id) => !ids.includes(id));
    aviso = `${ids.length} tarefa(s) excluída(s). Os arquivos que elas produziram continuam no projeto.`;
  },
  '/api/nova': ({ agente, pedido }) => {
    foraDaReuniao();
    foraDoLimite();
    if (!ligada) throw new Error('A central está desligada.');
    tarefas.nova({ agente, pedido, origem: 'pedido' });
  },
  '/api/agenda': ({ id, ativa }) => agenda.ativar(id, ativa),
  '/api/rodar': ({ id }) => {
    foraDaReuniao();
    foraDoLimite();
    if (!ligada) throw new Error('A central está desligada.');
    const item = agenda.ler().find((i) => i.id === id);
    if (!item) throw new Error('Tarefa agendada não encontrada.');
    rodarDaAgenda(item);
  },
  '/api/desfazer': ({ tarefa }) => {
    if (tarefas.vivas.size || tarefas.gratuitas.size) throw new Error('Há tarefas rodando. Espere terminarem (ou desligue) antes de desfazer.');
    if (!historico.porTarefa(tarefa)) throw new Error('Tarefa não encontrada no mural.');
    const { feitos, pulados } = restauracao.desfazer(tarefa);
    aviso = `Tarefa desfeita: ${feitos} arquivo(s) voltaram.${pulados ? ` ${pulados} ficaram como estão porque mudaram depois.` : ''}`;
  },
  '/api/decidir': ({ id, permitir }) => {
    if (!aprovacoes.decidir(id, permitir === true, permitir === true ? undefined : 'negado por você')) throw new Error('Esse pedido já foi resolvido.');
  },
};

// ---------- servidor ----------
const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css' };
const PASTAS = [
  ['/vendor/three/build/', path.join(RAIZ, 'node_modules', 'three', 'build')],
  ['/vendor/three/addons/', path.join(RAIZ, 'node_modules', 'three', 'examples', 'jsm')],
  ['/', path.join(PREDIO, 'web')],
];

function servirArquivo(url, res) {
  const [prefixo, pasta] = PASTAS.find(([p]) => url.startsWith(p));
  const arquivo = path.resolve(pasta, decodeURIComponent(url.slice(prefixo.length)) || 'index.html');
  const tipo = TIPOS[path.extname(arquivo)];
  let existe = false;
  try { existe = statSync(arquivo).isFile(); } catch { /* 404 */ }
  if (!tipo || !existe || !arquivo.startsWith(pasta + path.sep)) { res.writeHead(404).end('não encontrado'); return; }
  res.writeHead(200, { 'content-type': `${tipo}; charset=utf-8`, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY' });
  createReadStream(arquivo).pipe(res);
}

// o que não está aqui sai como texto puro: nada produzido por um agente é executado no navegador
const MIDIAS = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.mp4': 'video/mp4', '.webm': 'video/webm', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.pdf': 'application/pdf' };

function entregar(arquivo, res) {
  let tamanho = -1;
  try { const s = statSync(arquivo); if (s.isFile()) tamanho = s.size; } catch { /* 404 */ }
  if (tamanho < 0) return json(res, 404, { erro: 'O arquivo não existe mais.' });
  res.writeHead(200, { 'content-type': MIDIAS[path.extname(arquivo).toLowerCase()] ?? 'text/plain; charset=utf-8', 'content-length': tamanho, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
  createReadStream(arquivo).pipe(res);
  return undefined;
}

const json = (res, status, corpo) => res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }).end(JSON.stringify(corpo));
const temChave = (req) => {
  const dada = Buffer.from(String(req.headers['x-predio-chave'] ?? ''));
  return dada.length === CHAVE.length && timingSafeEqual(dada, Buffer.from(CHAVE));
};

async function corpoDe(req) {
  let texto = '';
  for await (const parte of req) {
    texto += parte;
    if (texto.length > 200_000) throw new Error('pedido grande demais');
  }
  return JSON.parse(texto || '{}');
}

async function atender(req, res) {
  // só atende quem chegou pelo endereço local (barra DNS rebinding e páginas de fora)
  const locais = [`127.0.0.1:${PORTA}`, `localhost:${PORTA}`];
  if (!locais.includes(req.headers.host)) return res.writeHead(403).end();
  if (req.headers.origin && !locais.map((h) => `http://${h}`).includes(req.headers.origin)) return res.writeHead(403).end();
  const url = new URL(req.url, 'http://local').pathname;

  // pedidos das próprias tarefas: só criam e consultam, nunca decidem
  if (url === '/api/pedido' || url.startsWith('/api/pedido/')) {
    const t = tarefas.daSegredo(req.headers['x-predio-pedido']);
    if (!t) return json(res, 401, { erro: 'sem autorização' });
    if (req.method === 'POST' && url === '/api/pedido') {
      const c = await corpoDe(req);
      const entrada = c.entrada ?? {};
      // o script de pedir não sabe quem o chamou: é quem está trabalhando agora nesta tarefa
      acompanhar();
      const trabalhando = historico.porTarefa(t.id)?.etapas.findLast((e) => !e.fim)?.ag;
      const p = aprovacoes.criar({
        tarefa: t.id, sessao: c.sessao ?? t.sessao, agente: c.agente ?? trabalhando ?? t.agente ?? undefined, idAgente: c.idAgente,
        ferramenta: String(c.ferramenta),
        entrada,
        resumo: `${c.ferramenta} ${entrada.motivo ?? entrada.command ?? entrada.file_path ?? entrada.url ?? entrada.subagent_type ?? ''}`.trim(),
        detalhe: String(entrada.motivo ?? entrada.command ?? JSON.stringify(entrada, null, 2)).slice(0, 20_000),
      });
      if (p.ferramenta === 'MergeNaMain' && mergeAprovado.get(t.id) > Date.now()) {
        mergeAprovado.delete(t.id);
        p.repetido = true;
        aprovacoes.decidir(p.id, true, 'já aprovado por você');
      }
      decidirSozinha(p);
      publicar();
      return json(res, 200, { id: p.id });
    }
    const p = aprovacoes.pedidos.get(url.split('/').at(-1));
    if (req.method !== 'GET' || !p || p.tarefa !== t.id) return json(res, 404, { erro: 'não encontrado' });
    aprovacoes.vencer();
    return json(res, 200, { decisao: p.decisao, motivo: p.motivo });
  }

  // pedido do orquestrador (predio/pedir-gratis.mjs): a central chama o modelo, as chaves não saem daqui
  if (url === '/api/gratis' && req.method === 'POST') {
    const t = tarefas.daSegredo(req.headers['x-predio-pedido']);
    if (!t) return json(res, 401, { erro: 'sem autorização' });
    const { agente, arquivos } = await corpoDe(req);
    return json(res, 200, await tarefas.gratisPara(t, { agente, arquivos }));
  }

  if (req.method === 'POST') {
    const acao = Object.hasOwn(ACOES, url) ? ACOES[url] : null;
    if (!acao) return json(res, 404, { erro: 'não encontrado' });
    if (!temChave(req)) return json(res, 401, { erro: 'Abra o prédio pelo endereço com a chave que a central imprimiu.' });
    try {
      acao(await corpoDe(req));
      publicar();
      return json(res, 200, { ok: true });
    } catch (e) {
      publicar();
      return json(res, 400, { erro: e.message });
    }
  }
  if (req.method !== 'GET') return res.writeHead(405).end();
  if (url === '/api/estado') return json(res, 200, atual);
  if (url === '/api/pedidos') {
    if (!temChave(req)) return json(res, 401, { erro: 'sem chave' });
    return json(res, 200, aprovacoes.abertos().map((p) => ({ id: p.id, agente: p.agente, ferramenta: p.ferramenta, detalhe: p.detalhe, criado: p.criado, porque: p.porque })));
  }
  if (url === '/api/mural') {
    return json(res, 200, historico.mural().map((r) => ({ ...r, desfazer: restauracao.tem(r.tarefa), desfeita: restauracao.desfeita(r.tarefa) })));
  }
  if (url === '/api/desfazer') {
    if (!temChave(req)) return json(res, 401, { erro: 'Abra o prédio pelo endereço com a chave para desfazer.' });
    const id = new URL(req.url, 'http://local').searchParams.get('tarefa');
    const r = historico.porTarefa(id);
    if (!r) return json(res, 404, { erro: 'Tarefa não encontrada no mural.' });
    try {
      const { arquivos, commits } = restauracao.mudancas(id);
      const juntas = historico.terminadas().filter((o) => o !== r && o.inicio < r.fim && o.fim > r.inicio).map((o) => o.titulo);
      return json(res, 200, { arquivos: arquivos.map(({ era, ...a }) => a), commits, juntas });
    } catch (e) { return json(res, 400, { erro: e.message }); }
  }
  if (url === '/api/arquivo') {
    if (!temChave(req)) return json(res, 401, { erro: 'Abra o prédio pelo endereço com a chave para abrir arquivos.' });
    const q = new URL(req.url, 'http://local').searchParams;
    return entregar(historico.caminhoDe(q.get('tarefa'), Number(q.get('n'))), res);
  }
  if (url === '/eventos') {
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' });
    res.write(`data: ${JSON.stringify(atual)}\n\n`);
    ouvintes.add(res);
    req.on('close', () => ouvintes.delete(res));
    return undefined;
  }
  return servirArquivo(url, res);
}

const servidor = createServer((req, res) => {
  atender(req, res).catch(() => { if (!res.headersSent) res.writeHead(400); res.end(); });
});
servidor.on('error', (e) => {
  console.error(e.code === 'EADDRINUSE' ? `A porta ${PORTA} já está em uso: o prédio já está aberto?` : e.message);
  process.exit(1);
});

publicar();
servidor.listen(PORTA, '127.0.0.1', () => {
  console.log(`Prédio dos Agentes: ${URL_CENTRAL}/#chave=${CHAVE}`);
  console.log('Abra o endereço acima (com a chave) para ligar, desligar e aprovar. Não compartilhe.');
});

const seguro = (fn) => () => { try { fn(); } catch (e) { console.error(e.message); } };
setInterval(seguro(publicar), 700);
setInterval(seguro(() => {
  aprovacoes.vencer();
  limite.vencer(); // 30 minutos sem resposta: vale "Parar até amanhã"
  if (limite.virouDia()) aviso = 'Novo dia: o contador de tokens zerou. Use o LIGAR para escolher o que retomar.';
  if (!ligada) return;
  for (const item of agenda.devidas()) {
    if (reuniao.aberta) daAgenda.push(item);
    else daAgendaAgora(item);
  }
}), 15_000);
let vigiando = false;
setInterval(async () => {
  if (vigiando || !tarefas.vivas.size) return;
  vigiando = true;
  try { await tarefas.vigiar(); } finally { vigiando = false; }
}, 5000);
olharPRs();
setInterval(olharPRs, 5 * 60_000);

// fechar a central equivale a desligar
let saindo = false;
for (const sinal of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK']) {
  process.on(sinal, () => {
    if (saindo) return;
    saindo = true;
    desligar();
    process.exit(0);
  });
}
