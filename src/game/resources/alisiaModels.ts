import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Materiais de Alísia que o jogador colhe, feitos em código e animados no shader:
 *  madeira  nó de âmbar no tronco: anéis da madeira e seiva acesa correndo pelas fendas
 *  pedra    rocha rachada: luz sobe pelas rachaduras e as lascas soltas flutuam em volta
 *  cristal  prismas com luz viajando por dentro, borda acesa e lampejos
 *  ferro, niquel, nucleo   pepitas presas na rocha com um brilho que passa por elas
 *
 * Cada peça é uma malha só (uma chamada de desenho) com um material por tipo, dividido
 * por todas. A frente do modelo (para fora do tronco ou da parede) é +z nos que ficam
 * de lado e +y nos que ficam no chão.
 */
export type Recurso = 'madeira' | 'pedra' | 'cristal' | 'ferro' | 'niquel' | 'nucleo';
export const RECURSO_T = { value: 0 };

const h3 = (a: number, b: number, c: number) => { let h = (a * 374761393 + b * 668265263 + c * 2147483647) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };
/** Ruído liso barato em 3D, −1..1 (soma de senos com fases sorteadas). */
const onda = (x: number, y: number, z: number, s: number) => (Math.sin(x * 2.1 + s) * Math.cos(y * 1.7 - s * 0.7) + Math.sin(y * 3.3 + z * 1.9 + s * 1.3) * 0.6 + Math.cos(z * 2.7 - x * 1.3 + s * 2.1) * 0.6) / 2.2;

/** Dados por vértice: cor, tipo (0 = base, 1 = parte que brilha) e fase da lasca que flutua (0 = parada). */
function pinta(g: THREE.BufferGeometry, cor: number | ((x: number, y: number, z: number) => THREE.Color), brilho = 0, solta = 0): THREE.BufferGeometry {
  const o = g.index ? g.toNonIndexed() : g;
  const p = o.attributes.position, n = p.count, c = new Float32Array(n * 3), d = new Float32Array(n * 2), k = new THREE.Color(typeof cor === 'number' ? cor : 0);
  for (let i = 0; i < n; i++) {
    const q = typeof cor === 'function' ? cor(p.getX(i), p.getY(i), p.getZ(i)) : k;
    c.set([q.r, q.g, q.b], i * 3);
    d.set([brilho, solta], i * 2);
  }
  o.setAttribute('color', new THREE.BufferAttribute(c, 3));
  o.setAttribute('aDado', new THREE.BufferAttribute(d, 2));
  o.deleteAttribute('uv');
  return o;
}

/** Rocha: icosfera amassada por ruído e cortada por planos (faces de pedra partida). */
function rocha(s: number, r: number, detalhe: number, cortes: number): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1, detalhe), p = g.attributes.position, v = new THREE.Vector3(), pl: [THREE.Vector3, number][] = [];
  for (let i = 0; i < cortes; i++) pl.push([new THREE.Vector3(h3(s, i, 1) - 0.5, h3(s, i, 2) - 0.35, h3(s, i, 3) - 0.5).normalize(), 0.66 + h3(s, i, 4) * 0.26]);
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    v.multiplyScalar(1 + onda(v.x * 1.6, v.y * 1.6, v.z * 1.6, s) * 0.14);
    for (const [n, d] of pl) { const k = v.dot(n); if (k > d) v.addScaledVector(n, d - k); }
    p.setXYZ(i, v.x * r, v.y * r, v.z * r);
  }
  g.computeVertexNormals();
  return g;
}

const junta = (l: THREE.BufferGeometry[]) => { const g = mergeGeometries(l)!; g.computeBoundingSphere(); return g; };

/** Nó de âmbar: um calombo do tronco (frente +z) com o miolo cortado e dois tocos de galho. */
function no(): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1, 10), p = g.attributes.position, v = new THREE.Vector3();
  const casca = new THREE.Color(0x5b3d26), claro = new THREE.Color(0xc58a4e), c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const a = Math.atan2(v.y, v.x), borda = 1 + 0.07 * Math.sin(a * 5 + 1) + 0.05 * Math.sin(a * 9 + 2.4);
    v.multiplyScalar(1 + onda(v.x * 2, v.y * 2, v.z * 2, 4) * 0.08);
    v.x *= 0.44 * borda; v.y *= 0.56 * borda; v.z *= 0.36;
    // miolo: a face da frente afunda num prato, com o beiço da casca em volta
    const r = Math.hypot(v.x / 0.44, v.y / 0.56);
    if (v.z > 0 && r < 0.72) v.z = 0.2 + 0.05 * (r / 0.72) ** 3 + 0.05 * Math.max(0, 1 - r * 3);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  const l = [pinta(g, (x, y, z) => { const r = Math.hypot(x / 0.44, y / 0.56); return c.copy(casca).lerp(claro, z > 0.1 ? THREE.MathUtils.clamp((0.74 - r) * 9, 0, 1) : 0).clone(); }, 1)];
  for (const [x, y, rz, s] of [[0.36, 0.28, -0.9, 1], [-0.34, -0.26, 2.1, 0.8]]) {
    const t = new THREE.CylinderGeometry(0.045 * s, 0.08 * s, 0.36 * s, 7, 2);
    t.translate(0, 0.16 * s, 0).rotateX(0.7).rotateZ(rz).translate(x, y, 0.04);
    l.push(pinta(t, 0x4e3420, 0));
  }
  return junta(l);
}

/** Rocha rachada (pé em y = 0) com lascas flutuando em volta. */
function rachada(): THREE.BufferGeometry {
  const g = rocha(17, 0.62, 5, 9);
  g.scale(1, 0.92, 0.95).translate(0, 0.34, 0);
  const l = [pinta(g, 0x8d8a80, 1)];
  for (let i = 0; i < 7; i++) {
    const a = i * 0.9 + h3(i, 1, 1) * 0.6, d = 0.66 + h3(i, 2, 1) * 0.2, s = 0.06 + h3(i, 3, 1) * 0.08;
    l.push(pinta(rocha(40 + i, s, 1, 4).translate(Math.cos(a) * d, 0.32 + h3(i, 4, 1) * 0.6, Math.sin(a) * d), 0x9c988c, 0.6, 0.6 + i));
  }
  for (let i = 0; i < 6; i++) { const a = i * 1.05 + 0.3, s = 0.1 + h3(i, 5, 2) * 0.09; l.push(pinta(rocha(60 + i, s, 1, 4).translate(Math.cos(a) * 0.72, 0.03, Math.sin(a) * 0.7), 0x77746a, 0)); }
  return junta(l);
}

/** Aglomerado de cristais (pé em y = 0). */
function cristais(): THREE.BufferGeometry {
  const l: THREE.BufferGeometry[] = [], q = new THREE.Quaternion();
  for (let i = 0; i < 9; i++) {
    const grande = i === 0, h = grande ? 1.25 : 0.4 + h3(i, 1, 7) * 0.6, r = grande ? 0.2 : 0.07 + h3(i, 2, 7) * 0.09;
    const corpo = new THREE.CylinderGeometry(r * 0.86, r, h * 0.78, 6).translate(0, h * 0.39, 0), ponta = new THREE.ConeGeometry(r * 0.86, h * 0.3, 6).translate(0, h * 0.93, 0);
    const a = i * 2.4, d = grande ? 0 : 0.12 + h3(i, 3, 7) * 0.22, t = grande ? 0.06 : 0.3 + h3(i, 4, 7) * 0.45;
    q.setFromAxisAngle(new THREE.Vector3(Math.sin(a), 0, -Math.cos(a)), -t);
    for (const g of [corpo, ponta]) { const n = g.toNonIndexed(); n.applyQuaternion(q).translate(Math.cos(a) * d, -0.05, Math.sin(a) * d); n.computeVertexNormals(); l.push(pinta(n, i % 3 ? 0x3fb8c8 : 0x7a78e0, 1)); }
  }
  for (let i = 0; i < 6; i++) { const a = i * 1.05, s = 0.09 + h3(i, 6, 3) * 0.1; l.push(pinta(rocha(80 + i, s, 1, 4).translate(Math.cos(a) * 0.42, 0.01, Math.sin(a) * 0.42), 0x6e6b66, 0)); }
  return junta(l);
}

/** Pepitas presas num naco de rocha (frente +z). */
function pepitas(cor: number, s: number): THREE.BufferGeometry {
  const l = [pinta(rocha(s, 0.5, 4, 8).scale(1, 0.92, 0.5), 0x66615a, 0)];
  for (let i = 0; i < 11; i++) {
    const a = i * 2.4 + s, d = Math.sqrt((i + 0.4) / 11) * 0.36, r = 0.07 + h3(i, s, 5) * 0.09;
    l.push(pinta(rocha(100 + i + s, r, 2, 3).translate(Math.cos(a) * d, Math.sin(a) * d, 0.2 + 0.05 * (1 - d)), cor, 1));
  }
  return junta(l);
}

const GLSL = /* glsl */ `
  uniform float uT; varying vec3 vL, vC; varying vec2 vD;
  float h1(vec3 p) { p = fract(p * vec3(123.34, 456.21, 345.17)); p += dot(p, p.yzx + 45.32); return fract((p.x + p.y) * p.z); }
  float n1(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
    return mix(mix(mix(h1(i), h1(i + vec3(1, 0, 0)), f.x), mix(h1(i + vec3(0, 1, 0)), h1(i + vec3(1, 1, 0)), f.x), f.y), mix(mix(h1(i + vec3(0, 0, 1)), h1(i + vec3(1, 0, 1)), f.x), mix(h1(i + vec3(0, 1, 1)), h1(i + vec3(1, 1, 1)), f.x), f.y), f.z); }
  float linha(float v, float k) { return pow(1. - abs(v * 2. - 1.), k); }`;

const CORPO: Record<'madeira' | 'pedra' | 'cristal' | 'minerio', { cor: string; luz: string; mat: THREE.MeshStandardMaterialParameters }> = {
  madeira: {
    mat: { roughness: 0.78 },
    cor: `float fr = smoothstep(.12, .2, vL.z) * vD.x, r0 = length(vL.xy / vec2(.44, .56)) + (n1(vL * 5.) - .5) * .12;
      float anel = .5 + .5 * sin(r0 * 46. + n1(vL * 9.) * 3.), fibra = n1(vL * vec3(34., 5., 34.));
      diffuseColor.rgb *= mix(.62 + .7 * fibra, .74 + .4 * anel, fr);`,
    luz: `float ang = atan(vL.y, vL.x), fenda = linha(n1(vec3(cos(ang) * 3., sin(ang) * 3., r0 * 1.4) + 4.), 9.) * vD.x;
      float corre = pow(.5 + .5 * sin(r0 * 11. - uT * 2.3 + vC.x), 5.), miolo = exp(-r0 * r0 * 22.) * fr;
      totalEmissiveRadiance += vec3(1., .5, .09) * (fenda * (.3 + 2.1 * corre) + miolo * (.9 + .5 * sin(uT * 1.7 + vC.z)));`,
  },
  pedra: {
    mat: { roughness: 0.92, flatShading: true },
    cor: `float g0 = n1(vL * 26.) * .6 + n1(vL * 60.) * .4; diffuseColor.rgb *= .72 + .5 * g0; float mica = step(.965, h1(floor(vL * 42.)));
      float racha = linha(n1(vL * 3.1 + 7.) * .6 + n1(vL * 6.4) * .4, 16.) * step(.5, vD.x); diffuseColor.rgb *= 1. - .7 * racha;`,
    luz: `float sobe = pow(.5 + .5 * sin(vL.y * 7. - uT * 1.9 + vC.x + n1(vL * 2.) * 4.), 4.);
      vec3 veio = mix(vec3(1., .42, .12), vec3(.2, .95, .85), smoothstep(.4, .6, n1(vL * 1.6 + vC * .1)));
      totalEmissiveRadiance += veio * racha * (.25 + 2.2 * sobe) + vec3(1., .95, .8) * mica * pow(.5 + .5 * sin(uT * 2.1 + h1(floor(vL * 42.) + 3.) * 50.), 18.) * 1.4;`,
  },
  cristal: {
    mat: { roughness: 0.12, metalness: 0.05, flatShading: true },
    cor: `float dentro = linha(n1(vL * 5. + vec3(0., -uT * .16, 0.)), 5.); diffuseColor.rgb *= .75 + .4 * dentro;`,
    luz: `float bordaK = pow(1. - abs(dot(normalize(normal), normalize(vViewPosition))), 2.2), subindo = pow(.5 + .5 * sin(vL.y * 8. - uT * 2.6 + vC.x), 9.);
      vec3 tomK = mix(vec3(.12, .95, 1.), vec3(.62, .5, 1.), .5 + .5 * sin(vC.z + uT * .3 + vL.y)); float lamp = step(.97, h1(floor(vL * 24.))) * pow(.5 + .5 * sin(uT * 2.6 + h1(floor(vL * 24.) + 5.) * 44.), 16.);
      totalEmissiveRadiance += vD.x * (diffuseColor.rgb * .35 + tomK * (dentro * .45 + subindo * .9 + bordaK * .7) + lamp * 2.);`,
  },
  minerio: {
    mat: { roughness: 0.42, metalness: 0.35 },
    cor: `float g1 = n1(vL * 30.); diffuseColor.rgb *= vD.x > .5 ? .8 + .5 * g1 : .6 + .55 * g1; float seam = linha(n1(vL * 5. + 3.), 14.) * (1. - vD.x);`,
    luz: `float passa = pow(.5 + .5 * sin(dot(vL, vec3(5., 7., 3.)) - uT * 1.8 + vC.x), 14.);
      totalEmissiveRadiance += vOre * (vD.x * (.12 + 1.1 * passa) + seam * (.25 + .9 * (.5 + .5 * sin(uT * 1.4 + vL.y * 9.)))) ;`,
  },
};

function material(k: keyof typeof CORPO, brilho = 0xffffff): THREE.MeshStandardMaterial {
  const c = CORPO[k], m = new THREE.MeshStandardMaterial({ vertexColors: true, ...c.mat }), ore = { value: new THREE.Color(brilho) };
  m.name = `recurso_${k}`;
  m.onBeforeCompile = (s) => {
    s.uniforms.uT = RECURSO_T;
    s.uniforms.vOre = ore;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aDado; uniform float uT; varying vec3 vL, vC; varying vec2 vD;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vL = position; vC = modelMatrix[3].xyz; vD = aDado;
        // lascas soltas flutuam em volta da rocha
        if (aDado.y > 0.) transformed += vec3(sin(uT * .7 + aDado.y * 2.), 1.6 * sin(uT * 1.1 + aDado.y * 3.7), cos(uT * .6 + aDado.y)) * .05;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nuniform vec3 vOre;${GLSL}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${c.cor}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${c.luz}`);
  };
  m.customProgramCacheKey = () => `recurso_${k}`;
  return m;
}

const PRONTO = new Map<Recurso, { geo: THREE.BufferGeometry; mat: THREE.Material }>();
function peca(id: Recurso) {
  let p = PRONTO.get(id);
  if (p) return p;
  switch (id) {
    case 'madeira': p = { geo: no(), mat: material('madeira') }; break;
    case 'pedra': p = { geo: rachada(), mat: material('pedra') }; break;
    case 'cristal': p = { geo: cristais(), mat: material('cristal') }; break;
    case 'ferro': p = { geo: pepitas(0xc88660, 3), mat: material('minerio', 0xff8a4a) }; break;
    case 'niquel': p = { geo: pepitas(0xb9d6bc, 8), mat: material('minerio', 0x9affc0) }; break;
    default: p = { geo: pepitas(0xb24aa8, 13), mat: material('minerio', 0xff5edb) };
  }
  PRONTO.set(id, p);
  return p;
}

/** Modelo do recurso preso no mundo (uma malha; geometria e material divididos: não descartar). */
export function recursoModelo(id: Recurso): THREE.Mesh {
  const { geo, mat } = peca(id), m = new THREE.Mesh(geo, mat);
  m.castShadow = m.receiveShadow = true;
  return m;
}

/** Modelo do item na mão e no ícone (madeira, pedra e bomba); null para os outros. */
export function alisiaItem(id: string): THREE.Object3D | null {
  if (id === 'pedra') { const m = recursoModelo('pedra'); m.scale.setScalar(0.62); m.position.y = -0.2; return m; }
  if (id === 'madeira') {
    // tora cortada: casca em volta e os anéis (com a seiva) na ponta
    const g = new THREE.Group(), casca = new THREE.MeshStandardMaterial({ color: 0x5b3d26, roughness: 0.95, flatShading: true });
    const tora = new THREE.CylinderGeometry(0.2, 0.22, 0.74, 14, 5, true), p = tora.attributes.position;
    for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getZ(i), p.getX(i)), k = 1 + 0.06 * Math.sin(a * 7 + p.getY(i) * 5); p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); }
    tora.computeVertexNormals();
    g.add(new THREE.Mesh(tora, casca));
    const topo = new THREE.MeshStandardMaterial({ color: 0xc58a4e, roughness: 0.8 }), anel = new THREE.MeshStandardMaterial({ color: 0x8a5a30, roughness: 0.85 }), seiva = new THREE.MeshStandardMaterial({ color: 0x6a3008, emissive: 0xff8a1a, emissiveIntensity: 1.6 });
    for (const s of [1, -1]) {
      const t = new THREE.Group();
      t.add(new THREE.Mesh(new THREE.CircleGeometry(0.205, 24), topo));
      for (const r of [0.07, 0.12, 0.165]) { const a = new THREE.Mesh(new THREE.RingGeometry(r, r + 0.012, 28), anel); a.position.z = 0.002; t.add(a); }
      const mi = new THREE.Mesh(new THREE.CircleGeometry(0.032, 14), seiva); mi.position.z = 0.004; t.add(mi);
      t.position.y = 0.37 * s;
      t.rotation.x = -Math.PI / 2 * s;
      g.add(t);
    }
    const galho = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.06, 0.2, 7), casca);
    galho.position.set(0.24, 0.08, 0); galho.rotation.z = -1.1;
    g.add(galho);
    g.rotation.set(0.5, 0.4, 1.05);
    return g;
  }
  if (id === 'bomba') {
    const g = new THREE.Group(), pedra = new THREE.MeshStandardMaterial({ color: 0x77746c, roughness: 0.9, flatShading: true }), madeira = new THREE.MeshStandardMaterial({ color: 0x6b4526, roughness: 0.85 });
    const luz = new THREE.MeshStandardMaterial({ color: 0x0d4a4a, emissive: 0x3dffe2, emissiveIntensity: 2.2, roughness: 0.2, flatShading: true });
    g.add(new THREE.Mesh(rocha(9, 0.2, 2, 6), pedra));
    g.add(new THREE.Mesh(new THREE.OctahedronGeometry(0.13), luz));
    for (const a of [0, Math.PI / 2]) { const c = new THREE.Mesh(new THREE.TorusGeometry(0.205, 0.028, 7, 26), madeira); c.rotation.y = a; g.add(c); }
    const cin = new THREE.Mesh(new THREE.TorusGeometry(0.205, 0.016, 6, 26), luz); cin.rotation.x = Math.PI / 2; g.add(cin);
    const pino = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, 0.1, 8), madeira); pino.position.y = 0.23; g.add(pino);
    const ponta = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.1, 6), luz); ponta.position.y = 0.32; g.add(ponta);
    return g;
  }
  return null;
}
