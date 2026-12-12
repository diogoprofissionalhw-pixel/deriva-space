import * as THREE from 'three';

/** Céu procedural: estrelas, nebulosa em gradiente, sol distante e luzes. */
export class Space {
  /** Céu, estrelas e sol acompanham a câmera (a plataforma viaja pelo Cinturão). */
  readonly sky = new THREE.Group();
  /** Sol (luz direcional), luz do céu e luz de preenchimento: cada planeta troca (ver `SurfaceMood`). */
  readonly light: THREE.DirectionalLight;
  readonly hemi: THREE.HemisphereLight;
  readonly fill: THREE.DirectionalLight;
  /** Disco e brilho do sol no céu. */
  readonly sun: THREE.Mesh;
  readonly halo: THREE.Sprite;
  /** Nebulosa e estrelas (o céu de um planeta com ar as cobre em parte). */
  readonly nebula: THREE.Mesh;
  readonly stars: THREE.Points;
  /** Direção do sol no espaço. */
  static readonly SUN_DIR = new THREE.Vector3(0.6, 0.35, -0.7).normalize();
  /** Direção do sol agora (para a luz e as sombras). */
  readonly sunDir = new THREE.Vector3();

  constructor(scene: THREE.Scene) {
    scene.background = new THREE.Color(0x02030a);
    scene.add(this.sky);
    const skyAdd = (o: THREE.Object3D) => this.sky.add(o);

    // nebulosa: esfera grande com textura de canvas gerada
    const c = document.createElement('canvas');
    c.width = 1024; c.height = 512;
    const g = c.getContext('2d')!;
    g.fillStyle = '#02030a'; g.fillRect(0, 0, c.width, c.height);
    const blobs: [number, number, number, string][] = [
      [0.2, 0.45, 260, 'rgba(40,90,180,0.35)'], [0.55, 0.55, 320, 'rgba(120,40,160,0.25)'],
      [0.8, 0.4, 220, 'rgba(0,170,200,0.18)'], [0.4, 0.3, 160, 'rgba(200,80,120,0.12)'],
    ];
    for (const [x, y, r, col] of blobs) {
      const grad = g.createRadialGradient(x * c.width, y * c.height, 0, x * c.width, y * c.height, r);
      grad.addColorStop(0, col); grad.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = grad; g.fillRect(0, 0, c.width, c.height);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.nebula = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 16), new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide, depthWrite: false }));
    skyAdd(this.nebula);

    // estrelas
    const n = 4000;
    const pos = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const v = new THREE.Vector3().randomDirection().multiplyScalar(800);
      pos.set([v.x, v.y, v.z], i * 3);
      const t = Math.random();
      const c3 = new THREE.Color().setHSL(t < 0.2 ? 0.08 : t < 0.5 ? 0.6 : 0, t < 0.5 ? 0.5 : 0, 0.7 + Math.random() * 0.3);
      col.set([c3.r, c3.g, c3.b], i * 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.stars = new THREE.Points(geo, new THREE.PointsMaterial({ size: 1.6, sizeAttenuation: false, vertexColors: true, depthWrite: false }));
    skyAdd(this.stars);

    // sol distante
    this.sun = new THREE.Mesh(new THREE.SphereGeometry(14, 24, 12), new THREE.MeshBasicMaterial({ color: 0xfff1c9 }));
    skyAdd(this.sun);
    this.halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture('#ffe3a3'), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.halo.scale.setScalar(160);
    skyAdd(this.halo);

    // o céu não pega névoa: quem cuida da atmosfera de cada planeta é a cúpula dele
    this.sky.traverse((o) => {
      o.renderOrder = -10;
      const m = (o as THREE.Mesh).material as (THREE.Material & { fog?: boolean }) | undefined;
      if (m) { m.depthWrite = false; m.fog = false; }
    });
    this.light = new THREE.DirectionalLight(0xfff0d8, 2.2);
    scene.add(this.light);
    this.hemi = new THREE.HemisphereLight(0x6080c0, 0x201830, 1.1);
    scene.add(this.hemi);
    this.fill = new THREE.DirectionalLight(0x7aa0ff, 0.6);
    this.fill.position.set(-50, -30, 40);
    scene.add(this.fill);
    this.setSun(Space.SUN_DIR);
  }

  /** Põe o sol (disco, brilho e luz) na direção dada. */
  setSun(dir: THREE.Vector3, size = 1) {
    const d = dir.clone().normalize();
    this.sunDir.copy(d);
    this.sun.position.copy(d).multiplyScalar(700);
    this.sun.scale.setScalar(size);
    this.halo.position.copy(this.sun.position);
    this.halo.scale.setScalar(160 * size);
    this.light.position.copy(d).multiplyScalar(100);
  }
}

export function followCamera(space: Space, camera: THREE.Camera) {
  space.sky.position.copy(camera.position);
}

/** Textura radial para brilhos (sprites aditivos). */
export function glowTexture(color: string): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, color); grad.addColorStop(0.25, color + '88'); grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
