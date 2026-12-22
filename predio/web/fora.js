// O prédio visto de fora: fachada de cada andar (pilares, faixas, janelas por sala), a entrada com a
// marquise, o embasamento e o telhado com máquinas, placas solares e o letreiro.
import * as THREE from 'three';
import { Construtor, mat, texturaTexto, CILINDRO, CAIXA as UM } from './kit.js';
import { PISO, ALTURA_ANDAR as H, CELULA, CIMA, BAIXO, ENTRADA, NUCLEO } from './planta.js';

export const NIVEL = -0.45; // altura do terreno: o térreo fica num embasamento
const W = PISO.x1 - PISO.x0;
const D = PISO.z1 - PISO.z0;

export const MAT = {
  pilar: mat(0xece7dd, { roughness: 0.75 }),
  faixa: mat(0xd2cbbd, { roughness: 0.8 }),
  peitoril: mat(0x46515f, { roughness: 0.55, metalness: 0.15 }),
  caixilho: mat(0x2a3038, { roughness: 0.45, metalness: 0.5 }),
  base: mat(0x7f786d, { roughness: 0.9 }),
  degrau: mat(0xb9b2a5, { roughness: 0.85 }),
  vidroNucleo: mat(0x8fa3b3, { roughness: 0.35, metalness: 0.2 }),
  aco: mat(0x9aa3ad, { metalness: 0.7, roughness: 0.35 }),
};

// luz de dentro vista pela janela: luminárias no teto e um degradê até o peitoril
const LUZ_DE_DENTRO = texturaTexto(128, 128, (g, w, h) => {
  const d = g.createLinearGradient(0, 0, 0, h);
  d.addColorStop(0, '#ffffff');
  d.addColorStop(0.35, '#b9b9b9');
  d.addColorStop(1, '#4a4a4a');
  g.fillStyle = d;
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#ffffff';
  for (const x of [0.12, 0.55]) g.fillRect(w * x, 6, w * 0.33, 7);
  g.fillStyle = 'rgba(0,0,0,0.35)';
  for (let i = 0; i < 4; i++) g.fillRect(i * 34 + 6, h * 0.66, 22, h * 0.34);
});

/** Vidro de janela: reflete o céu; acende por dentro conforme o estado da sala. */
export function vidro() {
  return new THREE.MeshStandardMaterial({ color: 0x4f6f8c, metalness: 0.6, roughness: 0.08, emissive: 0x000000, emissiveMap: LUZ_DE_DENTRO, envMapIntensity: 1.5 });
}

/** As faces do prédio, cada uma com seus vãos (de onde a onde e o que há atrás). */
function faces() {
  const lista = [];
  // frente (+z) e fundos (-z): cinco vãos de 4,8 m
  for (const [lado, z, fileira, sinal] of [['frente', PISO.z1, BAIXO, 1], ['fundos', PISO.z0, CIMA, -1]]) {
    for (let i = 0; i < 5; i++) {
      const a = PISO.x0 + i * CELULA;
      lista.push({ lado, a, b: a + CELULA, fixo: z, sinal, eixo: 'x', celula: i, fileira });
    }
  }
  // laterais: fileira de trás, área comum e fileira da frente
  for (const [lado, x, sinal, celula] of [['esquerda', PISO.x0, -1, 0], ['direita', PISO.x1, 1, 4]]) {
    for (const [a, b, fileira] of [[CIMA.z0, CIMA.z1, CIMA], [CIMA.z1, BAIXO.z0, null], [BAIXO.z0, BAIXO.z1, BAIXO]]) {
      lista.push({ lado, a, b, fixo: x, sinal, eixo: 'z', celula, fileira });
    }
  }
  return lista;
}

/** Peça num vão: `u` ao longo da face, `v` para fora (positivo = para fora do prédio). */
function naFace(c, f, u0, u1, y0, y1, fora, espessura, material) {
  const meio = (u0 + u1) / 2;
  const comp = u1 - u0;
  const n = f.fixo + f.sinal * fora;
  if (f.eixo === 'x') c.caixa([comp, y1 - y0, espessura], [meio, (y0 + y1) / 2, n], material);
  else c.caixa([espessura, y1 - y0, comp], [n, (y0 + y1) / 2, meio], material);
}

/**
 * Fachada de um andar. `vidroDo(f)` devolve o material da janela do vão (a sala atrás dele).
 * Volta o grupo e a faixa de alerta do andar (um friso que acende se alguém espera ou errou).
 */
export function montarFachada(n, vidroDo) {
  const grupo = new THREE.Group();
  grupo.position.y = n * H;
  const c = new Construtor();
  const peitoril = 1.0;
  const topo = H;
  for (const f of faces()) {
    const entrada = n === 0 && f.lado === 'frente' && f.a === ENTRADA.x0;
    const nucleo = f.lado === 'frente' && f.a === NUCLEO.x0;
    // faixa da laje, saliente
    naFace(c, f, f.a, f.b, 0, 0.42, 0.06, 0.34, MAT.faixa);
    if (entrada) continue; // a entrada é montada à parte
    // peitoril escuro e o vidro
    naFace(c, f, f.a, f.b, 0.42, peitoril, -0.04, 0.2, MAT.peitoril);
    const material = nucleo ? MAT.vidroNucleo : vidroDo(f);
    naFace(c, f, f.a, f.b, peitoril, topo, -0.12, 0.04, material);
    // caixilhos: travessa de baixo, travessa alta e montantes a cada ~1,2 m
    naFace(c, f, f.a, f.b, peitoril - 0.03, peitoril + 0.05, -0.08, 0.1, MAT.caixilho);
    naFace(c, f, f.a, f.b, topo - 0.75, topo - 0.69, -0.08, 0.1, MAT.caixilho);
    const partes = Math.max(2, Math.round((f.b - f.a) / 1.2));
    for (let k = 1; k < partes; k++) {
      const u = f.a + ((f.b - f.a) * k) / partes;
      naFace(c, f, u - 0.03, u + 0.03, peitoril, topo, -0.08, 0.1, MAT.caixilho);
    }
  }
  // pilares nos encontros dos vãos (mais largos nos cantos)
  const pilar = (x, z, largura) => c.caixa([largura, topo + 0.02, largura], [x, topo / 2, z], MAT.pilar);
  for (let i = 0; i <= 5; i++) {
    const x = PISO.x0 + i * CELULA;
    const canto = i === 0 || i === 5;
    for (const z of [PISO.z0, PISO.z1]) pilar(x, z + (z > 0 ? 0.08 : -0.08), canto ? 0.66 : 0.46);
  }
  for (const x of [PISO.x0, PISO.x1]) for (const z of [CIMA.z1, BAIXO.z0]) pilar(x + (x > 0 ? 0.08 : -0.08), z, 0.46);

  // friso de alerta na frente, logo abaixo das janelas
  const friso = new THREE.MeshStandardMaterial({ color: 0x39414c, emissive: 0x000000, roughness: 0.4 });
  c.caixa([W - 0.8, 0.07, 0.04], [0, 0.36, PISO.z1 + 0.24], friso);

  if (n === 0) montarEntrada(c);
  c.fechar(grupo);
  grupo.traverse((o) => { o.userData.andar = n; });
  return { grupo, friso };
}

/** Porta de vidro com a marquise, os degraus e o letreiro do térreo. */
function montarEntrada(c) {
  const z = PISO.z1;
  const { x0, x1 } = ENTRADA;
  const porta = vidro();
  porta.emissive.setHex(0xffe6bd);
  porta.emissiveIntensity = 0.22;
  // vitrine de vidro de ponta a ponta, porta dupla no meio
  c.caixa([x1 - x0, H - 0.42, 0.05], [0, 0.42 + (H - 0.42) / 2, z - 0.1], porta);
  for (const x of [x0 + 0.05, -1.2, -0.02, 1.2, x1 - 0.05]) c.caixa([0.08, H - 0.42, 0.12], [x, 0.42 + (H - 0.42) / 2, z - 0.06], MAT.caixilho);
  c.caixa([x1 - x0, 0.08, 0.12], [0, 2.7, z - 0.06], MAT.caixilho);
  for (const x of [-0.3, 0.3]) c.caixa([0.04, 0.6, 0.06], [x, 1.5, z + 0.02], MAT.aco);
  // marquise
  c.caixa([7.2, 0.2, 2.6], [0, 3.05, z + 1.3], mat(0xf4f1ea));
  c.caixa([7.24, 0.06, 2.64], [0, 2.93, z + 1.3], MAT.caixilho);
  for (const x of [-3.3, 3.3]) c.add(CILINDRO, [0.025, 1.3, 0.025], [x, 3.6, z + 1.9], MAT.aco, [0.75, 0, 0]);
  const placa = new THREE.MeshBasicMaterial({ toneMapped: false, map: texturaTexto(1024, 64, (g, w, h) => {
    g.fillStyle = '#f4f1ea'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#2a3038'; g.font = '800 40px system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('DERIVA  ·  PRÉDIO DOS AGENTES', w / 2, h / 2 + 2);
  }) });
  c.plano(6.4, 0.18, [0, 3.05, z + 2.61], placa);
  // degraus até a calçada
  // patamar no nível do piso e dois degraus até o terreno
  for (const [topo, z0, z1, largura] of [[0, z, z + 1.0, 6.4], [-0.15, z + 1.0, z + 1.4, 7.0], [-0.3, z + 1.4, z + 1.8, 7.6]]) {
    c.caixa([largura, topo - NIVEL, z1 - z0], [0, (topo + NIVEL) / 2, (z0 + z1) / 2], MAT.degrau);
  }
}

/** Embasamento de pedra sob o térreo (do terreno até o piso). */
export function montarBase() {
  const grupo = new THREE.Group();
  const c = new Construtor();
  c.caixa([W + 0.5, -NIVEL, D + 0.5], [0, NIVEL / 2, 0], MAT.base);
  c.fechar(grupo);
  return grupo;
}

function textura(w, h, desenhar, repetir) {
  const t = texturaTexto(w, h, desenhar);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (repetir) t.repeat.set(...repetir);
  return t;
}

/** Telhado: laje, platibanda, brita, máquinas, placas solares, caixa d'água e o letreiro. */
export function montarTelhado(n) {
  const grupo = new THREE.Group();
  const y = n * H;
  grupo.position.y = y;
  const c = new Construtor();
  // laje com cimalha
  c.caixa([W + 0.7, 0.42, D + 0.7], [0, 0.21, 0], MAT.faixa);
  // platibanda
  const alt = 0.85;
  const esp = 0.26;
  const xm = W / 2 + 0.3;
  const zm = D / 2 + 0.3;
  c.caixa([W + 0.6, alt, esp], [0, 0.42 + alt / 2, zm], MAT.pilar);
  c.caixa([W + 0.6, alt, esp], [0, 0.42 + alt / 2, -zm], MAT.pilar);
  c.caixa([esp, alt, D + 0.6], [xm, 0.42 + alt / 2, 0], MAT.pilar);
  c.caixa([esp, alt, D + 0.6], [-xm, 0.42 + alt / 2, 0], MAT.pilar);
  for (const [w, d, px, pz] of [[W + 0.68, esp + 0.08, 0, zm], [W + 0.68, esp + 0.08, 0, -zm], [esp + 0.08, D + 0.68, xm, 0], [esp + 0.08, D + 0.68, -xm, 0]]) {
    c.caixa([w, 0.06, d], [px, 0.42 + alt + 0.03, pz], MAT.caixilho);
  }
  // brita
  const brita = new THREE.MeshStandardMaterial({ roughness: 1, map: textura(256, 256, (g, w, h) => {
    g.fillStyle = '#9b968c'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2600; i++) {
      const l = 48 + ((i * 37) % 30);
      g.fillStyle = `hsl(${30 + (i % 20)}, 6%, ${l}%)`;
      g.beginPath(); g.arc((i * 73.3) % w, (i * 151.7) % h, 1 + (i % 3), 0, Math.PI * 2); g.fill();
    }
  }, [8, 6]) });
  c.plano(W + 0.2, D + 0.2, [0, 0.43, 0], brita, [-Math.PI / 2, 0, 0]);
  // casa de máquinas da escada, com porta
  const caixa = (t, p, m) => c.caixa(t, [p[0], 0.43 + p[1], p[2]], m);
  caixa([4.4, 2.4, 3.6], [4.8, 1.2, 5.4], MAT.pilar);
  caixa([4.6, 0.14, 3.8], [4.8, 2.47, 5.4], MAT.faixa);
  caixa([0.95, 2, 0.06], [3.6, 1, 7.22], MAT.peitoril);
  // máquinas de ar com hélices
  const maquina = mat(0xcfd4da, { roughness: 0.5, metalness: 0.3 });
  const helice = mat(0x3a4048, { roughness: 0.6 });
  for (const [x, z] of [[-8.6, 4.6], [-6.4, 4.6], [-8.6, 6.6], [-6.4, 6.6]]) {
    caixa([1.8, 0.9, 1.6], [x, 0.45, z], maquina);
    c.add(CILINDRO, [0.62, 0.05, 0.62], [x, 0.43 + 0.93, z], helice);
    for (let k = 0; k < 4; k++) c.add(UM, [1.2, 0.02, 0.05], [x, 0.43 + 0.97, z], MAT.aco, [0, (k * Math.PI) / 4, 0]);
  }
  // dutos
  caixa([0.5, 0.5, 4.6], [-7.5, 0.3, 1.4], MAT.aco);
  caixa([5.2, 0.5, 0.5], [-4.6, 0.3, -1.0], MAT.aco);
  // placas solares em fileiras inclinadas
  const solar = new THREE.MeshStandardMaterial({ roughness: 0.25, metalness: 0.5, map: textura(256, 128, (g, w, h) => {
    g.fillStyle = '#1d2c4a'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#5b7aa8'; g.lineWidth = 2;
    for (let x = 0; x <= w; x += w / 6) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
    for (let y = 0; y <= h; y += h / 3) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
  }) });
  for (let fila = 0; fila < 3; fila++) {
    for (let k = 0; k < 4; k++) {
      const x = -9.2 + k * 2.3;
      const z = -6.6 + fila * 2.4;
      c.add(UM, [2.1, 0.05, 1.3], [x, 0.43 + 0.55, z], solar, [-0.45, 0, 0]);
      caixa([0.05, 0.45, 0.05], [x - 0.9, 0.22, z - 0.4], MAT.aco);
      caixa([0.05, 0.45, 0.05], [x + 0.9, 0.22, z - 0.4], MAT.aco);
    }
  }
  // caixa d'água e antena
  c.add(CILINDRO, [1.3, 2.2, 1.3], [8.6, 0.43 + 1.4, -5.0], mat(0xdfe3e8, { roughness: 0.5 }));
  c.add(CILINDRO, [1.36, 0.12, 1.36], [8.6, 0.43 + 2.55, -5.0], MAT.caixilho);
  for (const [dx, dz] of [[-0.9, -0.9], [0.9, -0.9], [-0.9, 0.9], [0.9, 0.9]]) caixa([0.1, 0.4, 0.1], [8.6 + dx, 0.2, -5.0 + dz], MAT.aco);
  c.add(CILINDRO, [0.04, 4.2, 0.04], [10.4, 0.43 + 2.1, -7.6], MAT.aco);
  c.add(CILINDRO, [0.02, 1.2, 0.02], [10.4, 0.43 + 3.6, -7.6], MAT.aco, [0, 0, Math.PI / 2]);
  // letreiro na platibanda da frente
  const letreiro = new THREE.MeshBasicMaterial({ toneMapped: false, transparent: true, map: texturaTexto(1536, 128, (g, w, h) => {
    g.fillStyle = '#2a3038'; g.font = '900 92px system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('PRÉDIO DOS AGENTES', w / 2 + 40, h / 2 + 6);
    g.fillStyle = '#f08a2c';
    g.beginPath(); g.arc(w / 2 - 520, h / 2, 34, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#ece7dd';
    g.beginPath(); g.arc(w / 2 - 520, h / 2, 16, 0, Math.PI * 2); g.fill();
  }) });
  c.plano(9.6, 0.8, [0, 0.42 + alt / 2, zm + esp / 2 + 0.01], letreiro);
  c.fechar(grupo);
  grupo.traverse((o) => { o.userData.andar = n - 1; });
  return grupo;
}
