// Painéis da esquerda e da direita. Tudo entra como texto, nunca como HTML.
import { AREAS, ESTADOS, duracao, nomeDe } from './textos.js';

function el(tag, classe, ...filhos) {
  const e = document.createElement(tag);
  if (classe) e.className = classe;
  e.append(...filhos.filter((f) => f !== undefined && f !== null && f !== false));
  return e;
}
const id = (x) => document.getElementById(x);
const selo = (origem) => origem && el('span', `selo ${origem}`, origem === 'autonoma' ? 'autônoma' : 'manual');
const nome = (a) => nomeDe(a.id);
const ha = (a, agora) => (a.desde ? ` há ${duracao(agora - a.desde)}` : '');

export function montarControles({ vistas, aoEscolherVista, filtros }) {
  const botoes = vistas.map(([chave, texto]) => {
    const b = el('button', chave === 'geral' ? 'ativo' : '', texto);
    b.onclick = () => {
      botoes.forEach((x) => x.classList.toggle('ativo', x === b));
      aoEscolherVista(chave);
    };
    id('vistas').append(b);
    return b;
  });
  const marcar = (texto, ligado, aoMudar) => {
    const c = el('input');
    c.type = 'checkbox';
    c.checked = ligado;
    c.onchange = () => aoMudar(c.checked);
    id('filtros').append(el('label', '', c, ` ${texto}`));
  };
  for (const area of ['direcao', 'marketing', 'qa', 'visitante']) {
    marcar(AREAS[area], true, (v) => (v ? filtros.areas.add(area) : filtros.areas.delete(area)));
  }
  marcar('Autônomos', true, (v) => (filtros.autonoma = v));
  marcar('Manuais', true, (v) => (filtros.manual = v));
  marcar('Só quem está ativo', false, (v) => (filtros.soAtivos = v));
  // deixa o botão certo marcado quando a câmera muda por outro caminho
  return (vista) => botoes.forEach((b, i) => b.classList.toggle('ativo', vistas[i][0] === vista));
}

function cartao(a, agora, aoEscolher) {
  const varios = a.instancias > 1 ? ` · ${a.instancias} ao mesmo tempo` : '';
  const c = el('div', `cartao clicavel ${a.estado}`,
    el('div', 'linha', el('strong', '', nome(a)), selo(a.origem)),
    el('div', 'fraco', `${AREAS[a.area] ?? a.area} · ${ESTADOS[a.estado]}${ha(a, agora)}${varios}`),
    a.tarefa && el('div', '', a.tarefa),
    a.pedido && el('div', '', `Pede: ${a.pedido}`),
    a.resultado && el('div', 'fraco', `Último resultado: ${a.resultado}`),
  );
  c.onclick = () => aoEscolher(a.id);
  return c;
}

let ultimo = '';

export function desenharPaineis(foto, escolhido, agora, aoEscolher) {
  // só redesenha quando algo muda (inclusive os segundos), para não perder rolagem nem cliques
  const chave = `${escolhido}|${Math.floor(agora / 1000) * (foto.atores.some((a) => a.desde) ? 1 : 0)}|${JSON.stringify(foto.atores)}`;
  if (chave === ultimo) return;
  ultimo = chave;

  const ativos = foto.atores.filter((a) => a.estado !== 'parado');
  id('ativos').replaceChildren(...(ativos.length
    ? ativos.map((a) => cartao(a, agora, aoEscolher))
    : [el('div', 'fraco', 'Ninguém trabalhando agora.')]));

  const pedidos = foto.atores.filter((a) => a.estado === 'esperando');
  id('mesa').replaceChildren(...(pedidos.length
    ? pedidos.map((a) => {
      const c = el('div', 'cartao clicavel esperando', el('strong', '', nome(a)), el('div', '', a.pedido ?? ''), el('div', 'fraco', 'Responda no terminal do Claude Code.'));
      c.onclick = () => aoEscolher(a.id);
      return c;
    })
    : [el('div', 'fraco', 'Nada esperando por você.')]));

  const a = foto.atores.find((x) => x.id === escolhido);
  if (!a) { id('detalhe').replaceChildren(); return; }
  const fechar = el('button', '', 'Fechar detalhes');
  fechar.onclick = () => aoEscolher(null);
  const arquivos = new Map([...a.pasta, ...a.arquivos].map((f) => [f.arquivo, f.t]));
  const historico = [...a.historico].reverse().map((h) => el('div', 'item', el('span', 'fraco', `${new Date(h.t).toLocaleTimeString('pt-BR')} `), h.texto));
  const produzido = [...arquivos].sort((x, y) => y[1] - x[1]).slice(0, 20)
    .map(([f, t]) => el('div', 'item', f, el('span', 'fraco', ` · ${new Date(t).toLocaleDateString('pt-BR')}`)));
  id('detalhe').replaceChildren(
    el('div', `cartao ${a.estado}`,
      el('div', 'linha', el('strong', '', nome(a)), selo(a.origem)),
      el('div', 'fraco', `${ESTADOS[a.estado]}${ha(a, agora)}`),
      el('div', 'fraco', a.id),
      a.descricao && el('div', 'fraco', a.descricao),
      a.tarefa && el('div', '', `Tarefa: ${a.tarefa}`),
      a.acao && el('div', '', `Agora: ${a.acao}`),
      a.pedido && el('div', '', `Pede: ${a.pedido}`),
      a.passandoPara && el('div', '', `Levando a tarefa para ${nomeDe(a.passandoPara)}`),
      a.resultado && el('div', '', `Último resultado: ${a.resultado}`),
      el('h2', '', 'O que fez'),
      ...(historico.length ? historico : [el('div', 'fraco', 'Sem eventos desde que o registro começou.')]),
      el('h2', '', 'O que já produziu'),
      ...(produzido.length ? produzido : [el('div', 'fraco', 'Nenhum arquivo ainda.')]),
    ),
    fechar,
  );
}
