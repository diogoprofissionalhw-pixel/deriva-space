// Mede as 4 tarefas de texto pelas classes reais da central, numa cópia descartável do projeto.
//   node predio/medicao/medir.mjs antes      só o Claude (configuração original)
//   node predio/medicao/medir.mjs depois     com os modelos gratuitos (rode no SEU terminal: lê as chaves);
//                                            na primeira vez, testa os candidatos e escolhe um por tarefa
//   node predio/medicao/medir.mjs escolher   testa os candidatos de novo e refaz a escolha
//   node predio/medicao/medir.mjs tabela     compara as duas medições
// Resultados e respostas completas ficam em predio/dados/medicao/.
import { spawn } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DADOS_DA_REUNIAO, TAREFAS as CASOS } from './exemplos.mjs';

const AQUI = fileURLToPath(import.meta.url);
const RAIZ = path.resolve(path.dirname(AQUI), '..', '..');
const SAIDA = path.join(RAIZ, 'predio', 'dados', 'medicao');
const ESCOLHA = process.env.PREDIO_MODELOS || path.join(RAIZ, 'predio', 'dados', 'modelos-gratis.json');

// Posto no lugar do `claude` (PREDIO_CLAUDE): chama o de verdade e anota a linha com tokens e custo.
if (process.env.MEDIR_LOG && process.argv.includes('-p')) {
  const filho = spawn('claude', process.argv.slice(2), { stdio: ['inherit', 'pipe', 'inherit'], windowsHide: true });
  let tudo = '';
  filho.stdout.on('data', (d) => { tudo += d; process.stdout.write(d); });
  filho.on('close', (codigo) => {
    const linha = tudo.split('\n').findLast((l) => l.includes('"total_cost_usd"'));
    if (linha) writeFileSync(process.env.MEDIR_LOG, linha);
    process.exitCode = codigo ?? 1;
  });
} else {
  await principal(process.argv[2], Number(process.argv[3]) || 3);
}

export function copiaDoProjeto() {
  const raiz = mkdtempSync(path.join(tmpdir(), 'deriva-medicao-'));
  for (const p of ['.claude/agents', '.claude/hooks', '.claude/settings.json', 'predio/hooks', 'predio/nucleo', 'predio/web/textos.js', 'predio/pedir-aprovacao.mjs', 'AGENTS.md', 'qa/README.md', 'qa/bugs', 'marketing/metricas.md']) {
    cpSync(path.join(RAIZ, p), path.join(raiz, p), { recursive: true });
  }
  mkdirSync(path.join(raiz, 'marketing', 'comunidade'));
  mkdirSync(path.join(raiz, 'predio', 'dados'));
  return raiz;
}

function usoDoClaude(log) {
  let r;
  try { r = JSON.parse(readFileSync(log, 'utf8')); } catch { return { tokens: 0, saida: 0, custo: 0, modelos: [] }; }
  const usos = Object.values(r.modelUsage ?? {});
  const soma = (f) => usos.reduce((n, u) => n + f(u), 0);
  return {
    tokens: soma((u) => u.inputTokens + u.cacheCreationInputTokens + u.cacheReadInputTokens + u.outputTokens),
    saida: soma((u) => u.outputTokens),
    custo: r.total_cost_usd ?? 0,
    modelos: Object.keys(r.modelUsage ?? {}),
  };
}

async function rodar(caso, comGratis, fixo) {
  const raiz = copiaDoProjeto();
  const log = path.join(raiz, 'uso.json');
  // testando um candidato, a volta para o Claude falha na hora: o teste é do modelo, e não gasta uso
  process.env.PREDIO_CLAUDE = fixo ? path.join(raiz, 'sem-claude.mjs') : AQUI;
  process.env.MEDIR_LOG = log;
  const { Gratis } = comGratis ? await import('../nucleo/gratis.mjs') : {};
  const gratis = comGratis ? new Gratis({ fixo }) : undefined;
  const antes = new Set(readdirSync(path.join(raiz, 'qa', 'bugs')));
  const inicio = Date.now();
  let saida;
  if (caso.id === 'reuniao') {
    const { Reuniao } = await import('../nucleo/reuniao.mjs');
    const agentes = Object.keys(DADOS_DA_REUNIAO).map((nome) => ({ nome }));
    const r = new Reuniao({ raiz, agentes, estado: {} });
    r.dadosDe = (id) => DADOS_DA_REUNIAO[id] ?? { registro: [], problemas: [], fez: false };
    r.iniciar();
    while (r.atual.preparando) await new Promise((ok) => setTimeout(ok, 100));
    saida = { falas: r.atual.falas, aviso: r.atual.aviso, modelo: r.atual.modelo };
  } else {
    const { Tarefas } = await import('../nucleo/tarefas.mjs');
    const { lerAgentes } = await import('../nucleo/agentes.mjs');
    saida = await new Promise((ok) => {
      const tarefas = new Tarefas({
        raiz, dados: path.join(raiz, 'predio', 'dados'), agentes: lerAgentes(raiz), urlCentral: 'http://127.0.0.1:9', gratis,
        aoEncerrar: (t) => {
          const eventos = readFileSync(path.join(raiz, 'predio', 'dados', 'eventos.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
          const fim = eventos.findLast((e) => e.ev === 'TarefaFim' || (e.ev === 'StopFailure' && e.tarefa && !e.aid));
          ok({ status: t.status, resposta: fim?.texto ?? fim?.erro ?? '', modelo: fim?.modelos?.[0], voltou: t.voltou });
        },
      });
      tarefas.nova({ agente: caso.agente, pedido: caso.pedido, origem: 'pedido' });
    });
  }
  const segundos = (Date.now() - inicio) / 1000;
  const checagens = caso.conferir(raiz, saida, antes);
  return { raiz, antes, saida, r: { segundos, ...usoDoClaude(log), checagens: checagens.map(([nome, ok]) => ({ nome, ok: !!ok })) } };
}

function guardar(destino, caso, { raiz, antes, saida }) {
  rmSync(destino, { recursive: true, force: true });
  mkdirSync(destino, { recursive: true });
  writeFileSync(path.join(destino, 'saida.json'), JSON.stringify(saida, null, 2));
  if (caso.id === 'comunidade') cpSync(path.join(raiz, 'marketing', 'comunidade'), path.join(destino, 'comunidade'), { recursive: true });
  if (caso.id === 'metricas') cpSync(path.join(raiz, 'marketing', 'metricas.md'), path.join(destino, 'metricas.md'));
  if (caso.id === 'bug') {
    for (const f of readdirSync(path.join(raiz, 'qa', 'bugs')).filter((f) => !antes.has(f))) cpSync(path.join(raiz, 'qa', 'bugs', f), path.join(destino, f));
  }
  try { rmSync(raiz, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 }); } catch { /* fica na Temp */ }
}

/** Roda cada tarefa uma vez em cada candidato e fica com o que passa em mais checagens (empate: o mais rápido). */
async function escolher() {
  const { CANDIDATOS, Gratis } = await import('../nucleo/gratis.mjs');
  const comGratuito = CASOS.filter((c) => c.agente); // o resumo da reunião fica no Claude
  const disponiveis = CANDIDATOS.filter((c) => new Gratis().temChave(c.provedor));
  const escolha = {};
  const testes = {};
  for (const caso of comGratuito) {
    console.log(`\n${caso.nome}`);
    const notas = [];
    for (const c of disponiveis) {
      process.stdout.write(`  ${c.provedor.padEnd(10)} ${c.modelo.padEnd(40)} `);
      const feito = await rodar(caso, true, c);
      const respondeu = feito.saida.modelo && feito.saida.modelo.provedor !== 'Claude Code' && !feito.saida.voltou;
      guardar(path.join(SAIDA, 'candidatos', `${caso.id}--${c.provedor}--${c.modelo.replace(/[^\w.-]+/g, '_')}`), caso, feito);
      const passou = respondeu ? feito.r.checagens.filter((x) => x.ok).length : 0;
      const nota = { ...c, passou, de: feito.r.checagens.length, segundos: feito.r.segundos, erro: respondeu ? undefined : feito.saida.voltou || feito.saida.aviso };
      notas.push(nota);
      console.log(respondeu ? `${passou}/${nota.de}  ${nota.segundos.toFixed(1)}s` : `falhou: ${nota.erro}`);
      await new Promise((ok) => setTimeout(ok, 3000)); // os planos gratuitos limitam chamadas por minuto
    }
    testes[caso.id] = notas;
    const melhor = notas.filter((n) => !n.erro && n.passou >= n.de - 1).sort((a, b) => b.passou - a.passou || a.segundos - b.segundos)[0];
    if (melhor) escolha[caso.id] = { provedor: melhor.provedor, modelo: melhor.modelo };
    console.log(melhor ? `  -> ${melhor.modelo} (${melhor.provedor})` : '  -> nenhum passou em 5 de 6 checagens: esta tarefa continua no Claude');
  }
  writeFileSync(path.join(SAIDA, 'candidatos.json'), JSON.stringify(testes, null, 2));
  if (!Object.values(testes).flat().some((n) => !n.erro)) {
    console.log('\nNenhuma chamada funcionou (veja os motivos acima). Não salvei nenhuma escolha.');
    process.exit(1);
  }
  writeFileSync(ESCOLHA, JSON.stringify(escolha, null, 2));
  console.log(`\nEscolha salva em ${ESCOLHA}\n`);
}

async function principal(modo, vezes) {
  mkdirSync(SAIDA, { recursive: true });
  if (modo === 'tabela') return (await import('./tabela.mjs')).imprimir(SAIDA);
  if (!['antes', 'depois', 'escolher'].includes(modo)) {
    console.log('Uso: node predio/medicao/medir.mjs antes | depois | escolher | tabela');
    process.exit(1);
  }
  if (modo !== 'antes') {
    const { Gratis } = await import('../nucleo/gratis.mjs');
    const falta = new Gratis().oQueFalta();
    if (falta) { console.log(falta); process.exit(1); }
    // escolha antiga apontando para um provedor desligado: testa de novo, só com os ativos
    const velha = existsSync(ESCOLHA) && Object.values(JSON.parse(readFileSync(ESCOLHA, 'utf8'))).some((m) => !new Gratis().temChave(m.provedor));
    if (modo === 'escolher' || !existsSync(ESCOLHA) || velha) await escolher();
    if (modo === 'escolher') return;
  }
  const resultado = { quando: new Date().toISOString(), modo, tarefas: {} };
  for (const caso of CASOS) {
    if (modo === 'depois' && !caso.agente) continue;
    if (process.env.MEDIR_SO && !process.env.MEDIR_SO.split(',').includes(caso.id)) continue;
    resultado.tarefas[caso.id] = { nome: caso.nome, rodadas: [] };
    for (let i = 1; i <= vezes; i++) {
      process.stdout.write(`${caso.nome} ${i}/${vezes} ... `);
      const feito = await rodar(caso, modo === 'depois');
      guardar(path.join(SAIDA, modo, `${caso.id}-${i}`), caso, feito);
      const { r } = feito;
      r.modelo = feito.saida.modelo;
      resultado.tarefas[caso.id].rodadas.push(r);
      const ruins = r.checagens.filter((c) => !c.ok).map((c) => c.nome);
      console.log(`${r.segundos.toFixed(1)}s  ${r.tokens} tokens Claude  US$ ${r.custo.toFixed(4)}  qualidade ${r.checagens.length - ruins.length}/${r.checagens.length}${ruins.length ? `  (falhou: ${ruins.join('; ')})` : ''}`);
      writeFileSync(path.join(SAIDA, `${modo}.json`), JSON.stringify(resultado, null, 2));
    }
  }
  console.log(`\nGuardado em ${path.join(SAIDA, `${modo}.json`)}`);
  if (modo === 'depois') (await import('./tabela.mjs')).imprimir(SAIDA);
}
