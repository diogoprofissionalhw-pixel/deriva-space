// O prédio dos agentes em três andares: térreo (seu escritório, reunião, hall e orquestrador),
// 1º andar (Marketing) e 2º andar (QA). Visto de fora, ou com um andar aberto e os de cima escondidos.
import * as THREE from 'three';
import { Construtor, mat, quebrar, texturaTexto, CILINDRO, ESFERA } from './kit.js';
import { Pessoa } from './pessoa.js';
import { STATUS, nomeDe, curtoDe, duracao } from './textos.js';
import {
  SALAS, DONO, REUNIAO, VISITANTES, ENTRADA, COPA, NUCLEO, ELEVADOR, MEIO, PISO, PAREDE, PORTA, CORES, ESTADO_COR,
  ALTURA_ANDAR, ANDARES, CIMA, BAIXO, portaDe, yDoAndar,
} from './planta.js';
import { Grade } from './nav.js';
import { decorar, mesa, cadeira, planta, sofa, local, cartaz, estante, MATERIAIS as M } from './decoracao.js';
import { montarFachada, montarTelhado, montarBase, vidro } from './fora.js';

const v = (x, y, z) => new THREE.Vector3(x, y, z);
const cor = (s) => new THREE.Color(s).getHex();
const andarDaAltura = (y) => Math.round(y / ALTURA_ANDAR);

/** Paredes internas de um andar como segmentos: junta as que se sobrepõem e abre os vãos das portas. */
function paredes(n) {
  const segs = new Map();
  const vaos = new Map();
  const por = (mapa, eixo, fixo, a, b) => {
    const k = `${eixo}:${fixo}`;
    if (!mapa.has(k)) mapa.set(k, []);
    mapa.get(k).push([Math.min(a, b), Math.max(a, b)]);
  };
  const caixa = (s) => {
    por(segs, 'h', s.z0, s.x0, s.x1); por(segs, 'h', s.z1, s.x0, s.x1);
    por(segs, 'v', s.x0, s.z0, s.z1); por(segs, 'v', s.x1, s.z0, s.z1);
  };
  const portas = [];
  const comPorta = [...SALAS.filter((s) => s.andar === n), ...(n === 0 ? [DONO, REUNIAO] : [])];
  for (const s of comPorta) {
    caixa(s);
    const p = portaDe(s);
    por(vaos, 'h', p.z, p.x - PORTA / 2, p.x + PORTA / 2);
    portas.push(p);
  }
  caixa(NUCLEO);
  if (n === 0) {
    caixa(COPA);
    por(vaos, 'h', COPA.z0, COPA.x0 + 0.7, COPA.x1 - 0.7);
  }
  // as paredes de fora são a fachada (ou a mureta, com o andar aberto)
  const borda = (eixo, fixo) => (eixo === 'h' ? fixo === PISO.z0 || fixo === PISO.z1 : fixo === PISO.x0 || fixo === PISO.x1);
  const saida = [];
  for (const [k, lista] of segs) {
    const [eixo, fixo] = [k[0], Number(k.slice(2))];
    if (borda(eixo, fixo)) continue;
    lista.sort((a, b) => a[0] - b[0]);
    const unidos = [];
    for (const [a, b] of lista) {
      const u = unidos.at(-1);
      if (u && a <= u[1] + 1e-6) u[1] = Math.max(u[1], b);
      else unidos.push([a, b]);
    }
    const cortes = (vaos.get(k) ?? []).sort((a, b) => a[0] - b[0]);
    for (let [a, b] of unidos) {
      for (const [ca, cb] of cortes) {
        if (cb <= a || ca >= b) continue;
        if (ca > a) saida.push([eixo, fixo, a, ca]);
        a = Math.max(a, cb);
      }
      if (b - a > 0.02) saida.push([eixo, fixo, a, b]);
    }
  }
  return { segmentos: saida, portas };
}

/** Placa pequena com o nome, deitada no chão da área comum, na frente da porta. */
function textoPlaca(nome, faixa) {
  return new THREE.MeshBasicMaterial({
    map: texturaTexto(384, 88, (g, w, h) => {
      g.fillStyle = faixa;
      g.beginPath(); g.roundRect(0, 0, w, h, 16); g.fill();
      g.fillStyle = '#fff';
      g.font = '700 46px system-ui';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(nome, w / 2, h / 2 + 3, w - 24);
    }),
    toneMapped: false,
  });
}

const halo = texturaTexto(128, 128, (x) => {
  const r = x.createRadialGradient(64, 64, 4, 64, 64, 64);
  r.addColorStop(0, 'rgba(255,255,255,.95)');
  r.addColorStop(0.35, 'rgba(255,255,255,.35)');
  r.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = r;
  x.fillRect(0, 0, 128, 128);
});

function repetida(desenhar, w = 256, h = 256) {
  const t = texturaTexto(w, h, desenhar);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

const MADEIRA = repetida((g, w, h) => {
  g.fillStyle = '#d6c29c';
  g.fillRect(0, 0, w, h);
  for (let y = 0; y < h; y += 32) {
    for (let x = ((y / 32) % 2) * 96; x < w + 192; x += 192) {
      g.fillStyle = `hsl(34, ${30 + ((x * 7 + y) % 9)}%, ${68 + ((x * 3 + y * 5) % 8)}%)`;
      g.fillRect(x - 192, y, 190, 30);
    }
  }
}, 512, 512);
const PEDRA = repetida((g, w, h) => {
  g.fillStyle = '#c9c2b4';
  g.fillRect(0, 0, w, h);
  for (let y = 0; y < h; y += 128) for (let x = 0; x < w; x += 128) {
    g.fillStyle = `hsl(36, 12%, ${82 + (((x + y * 3) >> 7) % 3) * 2}%)`;
    g.fillRect(x + 2, y + 2, 124, 124);
  }
  for (let i = 0; i < 600; i++) { g.fillStyle = 'rgba(90,80,60,0.05)'; g.fillRect((i * 37) % w, (i * 71) % h, 3, 1); }
});

const carpetes = new Map();
function carpete(base) {
  if (!carpetes.has(base)) {
    const t = repetida((g, w, h) => {
      g.fillStyle = base;
      g.fillRect(0, 0, w, h);
      for (let i = 0; i < 900; i++) {
        g.fillStyle = `rgba(${i % 2 ? '255,255,255' : '0,0,0'},0.035)`;
        g.fillRect((i * 37) % w, (i * 71) % h, 2, 2);
      }
    }, 128, 128);
    t.repeat.set(4, 4);
    carpetes.set(base, new THREE.MeshStandardMaterial({ map: t, roughness: 0.95 }));
  }
  return carpetes.get(base);
}

export class Predio {
  constructor(cena) {
    this.cena = cena;
    this.grupo = new THREE.Group();
    cena.add(this.grupo);
    this.telas = new Map();
    this.pessoas = new Map();
    this.lugares = new Map();
    this.salas = new Map();
    this.envelopes = [];
    this.interativos = [];
    this.lugaresLivres = [];
    this.janelas = new Map(); // vidro das janelas de cada sala (acende conforme o estado)
    this.vidroComum = vidro();
    this.vidroComum.emissive.setHex(0xffe6bd);
    this.vidroComum.emissiveIntensity = 0.18;
    this.grupo.add(montarBase());
    this.andares = ANDARES.map(({ n }) => {
      const interior = new THREE.Group();
      interior.position.y = yDoAndar(n);
      this.grupo.add(interior);
      const andar = { n, interior, grade: new Grade() };
      this.andar = andar;
      this.g = interior;
      const c = new Construtor();
      this.montarPiso(c, n);
      const { segmentos, portas } = paredes(n);
      this.montarParedes(c, segmentos, portas);
      this.montarMureta(c, n);
      this.montarNucleo(c, n);
      for (const s of SALAS.filter((x) => x.andar === n)) this.montarSala(c, s);
      if (n === 0) { this.montarDono(c); this.montarReuniao(c); this.montarHall(c); }
      else this.montarLounge(c, n);
      c.fechar(interior);
      const { grupo, friso } = montarFachada(n, (f) => this.vidroDoVao(n, f));
      this.grupo.add(grupo);
      andar.fachada = grupo;
      andar.friso = friso;
      return andar;
    });
    this.telhado = montarTelhado(ANDARES.length);
    this.grupo.add(this.telhado);
    this.alertas = ANDARES.map(() => null);
    this.mostrar(0);
  }

  // ---------- andares e vistas ----------

  /** 0 = de fora; 1, 2, 3 = térreo, Marketing, QA abertos (os de cima somem). */
  mostrar(vista) {
    this.vista = vista;
    const aberto = vista - 1;
    for (const a of this.andares) {
      a.fachada.visible = vista === 0 || a.n < aberto;
      a.interior.visible = a.n === aberto;
    }
    this.telhado.visible = vista === 0;
  }

  /** Caixa que a câmera enquadra: o prédio inteiro, ou só o andar aberto. */
  caixa(vista) {
    if (vista === 0) return new THREE.Box3(v(PISO.x0 - 1.2, -0.5, PISO.z0 - 1), v(PISO.x1 + 1.2, ANDARES.length * ALTURA_ANDAR + 2.2, PISO.z1 + 2.8));
    const y = yDoAndar(vista - 1);
    return new THREE.Box3(v(PISO.x0 - 0.3, y, PISO.z0 - 0.3), v(PISO.x1 + 0.3, y + 1.1, PISO.z1 + 0.3));
  }

  andarDe(id) {
    const s = this.salas.get(id);
    return s ? s.andar : 0;
  }

  pessoaVisivel(p) { return andarDaAltura(p.raiz.position.y) === this.vista - 1; }

  /** O friso do andar na fachada: âmbar se alguém espera, vermelho se alguém errou. */
  alertaDoAndar(n, estado, t) {
    const a = this.andares[n];
    if (!estado) { a.friso.emissive.setHex(0x000000); return; }
    a.friso.emissive.setHex(cor(ESTADO_COR[estado]));
    a.friso.emissiveIntensity = 0.9 + Math.sin(t * 5) * 0.5;
  }

  /** Material da janela de um vão da fachada: o da sala que fica atrás dele. */
  vidroDoVao(n, f) {
    if (!f.fileira) return this.vidroComum;
    const x = PISO.x0 + f.celula * 4.8 + 2.4;
    const fileiraZ = f.fileira.z0;
    const candidatas = [...SALAS.filter((s) => s.andar === n), ...(n === 0 ? [DONO, REUNIAO, VISITANTES, ENTRADA, COPA] : [])];
    const s = candidatas.find((q) => q.z0 === fileiraZ && q.x0 < x && q.x1 > x);
    if (!s || !SALAS.includes(s)) return this.vidroComum;
    if (!this.janelas.has(s.id)) this.janelas.set(s.id, vidro());
    return this.janelas.get(s.id);
  }

  solido(x0, x1, z0, z1) { this.andar.grade.bloquear(x0, x1, z0, z1); }

  /** Placa pequena com o nome no chão da área comum, junto da porta. */
  plaquinha(nome, faixa, p, largura = 1.5) {
    const placa = new THREE.Mesh(new THREE.PlaneGeometry(largura, largura * 0.23), textoPlaca(nome, faixa));
    placa.rotation.x = -Math.PI / 2;
    placa.position.set(p.x, 0.015, p.z < 0 ? p.z + 0.38 : p.z - 0.38);
    this.g.add(placa);
    return placa;
  }

  pisoDe(x0, x1, z0, z1, material, id) {
    const piso = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0 - 0.16, z1 - z0 - 0.16), material);
    piso.rotation.x = -Math.PI / 2;
    piso.position.set((x0 + x1) / 2, 0.008, (z0 + z1) / 2);
    piso.receiveShadow = true;
    if (id) piso.userData.id = id;
    this.g.add(piso);
    return piso;
  }

  montarPiso(c, n) {
    const largura = PISO.x1 - PISO.x0;
    const fundo = PISO.z1 - PISO.z0;
    // laje
    c.caixa([largura, 0.3, fundo], [0, -0.15, 0], mat(0xb8b0a2));
    // área comum (e, no térreo, também a entrada, os visitantes e a copa): pedra no térreo, madeira em cima
    const t = (n === 0 ? PEDRA : MADEIRA).clone();
    t.needsUpdate = true;
    t.repeat.set(largura / (n === 0 ? 3 : 6), fundo / (n === 0 ? 3 : 6));
    const comum = new THREE.Mesh(new THREE.PlaneGeometry(largura, fundo), new THREE.MeshStandardMaterial({ map: t, roughness: n === 0 ? 0.45 : 0.62, metalness: n === 0 ? 0.04 : 0 }));
    comum.rotation.x = -Math.PI / 2;
    comum.position.y = 0.003;
    comum.receiveShadow = true;
    this.g.add(comum);
    // nome do andar no chão da área comum
    if (n > 0) {
      const texto = n === 1 ? 'MARKETING' : 'QA';
      const corTexto = n === 1 ? CORES.marketing.faixa : CORES.qa.faixa;
      const placa = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 0.8), new THREE.MeshBasicMaterial({
        transparent: true, depthWrite: false, toneMapped: false,
        map: texturaTexto(780, 120, (g, w, h) => {
          g.fillStyle = corTexto; g.globalAlpha = 0.55; g.font = '900 96px system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle';
          g.fillText(texto, w / 2, h / 2 + 4);
        }),
      }));
      placa.rotation.x = -Math.PI / 2;
      placa.position.set(1.2, 0.012, 0);
      this.g.add(placa);
    }
  }

  montarParedes(c, segmentos, portas) {
    const parede = mat(cor(CORES.parede));
    const topo = mat(0x5b5446);
    const { altura, espessura } = PAREDE;
    for (const [eixo, fixo, a, b] of segmentos) {
      const len = b - a + espessura;
      const meio = (a + b) / 2;
      const [t, p] = eixo === 'h' ? [[len, altura, espessura], [meio, altura / 2, fixo]] : [[espessura, altura, len], [fixo, altura / 2, meio]];
      c.caixa(t, p, parede);
      c.caixa(eixo === 'h' ? [len + 0.02, 0.05, espessura + 0.04] : [espessura + 0.04, 0.05, len + 0.02], [p[0], altura + 0.025, p[2]], topo);
      if (eixo === 'h') this.solido(a - espessura / 2, b + espessura / 2, fixo - espessura / 2, fixo + espessura / 2);
      else this.solido(fixo - espessura / 2, fixo + espessura / 2, a - espessura / 2, b + espessura / 2);
    }
    for (const { x, z } of portas) {
      for (const dx of [-PORTA / 2, PORTA / 2]) c.caixa([0.14, altura + 0.18, 0.24], [x + dx, (altura + 0.18) / 2, z], topo);
    }
  }

  /** Paredes de fora, baixas, para ver o andar aberto de cima (com a porta de entrada no térreo). */
  montarMureta(c, n) {
    const pedra = mat(0xe2dcd0);
    const topo = mat(0x5f6b78);
    const e = 0.3;
    const alt = PAREDE.altura;
    const trechos = [
      ['h', PISO.z0 + e / 2, PISO.x0, PISO.x1],
      ['v', PISO.x0 + e / 2, PISO.z0, PISO.z1],
      ['v', PISO.x1 - e / 2, PISO.z0, PISO.z1],
      ...(n === 0 ? [['h', PISO.z1 - e / 2, PISO.x0, -1.3], ['h', PISO.z1 - e / 2, 1.3, PISO.x1]] : [['h', PISO.z1 - e / 2, PISO.x0, PISO.x1]]),
    ];
    for (const [eixo, fixo, a, b] of trechos) {
      const meio = (a + b) / 2;
      const len = b - a;
      if (eixo === 'h') {
        c.caixa([len, alt, e], [meio, alt / 2, fixo], pedra);
        c.caixa([len, 0.06, e + 0.06], [meio, alt + 0.03, fixo], topo);
        this.solido(a, b, fixo - e / 2, fixo + e / 2);
      } else {
        c.caixa([e, alt, len], [fixo, alt / 2, meio], pedra);
        c.caixa([e + 0.06, 0.06, len], [fixo, alt + 0.03, meio], topo);
        this.solido(fixo - e / 2, fixo + e / 2, a, b);
      }
    }
  }

  /** Elevador e escada, no mesmo lugar em todos os andares. */
  montarNucleo(c, n) {
    const { x0, x1, z0, z1 } = NUCLEO;
    this.pisoDe(x0, x1, z0, z1, mat(0x9ba1a8, { roughness: 0.7 }));
    this.solido(x0, x1, z0, z1);
    // poço do elevador
    c.caixa([2.2, PAREDE.altura, 2.1], [x0 + 1.2, PAREDE.altura / 2, z0 + 1.15], mat(0x59616b, { roughness: 0.5, metalness: 0.3 }));
    c.caixa([2.0, 0.02, 1.9], [x0 + 1.2, PAREDE.altura + 0.01, z0 + 1.15], mat(0x2a3038));
    // porta do elevador, virada para a área comum
    const p = local(c, ELEVADOR.x, z0 - 0.06, Math.PI);
    p.caixa([1.7, 2.3, 0.1], [0, 1.15, 0], mat(0xb9c0c8, { metalness: 0.6, roughness: 0.35 }));
    p.caixa([1.3, 2.05, 0.04], [0, 1.03, 0.06], mat(0xd9dee4, { metalness: 0.75, roughness: 0.25 }));
    p.caixa([0.02, 2.05, 0.05], [0, 1.03, 0.08], mat(0x6b737c));
    p.plano(0.5, 0.16, [0, 2.2, 0.09], cartaz(`elevador-${n}`, 160, 52, (g, w, h) => {
      g.fillStyle = '#10141f'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#7dffb0'; g.font = '800 34px system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(`▲▼ ${n === 0 ? 'T' : n}`, w / 2, h / 2 + 2);
    }));
    // escada: lances com corrimão
    const degrau = mat(0xd8d2c6);
    for (let k = 0; k < 9; k++) c.caixa([1.6, 0.12 + k * 0.11, 0.48], [x1 - 1.0, (0.12 + k * 0.11) / 2, z1 - 0.5 - k * 0.48], degrau);
    const subida = Math.atan2(0.88, 3.84);
    for (const dx of [-0.82, 0.82]) c.caixa([0.05, 0.05, 4.0], [x1 - 1.0 + dx, 0.55 + 0.9, z1 - 2.42], M.metal, [subida, 0, 0]);
    this.plaquinha('Elevador', '#4a5563', { x: ELEVADOR.x, z: MEIO.z1 + 0.05 }, 1.2);
  }

  montarSala(c, s) {
    const cores = CORES[s.area];
    const cx = (s.x0 + s.x1) / 2;
    const orq = s.id === 'orquestrador';
    this.pisoDe(s.x0, s.x1, s.z0, s.z1, carpete(cores.piso), s.id);
    // faixa de estado junto às paredes: dá para ver de longe quem trabalha, espera ou errou
    const borda = new THREE.MeshBasicMaterial({ color: cor(ESTADO_COR.parado), toneMapped: false });
    const b = 0.14;
    const w = s.x1 - s.x0 - 0.2;
    const d = s.z1 - s.z0 - 0.2;
    const zc = (s.z0 + s.z1) / 2;
    for (const [t, p] of [
      [[w, 0.02, b], [cx, 0.02, s.z0 + 0.1 + b / 2]], [[w, 0.02, b], [cx, 0.02, s.z1 - 0.1 - b / 2]],
      [[b, 0.02, d], [s.x0 + 0.1 + b / 2, 0.02, zc]], [[b, 0.02, d], [s.x1 - 0.1 - b / 2, 0.02, zc]],
    ]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(...t), borda);
      m.position.set(...p);
      m.userData.id = s.id;
      this.g.add(m);
    }
    // mesa encostada na parede; quem trabalha senta de costas para a câmera
    const sul = s.porta === 'sul';
    const mx = orq ? cx : sul ? cx : cx + 0.9;
    const mz = s.z0 + (orq ? 1.5 : 1.3);
    mesa(c, mx, mz, orq ? 3 : 2, orq ? M.madeiraEscura : M.madeira);
    cadeira(c, mx, mz + 0.95, Math.PI, orq ? mat(0x8a5a32) : M.estofado);
    this.solido(mx - (orq ? 1.5 : 1), mx + (orq ? 1.5 : 1), mz - 0.4, mz + 0.4);
    decorar(s.id, { c, sala: s, mesa: [mx, mz], solido: (...r) => this.solido(...r) });

    // monitor com o estado e a tarefa
    const tela = new THREE.Mesh(new THREE.PlaneGeometry(0.88, 0.52), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }));
    tela.position.set(mx, 0.78 + 0.47, mz - 0.195);
    tela.userData.id = s.id;
    this.g.add(tela);
    const vaga = { malha: tela, chave: null };
    this.desenhar(vaga, { estado: 'parado' });

    // nome curto no chão, na frente da porta, e a lâmpada de estado em cima da parede
    const p = portaDe(s);
    this.plaquinha(curtoDe(s.id), cores.faixa, p).userData.id = s.id;
    const luz = new THREE.Mesh(ESFERA, new THREE.MeshBasicMaterial({ color: cor(ESTADO_COR.parado), toneMapped: false }));
    luz.scale.setScalar(0.14);
    luz.position.set(p.x + PORTA / 2 + 0.35, PAREDE.altura + 0.18, p.z);
    const brilho = new THREE.Sprite(new THREE.SpriteMaterial({ map: halo, color: cor(ESTADO_COR.parado), depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
    brilho.position.copy(luz.position);
    brilho.scale.setScalar(0.8);
    this.g.add(luz, brilho);

    const y = yDoAndar(s.andar);
    const idle = sul ? v(s.x1 - 1.2, y, s.z0 + 3.6) : v(cx + 0.4, y, s.z0 + 4.4);
    this.salas.set(s.id, {
      sala: s, andar: s.andar, borda, luz, brilho, tela: vaga, estado: 'parado',
      lugar: {
        mesa: v(mx, y, mz + 0.95), frenteMesa: Math.PI,
        cafe: orq ? v(s.x1 - 1.2, y, s.z0 + 4.2) : idle,
        aprovacao: sul ? v(p.x - 1.0, y, s.z1 - 0.8) : v(p.x + 0.1, y, s.z0 + 1.2),
        porta: v(p.x, y, sul ? p.z + 0.9 : p.z - 0.9),
      },
    });
    if (s.id === 'relator-bugs') {
      const [x, z, giro] = [s.x0 + 0.4, (s.z0 + s.z1) / 2 + 0.9, Math.PI / 2 - 0.45];
      const p2 = local(c, x, z, giro);
      p2.caixa([1.36, 1.06, 0.05], [0, 1.13, 0], M.madeiraEscura);
      for (const dx of [-0.6, 0.6]) p2.caixa([0.05, 0.7, 0.05], [dx, 0.35, -0.03], M.metal);
      this.paredeBugs = new THREE.Mesh(new THREE.PlaneGeometry(1.26, 0.96), new THREE.MeshBasicMaterial({ toneMapped: false }));
      this.paredeBugs.position.set(x + Math.sin(giro) * 0.03, 1.13, z + Math.cos(giro) * 0.03);
      this.paredeBugs.rotation.y = giro;
      this.g.add(this.paredeBugs);
    }
  }

  montarDono(c) {
    const s = DONO;
    this.pisoDe(s.x0, s.x1, s.z0, s.z1, carpete(CORES.dono.piso));
    // tapete e a minha mesa, de frente para a porta
    c.caixa([4.2, 0.012, 3.0], [-7.4, 0.014, -5.6], mat(0x2f7a46, { roughness: 1 }));
    const [mx, mz] = [-7.4, -6.6];
    const p = local(c, mx, mz);
    p.caixa([2.8, 0.07, 1.1], [0, 0.76, 0], M.madeiraEscura);
    for (const dx of [-1.32, 1.32]) p.caixa([0.1, 0.74, 1], [dx, 0.37, 0], mat(0x4a3220));
    p.caixa([2.6, 0.5, 0.05], [0, 0.48, -0.5], mat(0x4a3220));
    p.caixa([0.94, 0.58, 0.04], [-0.4, 1.25, -0.32], M.preto);
    p.caixa([0.05, 0.2, 0.05], [-0.4, 0.88, -0.3], M.metal);
    p.caixa([0.5, 0.02, 0.16], [-0.4, 0.8, 0.15], M.preto);
    cadeira(c, mx - 0.4, mz + 1.05, Math.PI, mat(0x2f7a46));
    this.solido(mx - 1.4, mx + 1.4, mz - 0.55, mz + 0.55);
    const tela = new THREE.Mesh(new THREE.PlaneGeometry(0.88, 0.52), new THREE.MeshBasicMaterial({ toneMapped: false, map: texturaTexto(384, 228, (g, w, h) => {
      g.fillStyle = '#12351f'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#c9f7de'; g.font = '800 40px system-ui'; g.textAlign = 'center';
      g.fillText('MINHA MESA', w / 2, h / 2 + 14);
    }) }));
    tela.position.set(mx - 0.4, 1.25, mz - 0.295);
    this.g.add(tela);
    // pilha de papéis e lâmpada de aviso: acendem quando há algo esperando você
    this.pilha = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.2, 0.3), mat(0xfff1c9, { emissive: 0x8a6000 }));
    this.pilha.position.set(mx + 0.8, 0.9, mz);
    this.pilha.visible = false;
    p.cil([0.03, 0.9, 0.03], [1.2, 1.25, -0.4], M.metal);
    this.lampada = new THREE.Mesh(ESFERA, new THREE.MeshBasicMaterial({ color: 0x555a68, toneMapped: false }));
    this.lampada.scale.setScalar(0.16);
    this.lampada.position.set(mx + 1.2, 1.78, mz - 0.4);
    this.halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: halo, color: 0xffc23c, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
    this.halo.position.copy(this.lampada.position);
    this.halo.visible = false;
    this.g.add(this.pilha, this.lampada, this.halo);
    // sofá, estante e plantas
    sofa(c, s.x0 + 0.6, -4.6, Math.PI / 2, 1.8, mat(0x2f7a46));
    this.solido(s.x0 + 0.15, s.x0 + 1.05, -5.6, -3.6);
    estante(c, s.x0 + 1.1, s.z0 + 0.3, 0, 1.4);
    this.solido(s.x0 + 0.3, s.x0 + 1.9, s.z0, s.z0 + 0.55);
    planta(c, s.x0 + 0.5, s.z1 - 0.5, 1.3);
    planta(c, -6.0 + 3.0, s.z0 + 0.5, 1.2);
    this.plaquinha('Meu escritório', CORES.dono.faixa, portaDe(s), 1.7);
    this.mesaDono = { ponto: v(mx, 0, mz) };

    // interruptor na parede do fundo, virado para a sala
    const [ix, iz] = [-4.5, s.z0 + 0.25];
    const q = local(c, ix, iz);
    q.caixa([1.6, 1.4, 0.1], [0, 1.35, 0], mat(0xe9eef8));
    q.caixa([1.66, 0.08, 0.14], [0, 2.07, 0], mat(0x5b5446));
    for (const dx of [-0.65, 0.65]) q.caixa([0.08, 0.7, 0.08], [dx, 0.35, 0], M.metal);
    const placaInt = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.3), new THREE.MeshBasicMaterial({ toneMapped: false, map: texturaTexto(420, 84, (g, w, h) => {
      g.fillStyle = '#1b2440'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#fff'; g.font = '800 40px system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('CENTRAL   ·   SOM', w / 2, h / 2 + 2);
    }) }));
    placaInt.position.set(ix, 1.85, iz + 0.06);
    this.g.add(placaInt);
    this.alavanca = new THREE.Group();
    const cabo = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.55, 0.12), new THREE.MeshStandardMaterial({ color: 0xd8403c }));
    cabo.position.y = 0.27;
    cabo.castShadow = true;
    const pomo = new THREE.Mesh(ESFERA, cabo.material);
    pomo.scale.setScalar(0.13);
    pomo.position.y = 0.56;
    this.alavanca.add(cabo, pomo);
    this.alavanca.position.set(ix - 0.35, 1.25, iz + 0.1);
    this.luzCentral = new THREE.Mesh(ESFERA, new THREE.MeshBasicMaterial({ color: 0x555a68, toneMapped: false }));
    this.luzCentral.scale.setScalar(0.1);
    this.luzCentral.position.set(ix - 0.35, 0.86, iz + 0.1);
    this.botaoSom = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.44, 0.1), new THREE.MeshStandardMaterial({ color: 0x46c98c }));
    this.botaoSom.position.set(ix + 0.4, 1.3, iz + 0.08);
    this.g.add(this.alavanca, this.luzCentral, this.botaoSom);
    this.solido(ix - 0.75, ix + 0.75, iz - 0.1, iz + 0.15);

    this.interativo('mesa', 'Minha mesa · aprovações e tarefas', [this.pilha, tela], v(mx, 0, mz), [mx - 1.4, mx + 1.4, 0, 1.6, mz - 0.55, mz + 0.55]);
    this.interativo('interruptor', 'Interruptor da central · ligar, desligar e som', [this.alavanca, this.botaoSom, placaInt], v(ix, 0, iz), [ix - 0.8, ix + 0.8, 0.6, 2.1, iz - 0.1, iz + 0.25]);
  }

  /** Hall (a área comum do térreo), entrada, visitantes e copa. */
  montarHall(c) {
    // quadros em pé, encostados na parede do fundo do hall
    const totem = (x, z, giro, w, h) => {
      const p = local(c, x, z, giro);
      p.caixa([w + 0.12, h + 0.12, 0.08], [0, 0.55 + h / 2, 0], M.preto);
      for (const dx of [-w / 2 + 0.1, w / 2 - 0.1]) p.caixa([0.07, 0.6, 0.07], [dx, 0.3, -0.02], M.metal);
      p.caixa([w, 0.05, 0.5], [0, 0.02, 0], M.metal);
      const tela = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ toneMapped: false }));
      tela.position.set(x + Math.sin(giro) * 0.045, 0.55 + h / 2, z + Math.cos(giro) * 0.045);
      tela.rotation.y = giro;
      this.g.add(tela);
      return tela;
    };
    const zq = MEIO.z0 + 0.4;
    this.painelDia = totem(-9.5, zq, 0, 2.1, 1.4);
    this.painelTokens = totem(-6.3, zq, 0, 2.1, 1.4);
    this.paredeMural = totem(8.4, zq, 0, 2.8, 1.65);
    this.solido(-10.6, -8.4, zq - 0.3, zq + 0.3);
    this.solido(-7.4, -5.2, zq - 0.3, zq + 0.3);
    this.solido(6.9, 9.9, zq - 0.3, zq + 0.3);
    this.interativo('estatisticas', 'Quadro de estatísticas', [this.painelDia], v(-9.5, 0, zq));
    this.interativo('tokens', 'Quadro de tokens por agente', [this.painelTokens], v(-6.3, 0, zq));
    this.interativo('mural', 'Mural de tarefas feitas', [this.paredeMural], v(8.4, 0, zq));
    for (const x of [-11.5, 11.5]) planta(c, x, MEIO.z0 + 0.5, 1.4);
    this.plaquinha('Hall', CORES.hall.faixa, { x: 0, z: MEIO.z1 - 0.9 }, 1.2);

    // entrada: capacho, plantas e o painel com os andares
    c.caixa([2.2, 0.012, 1.1], [0, 0.012, BAIXO.z1 - 0.75], mat(0x3a3630, { roughness: 1 }));
    for (const x of [-1.85, 1.85]) planta(c, x, BAIXO.z1 - 0.6, 1.4);
    const guia = local(c, 1.8, BAIXO.z0 + 0.6, -0.3);
    guia.caixa([0.9, 1.3, 0.08], [0, 1.05, 0], M.preto);
    guia.caixa([0.08, 0.5, 0.08], [0, 0.25, -0.02], M.metal);
    guia.plano(0.82, 1.2, [0, 1.05, 0.05], cartaz('guia', 164, 240, (g, w, h) => {
      g.fillStyle = '#10182b'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#f2c14e'; g.font = '800 22px system-ui'; g.fillText('ANDARES', 12, 30);
      [['2', 'QA', '#6fc3ff'], ['1', 'Marketing', '#ff8fbc'], ['T', 'Hall · Reunião', '#e8e2d6']].forEach(([n, t, c2], i) => {
        g.fillStyle = c2; g.font = '800 30px system-ui'; g.fillText(n, 12, 82 + i * 56);
        g.font = '600 18px system-ui'; g.fillText(t, 44, 80 + i * 56, w - 50);
      });
    }));
    this.solido(1.3, 2.3, BAIXO.z0 + 0.35, BAIXO.z0 + 0.85);

    // visitantes: dois sofás frente a frente, mesa de centro e tapete
    const vx = (VISITANTES.x0 + VISITANTES.x1) / 2;
    c.caixa([5.2, 0.012, 3.6], [vx, 0.014, 5.6], mat(0x6b5d86, { roughness: 1 }));
    sofa(c, vx, 4.0, 0, 2.6, mat(0x4f5f9a));
    sofa(c, vx, 7.3, Math.PI, 2.6, mat(0x4f5f9a));
    local(c, vx, 5.65).caixa([1.6, 0.36, 0.8], [0, 0.18, 0], M.madeira);
    this.solido(vx - 1.4, vx + 1.4, 3.55, 4.45);
    this.solido(vx - 1.4, vx + 1.4, 6.85, 7.75);
    this.solido(vx - 0.85, vx + 0.85, 5.2, 6.1);
    for (const [dx, z, frente] of [[-0.8, 4.0, 0], [0, 4.0, 0], [0.8, 4.0, 0], [-0.8, 7.3, Math.PI], [0, 7.3, Math.PI], [0.8, 7.3, Math.PI]]) {
      this.lugaresLivres.push({ ponto: v(vx + dx, 0, z), frente });
    }
    planta(c, VISITANTES.x0 + 0.6, BAIXO.z1 - 0.6, 1.3);
    planta(c, VISITANTES.x0 + 0.6, BAIXO.z0 + 0.6, 1.1);
    estante(c, VISITANTES.x0 + 2.4, BAIXO.z1 - 0.3, Math.PI, 1.2, [0x2f7fc1, 0xe2557b, 0xf2c14e]);
    this.plaquinha('Visitantes', '#5b5486', { x: vx, z: MEIO.z1 + 0.05 }, 1.4);

    // copa: bancada com cafeteira, geladeira e mesa redonda
    const cx = (COPA.x0 + COPA.x1) / 2;
    const bancada = local(c, COPA.x1 - 0.45, 5.6, -Math.PI / 2);
    bancada.caixa([4.4, 0.9, 0.6], [0, 0.45, 0], mat(0xe8e4dc));
    bancada.caixa([4.5, 0.05, 0.66], [0, 0.92, 0], mat(0x3a3f48, { roughness: 0.4 }));
    bancada.caixa([0.35, 0.42, 0.32], [-1.2, 1.15, -0.05], M.preto);
    bancada.caixa([0.12, 0.08, 0.1], [-1.2, 1.0, 0.12], M.cromado);
    for (const dx of [0.2, 0.42]) bancada.cil([0.05, 0.1, 0.05], [dx, 0.99, 0.1], M.branco);
    this.solido(COPA.x1 - 0.8, COPA.x1, 3.3, 7.9);
    local(c, COPA.x1 - 0.45, BAIXO.z1 - 0.4).caixa([0.75, 1.8, 0.7], [0, 0.9, 0], mat(0xdfe4ea, { metalness: 0.3, roughness: 0.4 }));
    local(c, cx - 0.6, 6.2).cil([0.55, 0.04, 0.55], [0, 0.74, 0], M.branco);
    local(c, cx - 0.6, 6.2).cil([0.06, 0.72, 0.06], [0, 0.36, 0], M.metal);
    for (const a of [0, 2.1, 4.2]) local(c, cx - 0.6 + Math.sin(a) * 0.85, 6.2 + Math.cos(a) * 0.85).cil([0.2, 0.5, 0.2], [0, 0.25, 0], mat(0xf08a2c));
    this.solido(cx - 1.3, cx + 0.1, 5.5, 6.9);
    this.plaquinha('Copa', '#6b7a3a', { x: cx, z: COPA.z0 }, 1.0);
  }

  montarReuniao(c) {
    const s = REUNIAO;
    const cx = (s.x0 + s.x1) / 2;
    const cz = (s.z0 + s.z1) / 2;
    this.pisoDe(s.x0, s.x1, s.z0, s.z1, carpete(CORES.reuniao.piso));
    const p = local(c, cx, cz);
    p.caixa([7.6, 0.08, 1.4], [0, 0.75, 0], M.madeiraEscura);
    for (const dx of [-3.0, 0, 3.0]) p.caixa([0.5, 0.72, 0.5], [dx, 0.36, 0], mat(0x4a3220));
    this.solido(cx - 3.8, cx + 3.8, cz - 0.7, cz + 0.7);
    this.assentos = [{ ponto: v(cx + 4.25, 0, cz), frente: -Math.PI / 2 }];
    cadeira(c, cx + 4.25, cz, -Math.PI / 2, mat(0xc99a1e));
    for (let i = 0; i < 9; i++) {
      const x = cx - 3.4 + i * 0.85;
      cadeira(c, x, cz - 1.2, 0);
      cadeira(c, x, cz + 1.2, Math.PI);
      this.assentos.push({ ponto: v(x, 0, cz - 1.2), frente: 0, coluna: i, lado: 0 });
      this.assentos.push({ ponto: v(x, 0, cz + 1.2), frente: Math.PI, coluna: i, lado: 1 });
    }
    // tela na parede do fundo
    const tv = local(c, cx, s.z0 + 0.2);
    tv.caixa([2.6, 1.3, 0.08], [0, 1.6, 0], M.preto);
    tv.plano(2.4, 1.15, [0, 1.6, 0.05], cartaz('reuniao-tv', 320, 160, (g, w, h) => {
      g.fillStyle = '#16213d'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#f2c14e'; g.font = '800 30px system-ui'; g.textAlign = 'center'; g.fillText('PAUTA', w / 2, 44);
      g.fillStyle = '#9fb2d8'; for (let i = 0; i < 4; i++) g.fillRect(60, 64 + i * 22, w - 120 - (i % 2) * 60, 8);
    }));
    for (const x of [s.x0 + 0.5, s.x1 - 0.5]) planta(c, x, s.z0 + 0.5, 1.3);
    this.plaquinha('Reunião', CORES.reuniao.faixa, portaDe(s), 1.4);
    // botão de reunião num pedestal, no canto ao lado da porta
    const [bx, bz] = [s.x0 + 2.4, s.z1 - 0.55];
    const pedestal = local(c, bx, bz);
    pedestal.cil([0.18, 1, 0.18], [0, 0.5, 0], M.metal);
    this.botaoReuniao = new THREE.Mesh(CILINDRO, new THREE.MeshStandardMaterial({ color: 0xc4692a, emissive: 0x401a00 }));
    this.botaoReuniao.scale.set(0.22, 0.12, 0.22);
    this.botaoReuniao.position.set(bx, 1.06, bz);
    this.g.add(this.botaoReuniao);
    this.solido(bx - 0.25, bx + 0.25, bz - 0.25, bz + 0.25);
    this.interativo('reuniao', 'Sala de reunião · iniciar ou encerrar', [this.botaoReuniao], v(cx, 0, cz), [cx - 3.8, cx + 3.8, 0, 0.85, cz - 0.7, cz + 0.7]);
    this.salaReuniao = { centro: v(cx, 0, cz) };
  }

  /** Área comum dos andares de cima: sofás, mesinha, plantas e bebedouro. */
  montarLounge(c, n) {
    const cor2 = n === 1 ? 0xa2327c : 0x1a6aa0;
    c.caixa([4.4, 0.012, 2.0], [-7.2, 0.014, 0], mat(n === 1 ? 0xe9c3d4 : 0xc3d7ea, { roughness: 1 }));
    sofa(c, -8.6, 0, Math.PI / 2, 1.5, mat(cor2));
    sofa(c, -5.8, 0, -Math.PI / 2, 1.5, mat(cor2));
    local(c, -7.2, 0).caixa([1.0, 0.34, 0.7], [0, 0.17, 0], M.madeira);
    this.solido(-9.0, -5.4, -0.8, 0.8);
    for (const x of [-2.4, 2.4, 7.2]) planta(c, x, MEIO.z0 + 0.4, 1.1);
    const bebedouro = local(c, 11.4, -0.6);
    bebedouro.caixa([0.45, 1.0, 0.45], [0, 0.5, 0], M.branco);
    bebedouro.cil([0.17, 0.45, 0.17], [0, 1.23, 0], mat(0x8fd0ff, { transparent: true, opacity: 0.7 }));
    this.solido(11.1, 11.7, -0.9, -0.3);
    planta(c, 11.4, 0.6, 1.3);
  }

  /**
   * Algo do cenário que abre uma janela. `ponto` é onde a câmera olha. `area` [x0, x1, y0, y1, z0, z1]
   * vira uma caixa invisível que aceita o clique (a mesa inteira, não só a tela).
   */
  interativo(id, nome, malhas, ponto, area) {
    const todas = [...malhas];
    if (area) {
      const [x0, x1, y0, y1, z0, z1] = area;
      const caixa = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), new THREE.MeshBasicMaterial({ visible: false }));
      caixa.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
      this.g.add(caixa);
      todas.unshift(caixa);
    }
    for (const m of todas) m.traverse((o) => { o.userData.interativo = id; });
    ponto.y += this.g.position.y;
    this.interativos.push({ id, nome, malhas: todas, ponto });
  }

  /** Lugar na mesa de reunião: 0 é a cabeceira. */
  lugarNaReuniao(n) { return this.assentos[n % this.assentos.length]; }

  acenderMesa(ligada, t) {
    this.pilha.visible = ligada;
    this.halo.visible = ligada;
    this.lampada.material.color.setHex(ligada ? 0xffc23c : 0x555a68);
    if (ligada) this.halo.scale.setScalar(1.3 + Math.sin(t * 5) * 0.3);
  }

  /** Interruptor: alavanca para cima (verde) com a central ligada. */
  mostrarCentral(ligada, som) {
    this.alavanca.rotation.x = ligada ? -0.5 : 0.5;
    this.alavanca.children[0].material.color.setHex(ligada ? 0x2f9e6a : 0xd8403c);
    this.luzCentral.material.color.setHex(ligada ? 0x46ff9a : 0x555a68);
    this.botaoSom.material.color.setHex(som ? 0x46c98c : 0x5b6275);
  }

  /** Cor da faixa, da lâmpada e da janela de cada sala. */
  estadoDaSala(id, estado, t) {
    const s = this.salas.get(id);
    if (!s) return;
    const alerta = estado === 'esperando' || estado === 'erro';
    if (s.estado !== estado) {
      s.estado = estado;
      const c = cor(ESTADO_COR[estado] ?? ESTADO_COR.parado);
      s.borda.color.setHex(c);
      s.luz.material.color.setHex(c);
      s.brilho.material.color.setHex(c);
      const janela = this.janelas.get(id);
      if (janela) {
        janela.emissive.setHex(alerta ? c : estado === 'parado' ? 0x000000 : 0xffe2a8);
        janela.emissiveIntensity = alerta ? 0.8 : 0.45;
      }
    }
    s.brilho.visible = estado !== 'parado';
    s.brilho.scale.setScalar(alerta ? 1.0 + Math.sin(t * 6) * 0.3 : 0.8);
    if (alerta) {
      s.borda.color.setHex(cor(ESTADO_COR[estado])).multiplyScalar(0.75 + Math.sin(t * 6) * 0.25);
      const janela = this.janelas.get(id);
      if (janela) janela.emissiveIntensity = 0.6 + Math.sin(t * 5) * 0.35;
    }
  }

  /** Cria a pessoa. Agentes vão para a própria sala; os outros, para os sofás dos visitantes. */
  adicionar(id, area, indice) {
    const sala = this.salas.get(id);
    let lugar;
    if (sala) lugar = sala.lugar;
    else {
      const { ponto, frente } = this.lugaresLivres[indice % this.lugaresLivres.length];
      lugar = { mesa: ponto, cafe: ponto, aprovacao: ponto, porta: ponto, frenteMesa: frente, visitante: true };
    }
    this.lugares.set(id, lugar);
    if (sala) this.telas.set(id, sala.tela);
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

  /** Caminho a pé, desviando de paredes e móveis; entre andares, passa pelo elevador. */
  rota(de, ate) {
    if (de.distanceTo(ate) < 0.05) return [ate.clone()];
    const a = THREE.MathUtils.clamp(andarDaAltura(de.y), 0, this.andares.length - 1);
    const b = THREE.MathUtils.clamp(andarDaAltura(ate.y), 0, this.andares.length - 1);
    const noAndar = (n, p, q) => this.andares[n].grade.caminho(p, q).map((x) => v(x.x, yDoAndar(n), x.z));
    if (a === b) return noAndar(a, de, ate);
    const elevador = (n) => v(ELEVADOR.x, yDoAndar(n), ELEVADOR.z);
    return [...noAndar(a, de, elevador(a)), ...noAndar(b, elevador(b), ate)];
  }

  /** Um envelope sai da mesa de quem distribui e pousa na de quem recebe. */
  entregar(de, para) {
    const a = this.lugares.get(de)?.mesa;
    const b = this.lugares.get(para)?.mesa;
    if (!a || !b) return;
    const envelope = new THREE.Group();
    const papel = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.06, 0.6), new THREE.MeshBasicMaterial({ color: 0xfff1c9 }));
    const lacre = new THREE.Mesh(ESFERA, new THREE.MeshBasicMaterial({ color: 0xf2a01e }));
    lacre.scale.setScalar(0.13);
    lacre.position.y = 0.05;
    envelope.add(papel, lacre);
    envelope.scale.setScalar(1.2);
    this.cena.add(envelope);
    this.envelopes.push({ envelope, de: v(a.x, a.y + 2.2, a.z), para: v(b.x, b.y + 2.2, b.z), t: 0 });
  }

  moverEnvelopes(dt) {
    this.envelopes = this.envelopes.filter((e) => {
      e.t = Math.min(e.t + dt / 2.5, 1);
      e.envelope.position.lerpVectors(e.de, e.para, e.t);
      e.envelope.position.y += Math.sin(e.t * Math.PI) * Math.min(8, e.de.distanceTo(e.para) * 0.3);
      e.envelope.rotation.y = e.t * Math.PI * 2;
      // só aparece se uma das pontas está no andar aberto
      e.envelope.visible = [e.de, e.para].some((p) => andarDaAltura(p.y - 2.2) === this.vista - 1);
      if (e.t < 1) return true;
      this.cena.remove(e.envelope);
      return false;
    });
  }

  desenharTela(id, ator) {
    const tela = this.telas.get(id);
    if (tela) this.desenhar(tela, ator);
  }

  /** Monitor: faixa com o estado e a tarefa. */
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
    tela.malha.material.map = texturaTexto(384, 228, (g, w, h) => {
      const [fundo, faixa, titulo] = {
        erro: ['#5a151a', '#e2483d', 'ERRO'],
        esperando: ['#543a0a', '#f0a533', 'APROVAR?'],
        trabalhando: ['#0f3350', '#3fcf6e', 'FAZENDO'],
        passando: ['#0f463f', '#2fb39f', 'PASSANDO'],
        parado: ['#1a2342', '#2c3a66', ''],
      }[ator.estado];
      g.fillStyle = fundo;
      g.fillRect(0, 0, w, h);
      g.textAlign = 'center';
      if (ator.estado === 'parado') {
        g.fillStyle = '#8393c0';
        g.font = '700 50px system-ui';
        g.fillText('em espera', w / 2, h / 2 + 16);
        return;
      }
      g.fillStyle = faixa;
      g.fillRect(0, 0, w, 58);
      g.fillStyle = '#fff';
      g.font = `800 ${distribui ? 30 : 40}px system-ui`;
      g.textAlign = 'left';
      g.fillText(distribui ? 'DISTRIBUINDO' : titulo, 14, 42);
      if (ator.origem) {
        g.textAlign = 'right';
        g.font = '700 28px system-ui';
        g.fillText(ator.origem === 'autonoma' ? 'AUTO' : 'MANUAL', w - 14, 41);
      }
      g.textAlign = 'left';
      g.font = '700 40px system-ui';
      quebrar(g, linha ?? '', 14, 104, w - 28, 46, 3);
    });
    tela.malha.material.needsUpdate = true;
  }

  // ---------- quadros ----------

  /** Quadro de bugs do QA (sala do relator): cada nota colorida é um bug aberto. */
  quadroDeBugs(bugs) {
    const chave = JSON.stringify(bugs);
    if (chave === this.chaveBugs || !this.paredeBugs) return;
    this.chaveBugs = chave;
    const material = this.paredeBugs.material;
    material.map?.dispose();
    material.map = texturaTexto(320, 244, (g, w, h) => {
      g.fillStyle = '#c9975f';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#1b2440';
      g.font = '800 34px system-ui';
      g.textAlign = 'center';
      const total = Object.values(bugs).reduce((a, b) => a + b, 0);
      g.fillText(`BUGS: ${total}`, w / 2, 38);
      let n = 0;
      for (const [grav, c] of [['critica', '#e2483d'], ['alta', '#f08a2c'], ['media', '#f2c94c'], ['baixa', '#6fc3ff']]) {
        for (let k = 0; k < (bugs[grav] ?? 0) && n < 32; k++, n++) {
          g.fillStyle = c;
          g.fillRect(16 + (n % 8) * 37, 56 + Math.floor(n / 8) * 44, 30, 36);
        }
      }
    });
    material.needsUpdate = true;
  }

  resumoDoDia(r) {
    const chave = JSON.stringify(r);
    if (chave === this.chaveDia) return;
    this.chaveDia = chave;
    const material = this.painelDia.material;
    material.map?.dispose();
    material.map = texturaTexto(616, 406, (g, w) => {
      g.fillStyle = '#0f1a33';
      g.fillRect(0, 0, w, 406);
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
      linhas.forEach(([rotulo, valor, c], i) => {
        g.fillStyle = '#dbe4f3';
        g.textAlign = 'left';
        g.fillText(rotulo, 26, 122 + i * 50);
        g.fillStyle = c;
        g.textAlign = 'right';
        g.fillText(String(valor), w - 30, 122 + i * 50);
      });
    });
    material.needsUpdate = true;
  }

  /** Quadro de tokens: o gasto de hoje e os que mais gastaram. */
  quadroTokens(lim) {
    const chave = JSON.stringify([lim.total, lim.limite, lim.percentual, lim.agentes]);
    if (chave === this.chaveTokens) return;
    this.chaveTokens = chave;
    const material = this.painelTokens.material;
    material.map?.dispose();
    const numero = (x) => x.toLocaleString('pt-BR');
    material.map = texturaTexto(616, 406, (g, w) => {
      g.fillStyle = '#0f1a33';
      g.fillRect(0, 0, w, 406);
      g.fillStyle = '#6fc3ff';
      g.font = '800 46px system-ui';
      g.fillText('TOKENS HOJE', 26, 58);
      g.fillStyle = '#dbe4f3';
      g.font = '700 30px system-ui';
      g.fillText(`${numero(lim.total)} de ${numero(lim.limite)} (${lim.percentual}%)`, 26, 100);
      g.fillStyle = '#253150';
      g.fillRect(26, 114, w - 52, 14);
      g.fillStyle = lim.percentual >= 100 ? '#e2504c' : lim.percentual >= 80 ? '#f0c533' : '#46c98c';
      g.fillRect(26, 114, ((w - 52) * Math.min(100, lim.percentual)) / 100, 14);
      const maior = Math.max(1, ...lim.agentes.map((a) => a.tokens));
      g.font = '600 26px system-ui';
      if (!lim.agentes.length) { g.fillStyle = '#8393b8'; g.fillText('Nenhum uso hoje.', 26, 180); }
      lim.agentes.slice(0, 6).forEach((a, i) => {
        const y = 170 + i * 38;
        g.fillStyle = '#dbe4f3';
        g.textAlign = 'left';
        g.fillText(nomeDe(a.nome), 26, y, 260);
        g.fillStyle = '#3b9be0';
        g.fillRect(300, y - 20, ((w - 430) * a.tokens) / maior, 22);
        g.fillStyle = '#dbe4f3';
        g.textAlign = 'right';
        g.fillText(numero(a.tokens), w - 26, y);
      });
    });
    material.needsUpdate = true;
  }

  /** Mural do hall: as últimas entregas. */
  muralDeTarefas({ total, versao, recentes }) {
    if (versao === this.versaoMural) return;
    this.versaoMural = versao;
    const material = this.paredeMural.material;
    material.map?.dispose();
    material.map = texturaTexto(700, 412, (g, w, h) => {
      g.fillStyle = '#8a5a32';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#c9975f';
      g.fillRect(12, 12, w - 24, h - 24);
      g.fillStyle = '#1b2440';
      g.font = '900 44px system-ui';
      g.fillText('MURAL DE TAREFAS', 28, 62);
      g.textAlign = 'right';
      g.font = '800 30px system-ui';
      g.fillText(`${total}`, w - 28, 60);
      g.textAlign = 'left';
      const cores = { concluida: '#2f9e6a', reprovada: '#d9702a', aprovacao: '#d4a017', erro: '#d8403c' };
      if (!recentes.length) {
        g.font = '600 30px system-ui';
        g.fillText('Nada entregue ainda.', 28, 130);
        return;
      }
      recentes.slice(0, 3).forEach((r, i) => {
        const y = 84 + i * 104;
        g.fillStyle = '#fffdf4';
        g.fillRect(28, y, w - 56, 94);
        g.fillStyle = cores[r.status];
        g.fillRect(28, y, 18, 94);
        g.fillStyle = '#1b2440';
        g.font = '800 36px system-ui';
        quebrar(g, r.titulo, 60, y + 42, w - 100, 40, 1);
        g.fillStyle = cores[r.status];
        g.font = '800 28px system-ui';
        g.fillText(`${STATUS[r.status]} · ${r.nome}`, 60, y + 80, w - 100);
      });
    });
    material.needsUpdate = true;
  }
}

export { duracao, cartaz };
