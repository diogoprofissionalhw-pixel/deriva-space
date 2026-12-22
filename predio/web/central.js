// Botões da central, diálogo de ligar, mesa de aprovações e agenda. Tudo entra como texto.
import { duracao, nomeDe } from './textos.js';

const id = (x) => document.getElementById(x);
function el(tag, props = {}, ...filhos) {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...filhos.filter((f) => f !== undefined && f !== null && f !== false));
  return e;
}

// replaceChildren escreveria "false" na tela para os itens condicionais
const preencher = (alvo, ...filhos) => alvo.replaceChildren(...filhos.filter(Boolean));

/** A chave vem no endereço, depois do #. Some da barra e fica só nesta aba. */
function pegarChave() {
  const doEndereco = /chave=([0-9a-f]+)/.exec(location.hash)?.[1];
  if (doEndereco) {
    sessionStorage.setItem('predio.chave', doEndereco);
    history.replaceState(null, '', location.pathname);
  }
  return doEndereco ?? sessionStorage.getItem('predio.chave') ?? '';
}

export function criarCentral() {
  const chave = pegarChave();
  let central = null;
  let pedidos = [];
  let semAcesso = !chave;
  let erro = '';
  let desenhado = '';

  async function chamar(rota, corpo) {
    const r = await fetch(rota, {
      method: corpo ? 'POST' : 'GET',
      headers: { 'x-predio-chave': chave, 'content-type': 'application/json' },
      body: corpo && JSON.stringify(corpo),
    });
    semAcesso = r.status === 401;
    const dados = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(dados.erro ?? `erro ${r.status}`);
    return dados;
  }
  async function agir(rota, corpo) {
    erro = '';
    try { await chamar(rota, corpo); } catch (e) { erro = e.message; }
    await buscarPedidos();
    desenhar();
    return !erro;
  }
  /** Um arquivo do mural, como blob. Só com a chave. */
  async function arquivo(tarefa, n) {
    const r = await fetch(`/api/arquivo?tarefa=${encodeURIComponent(tarefa)}&n=${n}`, { headers: { 'x-predio-chave': chave } });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).erro ?? `erro ${r.status}`);
    return r.blob();
  }
  async function buscarPedidos() {
    if (!chave) return;
    try { pedidos = await chamar('/api/pedidos'); } catch { pedidos = []; }
  }

  // ---------- diálogo de ligar / nova tarefa ----------
  const marcadas = new Set();
  let excluindo = null; // ids esperando a confirmação
  let paradas = null; // a lista dentro do diálogo aberto
  let ligandoAberto = false;

  async function continuar(ids) {
    // a central pode já ter sido ligada por outra aba
    const rota = central.ligada ? '/api/continuar' : '/api/ligar';
    id('dialogo').close();
    await agir(rota, { modo: 'continuar', ids });
  }
  async function excluir(ids) {
    excluindo = null;
    if (await agir('/api/excluir', { ids })) ids.forEach((x) => marcadas.delete(x));
    desenharParadas();
  }

  function desenharParadas() {
    if (!paradas) return;
    const lista = central.paradas;
    const existe = new Set(lista.map((t) => t.id));
    for (const x of marcadas) if (!existe.has(x)) marcadas.delete(x);
    const bloqueada = Boolean(central.reuniao);
    const confirmar = (ids) => el('div', { className: 'cartao erro confirmar' },
      el('div', { textContent: ids.length > 1 ? `Excluir ${ids.length} tarefas? Elas saem da fila e não podem ser continuadas. Os arquivos já produzidos ficam.` : 'Excluir esta tarefa? Ela sai da fila e não pode ser continuada. Os arquivos já produzidos ficam.' }),
      el('button', { className: 'desligar', textContent: 'Sim, excluir', onclick: () => excluir(ids) }),
      el('button', { textContent: 'Não', onclick: () => { excluindo = null; desenharParadas(); } }),
    );
    const todas = lista.map((t) => {
      const marca = el('input', { type: 'checkbox', checked: marcadas.has(t.id), onchange: () => { marca.checked ? marcadas.add(t.id) : marcadas.delete(t.id); desenharParadas(); } });
      const quem = t.agente && t.agente !== 'orquestrador' ? nomeDe(t.agente) : t.fluxo ? `Fluxo de ${t.fluxo === 'qa' ? 'QA' : 'marketing'}` : t.agente ? 'Orquestrador' : 'Conversa livre';
      const parou = t.status === 'fila' ? 'na fila, começa quando houver vaga' : `parou em ${new Date(t.parou).toLocaleString('pt-BR')} (há ${duracao(Date.now() - t.parou)})`;
      return el('div', { className: 'cartao parada' },
        el('label', { className: 'linha' }, el('span', {}, marca, el('strong', { textContent: ` ${quem}` })), el('span', { className: 'fraco', textContent: parou })),
        el('div', { className: 'pedido', textContent: t.pedido }),
        el('div', { className: 'fraco', textContent: `Etapa: ${t.etapa}` }),
        excluindo?.length === 1 && excluindo[0] === t.id && !marcadas.has(t.id) ? confirmar([t.id]) : el('div', { className: 'botoes' },
          el('button', { className: 'ligar', textContent: '▶ Continuar', disabled: bloqueada || t.status === 'fila', onclick: () => continuar([t.id]) }),
          el('button', { textContent: '🗑 Excluir', onclick: () => { excluindo = [t.id]; desenharParadas(); } })),
      );
    });
    const escolhidas = [...marcadas];
    const rolagem = paradas.querySelector('.paradas')?.scrollTop ?? 0;
    preencher(paradas,
      el('h2', { textContent: `Tarefas pendentes e interrompidas (${lista.length})` }),
      !lista.length && el('div', { className: 'fraco', textContent: 'Nenhuma tarefa parada.' }),
      el('div', { className: 'paradas' }, ...todas),
      lista.length > 0 && (excluindo && (excluindo.length > 1 || marcadas.has(excluindo[0])) ? confirmar(excluindo) : el('div', { className: 'botoes' },
        el('button', { className: 'ligar', textContent: `▶ Continuar as marcadas (${escolhidas.length})`, disabled: bloqueada || !escolhidas.length, onclick: () => continuar(escolhidas) }),
        el('button', { textContent: '🗑 Excluir as marcadas', disabled: !escolhidas.length, onclick: () => { excluindo = escolhidas; desenharParadas(); } }))),
    );
    // redesenhar não pode voltar a lista ao topo nem esconder a confirmação
    const nova = paradas.querySelector('.paradas');
    if (nova) nova.scrollTop = rolagem;
    paradas.querySelector('.confirmar')?.scrollIntoView({ block: 'nearest' });
  }

  /** `modo`: 'ligar' mostra as paradas e a mensagem nova; 'nova' só a mensagem; 'paradas' só a lista. */
  function abrirDialogo(modo) {
    const d = id('dialogo');
    const ligando = modo === 'ligar';
    ligandoAberto = ligando;
    excluindo = null;
    marcadas.clear();
    const agente = el('select', {}, el('option', { value: '', textContent: 'Conversa livre (sem agente)' }),
      ...central.agentes.map((a) => el('option', { value: a, textContent: nomeDe(a) })));
    const texto = el('textarea', { rows: 4, placeholder: 'O que você quer que seja feito?' });
    const fechar = () => d.close();
    const enviar = (como) => {
      if (como === 'nova' && !texto.value.trim()) { texto.focus(); return; }
      fechar();
      agir(ligandoAberto && !central.ligada ? '/api/ligar' : '/api/nova', { modo: como, agente: agente.value, pedido: texto.value });
    };
    paradas = modo === 'nova' ? null : el('div');
    preencher(d,
      el('h1', { textContent: ligando ? 'Ligar a central' : modo === 'nova' ? 'Nova tarefa' : 'Tarefas paradas' }),
      paradas,
      ligando && el('h2', { textContent: 'Começar uma tarefa nova' }),
      modo !== 'paradas' && agente,
      modo !== 'paradas' && texto,
      modo !== 'paradas' && el('button', { textContent: ligando ? 'Ligar e enviar esta mensagem' : 'Enviar', onclick: () => enviar('nova') }),
      ligando && el('button', { textContent: 'Só ligar (para a agenda rodar)', onclick: () => enviar('so') }),
      el('button', { textContent: modo === 'paradas' ? 'Fechar' : 'Cancelar', onclick: fechar }),
    );
    desenharParadas();
    d.showModal();
  }

  // ---------- painel ----------
  function desenhar() {
    if (!central) return;
    // a conversa da reunião é desenhada à parte
    const marca = JSON.stringify([{ ...central, reuniao: Boolean(central.reuniao) }, pedidos, semAcesso, erro]);
    if (marca === desenhado) return;
    desenhado = marca;

    const bloqueado = semAcesso;
    const pedindo = central.pedirAprovacao;
    preencher(id('modo'),
      el('button', {
        className: `interruptor ${pedindo ? 'pedindo' : 'sozinha'}`,
        role: 'switch', ariaChecked: String(pedindo), disabled: bloqueado,
        title: pedindo ? 'Clique para a central aprovar sozinha o trabalho rotineiro' : 'Clique para voltar a pedir aprovação',
        onclick: () => agir('/api/modo', { pedir: !pedindo }),
      }, el('span', { textContent: 'Pedir aprovação' }), el('strong', { textContent: pedindo ? 'LIGADO' : 'DESLIGADO' })),
      el('div', { className: 'fraco', textContent: pedindo
        ? 'Tudo que não é pré-liberado vai para a sua mesa.'
        : 'Tudo é aprovado sozinho. Só vêm para a mesa o push e o merge na main, o merge de PR e o que um agente pedir pelas regras de conduta.' }),
    );
    const selo = id('selo-modo');
    selo.textContent = pedindo ? '🔒 Pedindo aprovação' : '⚡ APROVAÇÃO AUTOMÁTICA — tudo passa, menos push e merge na main';
    selo.className = `chip ${pedindo ? 'pedindo' : 'sozinha'}`;
    selo.hidden = false;
    document.body.classList.toggle('sozinha', !pedindo);
    id('automaticas').replaceChildren(...(central.automaticas.length
      ? central.automaticas.map((a) => el('div', { className: 'item' },
        el('span', { className: 'fraco', textContent: `${new Date(a.t).toLocaleString('pt-BR')} · ${nomeDe(a.agente ?? 'orquestrador')} · ${a.ferramenta}` }),
        el('div', { className: 'comando', textContent: a.detalhe }),
      ))
      : [el('div', { className: 'fraco', textContent: 'Nenhuma ainda.' })]));
    // o mesmo aviso da central aparece em cada lugar onde se age sobre ela
    const avisoCentral = () => el('div', { className: 'fraco', textContent: bloqueado ? 'Só leitura: abra pelo endereço com a chave que a central imprimiu no terminal.' : central.aviso });
    const erroCentral = () => erro && el('div', { className: 'alerta', textContent: erro });
    const ligarDesligar = () => el('button', {
      className: central.ligada ? 'desligar' : 'ligar',
      textContent: central.ligada ? '⏻ DESLIGAR' : '⏻ LIGAR',
      disabled: bloqueado || (central.reuniao && !central.ligada),
      onclick: () => (central.ligada ? agir('/api/desligar', {}) : abrirDialogo('ligar')),
    });
    preencher(id('interruptor-central'),
      el('div', { className: 'fraco', textContent: central.ligada ? 'A central está LIGADA.' : 'A central está DESLIGADA.' }),
      ligarDesligar(), avisoCentral(), erroCentral());
    preencher(id('tarefas-central'),
      !central.ligada && el('button', {
        className: 'ligar', textContent: '⏻ Ligar e escolher tarefas', disabled: bloqueado || Boolean(central.reuniao), onclick: () => abrirDialogo('ligar'),
      }),
      central.ligada && !central.reuniao && el('button', { textContent: '➕ Nova tarefa', disabled: bloqueado, onclick: () => abrirDialogo('nova') }),
      central.ligada && central.paradas.length > 0 && el('button', { textContent: `⏸ Tarefas paradas (${central.paradas.length})`, disabled: bloqueado, onclick: () => abrirDialogo('paradas') }),
      central.ligada && !central.paradas.length && el('div', { className: 'fraco', textContent: 'Nenhuma tarefa parada.' }),
      avisoCentral(), erroCentral());
    preencher(id('reuniao-central'),
      el('button', {
        className: central.reuniao ? 'ativo' : 'ligar',
        textContent: central.reuniao ? '⏹ Encerrar reunião' : '🗣 Iniciar reunião',
        disabled: bloqueado,
        onclick: () => agir(central.reuniao ? '/api/reuniao/encerrar' : '/api/reuniao/iniciar', {}),
      }),
      !central.reuniao && el('div', { className: 'fraco', textContent: 'Todos vêm para a mesa, cada um conta o que fez hoje e você pode perguntar a qualquer um. As tarefas da central pausam até você encerrar.' }),
      erroCentral());

    const lim = central.limite;
    const numero = (x) => x.toLocaleString('pt-BR');
    const barra = id('barra-limite');
    barra.className = lim.percentual >= 100 ? 'vermelha' : lim.percentual >= 80 ? 'amarela' : '';
    const resumoTokens = `Hoje: ${numero(lim.total)} de ${numero(lim.limite)} tokens (${lim.percentual}%) · degrau ${lim.degrau}%${lim.parado ? ' · PARADO' : ''}`;
    preencher(id('barra-tokens'),
      el('div', { className: 'linha' },
        el('span', { textContent: resumoTokens }),
        el('span', { className: 'fraco', textContent: `gratuito: ${numero(lim.gratis)} tokens` }),
      ),
      el('div', { className: 'trilho' }, el('div', { className: 'enchimento', style: `width:${Math.min(100, lim.percentual)}%` })),
    );
    // o gasto de cada agente fica no quadro de tokens do hall
    preencher(id('tokens-resumo'),
      el('div', { textContent: resumoTokens }),
      el('div', { className: 'fraco', textContent: `gratuito: ${numero(lim.gratis)} tokens` }));
    id('tokens-titulo').textContent = `Por agente (leitura de cache, fora do limite: ${numero(lim.leitura)})`;
    id('tokens-agentes').replaceChildren(...(lim.agentes.length
      ? lim.agentes.map((a) => el('div', {}, el('span', { textContent: nomeDe(a.nome) }), el('span', { textContent: numero(a.tokens) })))
      : [el('div', { className: 'fraco', textContent: 'Nenhum uso hoje.' })]));

    const emArquivo = central.esperandoEmArquivo;
    const cartoes = [
      ...(lim.pedido ? [el('div', { className: 'cartao esperando' },
        el('strong', { textContent: '⚠ Limite diário de tokens atingido' }),
        el('div', { textContent: `${numero(lim.total)} de ${numero(lim.limite)} tokens. Os agentes foram parados e ficam guardados para continuar. Sem resposta até ${new Date(lim.pedido.expira).toLocaleTimeString('pt-BR')}, vale "Parar até amanhã".` }),
        el('button', { className: 'ligar', textContent: `Continuar até ${lim.proximoDegrau}%`, disabled: bloqueado, onclick: () => agir('/api/limite/continuar', {}) }),
        el('button', { className: 'desligar', textContent: 'Parar até amanhã', disabled: bloqueado, onclick: () => agir('/api/limite/parar', {}) }),
      )] : []),
      ...pedidos.map((p) => el('div', { className: 'cartao esperando' },
        el('strong', { textContent: nomeDe(p.agente ?? 'orquestrador') }),
        el('div', { textContent: p.ferramenta === 'Pedido' ? 'pede a sua aprovação para:' : p.ferramenta === 'PushNaMain' ? '⚠ quer fazer push na main:' : p.ferramenta === 'MergeNaMain' ? '⚠ quer fazer merge na main:' : `quer usar ${p.ferramenta}:` }),
        p.porque && !['Pedido', 'PushNaMain', 'MergeNaMain'].includes(p.ferramenta) && el('div', { className: 'fraco', textContent: `Ficou para você: ${p.porque}` }),
        el('pre', { textContent: p.detalhe }),
        el('button', { className: 'ligar', textContent: '✔ Aprovar (só esta vez)', onclick: () => agir('/api/decidir', { id: p.id, permitir: true }) }),
        el('button', { className: 'desligar', textContent: '✘ Negar', onclick: () => agir('/api/decidir', { id: p.id, permitir: false }) }),
      )),
      ...emArquivo.posts.map((f) => el('div', { className: 'cartao', textContent: `Post aguardando seu OK: marketing/posts/${f}` })),
      ...emArquivo.prs.map((p) => el('div', { className: 'cartao' }, el('a', { href: p.url, target: '_blank', rel: 'noopener', textContent: `PR #${p.number}: ${p.title}` }))),
    ];
    if (central.pedidos && bloqueado) cartoes.unshift(el('div', { className: 'cartao esperando', textContent: `${central.pedidos} pedido(s) esperando. Abra com a chave para ver.` }));
    id('mesa').replaceChildren(...(cartoes.length ? cartoes : [el('div', { className: 'fraco', textContent: 'Nada esperando por você.' })]));
    id('aviso-manual').hidden = !central.ligada;

    id('agenda').replaceChildren(...central.agenda.map((i) => {
      const marcar = el('input', { type: 'checkbox', checked: i.ativa, disabled: bloqueado, onchange: () => agir('/api/agenda', { id: i.id, ativa: marcar.checked }) });
      const quando = `${i.dias ? i.dias.map((d) => ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'][d]).join(', ') : 'todo dia'} às ${i.horario}`;
      return el('div', { className: 'cartao' },
        el('label', {}, marcar, ` ${i.nome}`),
        el('div', { className: 'fraco', textContent: `Orquestrador → ${i.agente ? nomeDe(i.agente) : `fluxo ${i.fluxo}`} · ${quando}` }),
        central.ligada && !central.reuniao && el('button', { textContent: 'Rodar agora', disabled: bloqueado, onclick: () => agir('/api/rodar', { id: i.id }) }),
      );
    }));
  }

  let marcaParadas = '';
  const mudancas = (tarefa) => chamar(`/api/desfazer?tarefa=${encodeURIComponent(tarefa)}`);

  return {
    agir,
    arquivo,
    mudancas,
    erro: () => erro,
    /** Quantas coisas esperam a sua decisão na mesa (pedidos dos agentes e o do limite). */
    pendentes: () => (central ? pedidos.length + (central.limite?.pedido ? 1 : 0) + (semAcesso ? central.pedidos ?? 0 : 0) : 0),
    get ligada() { return Boolean(central?.ligada); },
    async atualizar(foto) {
      central = foto.central;
      // a lista do diálogo aberto segue a central, sem apagar a mensagem que você está escrevendo
      const marca = JSON.stringify([central.paradas, Boolean(central.reuniao)]);
      if (marca !== marcaParadas) {
        marcaParadas = marca;
        if (id('dialogo').open) desenharParadas();
      }
      await buscarPedidos();
      desenhar();
    },
  };
}
