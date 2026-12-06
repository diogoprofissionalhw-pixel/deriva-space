import * as THREE from 'three';
import type { Game } from '../core/Game';
import type { Target, TargetSource } from './targets';
import { DeathWormModel, WORM_LOOK, wormLength, bodyRadius, type WormKind } from './deathWorm';
import { WormDust } from './wormDust';
import { WALK_LIMIT } from './Surface';
import { HOLE_REACH, type Hole } from './wormHoles';
import { itemName } from '../resources/items';

/**
 * Minhocas da Morte de Cinza: duas normais e uma rei, enormes e cegas. Já estão
 * andando por baixo do chão quando alguém pousa e rodam o mapa inteiro. Caçam
 * pelo barulho: passos (correr é o pior), pulos que batem no chão, golpes, o
 * laser e sinalizadores (que servem de isca). Quem anda agachado, de Bota
 * Abafadora ou fica parado passa quase sem ser ouvido.
 *
 *  roam   → passeia funda pelo mapa (o sismógrafo mostra)
 *  stalk  → ouviu algo: sobe um pouco e vai devagar na direção (a terra treme)
 *  hunt   → tem certeza: corre raso até o último barulho
 *  warn   → embaixo do ponto: o chão racha e cospe terra (dá para fugir)
 *  arc    → sai do chão com a boca aberta, morde quem estiver em cima, ergue-se,
 *           ruge e mergulha de volta mais à frente (dois buracos)
 *  sink   → o corpo inteiro passa pelo arco e some
 *  search → rodeia o lugar procurando; qualquer barulho e volta a caçar
 *  dead   → o corpo cai no chão e depois afunda; volta da borda do mapa mais tarde
 *
 * Nunca saem perto da plataforma, das cavernas (dentro delas não se ouve nada)
 * nem das estruturas. Quem hospeda simula; o convidado recebe o estado e refaz
 * o mesmo bote pelo plano (ponto, direção, altura).
 */
export type WState = 'roam' | 'stalk' | 'hunt' | 'warn' | 'arc' | 'sink' | 'search' | 'dead' | 'gone';
const STATES: WState[] = ['roam', 'stalk', 'hunt', 'warn', 'arc', 'sink', 'search', 'dead', 'gone'];
/** Estados em que ela aparece. */
const SHOWN = new Set<WState>(['arc', 'sink', 'dead']);
/** Quanto cada estado faz o chão tremer (sismógrafo, câmera, ronco). */
const QUAKE: Record<WState, number> = { roam: 0.28, stalk: 0.6, hunt: 1, warn: 1.6, arc: 1.4, sink: 1, search: 0.55, dead: 0, gone: 0 };
const UNDER_ACTIVE = new Set<WState>(['stalk', 'hunt', 'warn', 'search']);

interface WSpec {
  nome: string;
  hp: number;
  /** Alcance da audição para um barulho de nível 1 (correndo). */
  hear: number;
  roam: number;
  stalk: number;
  hunt: number;
  /** Altura do bote, distância até onde mergulha, raio da mordida. */
  H: number;
  D: number;
  bite: number;
  dmg: number;
  /** Tempo erguida rugindo antes de mergulhar (s). */
  loom: number;
  warn: number;
  respawn: number;
  loot: Record<string, number>;
  /** Quanto vira por segundo debaixo da terra (rad/s). */
  turn: number;
}

export const WORM_SPEC: Record<WormKind, WSpec> = {
  normal: { nome: 'Minhoca da Morte', hp: 520, hear: 85, roam: 5, stalk: 8, hunt: 14, H: 23, D: 33, bite: 7, dmg: 55, loom: 1.6, warn: 1.5, respawn: 600, loot: { timpano: 1 }, turn: 1.4 },
  rei: { nome: 'Minhoca-Rei', hp: 1500, hear: 115, roam: 4.5, stalk: 7.5, hunt: 13, H: 36, D: 52, bite: 10.5, dmg: 80, loom: 2.1, warn: 1.8, respawn: 1200, loot: { timpano: 2, nucleo: 2, cristal: 3 }, turn: 1.1 },
};

/** Bote planejado: onde sai, para onde mergulha, altura e o chão nos dois pontos. */
interface Plan { x: number; z: number; fx: number; fz: number; D: number; H: number; y0: number; y1: number; bite: boolean }

interface WTarget extends Target { worm: Worm; bone: number }

interface Worm {
  i: number;
  kind: WormKind;
  spec: WSpec;
  model: DeathWormModel;
  R: number;
  len: number;
  head: THREE.Vector3;
  dir: THREE.Vector3;
  yaw: number;
  depth: number;
  state: WState;
  st: number;
  hp: number;
  /** Desconfiança (0..1+): passa de 1 e ela caça. */
  sus: number;
  heard: { x: number; z: number } | null;
  heardT: number;
  way: { x: number; z: number } | null;
  wayT: number;
  plan: Plan | null;
  /** Caminho da cabeça (o mais novo primeiro): o corpo vem atrás. */
  trail: THREE.Vector3[];
  pts: THREE.Vector3[];
  open: number;
  listen: number;
  flash: number;
  dead: number;
  respawn: number;
  showT: number;
  dustT: number;
  lastMark: THREE.Vector3;
  lastTunnel: THREE.Vector3;
  bit: boolean;
  slam: boolean;
  holeB: boolean;
  warned: boolean;
  parts: WTarget[];
  /** Corpo caindo (morta): velocidade e destino de cada osso. */
  corpse: { vy: number[]; to: THREE.Vector3[] } | null;
  goal: THREE.Vector3;
  /** Desistiu de um barulho onde não dá para sair: fica surda por estes segundos. */
  deaf: number;
}

interface Sound { x: number; z: number; lvl: number }
interface Prey { id: string; feet: THREE.Vector3 }
/** Marcas que ficam no planeta (coordenadas do mapa): buracos [u, v, r, d] e túneis [u, v, fundura]. */
export interface WormMarks { h: number[]; t: number[] }

const turn = (a: number, b: number, k: number) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * Math.min(1, k);
const r2 = (v: number) => Math.round(v * 100) / 100;
const ss = THREE.MathUtils.smoothstep;
const DUST = 0x8d8478;
const ICHOR = 0xd9a04a;
const RISE = 0.75;
const MAX_TUNNEL = 2500;
/** Folga entre a borda do chão da nave e o que o buraco do bote mexe no chão (m). */
const PAD_GAP = 14;
/** Até onde do barulho ela procura um lugar para sair quando ali não dá (nave, caverna, estrutura). */
const EDGE_SEARCH = 40;

export class Worms implements TargetSource {
  list: Worm[] = [];
  readonly group = new THREE.Group();
  readonly dust: WormDust;
  /** Perigo para a trilha sonora (0–1). */
  threat = 0;
  /** Tremor do chão onde estou (0..~1,6): sismógrafo. */
  vib = 0;
  /** Meu barulho agora (0..1,6), para o medidor. */
  level = 0;
  /** Direção (rad, no mundo) e distância da minhoca mais perto. */
  nearYaw = 0;
  nearDist = Infinity;
  /** Buracos e túneis de cada planeta (fica no jogo salvo). */
  marks: Record<string, WormMarks> = {};
  private impulses: (Sound & { life: number })[] = [];
  /** Barulho que eu mesmo faço com ferramentas (decai). */
  private imp = 0;
  private wasGround = true;
  private stepLvl = 0;
  private airT = 0;
  private fallV = 0;
  /** Convidado: maior barulho desde o último envio. */
  private netNoise = 0;
  private flareT = 0;
  private hinted = false;
  private warnHint = -1;
  private tv = new THREE.Vector3();
  private tv2 = new THREE.Vector3();

  constructor(private game: Game) {
    game.scene.add(this.group);
    this.dust = new WormDust(game.scene, () => game.player.gravity);
  }

  /** Há minhocas neste chão (Cinza)? */
  get active() { return this.list.length > 0; }

  targets(): Target[] {
    const out: Target[] = [];
    const s = this.game.surface;
    for (const w of this.list) {
      if (w.state !== 'arc' && w.state !== 'sink') continue;
      for (const t of w.parts) {
        const p = t.object.position;
        if (p.y > s.heightAt(p.x, p.z) - w.R * 0.4) out.push(t);
      }
    }
    return out;
  }

  has(t: Target | null): t is WTarget {
    return !!t && (t as WTarget).worm !== undefined && this.list.includes((t as WTarget).worm);
  }

  clear() {
    for (const w of this.list) { this.group.remove(w.model.root); w.model.dispose(); }
    this.list = [];
    this.impulses = [];
    this.dust.clear();
    this.threat = 0;
    this.vib = 0;
    this.nearDist = Infinity;
    this.game.surface?.relics.sound.quake(0);
  }

  /** Chegou em Cinza: as três já estão andando por baixo do mapa. */
  populate() {
    this.clear();
    const s = this.game.surface;
    if (s.def?.id !== 'cinza' || !s.pad) return;
    this.restoreMarks();
    const kinds: WormKind[] = ['normal', 'normal', 'rei'];
    kinds.forEach((k, i) => {
      const w = this.make(i, k);
      this.list.push(w);
      // no pouso elas já rondam a 140–260 m (antes nasciam do outro lado do mapa e
      // demoravam minutos para ouvir alguém)
      this.spawn(w, i === 0 ? 20 + Math.random() * 25 : 60 + Math.random() * 90, [140, 260]);
    });
    this.hinted = false;
  }

  private make(i: number, kind: WormKind): Worm {
    const model = new DeathWormModel(kind);
    model.root.visible = false;
    this.group.add(model.root);
    const L = model.look;
    const parts: WTarget[] = [];
    const w = {
      i, kind, spec: WORM_SPEC[kind], model, R: L.R, len: wormLength(L),
      head: new THREE.Vector3(), dir: new THREE.Vector3(0, 0, 1), yaw: 0, depth: 13,
      state: 'roam' as WState, st: 0, hp: WORM_SPEC[kind].hp, sus: 0, heard: null, heardT: 0, way: null, wayT: 0, plan: null,
      trail: [], pts: Array.from({ length: L.bones }, () => new THREE.Vector3()),
      open: 0, listen: 0, flash: 0, dead: 0, respawn: 0, showT: 60, dustT: 0,
      lastMark: new THREE.Vector3(1e9, 0, 0), lastTunnel: new THREE.Vector3(1e9, 0, 0),
      bit: false, slam: false, holeB: false, warned: false, parts, corpse: null, goal: new THREE.Vector3(), deaf: 0,
    } as Worm;
    for (let b = 0; b < L.bones; b += b < 6 ? 2 : 3) {
      const s = b * L.S;
      parts.push({
        object: new THREE.Object3D(), velocity: new THREE.Vector3(), radius: b === 0 ? L.R * 1.35 : bodyRadius(L, s) * 1.05,
        label: '', hookable: false, hooked: false, loot: {}, dead: false, id: i * 100 + b, creature: true, worm: w, bone: b,
      });
    }
    this.label(w);
    return w;
  }

  private label(w: Worm) {
    const t = `${w.spec.nome} · ${Math.max(0, Math.ceil(w.hp))}/${w.spec.hp}`;
    for (const p of w.parts) p.label = p.bone === 0 ? `${t} · cabeça` : t;
  }

  /**
   * Volta a andar por baixo da terra num ponto longe de todo mundo (`ring` = a essa
   * distância da plataforma, em vez do ponto mais longe).
   */
  private spawn(w: Worm, show = 60 + Math.random() * 90, ring?: [number, number]) {
    const s = this.game.surface, c = s.walkCenter;
    const preys = this.preys();
    let best = { x: c.x, z: c.z }, bd = -1;
    for (let n = 0; n < 16; n++) {
      const a = Math.random() * Math.PI * 2;
      const o = ring && s.pad ? s.pad : c, r = ring ? ring[0] + Math.random() * (ring[1] - ring[0]) : WALK_LIMIT * (0.45 + Math.random() * 0.45);
      const { x, z } = this.clampMap(o.x + Math.cos(a) * r, o.z + Math.sin(a) * r);
      const d = preys.reduce((m, p) => Math.min(m, Math.hypot(p.feet.x - x, p.feet.z - z)), 1e9);
      if (d > bd) { bd = d; best = { x, z }; }
      if (ring && d > ring[0] * 0.8) break;
    }
    w.hp = w.spec.hp;
    w.sus = 0;
    w.heard = null;
    w.plan = null;
    w.corpse = null;
    w.dead = 0;
    w.deaf = 0;
    w.depth = 13;
    w.yaw = Math.random() * Math.PI * 2;
    w.head.set(best.x, s.heightAt(best.x, best.z) - w.depth, best.z);
    w.goal.copy(w.head);
    w.showT = show;
    w.model.root.visible = false;
    this.set(w, 'roam');
    this.label(w);
  }

  private set(w: Worm, st: WState) {
    w.state = st;
    w.st = 0;
    w.way = null;
    w.wayT = 0;
  }

  // ─── Barulho ────────────────────────────────────────────────────────
  /** Aqui um barulho chega até elas? (não dentro das cavernas, nem perto da plataforma) */
  audible(p: THREE.Vector3) {
    const s = this.game.surface;
    if (!this.active || !s.pad) return false;
    if (Math.hypot(p.x - s.pad.x, p.z - s.pad.z) < s.pad.r + 10) return false;
    return !s.insideCave(p);
  }

  /** Barulho meu com uma ferramenta (golpe, laser, gancho): `k` até ~1,5. */
  bump(k: number) { this.imp = Math.max(this.imp, k); }

  /** Barulho num ponto do chão (sinalizador caindo e queimando): isca. */
  noiseAt(x: number, z: number, lvl: number, life = 0.6) {
    if (!this.active) return;
    if (!this.audible(this.tv.set(x, this.game.surface.heightAt(x, z) + 0.5, z))) return;
    if (this.game.net?.isGuest) { this.game.net.act({ k: 'noise', x: r2(x), z: r2(z), l: r2(lvl), t: r2(life) }); return; }
    this.impulses.push({ x, z, lvl, life });
  }

  /** Quem hospeda: barulho que um convidado mandou. */
  remoteNoise(x: number, z: number, lvl: number, life: number) {
    this.impulses.push({ x, z, lvl: Math.min(1.6, lvl), life: Math.min(3, life) });
  }

  /** Bota Abafadora nos pés? */
  private muffled() { return this.game.gear('botas') === 'bota_abafadora'; }

  /** Meu barulho agora: passos (pela velocidade), queda e ferramentas. */
  private myLevel(dt: number) {
    const pl = this.game.player;
    this.imp = Math.max(0, this.imp - dt * 2.2);
    const boots = this.muffled();
    let lvl = 0;
    if (pl.grounded) {
      const v = Math.hypot(pl.velocity.x, pl.velocity.z);
      lvl = v < 0.5 ? 0 : v < 2.6 ? 0.12 : v < 5.2 ? 0.5 : 1;
      if (boots) lvl *= 0.3;
      this.stepLvl = lvl;
      this.airT = 0;
      // pousou de um pulo ou de uma queda: a pancada no chão
      if (!this.wasGround) this.imp = Math.max(this.imp, Math.min(1.6, Math.abs(this.fallV) / 7) * (boots ? 0.45 : 1));
    } else {
      this.fallV = pl.velocity.y;
      // correndo em chão irregular os pés saem do chão por instantes: os passos continuam
      this.airT += dt;
      if (this.airT < 0.35) lvl = this.stepLvl;
    }
    this.wasGround = pl.grounded;
    lvl = Math.max(lvl, this.imp);
    return this.audible(pl.feet) ? lvl : 0;
  }

  /** Convidado: o barulho a mandar no pacote do jogador (o maior desde o último). */
  takeNoise() {
    const n = this.netNoise;
    this.netNoise = 0;
    return r2(n);
  }

  private sounds(): Sound[] {
    const g = this.game;
    const out: Sound[] = [];
    if (this.level > 0) out.push({ x: g.player.position.x, z: g.player.position.z, lvl: this.level });
    for (const [, pos, nz] of g.net?.peerNoise() ?? []) if (nz > 0 && this.audible(pos)) out.push({ x: pos.x, z: pos.z, lvl: Math.min(1.6, nz) });
    for (const f of g.flares.burning()) if (this.audible(f)) out.push({ x: f.x, z: f.z, lvl: 0.55 });
    for (const im of this.impulses) out.push(im);
    return out;
  }

  private preys(): Prey[] {
    const g = this.game;
    const out: Prey[] = [];
    if (g.survival.health > 0) out.push({ id: 'me', feet: g.player.feet });
    for (const [id, eye] of g.net?.peerPositions() ?? []) out.push({ id, feet: eye.add(this.tv2.set(0, -1.6, 0)).clone() });
    return out;
  }

  // ─── Onde pode sair ─────────────────────────────────────────────────
  canBreach(x: number, z: number, r: number) {
    const s = this.game.surface;
    const pad = s.pad, c = s.walkCenter;
    if (!pad) return false;
    const reach = r * HOLE_REACH;
    if (Math.hypot(x - pad.x, z - pad.z) < pad.r + PAD_GAP + reach) return false;
    if (Math.hypot(x - c.x, z - c.z) > WALK_LIMIT - 6 - reach) return false;
    for (let k = 0; k < 9; k++) {
      const a = (k / 8) * Math.PI * 2, d = k === 8 ? 0 : reach + 6;
      const cs = s.caveAt(x + Math.cos(a) * d, z + Math.sin(a) * d);
      if (cs && (cs.m > 0.002 || cs.hm > 0.001)) return false;
    }
    if (s.caveNear(x, z, reach + 4)) return false;
    return !s.relics.near(x, z, reach + 8);
  }

  private makePlan(w: Worm, x: number, z: number, bite: boolean): Plan | null {
    const s = this.game.surface, sp = w.spec, r = w.R * 1.5;
    if (!this.canBreach(x, z, r)) return null;
    const H = sp.H * (0.9 + Math.random() * 0.2);
    for (const da of [0, 0.5, -0.5, 1.1, -1.1, 1.9, -1.9, Math.PI]) {
      const a = w.yaw + da, fx = Math.sin(a), fz = Math.cos(a);
      for (const D of [sp.D, sp.D * 0.75]) {
        const bx = x + fx * D, bz = z + fz * D;
        if (!this.canBreach(bx, bz, r)) continue;
        return { x, z, fx, fz, D, H, y0: s.heightAt(x, z), y1: s.heightAt(bx, bz), bite };
      }
    }
    return null;
  }

  /**
   * Bote o mais perto possível do barulho: no próprio ponto ou, se ali não dá (perto da
   * nave, de cavernas ou de estruturas), no lugar mais próximo de onde ela pode sair —
   * ela surge na borda e ruge. Antes ela ficava presa embaixo do jogador, trocando de
   * caçar para procurar a cada quadro, sem nunca sair.
   */
  private planNear(w: Worm, x: number, z: number): Plan | null {
    const direct = this.makePlan(w, x, z, true);
    if (direct) return direct;
    for (let r = 3; r <= EDGE_SEARCH; r += 3) {
      const n = Math.max(8, Math.round(r * 0.8)), a0 = Math.random() * Math.PI * 2;
      for (let k = 0; k < n; k++) {
        const a = a0 + (k / n) * Math.PI * 2;
        const plan = this.makePlan(w, x + Math.sin(a) * r, z + Math.cos(a) * r, true);
        if (plan) return plan;
      }
    }
    return null;
  }

  /** Nenhum lugar para sair perto do barulho: perde o interesse por um tempo e vai embora. */
  private giveUp(w: Worm) {
    const h = w.heard ?? { x: w.head.x, z: w.head.z };
    w.sus = 0;
    w.heard = null;
    w.deaf = 15 + Math.random() * 10;
    this.set(w, 'roam');
    const a = Math.atan2(w.head.x - h.x, w.head.z - h.z) + (Math.random() - 0.5);
    w.way = this.clampMap(h.x + Math.sin(a) * 90, h.z + Math.cos(a) * 90);
    w.wayT = 30;
  }

  // ─── Quem hospeda ───────────────────────────────────────────────────
  update(dt: number) {
    if (!this.active) return;
    this.level = this.myLevel(dt);
    const sounds = this.sounds();
    for (const im of this.impulses) im.life -= dt;
    this.impulses = this.impulses.filter((i) => i.life > 0);
    const preys = this.preys();
    for (const w of this.list) {
      this.think(w, dt, sounds, preys);
      this.render(w, dt);
    }
    this.feel(dt);
    this.dust.update(dt, (x, z) => this.game.surface.heightAt(x, z));
  }

  private think(w: Worm, dt: number, sounds: Sound[], preys: Prey[]) {
    const s = this.game.surface, sp = w.spec;
    w.st += dt;
    if (w.deaf > 0) w.deaf -= dt;
    // ouvir (embaixo da terra)
    if (!SHOWN.has(w.state) && w.state !== 'gone' && w.state !== 'warn') {
      let best: Sound | null = null, bs = 0;
      if (w.deaf <= 0) for (const so of sounds) {
        const range = sp.hear * so.lvl;
        const d = Math.hypot(so.x - w.head.x, so.z - w.head.z);
        if (d >= range) continue;
        const k = so.lvl * (1 - d / range);
        if (k > bs) { bs = k; best = so; }
      }
      if (best && bs > 0.015) {
        w.heard = { x: best.x, z: best.z };
        w.heardT = 0;
        w.sus += bs * dt * (w.state === 'search' ? 2.6 : 1.2);
      } else w.heardT += dt;
      w.sus = Math.max(0, w.sus - dt * 0.12);
    }
    w.listen += ((w.state === 'stalk' || w.state === 'hunt' || w.state === 'search' ? 1 : 0.15) - w.listen) * Math.min(1, dt * 2);

    switch (w.state) {
      case 'roam': {
        w.wayT -= dt;
        if (!w.way || w.wayT <= 0 || Math.hypot(w.way.x - w.head.x, w.way.z - w.head.z) < 12) { w.way = this.wander(w, preys); w.wayT = 40 + Math.random() * 30; }
        this.burrow(w, w.way.x, w.way.z, sp.roam, 13, dt);
        if (w.sus > 0.25) { this.set(w, 'stalk'); return; }
        // de vez em quando sai do chão longe de todo mundo (para ser vista)
        w.showT -= dt;
        if (w.showT <= 0) {
          w.showT = 70 + Math.random() * 90;
          const d = preys.reduce((m, p) => Math.min(m, Math.hypot(p.feet.x - w.head.x, p.feet.z - w.head.z)), 1e9);
          if (d > 110 && d < 340) {
            const plan = this.makePlan(w, w.head.x, w.head.z, false);
            if (plan) { w.plan = plan; this.set(w, 'warn'); }
          }
        }
        return;
      }
      case 'stalk': {
        const h = w.heard!;
        const d = Math.hypot(h.x - w.head.x, h.z - w.head.z);
        if (d > 6) this.burrow(w, h.x, h.z, sp.stalk, 8, dt);
        else this.circle(w, h.x, h.z, 10, sp.stalk * 0.6, 8, dt);
        if (w.sus >= 1) { this.set(w, 'hunt'); return; }
        if (w.sus < 0.05 || w.st > 40) this.set(w, 'roam');
        return;
      }
      case 'hunt': {
        const h = w.heard!;
        const d = Math.hypot(h.x - w.head.x, h.z - w.head.z);
        this.burrow(w, h.x, h.z, sp.hunt, 5, dt);
        if (d < 3) {
          const plan = this.planNear(w, h.x, h.z);
          if (plan) { w.plan = plan; w.warned = false; this.set(w, 'warn'); }
          else this.giveUp(w);
          return;
        }
        if (w.heardT > 10 || w.st > 50) this.set(w, 'search');
        return;
      }
      case 'warn': {
        const p = w.plan!;
        this.burrow(w, p.x, p.z, sp.stalk, 4, dt);
        if (w.st >= (p.bite ? sp.warn : 0.6)) this.startArc(w, true);
        return;
      }
      case 'arc':
      case 'sink':
        this.advance(w, dt, preys);
        return;
      case 'search': {
        const c = w.heard ?? { x: w.head.x, z: w.head.z };
        this.circle(w, c.x, c.z, 14, sp.stalk, 7, dt);
        if (w.sus >= 0.8 && w.st > 1) { w.sus = 1; this.set(w, 'hunt'); return; }
        if (w.st > 12) { w.sus = 0; this.set(w, 'roam'); }
        return;
      }
      case 'dead':
        this.advanceDead(w, dt);
        if (w.st > 46) { this.set(w, 'gone'); w.respawn = sp.respawn; w.model.root.visible = false; }
        return;
      case 'gone':
        w.respawn -= dt;
        if (w.respawn <= 0) this.spawn(w);
        return;
    }
  }

  /** Próximo ponto do passeio: quase sempre perto de alguém (a tensão), senão qualquer lugar. */
  private wander(w: Worm, preys: Prey[]) {
    const c = this.game.surface.walkCenter;
    if (preys.length && Math.random() < 0.65) {
      const p = preys[Math.floor(Math.random() * preys.length)].feet;
      const a = Math.random() * Math.PI * 2, r = 30 + Math.random() * 70;
      return this.clampMap(p.x + Math.cos(a) * r, p.z + Math.sin(a) * r);
    }
    const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * WALK_LIMIT * 0.95;
    return { x: c.x + Math.cos(a) * r, z: c.z + Math.sin(a) * r };
  }

  private clampMap(x: number, z: number) {
    const c = this.game.surface.walkCenter;
    const dx = x - c.x, dz = z - c.z, d = Math.hypot(dx, dz), max = WALK_LIMIT * 0.95;
    return d > max ? { x: c.x + (dx / d) * max, z: c.z + (dz / d) * max } : { x, z };
  }

  /** Anda por baixo da terra (vira como um bicho grande: em curva). */
  private burrow(w: Worm, tx: number, tz: number, speed: number, depth: number, dt: number) {
    const s = this.game.surface, c = s.walkCenter;
    const dx = tx - w.head.x, dz = tz - w.head.z, d = Math.hypot(dx, dz);
    let want = Math.atan2(dx, dz);
    // longe demais da área: volta
    if (Math.hypot(w.head.x - c.x, w.head.z - c.z) > WALK_LIMIT + 30) want = Math.atan2(c.x - w.head.x, c.z - w.head.z);
    const sharp = 1 + 5 * (1 - Math.min(1, d / 25));
    w.yaw = turn(w.yaw, want, dt * w.spec.turn * sharp);
    const v = Math.min(speed, d / Math.max(dt, 1e-3) + 0.5);
    w.head.x += Math.sin(w.yaw) * v * dt;
    w.head.z += Math.cos(w.yaw) * v * dt;
    w.depth += (depth - w.depth) * Math.min(1, dt * 0.7);
    w.head.y = s.heightAt(w.head.x, w.head.z) - w.depth;
    this.marks_(w);
  }

  private circle(w: Worm, cx: number, cz: number, r: number, speed: number, depth: number, dt: number) {
    const a = Math.atan2(w.head.x - cx, w.head.z - cz) + 0.9;
    this.burrow(w, cx + Math.sin(a) * r, cz + Math.cos(a) * r, speed, depth, dt);
  }

  /** Túnel (para a escavação no futuro) e a trilha de terra revolvida quando passa raso. */
  private marks_(w: Worm) {
    const s = this.game.surface;
    if (w.head.distanceTo(w.lastTunnel) > 4) {
      w.lastTunnel.copy(w.head);
      const m = this.planetMarks();
      if (m) {
        const [u, v] = s.toMap(w.head.x, w.head.z);
        m.t.push(Math.round(u * 10) / 10, Math.round(v * 10) / 10, Math.round(w.depth * 10) / 10);
        if (m.t.length > MAX_TUNNEL * 3) m.t.splice(0, m.t.length - MAX_TUNNEL * 3);
      }
    }
  }

  // ─── O bote ─────────────────────────────────────────────────────────
  private arcTimes(w: Worm) {
    const tl = w.spec.loom;
    const tf = Math.max(1.1, (w.plan!.D * 1.25) / (w.spec.hunt * 1.5));
    return { tr: RISE, tl, tf, end: RISE + tl + tf };
  }

  /** Cabeça no bote, `tau` s depois de sair: posição, direção e boca. */
  private arcPose(w: Worm, tau: number, out: THREE.Vector3, dir: THREE.Vector3) {
    const p = w.plan!, R = w.R, H = p.H;
    const { tr, tl, tf } = this.arcTimes(w);
    const ax = p.x + p.fx * H * 0.12, az = p.z + p.fz * H * 0.12, ay = p.y0 + H;
    const y0 = p.y0 - R * 2.5;
    if (tau < tr) {
      const k = 1 - (1 - tau / tr) ** 3;
      out.set(p.x + (ax - p.x) * k, y0 + (ay - y0) * k, p.z + (az - p.z) * k);
      dir.set(ax - p.x, ay - y0, az - p.z).normalize();
      return 0.35 + 0.6 * k;
    }
    if (tau < tr + tl) {
      const u = (tau - tr) / tl, sw = Math.sin(u * Math.PI);
      const side = Math.sin(tau * 2.1) * R * 0.3;
      out.set(ax - p.fx * H * 0.14 * sw + p.fz * side, ay + H * 0.05 * sw, az - p.fz * H * 0.14 * sw - p.fx * side);
      // olha para cima rugindo e depois baixa a cabeça para o bote
      const look = ss(u, 0.3, 1);
      dir.set(p.fx * (0.12 + 0.8 * look), 1 - 1.45 * look, p.fz * (0.12 + 0.8 * look)).normalize();
      return 0.82 + 0.18 * Math.sin(tau * 11);
    }
    const u = Math.min(1, (tau - tr - tl) / tf), e = u * u * (1.6 - 0.6 * u);
    const bx = p.x + p.fx * p.D, bz = p.z + p.fz * p.D, by = p.y1 - R * 3;
    const cx = ax + p.fx * p.D * 0.5, cz = az + p.fz * p.D * 0.5, cy = ay + H * 0.05;
    const m = 1 - e;
    out.set(m * m * ax + 2 * m * e * cx + e * e * bx, m * m * ay + 2 * m * e * cy + e * e * by, m * m * az + 2 * m * e * cz + e * e * bz);
    dir.set(2 * m * (cx - ax) + 2 * e * (bx - cx), 2 * m * (cy - ay) + 2 * e * (by - cy), 2 * m * (cz - az) + 2 * e * (bz - cz)).normalize();
    return 0.95;
  }

  /** Mergulhou: a cabeça segue em frente e para baixo; o corpo passa pelo arco. */
  private sinkPose(w: Worm, t: number, out: THREE.Vector3, dir: THREE.Vector3) {
    const p = w.plan!, v = w.spec.hunt * 1.2;
    const bx = p.x + p.fx * p.D, bz = p.z + p.fz * p.D, by = p.y1 - w.R * 3;
    const d = t * v;
    out.set(bx + p.fx * d * 0.82, by - Math.min(d * 0.57, 9), bz + p.fz * d * 0.82);
    dir.set(p.fx * 0.82, d * 0.57 < 9 ? -0.57 : 0, p.fz * 0.82).normalize();
    return Math.max(0.1, 0.9 - t * 0.6);
  }

  private sinkTime(w: Worm) { return (w.len + w.R * 4) / (w.spec.hunt * 1.2); }

  /** Começa o bote: buraco, erupção, rugido (`host` = abre o buraco de verdade). */
  private startArc(w: Worm, host: boolean) {
    const p = w.plan!;
    const R = w.R;
    this.set(w, 'arc');
    w.bit = false;
    w.slam = false;
    w.holeB = false;
    // o corpo vem de baixo, na direção de onde ela veio
    const start = new THREE.Vector3(p.x, p.y0 - R * 2.5, p.z);
    w.trail = [];
    for (let i = 0; i <= w.len + 4; i += 1) w.trail.push(new THREE.Vector3(start.x - p.fx * i * 0.64, start.y - i * 0.77, start.z - p.fz * i * 0.64));
    w.head.copy(start);
    w.model.root.visible = true;
    if (host) this.dig(p.x, p.z, R);
    this.dust.erupt(p.x, p.y0, p.z, R * 1.6, DUST);
    this.shakeAt(p.x, p.z, 1.6, 60);
    const d = this.distToMe(p.x, p.z);
    this.game.surface.relics.sound.erupt(Math.max(0, 1 - d / 260), w.kind === 'rei');
  }

  /** Bote e mergulho (os dois lados). */
  private advance(w: Worm, dt: number, preys: Prey[] | null) {
    const p = w.plan!;
    const host = preys !== null;
    if (w.state === 'arc') {
      const T = this.arcTimes(w);
      const before = w.st - dt;
      w.open = this.arcPose(w, w.st, w.head, w.dir);
      // mordida: na hora em que a boca passa do chão
      if (host && p.bite && !w.bit && w.st > 0.12) {
        w.bit = true;
        for (const pr of preys!) {
          const d = Math.hypot(pr.feet.x - p.x, pr.feet.z - p.z);
          if (d < w.spec.bite && pr.feet.y > p.y0 - 4 && pr.feet.y < p.y0 + 7) this.hurt(w, pr, w.spec.dmg, p.x, p.z);
        }
      }
      // rugido no alto
      if (before < T.tr + 0.1 && w.st >= T.tr + 0.1) {
        const d = this.distToMe(w.head.x, w.head.z);
        this.game.surface.relics.sound.roar(Math.max(0.05, 1 - d / 320), w.kind === 'rei');
        this.shakeAt(w.head.x, w.head.z, 0.6, 80);
      }
      // a cabeça bate no chão do outro lado
      const fallU = (w.st - T.tr - T.tl) / T.tf;
      if (!w.holeB && fallU > 0.82) {
        w.holeB = true;
        const bx = p.x + p.fx * p.D, bz = p.z + p.fz * p.D;
        if (host) this.dig(bx, bz, w.R);
        this.dust.erupt(bx, p.y1, bz, w.R * 1.5, DUST);
        this.shakeAt(bx, bz, 1.4, 60);
        this.game.surface.relics.sound.erupt(Math.max(0, 1 - this.distToMe(bx, bz) / 260) * 0.8, w.kind === 'rei');
        if (host && p.bite && !w.slam) {
          w.slam = true;
          for (const pr of preys!) {
            const d = Math.hypot(pr.feet.x - bx, pr.feet.z - bz);
            if (d < w.spec.bite * 0.85 && Math.abs(pr.feet.y - p.y1) < 6) this.hurt(w, pr, w.spec.dmg * 0.6, bx, bz);
          }
        }
      }
      this.pushTrail(w, w.st > T.tr && w.st < T.tr + T.tl);
      if (host && w.st >= T.end) this.set(w, 'sink');
      return;
    }
    // sink
    w.open = this.sinkPose(w, w.st, w.head, w.dir);
    this.pushTrail(w, false);
    w.dustT -= dt;
    if (w.dustT <= 0 && w.st < 2.5) {
      w.dustT = 0.15;
      const bx = p.x + p.fx * p.D, bz = p.z + p.fz * p.D;
      this.dust.puff(bx, p.y1, bz, 1.2, DUST, w.R * 1.2);
    }
    if (host && w.st >= this.sinkTime(w)) {
      w.model.root.visible = false;
      w.depth = 9;
      w.yaw = Math.atan2(p.fx, p.fz);
      if (!w.heard) w.heard = { x: p.x, z: p.z };
      w.sus = 0.5;
      this.set(w, 'search');
    }
  }

  private pushTrail(w: Worm, frozen: boolean) {
    if (frozen) return;
    const tr = w.trail;
    if (!tr.length || tr[0].distanceToSquared(w.head) > 0.25) tr.unshift(w.head.clone());
  }

  /** Abre um buraco (quem hospeda) e guarda no planeta. */
  private dig(x: number, z: number, R: number) {
    const s = this.game.surface;
    const r = R * 1.5;
    s.holes.add(x, z, r, r * 1.2);
    const m = this.planetMarks();
    if (m) {
      const [u, v] = s.toMap(x, z);
      m.h.push(r2(u), r2(v), r2(r), r2(r * 1.2));
      if (m.h.length > 48 * 4) m.h.splice(0, m.h.length - 48 * 4);
    }
  }

  private hurt(w: Worm, p: Prey, dmg: number, fromX: number, fromZ: number) {
    const g = this.game;
    const dx = p.feet.x - fromX, dz = p.feet.z - fromZ, d = Math.hypot(dx, dz) || 1;
    const push: [number, number, number] = [(dx / d) * 7, 9, (dz / d) * 7];
    g.effects.burst(p.feet.clone().add(this.tv.set(0, 1, 0)), 0xff4030, 18, 4, 0.5, 0.3);
    if (p.id === 'me') {
      g.player.velocity.set(push[0], push[1], push[2]);
      g.player.grounded = false;
      g.hurtPlayer(dmg, w.spec.nome);
    } else g.net?.hurtPeer(p.id, dmg, w.spec.nome, push);
  }

  // ─── Morte ──────────────────────────────────────────────────────────
  /** Golpe (adaga, laser). `who` = quem bateu (leva o tímpano se matar). */
  damage(t: Target, dmg: number, from: THREE.Vector3, who = 'me') {
    if (!this.has(t)) return;
    const w = t.worm;
    if (w.state !== 'arc' && w.state !== 'sink') return;
    w.hp -= dmg * (t.bone === 0 ? 1.5 : 1);
    w.flash = 1;
    this.game.effects.burst(t.object.position, ICHOR, 14, 4, 0.5, 0.32);
    this.label(w);
    if (w.hp <= 0) this.kill(w, who, from);
  }

  hitById(id: number, dmg: number, from: THREE.Vector3, who: string) {
    for (const w of this.list) for (const t of w.parts) if (t.id === id) { this.damage(t, dmg, from, who); return; }
  }

  private kill(w: Worm, _who: string, _from: THREE.Vector3) {
    const g = this.game;
    w.hp = 0;
    this.die(w);
    const got: string[] = [];
    for (const [id, n] of Object.entries(w.spec.loot)) { g.inventory.add(id, n); got.push(`${n} ${itemName(id)}`); }
    g.hud.toast(`${w.spec.nome} abatida! Você arrancou: ${got.join(', ')}. Com o tímpano dá para fazer a Bota Abafadora na Bancada de Expedição.`, 'good', 7000);
  }

  /** O corpo despenca (os dois lados). */
  private die(w: Worm) {
    const s = this.game.surface;
    this.set(w, 'dead');
    w.model.root.visible = true;
    const p = w.plan;
    const fx = p?.fx ?? Math.sin(w.yaw), fz = p?.fz ?? Math.cos(w.yaw);
    const vy: number[] = [], to: THREE.Vector3[] = [];
    w.pts.forEach((pt, i) => {
      const ground = s.heightAt(pt.x, pt.z);
      const h = pt.y - ground;
      if (h < -w.R * 0.5) { vy.push(0); to.push(pt.clone()); return; }
      // o que estava no alto tomba para a frente
      const x = pt.x + fx * Math.max(0, h) * 0.6, z = pt.z + fz * Math.max(0, h) * 0.6;
      const r = bodyRadius(w.model.look, i * w.model.look.S);
      to.push(new THREE.Vector3(x, s.heightAt(x, z) + r * 0.7, z));
      vy.push(0);
    });
    w.corpse = { vy, to };
    w.open = 0.55;
    const d = this.distToMe(w.head.x, w.head.z);
    this.game.surface.relics.sound.roar(Math.max(0.05, 1 - d / 320) * 0.9, w.kind === 'rei', true);
  }

  private advanceDead(w: Worm, dt: number) {
    const c = w.corpse;
    w.dead = Math.min(1, w.dead + dt / 1.5);
    if (!c) return;
    const g = this.game.player.gravity;
    let landed = false;
    w.pts.forEach((pt, i) => {
      const to = c.to[i];
      if (pt.y > to.y) {
        c.vy[i] += g * 1.6 * dt;
        pt.y = Math.max(to.y, pt.y - c.vy[i] * dt);
        if (pt.y <= to.y) landed = true;
      }
      pt.x += (to.x - pt.x) * Math.min(1, dt * 1.6);
      pt.z += (to.z - pt.z) * Math.min(1, dt * 1.6);
      // depois de um tempo o chão engole o corpo
      if (w.st > 40) pt.y -= dt * (1 + (w.st - 40) * 0.8);
    });
    if (landed && w.st < 3) {
      w.dustT -= dt;
      if (w.dustT <= 0) {
        w.dustT = 0.1;
        const k = Math.floor(Math.random() * w.pts.length);
        this.dust.puff(w.pts[k].x, w.pts[k].y - w.R * 0.6, w.pts[k].z, 1.4, DUST, w.R);
        this.shakeAt(w.pts[k].x, w.pts[k].z, 0.5, 40);
      }
    }
    w.head.copy(w.pts[0]);
    if (w.pts.length > 1) w.dir.subVectors(w.pts[0], w.pts[1]).setY(0).normalize();
  }

  // ─── Visual (os dois lados) ─────────────────────────────────────────
  private render(w: Worm, dt: number) {
    const g = this.game;
    w.flash = Math.max(0, w.flash - dt * 3);
    // poeira e terra revolvida por cima de quem passa raso
    if (UNDER_ACTIVE.has(w.state) || (w.state === 'roam' && w.depth < 10)) {
      const cam = g.camera.position;
      const near = Math.hypot(w.head.x - cam.x, w.head.z - cam.z) < 170;
      const s = g.surface;
      const F = s.heightAt(w.head.x, w.head.z);
      w.dustT -= dt;
      if (near && w.dustT <= 0) {
        const warn = w.state === 'warn';
        w.dustT = warn ? 0.07 : w.state === 'hunt' ? 0.1 : 0.2;
        const k = warn ? 1.3 : w.state === 'hunt' ? 0.9 : 0.5;
        if (warn && w.plan) {
          const p = w.plan, a = Math.random() * Math.PI * 2, r = Math.random() * w.spec.bite * 1.1;
          const x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r;
          this.dust.geyser(x, s.heightAt(x, z), z, 3 + w.st * 6, DUST);
        } else this.dust.puff(w.head.x, F, w.head.z, k, DUST, w.R * 0.8);
      }
      if (w.depth < 9.5 && w.head.distanceTo(w.lastMark) > 2.5) {
        w.lastMark.copy(w.head);
        s.scar(w.head.x, w.head.z, w.R * 1.1, w.depth < 6 ? 1 : 0.6);
      }
    }
    const m = w.model;
    const show = SHOWN.has(w.state) && w.head.distanceTo(g.camera.position) < 900;
    m.root.visible = show;
    if (!show) return;
    if (w.state !== 'dead') this.posePts(w);
    m.pose(w.pts, w.dir);
    m.animate(dt, { open: w.open, listen: w.listen, speed: w.state === 'sink' ? w.spec.hunt : 3, time: g.time, flash: w.flash, dead: w.dead });
    for (const t of w.parts) t.object.position.copy(w.pts[t.bone]);
  }

  /** Ossos ao longo do caminho da cabeça (o que falta segue reto para baixo). */
  private posePts(w: Worm) {
    const S = w.model.look.S, n = w.pts.length, tr = w.trail;
    w.pts[0].copy(w.head);
    let prev = w.head, need = S, total = 0, i = 1, k = 0;
    for (; k < tr.length && i < n; k++) {
      const p = tr[k];
      const len = prev.distanceTo(p);
      while (i < n && total + len >= need) {
        const t = len > 1e-6 ? (need - total) / len : 0;
        w.pts[i].copy(prev).lerp(p, t);
        i++;
        need = i * S;
      }
      total += len;
      prev = p;
    }
    for (; i < n; i++) { w.pts[i].copy(prev); w.pts[i].y -= need - total; need = (i + 1) * S; }
    if (k < tr.length - 2) tr.length = k + 2;
  }

  /** O corpo é sólido (dá até para subir no cadáver). */
  collide(pos: THREE.Vector3, radius: number, vel: THREE.Vector3): number {
    let up = -Infinity;
    for (const w of this.list) {
      if (!SHOWN.has(w.state) || !w.model.root.visible) continue;
      if (Math.abs(pos.x - w.head.x) > w.len + 20 || Math.abs(pos.z - w.head.z) > w.len + 20) continue;
      const L = w.model.look;
      for (let i = 0; i < w.pts.length; i++) {
        const c = w.pts[i];
        const r = (i === 0 ? L.R * 1.1 : bodyRadius(L, i * L.S)) * 0.92 + radius;
        const dx = pos.x - c.x, dy = pos.y - c.y, dz = pos.z - c.z;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 >= r * r || d2 < 1e-8) continue;
        const d = Math.sqrt(d2), nx = dx / d, ny = dy / d, nz = dz / d;
        pos.set(c.x + nx * r, c.y + ny * r, c.z + nz * r);
        const vn = vel.x * nx + vel.y * ny + vel.z * nz;
        if (vn < 0) { vel.x -= nx * vn; vel.y -= ny * vn; vel.z -= nz * vn; }
        up = Math.max(up, ny);
      }
    }
    return up;
  }

  // ─── O que eu sinto (os dois lados) ─────────────────────────────────
  private distToMe(x: number, z: number) {
    const me = this.game.player.position;
    return Math.hypot(me.x - x, me.z - z);
  }

  private shakeAt(x: number, z: number, k: number, range: number) {
    const d = this.distToMe(x, z);
    if (d < range) this.game.effects.shake = Math.max(this.game.effects.shake, k * (1 - d / range));
  }

  private feel(dt: number) {
    const g = this.game;
    const me = g.player.position;
    let vib = 0, nd = Infinity, ny = 0, threat = 0;
    for (const w of this.list) {
      if (w.state === 'gone' || w.state === 'dead') continue;
      const d = Math.hypot(w.head.x - me.x, w.head.z - me.z);
      const v = QUAKE[w.state] * Math.pow(Math.max(0, 1 - d / 170), 1.6) * (w.kind === 'rei' ? 1.2 : 1);
      vib = Math.max(vib, v);
      if (d < nd) { nd = d; ny = Math.atan2(w.head.x - me.x, w.head.z - me.z); }
      if (w.state === 'hunt' || w.state === 'warn') threat = Math.max(threat, d < 70 ? 1 : 0.6);
      else if (w.state === 'stalk' && d < 90) threat = Math.max(threat, 0.6);
      else if (SHOWN.has(w.state) && d < 120) threat = Math.max(threat, 0.85);
      // o chão está rachando embaixo de mim
      if (w.state === 'warn' && w.plan?.bite && this.warnHint !== w.i && Math.hypot(me.x - w.plan.x, me.z - w.plan.z) < w.spec.bite * 2) {
        this.warnHint = w.i;
        g.hud.toast('O CHÃO ESTÁ RACHANDO EMBAIXO DE VOCÊ — SAIA DAÍ!', 'bad', 2500);
      }
      if (w.state !== 'warn' && this.warnHint === w.i) this.warnHint = -1;
    }
    this.vib += (vib - this.vib) * Math.min(1, dt * 3);
    this.nearDist = nd;
    this.nearYaw = ny;
    this.threat = threat;
    if (this.vib > 0.3 && g.surface.active) g.effects.shake = Math.max(g.effects.shake, (this.vib - 0.3) * 0.35);
    g.surface.relics.sound.quake(this.vib);
    if (!this.hinted && this.vib > 0.22) {
      this.hinted = true;
      g.hud.toast('Sismógrafo: algo enorme se move embaixo da terra. Elas caçam pelo barulho — ande agachado [C] ou fique parado.', 'warn', 7000);
    }
  }

  // ─── Rede ───────────────────────────────────────────────────────────
  /** [estado, x, y, z, rumo, vida, tempo, escuta, plano (x, z, fx, fz, D, H, y0, y1, morde)]. */
  snapshot(): number[][] {
    return this.list.map((w) => {
      const p = w.plan;
      return [STATES.indexOf(w.state), r2(w.head.x), r2(w.head.y), r2(w.head.z), r2(w.yaw), Math.ceil(w.hp), r2(w.st), r2(w.listen),
        ...(p ? [r2(p.x), r2(p.z), r2(p.fx), r2(p.fz), r2(p.D), r2(p.H), r2(p.y0), r2(p.y1), p.bite ? 1 : 0] : [])];
    });
  }

  /** Buracos para o convidado: [versão, x, z, r, d, ...]. */
  holesSnapshot(): number[] {
    const h = this.game.surface.holes;
    return [h.version, ...h.list.flatMap((o) => [r2(o.x), r2(o.z), r2(o.r), r2(o.d)])];
  }

  /** Convidado: aplica o estado recebido. */
  mirror(list: number[][], holes: number[] | undefined) {
    const s = this.game.surface;
    if (holes && holes[0] !== s.holes.version) {
      const hs: Hole[] = [];
      for (let i = 1; i + 3 < holes.length; i += 4) hs.push({ x: holes[i], z: holes[i + 1], r: holes[i + 2], d: holes[i + 3] });
      s.holes.setAll(hs, holes[0]);
    }
    list.forEach((r, i) => {
      const w = this.list[i];
      if (!w) return;
      const st = STATES[r[0]] ?? w.state;
      w.goal.set(r[1], r[2], r[3]);
      w.yaw = r[4];
      if (r[5] < w.hp && st !== 'dead') w.flash = 1;
      w.hp = r[5];
      w.listen = r[7];
      if (r.length > 8) w.plan = { x: r[8], z: r[9], fx: r[10], fz: r[11], D: r[12], H: r[13], y0: r[14], y1: r[15], bite: !!r[16] };
      if (st !== w.state) {
        const was = w.state;
        if (st === 'arc' && w.plan) this.startArc(w, false);
        else if (st === 'sink' && w.plan && was !== 'arc') { this.startArc(w, false); this.set(w, 'sink'); }
        else if (st === 'dead') { if (!SHOWN.has(was)) w.model.root.visible = false; this.die(w); }
        else if (st === 'roam' && (was === 'gone' || was === 'dead')) { w.head.copy(w.goal); w.dead = 0; w.corpse = null; }
        w.state = st;
        if (st === 'warn') w.warned = false;
      }
      if (Math.abs(w.st - r[6]) > 0.35 || r[6] < w.st - 0.35) w.st = r[6];
      this.label(w);
    });
  }

  /** Convidado: anima o que veio de quem hospeda e manda o meu barulho. */
  guestUpdate(dt: number) {
    if (!this.active) return;
    this.level = this.myLevel(dt);
    this.netNoise = Math.max(this.netNoise, this.level);
    // sinalizador meu queimando: isca para elas (quem hospeda não vê o meu)
    this.flareT -= dt;
    if (this.flareT <= 0) {
      this.flareT = 2;
      for (const f of this.game.flares.burning()) this.noiseAt(f.x, f.z, 0.55, 2.2);
    }
    for (const w of this.list) {
      w.st += dt;
      if (w.state === 'arc' && w.plan) {
        const T = this.arcTimes(w);
        this.advance(w, dt, null);
        if (w.st > T.end) w.st = T.end;
      } else if (w.state === 'sink' && w.plan) {
        this.advance(w, dt, null);
        if (w.st > this.sinkTime(w)) w.model.root.visible = false;
      } else if (w.state === 'dead') this.advanceDead(w, dt);
      else {
        w.head.lerp(w.goal, Math.min(1, dt * 6));
        w.depth = this.game.surface.heightAt(w.head.x, w.head.z) - w.head.y;
      }
      this.render(w, dt);
    }
    this.feel(dt);
    this.dust.update(dt, (x, z) => this.game.surface.heightAt(x, z));
  }

  /** Scanner numa minhoca exposta. */
  scanned(t: Target) {
    if (!this.has(t)) return false;
    const w = t.worm;
    this.game.hud.toast(`${w.spec.nome}: vida ${Math.ceil(w.hp)}/${w.spec.hp}. Cega: caça pelo barulho. Ponto fraco: a cabeça (dano ×1,5). Dentro das cavernas e perto da plataforma você não é ouvido.`, 'info', 6000);
    return true;
  }

  // ─── Marcas no planeta ──────────────────────────────────────────────
  private planetMarks(): WormMarks | null {
    const id = this.game.surface.def?.id;
    if (!id || this.game.net?.isGuest) return null;
    return (this.marks[id] ??= { h: [], t: [] });
  }

  /** Buracos e trilhas que já estavam neste planeta (jogo salvo ou pouso anterior). */
  private restoreMarks() {
    const s = this.game.surface;
    const m = this.planetMarks();
    if (!m) return;
    const c = s.walkCenter;
    const hs: Hole[] = [];
    for (let i = 0; i + 3 < m.h.length; i += 4) {
      const [x, z] = s.fromMap(m.h[i], m.h[i + 1]);
      if (Math.hypot(x - c.x, z - c.z) < WALK_LIMIT && this.canBreach(x, z, m.h[i + 2] * 0.5)) hs.push({ x, z, r: m.h[i + 2], d: m.h[i + 3] });
    }
    if (hs.length) s.holes.setAll(hs);
    for (let i = 0; i + 2 < m.t.length; i += 3) {
      if (m.t[i + 2] > 9.5) continue;
      const [x, z] = s.fromMap(m.t[i], m.t[i + 1]);
      if (Math.hypot(x - c.x, z - c.z) < WALK_LIMIT + 20) s.scar(x, z, 3, m.t[i + 2] < 6 ? 1 : 0.6);
    }
  }
}
