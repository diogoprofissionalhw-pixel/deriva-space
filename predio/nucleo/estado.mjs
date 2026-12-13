// Reduz os eventos ao que cada agente está fazendo agora. Sem relógio nem disco: fácil de testar.
export const ORQUESTRADOR = 'orquestrador';
const SEM_SINAL = 15 * 60_000;
const ERRO_DURA = 30 * 60_000;
const PASSANDO_DURA = 14_000;
const DISTRIBUINDO_DURA = 9_000;
const VISITANTE_SAI = 2 * 60_000;
const PRIORIDADE = { esperando: 4, erro: 3, trabalhando: 2, parado: 1 };

export function criarEstado(agentes) {
  const atores = new Map();
  const novo = (id, area) => ({ id, area, instancias: new Map(), historico: [], arquivos: new Map() });
  atores.set(ORQUESTRADOR, novo(ORQUESTRADOR, 'direcao'));
  for (const a of agentes) atores.set(a.nome, novo(a.nome, a.area));
  return { atores, pedidos: new Map(), terminou: new Map(), distribuidas: new Set(), novo, dia: { data: '', concluidas: 0, erros: 0 } };
}

function ator(estado, id) {
  if (!estado.atores.has(id)) estado.atores.set(id, estado.novo(id, 'visitante'));
  return estado.atores.get(id);
}

function anotar(a, ev, texto) {
  a.historico.push({ t: ev.t, texto, origem: ev.tarefa ? 'autonoma' : 'manual' });
  if (a.historico.length > 40) a.historico.shift();
}

export function aplicar(estado, ev) {
  if (!ev?.ev || !ev.s) return;
  if (ev.f === 'SubagentHandback') return; // entrega interna do relatório, não é trabalho
  const data = diaDe(ev.t);
  if (data > estado.dia.data) estado.dia = { data, concluidas: 0, erros: 0 };
  if (data === estado.dia.data) {
    if (ev.ev === 'SubagentStop' || ev.ev === 'TarefaFim') estado.dia.concluidas++;
    if (ev.ev === 'StopFailure') estado.dia.erros++;
  }
  const a = ator(estado, ev.ag || ORQUESTRADOR);
  const chave = `${ev.s}:${ev.aid ?? ''}`;
  let i = a.instancias.get(chave);
  if (!i) {
    i = { s: ev.s, aid: ev.aid, estado: 'parado', desde: ev.t, visto: ev.t };
    a.instancias.set(chave, i);
  }
  // evento atrasado de uma tarefa que já foi encerrada
  if (i.fechado && ev.t <= i.fechado) return;
  if (ev.ev === 'UserPromptSubmit') delete i.fechado;
  i.visto = ev.t;
  i.origem = ev.tarefa && ev.orig !== 'pedido' ? 'autonoma' : 'manual';
  i.tarefaId = ev.tarefa;
  const trabalhar = () => {
    if (i.estado !== 'trabalhando' && i.estado !== 'esperando') i.desde = ev.t;
    i.estado = 'trabalhando';
    i.pedido = undefined;
  };
  const encerrar = () => {
    if (i.estado === 'erro') return;
    i.estado = 'parado';
    i.fim = ev.t;
    i.pedido = undefined;
    if (ev.res) i.resultado = ev.res;
  };

  switch (ev.ev) {
    case 'UserPromptSubmit':
      trabalhar();
      i.desde = ev.t;
      // nas tarefas da central o nome vem dela; o aviso da própria sessão não o substitui
      if (ev.tarefa && !ev.desc) break;
      i.tarefa = ev.desc;
      anotar(a, ev, `Recebeu: ${ev.desc ?? 'um pedido'}`);
      break;
    case 'SubagentStart': {
      trabalhar();
      i.desde = ev.t;
      const fila = estado.pedidos.get(`${ev.s}:${a.id}`);
      i.tarefa = fila?.shift() ?? i.tarefa;
      anotar(a, ev, `Começou: ${i.tarefa ?? 'uma tarefa'}`);
      // quem terminou há pouco na mesma sessão "passa a tarefa" para este
      const antes = estado.terminou.get(ev.s);
      // quando o orquestrador distribui, a tarefa sai da cobertura, não do colega
      if (antes && !estado.distribuidas.has(ev.s) && antes.id !== a.id && ev.t - antes.t < 10 * 60_000) {
        const de = ator(estado, antes.id);
        de.passando = { para: a.id, desde: ev.t };
        anotar(de, ev, `Passou a tarefa para ${a.id}`);
        estado.terminou.delete(ev.s);
      }
      break;
    }
    case 'PreToolUse':
      trabalhar();
      i.acao = `${ev.f} ${ev.d ?? ''}`.trim();
      if (ev.alvo) {
        const k = `${ev.s}:${ev.alvo}`;
        if (!estado.pedidos.has(k)) estado.pedidos.set(k, []);
        estado.pedidos.get(k).push(ev.desc);
        if (ev.ag === ORQUESTRADOR) {
          a.distribuindo = { para: ev.alvo, desde: ev.t };
          estado.distribuidas.add(ev.s);
        }
        anotar(a, ev, `Chamou ${ev.alvo}: ${ev.desc ?? ''}`);
      }
      break;
    case 'PermissionRequest':
      i.estado = 'esperando';
      i.desde = ev.t;
      i.pedido = `${ev.f} ${ev.d ?? ''}`.trim();
      anotar(a, ev, `Pediu aprovação: ${i.pedido}`);
      break;
    case 'PostToolUse':
      trabalhar();
      if (ev.arq) a.arquivos.set(ev.arq, ev.t);
      anotar(a, ev, `${ev.f} ${ev.d ?? ''}`.trim());
      break;
    case 'PostToolUseFailure':
      trabalhar();
      a.falha = ev.t;
      anotar(a, ev, `Falhou ${ev.f}: ${ev.erro ?? ev.d ?? ''}`);
      break;
    case 'SubagentStop':
    case 'Stop':
      encerrar();
      if (ev.ev === 'SubagentStop') estado.terminou.set(ev.s, { id: a.id, t: ev.t });
      anotar(a, ev, `Terminou${ev.res ? `: ${ev.res}` : ''}`);
      break;
    case 'StopFailure':
      i.estado = 'erro';
      i.desde = ev.t;
      i.resultado = ev.erro ?? 'A sessão parou com erro';
      anotar(a, ev, `Erro: ${i.resultado}`);
      break;
    case 'Decisao':
      trabalhar();
      anotar(a, ev, `${ev.auto ? 'Aprovado automaticamente' : `Você ${ev.ok ? 'aprovou' : 'negou'}`}: ${ev.d ?? ''}`);
      break;
    case 'TarefaFim':
    case 'TarefaInterrompida':
    case 'TarefaPausada':
    case 'TarefaExcluida':
      // fecha tudo o que era desta sessão
      for (const outro of estado.atores.values()) {
        for (const x of outro.instancias.values()) {
          if (x.s !== ev.s) continue;
          x.estado = 'parado';
          x.fim = ev.t;
          x.fechado = ev.t;
          x.pedido = undefined;
        }
      }
      if (ev.res) i.resultado = ev.res;
      anotar(a, ev, ev.ev === 'TarefaFim' ? `Terminou a tarefa${ev.res ? `: ${ev.res}` : ''}` : ev.ev === 'TarefaPausada' ? 'Pausou para a reunião' : ev.ev === 'TarefaExcluida' ? 'Você excluiu a tarefa' : 'Tarefa interrompida');
      break;
    case 'SessionEnd':
      // fecha tudo o que era desta sessão
      for (const outro of estado.atores.values()) {
        for (const x of outro.instancias.values()) {
          if (x.s === ev.s && x.estado !== 'erro') { x.estado = 'parado'; x.fim = ev.t; x.pedido = undefined; }
        }
      }
      break;
  }
}

export const diaDe = (t) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export function fotografar(estado, agora) {
  const saida = [];
  for (const a of estado.atores.values()) {
    for (const i of a.instancias.values()) {
      if ((i.estado === 'trabalhando' || i.estado === 'esperando') && agora - i.visto > SEM_SINAL) { i.estado = 'parado'; i.fim = i.visto; }
      if (i.estado === 'erro' && agora - i.desde > ERRO_DURA) { i.estado = 'parado'; i.fim = i.desde; }
    }
    const lista = [...a.instancias.values()].sort((x, y) => PRIORIDADE[y.estado] - PRIORIDADE[x.estado] || y.visto - x.visto);
    const i = lista[0];
    if (a.area === 'visitante' && (!i || (i.estado === 'parado' && agora - i.visto > VISITANTE_SAI))) continue;
    const ativas = lista.filter((x) => x.estado !== 'parado').length;
    const comResultado = lista.filter((x) => x.resultado).sort((x, y) => y.visto - x.visto)[0];
    const passando = a.passando && agora - a.passando.desde < PASSANDO_DURA ? a.passando.para : undefined;
    let situacao = i?.estado ?? 'parado';
    if (passando && situacao === 'parado') situacao = 'passando';
    saida.push({
      id: a.id,
      area: a.area,
      estado: situacao,
      tarefa: i?.tarefa,
      acao: situacao === 'trabalhando' ? i.acao : undefined,
      pedido: i?.pedido,
      origem: i?.origem,
      desde: i && i.estado !== 'parado' ? i.desde : undefined,
      daCentral: i?.tarefaId ? true : undefined,
      paradoDesde: i?.fim,
      resultado: comResultado?.resultado,
      passandoPara: passando,
      falhou: a.falha && agora - a.falha < 6000 ? true : undefined,
      distribuindo: a.distribuindo && agora - a.distribuindo.desde < DISTRIBUINDO_DURA ? a.distribuindo : undefined,
      instancias: ativas,
      historico: a.historico.slice(-25),
      arquivos: [...a.arquivos].sort((x, y) => y[1] - x[1]).slice(0, 15).map(([arquivo, t]) => ({ arquivo, t })),
    });
  }
  return saida;
}
