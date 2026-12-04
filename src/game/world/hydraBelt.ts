import * as THREE from 'three';

/**
 * Cinturão de asteroides de Hydra: rochas, gelo e pedaços de naves em órbita
 * em volta do planeta, mais uma faixa de poeira que dá a cor do anel de longe.
 * Tudo em unidades do raio do planeta (o globo é escalado pelo raio).
 * O cinturão gira devagar (órbita) — nada fica parado no espaço.
 */
export const BELT_IN = 1.3;
export const BELT_OUT = 1.9;
/** Inclinação do plano do cinturão (rad). Baixa o bastante para ele passar
 * sempre bem abaixo do plano de voo da plataforma. */
export const BELT_TILT = new THREE.Euler(0.22, 0, 0.14);
/** Uma volta completa leva 40 min. */
const ORBIT = (Math.PI * 2) / 2400;

/** Sorteio com semente: o mesmo cinturão para todo mundo. */
function seeded(seed: number) {
  let s = seed;
  return () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
}

/** Distribuição em faixas (anéis finos com vãos), igual à da poeira. */
const BANDS_GLSL = /* glsl */ `
float beltBands(float t) {
  float b = 0.55 + 0.45 * sin(t * 38.0 + sin(t * 11.0) * 2.4);
  float gap = smoothstep(0.02, 0.06, abs(t - 0.36)) * smoothstep(0.015, 0.05, abs(t - 0.71));
  float edge = smoothstep(0.0, 0.1, t) * smoothstep(1.0, 0.82, t);
  return b * gap * edge;
}
float beltHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
`;

function rockGeometry(detail: number, rand: () => number) {
  let geo: THREE.BufferGeometry = new THREE.IcosahedronGeometry(1, detail);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  // mesma deformação para vértices repetidos (sem rachaduras)
  const seen = new Map<string, number>();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const key = `${v.x.toFixed(3)},${v.y.toFixed(3)},${v.z.toFixed(3)}`;
    let k = seen.get(key);
    if (k === undefined) { k = 0.72 + rand() * 0.5; seen.set(key, k); }
    v.multiplyScalar(k);
    pos.setXYZ(i, v.x, v.y * 0.8, v.z);
  }
  geo = geo.index ? geo.toNonIndexed() : geo;
  geo.computeVertexNormals();
  return geo;
}

/** Raio sorteado concentrado no meio do cinturão, fugindo dos vãos. */
function beltRadius(rand: () => number) {
  for (;;) {
    const t = (rand() + rand() + rand()) / 3;
    if (Math.abs(t - 0.36) < 0.035 || Math.abs(t - 0.71) < 0.03) continue;
    return { t, r: BELT_IN + t * (BELT_OUT - BELT_IN) };
  }
}

function dustMaterial(opacity: number) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
    uniforms: { uOpacity: { value: opacity } },
    vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `${BANDS_GLSL}
uniform float uOpacity; varying vec3 vP;
void main(){
  float t = clamp((length(vP.xz) - ${BELT_IN.toFixed(2)}) / ${(BELT_OUT - BELT_IN).toFixed(2)}, 0.0, 1.0);
  float a = atan(vP.z, vP.x);
  float grain = 0.75 + 0.25 * beltHash(floor(vec2(a * 260.0, t * 70.0)));
  vec3 col = mix(vec3(0.42, 0.47, 0.55), vec3(0.78, 0.86, 0.94), 0.5 + 0.5 * sin(t * 9.0));
  gl_FragColor = vec4(col * grain, beltBands(t) * uOpacity);
}`,
  });
}

/** Faixa de poeira (anel plano no plano XZ), em unidades do raio. */
function dustRing(opacity: number) {
  const geo = new THREE.RingGeometry(BELT_IN, BELT_OUT, 256, 6);
  geo.rotateX(-Math.PI / 2);
  return new THREE.Mesh(geo, dustMaterial(opacity));
}

/** O cinturão completo, para o globo de Hydra no espaço. */
export function buildHydraBelt() {
  const rand = seeded(4242);
  const tilt = new THREE.Group();
  tilt.rotation.copy(BELT_TILT);
  const spin = new THREE.Group();
  tilt.add(spin);
  spin.add(dustRing(0.32));

  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3();
  const color = new THREE.Color();
  const scatter = (inst: THREE.InstancedMesh, size: [number, number], stretch: [number, number, number], tint: (c: THREE.Color) => void) => {
    for (let i = 0; i < inst.count; i++) {
      const { r } = beltRadius(rand);
      const a = rand() * Math.PI * 2;
      p.set(Math.cos(a) * r, (rand() - 0.5) * rand() * 0.035, Math.sin(a) * r);
      const k = size[0] + Math.pow(rand(), 2.2) * (size[1] - size[0]);
      s.set(k * stretch[0], k * stretch[1], k * stretch[2]);
      q.setFromEuler(e.set(rand() * 6.28, rand() * 6.28, rand() * 6.28));
      inst.setMatrixAt(i, m.compose(p, q, s));
      tint(color);
      inst.setColorAt(i, color);
    }
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.computeBoundingSphere();
    spin.add(inst);
  };
  const rockMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, metalness: 0.05, flatShading: true });
  // rocha escura e blocos de gelo
  const tintRock = (c: THREE.Color) => { if (rand() < 0.35) c.setHSL(0.56, 0.35, 0.62 + rand() * 0.2); else c.setHSL(0.58, 0.06, 0.28 + rand() * 0.18); };
  scatter(new THREE.InstancedMesh(rockGeometry(0, rand), rockMat, 1900), [0.004, 0.016], [1, 1, 1], tintRock);
  scatter(new THREE.InstancedMesh(rockGeometry(1, rand), rockMat, 160), [0.018, 0.045], [1, 1, 1], tintRock);
  // pedaços de naves presos no cinturão: chapas e seções de casco
  const hullMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55, metalness: 0.6, flatShading: true });
  const tintHull = (c: THREE.Color) => c.setHSL(0.58, 0.06, 0.3 + rand() * 0.2);
  scatter(new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), hullMat, 70), [0.006, 0.02], [2.6, 0.18, 1.2], tintHull);
  const section = new THREE.CylinderGeometry(1, 1, 1, 8, 1, true);
  scatter(new THREE.InstancedMesh(section, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55, metalness: 0.6, flatShading: true, side: THREE.DoubleSide }), 26), [0.008, 0.02], [0.45, 1.8, 0.45], tintHull);

  return {
    group: tilt,
    update(t: number) { spin.rotation.y = t * ORBIT; },
  };
}

/** Só a faixa de poeira, para Hydra vista no céu de outro planeta. */
export function buildHydraBeltBand(opacity = 0.5) {
  const tilt = new THREE.Group();
  tilt.rotation.copy(BELT_TILT);
  const ring = dustRing(opacity);
  tilt.add(ring);
  return { group: tilt, material: ring.material as THREE.ShaderMaterial };
}

/**
 * O cinturão visto do chão de Hydra: um arco largo atravessando o céu.
 * Modelo em escala: o centro do planeta fica `Rs` abaixo da câmera e o
 * cinturão, inclinado `beta`, sobe acima do horizonte do lado `az`.
 * Desenhado como o céu (antes do mundo, sem profundidade).
 */
export function buildHydraBeltArc(az: number) {
  const Rs = 300, beta = THREE.MathUtils.degToRad(60);
  const inner = 1.45, outer = 1.9;
  const geo = new THREE.RingGeometry(inner * Rs, outer * Rs, 360, 6);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false, fog: false, transparent: false, side: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    uniforms: { uA: { value: 1 } },
    vertexShader: 'varying vec3 vP; varying vec3 vDir; void main(){ vP = position; vec4 wp = modelMatrix * vec4(position, 1.0); vDir = wp.xyz - cameraPosition; gl_Position = projectionMatrix * viewMatrix * wp; }',
    fragmentShader: `${BANDS_GLSL}
uniform float uA; varying vec3 vP; varying vec3 vDir;
void main(){
  float t = clamp((length(vP.xz) - ${(inner * Rs).toFixed(1)}) / ${((outer - inner) * Rs).toFixed(1)}, 0.0, 1.0);
  float a = atan(vP.z, vP.x);
  float up = normalize(vDir).y;
  float horizon = smoothstep(0.015, 0.16, up);
  float grain = 0.75 + 0.25 * beltHash(floor(vec2(a * 900.0, t * 40.0)));
  float rock = step(0.985, beltHash(floor(vec2(a * 1800.0, t * 50.0))));
  // faixa larga e cheia, com poucos anéis mais claros e um vão escuro
  float soft = 0.62 + 0.38 * sin(t * 15.0 + sin(t * 6.0) * 2.0);
  float gap = 0.35 + 0.65 * smoothstep(0.02, 0.07, abs(t - 0.62));
  float edge = smoothstep(0.0, 0.18, t) * smoothstep(1.0, 0.78, t);
  vec3 col = mix(vec3(0.5, 0.58, 0.68), vec3(0.88, 0.94, 1.0), soft) * grain + rock * 0.45;
  gl_FragColor = vec4(col, clamp(soft * gap * edge * 0.8 + rock * edge * 0.5, 0.0, 1.0) * horizon * uA);
}`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  const D = new THREE.Vector3(Math.sin(az), 0, Math.cos(az));
  const n = new THREE.Vector3(0, Math.cos(beta), 0).addScaledVector(D, -Math.sin(beta)).normalize();
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), n);
  mesh.position.set(0, -Rs, 0);
  mesh.renderOrder = -9.2;
  mesh.frustumCulled = false;
  return { mesh, material: mat };
}
