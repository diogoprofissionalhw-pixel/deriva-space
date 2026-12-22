import * as THREE from 'three';
import { Predio } from './escritorio3d.js';
import { criarCamera } from './camera.js';
import { desenharPaineis, montarControles } from './paineis.js';
import { criarCentral } from './central.js';
import { criarReuniao } from './reuniao.js';
import { criarAnuncios } from './anuncios.js';
import { criarMural } from './mural.js';
import { Pessoa } from './pessoa.js';
import { nomeDe } from './textos.js';

const COCHILO_DEPOIS = 10 * 60_000;
const VELOCIDADE = 4.6;
const PERTO_PARA_USAR = 2.2;
const id = (x) => document.getElementById(x);
const canvas = id('cena');

// ---------- cena ----------
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
const cena = new THREE.Scene();
cena.background = new THREE.Color(0x2b3350);
cena.fog = new THREE.Fog(0x2b3350, 90, 180);
cena.add(new THREE.HemisphereLight(0xfdfbff, 0xb9a98a, 1.7));
const sol = new THREE.DirectionalLight(0xfff1dc, 2.1);
sol.position.set(-14, 34, 22);
sol.castShadow = true;
sol.shadow.mapSize.set(4096, 2048);
Object.assign(sol.shadow.camera, { left: -40, right: 40, top: 22, bottom: -22, near: 1, far: 90 });
sol.shadow.bias = -0.0004;
sol.shadow.normalBias = 0.03;
sol.target.position.set(0, 0, 2);
cena.add(sol, sol.target);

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

// ---------- você ----------
const eu = new Pessoa('voce');
eu.velocidade = VELOCIDADE;
eu.pose = 'em pe';
eu.raiz.position.set(-5.8, 0, 8.7);
cena.add(eu.raiz);
cam.seguir(eu.raiz.position);
let pendente = null; // objeto para usar quando chegar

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

function usar(obj) {
  if (obj.id === 'mural') { mural.abrir(); return; }
  abrirJanela(obj.id);
  if (obj.id === 'mesa') {
    // senta na cadeira
    eu.raiz.position.copy(predio.mesaDono.ponto);
    eu.frente = predio.mesaDono.olhar;
    eu.pose = 'digitando';
  } else eu.frente = obj.olhar;
}

/** Anda até um objeto e usa quando chegar (ou na hora, se já estiver perto). */
function irAte(nome) {
  const obj = predio.interativos.find((o) => o.id === nome);
  if (!obj) return;
  cam.seguir(eu.raiz.position);
  if (eu.raiz.position.distanceTo(obj.ponto) < 0.6) { usar(obj); return; }
  pendente = obj;
  eu.pose = 'em pe';
  eu.irPara(`ir:${nome}:${performance.now()}`, predio.rota(eu.raiz.position, obj.ponto));
}

function andarPara(ponto) {
  pendente = null;
  eu.pose = 'em pe';
  cam.seguir(eu.raiz.position);
  eu.irPara(`chao:${performance.now()}`, predio.rota(eu.raiz.position, ponto));
}

// ---------- reunião, avisos, mural ----------
const reuniao = criarReuniao({
  predio, camera, canvas, central,
  aoChegar: () => cam.focar(predio.salaReuniao.centro, 17),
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
  if (p) cam.focar(p.raiz.position, Math.min(cam.distancia, 18));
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
    // começou: todos vão para a sala; acabou: a câmera volta para você
    escolhido = null;
    if (reuniao.aberta) { abrirJanela('reuniao'); cam.focar(predio.salaReuniao.centro, 30); }
    else cam.seguir(eu.raiz.position);
  }
  if (foto.resumo) {
    predio.resumoDoDia(foto.resumo);
    predio.quadroDeBugs(foto.resumo.bugs);
    desenharNumeros(foto.resumo);
  }
  if (foto.central?.mural) predio.muralDeTarefas(foto.central.mural);
  if (foto.central?.limite) predio.quadroTokens(foto.central.limite);
  desenharPaineis(foto, escolhido, agora(), escolher);
  central.atualizar(foto).then(atualizarAviso);
  anuncios.receber(foto);
  mural.receber(foto);
}

/** Decide onde cada um fica e o que faz, a partir da última foto. */
function dirigir(segundos) {
  const t = agora();
  let cadeira = 0;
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
      p.raiz.visible = true;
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
    // cada chamada do orquestrador vira um envelope, uma vez só
    if (a.distribuindo && entregues.get(a.id) !== a.distribuindo.desde) {
      entregues.set(a.id, a.distribuindo.desde);
      predio.entregar(a.id, a.distribuindo.para);
    }
    const filtrado = !filtros.areas.has(a.area)
      || (a.origem && !filtros[a.origem])
      || (filtros.soAtivos && a.estado === 'parado');
    p.raiz.visible = !filtrado;
  }
  predio.acenderMesa(central.pendentes() > 0 || foto.resumo?.posts > 0, segundos);
  predio.mostrarCentral(central.ligada, anuncios.ligado);
}

// ---------- mouse ----------
const raio = new THREE.Raycaster();
const chao = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const visivel = (o) => { for (; o; o = o.parent) if (!o.visible) return false; return true; };
function apontado(e) {
  const r = canvas.getBoundingClientRect();
  raio.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
  const alvos = [
    ...predio.interativos.flatMap((o) => o.malhas),
    ...[...predio.pessoas.values()].map((p) => p.raiz),
    ...[...predio.telas.values()].map((t) => t.malha),
  ];
  // a placa com o nome também escolhe o agente, mas só se não houver nada do cenário embaixo dela
  let peloNome = null;
  for (const h of raio.intersectObjects(alvos, true)) {
    if (!visivel(h.object)) continue;
    let o = h.object;
    while (o && !o.userData.id && !o.userData.interativo) o = o.parent;
    if (!o) continue;
    if (o.userData.interativo) return { objeto: predio.interativos.find((x) => x.id === o.userData.interativo) };
    if (h.object.isSprite) { peloNome ??= o.userData.id; continue; }
    if (o.userData.id) return { agente: o.userData.id };
  }
  if (peloNome) return { agente: peloNome };
  const ponto = new THREE.Vector3();
  if (raio.ray.intersectPlane(chao, ponto)) return { chao: ponto };
  return null;
}

let apertou = null;
canvas.addEventListener('pointerdown', (e) => { if (e.button === 0) apertou = [e.clientX, e.clientY]; });
canvas.addEventListener('pointerup', (e) => {
  if (!apertou || e.button !== 0 || Math.hypot(e.clientX - apertou[0], e.clientY - apertou[1]) > 5) { apertou = null; return; }
  apertou = null;
  const a = apontado(e);
  if (!a) return;
  if (a.objeto) irAte(a.objeto.id);
  else if (a.agente) escolher(a.agente);
  else if (a.chao && predio.grade.celula(a.chao.x, a.chao.z) >= 0) andarPara(a.chao);
});
const dica = id('dica');
let ultimoMovimento = 0;
canvas.addEventListener('pointermove', (e) => {
  if (performance.now() - ultimoMovimento < 60) return;
  ultimoMovimento = performance.now();
  const a = apontado(e);
  const texto = a?.objeto ? `${a.objeto.nome} · clique para usar` : a?.agente ? `${nomeDe(a.agente)} · clique para ver` : '';
  canvas.classList.toggle('apontando', Boolean(texto));
  dica.hidden = !texto;
  dica.textContent = texto;
  dica.style.left = `${e.clientX}px`;
  dica.style.top = `${e.clientY}px`;
});
canvas.addEventListener('pointerleave', () => { dica.hidden = true; });

// ---------- teclado ----------
const alternarTela = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {});
const apertadas = new Set();
const MOVER = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];
const ocupado = (e) => e.target.closest?.('textarea, input, select') || document.querySelector('dialog[open]');
addEventListener('keydown', (e) => {
  // emergência: desliga tudo, com confirmação (vale até com uma janela ou um campo aberto)
  if (e.ctrlKey && e.shiftKey && !e.altKey && (e.code === 'KeyX' || e.key?.toLowerCase() === 'x')) {
    e.preventDefault();
    if (!id('emergencia').open) { id('dialogo').close(); id('emergencia').showModal(); }
    return;
  }
  if (ocupado(e) || e.ctrlKey || e.metaKey || e.altKey) return;
  if (MOVER.includes(e.code)) { apertadas.add(e.code); e.preventDefault(); return; }
  if (e.repeat) return;
  if (e.code === 'KeyE') {
    const perto = predio.interativos
      .map((o) => [o, o.ponto.distanceTo(eu.raiz.position)])
      .filter(([, d]) => d < PERTO_PARA_USAR)
      .sort((x, y) => x[1] - y[1])[0];
    if (perto) usar(perto[0]);
  } else if (e.code === 'Space') { e.preventDefault(); cam.seguir(eu.raiz.position); }
  else if (e.code === 'KeyV') cam.verTudo();
  else if (e.code === 'KeyF') alternarTela();
  else if (e.code === 'Escape' && janelaAberta && !mural.aberto) fecharJanela();
  else if (e.code === 'Equal' || e.code === 'NumpadAdd') cam.zoom(1 / 1.2);
  else if (e.code === 'Minus' || e.code === 'NumpadSubtract') cam.zoom(1.2);
});
addEventListener('keyup', (e) => apertadas.delete(e.code));
addEventListener('blur', () => apertadas.clear());

id('emergencia-sim').onclick = async () => {
  id('emergencia').close();
  await central.agir('/api/desligar', {});
};
id('emergencia-nao').onclick = () => id('emergencia').close();

/** W A S D: anda em relação à tela, esbarrando em paredes e móveis. */
function andarComTeclas(dt) {
  if (ocupado({ target: document.activeElement ?? document.body })) apertadas.clear();
  const dx = (apertadas.has('KeyD') || apertadas.has('ArrowRight') ? 1 : 0) - (apertadas.has('KeyA') || apertadas.has('ArrowLeft') ? 1 : 0);
  const dz = (apertadas.has('KeyS') || apertadas.has('ArrowDown') ? 1 : 0) - (apertadas.has('KeyW') || apertadas.has('ArrowUp') ? 1 : 0);
  eu.andandoSozinho = Boolean(dx || dz);
  if (!eu.andandoSozinho) return;
  pendente = null;
  eu.rota = [];
  eu.destino = null;
  eu.pose = 'em pe';
  cam.seguir(eu.raiz.position);
  const passo = (VELOCIDADE * dt) / Math.hypot(dx, dz);
  const p = eu.raiz.position;
  const g = predio.grade;
  if (g.livre(p.x + dx * passo, p.z + dz * passo)) { p.x += dx * passo; p.z += dz * passo; }
  else if (dx && g.livre(p.x + dx * passo, p.z)) p.x += dx * passo;
  else if (dz && g.livre(p.x, p.z + dz * passo)) p.z += dz * passo;
  eu.virar(Math.atan2(dx, dz), dt);
}

function redimensionar() {
  const { clientWidth: w, clientHeight: h } = canvas.parentElement;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
new ResizeObserver(redimensionar).observe(canvas.parentElement);
redimensionar();
cam.pular();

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
  andarComTeclas(dt);
  // chegou no objeto que mandou usar
  if (pendente && !eu.rota.length && !eu.andandoSozinho) { const o = pendente; pendente = null; usar(o); }
  predio.moverEnvelopes(dt);
  const altura = canvas.clientHeight;
  for (const p of [...predio.pessoas.values(), eu]) {
    p.animar(s, dt);
    p.ajustarPlaca(camera, altura);
  }
  cam.atualizar(dt);
  reuniao.quadro(performance.now());
  anuncios.quadro();
  renderer.render(cena, camera);
});
window.__predio = {
  predio, camera, cam, escolher, reuniao, renderer, eu, irAte, andarPara, abrirJanela,
  apontar: (x, y) => { const a = apontado({ clientX: x, clientY: y }); return a && (a.objeto?.id ?? a.agente ?? a.chao?.toArray()); },
  get janela() { return janelaAberta; }, get quadros() { return quadros; }, get foto() { return foto; },
};
