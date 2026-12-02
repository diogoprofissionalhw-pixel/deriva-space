import * as THREE from 'three';
import { model as readyModel } from '../resources/models';

import type { Game } from '../core/Game';
import type { Target, TargetSource } from './targets';
import type { PlanetDef } from './planets';
import { buildItemModel } from '../resources/itemModels';
import { itemName } from '../resources/items';
import { weighted } from '../core/util';

/** Ruído de valor 2D com várias oitavas (determinístico por semente). */
function makeNoise(seed: number) {
  const hash = (x: number, y: number) => {
    let h = (x * 374761393 + y * 668265263 + seed * 982451653) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
  };
  const smooth = (t: number) => t * t * (3 - 2 * t);
  const value = (x: number, y: number) => {
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = smooth(x - xi), yf = smooth(y - yi);
    const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
    return a + (b - a) * xf + (c - a) * yf + (a - b - c + d) * xf * yf;
  };
  return (x: number, y: number) => {
    let s = 0, amp = 1, f = 1, norm = 0;
    for (let o = 0; o < 5; o++) { s += value(x * f, y * f) * amp; norm += amp; amp *= 0.5; f *= 2.03; }
    return s / norm * 2 - 1;
  };
}

interface Node extends Target { item: string; baseY: number }

const SIZE = 900;
const LIMIT = 420;

/**
 * Superfície de um planeta onde a plataforma pousou: terreno low-poly,
 * decoração do bioma, recursos para puxar com o gancho e o chão como
 * colisão (dá para descer da plataforma e andar).
 */
export class Surface implements TargetSource {
  planet: PlanetDef | null = null;
  private group = new THREE.Group();
  private nodes: Node[] = [];
  private center = new THREE.Vector3();
  private groundY = 0;
  private flatR = 12;
  private noise = makeNoise(1);
  /** Semente do terreno/recursos (compartilhada em rede). */
  seed = 1;
  private rs = 1;
  private rand = () => { this.rs = (this.rs * 16807) % 2147483647; return this.rs / 2147483647; };
  private saved: { bg: THREE.Color | THREE.Texture | null; fog: THREE.Fog | THREE.FogExp2 | null } = { bg: null, fog: null };

  constructor(private game: Game) {}

  get active() { return this.planet !== null; }
  targets() { return this.nodes; }

  /** Altura do chão (mundo) em x,z. */
  heightAt(x: number, z: number): number {
    const p = this.planet;
    if (!p) return -Infinity;
    const dx = x - this.center.x, dz = z - this.center.z;
    const r = Math.hypot(dx, dz);
    const k = THREE.MathUtils.smoothstep(r, this.flatR, this.flatR + 30);
    let h = this.noise(dx / 90, dz / 90) * p.relevo + this.noise(dx / 18 + 50, dz / 18) * p.relevo * 0.18;
    if (p.id === 'cinza') {
      // crateras
      const cr = this.noise(dx / 45 + 9, dz / 45 - 4);
      h -= Math.max(0, cr - 0.35) * 18;
    }
    return this.groundY + h * k;
  }

  /** Colisão do jogador com o chão e com a borda do mapa. */
  resolveSphere(pos: THREE.Vector3, radius: number, vel: THREE.Vector3): number {
    if (!this.planet) return -Infinity;
    let up = -Infinity;
    const dx = pos.x - this.center.x, dz = pos.z - this.center.z;
    const r = Math.hypot(dx, dz);
    if (r > LIMIT) { pos.x = this.center.x + (dx / r) * LIMIT; pos.z = this.center.z + (dz / r) * LIMIT; vel.x *= -0.2; vel.z *= -0.2; }
    const ground = this.heightAt(pos.x, pos.z);
    if (pos.y - radius < ground) {
      pos.y = ground + radius;
      if (vel.y < 0) vel.y = 0;
      up = 1;
    }
    return up;
  }

  land(planet: PlanetDef, seed = Math.floor(this.rand() * 1e6) + 1) {
    const g = this.game;
    this.planet = planet;
    this.seed = seed;
    this.rs = seed;
    this.noise = makeNoise(seed);
    this.center.copy(g.platform.group.position);
    this.groundY = g.platform.lowestY() - 0.02;
    let ext = 0;
    for (const c of g.platform.cells.values()) ext = Math.max(ext, Math.hypot(c.x, c.z) * 2.4);
    this.flatR = ext + 8;
    this.buildTerrain(planet);
    this.buildDecor(planet);
    this.spawnNodes(planet);
    this.game.scene.add(this.group);
    // céu e neblina do planeta
    this.saved = { bg: g.scene.background as THREE.Color, fog: g.scene.fog };
    g.scene.background = new THREE.Color(planet.ceu);
    g.scene.fog = new THREE.FogExp2(planet.neblina, planet.neblinaDensidade);
    g.space.sky.visible = planet.verEstrelas;
    g.player.gravity = planet.gravidade;
    g.eco.flags.add('landed');
  }

  takeoff() {
    const g = this.game;
    this.game.scene.remove(this.group);
    this.group.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) m.geometry.dispose(); });
    this.group = new THREE.Group();
    this.nodes = [];
    g.scene.background = this.saved.bg;
    g.scene.fog = this.saved.fog;
    g.space.sky.visible = true;
    g.player.gravity = 7.5;
    this.planet = null;
  }

  private buildTerrain(p: PlanetDef) {
    const geo = new THREE.PlaneGeometry(SIZE, SIZE, 180, 180);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i) + this.center.x, z = pos.getZ(i) + this.center.z;
      pos.setXYZ(i, pos.getX(i), this.heightAt(x, z) - this.groundY, pos.getZ(i));
    }
    const flat = geo.toNonIndexed();
    flat.computeVertexNormals();
    // cores por face (visual low-poly)
    const cols = new Float32Array(flat.attributes.position.count * 3);
    const c = new THREE.Color();
    const [a, b, d] = p.chao.map((h) => new THREE.Color(h));
    const fp = flat.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < fp.count; i += 3) {
      const y = (fp.getY(i) + fp.getY(i + 1) + fp.getY(i + 2)) / 3;
      const n = this.noise(fp.getX(i) / 25 + 300, fp.getZ(i) / 25);
      c.copy(a).lerp(y > 0 ? b : d, Math.min(1, Math.abs(y) / (p.relevo * 0.8))).offsetHSL(0, 0, n * 0.04);
      for (let k = 0; k < 3; k++) cols.set([c.r, c.g, c.b], (i + k) * 3);
    }
    flat.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    const mesh = new THREE.Mesh(flat, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: p.id === 'hydra' ? 0.35 : 0.9, metalness: 0 }));
    mesh.position.set(this.center.x, this.groundY, this.center.z);
    this.group.add(mesh);
  }

  /** Espalha instâncias pelo terreno; todas as partes compartilham a mesma posição. */
  private scatter(parts: [THREE.BufferGeometry, THREE.Material][], count: number, scale: [number, number], minR: number, tilt = 0.15, sink = 0) {
    const insts = parts.map(([geo, mat]) => new THREE.InstancedMesh(geo, mat, count));
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    for (let i = 0; i < count; i++) {
      const ang = this.rand() * Math.PI * 2;
      const r = minR + Math.sqrt(this.rand()) * (LIMIT - minR);
      const x = this.center.x + Math.cos(ang) * r, z = this.center.z + Math.sin(ang) * r;
      const s = scale[0] + this.rand() * (scale[1] - scale[0]);
      q.setFromEuler(new THREE.Euler((this.rand() - 0.5) * tilt, this.rand() * 6.28, (this.rand() - 0.5) * tilt));
      m.compose(new THREE.Vector3(x, this.heightAt(x, z) - sink * s, z), q, new THREE.Vector3(s, s, s));
      for (const inst of insts) inst.setMatrixAt(i, m);
    }
    for (const inst of insts) this.group.add(inst);
  }

  private buildDecor(p: PlanetDef) {
    const minR = this.flatR + 6;
    const mat = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial({ flatShading: true, roughness: 0.85, ...o });
    if (p.id === 'cinza') {
      this.scatter([[new THREE.DodecahedronGeometry(1, 0), mat({ color: 0x7a7d84, roughness: 0.95 })]], 260, [0.5, 4], minR, 1.5, 0.4);
      this.scatter([[new THREE.ConeGeometry(0.4, 2.2, 5), mat({ color: 0x9a9da6 })]], 90, [0.6, 2.2], minR, 0.8, 0.2);
    } else if (p.id === 'hydra') {
      const spike = new THREE.ConeGeometry(0.8, 6, 6);
      spike.translate(0, 3, 0);
      this.scatter([[spike, mat({ color: 0xcdeeff, roughness: 0.1, emissive: 0x2a6a9a, emissiveIntensity: 0.25, transparent: true, opacity: 0.85 })]], 220, [0.4, 2.2], minR, 0.5);
      this.scatter([[new THREE.BoxGeometry(2, 1.4, 2), mat({ color: 0xeaf6ff, roughness: 0.3 })]], 120, [0.5, 2.5], minR, 0.9, 0.3);
    } else {
      // árvores alienígenas: tronco + copa luminosa (duas cores)
      const trunk = new THREE.CylinderGeometry(0.25, 0.5, 9, 7);
      trunk.translate(0, 4.5, 0);
      const cap = new THREE.SphereGeometry(2.2, 9, 5, 0, Math.PI * 2, 0, Math.PI / 2);
      cap.translate(0, 8.8, 0);
      const trunkMat = mat({ color: 0x3a2350, roughness: 0.9 });
      this.scatter([[trunk, trunkMat], [cap, mat({ color: 0x1a1030, emissive: 0x1fd8c0, emissiveIntensity: 1.2 })]], 90, [0.6, 1.6], minR, 0.25);
      this.scatter([[trunk, trunkMat], [cap, mat({ color: 0x1a1030, emissive: 0xff5ae0, emissiveIntensity: 1.1 })]], 60, [0.6, 1.5], minR, 0.25);
      const shroom = new THREE.SphereGeometry(0.5, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2);
      this.scatter([[shroom, new THREE.MeshStandardMaterial({ color: 0x220a30, emissive: 0x7ae8ff, emissiveIntensity: 1.6 })]], 300, [0.4, 1.4], minR - 2, 0.3);
    }
  }

  private spawnNodes(p: PlanetDef) {
    this.nodes = [];
    // cada recurso rende um item por puxada do gancho, então há mais deles
    for (let i = 0; i < 96; i++) {
      const item = weighted(p.recursos);
      const ang = this.rand() * Math.PI * 2;
      const r = this.flatR + 4 + Math.pow(this.rand(), 0.8) * 200;
      const x = this.center.x + Math.cos(ang) * r, z = this.center.z + Math.sin(ang) * r;
      const model = nodeModel(item, this.rand);
      const big = item === 'fruta' ? 1.8 : 2.6;
      if (!model.userData.real) model.scale.multiplyScalar(big);
      const obj = new THREE.Group();
      obj.add(model);
      const y = this.heightAt(x, z) + (model.userData.real ? -0.15 : 0.5 * big * 0.5);
      obj.position.set(x, y, z);
      obj.rotation.y = this.rand() * 6;
      this.group.add(obj);
      this.nodes.push({
        object: obj, velocity: new THREE.Vector3(), radius: 0.9, label: itemName(item), hookable: true, hooked: false,
        id: i, loot: { [item]: 1 }, dead: false, item, baseY: y,
      });
    }
  }

  /** Recursos ainda no chão (rede): [id, x, y, z, puxado]. */
  snapshot() {
    return this.nodes.map((n) => [n.id!, +n.object.position.x.toFixed(2), +n.object.position.y.toFixed(2), +n.object.position.z.toFixed(2), n.hooked ? 1 : 0]);
  }

  /** Convidado: aplica posições/remoções de recursos recebidas. */
  mirror(list: number[][]) {
    const alive = new Map(list.map((r) => [r[0], r]));
    for (const n of this.nodes) {
      const r = alive.get(n.id!);
      if (!r) { n.dead = true; this.group.remove(n.object); continue; }
      n.hooked = !!r[4];
      if (n.hooked) n.object.position.lerp(new THREE.Vector3(r[1], r[2], r[3]), 0.5);
    }
    this.nodes = this.nodes.filter((n) => !n.dead);
  }

  update(dt: number, pullTo: THREE.Vector3, onCollected: (loot: Record<string, number>) => void) {
    if (!this.planet) return;
    const t = this.game.time;
    for (const n of this.nodes) {
      if (n.hooked) {
        const d = (n.pullTo ?? pullTo).clone().sub(n.object.position);
        const dist = d.length();
        n.object.position.addScaledVector(d.normalize(), Math.min(dist, (4 + dist * 1.2) * dt));
        n.object.rotation.y += dt * 3;
        if (dist < 1.4) { n.dead = true; onCollected(n.loot); }
      } else if (n.item === 'fruta' || n.item === 'cristal') {
        n.object.position.y = n.baseY + Math.sin(t * 1.5 + n.baseY) * 0.12; // leve pulsar
      }
    }
    for (const n of this.nodes) if (n.dead) this.group.remove(n.object);
    this.nodes = this.nodes.filter((n) => !n.dead);
  }
}

/** Tom de cada minério sobre o modelo de pepitas (que é dourado). */
const ORE_TINT: Record<string, number> = { ferro: 0xc98d72, niquel: 0xbfd0c4, nucleo: 0x9a5ab8 };

/** Recurso no chão: minério e gelo usam modelos prontos; o resto, o modelo do item. */
function nodeModel(item: string, rand: () => number): THREE.Group {
  if (ORE_TINT[item]) {
    const m = readyModel('ouro', { tint: ORE_TINT[item], edit: (mat) => { if (item === 'nucleo') { mat.emissive.setHex(0xc23aa8); mat.emissiveIntensity = 0.22; } } });
    if (m) { m.scale.setScalar(1.25 + rand() * 0.4); m.userData.real = true; return m; }
  }
  if (item === 'gelo') {
    const m = readyModel('iceberg', { edit: (mat) => { mat.emissive.setHex(0x3f86a8); mat.emissiveIntensity = 0.45; } });
    if (m) { const c = m.children[0]; c.position.y = 0.45; m.scale.setScalar(1.6 + rand() * 0.6); m.userData.real = true; return m; }
  }
  return buildItemModel(item);
}
