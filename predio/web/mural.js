// Painel "Mural": as tarefas terminadas, com filtros e os detalhes de cada uma. Tudo entra como texto.
import { AREAS, STATUS, duracao } from './textos.js';

const id = (x) => document.getElementById(x);
const el = (tag, props = {}, ...filhos) => {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...filhos.filter((f) => f !== undefined && f !== null && f !== false));
  return e;
};
const dia = (t) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const quando = (t) => new Date(t).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const NOMES_DAS_AREAS = { ...AREAS, outros: 'Outros' };
const modeloDe = (r) => (r.modelos?.length
  ? `🤖 ${r.modelos.map((m) => `${m.modelo} · ${m.provedor}`).join(' + ')}${r.voltou && !r.limite ? ' (voltou do modelo gratuito)' : ''}`
  : '🤖 modelo não registrado');

function aprovacoes(a) {
  if (!a.total) return 'Nenhuma aprovação foi pedida.';
  const partes = [];
  if (a.automaticas) partes.push(`${a.automaticas} aprovada(s) automaticamente`);
  if (a.aprovadas) partes.push(`${a.aprovadas} aprovada(s) por você`);
  if (a.negadas) partes.push(`${a.negadas} negada(s)`);
  return `${a.total} aprovação(ões) pedida(s)${partes.length ? `: ${partes.join(', ')}` : ''}.`;
}

export function criarMural({ central }) {
  const painel = id('mural');
  const botao = id('abrir-mural');
  let lista = [];
  let versao = null;
  let total = 0;
  const abertos = new Set();
  const filtro = { area: '', status: '', de: '', ate: '' };
  let erro = '';

  const escolha = (chave, rotulo, opcoes) => {
    const s = el('select', { onchange: () => { filtro[chave] = s.value; desenhar(); } },
      el('option', { value: '', textContent: rotulo }),
      ...Object.entries(opcoes).map(([value, textContent]) => el('option', { value, textContent })));
    return s;
  };
  const data = (chave, rotulo) => {
    const i = el('input', { type: 'date', onchange: () => { filtro[chave] = i.value; desenhar(); } });
    return el('label', {}, `${rotulo} `, i);
  };
  const cartoes = el('div', { id: 'mural-lista' });
  const contagem = el('div', { className: 'fraco' });
  painel.replaceChildren(
    el('div', { className: 'mural-topo' },
      el('h1', { textContent: '🗂 Mural de tarefas' }),
      el('button', { textContent: '✕ Fechar (Esc)', onclick: () => fechar() })),
    el('div', { className: 'mural-filtros' },
      escolha('area', 'Todas as áreas', { marketing: 'Marketing', qa: 'QA', direcao: 'Orquestrador', outros: 'Outros' }),
      escolha('status', 'Todos os status', STATUS),
      data('de', 'De'),
      data('ate', 'Até')),
    contagem,
    cartoes,
  );

  async function abrirArquivo(registro, n) {
    // a aba é aberta já no clique, senão o navegador a bloqueia
    const aba = window.open('', '_blank');
    erro = '';
    try {
      const blob = await central.arquivo(registro, n);
      const url = URL.createObjectURL(blob);
      if (aba) { aba.opener = null; aba.location = url; }
      setTimeout(() => URL.revokeObjectURL(url), 10 * 60_000);
    } catch (e) {
      aba?.close();
      erro = e.message;
      desenhar();
    }
  }

  /** Mostra o que mudaria e só faz depois do seu "sim". */
  async function desfazer(r, caixa) {
    const falhou = (texto) => caixa.replaceChildren(el('div', { className: 'alerta', textContent: texto }));
    let m;
    try { m = await central.mudancas(r.tarefa); } catch (e) { falhou(e.message); return; }
    const acoes = { apagar: 'será apagado (a tarefa criou)', recriar: 'volta a existir (a tarefa apagou)', voltar: 'volta à versão de antes' };
    const vao = m.arquivos.filter((a) => !a.pulado);
    const ficam = m.arquivos.filter((a) => a.pulado);
    caixa.replaceChildren(el('div', { className: 'cartao erro confirmar-desfazer' },
      el('strong', { textContent: vao.length ? `Desfazer "${r.titulo}" mexe em ${vao.length} arquivo(s):` : 'Não há nada para desfazer nos arquivos.' }),
      el('div', { className: 'mudancas' }, ...vao.map((a) => el('div', { className: 'item', textContent: `${a.arquivo}: ${acoes[a.acao]}` }))),
      ficam.length > 0 && el('div', { className: 'alerta', textContent: `${ficam.length} arquivo(s) mudaram depois da tarefa e ficam como estão: ${ficam.slice(0, 8).map((a) => a.arquivo).join(', ')}` }),
      m.juntas.length > 0 && el('div', { className: 'alerta', textContent: `Atenção: outras tarefas rodaram ao mesmo tempo e podem estar nesta lista: ${m.juntas.join(', ')}` }),
      m.commits && el('div', { className: 'alerta', textContent: 'Houve commits enquanto a tarefa rodava: eles continuam no git, só os arquivos voltam.' }),
      vao.length > 0 && el('button', { className: 'desligar', textContent: 'Sim, desfazer', onclick: async () => {
        if (await central.agir('/api/desfazer', { tarefa: r.tarefa })) buscar();
        else falhou(central.erro());
      } }),
      el('button', { textContent: 'Não', onclick: () => caixa.replaceChildren() }),
    ));
    caixa.scrollIntoView({ block: 'nearest' });
  }

  function detalhes(r) {
    return el('div', { className: 'detalhes' },
      r.voltou && el('div', { className: 'item alerta', textContent: r.limite
        ? `O modelo gratuito estava no limite de uso, então a tarefa voltou para o Claude (${r.voltou}).`
        : `O modelo gratuito não serviu desta vez (${r.voltou}). A tarefa foi feita pelo Claude.` }),
      el('h2', { textContent: 'Seu pedido' }),
      el('pre', { textContent: r.pedido || 'O pedido não foi registrado.' }),
      el('h2', { textContent: 'Resultado' }),
      el('div', { textContent: r.resumo || 'Sem resumo.' }),
      r.etapas.length > 0 && el('h2', { textContent: 'Etapas' }),
      ...r.etapas.map((e, i) => el('div', { className: 'item' },
        el('strong', { textContent: `${i + 1}. ${e.nome}` }),
        el('span', { className: 'fraco', textContent: ` · ${duracao(e.duracao)}${e.falhou ? ' · falhou' : ''}` }),
        e.desc && el('div', { textContent: e.desc }),
        e.resumo && el('div', { className: 'fraco', textContent: e.resumo }))),
      el('h2', { textContent: 'Problemas encontrados' }),
      ...(r.problemas.length ? r.problemas.map((p) => el('div', { className: 'item alerta', textContent: p })) : [el('div', { className: 'fraco', textContent: 'Nenhum registrado.' })]),
      el('h2', { textContent: 'Arquivos produzidos' }),
      ...(r.arquivos.length
        ? r.arquivos.map((f, n) => el('div', { className: 'item arquivo' },
          el('span', { textContent: f }),
          el('button', { textContent: 'Abrir', onclick: () => abrirArquivo(r.id, n) })))
        : [el('div', { className: 'fraco', textContent: 'Nenhum.' })]),
      el('h2', { textContent: 'Aprovações' }),
      el('div', { textContent: aprovacoes(r.aprovacoes) }),
      r.automaticos.length > 0 && el('h2', { textContent: `Comandos aprovados automaticamente (${r.automaticos.length})` }),
      r.automaticos.length > 0 && el('div', { className: 'automaticos' }, ...r.automaticos.map((a) => el('div', { className: 'item' },
        el('span', { className: 'fraco', textContent: [new Date(a.t).toLocaleTimeString('pt-BR'), a.nome, a.ferramenta].filter(Boolean).join(' · ') }),
        el('div', { className: 'comando', textContent: a.comando })))),
    );
  }

  function cartao(r) {
    const c = el('details', { className: `cartao mural-cartao ${r.status}`, open: abertos.has(r.id) },
      el('summary', {},
        el('div', { className: 'linha' },
          el('strong', { textContent: r.titulo }),
          el('span', { className: `selo ${r.status}`, textContent: STATUS[r.status] })),
        el('div', { className: 'fraco', textContent: `${r.nome} · ${NOMES_DAS_AREAS[r.area] ?? r.area} · ${quando(r.fim)} · durou ${duracao(r.duracao)}` }),
        el('div', { className: 'fraco', textContent: modeloDe(r) }),
        r.limite && el('div', { className: 'alerta', textContent: '⏳ Voltou para o Claude por limite do modelo gratuito (429)' })),
    );
    const caixa = el('div');
    const resumo = c.querySelector('summary');
    if (r.desfeita) resumo.append(el('div', { className: 'fraco', textContent: '↩ Desfeita: os arquivos voltaram ao que eram antes desta tarefa.' }));
    else if (r.desfazer) {
      resumo.append(el('button', {
        className: 'desfazer', textContent: '↩ Desfazer esta tarefa',
        // o botão fica no resumo: não pode abrir e fechar o cartão junto
        onclick: (e) => { e.preventDefault(); c.open = true; desfazer(r, caixa); },
      }));
      c.append(caixa);
    }
    if (abertos.has(r.id)) c.append(detalhes(r));
    c.addEventListener('toggle', () => {
      if (c.open) { abertos.add(r.id); if (!c.querySelector('.detalhes')) c.append(detalhes(r)); } else abertos.delete(r.id);
    });
    return c;
  }

  function desenhar() {
    const visiveis = lista.filter((r) => (!filtro.area || r.area === filtro.area)
      && (!filtro.status || r.status === filtro.status)
      && (!filtro.de || dia(r.fim) >= filtro.de)
      && (!filtro.ate || dia(r.fim) <= filtro.ate));
    contagem.textContent = `${visiveis.length} de ${lista.length} tarefa(s)`;
    contagem.className = erro ? 'alerta' : 'fraco';
    if (erro) contagem.textContent = erro;
    cartoes.replaceChildren(...(visiveis.length
      ? visiveis.map(cartao)
      : [el('div', { className: 'fraco', textContent: lista.length ? 'Nada com esses filtros.' : 'Nenhuma tarefa terminada ainda.' })]));
  }

  async function buscar() {
    try {
      lista = await (await fetch('/api/mural')).json();
      desenhar();
    } catch { versao = null; }
  }

  function abrir(cartaoAberto) {
    if (cartaoAberto) abertos.add(cartaoAberto);
    painel.hidden = false;
    erro = '';
    desenhar();
    buscar();
  }
  function fechar() { painel.hidden = true; }
  if (botao) botao.onclick = () => (painel.hidden ? abrir() : fechar());
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && !painel.hidden) fechar(); });

  return {
    abrir,
    get aberto() { return !painel.hidden; },
    receber(foto) {
      const m = foto.central?.mural;
      if (!m) return;
      if (m.total !== total) { total = m.total; if (botao) botao.textContent = `🗂 Mural (${total})`; }
      if (m.versao === versao) return;
      versao = m.versao;
      if (!painel.hidden) buscar();
    },
  };
}
