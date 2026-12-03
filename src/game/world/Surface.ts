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

/** Lado do terreno detalhado (m) e até onde dá para andar a partir do ponto de pouso. */
const SIZE = 900;
const LIMIT = 420;
/** Terreno distante (baixa resolução) até o horizonte, visto durante a descida. */
const FAR = 7200;

/** Número pseudoaleatório fixo para (ix, iz, sal): a decoração fica presa ao mundo. */
function hash3(x: number, y: number, z: number) {
  let h = (x * 374761393 + y * 668265263 + z * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = Math.imul(h ^ (h >>> 15), 2246822519);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

/**
 * Superfície de um planeta: terreno low-poly, decoração do bioma, recursos para
 * puxar com o gancho e o chão como colisão. O relevo é preso a coordenadas fixas
 * (a origem da descida): na entrada da atmosfera o terreno é montado lá embaixo
 * (`prepare`) e, no pouso, só a área sob a plataforma é aplainada (`settle`).
 */
export class Surface implements TargetSource {
  /** Planeta onde a plataforma está pousada (null = no espaço ou ainda descendo). */
  planet: PlanetDef | null = null;
  /** Planeta cujo terreno está montado (já na descida). */
  def: PlanetDef | null = null;
  private group = new THREE.Group();
  private nodes: Node[] = [];
  /** Centro das malhas e da área de andar (o ponto de pouso, depois de assentar). */
  private center = new THREE.Vector3();
  /** Origem do relevo (fixa desde a entrada na atmosfera). */
  private origin = new THREE.Vector3();
  /** Nível de referência do relevo (y do mundo). */
  private groundY = 0;
  /** Área plana sob a plataforma pousada. */
  pad: { x: number; z: number; level: number; r: number } | null = null;
  private noise = makeNoise(1);
  /** Semente do terreno/recursos (compartilhada em rede). */
  seed = 1;
  private rs = 1;
  private rand = () => { this.rs = (this.rs * 16807) % 2147483647; return this.rs / 2147483647; };
  private saved: { bg: THREE.Color | THREE.Texture | null; fog: THREE.Fog | THREE.FogExp2 | null } | null = null;
  private skyColor = new THREE.Color();
  private fog = new THREE.FogExp2(0, 0);

  constructor(private game: Game) {}

  get active() { return this.planet !== null; }
  /** Nível de referência do relevo (para o convidado montar o mesmo chão). */
  get level() { return this.groundY; }
  /** Terreno montado (descendo ou pousado). */
  get ready() { return this.def !== null; }
  targets() { return this.nodes; }

  /** Altura do relevo sem a área plana do pouso. */
  baseHeight(x: number, z: number): number {
    const p = this.def;
    if (!p) return -Infinity;
    const dx = x - this.origin.x, dz = z - this.origin.z;
    let h = this.noise(dx / 90, dz / 90) * p.relevo + this.noise(dx / 18 + 50, dz / 18) * p.relevo * 0.18;
    if (p.id === 'cinza') {
      // crateras
      const cr = this.noise(dx / 45 + 9, dz / 45 - 4);
      h -= Math.max(0, cr - 0.35) * 18;
    }
    return this.groundY + h;
  }

  /** Altura do chão (mundo) em x,z. */
  heightAt(x: number, z: number): number {
    const raw = this.baseHeight(x, z);
    const pad = this.pad;
    if (!pad) return raw;
    const k = THREE.MathUtils.smoothstep(Math.hypot(x - pad.x, z - pad.z), pad.r, pad.r + 30);
    return pad.level + (raw - pad.level) * k;
  }

  /** Colisão do jogador com o chão e com a borda do mapa. */
  resolveSphere(pos: THREE.Vector3, radius: number, vel: THREE.Vector3): number {
    if (!this.def) return -Infinity;
    let up = -Infinity;
    if (this.pad) {
      const dx = pos.x - this.center.x, dz = pos.z - this.center.z;
      const r = Math.hypot(dx, dz);
      if (r > LIMIT) { pos.x = this.center.x + (dx / r) * LIMIT; pos.z = this.center.z + (dz / r) * LIMIT; vel.x *= -0.2; vel.z *= -0.2; }
    }
    const ground = this.heightAt(pos.x, pos.z);
    if (pos.y - radius < ground) {
      pos.y = ground + radius;
      if (vel.y < 0) vel.y = 0;
      up = 1;
    }
    return up;
  }

  /** Raio da área plana: a plataforma inteira e um pouco mais. */
  private padRadius() {
    let ext = 0;
    for (const c of this.game.platform.cells.values()) ext = Math.max(ext, Math.hypot(c.x, c.z) * 2.4);
    return ext + 8;
  }

  /**
   * O globo virou chão (ver `Descent`): monta o relevo com o nível de referência em `groundY`
   * (bem abaixo da plataforma) em volta de `origin`, e troca o céu.
   */
  prepare(planet: PlanetDef, seed: number, groundY: number, origin: THREE.Vector3, exact = false) {
    const g = this.game;
    if (this.def) this.clear();
    this.def = planet;
    this.seed = seed;
    this.rs = seed;
    this.noise = makeNoise(seed);
    this.origin.set(origin.x, 0, origin.z);
    this.center.copy(this.origin);
    this.groundY = groundY;
    // `exact`: o chão bem embaixo da origem fica exatamente em `groundY`
    if (exact) this.groundY -= this.baseHeight(origin.x, origin.z) - groundY;
    this.pad = null;
    this.rebuild();
    g.scene.add(this.group);
    this.saved ??= { bg: g.scene.background as THREE.Color, fog: g.scene.fog };
    g.scene.background = this.skyColor;
    g.scene.fog = this.fog;
    g.space.sky.visible = planet.verEstrelas;
    g.skyPlanets.show(planet);
    this.setAir(1);
  }

  /**
   * Céu e neblina conforme a altitude: `k` = 0 no alto da atmosfera, 1 no chão.
   * Lá em cima o céu é mais escuro e a neblina rala (dá para ver o chão de longe).
   */
  setAir(k: number) {
    const p = this.def;
    if (!p) return;
    k = THREE.MathUtils.clamp(k, 0, 1);
    const space = new THREE.Color(0x02030a);
    this.skyColor.copy(space).lerp(new THREE.Color(p.ceu), p.atmosfera === null ? 1 : 0.3 + 0.7 * k);
    this.fog.color.copy(space).lerp(new THREE.Color(p.neblina), p.atmosfera === null ? 1 : 0.45 + 0.55 * k);
    // sem ar a neblina não muda com a altura (esconde a borda do chão lá longe)
    this.fog.density = p.atmosfera === null ? p.neblinaDensidade : p.neblinaDensidade * (0.12 + 0.88 * k * k);
  }

  /**
   * Ponto de pouso escolhido: aplaina o chão em volta de (x, z) no nível do relevo
   * ali (ou em `level`), espalha os recursos e devolve o nível.
   */
  settle(x: number, z: number, level?: number): number {
    const r = this.padRadius();
    if (level === undefined) {
      let sum = 0, n = 0;
      for (let i = 0; i < 9; i++) {
        const a = (i / 8) * Math.PI * 2, rr = i === 8 ? 0 : r * 0.6;
        sum += this.baseHeight(x + Math.cos(a) * rr, z + Math.sin(a) * rr); n++;
      }
      level = sum / n;
    }
    this.pad = { x, z, level, r };
    this.center.set(x, 0, z);
    this.rs = this.seed;
    this.rebuild();
    this.spawnNodes(this.def!);
    return level;
  }

  /** Pousou de vez: o chão vale para tudo (gravidade, recursos, objetivo). */
  activate() {
    const g = this.game;
    this.planet = this.def;
    g.player.gravity = this.planet!.gravidade;
    g.eco.flags.add('landed');
    this.setAir(1);
  }

  /** Pouso imediato (carregar jogo ou entrar numa sala já pousada). */
  land(planet: PlanetDef, seed = Math.floor(this.rand() * 1e6) + 1) {
    const gp = this.game.platform.group.position;
    const level = this.game.platform.lowestY() - 0.02;
    this.prepare(planet, seed, level, gp);
    this.settle(gp.x, gp.z, level);
    this.activate();
  }

  takeoff() {
    const g = this.game;
    this.def = null;
    this.clear();
    if (this.saved) { g.scene.background = this.saved.bg; g.scene.fog = this.saved.fog; }
    this.saved = null;
    g.space.sky.visible = true;
    g.skyPlanets.show(null);
    g.player.gravity = 7.5;
    this.planet = null;
    this.pad = null;
  }

  private clear() {
    this.game.scene.remove(this.group);
    this.group.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) m.geometry.dispose(); });
    this.group = new THREE.Group();
    if (this.def) this.game.scene.add(this.group);
    this.nodes = [];
  }

  /** Monta de novo o terreno e a decoração em volta do centro atual. */
  private rebuild() {
    this.clear();
    const p = this.def!;
    this.group.add(this.terrainMesh(p, SIZE, 180, 0, 0));
    this.group.add(this.terrainMesh(p, FAR, 110, SIZE / 2 - 40, p.relevo * 0.5 + 2));
    this.buildDecor(p);
  }

  /**
   * Grade de terreno centrada no centro atual, com altura absoluta. `hole` deixa
   * um buraco no meio (para o anel distante) e `drop` o afunda um pouco (o detalhado fica por cima).
   */
  private terrainMesh(p: PlanetDef, size: number, segs: number, hole: number, drop: number) {
    const step = size / segs, half = size / 2;
    const cx = this.center.x, cz = this.center.z;
    const pos: number[] = [];
    const vy = (lx: number, lz: number) => this.heightAt(cx + lx, cz + lz) - drop;
    for (let i = 0; i < segs; i++) for (let j = 0; j < segs; j++) {
      const x0 = -half + i * step, z0 = -half + j * step, x1 = x0 + step, z1 = z0 + step;
      if (hole && Math.max(Math.abs(x0), Math.abs(x1)) < hole && Math.max(Math.abs(z0), Math.abs(z1)) < hole) continue;
      const a = [x0, vy(x0, z0), z0], b = [x0, vy(x0, z1), z1], c = [x1, vy(x1, z1), z1], d = [x1, vy(x1, z0), z0];
      pos.push(...a, ...b, ...d, ...b, ...c, ...d);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.computeVertexNormals();
    // cores por face (visual low-poly)
    const cols = new Float32Array(pos.length);
    const col = new THREE.Color();
    const [ca, cb, cd] = p.chao.map((h) => new THREE.Color(h));
    for (let i = 0; i < pos.length; i += 9) {
      const y = (pos[i + 1] + pos[i + 4] + pos[i + 7]) / 3 + drop - this.groundY;
      const n = this.noise((pos[i] + cx - this.origin.x) / 25 + 300, (pos[i + 2] + cz - this.origin.z) / 25);
      col.copy(ca).lerp(y > 0 ? cb : cd, Math.min(1, Math.abs(y) / (p.relevo * 0.8))).offsetHSL(0, 0, n * 0.04);
      for (let k = 0; k < 3; k++) cols.set([col.r, col.g, col.b], i + k * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: p.id === 'hydra' ? 0.35 : 0.9, metalness: 0 }));
    mesh.position.set(cx, 0, cz);
    return mesh;
  }

  /**
   * Espalha instâncias numa grade presa ao mundo (cada casa tem no máximo uma, com
   * posição sorteada fixa): ao assentar, o que já estava à vista continua no lugar.
   */
  private scatter(parts: [THREE.BufferGeometry, THREE.Material][], count: number, scale: [number, number], minR: number, tilt = 0.15, sink = 0, salt = 1) {
    const cell = Math.sqrt((Math.PI * LIMIT * LIMIT) / count);
    const ox = this.origin.x, oz = this.origin.z;
    const mats: THREE.Matrix4[] = [];
    const q = new THREE.Quaternion();
    const i0 = Math.floor((this.center.x - LIMIT - ox) / cell), i1 = Math.ceil((this.center.x + LIMIT - ox) / cell);
    const j0 = Math.floor((this.center.z - LIMIT - oz) / cell), j1 = Math.ceil((this.center.z + LIMIT - oz) / cell);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const r = (k: number) => hash3(i, j, salt * 977 + k + this.seed);
      const x = ox + (i + r(1)) * cell, z = oz + (j + r(2)) * cell;
      if (Math.hypot(x - this.center.x, z - this.center.z) > LIMIT) continue;
      if (this.pad && Math.hypot(x - this.pad.x, z - this.pad.z) < minR) continue;
      const s = scale[0] + r(3) * (scale[1] - scale[0]);
      q.setFromEuler(new THREE.Euler((r(4) - 0.5) * tilt, r(5) * 6.28, (r(6) - 0.5) * tilt));
      mats.push(new THREE.Matrix4().compose(new THREE.Vector3(x, this.heightAt(x, z) - sink * s, z), q, new THREE.Vector3(s, s, s)));
    }
    for (const [geo, mat] of parts) {
      const inst = new THREE.InstancedMesh(geo, mat, Math.max(1, mats.length));
      inst.count = mats.length;
      mats.forEach((m, k) => inst.setMatrixAt(k, m));
      this.group.add(inst);
    }
  }

  private buildDecor(p: PlanetDef) {
    const minR = (this.pad?.r ?? 0) + 6;
    const mat = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial({ flatShading: true, roughness: 0.85, ...o });
    if (p.id === 'cinza') {
      this.scatter([[new THREE.DodecahedronGeometry(1, 0), mat({ color: 0x7a7d84, roughness: 0.95 })]], 260, [0.5, 4], minR, 1.5, 0.4, 1);
      this.scatter([[new THREE.ConeGeometry(0.4, 2.2, 5), mat({ color: 0x9a9da6 })]], 90, [0.6, 2.2], minR, 0.8, 0.2, 2);
    } else if (p.id === 'hydra') {
      const spike = new THREE.ConeGeometry(0.8, 6, 6);
      spike.translate(0, 3, 0);
      this.scatter([[spike, mat({ color: 0xcdeeff, roughness: 0.1, emissive: 0x2a6a9a, emissiveIntensity: 0.25, transparent: true, opacity: 0.85 })]], 220, [0.4, 2.2], minR, 0.5, 0, 3);
      this.scatter([[new THREE.BoxGeometry(2, 1.4, 2), mat({ color: 0xeaf6ff, roughness: 0.3 })]], 120, [0.5, 2.5], minR, 0.9, 0.3, 4);
    } else {
      // árvores alienígenas: tronco + copa luminosa (duas cores)
      const trunk = new THREE.CylinderGeometry(0.25, 0.5, 9, 7);
      trunk.translate(0, 4.5, 0);
      const cap = new THREE.SphereGeometry(2.2, 9, 5, 0, Math.PI * 2, 0, Math.PI / 2);
      cap.translate(0, 8.8, 0);
      const trunkMat = mat({ color: 0x3a2350, roughness: 0.9 });
      this.scatter([[trunk, trunkMat], [cap, mat({ color: 0x1a1030, emissive: 0x1fd8c0, emissiveIntensity: 1.2 })]], 90, [0.6, 1.6], minR, 0.25, 0, 5);
      this.scatter([[trunk, trunkMat], [cap, mat({ color: 0x1a1030, emissive: 0xff5ae0, emissiveIntensity: 1.1 })]], 60, [0.6, 1.5], minR, 0.25, 0, 6);
      const shroom = new THREE.SphereGeometry(0.5, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2);
      this.scatter([[shroom, new THREE.MeshStandardMaterial({ color: 0x220a30, emissive: 0x7ae8ff, emissiveIntensity: 1.6 })]], 300, [0.4, 1.4], minR - 2, 0.3, 0, 7);
    }
  }

  private spawnNodes(p: PlanetDef) {
    this.nodes = [];
    // cada recurso rende um item por puxada do gancho, então há mais deles
    for (let i = 0; i < 96; i++) {
      const item = weighted(p.recursos);
      const ang = this.rand() * Math.PI * 2;
      const r = (this.pad?.r ?? 12) + 4 + Math.pow(this.rand(), 0.8) * 200;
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
