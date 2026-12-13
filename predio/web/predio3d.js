// O prédio em corte (frente aberta): recepção, andares do QA e do Marketing e a cobertura.
import * as THREE from 'three';
import { Construtor, mat, liso, quadro, quebrar, texturaTexto, CILINDRO, ESFERA } from './kit.js';
import { Pessoa } from './pessoa.js';
import { STATUS, nomeDe } from './textos.js';

export const ALTURA = 6.2;
export const ANDARES = { terreo: 0, qa: ALTURA, marketing: ALTURA * 2, cobertura: ALTURA * 3 };
const ANDAR_DA_AREA = { direcao: 'cobertura', marketing: 'marketing', qa: 'qa' };
const LARGURA = 3.5;
const ELEVADOR = -17.4;
const CORREDOR = 2;
export const CENTRO_X = -1.4;
const COMPRIMENTO = 35;
const v = (x, y, z) => new THREE.Vector3(x, y, z);
const salaX = (indice) => (indice - 4) * LARGURA;

const CORES = {
  terreo: { faixa: '#5b4a86', piso: 0xb9a9d6, parede: 0x6d5f96, nome: 'TÉRREO · RECEPÇÃO' },
  qa: { faixa: '#1f6fb2', piso: 0x9fc2e8, parede: 0x3f6b9c, nome: 'ANDAR DO QA' },
  marketing: { faixa: '#c2487c', piso: 0xf0bcd2, parede: 0x9a5479, nome: 'ANDAR DO MARKETING' },
  cobertura: { faixa: '#b98a1e', piso: 0xe8d29a, parede: 0x7b6a44, nome: 'COBERTURA · ORQUESTRADOR' },
};

/** Letreiro claro, para paredes. */
function letreiro(texto, largura, altura = 0.7, fundo = null) {
  return quadro(largura, altura, 96, (g, w, h) => {
    if (fundo) { g.fillStyle = fundo; g.fillRect(0, 0, w, h); }
    g.fillStyle = '#fff';
    g.font = `800 ${Math.round(h * 0.66)}px system-ui`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(texto, w / 2, h / 2 + h * 0.03, w - 16);
  });
}

function placaDoAndar(andar) {
  const { faixa, nome } = CORES[andar];
  return quadro(COMPRIMENTO, 0.95, 64, (g, w, h) => {
    g.fillStyle = faixa;
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#fff';
    g.font = `800 ${Math.round(h * 0.78)}px system-ui`;
    g.textBaseline = 'middle';
    g.fillText(nome, 24, h / 2 + 3);
    g.textAlign = 'right';
    g.fillText(nome, w - 24, h / 2 + 3);
  });
}

function poster(titulo, sub, c1, c2) {
  return new THREE.MeshBasicMaterial({
    map: texturaTexto(200, 260, (g, w, h) => {
      const grad = g.createLinearGradient(0, 0, w, h);
      grad.addColorStop(0, c1);
      grad.addColorStop(1, c2);
      g.fillStyle = '#fff';
      g.fillRect(0, 0, w, h);
      g.fillStyle = grad;
      g.fillRect(8, 8, w - 16, h - 16);
      g.fillStyle = 'rgba(255,255,255,.85)';
      g.beginPath();
      g.arc(w * 0.62, h * 0.36, 46, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#fff';
      g.textAlign = 'center';
      g.font = '900 44px system-ui';
      g.fillText(titulo, w / 2, h * 0.76, w - 30);
      g.font = '600 24px system-ui';
      g.fillText(sub, w / 2, h * 0.88, w - 30);
    }),
  });
}

function telaDeTeste(cor, linhas) {
  return new THREE.MeshBasicMaterial({
    map: texturaTexto(160, 100, (g, w, h) => {
      g.fillStyle = '#0b1424';
      g.fillRect(0, 0, w, h);
      g.fillStyle = cor;
      linhas.forEach((l, i) => g.fillRect(10, 12 + i * 16, l, 8));
    }),
  });
}

export class Predio {
  constructor(cena) {
    this.cena = cena;
    this.andares = {};
    this.telas = new Map();
    this.pessoas = new Map();
    this.lugares = new Map();
    this.envelopes = [];
    this.vagas = {};
    this.mats = {
      posters: [poster('DERIVA', 'novo vídeo', '#ff7a59', '#7b3fa0'), poster('HYDRA', 'o guardião', '#39c6c0', '#27407a'), poster('VESPER', 'noite viva', '#8a4fd0', '#1f9d6b')],
      testes: [telaDeTeste('#54f08a', [90, 60, 120, 40, 100]), telaDeTeste('#ffb347', [50, 110, 70, 130]), telaDeTeste('#6fc3ff', [130, 80, 80, 40, 60])],
    };
    for (const nome of Object.keys(ANDARES)) {
      const g = new THREE.Group();
      cena.add(g);
      this.andares[nome] = g;
      this.montarEstrutura(nome, g);
    }
    this.montarTerreo(this.andares.terreo);
    this.montarSalas('qa');
    this.montarSalas('marketing');
    this.montarCobertura(this.andares.cobertura);
  }

  montarEstrutura(nome, g) {
    const y = ANDARES[nome];
    const c = new Construtor();
    const cor = CORES[nome];
    c.caixa([COMPRIMENTO, 0.22, 9.9], [CENTRO_X, y - 0.11, -1.35], mat(cor.piso));
    c.caixa([COMPRIMENTO, 0.04, 3], [CENTRO_X, y + 0.02, 2.1], mat(0xdfe5f2));
    if (nome !== 'cobertura') c.caixa([COMPRIMENTO, ALTURA - 0.95, 0.2], [CENTRO_X, y + (ALTURA - 0.95) / 2, -6.2], mat(cor.parede));
    // elevador
    c.caixa([2.2, 0.08, 2.2], [ELEVADOR, y + 0.05, CORREDOR], mat(0xf2c14e, { emissive: 0x5a430c }));
    const coluna = nome === 'cobertura' ? 3 : ALTURA - 0.9;
    for (const x of [-1.15, 1.15]) c.caixa([0.1, coluna, 0.1], [ELEVADOR + x, y + coluna / 2, CORREDOR - 1.1], mat(0xdfe5f2));
    c.fechar(g);
    const faixa = placaDoAndar(nome);
    faixa.position.set(CENTRO_X, y - 0.47, 3.62);
    g.add(faixa);
  }

  montarTerreo(g) {
    const c = new Construtor();
    const madeira = mat(0x9a6a3e);
    const escura = mat(0x5f3d20);
    const estofado = mat(0x3f4f86);
    // recepção: balcão, sofá e plantas
    c.caixa([3.2, 1.05, 0.7], [-13.4, 0.52, -3.2], mat(0x4b3f78));
    c.caixa([3.4, 0.1, 0.85], [-13.4, 1.1, -3.2], mat(0xf0e6d2));
    c.caixa([3.2, 0.45, 1.1], [-5.2, 0.28, -4.6], estofado);
    c.caixa([3.2, 0.7, 0.3], [-5.2, 0.8, -5.15], estofado);
    for (const x of [-6.75, -3.65]) c.caixa([0.3, 0.75, 1.1], [x, 0.45, -4.6], estofado);
    for (const x of [-15.5, -7.6, -2.3]) {
      c.add(CILINDRO, [0.35, 0.6, 0.35], [x, 0.3, -4.9], mat(0xc4724a));
      c.add(ESFERA, [0.6, 0.85, 0.6], [x, 1.25, -4.9], mat(0x3f9d5a));
    }
    // sua mesa de aprovações
    c.caixa([3.4, 0.12, 1.3], [-10, 0.95, -1.4], madeira);
    for (const x of [-11.55, -8.45]) c.caixa([0.14, 0.95, 1.1], [x, 0.47, -1.4], escura);
    c.caixa([3.1, 0.6, 0.08], [-10, 0.55, -0.82], escura);
    c.caixa([0.95, 0.14, 0.7], [-10, 0.6, -2.55], estofado);
    c.caixa([0.95, 1.3, 0.16], [-10, 1.25, -2.95], estofado);
    c.caixa([0.8, 0.5, 0.05], [-10.5, 1.3, -1.6], mat(0x20263a));
    // poste da luz de aviso
    c.add(CILINDRO, [0.05, 1.5, 0.05], [-8.7, 1.75, -1.5], mat(0x20263a));

    // sala de reunião fechada
    const vidro = mat(0xbfe0ff, { transparent: true, opacity: 0.16, depthWrite: false });
    const perfil = mat(0xe9eef8);
    const [x0, x1, z0, z1, h] = [-0.8, 15.6, -6.05, 1.1, 4];
    const meio = (x0 + x1) / 2;
    c.caixa([x1 - x0, 0.03, z1 - z0], [meio, 0.04, (z0 + z1) / 2], mat(0x5a4a7c));
    for (const x of [x0, x1]) c.caixa([0.06, h, z1 - z0], [x, h / 2, (z0 + z1) / 2], vidro);
    const f = new Construtor();
    f.caixa([x1 - x0, h, 0.04], [meio, h / 2, z1], mat(0xbfe0ff, { transparent: true, opacity: 0.07, depthWrite: false }));
    for (let i = 0; i <= 5; i++) f.caixa([0.09, h, 0.09], [x0 + (i * (x1 - x0)) / 5, h / 2, z1], perfil);
    f.caixa([x1 - x0 + 0.2, 0.16, 0.16], [meio, h, z1], perfil);
    for (const x of [x0, x1]) c.caixa([0.12, 0.16, z1 - z0], [x, h, (z0 + z1) / 2], perfil);
    // porta
    f.caixa([1.7, 0.1, 0.12], [x0 + 1.55, 2.6, z1 + 0.02], perfil);
    for (const x of [x0 + 0.72, x0 + 2.38]) f.caixa([0.1, 2.6, 0.12], [x, 1.3, z1 + 0.02], perfil);
    f.caixa([0.08, 0.4, 0.14], [x0 + 2.1, 1.25, z1 + 0.05], mat(0xf2c14e));
    this.frenteSala = new THREE.Group();
    f.fechar(this.frenteSala);
    g.add(this.frenteSala);
    // mesa e cadeiras (18 lugares e a cabeceira)
    c.caixa([12, 0.14, 2.2], [7.7, 0.9, -2.3], madeira);
    for (const x of [2.6, 7.7, 12.8]) c.caixa([0.4, 0.85, 1.3], [x, 0.43, -2.3], escura);
    const cadeira = (x, z, frente) => {
      c.caixa([0.6, 0.1, 0.6], [x, 0.55, z], estofado);
      c.caixa([0.6, 0.75, 0.1], [x, 0.95, z - frente * 0.3], estofado);
      c.add(CILINDRO, [0.06, 0.55, 0.06], [x, 0.27, z], mat(0x20263a));
    };
    for (let i = 0; i < 9; i++) { cadeira(2.3 + i * 1.35, -4, 1); cadeira(2.3 + i * 1.35, -0.6, -1); }
    c.caixa([0.6, 0.1, 0.6], [14.35, 0.55, -2.3], estofado);
    c.caixa([0.1, 0.75, 0.6], [14.65, 0.95, -2.3], estofado);
    c.caixa([6.8, 2.2, 0.1], [7.7, 2.5, -6.05], mat(0x20263a));
    c.fechar(g);

    const tela = letreiro('SALA DE REUNIÃO', 6.5, 2, '#123456');
    tela.position.set(7.7, 2.5, -5.98);
    g.add(tela);
    const recepcao = letreiro('RECEPÇÃO', 3, 0.75);
    recepcao.position.set(-13.4, 2.6, -6.05);
    g.add(recepcao);
    const mesa = letreiro('SUA MESA', 3, 0.75);
    mesa.position.set(-10, 3.75, -6.05);
    g.add(mesa);

    // luz de aviso: apagada quando não há nada esperando
    this.lampada = new THREE.Mesh(ESFERA, new THREE.MeshBasicMaterial({ color: 0x555a68 }));
    this.lampada.scale.setScalar(0.28);
    this.lampada.position.set(-8.7, 2.65, -1.5);
    this.halo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: texturaTexto(128, 128, (x) => {
        const r = x.createRadialGradient(64, 64, 6, 64, 64, 64);
        r.addColorStop(0, 'rgba(255,190,60,.95)');
        r.addColorStop(1, 'rgba(255,190,60,0)');
        x.fillStyle = r;
        x.fillRect(0, 0, 128, 128);
      }),
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }));
    this.halo.position.copy(this.lampada.position);
    this.halo.visible = false;
    this.pilha = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.25, 0.42), mat(0xfff1c9, { emissive: 0x8a6000 }));
    this.pilha.position.set(-9.3, 1.14, -1.3);
    this.pilha.visible = false;
    g.add(this.lampada, this.halo, this.pilha);
  }

  /**
   * Lugar na sala (0 = cabeceira, 1–9 fundo, 10–18 frente, de costas para a câmera).
   * `caminho` entra pela porta e passa por trás das cadeiras.
   */
  lugarNaReuniao(n) {
    const porta = v(0.75, 0, CORREDOR);
    if (n === 0) return { porta, frente: -Math.PI / 2, caminho: [v(0.75, 0, 0.3), v(15, 0, 0.3), v(15, 0, -2.3), v(14.35, 0, -2.3)] };
    const i = (n - 1) % 18;
    const fundo = i < 9;
    const x = 2.3 + (i % 9) * 1.35;
    const corredor = fundo ? -5 : 0.3;
    return { porta, frente: fundo ? 0 : Math.PI, fundo, coluna: i % 9, caminho: [v(0.75, 0, corredor), v(x, 0, corredor), v(x, 0, fundo ? -3.95 : -0.65)] };
  }

  acenderMesa(ligada, t) {
    this.pilha.visible = ligada;
    this.halo.visible = ligada;
    this.lampada.material.color.setHex(ligada ? 0xffc23c : 0x555a68);
    if (ligada) this.halo.scale.setScalar(2.6 + Math.sin(t * 5) * 0.5);
  }

  montarSalas(andar) {
    const y = ANDARES[andar];
    const c = new Construtor();
    const marketing = andar === 'marketing';
    const vidro = mat(0xd6e6ff, { transparent: true, opacity: 0.22, depthWrite: false });
    const preto = mat(0x20263a);
    this.vagas[andar] = [];
    for (let i = 0; i < 9; i++) {
      const x = salaX(i);
      for (const dx of [-LARGURA / 2, LARGURA / 2]) c.caixa([0.06, 2.1, 4.8], [x + dx, y + 1.05, -3.7], vidro);
      c.caixa([3.1, 0.02, 4.4], [x, y + 0.05, -3.7], mat(marketing ? 0xc76b98 : 0x5a8fc4));
      // mesa, computador e cadeira
      c.caixa([1.9, 0.09, 0.85], [x, y + 0.82, -3], mat(0xe6c38c));
      for (const dx of [-0.85, 0.85]) c.caixa([0.09, 0.8, 0.7], [x + dx, y + 0.4, -3], mat(0x9a744a));
      c.caixa([0.62, 0.04, 0.4], [x + 0.25, y + 0.89, -3.1], preto);
      c.caixa([0.62, 0.36, 0.03], [x + 0.25, y + 1.07, -2.88], preto);
      c.caixa([0.7, 0.1, 0.6], [x, y + 0.46, -3.85], mat(0x39486e));
      c.caixa([0.7, 0.8, 0.1], [x, y + 0.9, -4.2], mat(0x39486e));
      // moldura do monitor grande
      c.caixa([3.3, 2.24, 0.08], [x, y + 4.1, -6.08], preto);
      if (marketing) this.decorarMarketing(c, x, y, i);
      else this.decorarQA(c, x, y, i);

      const tela = new THREE.Mesh(new THREE.PlaneGeometry(3.18, 2.12), new THREE.MeshBasicMaterial({ color: 0xffffff }));
      tela.position.set(x, y + 4.1, -6.02);
      this.andares[andar].add(tela);
      this.vagas[andar].push({ malha: tela, chave: null });
      this.desenhar(this.vagas[andar][i], { estado: 'parado' });
    }
    c.fechar(this.andares[andar]);
  }

  decorarMarketing(c, x, y, i) {
    // pôster, e alternando câmera em tripé e luz de estúdio
    c.plano(0.95, 1.23, [x - 1.1, y + 1.9, -6.08], this.mats.posters[i % 3]);
    c.plano(0.7, 0.91, [x + 1.15, y + 2.1, -6.08], this.mats.posters[(i + 1) % 3]);
    const metal = mat(0x2b2f3f);
    if (i % 2 === 0) {
      for (const [dx, dz, inc] of [[-0.18, 0.1, 0.22], [0.18, 0.1, -0.22], [0, -0.18, 0]]) c.add(CILINDRO, [0.025, 1.15, 0.025], [x - 1.3 + dx * 0.6, y + 0.56, -1.7 + dz], metal, [0, 0, inc]);
      c.caixa([0.34, 0.25, 0.45], [x - 1.3, y + 1.25, -1.7], metal);
      c.add(CILINDRO, [0.09, 0.14, 0.09], [x - 1.3, y + 1.25, -1.42], mat(0x6fc3ff), [Math.PI / 2, 0, 0]);
    } else {
      c.add(CILINDRO, [0.03, 1.8, 0.03], [x - 1.35, y + 0.9, -2], metal);
      c.add(CILINDRO, [0.28, 0.04, 0.28], [x - 1.35, y + 0.03, -2], metal);
      c.caixa([0.55, 0.45, 0.12], [x - 1.3, y + 1.95, -2], metal, [0, 0.5, 0]);
      c.caixa([0.46, 0.36, 0.02], [x - 1.27, y + 1.95, -1.93], liso(0xfff6d8), [0, 0.5, 0]);
    }
  }

  decorarQA(c, x, y, i) {
    // bancada com monitores de teste
    c.caixa([0.9, 0.08, 0.6], [x + 1.18, y + 0.9, -5.2], mat(0x8a93a8));
    c.caixa([0.08, 0.9, 0.5], [x + 1.18, y + 0.45, -5.2], mat(0x5b6275));
    for (const [dy, m] of [[1.28, this.mats.testes[i % 3]], [1.9, this.mats.testes[(i + 1) % 3]]]) {
      c.caixa([0.78, 0.54, 0.05], [x + 1.18, y + dy, -5.3], mat(0x20263a));
      c.plano(0.7, 0.46, [x + 1.18, y + dy, -5.27], m);
    }
  }

  /** Quadro de bugs do QA: cada nota colorida é um bug aberto. */
  quadroDeBugs(bugs) {
    const chave = JSON.stringify(bugs);
    if (chave === this.chaveBugs) return;
    this.chaveBugs = chave;
    if (!this.paredeBugs) {
      this.paredeBugs = quadro(3.1, 2.2, 96, () => {});
      this.paredeBugs.position.set(ELEVADOR + 0.05, ANDARES.qa + 3.6, -6.05);
      this.andares.qa.add(this.paredeBugs);
    }
    const material = this.paredeBugs.material;
    material.map.dispose();
    material.map = texturaTexto(298, 211, (g, w, h) => {
      g.fillStyle = '#f4f6fb';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#1b2440';
      g.font = '800 34px system-ui';
      g.textAlign = 'center';
      const total = Object.values(bugs).reduce((a, b) => a + b, 0);
      g.fillText(`BUGS: ${total}`, w / 2, 38);
      let n = 0;
      for (const [grav, cor] of [['critica', '#e2483d'], ['alta', '#f08a2c'], ['media', '#f2c94c'], ['baixa', '#6fc3ff']]) {
        for (let k = 0; k < (bugs[grav] ?? 0) && n < 32; k++, n++) {
          g.fillStyle = cor;
          g.fillRect(14 + (n % 8) * 35, 54 + Math.floor(n / 8) * 37, 28, 30);
        }
      }
    });
  }

  montarCobertura(g) {
    const y = ANDARES.cobertura;
    const c = new Construtor();
    const alto = 6.4;
    const perfil = mat(0xe9eef8);
    // janela panorâmica
    const vista = quadro(24, alto - 0.5, 48, (x, w, h) => {
      const ceu = x.createLinearGradient(0, 0, 0, h);
      ceu.addColorStop(0, '#0b1540');
      ceu.addColorStop(0.7, '#2b5a9e');
      ceu.addColorStop(1, '#e79a6b');
      x.fillStyle = ceu;
      x.fillRect(0, 0, w, h);
      x.fillStyle = '#fff';
      for (let i = 0; i < 180; i++) x.fillRect((i * 193) % w, (i * 71) % (h * 0.6), 2, 2);
      const p = x.createRadialGradient(w * 0.12, h * 0.4, 10, w * 0.16, h * 0.46, 90);
      p.addColorStop(0, '#bfe8ff');
      p.addColorStop(1, '#3a6f9e');
      x.fillStyle = p;
      x.beginPath();
      x.arc(w * 0.15, h * 0.44, 74, 0, Math.PI * 2);
      x.fill();
      x.fillStyle = '#18233f';
      for (let i = 0; i < 46; i++) {
        const alt = 24 + ((i * 47) % 66);
        x.fillRect(i * (w / 46), h - alt, w / 52, alt);
      }
    });
    vista.position.set(0, y + alto / 2 - 0.1, -6.15);
    g.add(vista);
    for (let i = 0; i <= 8; i++) c.caixa([0.09, alto - 0.4, 0.14], [-12 + i * 3, y + alto / 2 - 0.1, -6.08], perfil);
    for (const dy of [0.15, alto - 0.3]) c.caixa([24.1, 0.16, 0.16], [0, y + dy, -6.08], perfil);
    for (const x of [-12.1, 12.1]) c.caixa([0.2, alto - 0.3, 5], [x, y + (alto - 0.3) / 2, -3.7], mat(0x7b6a44));
    c.caixa([24.4, 0.25, 5.3], [0, y + alto, -3.7], mat(0x7b6a44));
    // mesa do orquestrador
    c.caixa([4, 0.12, 1.2], [0, y + 0.88, -2.9], mat(0x8a5a32));
    for (const x of [-1.8, 1.8]) c.caixa([0.2, 0.85, 1], [x, y + 0.43, -2.9], mat(0x5f3d20));
    for (const [x, rot] of [[-1.1, 0.35], [1.1, -0.35]]) {
      c.caixa([1, 0.62, 0.05], [x, y + 1.33, -2.7], mat(0x20263a), [0, rot, 0]);
    }
    c.caixa([0.8, 0.1, 0.65], [0, y + 0.46, -3.85], mat(0x39486e));
    c.caixa([0.9, 1.3, 0.14], [0, y + 1.1, -4.25], mat(0x39486e));
    for (const x of [-11, 11]) {
      c.add(CILINDRO, [0.45, 0.7, 0.45], [x, y + 0.35, -4.6], mat(0xc4724a));
      c.add(ESFERA, [0.8, 1.2, 0.8], [x, y + 1.7, -4.6], mat(0x3f9d5a));
    }
    c.fechar(g);

    const tela = new THREE.Mesh(new THREE.PlaneGeometry(5.4, 3.6), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    tela.position.set(-6.3, y + 3.5, -5.9);
    g.add(tela);
    this.vagas.cobertura = [{ malha: tela, chave: null }];
    this.desenhar(this.vagas.cobertura[0], { estado: 'parado' });
    this.painelDia = new THREE.Mesh(new THREE.PlaneGeometry(7.6, 4.9), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    this.painelDia.position.set(6.4, y + 3.2, -5.9);
    g.add(this.painelDia);
  }

  resumoDoDia(r) {
    const chave = JSON.stringify(r);
    if (chave === this.chaveDia) return;
    this.chaveDia = chave;
    const material = this.painelDia.material;
    material.map?.dispose();
    material.map = texturaTexto(608, 392, (g, w, h) => {
      g.fillStyle = '#0f1a33';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#f2c14e';
      g.font = '800 46px system-ui';
      g.fillText('RESUMO DO DIA', 26, 58);
      const bugs = Object.values(r.bugs).reduce((a, b) => a + b, 0);
      const linhas = [
        ['Tarefas concluídas', r.concluidas, '#54f08a'], ['Trabalhando agora', r.trabalhando, '#6fc3ff'],
        ['Esperando você', r.esperando, '#ffb347'], ['Erros', r.erros, '#ff6b66'],
        ['Bugs abertos', bugs, '#f4f6fb'], ['Posts para aprovar', r.posts, '#ff8fbc'],
      ];
      g.font = '600 40px system-ui';
      linhas.forEach(([rotulo, valor, cor], i) => {
        g.fillStyle = '#dbe4f3';
        g.textAlign = 'left';
        g.fillText(rotulo, 26, 122 + i * 50);
        g.fillStyle = cor;
        g.textAlign = 'right';
        g.fillText(String(valor), w - 30, 122 + i * 50);
      });
    });
    material.needsUpdate = true;
  }

  /** Mural na parede do térreo: as últimas entregas. Clicar nele abre o painel. */
  muralDeTarefas({ total, versao, recentes }) {
    if (versao === this.versaoMural) return;
    this.versaoMural = versao;
    if (!this.paredeMural) {
      this.paredeMural = quadro(6.9, 3.9, 128, () => {});
      this.paredeMural.position.set(-4.6, 3.15, -6.04);
      this.andares.terreo.add(this.paredeMural);
    }
    const material = this.paredeMural.material;
    material.map.dispose();
    material.map = texturaTexto(690, 390, (g, w, h) => {
      g.fillStyle = '#8a5a32';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#c9975f';
      g.fillRect(12, 12, w - 24, h - 24);
      g.fillStyle = '#1b2440';
      g.textBaseline = 'alphabetic';
      g.font = '900 44px system-ui';
      g.fillText('MURAL DE TAREFAS', 28, 60);
      g.textAlign = 'right';
      g.font = '800 30px system-ui';
      g.fillText(`${total}`, w - 28, 58);
      g.textAlign = 'left';
      const cores = { concluida: '#2f9e6a', reprovada: '#d9702a', aprovacao: '#d4a017', erro: '#d8403c' };
      if (!recentes.length) {
        g.font = '600 30px system-ui';
        g.fillText('Nada entregue ainda.', 28, 130);
        return;
      }
      // só três, em letra grande: dá para ler da câmera do térreo
      recentes.slice(0, 3).forEach((r, i) => {
        const y = 80 + i * 100;
        g.fillStyle = '#fffdf4';
        g.fillRect(28, y, w - 56, 90);
        g.fillStyle = cores[r.status];
        g.fillRect(28, y, 18, 90);
        g.fillStyle = '#1b2440';
        g.font = '800 36px system-ui';
        quebrar(g, r.titulo, 60, y + 40, w - 100, 40, 1);
        g.fillStyle = cores[r.status];
        g.font = '800 28px system-ui';
        g.fillText(`${STATUS[r.status]} · ${r.nome}`, 60, y + 76, w - 100);
      });
    });
    material.needsUpdate = true;
  }

  /** Cria a pessoa na vaga. `indice` é a posição na fileira do andar. */
  adicionar(id, area, indice) {
    const andar = ANDAR_DA_AREA[area] ?? 'terreo';
    const y = ANDARES[andar];
    const comSala = andar !== 'terreo';
    const x = area === 'direcao' ? 0 : comSala ? salaX(indice) : -7 + indice * 1.4;
    const lugar = comSala
      ? { mesa: v(x, y, -3.75), cafe: v(x + 0.05, y, -0.8), aprovacao: v(x - 0.35, y, -1), porta: v(x - 0.3, y, 0.7) }
      : { mesa: v(x, y, 2.4), cafe: v(x, y, 2.4), aprovacao: v(x, y, 2.4), porta: v(x, y, 2.4) };
    this.lugares.set(id, lugar);
    const vaga = this.vagas[andar]?.[area === 'direcao' ? 0 : indice];
    if (vaga) {
      vaga.malha.userData.id = id;
      this.telas.set(id, vaga);
    }
    const p = new Pessoa(id);
    p.raiz.position.copy(lugar.cafe);
    this.cena.add(p.raiz);
    this.pessoas.set(id, p);
    return p;
  }

  remover(id) {
    const p = this.pessoas.get(id);
    if (p) this.cena.remove(p.raiz);
    this.pessoas.delete(id);
    this.lugares.delete(id);
    this.telas.delete(id);
  }

  /** Caminho pelo corredor (e pelo elevador, se mudar de andar). */
  rota(de, ate) {
    if (de.distanceTo(ate) < 0.05) return [ate];
    const mesmaSala = Math.abs(de.y - ate.y) < 0.01 && Math.abs(de.x - ate.x) < 1.7 && de.z < 1 && ate.z < 1;
    if (mesmaSala) return [ate];
    const pontos = [v(de.x, de.y, CORREDOR)];
    if (Math.abs(de.y - ate.y) > 0.01) pontos.push(v(ELEVADOR, de.y, CORREDOR), v(ELEVADOR, ate.y, CORREDOR));
    pontos.push(v(ate.x, ate.y, CORREDOR), ate);
    return pontos;
  }

  /** Um envelope sai da mesa de quem distribui e pousa na de quem recebe. */
  entregar(de, para) {
    const a = this.lugares.get(de)?.mesa;
    const b = this.lugares.get(para)?.mesa;
    if (!a || !b) return;
    const envelope = new THREE.Group();
    const papel = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.6, 0.08), new THREE.MeshBasicMaterial({ color: 0xfff1c9 }));
    const lacre = new THREE.Mesh(ESFERA, new THREE.MeshBasicMaterial({ color: 0xf2a01e }));
    lacre.scale.setScalar(0.13);
    lacre.position.z = 0.07;
    envelope.add(papel, lacre);
    envelope.scale.setScalar(1.7);
    this.cena.add(envelope);
    this.envelopes.push({ envelope, de: v(a.x, a.y + 2, a.z + 3), para: v(b.x, b.y + 2, b.z + 3), t: 0 });
  }

  moverEnvelopes(dt) {
    this.envelopes = this.envelopes.filter((e) => {
      e.t = Math.min(e.t + dt / 3, 1);
      e.envelope.position.lerpVectors(e.de, e.para, e.t);
      e.envelope.position.y += Math.sin(e.t * Math.PI) * 2;
      e.envelope.rotation.z = Math.sin(e.t * Math.PI * 4) * 0.25;
      if (e.t < 1) return true;
      this.cena.remove(e.envelope);
      return false;
    });
  }

  desenharTela(id, ator) {
    const tela = this.telas.get(id);
    if (tela) this.desenhar(tela, ator);
  }

  /** Monitor: faixa com o estado e a tarefa em letra grande. */
  desenhar(tela, ator) {
    const distribui = ator.distribuindo && ator.estado === 'trabalhando';
    const linha = distribui ? `para ${nomeDe(ator.distribuindo.para)}`
      : ator.estado === 'erro' ? ator.resultado ?? 'Parou com erro'
      : ator.estado === 'esperando' ? ator.pedido
      : ator.tarefa ?? 'Trabalhando';
    const chave = ator.estado === 'parado' ? 'parado' : `${ator.estado}|${distribui}|${linha}|${ator.origem}`;
    if (chave === tela.chave) return;
    tela.chave = chave;
    tela.malha.material.map?.dispose();
    tela.malha.material.map = texturaTexto(384, 256, (g, w, h) => {
      const [fundo, faixa, titulo] = {
        erro: ['#5a151a', '#e2483d', 'ERRO'],
        esperando: ['#543a0a', '#f0a533', 'APROVAR?'],
        trabalhando: ['#0f3350', '#3b9be0', 'FAZENDO'],
        passando: ['#0f463f', '#2fb39f', 'PASSANDO'],
        parado: ['#1a2342', '#2c3a66', ''],
      }[ator.estado];
      g.fillStyle = fundo;
      g.fillRect(0, 0, w, h);
      g.textAlign = 'center';
      if (ator.estado === 'parado') {
        g.fillStyle = '#8393c0';
        g.font = '700 54px system-ui';
        g.fillText('em espera', w / 2, h / 2 + 18);
        return;
      }
      g.fillStyle = faixa;
      g.fillRect(0, 0, w, 62);
      g.fillStyle = '#fff';
      g.font = '800 40px system-ui';
      g.textAlign = 'left';
      if (distribui) g.font = '800 30px system-ui';
      g.fillText(distribui ? 'DISTRIBUINDO' : titulo, 14, 44);
      if (ator.origem) {
        g.textAlign = 'right';
        g.font = '700 30px system-ui';
        g.fillText(ator.origem === 'autonoma' ? 'AUTO' : 'MANUAL', w - 14, 43);
      }
      g.textAlign = 'left';
      g.font = '700 48px system-ui';
      quebrar(g, linha ?? '', 14, 116, w - 28, 56, 3);
    });
    tela.malha.material.needsUpdate = true;
  }
}
