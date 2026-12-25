import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { criaColisao, type Colisao } from './colisao';
import INFO from './tita.json';

/**
 * O Titã de Alísia: a montanha que dorme (portado do `alisia_tita.js` do pacote do usuário).
 * Dorme disfarçado de morro, com a grama, a pedra e as cachoeiras do planeta; uma explosão
 * o acorda. Tudo em coordenadas do mundo (`lugar` já vem convertido por `AlisiaTita`).
 */
type Vec = { x: number; y: number; z: number };
export type EstadoTita = 'dormindo' | 'acordando' | 'luta' | 'ataque' | 'voltando' | 'morrendo' | 'morto';
export const ESTADOS: EstadoTita[] = ['dormindo', 'acordando', 'luta', 'ataque', 'voltando', 'morrendo', 'morto'];

interface Golpe { t: number; tipo: string; pos: number[]; raio?: number }
interface Clipe { duracao: number; laco: boolean; golpes: Golpe[] }
interface CapsulaInfo { osso: string; a: number[]; b: number[]; ra: number; rb: number }
interface Capsula { osso: string; ra: number; rb: number; a: THREE.Vector3; b: THREE.Vector3; A: THREE.Vector3; B: THREE.Vector3 }
const info = INFO as unknown as { clipes: Record<string, Clipe>; capsulas: CapsulaInfo[]; olhos: number[][]; boca: number[]; agua: [string, number[], number][] };
export const CLIPES = Object.keys(info.clipes);

export type EventoTita =
  | { tipo: 'acorda' | 'dorme' | 'morre'; pos: THREE.Vector3 }
  | { tipo: 'rugido'; pos: THREE.Vector3; raio: number }
  | { tipo: 'tremor'; pos: THREE.Vector3; forca: number }
  | { tipo: 'golpe'; nome: string; pos: THREE.Vector3; raio: number; dano: number; forca: number; arco?: number; altura?: number; frente?: THREE.Vector3 };

export interface OpcoesTita {
  mundo: THREE.Object3D;
  /** Posição do mundo na cena (y para cima), giro e escala. */
  lugar: { pos: THREE.Vector3; giro: number; escala: number };
  piso(x: number, z: number): number;
  evento(e: EventoTita): void;
  vidaMax: number;
}

export type TitaModelo = ReturnType<typeof criaTita>;

export function criaTita(gltf: GLTF, op: OpcoesTita) {
  const { lugar, evento, vidaMax, piso } = op;
  const grupo = new THREE.Group(), modelo = gltf.scene, E = lugar.escala;
  const X = new THREE.Vector3(), Y = new THREE.Vector3(), Q = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), EY = new THREE.Vector3(0, 1, 0);
  const lixo: { dispose(): void }[] = [];
  grupo.name = 'tita';
  grupo.add(modelo);
  modelo.position.copy(lugar.pos);
  modelo.rotation.set(0, lugar.giro, 0);
  modelo.scale.setScalar(E);

  // ── materiais: os do próprio planeta, para o disfarce funcionar
  const M: Record<string, THREE.MeshStandardMaterial> = {};
  op.mundo.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) for (const x of [m.material].flat() as THREE.MeshStandardMaterial[]) M[x.name] ??= x; });
  const U = { uFuria: { value: 0 }, uDano: { value: 0 }, uGrama: { value: M.M_grama?.map ?? null } };
  const olhos: THREE.MeshStandardMaterial[] = [], ossos: Record<string, THREE.Bone> = {}, peles: THREE.SkinnedMesh[] = [];
  const base = M.M_rocha, rocha = base.clone();
  rocha.name = 'M_rocha';
  rocha.vertexColors = true;
  rocha.onBeforeCompile = (s, r) => {
    base.onBeforeCompile(s, r);
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 uv1; varying float vMg;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvMg = uv1.x;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uFuria, uDano; uniform sampler2D uGrama; varying float vMg;')
      .replace('#include <map_fragment>', '#include <map_fragment>\n{ vec3 gG = texture2D(uGrama, vMapUv * 1.3).rgb; float lG = dot(diffuseColor.rgb, vec3(.33)); diffuseColor.rgb = mix(diffuseColor.rgb, gG * vec3(1.15, 1., 1.3), smoothstep(.3, .62, vMg + (lG - .2) * .9)); }')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += (1. - vColor.a) * (1. - vMg) * uFuria * vec3(1., .2, .03) + diffuseColor.rgb * uDano * vec3(1., .45, .3);');
  };
  rocha.customProgramCacheKey = () => 'alisia_tita';
  lixo.push(rocha);
  modelo.traverse((o) => {
    if ((o as THREE.Bone).isBone) ossos[o.name] = o as THREE.Bone;
    const m = o as THREE.SkinnedMesh;
    if (!m.isMesh) return;
    if (m.isSkinnedMesh) { peles.push(m); m.frustumCulled = false; m.castShadow = m.receiveShadow = true; }
    const mat = m.material as THREE.MeshStandardMaterial, n = mat.name;
    if (n === 'M_rocha') m.material = m.isSkinnedMesh ? rocha : M.M_rocha;
    else if (/olho|garganta/.test(n)) {
      mat.emissive.set(n === 'M_tita_olho' ? 0xffffff : 0xff3a08);
      if (n === 'M_tita_olho') mat.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= vColor.rgb;'); };
      olhos.push(mat);
    } else if (M[n]) m.material = M[n];
  });
  const esq = peles[0].skeleton, inv: Record<string, THREE.Matrix4> = {};
  esq.bones.forEach((b, i) => { inv[b.name] = esq.boneInverses[i]; });

  // ── clipes
  const mix = new THREE.AnimationMixer(modelo), A: Record<string, THREE.AnimationAction> = {};
  for (const c of gltf.animations) {
    const a = mix.clipAction(c);
    A[c.name] = a;
    if (!info.clipes[c.name].laco) { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; }
  }
  let estado: EstadoTita = 'dormindo', clipe: THREE.AnimationAction | null = null, nome = 'dormindo';
  let t = 0, vida = vidaMax, espera = 1.5, giro = 0, longe = 0, feitos = 0, tremor = 0, relogio = 0;
  const bravo = () => vida < vidaMax * 0.4;
  const toca = (n: string, f = 0.25) => {
    const a = A[n], antes = clipe;
    if (antes && antes !== a) antes.fadeOut(f);
    a.reset();
    a.timeScale = /pancada|varrida|mordida/.test(n) && bravo() ? 1.25 : 1;
    if (antes && antes !== a) a.fadeIn(f);
    a.play();
    clipe = a; nome = n; t = 0; feitos = 0;
  };

  // ── colisão: dormindo = a própria pele parada na pose; acordado = morro + cápsulas dos ossos
  const pz = (a: number[]) => new THREE.Vector3(a[0], a[2], -a[1]);
  const caps: Capsula[] = info.capsulas.map((c) => ({ osso: c.osso, ra: c.ra, rb: c.rb, a: pz(c.a), b: pz(c.b), A: new THREE.Vector3(), B: new THREE.Vector3() }));
  const assa = (soBase: boolean): Colisao => {
    modelo.updateWorldMatrix(true, true);
    const P: number[] = [], I: number[] = [], b0 = esq.bones.findIndex((b) => b.name === 'base');
    for (const s of peles) {
      if (s.material !== rocha) continue;
      s.skeleton.update();
      const g = s.geometry, n = g.attributes.position.count, o = P.length / 3, si = g.attributes.skinIndex, sw = g.attributes.skinWeight, ok = new Uint8Array(n);
      for (let i = 0; i < n; i++) {
        s.getVertexPosition(i, X).applyMatrix4(s.matrixWorld);
        P.push(X.x, X.y, X.z);
        ok[i] = si.getX(i) === b0 && sw.getX(i) > 0.9 ? 1 : 0;
      }
      const ix = g.index!.array;
      for (let i = 0; i < ix.length; i += 3) if (!soBase || ok[ix[i]]) {
        const a = ix[i] + o, b = ix[i + 1] + o, c = ix[i + 2] + o, d = (p: number, q: number, k: number) => P[q * 3 + k] - P[p * 3 + k];
        const x = d(a, b, 1) * d(a, c, 2) - d(a, b, 2) * d(a, c, 1), y = d(a, b, 2) * d(a, c, 0) - d(a, b, 0) * d(a, c, 2), z = d(a, b, 0) * d(a, c, 1) - d(a, b, 1) * d(a, c, 0);
        if (x * x + y * y + z * z > 1e-7) I.push(a, b, c); // sem triângulo degenerado
      }
    }
    return criaColisao(Float32Array.from(P), Uint32Array.from(I));
  };
  const noOsso = (osso: string, p: THREE.Vector3, alvo: THREE.Vector3) => alvo.copy(p).applyMatrix4(inv[osso]).applyMatrix4(ossos[osso].matrixWorld);
  const poeCaps = () => { for (const c of caps) { noOsso(c.osso, c.a, c.A); noOsso(c.osso, c.b, c.B); } };
  /** Distância de `p` até a superfície da cápsula (negativa dentro); deixa em X o vetor do eixo até `p`. */
  const fora = (c: Capsula, p: Vec) => {
    const u = Y.subVectors(c.B, c.A);
    const k = Math.max(0, Math.min(1, X.set(p.x - c.A.x, p.y - c.A.y, p.z - c.A.z).dot(u) / Math.max(u.lengthSq(), 1e-6)));
    X.set(p.x, p.y, p.z).sub(c.A).addScaledVector(u, -k);
    return X.length() - (c.ra + (c.rb - c.ra) * k) * E;
  };

  // ── efeitos: poeira, pedras, marcas no chão, cascatas
  const NP = 260, pPos = new Float32Array(NP * 3), pDad = new Float32Array(NP * 2), pVel = new Float32Array(NP * 4), gP = new THREE.BufferGeometry();
  let ip = 0;
  gP.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
  gP.setAttribute('dado', new THREE.BufferAttribute(pDad, 2));
  const po = new THREE.Points(gP, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { uH: { value: 700 } },
    vertexShader: 'attribute vec2 dado; uniform float uH; varying float vA; void main() { vec4 q = modelViewMatrix * vec4(position, 1.); vA = dado.y * .7 * smoothstep(4., 26., -q.z); gl_PointSize = min(dado.x * uH / max(-q.z, 1.), 420.); gl_Position = projectionMatrix * q; }',
    fragmentShader: 'varying float vA; void main() { float d = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(.68, .62, .53, smoothstep(1., .1, d) * vA); }',
  }));
  po.frustumCulled = false;
  po.renderOrder = 4;
  grupo.add(po);
  lixo.push(gP, po.material as THREE.Material);
  const poeira = (p: Vec, n: number, r: number, tam: number, sobe = 3) => {
    for (let i = 0; i < n; i++) {
      const k = ip++ % NP, a = Math.random() * 6.283, d = Math.sqrt(Math.random()) * r, v = (3 + r * 0.25) * Math.random();
      pPos[k * 3] = p.x + Math.cos(a) * d; pPos[k * 3 + 1] = p.y + Math.random() * 2; pPos[k * 3 + 2] = p.z + Math.sin(a) * d;
      pVel.set([Math.cos(a) * v, sobe * (0.4 + Math.random()), Math.sin(a) * v, 2.4 + Math.random() * 1.6], k * 4);
      pDad[k * 2] = tam * (0.6 + Math.random() * 0.8);
      pDad[k * 2 + 1] = 0.55;
    }
  };
  const gR = new THREE.IcosahedronGeometry(1, 1), q0 = gR.attributes.position;
  for (let i = 0; i < q0.count; i++) {
    X.fromBufferAttribute(q0, i);
    const k = 0.8 + 0.3 * Math.abs(Math.sin(X.x * 7 + X.y * 5) * Math.cos(X.z * 6 + 1));
    q0.setXYZ(i, X.x * k, X.y * k * 0.85, X.z * k);
  }
  gR.computeVertexNormals();
  gR.setAttribute('color', new THREE.BufferAttribute(new Float32Array(q0.count * 3).fill(0.85), 3));
  lixo.push(gR);
  type Marca = THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial>;
  interface Pedra { on: boolean; p: THREE.Vector3; v: THREE.Vector3; g: number; e: number; alvo: Marca | null }
  const NR = 60, pedras = new THREE.InstancedMesh(gR, M.M_rocha, NR), M4 = new THREE.Matrix4().makeScale(0, 0, 0);
  const R: Pedra[] = Array.from({ length: NR }, () => ({ on: false, p: new THREE.Vector3(), v: new THREE.Vector3(), g: 0, e: 1, alvo: null }));
  pedras.frustumCulled = false;
  for (let i = 0; i < NR; i++) pedras.setMatrixAt(i, M4);
  grupo.add(pedras);
  let ir = 0;
  const solta = (m: Marca | null) => { if (m) m.visible = false; };
  const pedra = (p: THREE.Vector3, v: THREE.Vector3, e: number, alvo: Marca | null = null) => {
    const r = R[ir++ % NR];
    solta(r.alvo);
    r.on = true; r.p.copy(p); r.v.copy(v); r.e = e; r.g = Math.random() * 6; r.alvo = alvo;
  };
  const gM = new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2);
  lixo.push(gM);
  const marcas: Marca[] = Array.from({ length: 14 }, () => {
    const m: Marca = new THREE.Mesh(gM, new THREE.MeshBasicMaterial({ color: 0xff3a18, transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8, fog: false }));
    m.visible = false;
    m.renderOrder = 2;
    grupo.add(m);
    lixo.push(m.material);
    return m;
  });
  const marca = (p: Vec, r: number, dur: number): Marca | null => {
    const m = marcas.find((q) => !q.visible);
    if (!m) return null;
    m.visible = true;
    m.position.set(p.x, piso(p.x, p.z) + 0.25, p.z);
    m.scale.setScalar(r);
    m.userData = { t: 0, dur };
    return m;
  };
  const quedas = M.M_queda ? info.agua.map(([osso, p, l]) => {
    const g = new THREE.BufferGeometry(), v: number[] = [], uv: number[] = [], ix: number[] = [], c: number[] = [];
    for (const a of [0, 1]) for (let i = 0; i <= 14; i++) for (const s of [-1, 1]) {
      const k = i / 14, w = s * (0.5 + k * 0.35);
      v.push(a ? 0 : w, -k, a ? w : 0); uv.push(s * 0.5 + 0.5, -k * 7); c.push(1, 1, 1, 1 - k * 0.25);
    }
    for (const a of [0, 30]) for (let i = 0; i < 14; i++) { const b = a + i * 2; ix.push(b, b + 2, b + 1, b + 1, b + 2, b + 3); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(c, 4));
    g.setIndex(ix);
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, M.M_queda);
    m.frustumCulled = false;
    m.renderOrder = 1;
    grupo.add(m);
    lixo.push(g);
    return { m, osso, p: pz(p), l };
  }) : [];

  // ── cérebro
  let alvo: Vec | null = null;
  const local = (p: Vec) => { modelo.worldToLocal(X.set(p.x, p.y, p.z)); return { x: X.x, y: -X.z, z: X.y }; };
  const mundoDe = (x: number, y: number, z = 0) => modelo.localToWorld(new THREE.Vector3(x, z, -y));
  const girado = (x: number, y: number): [number, number] => { const c = Math.cos(giro), s = Math.sin(giro), dy = y - 12; return [x * c - dy * s, 12 + x * s + dy * c]; };
  const rnd = () => Math.random() - 0.5;
  const treme = (p: THREE.Vector3, f: number) => { tremor = Math.max(tremor, f); evento({ tipo: 'tremor', pos: p, forca: f }); };
  const golpe = (g: Golpe) => {
    const [x, y] = girado(g.pos[0], g.pos[1]), p = mundoDe(x, y), raio = (g.raio ?? 0) * E;
    p.y = piso(p.x, p.z);
    if (g.tipo === 'pancada' || g.tipo === 'mordida') {
      evento({ tipo: 'golpe', nome: g.tipo, pos: p, raio, dano: g.tipo === 'pancada' ? 40 : 55, forca: 14 });
      poeira(p, 40, raio * 0.8, 9, 5);
      treme(p, 1);
      for (let i = 0; i < 12; i++) pedra(p, new THREE.Vector3(rnd() * 24, 9 + Math.random() * 14, rnd() * 24), 0.4 + Math.random() * 0.9);
    } else if (g.tipo === 'varrida') {
      evento({ tipo: 'golpe', nome: 'varrida', pos: p, raio, arco: 1.25, altura: 5, frente: mundoDe(...girado(0, -60)).sub(mundoDe(...girado(0, 12))).setY(0).normalize(), dano: 30, forca: 20 });
      treme(p, 0.6);
    } else if (g.tipo === 'pedras' && alvo) {
      evento({ tipo: 'rugido', pos: p, raio: 200 });
      treme(p, 0.8);
      poeira(noOsso('cabeca', pz(info.boca), new THREE.Vector3()), 14, 6, 8, 2);
      for (let i = 0; i < (bravo() ? 10 : 7); i++) {
        const a = Math.random() * 6.283, d = i ? 6 + Math.random() * 20 : 0, q = new THREE.Vector3(alvo.x + Math.cos(a) * d, 0, alvo.z + Math.sin(a) * d);
        q.y = piso(q.x, q.z);
        const T = 1.7 + i * 0.16, o = mundoDe(...girado(rnd() * 26, 0), 52);
        pedra(o, new THREE.Vector3((q.x - o.x) / T, (q.y - o.y) / T + 11 * T, (q.z - o.z) / T), 2.2 + Math.random() * 1.3, marca(q, 5.5, T));
      }
    } else if (g.tipo === 'rugido') { evento({ tipo: 'rugido', pos: p, raio: 260 }); treme(p, 1); }
    else if (g.tipo === 'queda') { treme(p, 1.4); poeira(p, 90, 45 * E, 16, 5); }
  };
  const escolhe = (a: Vec) => {
    const l = local(a), d = Math.hypot(l.x, l.y - 12), ang = Math.atan2(l.x, -(l.y - 12)) - giro;
    if (d > 84 || Math.abs(ang) > 1.15 || Math.random() < 0.16) return 'rugido';
    const dx = Math.sin(ang) * d;
    if (d > 58 && Math.abs(dx) < 11 && Math.random() < 0.6) return 'mordida';
    return (Math.abs(ang) > 0.65 || Math.random() < 0.25 ? 'varrida_' : 'pancada_') + (dx > 0 ? 'E' : 'D');
  };
  const avisa = (n: string) => {
    if (!/pancada|mordida/.test(n) || !clipe) return;
    const g = info.clipes[n].golpes[0];
    marca(mundoDe(...girado(g.pos[0], g.pos[1])), (g.raio ?? 0) * E, g.t / clipe.timeScale);
  };

  toca('dormindo');
  mix.update(0);
  grupo.updateMatrixWorld(true);
  let colSono = assa(false);
  const colBase = assa(true);
  poeCaps();

  const api = {
    grupo, vidaMax, lugar,
    get estado() { return estado; },
    get vida() { return vida; },
    get clipe() { return nome; },
    get tremor() { return tremor; },
    get acordado() { return estado === 'luta' || estado === 'ataque'; },
    /** Olhos (0, 1) e boca no mundo. */
    olho(i: number, out: THREE.Vector3) { return noOsso('cabeca', pz(info.olhos[i]), out); },
    boca(out: THREE.Vector3) { return noOsso('cabeca', pz(info.boca), out); },
    acorda() {
      if (estado !== 'dormindo') return false;
      estado = 'acordando';
      toca('acordar', 0.1);
      evento({ tipo: 'acorda', pos: modelo.position.clone() });
      return true;
    },
    /** Explosão ou arma: dormindo, acorda (só explosão chama assim); acordado, tira vida. Devolve o dano feito. */
    impacto(pos: Vec, raio = 5, dano = 200, acorda = true) {
      if (estado === 'dormindo') { if (acorda && api.distancia(pos) < raio + 3) api.acorda(); return 0; }
      if (!api.acordado) return 0;
      poeCaps();
      if (Math.min(...caps.map((c) => fora(c, pos))) > raio) return 0;
      const p = new THREE.Vector3(pos.x, pos.y, pos.z);
      let k = 1;
      for (let i = 0; i < info.olhos.length; i++) if (api.olho(i, Y).distanceTo(p) < raio + 3 * E) k = 2;
      if (k === 1 && /rugido|mordida/.test(nome) && api.boca(Y).distanceTo(p) < raio + 6 * E) k = 1.5;
      vida = Math.max(0, vida - dano * k);
      U.uDano.value = dano > 60 ? 0.8 : Math.max(U.uDano.value, 0.25);
      if (!vida) { estado = 'morrendo'; toca('morrer'); marcas.forEach(solta); evento({ tipo: 'morre', pos: modelo.position.clone() }); }
      return dano * k;
    },
    distancia(p: Vec) {
      if (estado === 'dormindo') {
        for (const r of [1, 4, 8]) if (colSono.resolveSphere({ x: p.x, y: p.y, z: p.z }, r, { x: 0, y: 0, z: 0 }) > -Infinity) return r;
        return 99;
      }
      poeCaps();
      return Math.min(...caps.map((c) => fora(c, p)));
    },
    toca(p: Vec, r = 0.5) {
      const q = { x: p.x, y: p.y, z: p.z }, z = { x: 0, y: 0, z: 0 };
      if (estado === 'dormindo' || estado === 'morto') return colSono.resolveSphere(q, r, z) > -Infinity;
      return colBase.resolveSphere(q, r, z) > -Infinity || caps.some((c) => fora(c, p) < r);
    },
    /** Onde a mira bate na pele (dormindo ou morto) ou null. */
    raio(o: Vec, d: Vec, max: number) { return (estado === 'dormindo' || estado === 'morto' ? colSono : colBase).raio(o, d, max); },
    resolveSphere(p: Vec, r: number, v: Vec) {
      if (estado === 'dormindo' || estado === 'morto') return colSono.resolveSphere(p, r, v);
      let up = colBase.resolveSphere(p, r, v);
      for (const c of caps) {
        const d = fora(c, p);
        if (d >= r) continue;
        if (X.y < 0) X.y = 0; // nunca empurra para baixo
        X.normalize();
        if (X.lengthSq() < 0.5) X.set(p.x - modelo.position.x, 0, p.z - modelo.position.z).normalize();
        const k = Math.min(r - d, 1.2);
        p.x += X.x * k; p.y += X.y * k; p.z += X.z * k;
        up = Math.max(up, X.y);
        const n = v.x * X.x + v.y * X.y + v.z * X.z;
        if (n < 0) { v.x -= X.x * n; v.y -= X.y * n; v.z -= X.z * n; }
      }
      return up;
    },
    /** Já vencido num pouso anterior: fica caído ali, virou morro de vez. */
    jaMorto() {
      toca('morrer', 0);
      clipe!.time = info.clipes.morrer.duracao - 0.01;
      mix.update(0);
      t = info.clipes.morrer.duracao;
      feitos = info.clipes.morrer.golpes.length;
      estado = 'morto';
      vida = 0;
      grupo.updateMatrixWorld(true);
      colSono = assa(false);
    },
    /** Convidado: segue o estado, o clipe, o tempo e a vida de quem hospeda. */
    segue(e: EstadoTita, n: string, tempo: number, v: number, g: number) {
      if (e === 'morto' && estado !== 'morto') { if (estado !== 'morrendo') api.jaMorto(); return; }
      if (v < vida) U.uDano.value = 0.8;
      vida = v;
      if (n !== nome && A[n]) {
        toca(n, 0.25);
        clipe!.time = tempo;
        t = tempo;
        feitos = info.clipes[n].golpes.filter((q) => q.t < tempo - 0.3).length;
        avisa(n);
        if (e === 'acordando' && estado === 'dormindo') evento({ tipo: 'acorda', pos: modelo.position.clone() });
        if (e === 'morrendo') { marcas.forEach(solta); evento({ tipo: 'morre', pos: modelo.position.clone() }); }
      } else if (!info.clipes[n]?.laco && Math.abs(tempo - t) > 0.5) { t = tempo; if (clipe) clipe.time = tempo; }
      giro += (g - giro) * 0.3;
      estado = e;
    },
    get rede(): [EstadoTita, string, number, number, number] { return [estado, nome, t, vida, giro]; },
    /** `sim` = decide os ataques (sozinho ou hospedando); o convidado só anima e recebe os golpes. */
    update(dt: number, jogador: Vec | null, sim = true) {
      alvo = jogador;
      relogio += dt;
      t += dt * (clipe?.timeScale || 1);
      const C = info.clipes[nome];
      while (feitos < C.golpes.length && t >= C.golpes[feitos].t) golpe(C.golpes[feitos++]);
      if (estado === 'acordando' && t < 5) {
        tremor = Math.max(tremor, 0.55);
        if (Math.random() < dt * 14) { const a = Math.random() * 6.283, p = mundoDe(Math.cos(a) * 34, 8 + Math.sin(a) * 34, 0); p.y = piso(p.x, p.z); poeira(p, 5, 9, 12, 4); }
        if (Math.random() < dt * 9) pedra(mundoDe(rnd() * 50, rnd() * 40, 26 + t * 5), new THREE.Vector3(rnd() * 14, 2, rnd() * 14), 0.6 + Math.random() * 1.6);
      }
      if (sim) {
        if (!C.laco && t >= C.duracao) {
          if (estado === 'acordando' || estado === 'ataque') { estado = 'luta'; toca('parado', 0.3); espera = bravo() ? 0.5 : 1.3; }
          else if (estado === 'voltando') { estado = 'dormindo'; vida = vidaMax; toca('dormindo', 0.3); }
          else if (estado === 'morrendo') { estado = 'morto'; mix.update(0); colSono = assa(false); }
        }
        if (api.acordado) longe = !alvo || Math.hypot(alvo.x - modelo.position.x, alvo.z - modelo.position.z) > 135 * E ? longe + dt : 0;
        if (estado === 'luta') {
          espera -= dt;
          if (longe > 9) { estado = 'voltando'; toca('adormecer', 0.5); evento({ tipo: 'dorme', pos: modelo.position.clone() }); longe = 0; }
          else if (alvo && espera <= 0) { const n = escolhe(alvo); estado = 'ataque'; toca(n, 0.3); avisa(n); }
        }
        if (alvo && estado === 'luta') { const l = local(alvo), a = Math.max(-0.75, Math.min(0.75, Math.atan2(l.x, -(l.y - 12)))); giro += Math.max(-0.5 * dt, Math.min(0.5 * dt, a - giro)); }
        else if (!api.acordado) giro -= giro * Math.min(1, dt * 1.2);
      } else if (estado === 'morrendo' && t >= C.duracao) { estado = 'morto'; mix.update(0); colSono = assa(false); }
      if (estado !== 'morto') {
        mix.update(dt);
        if (Math.abs(giro) > 1e-4) {
          const b = ossos.tronco;
          b.parent!.updateWorldMatrix(true, false);
          b.parent!.getWorldQuaternion(Q);
          Q2.setFromAxisAngle(EY, giro);
          b.quaternion.premultiply(Q2.multiply(Q)).premultiply(Q.invert());
        }
      }
      modelo.updateWorldMatrix(false, true);
      if (estado !== 'dormindo' && estado !== 'morto') poeCaps();
      const br = estado === 'dormindo' || estado === 'morto' ? 0 : estado === 'morrendo' ? Math.max(0, 1 - t / 3.5) : estado === 'voltando' ? Math.max(0, 1 - t / 3) : estado === 'acordando' ? Math.min(1, Math.max(0, t - 0.6)) : 1;
      const fu = api.acordado && bravo() ? 1 : 0;
      for (const m of olhos) m.emissiveIntensity = br * (m.name === 'M_tita_olho' ? 1.1 + fu * 1.2 + 0.2 * Math.sin(relogio * 5) : 0.7 + fu);
      U.uFuria.value += (fu * (0.55 + 0.25 * Math.sin(relogio * 4)) - U.uFuria.value) * Math.min(1, dt * 3);
      U.uDano.value *= Math.exp(-dt * 7);
      tremor *= Math.exp(-dt * 2.6);
      for (const q of quedas) {
        noOsso(q.osso, q.p, q.m.position);
        q.m.scale.set(q.l * E, Math.max(q.m.position.y - lugar.pos.y, 0.1), q.l * E);
        q.m.rotation.y = lugar.giro + giro;
      }
      for (let i = 0; i < NP; i++) {
        if (pVel[i * 4 + 3] <= 0) { pDad[i * 2 + 1] = 0; continue; }
        pVel[i * 4 + 3] -= dt;
        for (let k = 0; k < 3; k++) { pPos[i * 3 + k] += pVel[i * 4 + k] * dt; pVel[i * 4 + k] *= 1 - dt * 0.9; }
        pDad[i * 2] += dt * 3;
        pDad[i * 2 + 1] = Math.min(0.5, pVel[i * 4 + 3] * 0.25);
      }
      gP.attributes.position.needsUpdate = gP.attributes.dado.needsUpdate = true;
      R.forEach((r, i) => {
        if (!r.on) return;
        r.v.y -= 22 * dt;
        r.p.addScaledVector(r.v, dt);
        r.g += dt * 3;
        const h = piso(r.p.x, r.p.z);
        if (r.p.y < h && r.v.y < 0) {
          r.on = false;
          if (r.alvo) {
            solta(r.alvo);
            r.alvo = null;
            const p = r.p.clone().setY(h);
            evento({ tipo: 'golpe', nome: 'pedra', pos: p, raio: 5.5, dano: 22, forca: 8 });
            poeira(p, 10, 4, 5, 4);
          }
        }
        pedras.setMatrixAt(i, M4.compose(r.p, Q.setFromAxisAngle(X.set(0.6, 0.5, 0.62), r.g), Y.setScalar(r.on ? r.e : 0)));
      });
      pedras.instanceMatrix.needsUpdate = true;
      for (const m of marcas) if (m.visible) {
        m.userData.t += dt;
        const k = m.userData.t / m.userData.dur;
        m.material.opacity = 0.16 + 0.3 * k + 0.08 * Math.sin(k * 30);
        if (k >= 1.05) m.visible = false;
      }
    },
    dispose() {
      mix.stopAllAction();
      mix.uncacheRoot(modelo);
      grupo.remove(modelo);
      // os materiais originais voltam na próxima montagem pelo nome
      pedras.dispose();
      lixo.forEach((l) => l.dispose());
    },
  };
  api.update(0, null);
  return api;
}
