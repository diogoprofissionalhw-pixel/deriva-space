// Móveis comuns e a decoração ligada à função de cada agente. Tudo procedural, juntado pelo Construtor.
import * as THREE from 'three';
import { mat, texturaTexto, quebrar, CAIXA, CILINDRO, ESFERA, TORO } from './kit.js';

const Q = new THREE.Quaternion();
const E = new THREE.Euler();
const V = new THREE.Vector3();
const S = new THREE.Vector3();

/** Monta peças em coordenadas locais (frente = +z, chão = 0) num ponto e num giro. */
export function local(c, x, z, giro = 0, y = 0) {
  const base = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, giro, 0)), new THREE.Vector3(1, 1, 1));
  const add = (geo, [sx, sy, sz], [px, py, pz], material, rot = [0, 0, 0]) => {
    const m = new THREE.Matrix4().compose(V.set(px, py, pz), Q.setFromEuler(E.set(...rot)), S.set(sx, sy, sz));
    c.addMatriz(geo, base.clone().multiply(m), material);
  };
  return {
    add,
    caixa: (t, p, m, rot) => add(CAIXA, t, p, m, rot),
    cil: (t, p, m, rot) => add(CILINDRO, t, p, m, rot),
    bola: (t, p, m, rot) => add(ESFERA, t, p, m, rot),
    plano(w, h, p, m, rot) { const g = new THREE.PlaneGeometry(w, h); add(g, [1, 1, 1], p, m, rot); g.dispose(); },
  };
}

// ---------- materiais ----------
const M = {
  madeira: mat(0xb8875a), madeiraEscura: mat(0x6e4a2c), metal: mat(0x3a4152, { metalness: 0.4, roughness: 0.5 }),
  cromado: mat(0xc9d0dc, { metalness: 0.7, roughness: 0.3 }), preto: mat(0x1c2030), branco: mat(0xf4f5f8),
  estofado: mat(0x3f4f86), vaso: mat(0xd27b52), folha: mat(0x3f9d5a), folha2: mat(0x5bbf6e), tela: mat(0x10141f, { roughness: 0.3 }),
  ouro: mat(0xf2c14e, { metalness: 0.6, roughness: 0.35 }), vermelho: mat(0xd8403c), papel: mat(0xfffbf0),
};

const cartazes = new Map();
/** Material de um cartaz desenhado em canvas (cacheado pela chave). */
export function cartaz(chave, w, h, desenhar) {
  if (!cartazes.has(chave)) cartazes.set(chave, new THREE.MeshBasicMaterial({ map: texturaTexto(w, h, desenhar), toneMapped: false }));
  return cartazes.get(chave);
}

// ---------- móveis comuns ----------
export function mesa(c, x, z, largura = 2, cor = M.madeira) {
  const p = local(c, x, z);
  p.caixa([largura, 0.06, 0.8], [0, 0.75, 0], cor);
  for (const dx of [-largura / 2 + 0.06, largura / 2 - 0.06]) p.caixa([0.06, 0.72, 0.72], [dx, 0.36, 0], M.madeiraEscura);
  p.caixa([largura - 0.2, 0.4, 0.04], [0, 0.48, -0.36], M.madeiraEscura);
  // teclado, mouse e caneca
  p.caixa([0.5, 0.02, 0.16], [0, 0.79, 0.22], M.preto);
  p.caixa([0.07, 0.02, 0.1], [0.36, 0.79, 0.22], M.preto);
  p.cil([0.05, 0.1, 0.05], [-largura / 2 + 0.25, 0.83, 0.2], M.branco);
  // pé do monitor
  p.caixa([0.05, 0.2, 0.05], [0, 0.88, -0.2], M.metal);
  p.caixa([0.22, 0.02, 0.14], [0, 0.785, -0.2], M.metal);
  p.caixa([0.94, 0.58, 0.04], [0, 1.25, -0.22], M.preto);
}

export function cadeira(c, x, z, giro = Math.PI, cor = M.estofado) {
  const p = local(c, x, z, giro);
  p.caixa([0.5, 0.08, 0.5], [0, 0.46, 0], cor);
  p.caixa([0.5, 0.55, 0.08], [0, 0.78, -0.24], cor);
  p.cil([0.04, 0.4, 0.04], [0, 0.22, 0], M.metal);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    p.caixa([0.04, 0.04, 0.3], [Math.sin(a) * 0.14, 0.03, Math.cos(a) * 0.14], M.metal, [0, a, 0]);
  }
}

export function planta(c, x, z, porte = 1) {
  const p = local(c, x, z);
  p.cil([0.2 * porte, 0.36 * porte, 0.2 * porte], [0, 0.18 * porte, 0], M.vaso);
  p.bola([0.3 * porte, 0.42 * porte, 0.3 * porte], [0, 0.66 * porte, 0], M.folha);
  p.bola([0.2 * porte, 0.3 * porte, 0.2 * porte], [0.14 * porte, 0.92 * porte, 0.05], M.folha2);
}

export function sofa(c, x, z, giro = 0, largura = 1.6, cor = M.estofado) {
  const p = local(c, x, z, giro);
  p.caixa([largura, 0.36, 0.8], [0, 0.22, 0], cor);
  p.caixa([largura, 0.5, 0.2], [0, 0.55, -0.3], cor);
  for (const dx of [-largura / 2 + 0.1, largura / 2 - 0.1]) p.caixa([0.2, 0.5, 0.8], [dx, 0.3, 0], cor);
  for (const dx of [-largura / 4, largura / 4]) p.caixa([largura / 2 - 0.12, 0.1, 0.6], [dx, 0.44, 0.06], mat(0x5b6db0));
}

/** Quadro em cavalete ou suporte (o desenho vai no material). */
function painel(c, x, z, giro, w, h, material, alto = 0.6) {
  const p = local(c, x, z, giro);
  p.caixa([w + 0.1, h + 0.1, 0.05], [0, alto + h / 2, 0], M.preto);
  p.plano(w, h, [0, alto + h / 2, 0.03], material);
  for (const dx of [-w / 2 + 0.05, w / 2 - 0.05]) p.caixa([0.05, alto + 0.1, 0.05], [dx, (alto + 0.1) / 2, -0.03], M.metal);
}

function estante(c, x, z, giro, w = 1.2, cores = [0xd8403c, 0x2f7fc1, 0xf2c14e, 0x3f9d5a, 0x7d5bd0]) {
  const p = local(c, x, z, giro);
  p.caixa([w, 1.6, 0.05], [0, 0.8, -0.15], M.madeiraEscura);
  for (const dx of [-w / 2, w / 2]) p.caixa([0.05, 1.6, 0.35], [dx, 0.8, 0], M.madeiraEscura);
  for (const y of [0.05, 0.55, 1.05, 1.58]) p.caixa([w, 0.04, 0.35], [0, y, 0], M.madeira);
  for (const [k, y] of [0.07, 0.57, 1.07].entries()) {
    let dx = -w / 2 + 0.08;
    for (let i = 0; dx < w / 2 - 0.12; i++) {
      const largura = 0.06 + ((i * 7 + k * 3) % 4) * 0.02;
      const alt = 0.3 + ((i * 5 + k) % 3) * 0.06;
      p.caixa([largura, alt, 0.24], [dx + largura / 2, y + alt / 2, 0.02], mat(cores[(i + k) % cores.length]));
      dx += largura + 0.01;
    }
  }
}

function arquivo(c, x, z, giro) {
  const p = local(c, x, z, giro);
  p.caixa([0.5, 1.2, 0.55], [0, 0.6, 0], mat(0x8a93a8));
  for (const y of [0.25, 0.6, 0.95]) { p.caixa([0.44, 0.3, 0.02], [0, y, 0.28], mat(0x9ea7bb)); p.caixa([0.14, 0.03, 0.03], [0, y + 0.08, 0.3], M.cromado); }
}

// ---------- desenhos dos cartazes ----------
const fundo = (g, w, h, cor) => { g.fillStyle = cor; g.fillRect(0, 0, w, h); };
const titulo = (g, t, x, y, cor = '#1b2440', tam = 28) => { g.fillStyle = cor; g.font = `800 ${tam}px system-ui`; g.fillText(t, x, y); };

const DESENHOS = {
  calendario: (g, w, h) => {
    fundo(g, w, h, '#fff'); titulo(g, 'POSTS · DEZ', 14, 34, '#a2327c');
    for (let i = 0; i < 28; i++) {
      const x = 14 + (i % 7) * ((w - 28) / 7);
      const y = 52 + Math.floor(i / 7) * 38;
      g.strokeStyle = '#d8c8d0'; g.strokeRect(x, y, (w - 28) / 7 - 4, 34);
      if ([2, 5, 9, 12, 16, 19, 23, 26].includes(i)) { g.fillStyle = ['#ff7a59', '#7b3fa0', '#39c6c0'][i % 3]; g.fillRect(x + 4, y + 14, (w - 28) / 7 - 12, 14); }
    }
  },
  cores: (g, w, h) => {
    fundo(g, w, h, '#f6f2ea'); titulo(g, 'ESTILOS', 14, 32);
    const cs = ['#ff4fa3', '#7b3fa0', '#39c6c0', '#f2c14e', '#1b2440', '#ff7a59', '#54f08a', '#6fc3ff', '#e2483d'];
    cs.forEach((c, i) => { g.fillStyle = c; g.fillRect(14 + (i % 3) * ((w - 28) / 3), 46 + Math.floor(i / 3) * 46, (w - 28) / 3 - 8, 38); });
  },
  roteiro: (g, w, h) => {
    fundo(g, w, h, '#fffdf4'); titulo(g, 'ROTEIRO', 14, 32);
    g.fillStyle = '#9aa3b5';
    for (let i = 0; i < 8; i++) g.fillRect(14, 50 + i * 20, (w - 28) * (0.5 + ((i * 37) % 50) / 100), 7);
    g.fillStyle = '#e2483d'; g.fillRect(14, 50 + 3 * 20 - 3, 6, 14);
  },
  telaVerde: (g, w, h) => fundo(g, w, h, '#2fbf4a'),
  edicao: (g, w, h) => {
    fundo(g, w, h, '#151a28');
    const cs = ['#ff7a59', '#39c6c0', '#7b3fa0', '#f2c14e'];
    for (let r = 0; r < 4; r++) for (let i = 0; i < 6; i++) { g.fillStyle = cs[(r + i) % 4]; g.fillRect(8 + i * (w / 6), h * 0.45 + r * 16, w / 6 - 6, 12); }
    g.fillStyle = '#fff'; g.fillRect(w * 0.42, h * 0.38, 3, h * 0.6);
    g.fillStyle = '#2a3350'; g.fillRect(8, 8, w - 16, h * 0.34);
  },
  aprovado: (g, w, h) => {
    fundo(g, w, h, '#fff'); titulo(g, 'REVISÃO', 14, 32);
    ['ortografia', 'duração', 'formato', 'fidelidade'].forEach((t, i) => {
      g.fillStyle = '#2f9e6a'; g.font = '800 22px system-ui'; g.fillText('✔', 14, 70 + i * 34);
      g.fillStyle = '#1b2440'; g.font = '600 20px system-ui'; g.fillText(t, 42, 70 + i * 34);
    });
  },
  grade: (g, w, h) => {
    fundo(g, w, h, '#fff'); titulo(g, '@deriva', 14, 32, '#e2557b');
    const cs = ['#ff7a59', '#7b3fa0', '#39c6c0', '#f2c14e', '#e2557b', '#1b2440'];
    for (let i = 0; i < 9; i++) { g.fillStyle = cs[i % 6]; g.fillRect(14 + (i % 3) * ((w - 28) / 3), 46 + Math.floor(i / 3) * ((h - 56) / 3), (w - 28) / 3 - 6, (h - 56) / 3 - 6); }
  },
  conversa: (g, w, h) => {
    fundo(g, w, h, '#eaf7f5'); titulo(g, 'COMENTÁRIOS', 14, 32, '#24756f');
    for (let i = 0; i < 4; i++) {
      const dir = i % 2;
      g.fillStyle = dir ? '#35a7a0' : '#fff';
      g.beginPath(); g.roundRect(dir ? w * 0.35 : 14, 48 + i * 40, w * 0.55, 30, 12); g.fill();
    }
  },
  grafico: (g, w, h) => {
    fundo(g, w, h, '#fff'); titulo(g, 'ALCANCE', 14, 32, '#4a67c4');
    [40, 70, 55, 95, 80, 120, 140].forEach((v, i) => { g.fillStyle = i === 6 ? '#3fcf6e' : '#4a67c4'; g.fillRect(18 + i * ((w - 36) / 7), h - 14 - v, (w - 36) / 7 - 8, v); });
  },
  kanban: (g, w, h) => {
    fundo(g, w, h, '#fff'); titulo(g, 'PLANO DE TESTE', 14, 32, '#1a6aa0');
    ['A FAZER', 'TESTANDO', 'OK'].forEach((t, k) => {
      const x = 10 + k * ((w - 20) / 3);
      g.fillStyle = '#5b6275'; g.font = '700 15px system-ui'; g.fillText(t, x + 4, 56);
      for (let i = 0; i < 4 - k; i++) { g.fillStyle = ['#f2c94c', '#6fc3ff', '#54f08a'][k]; g.fillRect(x + 4, 66 + i * 30, (w - 20) / 3 - 14, 24); }
    });
  },
  codigo: (g, w, h) => {
    fundo(g, w, h, '#0b1020');
    const cs = ['#54f08a', '#6fc3ff', '#f2c94c', '#ff8fbc', '#9aa3b5'];
    for (let i = 0; i < 11; i++) { g.fillStyle = cs[(i * 3) % 5]; g.fillRect(10 + (i % 3) * 14, 10 + i * (h / 12), 40 + ((i * 53) % 120), 6); }
  },
  velocimetro: (g, w, h) => {
    fundo(g, w, h, '#fff'); titulo(g, 'FPS', 14, 32, '#d8483f');
    g.lineWidth = 16;
    [['#e2483d', Math.PI, Math.PI * 1.33], ['#f2c94c', Math.PI * 1.33, Math.PI * 1.66], ['#3fcf6e', Math.PI * 1.66, Math.PI * 2]].forEach(([c, a, b]) => {
      g.strokeStyle = c; g.beginPath(); g.arc(w / 2, h * 0.86, w * 0.32, a, b); g.stroke();
    });
    g.strokeStyle = '#1b2440'; g.lineWidth = 5; g.beginPath(); g.moveTo(w / 2, h * 0.86); g.lineTo(w / 2 + w * 0.22, h * 0.86 - w * 0.2); g.stroke();
    g.fillStyle = '#1b2440'; g.font = '800 30px system-ui'; g.textAlign = 'center'; g.fillText('60', w / 2, h * 0.7);
  },
  navegadores: (g, w, h) => {
    fundo(g, w, h, '#f4f6fb'); titulo(g, 'SAVES', 14, 32, '#2f86c9');
    ['#4285f4', '#ff7139', '#0078d7', '#3fcf6e'].forEach((c, i) => { g.fillStyle = c; g.beginPath(); g.arc(40 + i * ((w - 60) / 4), 80, 22, 0, Math.PI * 2); g.fill(); });
    for (let i = 0; i < 3; i++) { g.fillStyle = '#2f86c9'; g.fillRect(16, 120 + i * 24, (w - 32) * (0.9 - i * 0.2), 12); }
  },
  modelo3d: (g, w, h) => {
    fundo(g, w, h, '#1d1630'); titulo(g, 'MALHA', 14, 32, '#55d0e0');
    g.strokeStyle = '#55d0e0'; g.lineWidth = 2;
    for (let i = 0; i < 6; i++) { g.beginPath(); g.ellipse(w / 2, h * 0.6, w * 0.32, h * 0.3 - i * 7, 0, 0, Math.PI * 2); g.stroke(); }
  },
  equilibrio: (g, w, h) => {
    fundo(g, w, h, '#fffaf0'); titulo(g, 'DANO × VIDA', 14, 32, '#8d7b52');
    g.strokeStyle = '#8d7b52'; g.lineWidth = 4; g.beginPath();
    for (let x = 0; x < w - 28; x += 4) g.lineTo(14 + x, h * 0.6 - Math.sin(x / 18) * 30);
    g.stroke();
  },
  ferramentas: (g, w, h) => {
    fundo(g, w, h, '#c9ad7f');
    g.fillStyle = '#5b6275';
    for (let i = 0; i < 5; i++) { g.fillRect(20 + i * ((w - 40) / 5), 20, 10, h * 0.5 + (i % 2) * 20); g.fillRect(12 + i * ((w - 40) / 5), 20, 26, 14); }
  },
  mapa: (g, w, h) => {
    fundo(g, w, h, '#0f1a33'); titulo(g, 'FLUXOS', 14, 32, '#f2c14e');
    const nos = [[0.15, 0.4], [0.4, 0.3], [0.65, 0.45], [0.85, 0.3], [0.2, 0.8], [0.5, 0.75], [0.8, 0.8]];
    g.strokeStyle = '#f2c14e'; g.lineWidth = 3;
    for (let i = 0; i < 3; i++) { g.beginPath(); g.moveTo(nos[i][0] * w, nos[i][1] * h); g.lineTo(nos[i + 1][0] * w, nos[i + 1][1] * h); g.stroke(); }
    g.strokeStyle = '#6fc3ff';
    for (let i = 4; i < 6; i++) { g.beginPath(); g.moveTo(nos[i][0] * w, nos[i][1] * h); g.lineTo(nos[i + 1][0] * w, nos[i + 1][1] * h); g.stroke(); }
    nos.forEach(([x, y], i) => { g.fillStyle = i < 4 ? '#ff8fbc' : '#6fc3ff'; g.beginPath(); g.arc(x * w, y * h, 10, 0, Math.PI * 2); g.fill(); });
  },
};
const desenho = (nome) => cartaz(nome, 256, 200, DESENHOS[nome]);

// ---------- itens de função ----------
function tripe(c, x, z, giro) {
  const p = local(c, x, z, giro);
  for (const a of [0, 2.1, 4.2]) p.cil([0.02, 1.2, 0.02], [Math.sin(a) * 0.16, 0.58, Math.cos(a) * 0.16], M.metal, [Math.cos(a) * 0.25, 0, -Math.sin(a) * 0.25]);
  p.caixa([0.32, 0.22, 0.4], [0, 1.28, 0], M.preto);
  p.cil([0.09, 0.16, 0.09], [0, 1.28, 0.26], mat(0x6fc3ff, { metalness: 0.5 }), [Math.PI / 2, 0, 0]);
}
function luzEstudio(c, x, z, giro) {
  const p = local(c, x, z, giro);
  p.cil([0.025, 1.8, 0.025], [0, 0.9, 0], M.metal);
  p.cil([0.25, 0.03, 0.25], [0, 0.02, 0], M.metal);
  p.caixa([0.55, 0.42, 0.12], [0, 1.85, 0.05], M.metal, [-0.3, 0, 0]);
  p.caixa([0.46, 0.34, 0.02], [0, 1.85, 0.12], mat(0xfff6d8, { emissive: 0xfff0c0, emissiveIntensity: 0.9 }), [-0.3, 0, 0]);
}
function anelDeLuz(c, x, z, giro) {
  const p = local(c, x, z, giro);
  p.cil([0.025, 1.4, 0.025], [0, 0.7, 0], M.metal);
  p.add(TORO, [0.32, 0.32, 0.32], [0, 1.6, 0], mat(0xffffff, { emissive: 0xffffff, emissiveIntensity: 0.8 }));
  p.caixa([0.08, 0.15, 0.01], [0, 1.6, 0], M.preto);
}
function tv(c, x, z, giro, material) {
  const p = local(c, x, z, giro);
  p.caixa([1.3, 0.45, 0.4], [0, 0.22, 0], M.madeiraEscura);
  p.caixa([1.3, 0.76, 0.05], [0, 0.88, 0], M.preto);
  p.plano(1.22, 0.68, [0, 0.88, 0.03], material);
}
function pufe(c, x, z, cor) { local(c, x, z).bola([0.38, 0.26, 0.38], [0, 0.24, 0], mat(cor)); }
function rack(c, x, z, giro) {
  const p = local(c, x, z, giro);
  p.caixa([0.6, 1.8, 0.6], [0, 0.9, 0], M.preto);
  for (let i = 0; i < 8; i++) {
    p.caixa([0.52, 0.16, 0.02], [0, 0.2 + i * 0.2, 0.3], mat(0x2a3040));
    p.caixa([0.03, 0.03, 0.01], [0.2, 0.2 + i * 0.2, 0.31], mat(i % 3 ? 0x54f08a : 0x6fc3ff, { emissive: i % 3 ? 0x54f08a : 0x6fc3ff }));
  }
}
function pedestal(c, x, z, giro) {
  const p = local(c, x, z, giro);
  p.cil([0.3, 0.9, 0.3], [0, 0.45, 0], M.branco);
  const no = new THREE.TorusKnotGeometry(0.18, 0.06, 64, 8);
  p.add(no, [1, 1, 1], [0, 1.2, 0], mat(0x9a4fd0, { metalness: 0.3, roughness: 0.35 }));
  no.dispose();
}
function balanca(c, x, z, giro) {
  const p = local(c, x, z, giro);
  p.cil([0.25, 0.06, 0.25], [0, 0.03, 0], M.ouro);
  p.cil([0.04, 1.3, 0.04], [0, 0.68, 0], M.ouro);
  p.caixa([1.1, 0.04, 0.04], [0, 1.32, 0], M.ouro, [0, 0, 0.12]);
  for (const [dx, dy] of [[-0.52, 1.25], [0.52, 1.39]]) {
    p.cil([0.01, 0.35, 0.01], [dx, dy - 0.18, 0], M.ouro);
    p.cil([0.18, 0.03, 0.18], [dx, dy - 0.36, 0], M.ouro);
  }
  p.caixa([0.12, 0.1, 0.12], [-0.52, 0.94, 0], M.metal);
}
function bancada(c, x, z, giro) {
  const p = local(c, x, z, giro);
  p.caixa([1.4, 0.08, 0.6], [0, 0.9, 0], M.madeira);
  for (const dx of [-0.65, 0.65]) p.caixa([0.06, 0.88, 0.55], [dx, 0.44, 0], M.metal);
  p.caixa([0.5, 0.25, 0.25], [-0.3, 1.06, 0], M.vermelho);
  p.caixa([0.52, 0.03, 0.27], [-0.3, 1.2, 0], mat(0xa92f2b));
  p.caixa([0.05, 0.04, 0.4], [0.35, 0.96, 0], M.cromado, [0, 0.6, 0]);
}
function cone(c, x, z) {
  const p = local(c, x, z);
  const g = new THREE.ConeGeometry(0.16, 0.45, 16);
  p.add(g, [1, 1, 1], [0, 0.24, 0], mat(0xf08a2c));
  g.dispose();
  p.caixa([0.34, 0.03, 0.34], [0, 0.015, 0], mat(0xf08a2c));
}
function trofeus(c, x, z, giro) {
  const p = local(c, x, z, giro);
  p.caixa([1, 1.1, 0.35], [0, 0.55, 0], M.madeiraEscura);
  for (const [dx, y] of [[-0.3, 1.1], [0.05, 1.1], [0.32, 1.1]]) {
    p.cil([0.06, 0.18, 0.06], [dx, y + 0.1, 0], M.ouro);
    p.bola([0.1, 0.08, 0.1], [dx, y + 0.24, 0], M.ouro);
  }
}
function globo(c, x, z) {
  const p = local(c, x, z);
  p.cil([0.18, 0.7, 0.18], [0, 0.35, 0], M.madeiraEscura);
  p.bola([0.3, 0.3, 0.3], [0, 1.0, 0], mat(0x3b7fc4));
  p.add(TORO, [0.33, 0.33, 0.33], [0, 1.0, 0], M.ouro, [0, 0, 0.4]);
}

/** Onde cabem as peças de cada sala (pontos no chão e para onde olham). */
export function vagas(s) {
  const cx = (s.x0 + s.x1) / 2;
  const cz = (s.z0 + s.z1) / 2;
  if (s.porta === 'sul') {
    return {
      grande: [s.x0 + 0.75, s.z0 + 0.45, 0], fundo2: [s.x1 - 0.75, s.z0 + 0.45, 0],
      lado: [s.x0 + 0.7, cz + 0.9, Math.PI / 2], frente: [s.x1 - 0.7, s.z1 - 0.7, -Math.PI / 2 - 0.4],
    };
  }
  return {
    grande: [s.x0 + 0.4, cz + 0.9, Math.PI / 2 - 0.45], fundo2: [s.x1 - 0.4, cz + 1.1, -Math.PI / 2 + 0.45],
    lado: [s.x0 + 1.1, s.z1 - 0.7, 0.4], frente: [s.x1 - 0.7, s.z1 - 0.6, -0.5],
  };
}

/**
 * Decoração da sala de cada agente. `k`: { c, sala, mesa: [x, z], solido(x0, x1, z0, z1) }.
 * Os móveis grandes viram obstáculos na grade de navegação.
 */
export function decorar(id, k) {
  const { c, mesa: [mx, mz] } = k;
  const v = vagas(k.sala);
  const tampo = 0.78;
  const ocupa = ([x, z], r = 0.4) => k.solido(x - r, x + r, z - r, z + r);
  const em = ([x, z, g], f, ...args) => { f(c, x, z, g, ...args); };
  const quadro = (vaga, nome, w = 1.2, h = 0.94) => { em(vaga, painel, w, h, desenho(nome)); ocupa(vaga, 0.35); };
  const naMesa = local(c, mx, mz, 0, tampo);
  switch (id) {
    case 'orquestrador':
      painel(c, mx, k.sala.z0 + 0.3, 0, 2.6, 1.3, desenho('mapa'), 0.55);
      globo(c, k.sala.x1 - 0.8, k.sala.z0 + 0.8); ocupa([k.sala.x1 - 0.8, k.sala.z0 + 0.8], 0.3);
      sofa(c, k.sala.x0 + 0.65, k.sala.z0 + 4.2, Math.PI / 2, 1.8, mat(0x8a5a32)); k.solido(k.sala.x0 + 0.2, k.sala.x0 + 1.1, k.sala.z0 + 3.3, k.sala.z0 + 5.1);
      planta(c, k.sala.x1 - 0.5, k.sala.z1 - 0.5, 1.3); planta(c, k.sala.x0 + 0.5, k.sala.z0 + 0.5, 1.3);
      naMesa.cil([0.015, 0.35, 0.015], [0.7, 0.04, 0.1], M.preto, [0, 0, 1.4]);
      break;
    case 'diretor-marketing':
      quadro(v.grande, 'calendario'); em(v.fundo2, trofeus); ocupa(v.fundo2);
      naMesa.cil([0.05, 0.22, 0.09], [0.7, 0.1, 0.05], mat(0xf5e6ef), [0, 0, Math.PI / 2]);
      planta(c, ...v.frente);
      break;
    case 'analista-skills-video':
      quadro(v.grande, 'cores'); pufe(c, v.lado[0], v.lado[1], 0x7d5bd0);
      naMesa.caixa([0.6, 0.4, 0.03], [-0.75, 0.42, -0.12], M.preto, [0, 0.35, 0]);
      planta(c, v.fundo2[0], v.fundo2[1]);
      break;
    case 'roteirista':
      em(v.grande, estante); ocupa(v.grande, 0.5);
      naMesa.caixa([0.42, 0.14, 0.3], [-0.65, 0.07, 0.05], mat(0x2b2f3f));
      naMesa.caixa([0.3, 0.02, 0.22], [0.65, 0.01, 0.1], M.papel, [0, 0.3, 0]);
      for (const [dx, dz] of [[0.6, 1.4], [-0.9, 1.6], [0.2, 1.9]]) local(c, mx + dx, mz + dz).bola([0.07, 0.07, 0.07], [0, 0.07, 0], M.papel);
      quadro(v.fundo2, 'roteiro', 0.9, 0.7);
      break;
    case 'captador-cenas':
      quadro(v.grande, 'telaVerde', 1.3, 1.1); em(v.lado, tripe); ocupa(v.lado, 0.3); em(v.fundo2, luzEstudio); ocupa(v.fundo2, 0.3);
      break;
    case 'produtor-video':
      quadro(v.grande, 'edicao'); em(v.fundo2, luzEstudio); ocupa(v.fundo2, 0.3);
      naMesa.caixa([0.7, 0.42, 0.03], [-0.78, 0.46, -0.12], M.preto, [0, 0.3, 0]);
      naMesa.caixa([0.26, 0.2, 0.03], [0.68, 0.1, 0.1], M.preto, [0, -0.3, 0]);
      naMesa.caixa([0.26, 0.05, 0.03], [0.68, 0.23, 0.1], M.branco, [0, -0.3, 0.2]);
      break;
    case 'revisor-conteudo':
      quadro(v.grande, 'aprovado'); em(v.fundo2, arquivo); ocupa(v.fundo2, 0.35);
      for (let i = 0; i < 3; i++) naMesa.caixa([0.28, 0.04 + i * 0.03, 0.36], [-0.7 + i * 0.05, 0.03 + i * 0.02, 0.05], M.papel);
      naMesa.cil([0.05, 0.12, 0.05], [0.7, 0.06, 0.1], M.vermelho);
      break;
    case 'publicador-instagram':
      quadro(v.grande, 'grade'); em(v.fundo2, anelDeLuz); ocupa(v.fundo2, 0.3);
      naMesa.caixa([0.09, 0.17, 0.015], [0.7, 0.1, 0.05], M.preto, [-0.3, 0, 0]);
      break;
    case 'gestor-comunidade':
      quadro(v.grande, 'conversa'); sofa(c, v.lado[0], v.lado[1], v.lado[2], 1.4, mat(0x35a7a0));
      k.solido(v.lado[0] - 0.7, v.lado[0] + 0.7, v.lado[1] - 0.45, v.lado[1] + 0.45);
      naMesa.add(TORO, [0.14, 0.14, 0.14], [0.65, 0.12, 0.05], M.preto, [0, 0, 0]);
      break;
    case 'analista-metricas':
      quadro(v.grande, 'grafico'); planta(c, v.fundo2[0], v.fundo2[1], 1.2);
      for (let i = 0; i < 4; i++) naMesa.caixa([0.06, 0.06 + i * 0.05, 0.06], [0.55 + i * 0.09, 0.03 + i * 0.025, 0.1], mat(0x4a67c4));
      break;
    case 'lider-qa':
      quadro(v.grande, 'kanban', 1.4, 1.0); cone(c, v.lado[0], v.lado[1]); cone(c, v.lado[0] + 0.4, v.lado[1] + 0.3);
      naMesa.bola([0.16, 0.1, 0.16], [0.65, 0.06, 0.05], mat(0xf2c14e));
      planta(c, v.fundo2[0], v.fundo2[1]);
      break;
    case 'testador-jogabilidade':
      em(v.grande, tv, desenho('cores')); ocupa(v.grande, 0.5); pufe(c, v.lado[0], v.lado[1], 0x58b33f); pufe(c, v.lado[0] + 0.5, v.lado[1] - 0.6, 0xd8483f);
      naMesa.caixa([0.22, 0.05, 0.12], [0.65, 0.03, 0.1], M.preto);
      break;
    case 'analista-codigo-console':
      em(v.grande, rack); ocupa(v.grande, 0.4); em(v.fundo2, rack); ocupa(v.fundo2, 0.4);
      naMesa.caixa([0.6, 0.4, 0.03], [-0.75, 0.42, -0.12], M.preto, [0, 0.35, 0]);
      naMesa.caixa([0.6, 0.4, 0.03], [0.75, 0.42, -0.12], M.preto, [0, -0.35, 0]);
      break;
    case 'testador-visual-3d':
      em(v.grande, pedestal); ocupa(v.grande, 0.35); quadro(v.fundo2, 'modelo3d', 1, 0.8);
      naMesa.add(TORO, [0.08, 0.08, 0.08], [0.65, 0.15, 0.1], M.metal, [0.3, 0, 0]);
      break;
    case 'testador-desempenho':
      quadro(v.grande, 'velocimetro'); planta(c, v.fundo2[0], v.fundo2[1]);
      naMesa.cil([0.09, 0.03, 0.09], [0.65, 0.09, 0.1], M.cromado, [Math.PI / 2, 0, 0]);
      break;
    case 'testador-equilibrio':
      em(v.grande, balanca); ocupa(v.grande, 0.6); quadro(v.fundo2, 'equilibrio', 1, 0.8);
      break;
    case 'testador-save-compatibilidade':
      quadro(v.grande, 'navegadores'); em(v.fundo2, estante, 1, [0x2f86c9, 0xbfe4ff, 0x1b2440]); ocupa(v.fundo2, 0.45);
      for (let i = 0; i < 4; i++) naMesa.caixa([0.09, 0.01, 0.09], [0.6, 0.01 + i * 0.012, 0.12], mat([0x2f86c9, 0xd8403c, 0x1b2440, 0x3f9d5a][i]));
      break;
    case 'relator-bugs':
      // o quadro de bugs (cortiça com uma nota por bug aberto) é desenhado ao vivo pelo prédio
      em(v.fundo2, arquivo); ocupa(v.fundo2, 0.35); ocupa(v.grande, 0.35);
      for (let i = 0; i < 3; i++) naMesa.caixa([0.26, 0.02, 0.34], [-0.7, 0.01 + i * 0.02, 0.05], M.papel, [0, i * 0.2, 0]);
      break;
    case 'corretor-bugs':
      em(v.grande, bancada); ocupa(v.grande, 0.7); quadro(v.fundo2, 'ferramentas', 1, 0.8); cone(c, v.lado[0], v.lado[1]);
      naMesa.caixa([0.05, 0.02, 0.32], [0.65, 0.02, 0.1], M.cromado, [0, 0.5, 0]);
      break;
    default:
      planta(c, v.fundo2[0], v.fundo2[1]);
  }
}

export { M as MATERIAIS, painel, quebrar, estante, arquivo };
