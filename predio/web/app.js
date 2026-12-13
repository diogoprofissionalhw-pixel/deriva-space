import * as THREE from 'three';
import { Predio, ANDARES } from './predio3d.js';
import { criarCamera, VISTAS } from './camera.js';
import { desenharPaineis, montarControles } from './paineis.js';
import { criarCentral } from './central.js';
import { criarReuniao } from './reuniao.js';
import { criarAnuncios } from './anuncios.js';
import { criarMural } from './mural.js';

const COCHILO_DEPOIS = 10 * 60_000;
const canvas = document.getElementById('cena');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
const cena = new THREE.Scene();
cena.background = new THREE.Color(0x27335a);
cena.add(new THREE.HemisphereLight(0xffffff, 0x8890b0, 2.6));
const sol = new THREE.DirectionalLight(0xfff2dc, 1.8);
sol.position.set(12, 30, 25);
cena.add(sol);

const predio = new Predio(cena);
const central = criarCentral();
const { camera, ir, focar, verSala, atualizar } = criarCamera(canvas);
const filtros = { areas: new Set(['direcao', 'marketing', 'qa', 'visitante']), autonoma: true, manual: true, soAtivos: false };
let foto = { agora: Date.now(), atores: [] };
let recebidaEm = performance.now();
let escolhido = null;
let vista = 'geral';
const inicio = Date.now();
const entregues = new Map();

const reuniao = criarReuniao({
  predio, camera, canvas, central,
  // chegaram todos: os andares de cima saem da frente e a câmera entra na sala
  aoChegar: () => { vista = 'terreo'; marcarVista(vista); verSala(); },
  aoMudar: () => {},
});

const anuncios = criarAnuncios({ predio, camera, canvas, calado: () => reuniao.aberta });
const mural = criarMural({ central });
const agora = () => foto.agora + (performance.now() - recebidaEm);
const escolher = (quem) => {
  if (reuniao.aberta) { reuniao.escolher(quem); return; }
  escolhido = quem;
  // escolher alguém aproxima a câmera do escritório dele
  const p = predio.pessoas.get(quem);
  if (p) {
    // vista do andar dele: o que está acima sai da frente
    vista = Object.keys(ANDARES).findLast((n) => ANDARES[n] <= p.raiz.position.y + 0.5);
    marcarVista(vista);
    focar(p.raiz.position);
  }
  desenharPaineis(foto, escolhido, agora(), escolher);
  central.atualizar(foto);
};
const marcarVista = montarControles({ vistas: VISTAS, filtros, aoEscolherVista: (v) => { vista = v; ir(v); } });

function aplicarFoto(nova) {
  foto = nova;
  recebidaEm = performance.now();
  const vistos = new Set();
  const fileira = {};
  for (const a of foto.atores) {
    const indice = (fileira[a.area] = (fileira[a.area] ?? -1) + 1);
    vistos.add(a.id);
    if (!predio.pessoas.has(a.id)) predio.adicionar(a.id, a.area, indice);
  }
  for (const quem of [...predio.pessoas.keys()]) if (!vistos.has(quem)) predio.remover(quem);
  if (reuniao.receber(foto)) {
    // começou ou acabou: volta a ver o prédio inteiro para acompanhar o caminho
    escolhido = null;
    vista = 'geral';
    marcarVista(vista);
    ir(vista);
  }
  if (foto.resumo) {
    predio.resumoDoDia(foto.resumo);
    predio.quadroDeBugs(foto.resumo.bugs);
  }
  if (foto.central?.mural) predio.muralDeTarefas(foto.central.mural);
  desenharPaineis(foto, escolhido, agora(), escolher);
  central.atualizar(foto);
  anuncios.receber(foto);
  mural.receber(foto);
}

/** Decide onde cada um fica e o que faz, a partir da última foto. */
function dirigir() {
  const t = agora();
  predio.frenteSala.visible = !(reuniao.aberta && reuniao.chegaram);
  let cadeira = 0;
  for (const a of foto.atores) {
    const p = predio.pessoas.get(a.id);
    const lugar = predio.lugares.get(a.id);
    let alvo = lugar.cafe;
    let pose = 'cafe';
    let chave = 'cafe';
    p.levaPapel = false;
    const naReuniao = reuniao.aberta && a.area !== 'visitante';
    if (naReuniao) {
      const assento = predio.lugarNaReuniao(cadeira++);
      p.reuniao = assento;
      p.pose = reuniao.falando === a.id ? 'falando' : 'reuniao';
      p.falhou = false;
      if (p.destino !== 'reuniao') p.irPara('reuniao', [...predio.rota(p.raiz.position, assento.porta), ...assento.caminho]);
      p.raiz.visible = vista === 'geral' || p.raiz.position.y <= ANDARES[vista] + 0.5;
      predio.desenharTela(a.id, a);
      continue;
    }
    // sai da sala pela porta antes de voltar ao que fazia
    const saida = p.reuniao && p.destino === 'reuniao' ? p.reuniao : null;
    p.reuniao = null;
    if (a.estado === 'trabalhando') { alvo = lugar.mesa; pose = 'digitando'; chave = 'mesa'; }
    else if (a.estado === 'esperando') { alvo = lugar.aprovacao; pose = 'esperando'; chave = 'aprovacao'; }
    else if (a.estado === 'erro') { alvo = lugar.aprovacao; pose = 'erro'; chave = 'erro'; }
    else if (a.estado === 'passando' && predio.lugares.has(a.passandoPara)) {
      alvo = predio.lugares.get(a.passandoPara).porta;
      chave = `levar:${a.passandoPara}`;
      p.levaPapel = true;
    } else if (t - (a.paradoDesde ?? inicio) > COCHILO_DEPOIS) { alvo = lugar.mesa; pose = 'cochilo'; chave = 'cochilo'; }
    p.pose = pose;
    p.falhou = a.falhou === true;
    if (p.destino !== chave) {
      // só quem já entrou refaz o caminho até a porta
      const dentro = saida && p.raiz.position.y < 0.1 && p.raiz.position.z < 1.1;
      p.irPara(chave, dentro ? [...saida.caminho.slice(0, -1).reverse(), saida.porta, ...predio.rota(saida.porta, alvo)] : predio.rota(p.raiz.position, alvo));
    }
    predio.desenharTela(a.id, a);
    // cada chamada do orquestrador vira um envelope, uma vez só
    if (a.distribuindo && entregues.get(a.id) !== a.distribuindo.desde) {
      entregues.set(a.id, a.distribuindo.desde);
      predio.entregar(a.id, a.distribuindo.para);
    }

    const filtrado = !filtros.areas.has(a.area)
      || (a.origem && !filtros[a.origem])
      || (filtros.soAtivos && a.estado === 'parado');
    // nas vistas de um andar, o que está acima some para não tampar
    const acima = vista !== 'geral' && p.raiz.position.y > ANDARES[vista] + 0.5;
    p.raiz.visible = !filtrado && !acima;
  }
  predio.acenderMesa(foto.atores.some((a) => a.estado === 'esperando') || foto.resumo?.posts > 0, performance.now() / 1000);
  for (const [nome, g] of Object.entries(predio.andares)) {
    const area = { qa: 'qa', marketing: 'marketing', cobertura: 'direcao' }[nome];
    g.visible = (!area || filtros.areas.has(area)) && (vista === 'geral' || ANDARES[nome] <= ANDARES[vista]);
  }
}

// clique (sem arrastar) numa pessoa ou na tela do escritório
const raio = new THREE.Raycaster();
let apertou = null;
canvas.addEventListener('pointerdown', (e) => { apertou = [e.clientX, e.clientY]; });
canvas.addEventListener('pointerup', (e) => {
  if (!apertou || e.button !== 0 || Math.hypot(e.clientX - apertou[0], e.clientY - apertou[1]) > 5) return;
  const r = canvas.getBoundingClientRect();
  raio.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
  const visivel = (o) => { for (; o; o = o.parent) if (!o.visible) return false; return true; };
  const alvos = [...[...predio.pessoas.values()].map((p) => p.raiz), ...[...predio.telas.values()].map((t) => t.malha), predio.paredeMural].filter(Boolean);
  for (const h of raio.intersectObjects(alvos, true)) {
    if (!visivel(h.object)) continue;
    if (h.object === predio.paredeMural) { mural.abrir(); return; }
    let o = h.object;
    while (o && !o.userData.id) o = o.parent;
    if (o) { escolher(o.userData.id); return; }
  }
});

function redimensionar() {
  const { clientWidth: w, clientHeight: h } = canvas.parentElement;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  if (reuniaoPronta()) verSala(true);
  else ir(vista, true);
}
function reuniaoPronta() { return reuniao.aberta && reuniao.chegaram && vista === 'terreo'; }
new ResizeObserver(redimensionar).observe(canvas.parentElement);
redimensionar();

// tela cheia: o prédio e os painéis ocupam o monitor inteiro
const botaoTela = document.getElementById('tela-cheia');
const alternarTela = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {});
botaoTela.addEventListener('click', alternarTela);
addEventListener('keydown', (e) => {
  if (e.code !== 'KeyF' || e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.target.closest?.('textarea, input, select')) return;
  alternarTela();
});
document.addEventListener('fullscreenchange', () => {
  botaoTela.textContent = document.fullscreenElement ? '✕ Sair da tela cheia (F)' : '⛶ Tela cheia (F)';
});

const conexao = document.getElementById('conexao');
const fonte = new EventSource('/eventos');
fonte.onmessage = (e) => { conexao.textContent = '● ao vivo'; aplicarFoto(JSON.parse(e.data)); };
fonte.onerror = () => { conexao.textContent = '○ central fechada, tentando de novo…'; };
setInterval(() => desenharPaineis(foto, escolhido, agora(), escolher), 1000);
setInterval(() => { if (foto.central?.pedidos) central.atualizar(foto); }, 2000);

let antes = performance.now();
let quadros = 0;
renderer.setAnimationLoop((ms) => {
  if (ms - antes < 1000 / 31) return;
  const dt = Math.min((ms - antes) / 1000, 0.1);
  antes = ms;
  quadros++;
  dirigir();
  predio.moverEnvelopes(dt);
  const altura = canvas.clientHeight;
  for (const p of predio.pessoas.values()) {
    p.animar(ms / 1000, dt);
    p.ajustarPlaca(camera, altura);
  }
  atualizar(dt);
  reuniao.quadro(performance.now());
  anuncios.quadro();
  renderer.render(cena, camera);
});
window.__predio = { predio, camera, escolher, reuniao, renderer, get quadros() { return quadros; }, get foto() { return foto; } };
