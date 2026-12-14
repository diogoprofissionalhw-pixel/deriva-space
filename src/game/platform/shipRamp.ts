import * as THREE from 'three';
import { CELL, type Platform } from './Platform';

const HALF = CELL / 2;
/** Comprimento no chão (m) e largura da rampa: ~24° de subida até o piso (2,4 m). */
const RUN = 5.4;
const WIDTH = 2.0;
const THICK = 0.12;

/**
 * Rampa de desembarque na frente da nave (+z): o piso fica a 2,4 m do chão e o pulo
 * em alguns planetas não alcança. Desce sozinha quando a nave pousa num planeta
 * (abre como uma ponte levadiça em 1,6 s) e recolhe ao decolar. Presa na placa de
 * piso mais à frente do andar de baixo (a mais perto do meio), segue as mudanças da
 * plataforma. Colisão: um plano inclinado no espaço local da plataforma.
 */
export class ShipRamp {
  private readonly pivot = new THREE.Group();
  private readonly plate = new THREE.Group();
  private open = 0;
  private sig = '';
  /** Topo (ponto da dobradiça) no espaço local da plataforma. */
  private top = new THREE.Vector3();
  private readonly len = Math.hypot(RUN, CELL);
  private readonly slope = Math.atan2(CELL, RUN);

  constructor(private readonly platform: Platform) {
    this.build();
    this.pivot.add(this.plate);
    this.pivot.visible = false;
    platform.group.add(this.pivot);
  }

  private build() {
    const mat = (color: number, rough: number, metal = 0.4, extra: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, ...extra });
    const metal = mat(0x9aa4b0, 0.5), dark = mat(0x48515c, 0.6), glow = mat(0x111111, 0.5, 0, { emissive: 0x2fd4be, emissiveIntensity: 1.6 });
    const hazard = mat(0xffb020, 0.5, 0.2);
    const L = this.len;
    const add = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number) => {
      const o = new THREE.Mesh(geo, m);
      o.position.set(x, y, z);
      o.castShadow = true;
      o.receiveShadow = true;
      this.plate.add(o);
      return o;
    };
    // chapa (de z = 0 na dobradiça até z = L), com degraus antiderrapantes
    add(new THREE.BoxGeometry(WIDTH, THICK, L), metal, 0, -THICK / 2, L / 2);
    for (let z = 0.45; z < L - 0.2; z += 0.42) add(new THREE.BoxGeometry(WIDTH - 0.3, 0.035, 0.07), dark, 0, 0.0175, z);
    // vigas laterais com faixa de luz
    for (const sx of [-1, 1]) {
      add(new THREE.BoxGeometry(0.1, 0.16, L), dark, sx * (WIDTH / 2 + 0.05), 0.02, L / 2);
      add(new THREE.BoxGeometry(0.02, 0.03, L - 0.3), glow, sx * (WIDTH / 2 + 0.105), 0.04, L / 2);
    }
    // faixas de aviso na ponta e dobradiça
    for (let i = 0; i < 5; i++) add(new THREE.BoxGeometry(0.22, 0.03, 0.18), i % 2 ? dark : hazard, -0.44 + i * 0.22, 0.016, L - 0.18);
    const hinge = add(new THREE.CylinderGeometry(0.09, 0.09, WIDTH + 0.2, 16), dark, 0, -0.04, 0.02);
    hinge.rotation.z = Math.PI / 2;
    // pés que tocam o chão
    for (const sx of [-1, 1]) add(new THREE.BoxGeometry(0.22, 0.08, 0.3), dark, sx * (WIDTH / 2 - 0.15), -THICK - 0.04, L - 0.25);
  }

  /** Onde a rampa encaixa: placa do andar de baixo mais à frente, a mais perto do meio. */
  private place() {
    let best: { x: number; y: number; z: number } | null = null;
    let minY = Infinity;
    for (const c of this.platform.cells.values()) minY = Math.min(minY, c.y);
    for (const c of this.platform.cells.values()) {
      if (c.y !== minY || !this.platform.isTile(c.x, c.y, c.z)) continue;
      if (this.platform.get(c.x, c.y, c.z + 1)) continue;
      if (!best || c.z > best.z || (c.z === best.z && Math.abs(c.x) < Math.abs(best.x))) best = c;
    }
    this.pivot.visible = !!best;
    if (!best) return;
    this.top.set(best.x * CELL, best.y * CELL + HALF, best.z * CELL + HALF);
    this.pivot.position.copy(this.top);
  }

  /** `landed`: a nave está pousada num planeta (a rampa desce); senão recolhe. */
  update(dt: number, landed: boolean) {
    const sig = [...this.platform.cells.keys()].join(';');
    if (sig !== this.sig) { this.sig = sig; this.place(); }
    const target = landed ? 1 : 0;
    this.open += Math.sign(target - this.open) * Math.min(Math.abs(target - this.open), dt / 1.6);
    const k = this.open * this.open * (3 - 2 * this.open);
    // fechada: em pé, junto da borda; aberta: deitada até o chão
    this.plate.rotation.x = -Math.PI / 2 + (Math.PI / 2 + this.slope) * k;
    this.plate.visible = this.open > 0.001 && this.pivot.visible;
  }

  /** Colisão do plano da rampa (só aberta). Devolve o y da normal, como `Platform.resolveSphere`. */
  resolveSphere(pos: THREE.Vector3, radius: number, vel: THREE.Vector3): number {
    if (this.open < 0.98 || !this.pivot.visible) return -Infinity;
    const local = this.platform.group.worldToLocal(pos.clone());
    const d = local.clone().sub(this.top);
    // eixo ao longo da rampa (descendo) e normal (para cima)
    const c = Math.cos(this.slope), s = Math.sin(this.slope);
    const along = d.z * c - d.y * s;
    if (along < -0.1 || along > this.len + 0.1 || Math.abs(d.x) > WIDTH / 2 + 0.1) return -Infinity;
    const n = new THREE.Vector3(0, c, s);
    const dist = d.dot(n);
    if (dist >= radius || dist < -0.7) return -Infinity;
    local.addScaledVector(n, radius - dist);
    pos.copy(this.platform.group.localToWorld(local));
    const vn = vel.dot(n);
    if (vn < 0) vel.addScaledVector(n, -vn);
    return n.y;
  }
}
