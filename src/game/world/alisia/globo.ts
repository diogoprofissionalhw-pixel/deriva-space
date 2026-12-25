import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Alísia vista do espaço, para combinar com o que há embaixo: ilhas de pedra com mata em cima,
 * cipós pendurados e um fio de cachoeira, e uma casca de nuvens que gira devagar em volta
 * do globo (some quando a nave chega perto, para não atravessar a plataforma).
 */
let partes: [THREE.BufferGeometry, THREE.Material][] | null = null;

/** Ilha flutuante de ~15 m de raio, com o gramado em y = 0. */
export function ilhaPartes(): [THREE.BufferGeometry, THREE.Material][] {
  if (partes) return partes;
  let s = 71;
  const R = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const limpa = (g: THREE.BufferGeometry) => { const n = g.index ? g.toNonIndexed() : g; n.deleteAttribute('uv'); return n; };
  const mat = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial({ flatShading: true, roughness: 0.88, ...o });
  // pedra: cone de cabeça para baixo, torto e facetado
  const pedra = new THREE.CylinderGeometry(15, 1.6, 22, 13, 6), p = pedra.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i), k = 1 + 0.16 * Math.sin(Math.atan2(p.getZ(i), p.getX(i)) * 3 + y * 0.3) + 0.1 * Math.sin(Math.atan2(p.getZ(i), p.getX(i)) * 7);
    p.setX(i, p.getX(i) * k + (11 - y) * 0.1); p.setZ(i, p.getZ(i) * k);
  }
  pedra.translate(0, -11.6, 0);
  const grama = new THREE.CylinderGeometry(14.2, 15.8, 1.8, 13).translate(0, -0.9, 0);
  const troncos: THREE.BufferGeometry[] = [], copas: THREE.BufferGeometry[] = [], cipos: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 7; i++) {
    const a = i * 0.9 + R(), d = 2 + R() * 9, x = Math.cos(a) * d, z = Math.sin(a) * d, h = 3 + R() * 3;
    troncos.push(limpa(new THREE.CylinderGeometry(0.3, 0.5, h, 5).translate(x, h / 2, z)));
    copas.push(limpa(new THREE.IcosahedronGeometry(2.2 + R() * 1.2, 1).scale(1, 0.75, 1).translate(x, h + 1, z)));
  }
  for (let i = 0; i < 12; i++) { const a = i * 0.52 + R() * 0.3, h = 6 + R() * 14; cipos.push(limpa(new THREE.CylinderGeometry(0.16, 0.05, h, 4).translate(Math.cos(a) * 15, -h / 2 - 0.6, Math.sin(a) * 15))); }
  const queda = limpa(new THREE.CylinderGeometry(1.1, 2.4, 46, 7, 1, true).translate(16.2, -23.5, 0));
  partes = [
    [limpa(pedra), mat({ color: 0x8b867a })],
    [mergeGeometries([limpa(grama), ...copas])!, mat({ color: 0x6a9c40 })],
    [mergeGeometries([...troncos, ...cipos])!, mat({ color: 0x4c5a2c })],
    [queda, mat({ color: 0xe6f6ff, emissive: 0x6a9ab8, emissiveIntensity: 0.5, transparent: true, opacity: 0.62, depthWrite: false })],
  ];
  return partes;
}

/** Ilhas grandes espalhadas em volta do globo (raio 1), longe do topo e da base, por onde a nave passa. */
export function arquipelago(raio: number): THREE.InstancedMesh[] {
  const ms: THREE.Matrix4[] = [], up = new THREE.Vector3(0, 1, 0), d = new THREE.Vector3(), q = new THREE.Quaternion(), giro = new THREE.Quaternion();
  let s = 4021;
  const R = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  for (let grupo = 0; grupo < 17; grupo++) {
    const y0 = (R() * 2 - 1) * 0.68, a0 = grupo * 2.4 + R() * 0.5;
    for (let i = 0, n = 3 + Math.floor(R() * 5); i < n; i++) {
      const y = THREE.MathUtils.clamp(y0 + (R() - 0.5) * 0.2, -0.74, 0.74), a = a0 + (R() - 0.5) * 0.28, r = Math.sqrt(1 - y * y);
      d.set(Math.cos(a) * r, y, Math.sin(a) * r);
      q.setFromUnitVectors(up, d).multiply(giro.setFromAxisAngle(up, R() * 6.28));
      const e = (1.6 + R() * R() * 3.4) / raio;
      ms.push(new THREE.Matrix4().compose(d.clone().multiplyScalar(1 + (120 + R() * 130) / raio), q, new THREE.Vector3(e, e, e)));
    }
  }
  return ilhaPartes().map(([g, m]) => {
    const inst = new THREE.InstancedMesh(g, m, ms.length);
    ms.forEach((x, i) => inst.setMatrixAt(i, x));
    inst.computeBoundingSphere();
    return inst;
  });
}

/** Casca de nuvens em volta do globo (raio 1): bancos macios que giram e se desfazem. */
export function nuvensGlobo(raio: number) {
  const u = { uT: { value: 0 }, uK: { value: 1 }, uSol: { value: new THREE.Vector3(0.4, 0.6, 0.6).normalize() } };
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1 + 95 / raio, 72, 40), new THREE.ShaderMaterial({
    uniforms: u, transparent: true, depthWrite: false,
    vertexShader: 'varying vec3 vP, vN; void main(){ vP = normalize(position); vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */ `
      uniform float uT, uK; uniform vec3 uSol; varying vec3 vP, vN;
      float h(vec3 p){ p = fract(p * vec3(123.34, 456.21, 345.17)); p += dot(p, p.yzx + 45.32); return fract((p.x + p.y) * p.z); }
      float n(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(mix(h(i), h(i + vec3(1,0,0)), f.x), mix(h(i + vec3(0,1,0)), h(i + vec3(1,1,0)), f.x), f.y), mix(mix(h(i + vec3(0,0,1)), h(i + vec3(1,0,1)), f.x), mix(h(i + vec3(0,1,1)), h(i + vec3(1,1,1)), f.x), f.y), f.z); }
      void main(){
        float a = uT * 0.004; vec3 p = vec3(vP.x * cos(a) - vP.z * sin(a), vP.y, vP.x * sin(a) + vP.z * cos(a));
        vec3 q = p * vec3(4.0, 7.0, 4.0) + vec3(uT * 0.006, 0.0, 3.0);
        float f = n(q) * 0.5 + n(q * 2.1 + 5.0) * 0.28 + n(q * 4.7 + uT * 0.01) * 0.15 + n(q * 10.0) * 0.07;
        float c = smoothstep(0.52, 0.72, f) * 0.82 * uK;
        if (c < 0.004) discard;
        float l = 0.42 + 0.58 * clamp(dot(vN, uSol) * 0.7 + 0.45, 0.0, 1.0);
        gl_FragColor = vec4(vec3(0.95, 0.98, 1.0) * l, c);
      }`,
  }));
  return {
    mesh,
    update(t: number, alt: number) {
      u.uT.value = t;
      u.uK.value = THREE.MathUtils.smoothstep(alt, 380, 900);
      mesh.visible = u.uK.value > 0.01;
    },
  };
}
