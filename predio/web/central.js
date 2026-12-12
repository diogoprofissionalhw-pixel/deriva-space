// Botões da central, diálogo de ligar, mesa de aprovações e agenda. Tudo entra como texto.
import { nomeDe } from './textos.js';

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
  async function buscarPedidos() {
    if (!chave) return;
    try { pedidos = await chamar('/api/pedidos'); } catch { pedidos = []; }
  }

  // ---------- diálogo de ligar / nova tarefa ----------
  function abrirDialogo(ligando) {
    const d = id('dialogo');
    const agente = el('select', {}, el('option', { value: '', textContent: 'Conversa livre (sem agente)' }),
      ...central.agentes.map((a) => el('option', { value: a, textContent: nomeDe(a) })));
    const texto = el('textarea', { rows: 5, placeholder: 'O que você quer que seja feito?' });
    const fechar = () => d.close();
    const enviar = (modo) => {
      if (modo === 'nova' && !texto.value.trim()) { texto.focus(); return; }
      fechar();
      const corpo = { modo, agente: agente.value, pedido: texto.value };
      agir(ligando ? '/api/ligar' : '/api/nova', corpo);
    };
    const continuar = el('button', {
      textContent: central.interrompidas ? `▶ Continuar o que estava em andamento (${central.interrompidas})` : 'Nada interrompido para continuar',
      disabled: !central.interrompidas,
      onclick: () => enviar('continuar'),
    });
    preencher(d,
      el('h1', { textContent: ligando ? 'Ligar a central' : 'Nova tarefa' }),
      ligando && continuar,
      ligando && el('h2', { textContent: 'ou começar com uma mensagem nova' }),
      agente,
      texto,
      el('button', { textContent: ligando ? 'Ligar e enviar esta mensagem' : 'Enviar', onclick: () => enviar('nova') }),
      ligando && el('button', { textContent: 'Só ligar (para a agenda rodar)', onclick: () => enviar('so') }),
      el('button', { textContent: 'Cancelar', onclick: fechar }),
    );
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
        : 'A rotina é aprovada sozinha. Publicar, git, PR/issue, apagar, src/, fora do projeto e senhas continuam na mesa.' }),
    );
    const selo = id('selo-modo');
    selo.textContent = pedindo ? '🔒 Pedindo aprovação' : '⚡ APROVAÇÃO AUTOMÁTICA — a rotina passa sem você';
    selo.className = pedindo ? 'pedindo' : 'sozinha';
    selo.hidden = false;
    id('cena').parentElement.classList.toggle('sozinha', !pedindo);
    id('automaticas').replaceChildren(...(central.automaticas.length
      ? central.automaticas.map((a) => el('div', { className: 'item' },
        el('span', { className: 'fraco', textContent: `${new Date(a.t).toLocaleString('pt-BR')} · ${nomeDe(a.agente ?? 'orquestrador')} · ${a.ferramenta}` }),
        el('div', { className: 'comando', textContent: a.detalhe }),
      ))
      : [el('div', { className: 'fraco', textContent: 'Nenhuma ainda.' })]));
    preencher(id('central'),
      el('button', {
        className: central.ligada ? 'desligar' : 'ligar',
        textContent: central.ligada ? '⏻ DESLIGAR' : '⏻ LIGAR',
        disabled: bloqueado || (central.reuniao && !central.ligada),
        onclick: () => (central.ligada ? agir('/api/desligar', {}) : abrirDialogo(true)),
      }),
      central.ligada && !central.reuniao && el('button', { textContent: '➕ Nova tarefa', disabled: bloqueado, onclick: () => abrirDialogo(false) }),
      el('button', {
        className: central.reuniao ? 'ativo' : '',
        textContent: central.reuniao ? '⏹ Encerrar reunião' : '🗣 Reunião',
        disabled: bloqueado,
        onclick: () => agir(central.reuniao ? '/api/reuniao/encerrar' : '/api/reuniao/iniciar', {}),
      }),
      el('div', { className: 'fraco', textContent: bloqueado ? 'Só leitura: abra pelo endereço com a chave que a central imprimiu no terminal.' : central.aviso }),
      erro && el('div', { className: 'alerta', textContent: erro }),
    );

    const emArquivo = central.esperandoEmArquivo;
    const cartoes = [
      ...pedidos.map((p) => el('div', { className: 'cartao esperando' },
        el('strong', { textContent: nomeDe(p.agente ?? 'orquestrador') }),
        el('div', { textContent: `quer usar ${p.ferramenta}:` }),
        p.porque && el('div', { className: 'fraco', textContent: `Ficou para você: ${p.porque}` }),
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

  return {
    agir,
    async atualizar(foto) {
      central = foto.central;
      await buscarPedidos();
      desenhar();
    },
  };
}
