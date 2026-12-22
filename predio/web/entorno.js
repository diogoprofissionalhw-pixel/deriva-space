// Em volta do prédio: céu com nuvens, morros ao longe, grama, calçadas, a praça e o caminho até a
// entrada, a rua, árvores, arbustos, canteiros, postes, bancos e a placa. Leve: árvores e arbustos são
// instanciados, o resto é juntado por material, e as texturas são pequenas e repetidas.
import * as THREE from 'three';
import { Construtor, mat, texturaTexto, CILINDRO, CAIXA } from './kit.js';
import { NIVEL } from './fora.js';
import { PISO } from './planta.js';

export const CEU = { zenite: new THREE.Color(0x4f8fdc), horizonte: new THREE.Color(0xdcebf4), chao: new THREE.Color(0x9fb48a) };

function repetida(w, h, desenhar, repetir) {
  const t = texturaTexto(w, h, desenhar);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(...repetir);
  return t;
}

/** Ruído suave e barato (para manchas na grama e os morros). */
function ruido(x, z) {
  return Math.sin(x * 0.045 + Math.sin(z * 0.03) * 2) * 0.5 + Math.sin(z * 0.052 + x * 0.018) * 0.35 + Math.sin((x + z) * 0.11) * 0.15;
}

/** Sorteio repetível, para as árvores ficarem sempre no mesmo lugar. */
function sorteio(semente) {
  let s = semente >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

function materialCeu() {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { zenite: { value: CEU.zenite }, horizonte: { value: CEU.horizonte }, chao: { value: CEU.chao } },
    vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform vec3 zenite; uniform vec3 horizonte; uniform vec3 chao; varying vec3 vDir;
      void main(){
        float y = vDir.y;
        vec3 c = y > 0.0 ? mix(horizonte, zenite, pow(clamp(y, 0.0, 1.0), 0.55)) : mix(horizonte, chao, clamp(-y * 6.0, 0.0, 1.0));
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  });
}

/** Céu para o reflexo dos vidros e a luz ambiente (um mapa de ambiente feito uma vez). */
export function ambiente(renderer) {
  const cena = new THREE.Scene();
  cena.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), materialCeu()));
  const sol = new THREE.Mesh(new THREE.SphereGeometry(3, 12, 8), new THREE.MeshBasicMaterial({ color: 0xfff6e0 }));
  sol.position.set(-22, 32, 26);
  cena.add(sol);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const mapa = pmrem.fromScene(cena, 0.02).texture;
  pmrem.dispose();
  return mapa;
}

function textoNuvem() {
  return texturaTexto(256, 128, (g, w, h) => {
    for (let i = 0; i < 26; i++) {
      const x = w * (0.18 + ((i * 0.37) % 0.64));
      const y = h * (0.55 + Math.sin(i * 1.7) * 0.12);
      const r = 18 + ((i * 13) % 26);
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, 'rgba(255,255,255,0.55)');
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr;
      g.fillRect(x - r, y - r, r * 2, r * 2);
    }
  });
}

/** Árvores e arbustos instanciados: cada parte é uma malha com cor por instância. */
class Bosque {
  constructor() { this.partes = new Map(); }
  add(nome, geometria, material, matriz, cor) {
    if (!this.partes.has(nome)) this.partes.set(nome, { geometria, material, matrizes: [], cores: [] });
    const p = this.partes.get(nome);
    p.matrizes.push(matriz);
    p.cores.push(cor);
  }
  fechar(grupo) {
    for (const { geometria, material, matrizes, cores } of this.partes.values()) {
      const m = new THREE.InstancedMesh(geometria, material, matrizes.length);
      matrizes.forEach((x, i) => { m.setMatrixAt(i, x); m.setColorAt(i, cores[i]); });
      m.castShadow = true;
      m.receiveShadow = true;
      grupo.add(m);
    }
  }
}

const Q = new THREE.Quaternion();
const E = new THREE.Euler();
const matriz = (x, y, z, sx, sy, sz, giro = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), Q.setFromEuler(E.set(0, giro, 0)).clone(), new THREE.Vector3(sx, sy, sz));

export function montarEntorno(cena) {
  const grupo = new THREE.Group();
  cena.add(grupo);
  const r = sorteio(4471);
  const c = new Construtor();

  // céu e nuvens
  grupo.add(new THREE.Mesh(new THREE.SphereGeometry(480, 32, 16), materialCeu()));
  const nuvem = textoNuvem();
  const nuvens = [];
  for (let i = 0; i < 14; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: nuvem, fog: false, depthWrite: false, opacity: 0.75 + r() * 0.25 }));
    const a = (i / 14) * Math.PI * 2 + r() * 0.3;
    const d = 260 + r() * 150;
    s.position.set(Math.cos(a) * d, 70 + r() * 90, Math.sin(a) * d);
    s.scale.set(110 + r() * 90, 45 + r() * 25, 1);
    s.userData.a = a;
    s.userData.d = d;
    nuvens.push(s);
    grupo.add(s);
  }

  // morros ao longe (um anel com o contorno ondulado, apagado pela névoa)
  const morros = new THREE.CylinderGeometry(300, 300, 1, 160, 6, true);
  const pos = morros.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const a = Math.atan2(z, x);
    const alto = 18 + Math.sin(a * 5) * 9 + Math.sin(a * 13 + 1) * 5 + Math.sin(a * 29) * 2;
    pos.setY(i, pos.getY(i) > 0 ? alto : -4);
  }
  morros.computeVertexNormals();
  const serra = new THREE.Mesh(morros, new THREE.MeshLambertMaterial({ color: 0x6f9672, side: THREE.BackSide }));
  serra.position.y = NIVEL;
  grupo.add(serra);

  // grama: manchas grandes por vértice e um detalhe repetido
  const gramado = new THREE.PlaneGeometry(760, 760, 96, 96);
  gramado.rotateX(-Math.PI / 2);
  const cores = [];
  const tom = new THREE.Color();
  const gp = gramado.attributes.position;
  for (let i = 0; i < gp.count; i++) {
    const n = ruido(gp.getX(i), gp.getZ(i));
    tom.setHSL(0.27 + n * 0.025, 0.44 + n * 0.08, 0.2 + n * 0.04);
    cores.push(tom.r, tom.g, tom.b);
  }
  gramado.setAttribute('color', new THREE.Float32BufferAttribute(cores, 3));
  const grama = new THREE.Mesh(gramado, new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 0.95,
    map: repetida(256, 256, (g, w, h) => {
      g.fillStyle = '#c9d9b8'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 5200; i++) {
        const l = 62 + ((i * 29) % 30);
        g.strokeStyle = `hsl(${88 + (i % 18)}, 38%, ${l}%)`;
        g.lineWidth = 1;
        const x = (i * 97.13) % w;
        const y = (i * 61.7) % h;
        g.beginPath(); g.moveTo(x, y); g.lineTo(x + ((i % 5) - 2) * 0.7, y - 3 - (i % 4)); g.stroke();
      }
    }, [190, 190]),
  }));
  grama.position.y = NIVEL - 0.02;
  grama.receiveShadow = true;
  grupo.add(grama);

  // calçadas: piso intertravado em volta do prédio e na praça; concreto na rua
  const paver = new THREE.MeshStandardMaterial({ roughness: 0.9, map: repetida(256, 256, (g, w, h) => {
    g.fillStyle = '#b9b2a6'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 32) for (let x = (y / 32) % 2 ? -32 : 0; x < w; x += 64) {
      const l = 72 + (((x * 7 + y * 3) >> 3) % 8);
      g.fillStyle = `hsl(32, 10%, ${l}%)`;
      g.fillRect(x + 1, y + 1, 62, 30);
    }
  }, [1, 1]) });
  const concreto = new THREE.MeshStandardMaterial({ roughness: 0.92, map: repetida(256, 256, (g, w, h) => {
    g.fillStyle = '#c8c4bb'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 1800; i++) { g.fillStyle = `rgba(0,0,0,${0.02 + (i % 4) * 0.01})`; g.fillRect((i * 37) % w, (i * 91) % h, 2, 2); }
    g.strokeStyle = '#a9a59c'; g.lineWidth = 3; g.strokeRect(0, 0, w, h);
  }, [1, 1]) });
  const asfalto = new THREE.MeshStandardMaterial({ roughness: 0.95, map: repetida(256, 256, (g, w, h) => {
    g.fillStyle = '#4a4d52'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 4200; i++) { g.fillStyle = `rgba(${i % 2 ? 255 : 0},${i % 2 ? 255 : 0},${i % 2 ? 255 : 0},0.05)`; g.fillRect((i * 53) % w, (i * 29) % h, 2, 2); }
  }, [1, 1]) });
  const chao = (x0, x1, z0, z1, material, y, escala = 4) => {
    const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0);
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (x0 + uv.getX(i) * (x1 - x0)) / escala, (z0 + uv.getY(i) * (z1 - z0)) / escala);
    g.rotateX(-Math.PI / 2);
    g.translate((x0 + x1) / 2, NIVEL + y, (z0 + z1) / 2);
    c.addMatriz(g, new THREE.Matrix4(), material);
    g.dispose();
  };
  const ZF = PISO.z1; // fachada da frente
  chao(-15.5, 15.5, -12, 12, paver, 0.01, 3); // em volta do prédio
  chao(-8, 8, 12, 17, paver, 0.012, 3); // praça
  chao(-1.7, 1.7, 17, 31, paver, 0.011, 3); // caminho
  chao(-140, 140, 31, 33.5, concreto, 0.02, 2.5); // calçada da rua
  chao(-140, 140, 33.5, 42, asfalto, 0.005, 6); // rua
  chao(-140, 140, 42, 44.5, concreto, 0.02, 2.5); // calçada do outro lado
  // meio-fio e faixa tracejada
  const guia = mat(0xd9d5cc, { roughness: 0.85 });
  for (const z of [33.5, 42]) c.caixa([280, 0.16, 0.22], [0, NIVEL + 0.06, z], guia);
  const tinta = mat(0xf2efe4, { roughness: 0.7 });
  for (let x = -138; x < 140; x += 6) c.caixa([3, 0.012, 0.16], [x, NIVEL + 0.012, 37.75], tinta);
  // faixa de pedestres na frente do caminho
  for (let k = 0; k < 6; k++) c.caixa([0.5, 0.012, 8.2], [-2.75 + k * 1.1, NIVEL + 0.013, 37.75], tinta);
  // bordas de concreto do gramado em volta da praça e do caminho
  const borda = mat(0xa39d92, { roughness: 0.9 });
  for (const [w, d, x, z] of [[31.2, 0.18, 0, -12.05], [0.18, 24.2, -15.55, 0], [0.18, 24.2, 15.55, 0], [7.6, 0.18, -11.8, 12.05], [7.6, 0.18, 11.8, 12.05], [0.18, 5, -8.05, 14.5], [0.18, 5, 8.05, 14.5], [6.4, 0.18, -4.85, 17.05], [6.4, 0.18, 4.85, 17.05], [0.18, 14, -1.75, 24], [0.18, 14, 1.75, 24]]) {
    c.caixa([w, 0.1, d], [x, NIVEL + 0.04, z], borda);
  }

  // canteiros na fachada: muretas de concreto com arbustos e flores
  const canteiro = mat(0xc3bcb0, { roughness: 0.85 });
  const terra = mat(0x5b4636, { roughness: 1 });
  const bosque = new Bosque();
  const folha = new THREE.MeshStandardMaterial({ roughness: 0.85, flatShading: true });
  const tronco = new THREE.MeshStandardMaterial({ roughness: 0.95 });
  const copa = new THREE.IcosahedronGeometry(1, 1);
  const cone = new THREE.ConeGeometry(1, 1, 8);
  const cilindro = new THREE.CylinderGeometry(0.6, 1, 1, 7);
  const flor = new THREE.IcosahedronGeometry(1, 0);
  const verde = (h, s, l) => new THREE.Color().setHSL(h, s, l);
  const arbusto = (x, z, t) => {
    bosque.add('arbusto', copa, folha, matriz(x, NIVEL + t * 0.55, z, t, t * 0.75, t, r() * 6), verde(0.28 + r() * 0.05, 0.45, 0.28 + r() * 0.08));
  };
  for (const lado of [-1, 1]) {
    const x0 = lado * 3.9;
    const x1 = lado * 11.6;
    const xm = (x0 + x1) / 2;
    const w = Math.abs(x1 - x0);
    c.caixa([w, 0.5, 1.3], [xm, NIVEL + 0.25, ZF + 1.2], canteiro);
    c.caixa([w - 0.24, 0.04, 1.06], [xm, NIVEL + 0.48, ZF + 1.2], terra);
    for (let k = 0; k < 9; k++) arbusto(xm - w / 2 + 0.6 + k * ((w - 1.2) / 8), ZF + 1.15 + (r() - 0.5) * 0.2, 0.38 + r() * 0.12);
    for (let k = 0; k < 18; k++) {
      const cor = [0xf2c14e, 0xe2557b, 0xf4f1ea, 0xb07ad8][k % 4];
      bosque.add('flor', flor, folha, matriz(xm - w / 2 + 0.4 + r() * (w - 0.8), NIVEL + 0.62, ZF + 1.2 + (r() - 0.5) * 0.7, 0.09, 0.07, 0.09), new THREE.Color(cor));
    }
  }
  // sebes baixas na praça
  for (const lado of [-1, 1]) {
    for (let k = 0; k < 8; k++) arbusto(lado * 7.4, 12.6 + k * 0.6, 0.42);
  }

  // árvores: copa redonda (folhosas) ou em cone (coníferas)
  const arvore = (x, z, porte, tipo) => {
    const h = porte * (tipo ? 1.25 : 1);
    bosque.add('tronco', cilindro, tronco, matriz(x, NIVEL + h * 0.9, z, 0.16 * porte, h * 1.8, 0.16 * porte), verde(0.07, 0.35, 0.22 + r() * 0.06));
    if (tipo) {
      for (let k = 0; k < 3; k++) {
        bosque.add('cone', cone, folha, matriz(x, NIVEL + h * (1.6 + k * 0.85), z, porte * (1.25 - k * 0.3), h * 1.3, porte * (1.25 - k * 0.3), r() * 6), verde(0.38 + r() * 0.03, 0.42, 0.13 + r() * 0.04));
      }
    } else {
      const tomH = 0.24 + r() * 0.07;
      const tomL = 0.15 + r() * 0.06;
      for (const [dx, dy, dz, s] of [[0, 2.6, 0, 1.25], [0.75, 2.2, 0.3, 0.85], [-0.6, 2.3, -0.4, 0.9], [0.1, 3.3, -0.2, 0.8]]) {
        bosque.add('copa', copa, folha, matriz(x + dx * porte, NIVEL + dy * porte, z + dz * porte, s * porte, s * porte * 0.9, s * porte, r() * 6), verde(tomH + (r() - 0.5) * 0.02, 0.55, tomL + (r() - 0.5) * 0.05));
      }
    }
  };
  // fileira na calçada da rua
  for (let x = -66; x <= 66; x += 11) if (Math.abs(x) > 5) arvore(x + (r() - 0.5) * 1.5, 32.2, 1.1 + r() * 0.25, 0);
  // na praça, dos dois lados
  for (const x of [-11.5, 11.5]) arvore(x, 14.6, 1.25, 0);
  // bosques dos lados e do fundo, longe das calçadas
  const livre = (x, z) => !(x > -17.5 && x < 17.5 && z > -14 && z < 30) && !(z > 29 && z < 46);
  let postas = 0;
  for (let tentativa = 0; postas < 70 && tentativa < 500; tentativa++) {
    const ang = r() * Math.PI * 2;
    const d = 22 + r() * 48;
    const x = Math.cos(ang) * d * 1.25;
    const z = Math.sin(ang) * d - 4;
    if (!livre(x, z) || z > 60) continue;
    arvore(x, z, 0.9 + r() * 0.6, r() < 0.35 ? 1 : 0);
    if (r() < 0.6) arbusto(x + (r() - 0.5) * 4, z + (r() - 0.5) * 4, 0.5 + r() * 0.5);
    postas++;
  }
  // além da rua, mais longe
  for (let x = -120; x <= 120; x += 9 + r() * 6) arvore(x, 50 + r() * 14, 1 + r() * 0.5, r() < 0.4 ? 1 : 0);

  // postes de luz
  const poste = mat(0x2f3540, { roughness: 0.5, metalness: 0.6 });
  const lampada = mat(0xfff1c9, { emissive: 0xffe4a6, emissiveIntensity: 0.6 });
  const postear = (x, z, giro) => {
    c.add(CILINDRO, [0.07, 4.2, 0.07], [x, NIVEL + 2.1, z], poste);
    c.add(CILINDRO, [0.16, 0.25, 0.16], [x, NIVEL + 0.12, z], poste);
    c.add(CAIXA, [0.06, 0.06, 0.9], [x + Math.sin(giro) * 0.4, NIVEL + 4.15, z + Math.cos(giro) * 0.4], poste, [0, giro, 0]);
    c.add(CAIXA, [0.34, 0.1, 0.5], [x + Math.sin(giro) * 0.85, NIVEL + 4.08, z + Math.cos(giro) * 0.85], poste, [0, giro, 0]);
    c.add(CAIXA, [0.28, 0.02, 0.42], [x + Math.sin(giro) * 0.85, NIVEL + 4.02, z + Math.cos(giro) * 0.85], lampada, [0, giro, 0]);
  };
  for (const z of [20, 26]) { postear(-2.4, z, Math.PI / 2); postear(2.4, z, -Math.PI / 2); }
  for (let x = -60; x <= 60; x += 20) postear(x + 5.5, 33.1, Math.PI);

  // bancos na praça
  const madeira = mat(0xa0703f, { roughness: 0.75 });
  for (const [x, giro] of [[-4.6, Math.PI / 2], [4.6, -Math.PI / 2]]) {
    for (const dz of [13.6, 15.6]) {
      const m = new THREE.Matrix4().compose(new THREE.Vector3(x, NIVEL, dz), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, giro, 0)), new THREE.Vector3(1, 1, 1));
      const parte = (t, p) => c.addMatriz(CAIXA, m.clone().multiply(new THREE.Matrix4().compose(new THREE.Vector3(...p), new THREE.Quaternion(), new THREE.Vector3(...t))), madeira);
      parte([1.6, 0.06, 0.45], [0, 0.45, 0]);
      parte([1.6, 0.36, 0.05], [0, 0.72, -0.22]);
      for (const dx of [-0.7, 0.7]) c.addMatriz(CAIXA, m.clone().multiply(new THREE.Matrix4().compose(new THREE.Vector3(dx, 0.22, 0), new THREE.Quaternion(), new THREE.Vector3(0.06, 0.44, 0.45))), poste);
    }
  }
  // lixeiras
  for (const x of [-6.4, 6.4]) c.add(CILINDRO, [0.25, 0.8, 0.25], [x, NIVEL + 0.4, 16.4], poste);

  // placa de pedra no começo do caminho
  const pedra = mat(0x6d685f, { roughness: 0.85 });
  c.caixa([3.2, 1.0, 0.55], [4.4, NIVEL + 0.5, 29.2], pedra);
  c.caixa([3.36, 0.08, 0.7], [4.4, NIVEL + 1.04, 29.2], mat(0x4b473f));
  const placa = new THREE.MeshBasicMaterial({ toneMapped: false, map: texturaTexto(640, 160, (g, w, h) => {
    g.fillStyle = '#3b3832'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#f2ead8'; g.font = '800 52px system-ui'; g.textAlign = 'center';
    g.fillText('PRÉDIO DOS AGENTES', w / 2, 74);
    g.fillStyle = '#f08a2c'; g.font = '700 34px system-ui';
    g.fillText('DERIVA', w / 2, 126);
  }) });
  c.plano(2.9, 0.72, [4.4, NIVEL + 0.52, 29.48], placa);
  for (let k = 0; k < 5; k++) arbusto(2.6 + k * 0.9, 28.4, 0.4);

  c.fechar(grupo);
  bosque.fechar(grupo);
  for (const o of grupo.children) if (o.isMesh && o.material === grama.material) o.castShadow = false;
  grama.castShadow = false;
  serra.castShadow = false;
  return {
    grupo,
    animar(t) {
      for (const s of nuvens) {
        const a = s.userData.a + t * 0.0016;
        s.position.x = Math.cos(a) * s.userData.d;
        s.position.z = Math.sin(a) * s.userData.d;
      }
    },
  };
}
