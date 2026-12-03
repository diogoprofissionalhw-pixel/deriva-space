import * as THREE from 'three';

export type PlanetId = 'cinza' | 'hydra' | 'vesper';

export interface PlanetDef {
  id: PlanetId;
  nome: string;
  tipo: string;
  descricao: string;
  /** Centro do planeta no espaço (bem longe do Campo de Sucata). */
  pos: THREE.Vector3;
  raio: number;
  /** Cores do globo visto do espaço. */
  cores: [string, string, string];
  atmosfera: number | null;
  /** Superfície */
  gravidade: number;
  /** Multiplicador de consumo do O₂ do traje fora da película (0 = ar respirável). */
  consumoO2: number;
  /** Temperatura do ar fora da película (°C). */
  temperatura: number;
  ceu: number;
  neblina: number;
  neblinaDensidade: number;
  verEstrelas: boolean;
  chao: [number, number, number];
  relevo: number;
  /** Recursos que podem ser puxados do chão [item, peso]. */
  recursos: [string, number][];
}

export const PLANETS: PlanetDef[] = [
  {
    id: 'cinza', nome: 'Cinza', tipo: 'Lua rochosa', descricao: 'Poeira cinza, crateras e gravidade baixíssima. Rica em metais.',
    pos: new THREE.Vector3(-3400, 300, 4800), raio: 900, cores: ['#8a8d93', '#5d6067', '#b5b8bd'], atmosfera: null,
    gravidade: 3.2, consumoO2: 1, temperatura: -40, ceu: 0x05060a, neblina: 0x05060a, neblinaDensidade: 0.0006, verEstrelas: true,
    chao: [0x6c6f75, 0x8e9198, 0x4f5258], relevo: 9,
    recursos: [['ferro', 5], ['niquel', 3], ['sucata', 3], ['cristal', 1]],
  },
  {
    id: 'hydra', nome: 'Hydra', tipo: 'Mundo gelado', descricao: 'Planícies de gelo azul sob névoa fria. Água e hidrogênio em abundância.',
    pos: new THREE.Vector3(8400, -400, 5400), raio: 1500, cores: ['#dff4ff', '#8fc8e8', '#ffffff'], atmosfera: 0x9fd8ff,
    gravidade: 7.5, consumoO2: 0.6, temperatura: -55, ceu: 0x9cc7e0, neblina: 0xb8d9ec, neblinaDensidade: 0.006, verEstrelas: false,
    chao: [0xdcecf5, 0xa9cfe6, 0xf6fbff], relevo: 14,
    recursos: [['gelo', 6], ['hidrogenio', 3], ['cristal', 1]],
  },
  {
    id: 'vesper', nome: 'Vesper', tipo: 'Selva alienígena', descricao: 'Flora bioluminescente e ar respirável. Frutos, cristais e minério do núcleo.',
    pos: new THREE.Vector3(-9000, 700, -12800), raio: 2000, cores: ['#5a2a8a', '#1fb8a8', '#ff6ae6'], atmosfera: 0xb07cff,
    gravidade: 9.5, consumoO2: 0, temperatura: 24, ceu: 0x2a1240, neblina: 0x3a1a5a, neblinaDensidade: 0.009, verEstrelas: false,
    chao: [0x2a1f3d, 0x3d2a5a, 0x1f4a48], relevo: 11,
    recursos: [['fruta', 5], ['cristal', 3], ['nucleo', 2], ['agua', 2]],
  },
];

export const planetById = (id: string) => PLANETS.find((p) => p.id === id);

/** Textura procedural do globo (crateras, faixas de nuvens ou padrões luminosos). */
function globeTexture(p: PlanetDef): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 256;
  const g = c.getContext('2d')!;
  const grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, p.cores[0]); grad.addColorStop(0.5, p.cores[1]); grad.addColorStop(1, p.cores[0]);
  g.fillStyle = grad; g.fillRect(0, 0, 512, 256);
  let s = 7;
  const R = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  if (p.id === 'cinza') {
    for (let i = 0; i < 160; i++) {
      const x = R() * 512, y = R() * 256, r = 2 + R() * R() * 22;
      g.fillStyle = 'rgba(40,42,48,0.35)'; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
      g.strokeStyle = 'rgba(220,222,228,0.25)'; g.lineWidth = 1.5; g.beginPath(); g.arc(x - 1, y - 1, r, 0, 7); g.stroke();
    }
  } else if (p.id === 'hydra') {
    for (let i = 0; i < 70; i++) {
      g.fillStyle = `rgba(255,255,255,${0.15 + R() * 0.3})`;
      g.fillRect(0, R() * 256, 512, 2 + R() * 10);
    }
    for (let i = 0; i < 40; i++) { g.fillStyle = 'rgba(120,180,220,0.3)'; g.beginPath(); g.ellipse(R() * 512, R() * 256, 30 + R() * 50, 6 + R() * 10, 0, 0, 7); g.fill(); }
  } else {
    for (let i = 0; i < 90; i++) {
      g.strokeStyle = R() < 0.5 ? 'rgba(31,184,168,0.55)' : 'rgba(255,106,230,0.45)';
      g.lineWidth = 1 + R() * 3;
      g.beginPath();
      let x = R() * 512, y = R() * 256;
      g.moveTo(x, y);
      for (let k = 0; k < 6; k++) { x += (R() - 0.5) * 60; y += (R() - 0.5) * 30; g.lineTo(x, y); }
      g.stroke();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Globo com textura e, se houver ar, o brilho da atmosfera em volta (raio 1). */
function makeGlobe(p: PlanetDef, glow = 0) {
  const g = new THREE.Group();
  const tex = globeTexture(p);
  const lit = p.id === 'vesper' ? 0.35 : glow;
  const globe = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 32), new THREE.MeshStandardMaterial({
    map: tex, roughness: 0.9, metalness: 0,
    emissive: lit ? 0xffffff : 0x000000, emissiveMap: lit ? tex : null, emissiveIntensity: lit,
  }));
  g.add(globe);
  if (p.atmosfera !== null) {
    const atm = new THREE.Mesh(new THREE.SphereGeometry(1.08, 48, 24), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.BackSide,
      uniforms: { uColor: { value: new THREE.Color(p.atmosfera) } },
      vertexShader: 'varying vec3 vN; varying vec3 vV; void main(){ vN = normalize(normalMatrix*normal); vec4 mv = modelViewMatrix*vec4(position,1.0); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }',
      fragmentShader: 'uniform vec3 uColor; varying vec3 vN; varying vec3 vV; void main(){ float f = pow(1.0 - abs(dot(vN, vV)), 2.5); gl_FragColor = vec4(uColor, f); }',
    }));
    g.add(atm);
  }
  return { g, globe };
}

/**
 * Globos dos planetas vistos do espaço. Quando estão além do alcance da
 * câmera, são desenhados mais perto e menores, na mesma direção e com o
 * mesmo tamanho aparente (impostor) — assim aparecem mesmo a 16 km.
 */
export function buildPlanetGlobes(scene: THREE.Scene) {
  const group = new THREE.Group();
  scene.add(group);
  const items = PLANETS.map((p) => {
    const { g, globe } = makeGlobe(p);
    group.add(g);
    return { p, g, globe };
  });
  const MAX = 7000;
  return {
    group,
    update(cam: THREE.Vector3, time: number) {
      for (const { p, g, globe } of items) {
        const d = cam.distanceTo(p.pos);
        const k = d > MAX ? MAX / d : 1;
        g.position.copy(cam).lerp(p.pos, k);
        g.scale.setScalar(p.raio * k);
        globe.rotation.y = time * 0.003;
      }
    },
  };
}

/** Distância (m) em que os planetas do céu são desenhados, em volta da câmera. */
const SKY_R = 800;

/**
 * Os outros planetas no céu de quem está num planeta. Fixos: a direção na
 * horizontal é a de verdade, a altura no céu é escolhida para ficarem à vista
 * (o mais perto mais alto) e o tamanho é o aparente. Em planeta com ar ficam
 * pálidos, como uma lua de dia.
 */
export function buildSkyPlanets(scene: THREE.Scene) {
  const group = new THREE.Group();
  group.visible = false;
  scene.add(group);
  const items = PLANETS.map((p) => {
    const { g, globe } = makeGlobe(p, 0.28);
    g.traverse((o) => {
      o.renderOrder = -9;
      const m = (o as THREE.Mesh).material as (THREE.Material & { fog?: boolean }) | undefined;
      if (m) { m.depthWrite = false; m.fog = false; }
    });
    group.add(g);
    return { p, g, globe, mat: globe.material as THREE.MeshStandardMaterial };
  });
  return {
    group,
    /** Mostra o céu visto de `home` (ou esconde, no espaço). */
    show(home: PlanetDef | null) {
      group.visible = !!home;
      if (!home) return;
      const others = items.filter((i) => i.p !== home).sort((a, b) => a.p.pos.distanceTo(home.pos) - b.p.pos.distanceTo(home.pos));
      for (const i of items) i.g.visible = i.p !== home;
      others.forEach((i, n) => {
        const d = i.p.pos.clone().sub(home.pos);
        const az = Math.atan2(d.x, d.z);
        const el = n === 0 ? 0.42 : 0.24;
        const dir = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
        const ang = Math.asin(Math.min(0.5, i.p.raio / d.length()));
        i.g.position.copy(dir).multiplyScalar(SKY_R);
        i.g.scale.setScalar(SKY_R * Math.tan(ang));
        const pale = home.atmosfera !== null;
        i.mat.transparent = pale;
        i.mat.opacity = pale ? 0.55 : 1;
        i.mat.needsUpdate = true;
      });
    },
    update(cam: THREE.Vector3, time: number) {
      if (!group.visible) return;
      group.position.copy(cam);
      for (const i of items) i.globe.rotation.y = time * 0.003;
    },
  };
}
