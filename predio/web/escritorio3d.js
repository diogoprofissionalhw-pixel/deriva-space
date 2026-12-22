// O escritório num andar só, visto de cima: alas de Marketing e de QA, o orquestrador no centro,
// o seu escritório, o hall com os quadros e a sala de reunião.
import * as THREE from 'three';
import { Construtor, mat, liso, quebrar, texturaTexto, CILINDRO, ESFERA } from './kit.js';
import { Pessoa } from './pessoa.js';
import { STATUS, nomeDe, duracao } from './textos.js';
import { SALAS, DONO, HALL, REUNIAO, CORREDOR, PISO, PAREDE, PORTA, CORES, ESTADO_COR, portaDe } from './planta.js';
import { Grade } from './nav.js';
import { decorar, mesa, cadeira, planta, sofa, local, cartaz, MATERIAIS as M } from './decoracao.js';

const v = (x, y, z) => new THREE.Vector3(x, y, z);
const cor = (s) => new THREE.Color(s).getHex();

/** Paredes como segmentos: junta os que se sobrepõem e abre os vãos das portas. */
function paredes() {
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
  for (const s of [...SALAS, DONO, REUNIAO]) {
    caixa(s);
    const p = s === DONO || s === REUNIAO ? { x: s.portaX, z: s.z0 } : portaDe(s);
    por(vaos, 'h', p.z, p.x - PORTA / 2, p.x + PORTA / 2);
    portas.push({ ...p, sala: s });
  }
  caixa(HALL);
  por(vaos, 'h', HALL.z0, HALL.x0 + 0.1, HALL.x1 - 0.1);
  por(vaos, 'h', HALL.z1, -1.1, 1.1);
  por(segs, 'v', CORREDOR.x0, CORREDOR.z0, CORREDOR.z1);
  por(segs, 'v', CORREDOR.x1, CORREDOR.z0, CORREDOR.z1);
  const saida = [];
  for (const [k, lista] of segs) {
    const [eixo, fixo] = [k[0], Number(k.slice(2))];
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

function textoPlaca(nome, faixa) {
  return new THREE.MeshBasicMaterial({
    map: texturaTexto(512, 112, (g, w, h) => {
      g.fillStyle = faixa;
      g.beginPath(); g.roundRect(0, 0, w, h, 18); g.fill();
      g.fillStyle = '#fff';
      g.font = '800 50px system-ui';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(nome, w / 2, h / 2 + 3, w - 28);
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

function pisoMadeira() {
  const t = texturaTexto(512, 512, (g, w, h) => {
    g.fillStyle = '#d6c29c';
    g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 32) {
      for (let x = ((y / 32) % 2) * 96; x < w + 192; x += 192) {
        g.fillStyle = `hsl(36, ${30 + ((x * 7 + y) % 9)}%, ${70 + ((x * 3 + y * 5) % 7)}%)`;
        g.fillRect(x - 192, y, 190, 30);
      }
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function carpete(base) {
  const t = texturaTexto(128, 128, (g, w, h) => {
    g.fillStyle = base;
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 900; i++) {
      g.fillStyle = `rgba(${i % 2 ? '255,255,255' : '0,0,0'},0.035)`;
      g.fillRect((i * 37) % w, (i * 71) % h, 2, 2);
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(4, 4);
  return t;
}

export class Predio {
  constructor(cena) {
    this.cena = cena;
    this.grupo = new THREE.Group();
    cena.add(this.grupo);
    this.grade = new Grade();
    this.telas = new Map();
    this.pessoas = new Map();
    this.lugares = new Map();
    this.salas = new Map();
    this.envelopes = [];
    this.interativos = [];
    this.lugaresLivres = [];
    const c = new Construtor();
    this.montarPiso(c);
    const { segmentos, portas } = paredes();
    this.montarParedes(c, segmentos, portas);
    for (const s of SALAS) this.montarSala(c, s);
    this.montarDono(c);
    this.montarHall(c);
    this.montarReuniao(c);
    c.fechar(this.grupo);
  }

  solido(x0, x1, z0, z1) { this.grade.bloquear(x0, x1, z0, z1); }

  /** Placa com o nome deitada no chão, do lado de fora da porta. */
  capacho(nome, faixa, p) {
    const placa = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.56), textoPlaca(nome, faixa));
    placa.rotation.x = -Math.PI / 2;
    placa.position.set(p.x, 0.015, p.z < 0 ? p.z + 0.42 : p.z - 0.42);
    placa.receiveShadow = false;
    this.grupo.add(placa);
  }

  montarPiso(c) {
    const chao = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), mat(0x2b3350));
    chao.rotation.x = -Math.PI / 2;
    chao.position.y = -0.06;
    chao.receiveShadow = true;
    this.grupo.add(chao);
    const largura = PISO.x1 - PISO.x0;
    const fundo = PISO.z1 - PISO.z0;
    c.caixa([largura + 0.6, 0.24, fundo + 0.6], [(PISO.x0 + PISO.x1) / 2, -0.12, (PISO.z0 + PISO.z1) / 2], mat(0x6b5a3a));
    // corredor em tábuas
    const madeira = pisoMadeira();
    madeira.repeat.set((CORREDOR.x1 - CORREDOR.x0) / 6, (CORREDOR.z1 - CORREDOR.z0) / 6);
    const corredor = new THREE.Mesh(new THREE.PlaneGeometry(CORREDOR.x1 - CORREDOR.x0, CORREDOR.z1 - CORREDOR.z0), new THREE.MeshStandardMaterial({ map: madeira, roughness: 0.6 }));
    corredor.rotation.x = -Math.PI / 2;
    corredor.position.set(0, 0.005, 0);
    corredor.receiveShadow = true;
    this.grupo.add(corredor);
    // calçada externa clara
    c.caixa([largura, 0.01, fundo], [(PISO.x0 + PISO.x1) / 2, 0.001, (PISO.z0 + PISO.z1) / 2], mat(0xcbbf9f));
    // nomes das alas no chão do corredor
    for (const [texto, x, cor2] of [['ALA DE MARKETING', -21, CORES.marketing.faixa], ['ALA DE QA', 18, CORES.qa.faixa]]) {
      const placa = new THREE.Mesh(new THREE.PlaneGeometry(10, 1.25), new THREE.MeshBasicMaterial({
        transparent: true, depthWrite: false, toneMapped: false,
        map: texturaTexto(960, 128, (g, w, h) => {
          g.fillStyle = cor2;
          g.globalAlpha = 0.85;
          g.font = '900 96px system-ui';
          g.textAlign = 'center';
          g.textBaseline = 'middle';
          g.fillText(texto, w / 2, h / 2 + 4);
        }),
      }));
      placa.rotation.x = -Math.PI / 2;
      placa.position.set(x, 0.012, 0);
      this.grupo.add(placa);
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
    // batentes das portas, um pouco acima da parede
    for (const { x, z } of portas) {
      for (const dx of [-PORTA / 2, PORTA / 2]) c.caixa([0.14, altura + 0.22, 0.26], [x + dx, (altura + 0.22) / 2, z], topo);
    }
  }

  montarSala(c, s) {
    const cores = CORES[s.area];
    const cx = (s.x0 + s.x1) / 2;
    const orq = s.id === 'orquestrador';
    const piso = new THREE.Mesh(new THREE.PlaneGeometry(s.x1 - s.x0 - 0.16, s.z1 - s.z0 - 0.16), new THREE.MeshStandardMaterial({ map: carpete(cores.piso), roughness: 0.95 }));
    piso.rotation.x = -Math.PI / 2;
    piso.position.set(cx, 0.008, (s.z0 + s.z1) / 2);
    piso.receiveShadow = true;
    this.grupo.add(piso);
    // faixa de estado junto às paredes: dá para ver de longe quem trabalha, espera ou errou
    const borda = new THREE.MeshBasicMaterial({ color: cor(ESTADO_COR.parado), toneMapped: false });
    const b = 0.16;
    const w = s.x1 - s.x0 - 0.2;
    const d = s.z1 - s.z0 - 0.2;
    const zc = (s.z0 + s.z1) / 2;
    for (const [t, p] of [
      [[w, 0.02, b], [cx, 0.02, s.z0 + 0.1 + b / 2]], [[w, 0.02, b], [cx, 0.02, s.z1 - 0.1 - b / 2]],
      [[b, 0.02, d], [s.x0 + 0.1 + b / 2, 0.02, zc]], [[b, 0.02, d], [s.x1 - 0.1 - b / 2, 0.02, zc]],
    ]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(...t), borda);
      m.position.set(...p);
      this.grupo.add(m);
    }
    // móveis: mesa encostada na parede do fundo; a pessoa senta de costas para a câmera
    const sul = s.porta === 'sul';
    const mx = orq ? cx : sul ? cx : cx + 0.9;
    const mz = s.z0 + (orq ? 1.6 : 1.3);
    mesa(c, mx, mz, orq ? 3 : 2, orq ? M.madeiraEscura : M.madeira);
    cadeira(c, mx, mz + 0.95, 0, orq ? mat(0x8a5a32) : M.estofado);
    this.solido(mx - (orq ? 1.5 : 1), mx + (orq ? 1.5 : 1), mz - 0.4, mz + 0.4);
    decorar(s.id, { c, sala: s, mesa: [mx, mz], solido: (...r) => this.solido(...r) });

    // monitor com o estado e a tarefa
    const tela = new THREE.Mesh(new THREE.PlaneGeometry(0.88, 0.52), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }));
    tela.position.set(mx, 0.78 + 0.47, mz - 0.195);
    tela.userData.id = s.id;
    this.grupo.add(tela);
    const vaga = { malha: tela, chave: null };
    this.desenhar(vaga, { estado: 'parado' });

    // porta: o nome num capacho no corredor (lê-se de cima) e a lâmpada de estado em cima da parede
    const p = portaDe(s);
    this.capacho(nomeDe(s.id), cores.faixa, p);
    const luz = new THREE.Mesh(ESFERA, new THREE.MeshBasicMaterial({ color: cor(ESTADO_COR.parado), toneMapped: false }));
    luz.scale.setScalar(0.16);
    luz.position.set(p.x + PORTA / 2 + 0.4, PAREDE.altura + 0.2, p.z);
    const brilho = new THREE.Sprite(new THREE.SpriteMaterial({ map: halo, color: cor(ESTADO_COR.parado), depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
    brilho.position.copy(luz.position);
    brilho.scale.setScalar(0.9);
    this.grupo.add(luz, brilho);

    const idle = sul ? v(s.x1 - 1.5, 0, s.z0 + 3.6) : v(cx + 0.3, 0, s.z0 + 4.4);
    this.salas.set(s.id, {
      sala: s, borda, luz, brilho, tela: vaga, estado: 'parado',
      lugar: {
        mesa: v(mx, 0, mz + 0.95), frenteMesa: Math.PI,
        cafe: orq ? v(s.x1 - 1.4, 0, s.z0 + 4) : idle,
        aprovacao: sul ? v(p.x - 1.1, 0, s.z1 - 0.8) : v(p.x + 0.1, 0, s.z0 + 1.2),
        porta: v(p.x, 0, sul ? p.z + 0.9 : p.z - 0.9),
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
      this.grupo.add(this.paredeBugs);
    }
  }

  montarDono(c) {
    const s = DONO;
    const cx = (s.x0 + s.x1) / 2;
    const piso = new THREE.Mesh(new THREE.PlaneGeometry(s.x1 - s.x0 - 0.16, s.z1 - s.z0 - 0.16), new THREE.MeshStandardMaterial({ map: carpete(CORES.dono.piso), roughness: 0.95 }));
    piso.rotation.x = -Math.PI / 2;
    piso.position.set(cx, 0.008, (s.z0 + s.z1) / 2);
    piso.receiveShadow = true;
    this.grupo.add(piso);
    // minha mesa: maior, de frente para a porta
    const [mx, mz] = [cx + 0.2, 5.6];
    const p = local(c, mx, mz);
    p.caixa([2.8, 0.07, 1.1], [0, 0.76, 0], M.madeiraEscura);
    for (const dx of [-1.32, 1.32]) p.caixa([0.1, 0.74, 1], [dx, 0.37, 0], mat(0x4a3220));
    p.caixa([2.6, 0.5, 0.05], [0, 0.48, -0.5], mat(0x4a3220));
    p.caixa([0.94, 0.58, 0.04], [-0.4, 1.25, -0.32], M.preto);
    p.caixa([0.05, 0.2, 0.05], [-0.4, 0.88, -0.3], M.metal);
    p.caixa([0.5, 0.02, 0.16], [-0.4, 0.8, 0.15], M.preto);
    cadeira(c, mx - 0.4, mz + 1.05, 0, mat(0x2f7a46));
    this.solido(mx - 1.4, mx + 1.4, mz - 0.55, mz + 0.55);
    const tela = new THREE.Mesh(new THREE.PlaneGeometry(0.88, 0.52), new THREE.MeshBasicMaterial({ toneMapped: false, map: texturaTexto(384, 228, (g, w, h) => {
      g.fillStyle = '#12351f'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#c9f7de'; g.font = '800 40px system-ui'; g.textAlign = 'center';
      g.fillText('MINHA MESA', w / 2, h / 2 + 14);
    }) }));
    tela.position.set(mx - 0.4, 1.25, mz - 0.295);
    this.grupo.add(tela);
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
    this.grupo.add(this.pilha, this.lampada, this.halo);
    planta(c, s.x0 + 0.5, s.z1 - 0.5, 1.3);
    planta(c, s.x1 - 0.5, s.z1 - 0.5, 1.1);
    sofa(c, s.x0 + 0.6, 8.3, Math.PI / 2, 1.6, mat(0x2f7a46));
    this.solido(s.x0 + 0.15, s.x0 + 1.05, 7.4, 9.2);
    this.capacho('Meu escritório', CORES.dono.faixa, { x: s.portaX, z: s.z0 });
    this.mesaDono = { ponto: v(mx - 0.4, 0, mz + 1.05), olhar: Math.PI };

    // interruptor na parede do fundo, virado para a sala
    const [ix, iz] = [s.x1 - 1.25, s.z0 + 0.25];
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
    this.grupo.add(placaInt);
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
    this.grupo.add(this.alavanca, this.luzCentral, this.botaoSom);
    this.solido(ix - 0.75, ix + 0.75, iz - 0.1, iz + 0.15);

    this.interativo('mesa', 'Minha mesa', [this.pilha, tela], v(mx - 0.4, 0, mz + 1.1), Math.PI, [mx - 1.4, mx + 1.4, 0, 1.6, mz - 0.55, mz + 0.55]);
    this.interativo('interruptor', 'Interruptor da central', [this.alavanca, this.botaoSom, placaInt], v(ix, 0, iz + 0.9), Math.PI, [ix - 0.8, ix + 0.8, 0.6, 2.1, iz - 0.1, iz + 0.25]);
  }

  montarHall(c) {
    const s = HALL;
    const piso = new THREE.Mesh(new THREE.PlaneGeometry(s.x1 - s.x0 - 0.16, s.z1 - s.z0 - 0.16), new THREE.MeshStandardMaterial({ color: cor(CORES.hall.piso), roughness: 0.4, metalness: 0.05 }));
    piso.rotation.x = -Math.PI / 2;
    piso.position.set(0, 0.008, (s.z0 + s.z1) / 2);
    piso.receiveShadow = true;
    this.grupo.add(piso);
    // quadros em pé: estatísticas à esquerda, tokens à direita, mural no meio
    const totem = (x, z, giro, w, h) => {
      const p = local(c, x, z, giro);
      p.caixa([w + 0.12, h + 0.12, 0.08], [0, 0.55 + h / 2, 0], M.preto);
      for (const dx of [-w / 2 + 0.1, w / 2 - 0.1]) p.caixa([0.07, 0.6, 0.07], [dx, 0.3, -0.02], M.metal);
      p.caixa([w, 0.05, 0.5], [0, 0.02, 0], M.metal);
      const tela = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ toneMapped: false }));
      tela.position.set(x + Math.sin(giro) * 0.045, 0.55 + h / 2, z + Math.cos(giro) * 0.045);
      tela.rotation.y = giro;
      this.grupo.add(tela);
      return tela;
    };
    this.painelDia = totem(-1.85, 4.6, 0.5, 2.1, 1.4);
    this.painelTokens = totem(1.85, 4.6, -0.5, 2.1, 1.4);
    this.paredeMural = totem(0, 8.4, 0, 2.8, 1.65);
    this.solido(-2.8, -0.95, 4.0, 5.2);
    this.solido(0.95, 2.8, 4.0, 5.2);
    this.solido(-1.5, 1.5, 8.2, 8.6);
    this.interativo('estatisticas', 'Quadro de estatísticas', [this.painelDia], v(-1.3, 0, 6.0), Math.PI + 0.5);
    this.interativo('tokens', 'Quadro de tokens por agente', [this.painelTokens], v(1.3, 0, 6.0), Math.PI - 0.5);
    const nome = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.56), textoPlaca('Hall', CORES.hall.faixa));
    nome.rotation.x = -Math.PI / 2;
    nome.position.set(0, 0.015, 13.4);
    this.grupo.add(nome);
    this.interativo('mural', 'Mural de tarefas feitas', [this.paredeMural], v(0, 0, 9.6), Math.PI);
    // sofás dos visitantes, perto da entrada
    sofa(c, -2.2, 12.2, Math.PI / 2, 1.8);
    sofa(c, 2.2, 12.2, -Math.PI / 2, 1.8);
    this.solido(-2.95, -1.75, 11.2, 13.2);
    this.solido(1.75, 2.95, 11.2, 13.2);
    local(c, 0, 12.2).cil([0.45, 0.4, 0.45], [0, 0.2, 0], M.madeira);
    this.solido(-0.5, 0.5, 11.7, 12.7);
    planta(c, -2.5, 2.6, 1.4);
    planta(c, 2.5, 2.6, 1.4);
    for (let i = 0; i < 6; i++) this.lugaresLivres.push(v(i % 2 ? 1.5 : -1.5, 0, 11.6 + Math.floor(i / 2) * 0.6));
    this.giroVisitante = (i) => (i % 2 ? -Math.PI / 2 : Math.PI / 2);
  }

  montarReuniao(c) {
    const s = REUNIAO;
    const cx = (s.x0 + s.x1) / 2;
    const piso = new THREE.Mesh(new THREE.PlaneGeometry(s.x1 - s.x0 - 0.16, s.z1 - s.z0 - 0.16), new THREE.MeshStandardMaterial({ map: carpete(CORES.reuniao.piso), roughness: 0.95 }));
    piso.rotation.x = -Math.PI / 2;
    piso.position.set(cx, 0.008, (s.z0 + s.z1) / 2);
    piso.receiveShadow = true;
    this.grupo.add(piso);
    const p = local(c, cx, 8.7);
    p.caixa([1.4, 0.08, 8.6], [0, 0.75, 0], M.madeiraEscura);
    for (const dz of [-3.6, 0, 3.6]) p.caixa([0.5, 0.72, 0.5], [0, 0.36, dz], mat(0x4a3220));
    this.solido(cx - 0.7, cx + 0.7, 4.4, 13);
    this.assentos = [{ ponto: v(cx, 0, 13.55), frente: Math.PI }];
    cadeira(c, cx, 13.55, Math.PI, mat(0xc99a1e));
    for (let i = 0; i < 9; i++) {
      const z = 4.9 + i * 0.95;
      cadeira(c, cx - 1.25, z, Math.PI / 2);
      cadeira(c, cx + 1.25, z, -Math.PI / 2);
      this.assentos.push({ ponto: v(cx - 1.25, 0, z), frente: Math.PI / 2, coluna: i, lado: 0 });
      this.assentos.push({ ponto: v(cx + 1.25, 0, z), frente: -Math.PI / 2, coluna: i, lado: 1 });
    }
    this.capacho('Sala de reunião', CORES.reuniao.faixa, { x: s.portaX + 0.5, z: s.z0 });
    // botão de reunião na cabeceira
    const pedestal = local(c, cx + 2.2, 3.0);
    pedestal.cil([0.18, 1, 0.18], [0, 0.5, 0], M.metal);
    this.botaoReuniao = new THREE.Mesh(CILINDRO, new THREE.MeshStandardMaterial({ color: 0xc4692a, emissive: 0x401a00 }));
    this.botaoReuniao.scale.set(0.22, 0.12, 0.22);
    this.botaoReuniao.position.set(cx + 2.2, 1.06, 3.0);
    this.grupo.add(this.botaoReuniao);
    this.solido(cx + 1.95, cx + 2.45, 2.75, 3.25);
    this.interativo('reuniao', 'Sala de reunião', [this.botaoReuniao], v(cx + 1.4, 0, 3.4), -Math.PI / 2, [cx - 0.7, cx + 0.7, 0, 0.85, 4.4, 13]);
    this.salaReuniao = { centro: v(cx, 0, 8.4) };
  }

  /**
   * Algo do cenário que abre uma janela. `ponto` é onde a pessoa para. `area` [x0, x1, y0, y1, z0, z1]
   * vira uma caixa invisível que aceita o clique (a mesa inteira, não só a tela).
   */
  interativo(id, nome, malhas, ponto, olhar, area) {
    const todas = [...malhas];
    if (area) {
      const [x0, x1, y0, y1, z0, z1] = area;
      const caixa = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), new THREE.MeshBasicMaterial({ visible: false }));
      caixa.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
      this.grupo.add(caixa);
      todas.unshift(caixa);
    }
    for (const m of todas) m.traverse((o) => { o.userData.interativo = id; });
    this.interativos.push({ id, nome, malhas: todas, ponto, olhar });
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

  /** Cor da faixa e da lâmpada de cada sala. */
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
    }
    s.brilho.visible = estado !== 'parado';
    s.brilho.scale.setScalar(alerta ? 1.1 + Math.sin(t * 6) * 0.35 : 0.9);
    if (alerta) s.borda.color.setHex(cor(ESTADO_COR[estado])).multiplyScalar(0.75 + Math.sin(t * 6) * 0.25);
  }

  /** Cria a pessoa. Agentes vão para a própria sala; os outros, para os sofás do hall. */
  adicionar(id, area, indice) {
    const sala = this.salas.get(id);
    let lugar;
    if (sala) lugar = sala.lugar;
    else {
      const ponto = this.lugaresLivres[indice % this.lugaresLivres.length];
      lugar = { mesa: ponto, cafe: ponto, aprovacao: ponto, porta: ponto, frenteMesa: this.giroVisitante(indice), visitante: true };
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

  /** Caminho a pé, desviando de paredes e móveis. */
  rota(de, ate) {
    if (de.distanceTo(ate) < 0.05) return [ate.clone()];
    return this.grade.caminho(de, ate);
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
    this.envelopes.push({ envelope, de: v(a.x, 2.2, a.z), para: v(b.x, 2.2, b.z), t: 0 });
  }

  moverEnvelopes(dt) {
    this.envelopes = this.envelopes.filter((e) => {
      e.t = Math.min(e.t + dt / 2.5, 1);
      e.envelope.position.lerpVectors(e.de, e.para, e.t);
      e.envelope.position.y += Math.sin(e.t * Math.PI) * Math.min(8, e.de.distanceTo(e.para) * 0.3);
      e.envelope.rotation.y = e.t * Math.PI * 2;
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
