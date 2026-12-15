import * as THREE from 'three';

/**
 * Corda 3D trançada (gancho): um tubo que é refeito a cada quadro seguindo os pontos
 * da curva, com textura de fios torcidos (laranja e cinza, com uma alma clara) que
 * se repete pelo comprimento — não estica quando a corda cresce.
 */
let braid: THREE.Texture | null = null;
function braidTexture() {
  if (braid) return braid;
  const c = document.createElement('canvas');
  c.width = 64; c.height = 64;
  const g = c.getContext('2d')!;
  g.fillStyle = '#3a3f46'; g.fillRect(0, 0, 64, 64);
  // quatro pernas torcidas na diagonal
  const cols = ['#e07a2a', '#c9ced6', '#e07a2a', '#8f979f'];
  for (let i = 0; i < 4; i++) {
    g.fillStyle = cols[i];
    g.beginPath();
    const o = i * 16;
    g.moveTo(o - 64, 64); g.lineTo(o - 64 + 13, 64); g.lineTo(o + 13, 0); g.lineTo(o, 0); g.closePath(); g.fill();
    g.beginPath(); g.moveTo(o, 64); g.lineTo(o + 13, 64); g.lineTo(o + 64 + 13, 0); g.lineTo(o + 64, 0); g.closePath(); g.fill();
  }
  // sombra entre as pernas (dá volume) e brilho no meio de cada uma
  g.strokeStyle = 'rgba(0,0,0,0.45)'; g.lineWidth = 2;
  for (let i = -4; i < 8; i++) { g.beginPath(); g.moveTo(i * 16, 64); g.lineTo(i * 16 + 64, 0); g.stroke(); }
  g.strokeStyle = 'rgba(255,255,255,0.25)'; g.lineWidth = 1.5;
  for (let i = -4; i < 8; i++) { g.beginPath(); g.moveTo(i * 16 + 7, 64); g.lineTo(i * 16 + 71, 0); g.stroke(); }
  braid = new THREE.CanvasTexture(c);
  braid.colorSpace = THREE.SRGBColorSpace;
  braid.wrapS = braid.wrapT = THREE.RepeatWrapping;
  braid.anisotropy = 4;
  return braid;
}

export class RopeMesh {
  readonly mesh: THREE.Mesh;
  private geo = new THREE.BufferGeometry();
  private pos: Float32Array;
  private nor: Float32Array;
  private uv: Float32Array;
  private readonly rings: number;
  private readonly sides: number;
  private t = new THREE.Vector3(); private n = new THREE.Vector3(); private b = new THREE.Vector3(); private tmp = new THREE.Vector3();

  constructor(private maxPoints = 33, sides = 7, private radius = 0.028) {
    this.rings = maxPoints; this.sides = sides;
    const vc = maxPoints * (sides + 1);
    this.pos = new Float32Array(vc * 3); this.nor = new Float32Array(vc * 3); this.uv = new Float32Array(vc * 2);
    const idx: number[] = [];
    for (let i = 0; i < maxPoints - 1; i++) for (let j = 0; j < sides; j++) {
      const a = i * (sides + 1) + j, b = a + sides + 1;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
    this.geo.setIndex(idx);
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('normal', new THREE.BufferAttribute(this.nor, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('uv', new THREE.BufferAttribute(this.uv, 2).setUsage(THREE.DynamicDrawUsage));
    const mat = new THREE.MeshStandardMaterial({ map: braidTexture(), roughness: 0.75, metalness: 0.05 });
    this.mesh = new THREE.Mesh(this.geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = false;
  }

  /** Refaz o tubo pelos pontos (até `maxPoints`). */
  set(points: THREE.Vector3[]) {
    const n = Math.min(points.length, this.maxPoints), S = this.sides;
    let along = 0;
    // primeiro normal qualquer perpendicular à tangente inicial; depois transporte paralelo
    this.t.subVectors(points[1], points[0]).normalize();
    this.n.set(0, 1, 0);
    if (Math.abs(this.t.y) > 0.9) this.n.set(1, 0, 0);
    this.n.sub(this.tmp.copy(this.t).multiplyScalar(this.n.dot(this.t))).normalize();
    for (let i = 0; i < this.rings; i++) {
      const k = Math.min(i, n - 1), p = points[k];
      if (i > 0 && i < n) {
        along += p.distanceTo(points[k - 1]);
        const nt = this.tmp.subVectors(points[Math.min(k + 1, n - 1)], points[k - 1]).normalize();
        // gira o normal junto com a tangente (sem torção)
        this.n.sub(nt.clone().multiplyScalar(this.n.dot(nt))).normalize();
        this.t.copy(nt);
      }
      this.b.crossVectors(this.t, this.n);
      // fio fino perto da mão (afina a corda que sai do lançador)
      const r = this.radius;
      for (let j = 0; j <= S; j++) {
        const a = (j / S) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
        const o = (i * (S + 1) + j) * 3;
        const nx = this.n.x * ca + this.b.x * sa, ny = this.n.y * ca + this.b.y * sa, nz = this.n.z * ca + this.b.z * sa;
        this.nor[o] = nx; this.nor[o + 1] = ny; this.nor[o + 2] = nz;
        this.pos[o] = p.x + nx * r; this.pos[o + 1] = p.y + ny * r; this.pos[o + 2] = p.z + nz * r;
        const u = (i * (S + 1) + j) * 2;
        this.uv[u] = j / S; this.uv[u + 1] = along / (r * 9);
      }
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.normal.needsUpdate = true;
    this.geo.attributes.uv.needsUpdate = true;
  }

  set visible(v: boolean) { this.mesh.visible = v; }
}
