import * as THREE from 'three';
import { Predio } from './escritorio3d.js';
import { montarEntorno, ambiente, CEU } from './entorno.js';
import { criarCamera } from './camera.js';
import { desenharPaineis, montarControles } from './paineis.js';
import { criarCentral } from './central.js';
import { criarReuniao } from './reuniao.js';
import { criarAnuncios } from './anuncios.js';
import { criarMural } from './mural.js';
import { nomeDe, ESTADOS } from './textos.js';
import { ANDARES } from './planta.js';

const COCHILO_DEPOIS = 10 * 60_000;
const id = (x) => document.getElementById(x);
const canvas = id('cena');

// ---------- cena ----------
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.95;
const cena = new THREE.Scene();
cena.background = CEU.horizonte.clone();
cena.fog = new THREE.Fog(CEU.horizonte.clone(), 160, 640);
cena.environment = ambiente(renderer);
cena.environmentIntensity = 0.45;
cena.add(new THREE.HemisphereLight(0xeaf3ff, 0x8a8a6a, 1.05));
const sol = new THREE.DirectionalLight(0xfff0d8, 2.5);
sol.position.set(-26, 44, 32);
sol.castShadow = true;
sol.shadow.mapSize.set(4096, 4096);
Object.assign(sol.shadow.camera, { left: -36, right: 36, top: 36, bottom: -36, near: 1, far: 140 });
sol.shadow.bias = -0.0003;
sol.shadow.normalBias = 0.03;
sol.target.position.set(0, 0, 2);
cena.add(sol, sol.target);

const entorno = montarEntorno(cena);
const predio = new Predio(cena);
const central = criarCentral();
const cam = criarCamera(canvas);
const { camera } = cam;
const filtros = { areas: new Set(['direcao', 'marketing', 'qa', 'visitante']), autonoma: true, manual: true, soAtivos: false };
montarControles({ filtros });
let foto = { agora: Date.now(), atores: [] };
let recebidaEm = performance.now();
let escolhido = null;
const inicio = Date.now();
const entregues = new Map();
const agora = () => foto.agora + (performance.now() - recebidaEm);

// ---------- vistas: 0 de fora; 1, 2, 3 = térreo, Marketing, QA abertos ----------
const ANGULO = { fora: [-0.6, 0.2], andar: [0, 1.02] };
const botoesAndar = [...document.querySelectorAll('#andares button')];
function verAndar(vista, { pular = false } = {}) {
  predio.mostrar(vista);
  const [giro, incl] = vista === 0 ? ANGULO.fora : ANGULO.andar;
  cam.enquadrar(predio.caixa(vista), giro, incl);
  if (pular) cam.pular();
  botoesAndar.forEach((b) => b.classList.toggle('ativo', Number(b.dataset.vista) === vista));
  sinalizarAndares();
}
botoesAndar.forEach((b) => { b.onclick = () => verAndar(Number(b.dataset.vista)); });

/** O botão de um andar escondido ganha um ponto se alguém de lá espera ou errou. */
function sinalizarAndares() {
  for (const b of botoesAndar) {
    const vista = Number(b.dataset.vista);
    const alerta = vista > 0 && vista !== predio.vista ? predio.alertas[vista - 1] : null;
    b.dataset.sinal = alerta ?? '';
    b.title = `${vista === 0 ? 'Ver o prédio de fora' : `Abrir ${ANDARES[vista - 1].nome}`} (tecla ${vista})${alerta === 'erro' ? ' · alguém com erro' : alerta === 'esperando' ? ' · alguém esperando você' : ''}`;
  }
}

// ---------- janelas ----------
const janela = id('janela');
let janelaAberta = null;
const TITULOS = {
  mesa: '🗂 Minha mesa', interruptor: '⏻ Interruptor da central', reuniao: '🗣 Sala de reunião',
  estatisticas: '📊 Estatísticas', tokens: '🔢 Tokens por agente',
};
function abrirJanela(nome, titulo) {
  janelaAberta = nome;
  id('janela-titulo').textContent = titulo ?? TITULOS[nome];
  for (const s of janela.querySelectorAll('section')) s.hidden = s.dataset.janela !== nome;
  janela.hidden = false;
  janela.querySelector('.corpo').scrollTop = 0;
}
function fecharJanela() {
  if (janelaAberta === 'agente') { escolhido = null; desenharPaineis(foto, escolhido, agora(), escolher); }
  janelaAberta = null;
  janela.hidden = true;
}
id('janela-fechar').onclick = fecharJanela;

/** Clicou num objeto do cenário: abre a janela dele. */
function usar(obj) {
  if (obj.id === 'mural') { mural.abrir(); return; }
  abrirJanela(obj.id);
}

/** Leva a câmera até um objeto (abrindo o andar dele) e usa. */
function irAte(nome) {
  const obj = predio.interativos.find((o) => o.id === nome);
  if (!obj) return;
  if (predio.vista !== 1) verAndar(1);
  cam.focar(obj.ponto, 14);
  usar(obj);
}

// ---------- reunião, avisos, mural ----------
const reuniao = criarReuniao({
  predio, camera, canvas, central,
  aoChegar: () => { if (predio.vista === 1) cam.focar(predio.salaReuniao.centro, 17); },
  aoMudar: () => {},
});
const anuncios = criarAnuncios({ predio, camera, canvas, calado: () => reuniao.aberta });
const mural = criarMural({ central });

function escolher(quem) {
  if (reuniao.aberta && quem) { reuniao.escolher(quem); abrirJanela('reuniao'); return; }
  escolhido = quem;
  desenharPaineis(foto, escolhido, agora(), escolher);
  if (!quem) { if (janelaAberta === 'agente') fecharJanela(); return; }
  abrirJanela('agente', `👤 ${nomeDe(quem)}`);
  const p = predio.pessoas.get(quem);
  if (!p) return;
  const vista = Math.round(p.raiz.position.y / 3.4) + 1;
  if (predio.vista !== vista) verAndar(vista);
  cam.focar(p.raiz.position, Math.min(cam.distancia, 20));
}

// ---------- aviso de aprovação na barra ----------
const avisoAprovacao = id('aviso-aprovacao');
let pendentesAntes = 0;
function atualizarAviso() {
  const n = central.pendentes();
  avisoAprovacao.hidden = n === 0;
  avisoAprovacao.textContent = `🔔 ${n} ${n === 1 ? 'aprovação' : 'aprovações'}`;
  if (n > pendentesAntes) anuncios.apitar();
  pendentesAntes = n;
}
avisoAprovacao.onclick = () => irAte('mesa');

function desenharNumeros(r) {
  if (!r) return;
  const bugs = Object.values(r.bugs ?? {}).reduce((a, b) => a + b, 0);
  const detalhe = [['critica', 'crítica'], ['alta', 'alta'], ['media', 'média'], ['baixa', 'baixa']].map(([g, n]) => `${r.bugs?.[g] ?? 0} ${n}`).join(' · ');
  id('numeros').replaceChildren(...[
    ['Tarefas concluídas', r.concluidas], ['Trabalhando agora', r.trabalhando], ['Esperando você', r.esperando],
    ['Erros', r.erros], ['Bugs abertos', `${bugs} (${detalhe})`], ['Posts para aprovar', r.posts],
  ].map(([rotulo, valor]) => {
    const d = document.createElement('div');
    const a = document.createElement('span');
    const b = document.createElement('strong');
    a.textContent = rotulo;
    b.textContent = String(valor ?? 0);
    d.append(a, b);
    return d;
  }));
}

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
    // começou: abre o térreo na sala de reunião
    escolhido = null;
    if (reuniao.aberta) { abrirJanela('reuniao'); verAndar(1); cam.focar(predio.salaReuniao.centro, 22); }
  }
  if (foto.resumo) {
    predio.resumoDoDia(foto.resumo);
    predio.quadroDeBugs(foto.resumo.bugs);
    desenharNumeros(foto.resumo);
  }
  if (foto.central?.mural) predio.muralDeTarefas(foto.central.mural);
  if (foto.central?.tokens) predio.quadroTokens(foto.central.tokens);
  desenharPaineis(foto, escolhido, agora(), escolher);
  central.atualizar(foto).then(atualizarAviso);
  anuncios.receber(foto);
  mural.receber(foto);
}

/** Decide onde cada um fica e o que faz, a partir da última foto. */
function dirigir(segundos) {
  const t = agora();
  let cadeira = 0;
  const alertas = ANDARES.map(() => null);
  for (const a of foto.atores) {
    const p = predio.pessoas.get(a.id);
    const lugar = predio.lugares.get(a.id);
    if (!p || !lugar) continue;
    let alvo = lugar.cafe;
    let pose = 'cafe';
    let chave = 'cafe';
    let frente = 0;
    p.levaPapel = false;
    const naReuniao = reuniao.aberta && a.area !== 'visitante';
    if (naReuniao) {
      const assento = predio.lugarNaReuniao(cadeira++);
      p.reuniao = assento;
      p.pose = reuniao.falando === a.id ? 'falando' : 'reuniao';
      p.falhou = false;
      if (p.destino !== 'reuniao') p.irPara('reuniao', predio.rota(p.raiz.position, assento.ponto));
      p.raiz.visible = predio.pessoaVisivel(p);
      predio.desenharTela(a.id, a);
      predio.estadoDaSala(a.id, 'parado', segundos);
      continue;
    }
    p.reuniao = null;
    if (a.estado === 'trabalhando') { alvo = lugar.mesa; pose = 'digitando'; chave = 'mesa'; frente = lugar.frenteMesa; }
    else if (a.estado === 'esperando') { alvo = lugar.aprovacao; pose = 'esperando'; chave = 'aprovacao'; }
    else if (a.estado === 'erro') { alvo = lugar.aprovacao; pose = 'erro'; chave = 'erro'; }
    else if (a.estado === 'passando' && predio.lugares.has(a.passandoPara)) {
      alvo = predio.lugares.get(a.passandoPara).porta;
      chave = `levar:${a.passandoPara}`;
      p.levaPapel = true;
    } else if (t - (a.paradoDesde ?? inicio) > COCHILO_DEPOIS) { alvo = lugar.mesa; pose = 'cochilo'; chave = 'cochilo'; frente = lugar.frenteMesa; }
    if (lugar.visitante) { pose = a.estado === 'trabalhando' ? 'digitando' : 'sentado'; frente = lugar.frenteMesa; }
    p.pose = pose;
    p.frente = frente;
    p.falhou = a.falhou === true;
    if (p.destino !== chave) p.irPara(chave, predio.rota(p.raiz.position, alvo));
    predio.desenharTela(a.id, a);
    predio.estadoDaSala(a.id, a.estado, segundos);
    if (a.estado === 'erro' || a.estado === 'esperando') {
      const n = predio.andarDe(a.id);
      if (alertas[n] !== 'erro') alertas[n] = a.estado;
    }
    // cada chamada do orquestrador vira um envelope, uma vez só
    if (a.distribuindo && entregues.get(a.id) !== a.distribuindo.desde) {
      entregues.set(a.id, a.distribuindo.desde);
      predio.entregar(a.id, a.distribuindo.para);
    }
    const filtrado = !filtros.areas.has(a.area)
      || (a.origem && !filtros[a.origem])
      || (filtros.soAtivos && a.estado === 'parado');
    p.raiz.visible = !filtrado && predio.pessoaVisivel(p);
  }
  alertas.forEach((e, n) => predio.alertaDoAndar(n, e, segundos));
  if (alertas.join() !== predio.alertas.join()) { predio.alertas = alertas; sinalizarAndares(); }
  predio.acenderMesa(central.pendentes() > 0 || foto.resumo?.posts > 0, segundos);
  predio.mostrarCentral(central.ligada, anuncios.ligado);
}

// ---------- mouse: clicar abre; passar o mouse mostra o nome completo ----------
const raio = new THREE.Raycaster();
const visivel = (o) => { for (; o; o = o.parent) if (!o.visible) return false; return true; };
function apontado(e) {
  const r = canvas.getBoundingClientRect();
  raio.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
  for (const h of raio.intersectObjects([predio.grupo, ...[...predio.pessoas.values()].map((p) => p.raiz)], true)) {
    if (!visivel(h.object)) continue;
    let o = h.object;
    while (o && o.userData.id === undefined && o.userData.interativo === undefined && o.userData.andar === undefined) o = o.parent;
    if (!o) continue;
    if (o.userData.interativo) return { objeto: predio.interativos.find((x) => x.id === o.userData.interativo) };
    if (o.userData.id) return { agente: o.userData.id };
    if (o.userData.andar !== undefined && predio.vista - 1 !== o.userData.andar) return { andar: o.userData.andar };
    // bateu em parede ou móvel do andar aberto: segue procurando atrás? não, o primeiro que cobre vale
    return null;
  }
  return null;
}

function textoDoAgente(quem) {
  const a = foto.atores.find((x) => x.id === quem);
  if (!a) return nomeDe(quem);
  const estado = ESTADOS[a.estado] ?? a.estado;
  const tarefa = a.estado === 'esperando' ? a.pedido : a.estado === 'parado' ? '' : a.tarefa;
  return `${nomeDe(quem)} · ${estado}${tarefa ? ` · ${String(tarefa).slice(0, 70)}` : ''}`;
}

canvas.addEventListener('pointerup', (e) => {
  if (e.button !== 0 || cam.arrastou) return;
  const a = apontado(e);
  if (!a) return;
  if (a.objeto) usar(a.objeto);
  else if (a.agente) escolher(a.agente);
  else if (a.andar !== undefined) verAndar(a.andar + 1);
});
const dica = id('dica');
let ultimoMovimento = 0;
canvas.addEventListener('pointermove', (e) => {
  if (e.buttons) { dica.hidden = true; return; }
  if (performance.now() - ultimoMovimento < 60) return;
  ultimoMovimento = performance.now();
  const a = apontado(e);
  const texto = a?.objeto ? `${a.objeto.nome} · clique para abrir`
    : a?.agente ? `${textoDoAgente(a.agente)} · clique para ver`
    : a?.andar !== undefined ? `${ANDARES[a.andar].nome} · clique para abrir` : '';
  canvas.classList.toggle('apontando', Boolean(texto));
  dica.hidden = !texto;
  dica.textContent = texto;
  dica.style.left = `${e.clientX}px`;
  dica.style.top = `${e.clientY}px`;
});
canvas.addEventListener('pointerleave', () => { dica.hidden = true; });

// ---------- teclado ----------
const alternarTela = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {});
const ocupado = (e) => e.target.closest?.('textarea, input, select') || document.querySelector('dialog[open]');
addEventListener('keydown', (e) => {
  // emergência: desliga tudo, com confirmação (vale até com uma janela ou um campo aberto)
  if (e.ctrlKey && e.shiftKey && !e.altKey && (e.code === 'KeyX' || e.key?.toLowerCase() === 'x')) {
    e.preventDefault();
    if (!id('emergencia').open) { id('dialogo').close(); id('emergencia').showModal(); }
    return;
  }
  if (ocupado(e) || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
  const numero = /^(Digit|Numpad)([0-3])$/.exec(e.code);
  if (numero) verAndar(Number(numero[2]));
  else if (e.code === 'KeyV') verAndar(predio.vista);
  else if (e.code === 'KeyF') alternarTela();
  else if (e.code === 'Escape' && janelaAberta && !mural.aberto) fecharJanela();
  else if (e.code === 'Equal' || e.code === 'NumpadAdd') cam.zoom(1 / 1.2);
  else if (e.code === 'Minus' || e.code === 'NumpadSubtract') cam.zoom(1.2);
});

id('emergencia-sim').onclick = async () => {
  id('emergencia').close();
  await central.agir('/api/desligar', {});
};
id('emergencia-nao').onclick = () => id('emergencia').close();

function redimensionar() {
  const { clientWidth: w, clientHeight: h } = canvas.parentElement;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
new ResizeObserver(() => { redimensionar(); verAndar(predio.vista); }).observe(canvas.parentElement);
redimensionar();
verAndar(0, { pular: true });

const conexao = id('conexao');
const fonte = new EventSource('/eventos');
fonte.onmessage = (e) => { conexao.textContent = '● ao vivo'; aplicarFoto(JSON.parse(e.data)); };
fonte.onerror = () => { conexao.textContent = '○ central fechada, tentando de novo…'; };
setInterval(() => desenharPaineis(foto, escolhido, agora(), escolher), 1000);
setInterval(() => { if (foto.central?.pedidos) central.atualizar(foto).then(atualizarAviso); }, 2000);

let antes = performance.now();
let quadros = 0;
renderer.setAnimationLoop((ms) => {
  const dt = Math.min((ms - antes) / 1000, 0.1);
  antes = ms;
  quadros++;
  const s = ms / 1000;
  dirigir(s);
  predio.moverEnvelopes(dt);
  for (const p of predio.pessoas.values()) p.animar(s, dt);
  entorno.animar(s);
  cam.atualizar(dt);
  reuniao.quadro(performance.now());
  anuncios.quadro();
  renderer.render(cena, camera);
});
window.__predio = {
  predio, camera, cam, escolher, reuniao, renderer, irAte, abrirJanela, verAndar,
  apontar: (x, y) => { const a = apontado({ clientX: x, clientY: y }); return a && (a.objeto?.id ?? a.agente ?? (a.andar !== undefined ? `andar:${a.andar}` : null)); },
  get janela() { return janelaAberta; }, get quadros() { return quadros; }, get foto() { return foto; }, get vista() { return predio.vista; },
};
