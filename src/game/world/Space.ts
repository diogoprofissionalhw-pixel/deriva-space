import * as THREE from 'three';

/** Céu procedural: estrelas, nebulosa em gradiente, sol distante e luzes. */
export class Space {
  /** Céu, estrelas e sol acompanham a câmera (a plataforma viaja pelo Cinturão). */
  readonly sky = new THREE.Group();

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
    const sky = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 16), new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide, depthWrite: false }));
    skyAdd(sky);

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
    skyAdd(new THREE.Points(geo, new THREE.PointsMaterial({ size: 1.6, sizeAttenuation: false, vertexColors: true, depthWrite: false })));

    // sol distante
    const sunDir = new THREE.Vector3(0.6, 0.35, -0.7).normalize();
    const sun = new THREE.Mesh(new THREE.SphereGeometry(14, 24, 12), new THREE.MeshBasicMaterial({ color: 0xfff1c9 }));
    sun.position.copy(sunDir).multiplyScalar(700);
    skyAdd(sun);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture('#ffe3a3'), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    halo.scale.setScalar(160);
    halo.position.copy(sun.position);
    skyAdd(halo);

    this.sky.traverse((o) => { o.renderOrder = -10; const m = (o as THREE.Mesh).material as THREE.Material | undefined; if (m) m.depthWrite = false; });
    const light = new THREE.DirectionalLight(0xfff0d8, 2.2);
    light.position.copy(sunDir).multiplyScalar(100);
    scene.add(light);
    scene.add(new THREE.HemisphereLight(0x6080c0, 0x201830, 1.1));
    const fill = new THREE.DirectionalLight(0x7aa0ff, 0.6);
    fill.position.set(-50, -30, 40);
    scene.add(fill);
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
