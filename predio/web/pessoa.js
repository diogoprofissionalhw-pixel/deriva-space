// Um agente: boneco procedural, placa com o nome, balão de estado e as animações.
import * as THREE from 'three';
import { acessorio, aparenciaDe, cabelo, oculos, roupa } from './aparencia.js';
import { caixaR as caixa, peca, mat, texturaTexto, ESFERA } from './kit.js';
import { nomeDe } from './textos.js';

const FONTE = 44;

/** Nome em até duas linhas. O tamanho na tela é ajustado a cada quadro pela câmera. */
function placa(nome) {
  const palavras = nome.split(' ');
  const linhas = palavras.length > 1 ? [palavras.slice(0, -1).join(' '), palavras.at(-1)] : [nome];
  const medir = document.createElement('canvas').getContext('2d');
  medir.font = `700 ${FONTE}px system-ui`;
  const w = Math.ceil(Math.max(...linhas.map((l) => medir.measureText(l).width))) + 20;
  const h = linhas.length * 50 + 10;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({
    map: texturaTexto(w, h, (g) => {
      g.fillStyle = 'rgba(10,15,30,.88)';
      g.beginPath();
      g.roundRect(0, 0, w, h, 14);
      g.fill();
      g.font = `700 ${FONTE}px system-ui`;
      g.fillStyle = '#fff';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      linhas.forEach((l, i) => g.fillText(l, w / 2, 31 + i * 50));
    }),
  }));
  s.center.set(0.5, 0);
  s.renderOrder = 5;
  s.userData.pixels = [w, h];
  return s;
}

const BALOES = { '?': '#e8941a', '!': '#d8403c', z: '#5b6b99', '⇢': '#2f9e8f' };
const balaoMats = new Map();
function balaoMat(texto) {
  if (!balaoMats.has(texto)) {
    balaoMats.set(texto, new THREE.SpriteMaterial({
      map: texturaTexto(128, 128, (g) => {
        g.fillStyle = BALOES[texto];
        g.beginPath();
        g.arc(64, 64, 56, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = '#fff';
        g.font = '700 74px system-ui';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(texto, 64, 68);
      }),
      depthTest: false,
    }));
  }
  return balaoMats.get(texto);
}

export class Pessoa {
  constructor(id) {
    this.id = id;
    this.raiz = new THREE.Group();
    this.raiz.userData.id = id;
    const corpo = (this.corpo = new THREE.Group());
    this.raiz.add(corpo);
    const semente = [...id].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7);
    this.fase = (semente % 628) / 100;
    const [corPele, corte, corCabelo, corCamisa, detalhe, corDetalhe, corCalca, usaOculos, tipoAcessorio] = aparenciaDe(id);
    const pele = mat(corPele);
    const camisa = mat(corCamisa);
    const calca = mat(corCalca);

    this.pernas = [-0.14, 0.14].map((x) => {
      const p = new THREE.Group();
      p.position.set(x, 0.72, 0);
      caixa(p, [0.22, 0.36, 0.24], [0, -0.18, 0], calca);
      const canela = new THREE.Group();
      canela.position.y = -0.36;
      caixa(canela, [0.2, 0.36, 0.22], [0, -0.18, 0], calca);
      caixa(canela, [0.22, 0.09, 0.34], [0, -0.33, 0.05], mat(0x14161f));
      p.add(canela);
      p.userData.canela = canela;
      corpo.add(p);
      return p;
    });
    const tronco = (this.tronco = new THREE.Group());
    tronco.position.y = 0.72;
    corpo.add(tronco);
    caixa(tronco, [0.56, 0.66, 0.32], [0, 0.34, 0], camisa);
    roupa(tronco, detalhe, corDetalhe);
    const cabeca = (this.cabeca = new THREE.Group());
    cabeca.position.y = 0.94;
    peca(cabeca, ESFERA, [0.245, 0.245, 0.245], [0, 0, 0], pele);
    cabelo(cabeca, corte, corCabelo);
    for (const x of [-0.09, 0.09]) caixa(cabeca, [0.045, 0.055, 0.03], [x, 0.01, 0.235], mat(0x151515));
    caixa(cabeca, [0.11, 0.022, 0.02], [0, -0.1, 0.225], mat(0x7a3b34));
    if (usaOculos) oculos(cabeca);
    tronco.add(cabeca);
    this.bracos = [-0.36, 0.36].map((x) => {
      const b = new THREE.Group();
      b.position.set(x, 0.6, 0);
      caixa(b, [0.15, 0.56, 0.17], [0, -0.25, 0], camisa);
      peca(b, ESFERA, [0.09, 0.09, 0.09], [0, -0.57, 0], pele);
      tronco.add(b);
      return b;
    });
    this.copo = caixa(this.bracos[1], [0.13, 0.17, 0.13], [0, -0.6, 0.12], mat(0xf4f4f4));
    this.papel = caixa(this.bracos[1], [0.3, 0.36, 0.03], [-0.04, -0.6, 0.14], mat(0xffffff, { emissive: 0x666666 }));
    this.objeto = tipoAcessorio ? acessorio(tipoAcessorio) : null;

    this.placa = placa(nomeDe(id));
    this.placa.position.y = 2.02;
    this.raiz.add(this.placa);
    this.balao = new THREE.Sprite(balaoMat('z'));
    this.balao.scale.set(0.7, 0.7, 1);
    this.balao.position.set(0.75, 1.55, 0.3);
    this.balao.renderOrder = 6;
    this.raiz.add(this.balao);
    this.alerta = new THREE.Mesh(
      new THREE.RingGeometry(0.55, 0.95, 32),
      new THREE.MeshBasicMaterial({ color: 0xff3b36, transparent: true, side: THREE.DoubleSide, depthWrite: false }),
    );
    this.alerta.rotation.x = -Math.PI / 2;
    this.alerta.position.y = 0.08;
    this.raiz.add(this.alerta);

    this.rota = [];
    this.pose = 'cafe';
    this.frente = 0;
    this.raiz.traverse((o) => { if (o.isMesh && o !== this.alerta) o.castShadow = true; });
  }

  /** Mantém o nome com o mesmo tamanho de letra na tela, perto ou longe. */
  ajustarPlaca(camera, alturaTela) {
    const d = camera.position.distanceTo(this.raiz.position);
    const porPixel = (2 * d * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))) / alturaTela;
    const [w, h] = this.placa.userData.pixels;
    const escala = Math.min((13 / FONTE) * porPixel, 3.2 / w);
    this.placa.scale.set(w * escala, h * escala, 1);
  }

  /** Leva a pessoa até um lugar; `rota` são os pontos do caminho. */
  irPara(chave, rota) {
    if (chave === this.destino) return;
    this.destino = chave;
    this.rota = rota.map((p) => p.clone());
  }

  /** Gira o corpo aos poucos até o ângulo pedido. */
  virar(alvo, dt) {
    const d = Math.atan2(Math.sin(alvo - this.corpo.rotation.y), Math.cos(alvo - this.corpo.rotation.y));
    this.corpo.rotation.y += d * Math.min(1, dt * 12);
  }

  animar(t, dt) {
    const andando = this.rota.length > 0 || this.andandoSozinho === true;
    if (this.rota.length) {
      const alvo = this.rota[0];
      const d = alvo.clone().sub(this.raiz.position);
      d.y = 0;
      const passo = (this.velocidade ?? 3.6) * (this.reuniao ? 1.6 : 1) * dt;
      if (d.length() <= passo) {
        this.raiz.position.copy(alvo);
        this.rota.shift();
      } else {
        this.raiz.position.addScaledVector(d.normalize(), passo);
        this.virar(Math.atan2(d.x, d.z), dt);
      }
    } else if (!this.andandoSozinho) this.virar(this.reuniao?.frente ?? this.frente ?? 0, dt);

    const pose = andando ? 'andando' : this.pose;
    const w = t + this.fase;
    const naSala = pose === 'reuniao' || pose === 'falando';
    const sentado = pose === 'digitando' || pose === 'cochilo' || naSala || pose === 'sentado';
    this.corpo.position.y = sentado ? -0.2 : 0;
    // na reunião, um lado da mesa leva o nome mais alto, para não encavalar com o da frente
    this.placa.position.y = naSala && this.reuniao.lado === 1 ? 2.4 : 2.02;
    this.pernas.forEach((p, n) => {
      p.rotation.x = sentado ? -Math.PI / 2 : andando ? Math.sin(w * 9 + n * Math.PI) * 0.6 : 0;
      p.userData.canela.rotation.x = sentado ? Math.PI / 2 : andando ? Math.max(0, Math.sin(w * 9 + n * Math.PI + 1.6)) * 0.6 : 0;
    });
    const [e, d] = this.bracos;
    for (const parte of [this.tronco, this.cabeca, e, d]) parte.rotation.set(0, 0, 0);
    this.copo.visible = pose === 'cafe';
    this.papel.visible = this.levaPapel === true;

    // o acessório vai na mão esquerda; sentado, fica em cima da mesa
    if (this.objeto) {
      if (sentado) {
        if (this.objeto.parent !== this.corpo) this.corpo.add(this.objeto);
        this.objeto.position.set(-0.55, 1.26, 0.72);
      } else {
        if (this.objeto.parent !== e) e.add(this.objeto);
        this.objeto.position.set(-0.08, -0.56, 0.12);
      }
    }

    if (pose === 'digitando') {
      e.rotation.x = -1.15 + Math.sin(w * 13) * 0.12;
      d.rotation.x = -1.15 + Math.sin(w * 13 + 2) * 0.12;
      this.cabeca.rotation.x = 0.18 + Math.sin(w * 1.3) * 0.04;
    } else if (pose === 'reuniao') {
      e.rotation.x = d.rotation.x = -0.95;
      this.cabeca.rotation.y = Math.sin(w * 0.5) * 0.45;
    } else if (pose === 'falando') {
      e.rotation.x = -1.1 + Math.sin(w * 5) * 0.35;
      d.rotation.x = -1.1 + Math.sin(w * 4 + 2) * 0.35;
      this.cabeca.rotation.x = Math.sin(w * 7) * 0.09;
    } else if (pose === 'cochilo') {
      this.tronco.rotation.x = 0.5 + Math.sin(w * 1.4) * 0.03;
      this.cabeca.rotation.x = 0.45;
      e.rotation.x = d.rotation.x = -1.3;
    } else if (pose === 'cafe') {
      const gole = Math.max(0, Math.sin(w * 0.8) - 0.6) * 2.5;
      d.rotation.x = -0.9 - gole;
      e.rotation.x = -0.55;
      this.cabeca.rotation.x = -gole * 0.3;
      this.cabeca.rotation.y = Math.sin(w * 0.35) * 0.5;
    } else if (pose === 'sentado') {
      e.rotation.x = d.rotation.x = -0.7;
      this.cabeca.rotation.y = Math.sin(w * 0.3) * 0.3;
    } else if (pose === 'em pe') {
      this.cabeca.rotation.y = Math.sin(w * 0.4) * 0.25;
    } else if (pose === 'esperando') {
      d.rotation.z = Math.PI - 0.25 + Math.sin(w * 4) * 0.2;
      this.cabeca.rotation.z = 0.12;
    } else if (pose === 'erro') {
      e.rotation.z = -2.5;
      d.rotation.z = 2.5;
      this.cabeca.rotation.y = Math.sin(w * 7) * 0.45;
    } else {
      e.rotation.x = -0.5 + Math.sin(w * 9) * 0.3;
      d.rotation.x = this.levaPapel ? -0.9 : -Math.sin(w * 9) * 0.5;
    }

    const balao = this.pose === 'esperando' ? '?' : this.pose === 'erro' ? '!' : this.levaPapel ? '⇢' : pose === 'cochilo' ? 'z' : null;
    this.balao.visible = balao !== null && !this.reuniao;
    if (balao) {
      this.balao.material = balaoMat(balao);
      this.balao.position.y = 1.55 + Math.sin(w * 3) * 0.08;
    }
    this.alerta.visible = !this.reuniao && (this.pose === 'erro' || this.falhou === true);
    this.alerta.material.opacity = 0.35 + Math.sin(t * 8) * 0.3;
  }
}
