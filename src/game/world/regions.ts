import * as THREE from 'three';
import { rand } from '../core/util';
import { glowTexture } from './Space';

export type RegionId = 'sucata' | 'gelo' | 'meteoros' | 'cemiterio' | 'morta' | 'anel';

export interface Region {
  id: RegionId;
  nome: string;
  descricao: string;
  center: THREE.Vector3;
  radius: number;
  cor: string;
  /** Multiplicadores de peso dos tipos de sucata. */
  debris: Partial<Record<'sucata' | 'cabo' | 'painel' | 'caixa' | 'gravador' | 'destroco', number>>;
  /** Multiplicadores de peso dos tipos de meteoro. */
  meteors: Partial<Record<'ferroso' | 'gelado' | 'cristalino' | 'nucleo', number>>;
  meteorRate: number;
  debrisPopulation: number;
}

/**
 * Mapa do Cinturão de Destroços Aurora. Cada região tem recursos
 * diferentes e um marco visível de longe para guiar a navegação.
 */
export const REGIONS: Region[] = [
  { id: 'sucata', nome: 'Campo de Sucata', descricao: 'Restos da Estação Aurora. Sucata farta e segura.', center: new THREE.Vector3(0, 0, 0), radius: 650, cor: '#9fc6d6', debris: {}, meteors: {}, meteorRate: 1, debrisPopulation: 46 },
  { id: 'gelo', nome: 'Nuvem de Gelo', descricao: 'Cometas partidos. Gelo e hidrogênio por toda parte.', center: new THREE.Vector3(1500, 0, -500), radius: 520, cor: '#a9ecff', debris: { sucata: 0.5, caixa: 1.5 }, meteors: { gelado: 5, ferroso: 0.5 }, meteorRate: 1.8, debrisPopulation: 29 },
  { id: 'meteoros', nome: 'Nuvem de Meteoros', descricao: 'Rochas por todo lado. Ricas em ferro, níquel e cristais — e perigosas.', center: new THREE.Vector3(-1400, 0, -1300), radius: 560, cor: '#ffb070', debris: { sucata: 0.4 }, meteors: { ferroso: 2, cristalino: 3, nucleo: 1.5 }, meteorRate: 3, debrisPopulation: 20 },
  { id: 'cemiterio', nome: 'Cemitério de Naves', descricao: 'Cascos de naves mortas. Destroços com plantas e gravações.', center: new THREE.Vector3(200, 0, -2500), radius: 620, cor: '#c9b38a', debris: { destroco: 5, gravador: 4, painel: 2, cabo: 1.5 }, meteors: { nucleo: 1.5 }, meteorRate: 0.8, debrisPopulation: 56 },
  { id: 'morta', nome: 'Zona Morta', descricao: 'Nenhuma estrela atrás. Os registros falam dos Vazios.', center: new THREE.Vector3(2300, 0, -2900), radius: 520, cor: '#b48cff', debris: { sucata: 0.3, caixa: 0.3 }, meteors: { nucleo: 6, cristalino: 2 }, meteorRate: 1.2, debrisPopulation: 12 },
  { id: 'anel', nome: 'Anel Fantasma', descricao: 'A estrutura que não deveria existir. A origem do sinal.', center: new THREE.Vector3(0, 80, -4800), radius: 700, cor: '#f2f2ff', debris: { sucata: 0.2 }, meteors: { nucleo: 3 }, meteorRate: 0.6, debrisPopulation: 9 },
];

/** Região que contém o ponto (ou null = espaço vazio entre regiões). */
export function regionAt(p: THREE.Vector3): Region | null {
  let best: Region | null = null;
  let bestD = Infinity;
  for (const r of REGIONS) {
    const d = Math.hypot(p.x - r.center.x, p.z - r.center.z);
    if (d < r.radius && d < bestD) { best = r; bestD = d; }
  }
  return best;
}

/** Espaço entre regiões: pouca coisa flutuando. */
export const DEEP_SPACE: Region = {
  id: 'sucata', nome: 'Espaço aberto', descricao: 'Vazio entre as regiões.', center: new THREE.Vector3(), radius: 0, cor: '#6f97a6',
  debris: { destroco: 0.3, gravador: 0.3 }, meteors: {}, meteorRate: 0.5, debrisPopulation: 15,
};

/** Marcos visuais de cada região (vistos de muito longe). */
export function buildLandmarks(scene: THREE.Scene) {
  const group = new THREE.Group();
  scene.add(group);
  const animated: ((t: number) => void)[] = [];

  // Nuvem de Gelo: enxame de cristais brilhantes
  {
    const r = REGIONS[1];
    const n = 1800;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const v = new THREE.Vector3().randomDirection().multiplyScalar(Math.pow(Math.random(), 0.6) * 380);
      v.y *= 0.35;
      pos.set([r.center.x + v.x, 40 + v.y, r.center.z + v.z], i * 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    group.add(new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xbfefff, size: 2.2, map: glowTexture('#dff6ff'), sizeAttenuation: true, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false })));
  }

  // Nuvem de Meteoros: poeira cor de ferrugem (sem rochas paradas: os
  // asteroides do jogo são só os que passam perto da plataforma e os da chuva)
  {
    const r = REGIONS[2];
    const n = 1400;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const v = new THREE.Vector3().randomDirection().multiplyScalar(Math.pow(Math.random(), 0.6) * 420);
      v.y *= 0.4;
      pos.set([r.center.x + v.x, 30 + v.y, r.center.z + v.z], i * 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    group.add(new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xffb070, size: 2.6, map: glowTexture('#ffc89a'), sizeAttenuation: true, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false })));
  }

  // Cemitério de Naves: cascos gigantes
  {
    const r = REGIONS[3];
    const hull = new THREE.MeshStandardMaterial({ color: 0x4b525a, metalness: 0.6, roughness: 0.6 });
    const lights = new THREE.MeshBasicMaterial({ color: 0xffb020 });
    for (let i = 0; i < 9; i++) {
      const ship = new THREE.Group();
      const len = rand(60, 160);
      const body = new THREE.Mesh(new THREE.CylinderGeometry(len * 0.12, len * 0.16, len, 10, 1), hull);
      body.rotation.z = Math.PI / 2;
      ship.add(body);
      const tower = new THREE.Mesh(new THREE.BoxGeometry(len * 0.2, len * 0.18, len * 0.12), hull);
      tower.position.set(len * 0.1, len * 0.14, 0);
      ship.add(tower);
      for (let k = 0; k < 6; k++) {
        const l = new THREE.Mesh(new THREE.SphereGeometry(len * 0.012, 6, 4), lights);
        l.position.set(rand(-len / 2, len / 2), len * 0.16, rand(-len * 0.1, len * 0.1));
        ship.add(l);
      }
      const v = new THREE.Vector3(rand(-1, 1), 0, rand(-1, 1)).normalize().multiplyScalar(rand(120, 450));
      ship.position.set(r.center.x + v.x, rand(-60, 90), r.center.z + v.z);
      ship.rotation.set(rand(-0.5, 0.5), rand(0, Math.PI), rand(-0.6, 0.6));
      group.add(ship);
    }
  }

  // Zona Morta: esfera escura com borda violeta
  {
    const r = REGIONS[4];
    const dark = new THREE.Mesh(new THREE.SphereGeometry(260, 48, 24), new THREE.MeshBasicMaterial({ color: 0x000000 }));
    dark.position.set(r.center.x, 60, r.center.z);
    group.add(dark);
    const rim = new THREE.Mesh(new THREE.SphereGeometry(275, 48, 24), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.BackSide,
      vertexShader: 'varying vec3 vN; varying vec3 vV; void main(){ vN = normalize(normalMatrix*normal); vec4 mv = modelViewMatrix*vec4(position,1.0); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }',
      fragmentShader: 'varying vec3 vN; varying vec3 vV; void main(){ float f = pow(clamp(1.0 - abs(dot(vN, vV)), 0.0, 1.0), 3.0); gl_FragColor = vec4(0.6, 0.35, 1.0, f * 0.9); }',
    }));
    rim.position.copy(dark.position);
    group.add(rim);
  }

  // Anel Fantasma: o anel colossal que emite o sinal
  {
    const r = REGIONS[5];
    const ring = new THREE.Group();
    ring.position.copy(r.center);
    ring.rotation.set(0.35, 0.4, 0);
    const body = new THREE.Mesh(new THREE.TorusGeometry(320, 22, 24, 160), new THREE.MeshStandardMaterial({ color: 0xd8dcf0, metalness: 0.8, roughness: 0.25, emissive: 0x3a2a6a, emissiveIntensity: 0.6 }));
    ring.add(body);
    const glowRing = new THREE.Mesh(new THREE.TorusGeometry(320, 4, 12, 200), new THREE.MeshBasicMaterial({ color: 0xc8b8ff }));
    glowRing.position.z = 22;
    ring.add(glowRing);
    const inner = new THREE.Mesh(new THREE.CircleGeometry(298, 96), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      uniforms: { uTime: { value: 0 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: 'uniform float uTime; varying vec2 vUv; void main(){ vec2 p = vUv - 0.5; float r = length(p) * 2.0; float a = atan(p.y, p.x); float s = 0.5 + 0.5 * sin(a * 6.0 + r * 18.0 - uTime * 1.5); float alpha = smoothstep(1.0, 0.2, r) * (0.08 + 0.18 * s); gl_FragColor = vec4(mix(vec3(0.5,0.4,1.0), vec3(0.9,0.95,1.0), s), alpha); }',
    }));
    ring.add(inner);
    group.add(ring);
    animated.push((t) => { (inner.material as THREE.ShaderMaterial).uniforms.uTime.value = t; ring.rotation.z = t * 0.01; });
  }

  return { group, update: (t: number) => animated.forEach((f) => f(t)) };
}
