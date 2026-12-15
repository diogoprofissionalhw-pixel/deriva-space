import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Meteoros procedurais (raio ~1; quem usa escala pelo tamanho): rocha em forma de
 * batata com ruído em oitavas, crateras com borda levantada e cor por vértice
 * (fundo das crateras mais escuro, bordas e quinas mais claras). Cada tipo tem o
 * seu detalhe:
 * - ferroso: rocha marrom-grafite com pepitas de metal meio enterradas;
 * - gelado: rocha azulada com crosta de geada e lascas de gelo saindo;
 * - cristalino: núcleo de rocha escura com cachos de cristais hexagonais que brilham;
 * - núcleo: obsidiana com rachaduras magenta acesas (desenhadas por pixel no shader).
 * Há algumas variações por tipo, montadas uma vez e reaproveitadas.
 */
export type MeteorKind = 'ferroso' | 'gelado' | 'cristalino' | 'nucleo';

const VARIANTS = 4;
const cache = new Map<string, THREE.Group>();

function makeNoise3(seed: number) {
  const hash = (x: number, y: number, z: number) => {
    let h = (x * 374761393 + y * 668265263 + z * 1440662683 + seed * 982451653) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
  };
  const sm = (t: number) => t * t * (3 - 2 * t);
  const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
  const value = (x: number, y: number, z: number) => {
    const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
    const u = sm(x - xi), v = sm(y - yi), w = sm(z - zi);
    const a = lerp(lerp(hash(xi, yi, zi), hash(xi + 1, yi, zi), u), lerp(hash(xi, yi + 1, zi), hash(xi + 1, yi + 1, zi), u), v);
    const b = lerp(lerp(hash(xi, yi, zi + 1), hash(xi + 1, yi, zi + 1), u), lerp(hash(xi, yi + 1, zi + 1), hash(xi + 1, yi + 1, zi + 1), u), v);
    return lerp(a, b, w);
  };
  return (x: number, y: number, z: number, oct = 3) => {
    let s = 0, amp = 1, f = 1, norm = 0;
    for (let o = 0; o < oct; o++) { s += value(x * f, y * f, z * f) * amp; norm += amp; amp *= 0.5; f *= 2.03; }
    return (s / norm) * 2 - 1;
  };
}

function rng(seed: number) {
  let s = (seed * 2654435761) >>> 0 || 1;
  return () => { s = (Math.imul(s ^ (s >>> 15), 2246822519) + 0x9e3779b9) >>> 0; return s / 4294967296; };
}

interface Look { base: number; dark: number; light: number; rough: number; metal: number; craters: number; lumpy: number; glow?: number }
const LOOK: Record<MeteorKind, Look> = {
  ferroso: { base: 0x6e5a4b, dark: 0x231c18, light: 0xb09a82, rough: 0.85, metal: 0.3, craters: 11, lumpy: 0.24 },
  gelado: { base: 0x4f86aa, dark: 0x1f3a52, light: 0xd8f2ff, rough: 0.3, metal: 0.05, craters: 7, lumpy: 0.2 },
  cristalino: { base: 0x3a3a48, dark: 0x1c1c26, light: 0x6c6c80, rough: 0.8, metal: 0.1, craters: 4, lumpy: 0.2 },
  nucleo: { base: 0x241a2c, dark: 0x0d0812, light: 0x4a3a58, rough: 0.45, metal: 0.25, craters: 6, lumpy: 0.24, glow: 0xff2ed0 },
};

/** Rocha base: icosfera subdividida e deformada; devolve a geometria e a função de raio. */
function rock(kind: MeteorKind, seed: number, detail: number) {
  const L = LOOK[kind];
  const n = makeNoise3(seed);
  const r = rng(seed + 7);
  let geo: THREE.BufferGeometry = new THREE.IcosahedronGeometry(1, detail);
  geo.deleteAttribute('normal');
  geo.deleteAttribute('uv');
  geo = mergeVertices(geo);
  // forma de batata: escala diferente em cada eixo
  const stretch = new THREE.Vector3(1 + r() * 0.35, 0.78 + r() * 0.2, 0.88 + r() * 0.25);
  const craters = Array.from({ length: L.craters }, () => {
    const d = new THREE.Vector3(r() * 2 - 1, r() * 2 - 1, r() * 2 - 1).normalize();
    return { d, size: 0.16 + r() * 0.34, depth: 0.1 + r() * 0.12 };
  });
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const count = pos.count;
  const col = new Float32Array(count * 3);
  const v = new THREE.Vector3(), c = new THREE.Color();
  const cBase = new THREE.Color(L.base), cDark = new THREE.Color(L.dark), cLight = new THREE.Color(L.light);
  for (let i = 0; i < count; i++) {
    v.fromBufferAttribute(pos, i).normalize();
    // forma geral + cristas afiadas (ruído 'ridged') + grão fino
    const ridge = 1 - Math.abs(n(v.x * 3 + 7, v.y * 3, v.z * 3, 3));
    let h = 1 + n(v.x * 1.6, v.y * 1.6, v.z * 1.6, 3) * L.lumpy + ridge * ridge * 0.07 + n(v.x * 9, v.y * 9, v.z * 9, 2) * 0.025;
    let shade = 0;
    for (const k of craters) {
      const ang = Math.acos(THREE.MathUtils.clamp(v.dot(k.d), -1, 1)) / k.size;
      if (ang < 1) { h -= k.depth * (1 - ang * ang); shade -= 0.35 + (1 - ang) * 0.6; }
      else if (ang < 1.45) { const t = (ang - 1) / 0.45; h += k.depth * 0.5 * Math.sin(t * Math.PI); shade += Math.sin(t * Math.PI) * 0.7; }
    }
    // rachaduras: perto do zero de um ruído (linhas finas)
    const crack = Math.abs(n(v.x * 3.2 + 11, v.y * 3.2, v.z * 3.2 - 5, 3));
    const ck = crack < 0.05 ? 1 - crack / 0.05 : 0;
    h -= ck * 0.03;
    pos.setXYZ(i, v.x * h * stretch.x, v.y * h * stretch.y, v.z * h * stretch.z);
    const tone = n(v.x * 4 + 3, v.y * 4, v.z * 4, 3);
    c.copy(cBase).lerp(tone > 0 ? cLight : cDark, Math.min(1, Math.abs(tone) * 0.9));
    if (shade < 0) c.lerp(cDark, Math.min(1, -shade * 0.7)); else c.lerp(cLight, Math.min(1, shade * 0.6));
    // geada só nas cristas e no 'alto' (o resto é gelo azul e rocha escura)
    if (kind === 'gelado') c.lerp(cLight, THREE.MathUtils.smoothstep(ridge + n(v.x * 5, v.y * 5, v.z * 5, 2) * 0.3, 0.75, 0.95));
    c.lerp(cLight, Math.max(0, ridge - 0.8) * 1.5);
    if (ck > 0) c.lerp(cDark, ck * 0.8);
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.computeVertexNormals();
  const radius = (d: THREE.Vector3) => {
    let h = 1 + n(d.x * 1.6, d.y * 1.6, d.z * 1.6, 3) * L.lumpy;
    for (const k of craters) { const a = Math.acos(THREE.MathUtils.clamp(d.dot(k.d), -1, 1)) / k.size; if (a < 1) h -= k.depth * (1 - a * a); }
    return h * Math.hypot(d.x * stretch.x, d.y * stretch.y, d.z * stretch.z);
  };
  return { geo, radius, stretch, r };
}

/** Rachaduras acesas desenhadas por pixel (ruído 3D no espaço do objeto): linhas finas e nítidas. */
function crackMaterial(params: THREE.MeshStandardMaterialParameters) {
  const m = new THREE.MeshStandardMaterial(params);
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vObj;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vObj;
float mh(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float mn(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(mh(i), mh(i + vec3(1,0,0)), f.x), mix(mh(i + vec3(0,1,0)), mh(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(mh(i + vec3(0,0,1)), mh(i + vec3(1,0,1)), f.x), mix(mh(i + vec3(0,1,1)), mh(i + vec3(1,1,1)), f.x), f.y), f.z); }
float mf(vec3 p){ return (mn(p) * 0.6 + mn(p * 2.1) * 0.28 + mn(p * 4.3) * 0.12) * 2.0 - 1.0; }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  float c1 = 1.0 - smoothstep(0.0, 0.035, abs(mf(vObj * 2.6)));
  float c2 = 1.0 - smoothstep(0.0, 0.025, abs(mf(vObj * 5.3 + 7.0)));
  float crk = max(c1, c2 * 0.7);
  diffuseColor.rgb *= 1.0 - crk * 0.8;
  totalEmissiveRadiance *= crk;`);
  };
  m.customProgramCacheKey = () => 'meteor-cracks';
  return m;
}

/** Ponto na superfície na direção `d` (aproximado: o ruído fino fica de fora). */
const surf = (radius: (d: THREE.Vector3) => number, d: THREE.Vector3) => d.clone().multiplyScalar(radius(d) * 0.97);

function crystal(h: number, w: number) {
  const body = new THREE.CylinderGeometry(w, w * 1.05, h, 6, 1);
  body.translate(0, h / 2, 0);
  const tip = new THREE.ConeGeometry(w, w * 1.6, 6, 1);
  tip.translate(0, h + w * 0.8, 0);
  const g = mergeGeometries([body.toNonIndexed(), tip.toNonIndexed()])!;
  g.computeVertexNormals();
  return g;
}

function build(kind: MeteorKind, variant: number): THREE.Group {
  const seed = 101 + variant * 977 + kind.length * 31;
  const L = LOOK[kind];
  const { geo, radius, r } = rock(kind, seed, 5);
  const g = new THREE.Group();
  const mat = kind === 'nucleo'
    ? crackMaterial({ vertexColors: true, roughness: L.rough, metalness: L.metal, emissive: L.glow!, emissiveIntensity: 3.5 })
    : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: L.rough, metalness: L.metal });
  const body = new THREE.Mesh(geo, mat);
  body.name = 'rocha';
  g.add(body);
  const q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), d = new THREE.Vector3();
  const randDir = () => d.set(r() * 2 - 1, r() * 2 - 1, r() * 2 - 1).normalize();
  const parts: THREE.BufferGeometry[] = [];
  const place = (src: THREE.BufferGeometry, dir: THREE.Vector3, sink: number, s: THREE.Vector3, tilt = 0) => {
    const p = surf(radius, dir).multiplyScalar(1 - sink);
    const n = dir.clone();
    if (tilt) n.add(new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).multiplyScalar(tilt)).normalize();
    q.setFromUnitVectors(up, n);
    const m = new THREE.Matrix4().compose(p, q.multiply(new THREE.Quaternion().setFromAxisAngle(up, r() * 6.28)), s);
    parts.push(src.clone().applyMatrix4(m));
  };
  if (kind === 'ferroso') {
    // pepitas de metal brilhante meio enterradas
    const nug = new THREE.DodecahedronGeometry(1, 0);
    for (let i = 0; i < 22; i++) { const k = 0.05 + r() * 0.11; place(nug, randDir(), 0.02, new THREE.Vector3(k * 1.4, k, k * 1.1)); }
    const metal = new THREE.Mesh(mergeGeometries(parts.map((p) => p.toNonIndexed()))!, new THREE.MeshStandardMaterial({ color: 0xe0d6c6, metalness: 0.55, roughness: 0.3, emissive: 0x3a2a18, emissiveIntensity: 0.4, flatShading: true }));
    metal.geometry.computeVertexNormals();
    g.add(metal);
  } else if (kind === 'gelado') {
    // lascas de gelo translúcidas saindo da crosta
    const shard = new THREE.OctahedronGeometry(1, 0);
    for (let c = 0; c < 5; c++) {
      const center = randDir().clone();
      for (let i = 0; i < 5; i++) {
        const dir = center.clone().add(new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).multiplyScalar(0.5)).normalize();
        const k = 0.05 + r() * 0.08; place(shard, dir, 0.04, new THREE.Vector3(k, k * (2.5 + r() * 3), k), 0.8);
      }
    }
    g.add(new THREE.Mesh(mergeGeometries(parts.map((p) => p.toNonIndexed()))!, new THREE.MeshPhysicalMaterial({
      color: 0xbfeeff, roughness: 0.06, metalness: 0.1, emissive: 0x3aa8d0, emissiveIntensity: 0.55, transparent: true, opacity: 0.88, flatShading: true,
    })));
  } else if (kind === 'cristalino') {
    // dois ou três cachos de cristais hexagonais
    const clusters = 4 + Math.floor(r() * 3);
    for (let c = 0; c < clusters; c++) {
      const center = randDir().clone();
      const n = 5 + Math.floor(r() * 5);
      for (let i = 0; i < n; i++) {
        const dir = center.clone().add(new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).multiplyScalar(0.45)).normalize();
        const h = 0.3 + r() * (i === 0 ? 1.0 : 0.55), w = 0.07 + r() * 0.08;
        place(crystal(h, w), dir, 0.08, new THREE.Vector3(1, 1, 1), 0.7);
      }
    }
    g.add(new THREE.Mesh(mergeGeometries(parts)!, new THREE.MeshPhysicalMaterial({
      color: 0x6ff8e6, emissive: 0x00e0c4, emissiveIntensity: 1.1, roughness: 0.12, metalness: 0.05,
      transparent: true, opacity: 0.9, flatShading: true,
    })));
  } else {
    // núcleo: espinhos de obsidiana e pontos acesos
    const spike = new THREE.ConeGeometry(1, 1, 5, 1); spike.translate(0, 0.5, 0);
    for (let i = 0; i < 10; i++) { const k = 0.05 + r() * 0.06; place(spike, randDir(), 0.05, new THREE.Vector3(k, 0.2 + r() * 0.3, k), 0.5); }
    const obs = new THREE.Mesh(mergeGeometries(parts.map((p) => p.toNonIndexed()))!, new THREE.MeshStandardMaterial({ color: 0x1a1020, roughness: 0.2, metalness: 0.6, flatShading: true }));
    g.add(obs);
  }
  return g;
}

/** Cópia (geometria e material compartilhados) de uma das variações do tipo. */
export function meteorModel(kind: MeteorKind, pick = Math.random()): THREE.Group {
  const v = Math.min(VARIANTS - 1, Math.floor(pick * VARIANTS));
  const key = `${kind}:${v}`;
  let src = cache.get(key);
  if (!src) cache.set(key, (src = build(kind, v)));
  return src.clone(true);
}
