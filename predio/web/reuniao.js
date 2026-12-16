// A reunião na tela: quem fala, o balão sobre a cabeça, a ata e a caixa de pergunta.
import * as THREE from 'three';
import { nomeDe } from './textos.js';

const id = (x) => document.getElementById(x);
const el = (tag, props = {}, ...filhos) => {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...filhos.filter(Boolean));
  return e;
};
const duracaoDaFala = (f) => (f.parado ? 1600 : Math.max(2800, f.texto.split(' ').length * 300 + 1200));

export function criarReuniao({ predio, camera, canvas, central, aoChegar, aoMudar }) {
  let dados = null; // central.reuniao
  let ordem = [];
  let vez = -1;
  let trocaEm = 0;
  let inicio = 0;
  let chegaram = false;
  let desenhado = '';
  let respostas = 0;
  let destaque = null; // última resposta, mostrada sobre quem respondeu

  const balao = id('balao');
  const faixa = id('faixa');
  const escolha = el('select');
  const texto = el('textarea', { rows: 3, placeholder: 'O que você quer saber?' });
  const enviar = el('button', { textContent: 'Perguntar', onclick: () => perguntar() });
  const ata = el('div');
  const conversa = el('div');
  const passar = el('button', { textContent: 'Próximo ▶', onclick: () => { trocaEm = 0; } });
  const pular = el('button', { textContent: 'Pular para o fim', onclick: () => { vez = ordem.length; desenhado = ''; } });
  id('reuniao').replaceChildren(
    el('h2', { textContent: 'Perguntar a um agente' }), escolha, texto, enviar, conversa,
    el('h2', { textContent: 'O que cada um disse' }), passar, pular, ata,
  );

  async function perguntar() {
    if (!texto.value.trim()) { texto.focus(); return; }
    if (await central.agir('/api/reuniao/perguntar', { agente: escolha.value, pergunta: texto.value })) texto.value = '';
  }

  function abrir(ids) {
    ordem = ids;
    vez = -1;
    chegaram = false;
    inicio = performance.now();
    respostas = 0;
    destaque = null;
    desenhado = '';
    escolha.replaceChildren(...ids.map((q) => el('option', { value: q, textContent: nomeDe(q) })));
    texto.value = '';
  }

  function desenharTextos() {
    const falados = ordem.slice(0, Math.max(0, vez + 1)).filter((q) => dados.falas[q]);
    const marca = JSON.stringify([falados, dados.conversa, dados.aviso, dados.modelo]);
    if (marca === desenhado) return;
    desenhado = marca;
    ata.replaceChildren(
      dados.aviso && el('div', { className: 'alerta', textContent: dados.aviso }),
      dados.modelo && el('div', { className: 'fraco', textContent: `🤖 Resumo feito por ${dados.modelo.modelo} · ${dados.modelo.provedor}` }),
      ...falados.map((q) => {
        const f = dados.falas[q];
        return el('div', { className: `cartao clicavel${f.problema ? ' erro' : ''}${f.parado ? ' fraco' : ''}`, onclick: () => { escolha.value = q; texto.focus(); } },
          el('strong', { textContent: nomeDe(q) }), el('div', { textContent: f.texto }));
      }).reverse(),
    );
    conversa.replaceChildren(...dados.conversa.map((c) => el('div', { className: `cartao${c.falhou ? ' erro' : ''}` },
      el('div', { className: 'fraco', textContent: `Você para ${nomeDe(c.agente)}: ${c.pergunta}` }),
      el('div', { textContent: c.resposta ?? 'pensando…' }),
    )).reverse());
    enviar.disabled = dados.conversa.some((c) => c.resposta === null);
  }

  function mostrarBalao(quem, conteudo, problema) {
    const p = quem && predio.pessoas.get(quem);
    if (!p || !p.raiz.visible) { balao.hidden = true; return; }
    const ponto = new THREE.Vector3(0, 2.1, 0).add(p.raiz.position).project(camera);
    const x = ((ponto.x + 1) / 2) * canvas.clientWidth;
    const y = ((1 - ponto.y) / 2) * canvas.clientHeight;
    const marca = `${quem}|${conteudo}`;
    if (balao.dataset.marca !== marca) {
      balao.dataset.marca = marca;
      balao.className = problema ? 'problema' : '';
      balao.replaceChildren(el('strong', { textContent: nomeDe(quem) }), el('div', { textContent: conteudo }));
    }
    balao.hidden = false;
    const metade = balao.offsetWidth / 2;
    balao.style.left = `${Math.min(Math.max(x, metade + 8), canvas.clientWidth - metade - 8)}px`;
    balao.style.top = `${Math.max(y, balao.offsetHeight + 8)}px`;
  }

  return {
    get aberta() { return dados !== null; },
    get chegaram() { return chegaram; },
    get falando() { return dados && vez >= 0 ? ordem[vez] : undefined; },
    escolher(quem) { if (dados && ordem.includes(quem)) escolha.value = quem; },

    /** Recebe a foto da central; devolve true quando a reunião começa ou termina. */
    receber(foto) {
      const nova = foto.central?.reuniao ?? null;
      const mudou = (nova?.id ?? null) !== (dados?.id ?? null);
      if (mudou && nova) abrir(foto.atores.filter((a) => a.area !== 'visitante').map((a) => a.id));
      dados = nova;
      id('normal').hidden = dados !== null;
      id('reuniao').hidden = dados === null;
      if (!dados) { balao.hidden = true; faixa.hidden = true; return mudou; }
      if (dados.conversa.filter((c) => c.resposta !== null).length > respostas) {
        respostas++;
        destaque = { ...dados.conversa.filter((c) => c.resposta !== null).at(-1), ate: performance.now() + 15_000 };
        aoMudar();
      }
      desenharTextos();
      return mudou;
    },

    /** A cada quadro: espera chegarem, passa a vez e posiciona o balão. */
    quadro(agoraMs) {
      if (!dados) return;
      if (!chegaram) {
        const andando = ordem.some((q) => predio.pessoas.get(q)?.rota.length);
        if (agoraMs - inicio > 500 && (!andando || agoraMs - inicio > 20_000)) { chegaram = true; aoChegar(); }
      }
      const atual = ordem[vez];
      if (chegaram && !dados.preparando && vez < ordem.length && agoraMs >= trocaEm) {
        vez++;
        const f = dados.falas[ordem[vez]];
        trocaEm = f ? agoraMs + duracaoDaFala(f) : 0;
        desenharTextos();
      }
      const terminou = vez >= ordem.length;
      passar.hidden = pular.hidden = terminou;
      faixa.hidden = false;
      faixa.textContent = !chegaram ? 'Indo para a sala de reunião…'
        : dados.preparando ? 'Preparando os resumos…'
        : terminou ? 'Todos falaram. Pergunte a alguém ou encerre a reunião.'
        : `Reunião: ${Math.max(1, vez + 1)} de ${ordem.length}`;

      if (destaque && agoraMs < destaque.ate) mostrarBalao(destaque.agente, destaque.resposta, destaque.falhou);
      else if (!terminou && atual && dados.falas[atual]) mostrarBalao(atual, dados.falas[atual].texto, dados.falas[atual].problema);
      else balao.hidden = true;
    },
  };
}
