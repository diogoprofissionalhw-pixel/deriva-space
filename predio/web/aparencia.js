// Cada agente com cabelo, roupa e um acessório ligado à função.
import * as THREE from 'three';
import { caixaR as caixa, peca, mat, ESFERA, CILINDRO, TORO } from './kit.js';

// [pele, corte, cor do cabelo, camisa, detalhe da roupa, cor do detalhe, calça, óculos, acessório]
export const APARENCIAS = {
  orquestrador: [0xe0ac86, 'curto', 0x8c8c94, 0x2b2f45, 'gravata', 0xf2c14e, 0x1c2033, false, 'batuta'],
  'diretor-marketing': [0xc98e68, 'coque', 0x2a1d14, 0xb03a6e, 'jaqueta', 0xf5e6ef, 0x2b2540, true, 'megafone'],
  roteirista: [0xf1c9a5, 'comprido', 0xb0522a, 0xf0a23a, 'listras', 0x6b3d12, 0x3a4668, true, 'lapis'],
  'analista-skills-video': [0x8a5a3c, 'cacheado', 0x111118, 0x7d5bd0, 'capuz', 0x5a3fa3, 0x2b3350, false, 'paleta'],
  'captador-cenas': [0xf1c9a5, 'bone', 0x6b4223, 0x4a7d5c, 'colete', 0x2d3b30, 0x6b5a42, false, 'camera'],
  'produtor-video': [0xc98e68, 'moicano', 0xd8483f, 0x23252e, 'listras', 0xffffff, 0x39445f, false, 'claquete'],
  'revisor-conteudo': [0xe0ac86, 'curto', 0x111118, 0xe8ecf5, 'gravata', 0xb5362f, 0x39445f, true, 'carimbo'],
  'publicador-instagram': [0x8a5a3c, 'rabo', 0x2a1d14, 0xe2557b, 'jaqueta', 0xffc24b, 0x1f2740, false, 'celular'],
  'gestor-comunidade': [0xf1c9a5, 'comprido', 0x2a1d14, 0x35a7a0, 'capuz', 0x24756f, 0x4b4a66, false, 'fones'],
  'analista-metricas': [0xc98e68, 'careca', 0x111118, 0x4a67c4, 'gravata', 0x14204a, 0x8a8f9c, true, 'grafico'],
  'lider-qa': [0x8a5a3c, 'capacete', 0xf2c14e, 0x1f5f9e, 'colete', 0xf08a2c, 0x23293d, false, 'apito'],
  'testador-jogabilidade': [0xf1c9a5, 'cacheado', 0x6b4223, 0x58b33f, 'capuz', 0x3d8229, 0x2b3350, false, 'controle'],
  'analista-codigo-console': [0xe0ac86, 'comprido', 0x111118, 0x262b3a, 'capuz', 0x161a26, 0x39445f, true, 'terminal'],
  'testador-visual-3d': [0xc98e68, 'coque', 0xb07b3a, 0x9a4fd0, 'jaqueta', 0x55d0e0, 0x2b3350, true, 'lupa'],
  'testador-desempenho': [0x8a5a3c, 'moicano', 0x111118, 0xd8483f, 'listras', 0xffffff, 0x1b1e2b, false, 'cronometro'],
  'testador-equilibrio': [0xf1c9a5, 'rabo', 0x8c8c94, 0x8d7b52, 'colete', 0x5c4f32, 0x39445f, false, 'balanca'],
  'testador-save-compatibilidade': [0xe0ac86, 'curto', 0xb07b3a, 0x2f86c9, 'listras', 0xbfe4ff, 0x23293d, false, 'disquete'],
  'relator-bugs': [0xf1c9a5, 'bone', 0x2a1d14, 0x5f6fb3, 'gravata', 0xf2c14e, 0x2b3350, true, 'prancheta'],
  'corretor-bugs': [0xc98e68, 'bone', 0xf08a2c, 0x3b6ea5, 'macacao', 0x274a72, 0x274a72, false, 'chave'],
};
// você, o dono do prédio: jaqueta verde, a cor da sua sala
APARENCIAS.voce = [0xd9a27a, 'curto', 0x2a1d14, 0x2f8a52, 'jaqueta', 0x1f5f3a, 0x23293d, false, null];
const PADRAO =[0xe0ac86, 'curto', 0x3a2a1a, 0x9aa4b8, 'nada', 0, 0x2b3350, false, null];

export function cabelo(cabeca, corte, cor) {
  const m = mat(cor);
  const bola = (t, p) => peca(cabeca, ESFERA, t, p, m);
  if (corte === 'careca') return;
  if (corte === 'capacete') {
    bola([0.3, 0.2, 0.3], [0, 0.1, 0]);
    peca(cabeca, CILINDRO, [0.34, 0.03, 0.34], [0, 0.08, 0], m);
    return;
  }
  if (corte === 'bone') {
    bola([0.26, 0.16, 0.26], [0, 0.12, 0]);
    caixa(cabeca, [0.28, 0.035, 0.2], [0, 0.12, 0.28], m);
    return;
  }
  if (corte === 'moicano') {
    bola([0.245, 0.12, 0.245], [0, 0.1, -0.02]);
    caixa(cabeca, [0.08, 0.2, 0.36], [0, 0.27, -0.02], m);
    return;
  }
  bola([0.258, 0.17, 0.258], [0, 0.11, -0.02]);
  if (corte === 'comprido') caixa(cabeca, [0.48, 0.42, 0.13], [0, -0.09, -0.17], m);
  if (corte === 'coque') bola([0.13, 0.13, 0.13], [0, 0.3, -0.08]);
  if (corte === 'rabo') { bola([0.1, 0.1, 0.1], [0, 0.08, -0.28]); caixa(cabeca, [0.1, 0.34, 0.09], [0, -0.1, -0.31], m, [0.3, 0, 0]); }
  if (corte === 'cacheado') {
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      bola([0.1, 0.1, 0.1], [Math.cos(a) * 0.2, 0.17 + (i % 2) * 0.04, Math.sin(a) * 0.2 - 0.03]);
    }
  }
}

export function roupa(tronco, detalhe, cor) {
  const m = mat(cor);
  if (detalhe === 'gravata') { caixa(tronco, [0.09, 0.4, 0.04], [0, 0.4, 0.17], m); caixa(tronco, [0.22, 0.07, 0.04], [0, 0.64, 0.17], mat(0xffffff)); }
  if (detalhe === 'jaqueta') for (const x of [-0.2, 0.2]) caixa(tronco, [0.17, 0.68, 0.35], [x, 0.34, 0], m);
  if (detalhe === 'listras') for (const y of [0.18, 0.4]) caixa(tronco, [0.575, 0.09, 0.335], [0, y, 0], m);
  if (detalhe === 'capuz') { peca(tronco, ESFERA, [0.27, 0.16, 0.17], [0, 0.68, -0.17], m); caixa(tronco, [0.32, 0.16, 0.04], [0, 0.16, 0.17], m); }
  if (detalhe === 'colete') { for (const x of [-0.18, 0.18]) caixa(tronco, [0.2, 0.56, 0.36], [x, 0.38, 0], m); }
  if (detalhe === 'macacao') { caixa(tronco, [0.34, 0.34, 0.04], [0, 0.27, 0.17], m); for (const x of [-0.14, 0.14]) caixa(tronco, [0.07, 0.34, 0.035], [x, 0.54, 0.17], m); }
}

export function oculos(cabeca) {
  const m = mat(0x10131d);
  for (const x of [-0.09, 0.09]) peca(cabeca, TORO, [0.065, 0.065, 0.06], [x, 0.01, 0.245], m);
  caixa(cabeca, [0.05, 0.012, 0.012], [0, 0.02, 0.25], m);
}

/** Objeto grande o bastante para se ver de longe. A origem é onde a mão segura. */
export function acessorio(tipo) {
  const g = new THREE.Group();
  const c = (t, p, cor, rot, extra) => caixa(g, t, p, mat(cor, extra), rot);
  const cil = (t, p, cor, rot) => peca(g, CILINDRO, t, p, mat(cor), rot);
  const aro = (t, p, cor) => peca(g, TORO, t, p, mat(cor));
  switch (tipo) {
    case 'claquete':
      c([0.46, 0.3, 0.05], [0, 0.05, 0], 0x14161f);
      c([0.48, 0.09, 0.06], [0, 0.26, 0], 0xf4f4f4, [0, 0, 0.18]);
      for (const x of [-0.16, 0, 0.16]) c([0.06, 0.1, 0.07], [x, 0.26 + x * 0.18, 0], 0x14161f, [0, 0, 0.7]);
      break;
    case 'lupa':
      aro([0.17, 0.17, 0.17], [0, 0.22, 0], 0x2a2f3d);
      peca(g, CILINDRO, [0.15, 0.01, 0.15], [0, 0.22, 0], mat(0x9be8ff, { transparent: true, opacity: 0.55 }), [Math.PI / 2, 0, 0]);
      cil([0.035, 0.24, 0.035], [0, -0.04, 0], 0x8a5a32);
      break;
    case 'chave':
      c([0.08, 0.46, 0.05], [0, 0.08, 0], 0xc9d2e0, null, { metalness: 0.4, roughness: 0.35 });
      for (const x of [-0.08, 0.08]) c([0.06, 0.16, 0.05], [x, 0.37, 0], 0xc9d2e0, [0, 0, -x * 3]);
      c([0.2, 0.08, 0.05], [0, 0.3, 0], 0xc9d2e0);
      break;
    case 'prancheta':
      c([0.36, 0.46, 0.04], [0, 0.08, 0], 0x9b6a3c);
      c([0.3, 0.38, 0.02], [0, 0.06, 0.03], 0xffffff);
      c([0.14, 0.07, 0.05], [0, 0.31, 0.02], 0x5b6275);
      for (const y of [0.16, 0.08, 0]) c([0.22, 0.02, 0.01], [0, y, 0.045], 0xc0392f);
      break;
    case 'megafone':
      peca(g, new THREE.ConeGeometry(1, 1, 14, 1, true), [0.17, 0.42, 0.17], [0, 0.14, 0.08], mat(0xf4f4f4, { side: THREE.DoubleSide }), [-Math.PI / 2, 0, 0]);
      cil([0.06, 0.1, 0.06], [0, 0.14, -0.16], 0xd8483f, [Math.PI / 2, 0, 0]);
      break;
    case 'lapis':
      cil([0.05, 0.5, 0.05], [0, 0.14, 0], 0xffd23f);
      peca(g, new THREE.ConeGeometry(1, 1, 10), [0.05, 0.12, 0.05], [0, 0.45, 0], mat(0xf1c9a5));
      cil([0.055, 0.08, 0.055], [0, -0.14, 0], 0xe2557b);
      break;
    case 'paleta':
      cil([0.23, 0.04, 0.18], [0, 0.1, 0], 0xd9b07a, [Math.PI / 2, 0, 0]);
      [0xe2483d, 0x3b82f6, 0x4cbb5a, 0xffd23f].forEach((cor, i) => peca(g, ESFERA, [0.045, 0.045, 0.03], [-0.13 + i * 0.085, 0.14 + (i % 3 === 0 ? -0.04 : 0.02), 0.04], mat(cor)));
      break;
    case 'camera':
      c([0.36, 0.22, 0.18], [0, 0.08, 0], 0x1b1e2b);
      cil([0.09, 0.16, 0.09], [0, 0.08, 0.15], 0x3a4056, [Math.PI / 2, 0, 0]);
      c([0.1, 0.07, 0.1], [-0.08, 0.22, 0], 0xc9d2e0);
      break;
    case 'carimbo':
      cil([0.06, 0.2, 0.06], [0, 0.14, 0], 0x8a5a32);
      peca(g, ESFERA, [0.1, 0.08, 0.1], [0, 0.27, 0], mat(0x8a5a32));
      c([0.22, 0.09, 0.16], [0, 0.01, 0], 0xc0392f);
      break;
    case 'celular':
      c([0.2, 0.36, 0.03], [0, 0.1, 0], 0x14161f);
      c([0.17, 0.3, 0.01], [0, 0.1, 0.022], 0xff6fa5, null, { emissive: 0x8a2d50 });
      break;
    case 'fones':
      aro([0.19, 0.19, 0.19], [0, 0.14, 0], 0x23252e);
      for (const x of [-0.18, 0.18]) peca(g, ESFERA, [0.08, 0.1, 0.07], [x, 0.06, 0], mat(0xffc24b));
      break;
    case 'grafico':
      c([0.42, 0.34, 0.04], [0, 0.1, 0], 0xf4f4f4);
      [0.08, 0.15, 0.24].forEach((h, i) => c([0.08, h, 0.02], [-0.11 + i * 0.11, -0.04 + h / 2, 0.03], [0x3b82f6, 0x4cbb5a, 0xe2483d][i]));
      break;
    case 'apito':
      cil([0.09, 0.11, 0.09], [0, 0.08, 0], 0xf2c14e, [Math.PI / 2, 0, 0]);
      c([0.16, 0.07, 0.09], [0.1, 0.13, 0], 0xf2c14e);
      aro([0.05, 0.05, 0.05], [-0.1, 0.1, 0], 0x8a8f9c);
      break;
    case 'controle':
      c([0.38, 0.18, 0.08], [0, 0.08, 0], 0x23252e);
      for (const x of [-0.17, 0.17]) peca(g, ESFERA, [0.09, 0.11, 0.05], [x, 0.02, 0], mat(0x23252e));
      c([0.09, 0.03, 0.02], [-0.11, 0.1, 0.05], 0xf4f4f4); c([0.03, 0.09, 0.02], [-0.11, 0.1, 0.05], 0xf4f4f4);
      for (const [x, cor] of [[0.08, 0xe2483d], [0.14, 0x4cbb5a]]) peca(g, ESFERA, [0.028, 0.028, 0.02], [x, 0.1, 0.05], mat(cor));
      break;
    case 'terminal':
      c([0.44, 0.3, 0.03], [0, 0.12, 0], 0x14161f);
      for (const [y, w] of [[0.2, 0.26], [0.13, 0.18], [0.06, 0.3]]) c([w, 0.028, 0.01], [-0.17 + w / 2, y, 0.022], 0x54f08a, null, { emissive: 0x1f7a42 });
      break;
    case 'cronometro':
      cil([0.17, 0.07, 0.17], [0, 0.1, 0], 0xc9d2e0, [Math.PI / 2, 0, 0]);
      cil([0.13, 0.08, 0.13], [0, 0.1, 0.005], 0xffffff, [Math.PI / 2, 0, 0]);
      c([0.02, 0.11, 0.01], [0.02, 0.14, 0.05], 0xd8483f, [0, 0, -0.5]);
      cil([0.04, 0.07, 0.04], [0, 0.3, 0], 0x5b6275);
      break;
    case 'balanca':
      c([0.05, 0.36, 0.05], [0, 0.1, 0], 0xd8b45a);
      c([0.46, 0.04, 0.04], [0, 0.29, 0], 0xd8b45a);
      for (const x of [-0.21, 0.21]) { c([0.015, 0.14, 0.015], [x, 0.21, 0], 0xd8b45a); cil([0.1, 0.02, 0.1], [x, 0.13, 0], 0xd8b45a); }
      break;
    case 'disquete':
      c([0.34, 0.34, 0.05], [0, 0.1, 0], 0x2563c9);
      c([0.2, 0.11, 0.02], [0.02, 0.21, 0.03], 0xc9d2e0);
      c([0.24, 0.13, 0.02], [0, 0.01, 0.03], 0xf4f4f4);
      break;
    case 'batuta':
      cil([0.02, 0.56, 0.02], [0, 0.18, 0], 0xf4f4f4);
      peca(g, ESFERA, [0.055, 0.055, 0.055], [0, -0.1, 0], mat(0xf2c14e));
      break;
    default:
      return null;
  }
  return g;
}

export const aparenciaDe = (id) => APARENCIAS[id] ?? PADRAO;
