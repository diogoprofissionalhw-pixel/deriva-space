import * as THREE from 'three';
import { model as readyModel } from '../resources/models';

import type { Game } from '../core/Game';
import type { Target, TargetSource } from './targets';
import type { PlanetDef } from './planets';
import { buildItemModel } from '../resources/itemModels';
import { itemName } from '../resources/items';
import { CaveSystem, ceilK, floorK, type Cave, type CaveSample } from './Caves';
import { shadeObject } from './caveLight';
import { HeightFog } from './heightFog';
import { SurfaceMood } from './SurfaceMood';
import { Relics } from './Relics';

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

export interface SurfaceGround { seed: number; o: [number, number]; gy: number; pad: [number, number, number] }

interface Node extends Target { item: string; baseY: number; cave: boolean; occU: { value: number } | null }

/** Montanhas no horizonte (m), por planeta. */
const MOUNT: Record<string, number> = { cinza: 70, hydra: 150, vesper: 110 };
/** Rocha nas encostas íngremes e detalhes do chão, por planeta. */
const ROCK: Record<string, number> = { cinza: 0x2b2d32, hydra: 0x5f8aa8, vesper: 0x22192f };
const ss = THREE.MathUtils.smoothstep;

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
  private fog = new HeightFog();
  /** Luz, céu e névoa de cada planeta. */
  readonly mood: SurfaceMood;
  /** Monólitos, fósseis, vigias e o colosso (ver `Relics`). */
  readonly relics: Relics;
  /** Ar do lugar (0 = alto da atmosfera, 1 = chão), para a neblina. */
  private air = 1;
  /** Cavernas do lugar (vêm da semente e da origem, iguais para a dupla). */
  readonly caves = new CaveSystem((x, z) => this.noise(x, z));
  /** Caixas das cavernas alinhadas à grade da malha principal (furos nela). */
  private caveRects: { x0: number; z0: number; x1: number; z1: number; coarse: number }[] = [];
  private palette: THREE.Color[] = [];
  private rockColor = new THREE.Color();
  /** Tempestade (ver `Weather`): mistura a cor e a densidade da neblina. */
  weatherFog: { color: THREE.Color; density: number; k: number } | null = null;

  constructor(private game: Game) {
    this.mood = new SurfaceMood(game);
    this.relics = new Relics(game, this);
  }

  get active() { return this.planet !== null; }
  /** Nível de referência do relevo (para o convidado montar o mesmo chão). */
  get level() { return this.groundY; }
  /** Terreno montado (descendo ou pousado). */
  get ready() { return this.def !== null; }
  targets() { return this.nodes; }
  /** Origem do relevo (x, z), para o convidado montar o mesmo chão. */
  get originXZ(): [number, number] { return [this.origin.x, this.origin.z]; }

  /** Altura do relevo sem a área plana do pouso. */
  baseHeight(x: number, z: number): number {
    const p = this.def;
    if (!p) return -Infinity;
    const dx = x - this.origin.x, dz = z - this.origin.z;
    let h = this.noise(dx / 90, dz / 90) * p.relevo + this.noise(dx / 18 + 50, dz / 18) * p.relevo * 0.18;
    if (p.id === 'cinza') {
      // crateras rasas do ruído e crateras de impacto com borda levantada
      const cr = this.noise(dx / 45 + 9, dz / 45 - 4);
      h -= Math.max(0, cr - 0.35) * 18;
      h += this.craters(dx, dz);
    } else if (p.id === 'hydra') {
      // cristas de pressão do gelo
      const r = 1 - Math.abs(this.noise(dx / 140 + 7, dz / 140 - 3));
      h += r * r * r * 9;
    }
    // montanhas no horizonte (longe de onde dá para andar)
    const dist = Math.hypot(dx, dz);
    if (dist > 460) {
      const n = 1 - Math.abs(this.noise(dx / 420 + 3, dz / 420 - 9));
      h += ss(dist, 480, 1500) * n * n * (MOUNT[p.id] ?? 80);
    }
    return this.groundY + h;
  }

  /** Crateras de impacto (bacia + borda), presas a uma grade de 140 m. */
  private craters(dx: number, dz: number) {
    const CELL = 140;
    const ci = Math.floor(dx / CELL), cj = Math.floor(dz / CELL);
    let h = 0;
    for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) {
      const r = (k: number) => hash3(i, j, this.seed * 13 + k);
      if (r(0) > 0.6) continue;
      const rad = 12 + r(3) * 26;
      const d = Math.hypot(dx - (i + 0.15 + r(1) * 0.7) * CELL, dz - (j + 0.15 + r(2) * 0.7) * CELL) / rad;
      if (d > 2.2) continue;
      const depth = rad * 0.26, rim = depth * 0.38;
      h += d < 1 ? depth * (d * d - 1) + rim * d * d * d * d : rim * Math.exp(-(((d - 1) / 0.38) ** 2));
    }
    return h;
  }

  /** Caverna em (x, z), se houver. */
  caveAt(x: number, z: number): CaveSample | null { return this.caves.caves.length ? this.caves.at(x, z) : null; }

  /** Teto (C) e topo do morro (T) da caverna; `covered` = há rocha por cima. */
  private rock(s: CaveSample, x: number, z: number, floor: number) {
    const T = this.caves.hillTop(s.cave, x, z, this.baseHeight(x, z), s.hm);
    const C = floor + s.room * ceilK(s.m);
    return { C, T, covered: s.hm > 0.001 && C < T - 0.01 };
  }

  /** Superfície de cima (topo do morro sobre as cavernas; senão o chão). */
  topAt(x: number, z: number): number {
    const f = this.heightAt(x, z);
    const s = this.caveAt(x, z);
    if (!s || s.hm <= 0.001) return f;
    const r = this.rock(s, x, z, f);
    return r.covered ? r.T : f;
  }

  /**
   * Luz do dia num ponto (1 = céu aberto, perto de 0 = fundo de caverna):
   * escurece bichos, minérios, a lanterna e o abrigo contra tempestades.
   */
  lightAt(x: number, y: number, z: number): number {
    const s = this.caveAt(x, z);
    if (!s || s.m < 0.003) return 1;
    const f = this.heightAt(x, z);
    const r = this.rock(s, x, z, f);
    if (!r.covered || y > (r.C + r.T) / 2) return 1;
    return this.caves.occ(s.cave, x, z);
  }

  /** Dentro do vão de uma caverna (embaixo da rocha)? */
  insideCave(pos: THREE.Vector3): Cave | null {
    const s = this.caveAt(pos.x, pos.z);
    if (!s || s.m < 0.02) return null;
    const r = this.rock(s, pos.x, pos.z, this.heightAt(pos.x, pos.z));
    return pos.y < (r.C + r.T) / 2 ? s.cave : null;
  }

  /** Altura do chão (mundo) em x,z. */
  heightAt(x: number, z: number): number {
    const raw = this.baseHeight(x, z);
    const pad = this.pad;
    let h = raw;
    if (pad) {
      const k = THREE.MathUtils.smoothstep(Math.hypot(x - pad.x, z - pad.z), pad.r, pad.r + 30);
      h = pad.level + (raw - pad.level) * k;
    }
    const s = this.caveAt(x, z);
    if (s && s.m > 0) h -= s.depth * floorK(s.m);
    return h;
  }

  /** Colisão do jogador com o chão e com a borda do mapa. */
  resolveSphere(pos: THREE.Vector3, radius: number, vel: THREE.Vector3): number {
    if (!this.def) return -Infinity;
    let up = -Infinity;
    if (this.pad) {
      const dx = pos.x - this.center.x, dz = pos.z - this.center.z;
      const r = Math.hypot(dx, dz);
      if (r > LIMIT) { pos.x = this.center.x + (dx / r) * LIMIT; pos.z = this.center.z + (dz / r) * LIMIT; vel.x *= -0.2; vel.z *= -0.2; }
      this.relics.collide(pos, radius, vel);
    }
    const s = this.caveAt(pos.x, pos.z);
    if (s && (s.m > 0.003 || s.hm > 0.001)) return this.resolveCave(s, pos, radius, vel);
    const ground = this.heightAt(pos.x, pos.z);
    if (pos.y - radius < ground) {
      pos.y = ground + radius;
      if (vel.y < 0) vel.y = 0;
      up = 1;
    }
    return up;
  }

  /**
   * Colisão perto de uma caverna: em cima do morro, o topo dele é o chão; no vão,
   * chão e teto, e paredes (teto baixo ou chão íngreme demais) empurram para dentro.
   */
  private resolveCave(s: CaveSample, pos: THREE.Vector3, radius: number, vel: THREE.Vector3): number {
    let F = this.heightAt(pos.x, pos.z);
    let r = this.rock(s, pos.x, pos.z, F);
    if (r.covered && pos.y > (r.C + r.T) / 2) {
      if (pos.y - radius < r.T) { pos.y = r.T + radius; if (vel.y < 0) vel.y = 0; return 1; }
      return -Infinity;
    }
    // parede: só a esfera de baixo (perto do chão) é empurrada
    if (s.m > 0.003 && pos.y - radius < F + 0.7) {
      const e = 0.6;
      const slope = Math.hypot(this.heightAt(pos.x + e, pos.z) - F, this.heightAt(pos.x, pos.z + e) - F) / e;
      const low = r.covered && r.C - F < 2.3;
      if (slope > 1.25 || low) {
        const c = s.cave;
        const gx = this.caves.sample(c, pos.x + e, pos.z).m - this.caves.sample(c, pos.x - e, pos.z).m;
        const gz = this.caves.sample(c, pos.x, pos.z + e).m - this.caves.sample(c, pos.x, pos.z - e).m;
        const gl = Math.hypot(gx, gz);
        if (gl > 1e-5) {
          const nx = gx / gl, nz = gz / gl;
          const push = Math.min(0.35, 0.08 + (low ? (2.3 - (r.C - F)) * 0.3 : (slope - 1.25) * 0.25));
          pos.x += nx * push;
          pos.z += nz * push;
          const into = vel.x * nx + vel.z * nz;
          if (into < 0) { vel.x -= nx * into; vel.z -= nz * into; }
          const s2 = this.caveAt(pos.x, pos.z);
          F = this.heightAt(pos.x, pos.z);
          if (s2) r = this.rock(s2, pos.x, pos.z, F);
        }
      }
    }
    let up = -Infinity;
    if (pos.y - radius < F) { pos.y = F + radius; if (vel.y < 0) vel.y = 0; up = 1; }
    if (r.covered && pos.y + radius > r.C) {
      pos.y = r.C - radius;
      if (vel.y > 0) vel.y = 0;
      up = Math.max(up, -1);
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
    this.palette = planet.chao.map((h) => new THREE.Color(h));
    this.rockColor.setHex(ROCK[planet.id] ?? 0x45484e);
    this.caves.layout(planet, seed, origin.x, origin.z);
    this.rebuild();
    g.scene.add(this.group);
    this.saved ??= { bg: g.scene.background as THREE.Color, fog: g.scene.fog };
    g.scene.background = this.skyColor;
    g.scene.fog = this.fog;
    this.mood.enter(planet);
    g.skyPlanets.show(planet);
    this.setAir(1);
  }

  /**
   * Céu e neblina conforme a altitude: `k` = 0 no alto da atmosfera, 1 no chão.
   * Lá em cima o céu é mais escuro e a neblina rala (dá para ver o chão de longe).
   */
  setAir(k: number) {
    this.air = THREE.MathUtils.clamp(k, 0, 1);
    this.applyFog();
  }

  /**
   * Céu e névoa do lugar, misturados com a tempestade (se houver): névoa de distância
   * escura e uma névoa rasteira que enche os vales (os morros saem de dentro dela).
   */
  private applyFog() {
    const p = this.def, L = this.mood.look;
    if (!p || !L) return;
    const k = this.air;
    const space = new THREE.Color(0x02030a);
    this.fog.color.copy(space).lerp(new THREE.Color(L.fog), p.atmosfera === null ? 1 : 0.45 + 0.55 * k);
    // sem ar a névoa não muda com a altura (esconde a borda do chão lá longe)
    this.fog.density = p.atmosfera === null ? L.density : L.density * (0.12 + 0.88 * k * k);
    this.fog.mist = L.mist;
    this.fog.falloff = L.mistFall;
    this.fog.base = (this.pad?.level ?? this.groundY) + L.mistBase;
    const w = this.weatherFog;
    if (w && w.k > 0) {
      this.fog.color.lerp(w.color, w.k);
      this.fog.density += (w.density - this.fog.density) * w.k;
      this.fog.mist += (1 - this.fog.mist) * w.k * 0.5;
      this.fog.falloff += w.k * 10;
    }
    this.fog.sync();
    this.skyColor.copy(this.fog.color);
    this.mood.sky(k, w ? w.color : null, w?.k ?? 0);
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
    this.game.creatures.populate();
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

  /** Chão montado (semente, origem do relevo, nível e ponto de pouso), para salvar e para a dupla. */
  groundState(): SurfaceGround | null {
    if (!this.def || !this.pad) return null;
    return { seed: this.seed, o: [this.origin.x, this.origin.z], gy: this.groundY, pad: [this.pad.x, this.pad.z, this.pad.level] };
  }

  /**
   * Pouso imediato (carregar jogo ou entrar numa sala já pousada). Com `ground`, monta
   * exatamente o mesmo chão de antes (mesmas cavernas, recursos e bichos).
   */
  land(planet: PlanetDef, seed = Math.floor(this.rand() * 1e6) + 1, ground?: SurfaceGround | null) {
    if (ground) {
      this.prepare(planet, ground.seed, ground.gy, new THREE.Vector3(ground.o[0], 0, ground.o[1]));
      this.settle(ground.pad[0], ground.pad[1], ground.pad[2]);
      this.activate();
      return;
    }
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
    this.mood.leave();
    g.space.sky.visible = true;
    g.skyPlanets.show(null);
    g.player.gravity = 7.5;
    this.planet = null;
    this.pad = null;
  }

  private clear() {
    this.game.creatures?.clear();
    this.relics?.clear();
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
    // caixas das cavernas encaixadas na grade da malha principal (que fica furada ali)
    const step = SIZE / 180, gx = this.center.x - SIZE / 2, gz = this.center.z - SIZE / 2;
    this.caveRects = this.caves.caves.map((c) => ({
      x0: gx + Math.floor((c.x0 - gx) / step) * step, x1: gx + Math.ceil((c.x1 - gx) / step) * step,
      z0: gz + Math.floor((c.z0 - gz) / step) * step, z1: gz + Math.ceil((c.z1 - gz) / step) * step, coarse: step,
    }));
    this.group.add(this.terrainMesh(p, SIZE, 180, 0, 0));
    this.group.add(this.terrainMesh(p, FAR, 110, SIZE / 2 - 40, p.relevo * 0.5 + 2));
    const host = {
      planet: p,
      base: (x: number, z: number) => this.baseHeight(x, z),
      coarse: (x: number, z: number) => this.heightAt(x, z),
      noise: (x: number, z: number) => this.noise(x, z),
      groundColor: (x: number, z: number, y: number, slope: number, out: THREE.Color) => this.groundColor(x, z, y, slope, out),
    };
    this.caves.caves.forEach((c, i) => this.group.add(this.caves.build(c, host, this.caveRects[i])));
    this.buildDecor(p);
    this.relics.build(p);
  }

  /** Cor do chão: altura, manchas, rocha nas encostas e detalhes de cada planeta. */
  groundColor(x: number, z: number, y: number, slope: number, out: THREE.Color): THREE.Color {
    const p = this.def!;
    const [ca, cb, cd] = this.palette;
    const rel = y - this.groundY;
    const ox = x - this.origin.x, oz = z - this.origin.z;
    out.copy(ca).lerp(rel > 0 ? cb : cd, Math.min(1, Math.abs(rel) / (p.relevo * 0.8)));
    const n = this.noise(ox / 25 + 300, oz / 25), patch = this.noise(ox / 70 - 120, oz / 70 + 40);
    out.offsetHSL(0, 0, n * 0.04 + patch * 0.035);
    if (slope > 0.3) out.lerp(this.rockColor, Math.min(0.8, (slope - 0.3) * 1.1));
    if (p.id === 'hydra') {
      // rachaduras azuis no gelo
      const r = Math.abs(this.noise(ox / 28 + 5, oz / 28 - 5));
      if (r < 0.035) out.lerp(new THREE.Color(0x3d8fd0), ((0.035 - r) / 0.035) * 0.6);
    } else if (p.id === 'vesper' && patch > 0.22) {
      // musgo azul-esverdeado
      out.lerp(new THREE.Color(0x1f5a54), Math.min(0.55, (patch - 0.22) * 2.2));
    } else if (p.id === 'cinza' && patch < -0.3) {
      // poeira mais clara
      out.lerp(new THREE.Color(0x9a9ca3), Math.min(0.4, (-0.3 - patch) * 1.6));
    }
    return out;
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
    const rects = hole ? [] : this.caveRects;
    for (let i = 0; i < segs; i++) for (let j = 0; j < segs; j++) {
      const x0 = -half + i * step, z0 = -half + j * step, x1 = x0 + step, z1 = z0 + step;
      if (hole && Math.max(Math.abs(x0), Math.abs(x1)) < hole && Math.max(Math.abs(z0), Math.abs(z1)) < hole) continue;
      const mx = cx + (x0 + x1) / 2, mz = cz + (z0 + z1) / 2;
      if (rects.some((r) => mx > r.x0 && mx < r.x1 && mz > r.z0 && mz < r.z1)) continue;
      const a = [x0, vy(x0, z0), z0], b = [x0, vy(x0, z1), z1], c = [x1, vy(x1, z1), z1], d = [x1, vy(x1, z0), z0];
      pos.push(...a, ...b, ...d, ...b, ...c, ...d);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.computeVertexNormals();
    // cores por face (visual low-poly)
    const cols = new Float32Array(pos.length);
    const col = new THREE.Color();
    for (let i = 0; i < pos.length; i += 9) {
      const xs = [pos[i], pos[i + 3], pos[i + 6]], ys = [pos[i + 1], pos[i + 4], pos[i + 7]], zs = [pos[i + 2], pos[i + 5], pos[i + 8]];
      const ux = xs[1] - xs[0], uy = ys[1] - ys[0], uz = zs[1] - zs[0], vx = xs[2] - xs[0], vy = ys[2] - ys[0], vz = zs[2] - zs[0];
      const ny = uz * vx - ux * vz;
      const slope = Math.hypot(uy * vz - uz * vy, ux * vy - uy * vx) / Math.max(1e-6, Math.abs(ny));
      this.groundColor(cx + (xs[0] + xs[1] + xs[2]) / 3, cz + (zs[0] + zs[1] + zs[2]) / 3, (ys[0] + ys[1] + ys[2]) / 3 + drop, slope, col);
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
  private scatter(parts: [THREE.BufferGeometry, THREE.Material][], count: number, scale: [number, number], minR: number, tilt = 0.15, sink = 0, salt = 1, stretch = false) {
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
      const cs = this.caveAt(x, z);
      if (cs && cs.m > 0.005) continue;
      const s = scale[0] + r(3) * (scale[1] - scale[0]);
      q.setFromEuler(new THREE.Euler((r(4) - 0.5) * tilt, r(5) * 6.28, (r(6) - 0.5) * tilt));
      const sy = stretch ? s * (0.55 + r(7) * 0.9) : s;
      mats.push(new THREE.Matrix4().compose(new THREE.Vector3(x, this.topAt(x, z) - sink * s, z), q, new THREE.Vector3(s, sy, stretch ? s * (0.7 + r(8) * 0.6) : s)));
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
      this.scatter([[lumpy(1, 1), mat({ color: 0x7a7d84, roughness: 0.95 })]], 260, [0.5, 4], minR, 1.5, 0.4, 1, true);
      this.scatter([[lumpy(1, 2), mat({ color: 0x5d6066, roughness: 0.95 })]], 40, [4, 9], minR + 10, 0.6, 0.45, 8, true);
      this.scatter([[new THREE.DodecahedronGeometry(1, 0), mat({ color: 0x8c8f96, roughness: 0.95 })]], 700, [0.12, 0.45], minR - 3, 1.5, 0.3, 9, true);
      this.scatter([[new THREE.ConeGeometry(0.4, 2.2, 5), mat({ color: 0x9a9da6 })]], 90, [0.6, 2.2], minR, 0.8, 0.2, 2);
    } else if (p.id === 'hydra') {
      const spike = new THREE.ConeGeometry(0.8, 6, 6);
      spike.translate(0, 3, 0);
      const ice = mat({ color: 0xcdeeff, roughness: 0.1, emissive: 0x2a6a9a, emissiveIntensity: 0.25, transparent: true, opacity: 0.85 });
      this.scatter([[spike, ice]], 220, [0.4, 2.2], minR, 0.5, 0, 3);
      this.scatter([[new THREE.BoxGeometry(2, 1.4, 2), mat({ color: 0xeaf6ff, roughness: 0.3 })]], 120, [0.5, 2.5], minR, 0.9, 0.3, 4, true);
      // colunas de gelo altas e lascas pelo chão
      const col = new THREE.CylinderGeometry(0.7, 1.1, 9, 6);
      col.translate(0, 4.5, 0);
      this.scatter([[col, ice]], 45, [0.6, 1.6], minR + 8, 0.25, 0.5, 10, true);
      this.scatter([[new THREE.OctahedronGeometry(0.5, 0), ice]], 500, [0.2, 0.6], minR - 3, 1.2, 0.1, 11, true);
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
      // tufos de capim alienígena e flores que brilham
      this.scatter([[grassTuft(), mat({ color: 0x2f5a52, roughness: 0.8, emissive: 0x0b3a34, emissiveIntensity: 0.5, side: THREE.DoubleSide })]], 1400, [0.7, 1.6], minR - 3, 0.35, 0, 12);
      const bloom = new THREE.IcosahedronGeometry(0.22, 0);
      bloom.translate(0, 0.5, 0);
      this.scatter([[bloom, new THREE.MeshStandardMaterial({ color: 0x220a30, emissive: 0xff6ae6, emissiveIntensity: 2 })]], 260, [0.6, 1.3], minR - 2, 0.3, 0, 13);
    }
  }

  private spawnNodes(p: PlanetDef) {
    this.nodes = [];
    let id = 0;
    // na superfície: o que não é minério (os minérios ficam nas cavernas)
    for (let n = 0, tries = 0; n < 72 && tries < 500; tries++) {
      const ang = this.rand() * Math.PI * 2;
      const r = (this.pad?.r ?? 12) + 4 + Math.pow(this.rand(), 0.8) * 200;
      const x = this.center.x + Math.cos(ang) * r, z = this.center.z + Math.sin(ang) * r;
      const item = pickW(p.recursos, this.rand());
      const cs = this.caveAt(x, z);
      if (cs && (cs.m > 0.003 || cs.hm > 0.05)) continue;
      this.addNode(id++, item, x, z, false);
      n++;
    }
    // nas cavernas: minérios espalhados pelo chão das salas
    for (const c of this.caves.caves) for (const room of c.rooms) {
      const want = Math.round((room.r * room.r) / 24);
      for (let n = 0, tries = 0; n < want && tries < want * 8; tries++) {
        const a = this.rand() * Math.PI * 2, d = Math.sqrt(this.rand()) * room.r * 0.9;
        const x = room.x + Math.cos(a) * d, z = room.z + Math.sin(a) * d;
        const item = pickW(p.cavernas, this.rand());
        if (this.caves.sample(c, x, z).m < 0.6) continue;
        this.addNode(id++, item, x, z, true);
        n++;
      }
    }
  }

  private addNode(id: number, item: string, x: number, z: number, cave: boolean) {
    const { model, lift } = oreObject(item, this.rand);
    const obj = new THREE.Group();
    obj.add(model);
    const y = this.heightAt(x, z) + lift;
    obj.position.set(x, y, z);
    obj.rotation.y = this.rand() * 6;
    this.group.add(obj);
    // no escuro da caverna o minério só aparece com a lanterna
    const occU = cave ? shadeObject(obj) : null;
    if (occU) occU.value = this.lightAt(x, y + 0.5, z);
    this.nodes.push({
      object: obj, velocity: new THREE.Vector3(), radius: 0.9, label: itemName(item), hookable: true, hooked: false,
      id, loot: { [item]: 1 }, dead: false, item, baseY: y, cave, occU,
    });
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
    if (this.def) this.mood.update(dt);
    if (!this.planet) return;
    this.applyFog();
    this.relics.update(dt);
    const t = this.game.time;
    for (const n of this.nodes) {
      if (n.hooked) {
        const d = (n.pullTo ?? pullTo).clone().sub(n.object.position);
        const dist = d.length();
        n.object.position.addScaledVector(d.normalize(), Math.min(dist, (4 + dist * 1.2) * dt));
        n.object.rotation.y += dt * 3;
        if (n.occU) n.occU.value = this.lightAt(n.object.position.x, n.object.position.y, n.object.position.z);
        if (dist < 1.4) { n.dead = true; onCollected(n.loot); }
      } else if (n.item === 'fruta' || n.item === 'cristal') {
        n.object.position.y = n.baseY + Math.sin(t * 1.5 + n.baseY) * 0.12; // leve pulsar
      }
    }
    for (const n of this.nodes) if (n.dead) this.group.remove(n.object);
    this.nodes = this.nodes.filter((n) => !n.dead);
  }
}

/** Recurso no chão já em escala; `lift` = quanto o centro fica acima do chão. */
export function oreObject(item: string, rand: () => number): { model: THREE.Group; lift: number } {
  const model = nodeModel(item, rand);
  const big = item === 'fruta' ? 1.8 : 2.6;
  if (!model.userData.real) model.scale.multiplyScalar(big);
  return { model, lift: model.userData.real ? -0.15 : 0.5 * big * 0.5 };
}

/** Sorteio com pesos usando o gerador dado (igual para a dupla). */
function pickW<T>(entries: [T, number][], r: number): T {
  const total = entries.reduce((s, [, w]) => s + w, 0);
  let k = r * total;
  for (const [v, w] of entries) { k -= w; if (k <= 0) return v; }
  return entries[0][0];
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

/** Pedra irregular (dodecaedro com os vértices mexidos). */
function lumpy(r: number, salt: number): THREE.BufferGeometry {
  const g = new THREE.DodecahedronGeometry(r, 1);
  const p = g.attributes.position as THREE.BufferAttribute;
  const seen = new Map<string, number>();
  for (let i = 0; i < p.count; i++) {
    const key = `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
    let k = seen.get(key);
    if (k === undefined) { k = 0.8 + hash3(i, salt, seen.size) * 0.4; seen.set(key, k); }
    p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * 0.8, p.getZ(i) * k);
  }
  g.computeVertexNormals();
  return g;
}

/** Tufo de capim: cinco lâminas finas abertas em leque. */
function grassTuft(): THREE.BufferGeometry {
  const pos: number[] = [];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2, lean = 0.25;
    const cx = Math.cos(a), cz = Math.sin(a), px = -cz * 0.05, pz = cx * 0.05;
    pos.push(px, 0, pz, -px, 0, -pz, cx * lean, 0.9 + (i % 2) * 0.3, cz * lean);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}
