// Aviso de entrega: a pessoa "fala" num balão, o aviso aparece na tela, toca um som curto e a voz
// do navegador lê a frase (sem custo). Um botão liga e desliga o som e a voz.
import * as THREE from 'three';
import { nomeDe } from './textos.js';

const CHAVE = 'predio.som';
const BALAO_DURA = 9000;
const AVISO_DURA = 12_000;

const el = (tag, classe, texto) => {
  const e = document.createElement(tag);
  if (classe) e.className = classe;
  if (texto) e.textContent = texto;
  return e;
};

export function criarAnuncios({ predio, camera, canvas, calado = () => false }) {
  let ligado = localStorage.getItem(CHAVE) !== 'nao';
  let abertura = 0;
  let visto = 0;
  let audio = null;
  const balões = new Map(); // quem → { no, ate }
  const pilha = document.getElementById('avisos');
  const botao = document.getElementById('som');
  const voz = window.speechSynthesis;

  const desenharBotao = () => {
    botao.textContent = ligado ? '🔊 Voz e som: LIGADOS' : '🔇 Voz e som: DESLIGADOS';
    botao.setAttribute('aria-pressed', String(ligado));
  };

  // o navegador só deixa tocar som depois de um clique na página
  function preparar() {
    audio ??= new AudioContext();
    if (audio.state === 'suspended') audio.resume();
  }
  addEventListener('pointerdown', preparar);
  addEventListener('keydown', preparar);

  function tocar(problema) {
    if (!audio || audio.state !== 'running') return;
    (problema ? [392, 294] : [660, 880]).forEach((freq, i) => {
      const t = audio.currentTime + i * 0.13;
      const o = audio.createOscillator();
      const g = audio.createGain();
      o.frequency.value = freq;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.18, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
      o.connect(g).connect(audio.destination);
      o.start(t);
      o.stop(t + 0.25);
    });
  }

  function falar(texto) {
    if (!voz) return;
    const fala = new SpeechSynthesisUtterance(texto);
    fala.lang = 'pt-BR';
    const vozes = voz.getVoices();
    const emPortugues = vozes.find((v) => /^pt[-_]br/i.test(v.lang)) ?? vozes.find((v) => /^pt/i.test(v.lang));
    if (emPortugues) fala.voice = emPortugues;
    voz.speak(fala);
  }
  voz?.getVoices();

  botao.onclick = () => {
    ligado = !ligado;
    localStorage.setItem(CHAVE, ligado ? 'sim' : 'nao');
    desenharBotao();
    preparar();
    if (ligado) { tocar(); falar('Voz ligada.'); } else voz?.cancel();
  };
  desenharBotao();

  function anunciar(a) {
    const problema = a.status === 'erro' || a.status === 'reprovada';
    const cartao = el('div', `aviso-entrega${problema ? ' problema' : ''}`);
    cartao.append(el('strong', '', `📣 ${a.texto}`));
    cartao.title = 'Clique para fechar';
    cartao.onclick = () => cartao.remove();
    pilha.append(cartao);
    // dentro da barra cabe um aviso por vez: o mais novo aparece, os outros esperam a vez
    while (pilha.children.length > 4) pilha.firstChild.remove();
    setTimeout(() => cartao.remove(), AVISO_DURA);

    balões.get(a.quem)?.no.remove();
    const no = el('div', `fala${problema ? ' problema' : ''}`);
    no.append(el('strong', '', nomeDe(a.quem)), el('div', '', a.texto.slice(a.texto.indexOf(': ') + 2)));
    no.hidden = true;
    canvas.parentElement.append(no);
    balões.set(a.quem, { no, ate: performance.now() + BALAO_DURA });

    if (ligado) { tocar(problema); falar(a.texto); }
  }

  return {
    get ligado() { return ligado; },
    /** Três notas subindo: chegou um pedido de aprovação na sua mesa. */
    apitar() {
      if (!ligado || !audio || audio.state !== 'running') return;
      [523, 659, 784].forEach((freq, i) => {
        const t = audio.currentTime + i * 0.12;
        const o = audio.createOscillator();
        const g = audio.createGain();
        o.frequency.value = freq;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.16, t + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
        o.connect(g).connect(audio.destination);
        o.start(t);
        o.stop(t + 0.22);
      });
    },
    receber(foto) {
      const c = foto.central;
      if (!c?.avisos) return;
      const ultimo = c.avisos.at(-1)?.n ?? 0;
      // ao abrir a página, o que já passou não é repetido
      if (!abertura) visto = ultimo;
      else if (abertura !== c.inicio) visto = 0;
      abertura = c.inicio;
      for (const a of c.avisos) if (a.n > visto) anunciar(a);
      visto = Math.max(visto, ultimo);
    },

    /** A cada quadro: os balões acompanham a cabeça de quem falou. */
    quadro() {
      for (const [quem, b] of balões) {
        if (performance.now() > b.ate) { b.no.remove(); balões.delete(quem); continue; }
        const p = predio.pessoas.get(quem);
        if (!p || !p.raiz.visible || calado()) { b.no.hidden = true; continue; }
        const ponto = new THREE.Vector3(0, 2.6, 0).add(p.raiz.position).project(camera);
        const x = ((ponto.x + 1) / 2) * canvas.clientWidth;
        const y = ((1 - ponto.y) / 2) * canvas.clientHeight;
        b.no.hidden = ponto.z > 1 || x < 0 || x > canvas.clientWidth || y < 0 || y > canvas.clientHeight;
        if (b.no.hidden) continue;
        const metade = b.no.offsetWidth / 2;
        b.no.style.left = `${Math.min(Math.max(x, metade + 8), canvas.clientWidth - metade - 8)}px`;
        b.no.style.top = `${Math.max(y, b.no.offsetHeight + 8)}px`;
      }
    },
  };
}
