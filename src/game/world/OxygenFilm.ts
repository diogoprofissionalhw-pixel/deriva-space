import * as THREE from 'three';
import { CELL, type Platform } from '../platform/Platform';

const HALF = CELL / 2;
/** Altura da película: 2 blocos acima do piso. */
export const FILM_HEIGHT = CELL * 2;

const vertex = /* glsl */ `
  attribute float aKind;
  varying vec2 vUv; varying float vKind;
  void main() {
    vUv = uv; vKind = aKind;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`;
const fragment = /* glsl */ `
  uniform float uTime; uniform float uStrength; uniform vec3 uColor;
  varying vec2 vUv; varying float vKind;
  void main() {
    float a;
    if (vKind < 0.5) {
      // parede: brilho forte junto ao piso que some para cima, linha no topo e varredura suave
      // (clamp: na borda o vUv passa um pouco de 1 e pow de negativo dá NaN/valores absurdos → tela preta)
      float base = pow(clamp(1.0 - vUv.y, 0.0, 1.0), 2.2) * 0.32;
      float top = smoothstep(0.965, 1.0, vUv.y) * 0.55;
      float seam = smoothstep(0.985, 1.0, abs(vUv.x * 2.0 - 1.0)) * 0.35;
      float scan = smoothstep(0.985, 1.0, fract(vUv.y * 3.0 - uTime * 0.25)) * 0.12;
      a = base + top + seam + scan + 0.025;
    } else {
      // teto: quase invisível, com o contorno de cada base
      vec2 e = min(vUv, 1.0 - vUv);
      float border = smoothstep(0.035, 0.0, min(e.x, e.y)) * 0.3;
      a = 0.012 + border;
    }
    gl_FragColor = vec4(uColor, clamp(a * uStrength, 0.0, 1.0));
  }`;

interface Column { x: number; y: number; z: number; base: number; h: number }

/**
 * Película de oxigênio em forma de caixa: sobre cada placa de piso que
 * tenha o topo livre, com 2 blocos de altura. Paredes só nas bordas
 * externas; no teto, o contorno de cada base. Dentro dela Kael respira;
 * fora (caindo ou fora da plataforma), perde oxigênio. Sem O₂ no tanque
 * da plataforma, a película se apaga.
 */
export class OxygenFilm {
  readonly mesh: THREE.Mesh;
  private mat: THREE.ShaderMaterial;
  private columns: Column[] = [];
  private signature = '';
  strength = 1;

  constructor(private platform: Platform) {
    this.mat = new THREE.ShaderMaterial({
      vertexShader: vertex, fragmentShader: fragment, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: { uTime: { value: 0 }, uStrength: { value: 1 }, uColor: { value: new THREE.Color(0x48c8ff) } },
    });
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), this.mat);
    this.mesh.renderOrder = 10;
    this.mesh.frustumCulled = false;
    platform.group.add(this.mesh);
  }

  /** O ponto (mundo) está dentro de alguma coluna da película? */
  contains(p: THREE.Vector3): boolean {
    if (this.strength < 0.3) return false;
    const l = this.platform.group.worldToLocal(p.clone());
    for (const c of this.columns) {
      if (Math.abs(l.x - c.x * CELL) <= HALF + 0.05 && Math.abs(l.z - c.z * CELL) <= HALF + 0.05 && l.y >= c.base - 0.2 && l.y <= c.base + c.h) return true;
    }
    return false;
  }

  private rebuild() {
    const p = this.platform;
    this.columns = [];
    for (const c of p.cells.values()) {
      if ((c.type !== 'estrutura' && c.type !== 'rede' && c.type !== 'fosso') || p.isFloor(c.x, c.y + 1, c.z)) continue;
      // limita a altura se houver outro piso logo acima
      const h = p.isFloor(c.x, c.y + 2, c.z) ? CELL : FILM_HEIGHT;
      this.columns.push({ x: c.x, y: c.y, z: c.z, base: c.y * CELL + HALF, h });
    }
    const has = (x: number, y: number, z: number) => this.columns.some((c) => c.x === x && c.y === y && c.z === z);
    const pos: number[] = [];
    const uv: number[] = [];
    const kind: number[] = [];
    const quad = (a: number[], b: number[], c: number[], d: number[], k: number) => {
      pos.push(...a, ...b, ...c, ...a, ...c, ...d);
      uv.push(0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1);
      for (let i = 0; i < 6; i++) kind.push(k);
    };
    // um pouco para dentro da coluna: no plano exato das faces dos blocos vizinhos
    // (paredes, piso de cima) a película briga com elas na profundidade e pisca
    const E = HALF - 0.015;
    for (const c of this.columns) {
      const cx = c.x * CELL, cz = c.z * CELL, y0 = c.base, y1 = c.base + c.h - 0.02;
      // paredes nas bordas sem vizinho
      if (!has(c.x + 1, c.y, c.z)) quad([cx + E, y0, cz - HALF], [cx + E, y0, cz + HALF], [cx + E, y1, cz + HALF], [cx + E, y1, cz - HALF], 0);
      if (!has(c.x - 1, c.y, c.z)) quad([cx - E, y0, cz + HALF], [cx - E, y0, cz - HALF], [cx - E, y1, cz - HALF], [cx - E, y1, cz + HALF], 0);
      if (!has(c.x, c.y, c.z + 1)) quad([cx + HALF, y0, cz + E], [cx - HALF, y0, cz + E], [cx - HALF, y1, cz + E], [cx + HALF, y1, cz + E], 0);
      if (!has(c.x, c.y, c.z - 1)) quad([cx - HALF, y0, cz - E], [cx + HALF, y0, cz - E], [cx + HALF, y1, cz - E], [cx - HALF, y1, cz - E], 0);
      // teto
      quad([cx - HALF, y1, cz - HALF], [cx + HALF, y1, cz - HALF], [cx + HALF, y1, cz + HALF], [cx - HALF, y1, cz + HALF], 1);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setAttribute('aKind', new THREE.Float32BufferAttribute(kind, 1));
    this.mesh.geometry.dispose();
    this.mesh.geometry = geo;
  }

  update(time: number, platformOxygen: number) {
    const target = platformOxygen > 1 ? 1 : 0;
    this.strength += (target - this.strength) * 0.02;
    this.mat.uniforms.uTime.value = time;
    this.mat.uniforms.uStrength.value = this.strength;
    const sig = [...this.platform.cells.values()].filter((c) => c.type === 'estrutura' || c.type === 'rede' || c.type === 'fosso').map((c) => c.key).join(';');
    if (sig !== this.signature) { this.signature = sig; this.rebuild(); }
  }
}
