import * as THREE from 'three';
import type { Game } from '../core/Game';
import type { Target, TargetSource } from './targets';
import { ceilK, type Cave } from './Caves';
import { shadeObject } from './caveLight';
import { buildMimic, buildScorpion, buildSpider, buildWorm, collectMats, WORM_SEGS, WORM_SPACING, type Rig } from './creatureModels';
import { oreObject } from './Surface';
import { itemName } from '../resources/items';

/**
 * Bichos das cavernas. Quem hospeda simula (sentir, perseguir, atacar, desistir);
 * o convidado só espelha o estado recebido e anima os modelos.
 *
 *  - Minhocão (Cinza): mora embaixo da terra na sala mais funda; sente quem anda
 *    na caverna, cava até perto e sai do chão para morder.
 *  - Mímico (todos): parece um minério; o gancho, o scanner, um golpe ou chegar
 *    perto demais fazem ele mostrar as patas e atacar.
 *  - Aranha-de-gelo (Hydra): pendurada no teto, cai em cima de quem passa embaixo.
 *  - Escorpião-lume (Vesper): patrulha as salas.
 * Todos perdem o interesse (agro) quando o jogador se afasta além do alcance
 * (`leash`) ou sai da caverna, e voltam para casa.
 */
export type CreatureKind = 'minhocao' | 'mimico' | 'aranha' | 'escorpiao';
type State = 'hidden' | 'tunnel' | 'emerge' | 'disguised' | 'reveal' | 'ceiling' | 'drop' | 'idle' | 'chase' | 'return' | 'burrow' | 'climb' | 'dead';
const STATES: State[] = ['hidden', 'tunnel', 'emerge', 'disguised', 'reveal', 'ceiling', 'drop', 'idle', 'chase', 'return', 'burrow', 'climb', 'dead'];
/** Estados em que o bicho não aparece (embaixo da terra). */
const UNDER = new Set<State>(['hidden', 'tunnel']);

interface Spec {
  nome: string;
  hp: number;
  /** Velocidade perseguindo (m/s). Andar = 4,2; correr = 6,8. */
  speed: number;
  dmg: number;
  /** Intervalo entre ataques (s). */
  cd: number;
  /** Distância (no chão) em que consegue acertar. */
  reach: number;
  /** Distância em que percebe alguém. */
  sense: number;
  /** Além dessa distância desiste de perseguir. */
  leash: number;
  radius: number;
  /** Tempo até aparecer de novo depois de morto (s). */
  respawn: number;
  loot: Record<string, number>;
  /** Cor das faíscas ao levar golpe. */
  blood: number;
  /** Folga mínima até a parede (0..1 da máscara da caverna). */
  wall: number;
  dica: string;
}

export const CREATURE_SPEC: Record<CreatureKind, Spec> = {
  minhocao: { nome: 'Minhocão', hp: 220, speed: 5, dmg: 15, cd: 1.8, reach: 3.6, sense: 34, leash: 28, radius: 1.6, respawn: 300, loot: { cristal: 3, niquel: 2 }, blood: 0xffa860, wall: 0.6, dica: 'cego, sente os passos pelo chão. Fuja para fora da caverna.' },
  mimico: { nome: 'Mímico', hp: 100, speed: 5.4, dmg: 10, cd: 1.3, reach: 2.7, sense: 2.6, leash: 22, radius: 1.0, respawn: 240, loot: {}, blood: 0xff8a1f, wall: 0.55, dica: 'imita minério. Derrotado, solta o minério que imitava.' },
  aranha: { nome: 'Aranha-de-gelo', hp: 70, speed: 6, dmg: 8, cd: 1, reach: 2.8, sense: 12, leash: 24, radius: 1.2, respawn: 200, loot: { gelo: 3, cristal: 1 }, blood: 0x9fe8ff, wall: 0.55, dica: 'fica no teto e cai em quem passa embaixo. Frágil.' },
  escorpiao: { nome: 'Escorpião-lume', hp: 120, speed: 5.2, dmg: 14, cd: 1.6, reach: 3, sense: 15, leash: 25, radius: 1.3, respawn: 220, loot: { nucleo: 1, cristal: 2 }, blood: 0x3fffd8, wall: 0.55, dica: 'patrulha as salas. Ferrão forte, mas lento.' },
};

export interface Creature extends Target {
  kind: CreatureKind;
  spec: Spec;
  cave: Cave;
  rig: Rig;
  /** Minhocão: segmentos (o primeiro é a cabeça, que é o `object`). */
  segs: THREE.Group[] | null;
  /** Posição (a mesma do `object`: pés do bicho ou a cabeça do minhocão). */
  pos: THREE.Vector3;
  home: THREE.Vector3;
  start: State;
  state: State;
  /** Tempo no estado atual. */
  st: number;
  hp: number;
  yaw: number;
  speed: number;
  /** Animação do ataque (0..1) e tempo desde o começo dele (-1 = sem ataque). */
  atk: number;
  atkT: number;
  hitDone: boolean;
  cd: number;
  /** Mímico: patas de fora (0..1). Aranha: de cabeça para baixo (0..1). */
  k: number;
  flash: number;
  stun: number;
  deadK: number;
  occU: { value: number };
  base: { m: THREE.MeshStandardMaterial; e: THREE.Color; i: number }[];
  /** Quem está sendo perseguido ('me' = quem hospeda; senão o id do convidado). */
  prey: string | null;
  way: { x: number; z: number; direct: boolean } | null;
  wayT: number;
  rest: number;
  vy: number;
  dustT: number;
  trail: THREE.Vector3[];
  respawn: number;
  item: string;
  silk: THREE.Line | null;
  /** Convidado: posição e rumo recebidos. */
  goal: THREE.Vector3;
  goalYaw: number;
}

interface Prey { id: string; body: THREE.Vector3 }

const ss = THREE.MathUtils.smoothstep;
const turn = (a: number, b: number, k: number) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * Math.min(1, k);
const flat = (a: THREE.Vector3, b: THREE.Vector3) => Math.hypot(a.x - b.x, a.z - b.z);
const r2 = (v: number) => Math.round(v * 100) / 100;
const RED = new THREE.Color(0xff3020);

function rng(seed: number) {
  let s = (Math.abs(Math.floor(seed)) % 2147483646) + 1;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

export class Creatures implements TargetSource {
  list: Creature[] = [];
  readonly group = new THREE.Group();
  private silkMat = new THREE.LineBasicMaterial({ color: 0xcfefff, transparent: true, opacity: 0.6 });
  /** Perigo para a trilha sonora (0–1): algum bicho atrás de você. */
  threat = 0;

  constructor(private game: Game) {
    game.scene.add(this.group);
  }

  targets(): Target[] {
    return this.list.filter((c) => !UNDER.has(c.state) && c.state !== 'dead');
  }

  has(t: Target | null): t is Creature {
    return !!t && this.list.includes(t as Creature);
  }

  byId(id: number) { return this.list.find((c) => c.id === id); }

  clear() {
    for (const c of this.list) c.dead = true;
    this.list = [];
    this.group.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh || (o as THREE.Line).isLine) m.geometry.dispose(); });
    this.group.clear();
    this.threat = 0;
  }

  /** Espalha os bichos pelas cavernas (mesma semente = mesmos bichos para a dupla). */
  populate() {
    this.clear();
    const s = this.game.surface;
    const p = s.def;
    if (!p) return;
    // Hydra fica sem bichos por enquanto: a fauna de lá (adaptada à nevasca, às
    // chuvas de meteoros e aos destroços, e mais encouraçada) vai ser criada pela equipe
    if (p.id === 'hydra') return;
    const R = rng(s.site * 7 + 3);
    let id = 0;
    for (const cave of s.caves.caves) {
      const rooms = cave.rooms;
      const spot = (i: number, frac: number) => {
        const room = rooms[Math.min(rooms.length - 1, Math.max(0, i))];
        for (let n = 0; n < 24; n++) {
          const a = R() * Math.PI * 2, d = Math.sqrt(R()) * room.r * frac;
          const x = room.x + Math.cos(a) * d, z = room.z + Math.sin(a) * d;
          if (s.caves.sample(cave, x, z).m >= 0.8) return new THREE.Vector3(x, s.heightAt(x, z), z);
        }
        return new THREE.Vector3(room.x, s.heightAt(room.x, room.z), room.z);
      };
      const deepest = rooms.reduce((best, r, i) => (r.depth > rooms[best].depth ? i : best), 0);
      if (p.id === 'cinza') this.add(id++, 'minhocao', cave, spot(deepest, 0.3), R);
      if (p.id === 'vesper') { this.add(id++, 'escorpiao', cave, spot(1, 0.5), R); this.add(id++, 'escorpiao', cave, spot(rooms.length - 1, 0.5), R); }
      const ores = p.cavernas.filter(([it]) => it !== 'gelo' && it !== 'cristal');
      const mimics = R() < 0.5 ? 2 : 1;
      for (let i = 0; i < mimics; i++) {
        const total = ores.reduce((t, [, w]) => t + w, 0);
        let k = R() * total, item = ores[0]?.[0] ?? 'ferro';
        for (const [it, w] of ores) { k -= w; if (k <= 0) { item = it; break; } }
        this.add(id++, 'mimico', cave, spot(Math.floor(R() * rooms.length), 0.75), R, item);
      }
    }
  }

  private add(id: number, kind: CreatureKind, cave: Cave, home: THREE.Vector3, R: () => number, item = '') {
    const spec = CREATURE_SPEC[kind];
    let rig: Rig;
    let segs: THREE.Group[] | null = null;
    if (kind === 'minhocao') { const w = buildWorm(); rig = w; segs = w.segs; }
    else if (kind === 'aranha') rig = buildSpider();
    else if (kind === 'escorpiao') rig = buildScorpion();
    else {
      const o = oreObject(item, R);
      o.model.position.y = o.lift;
      // o cascalho fica no chão quando ele levanta e sai andando
      const rb = o.model.getObjectByName('rubble');
      if (rb) {
        o.model.remove(rb);
        const s = this.game.surface;
        rb.position.set(home.x, s.heightAt(home.x, home.z), home.z);
        shadeObject(rb).value = s.lightAt(home.x, rb.position.y + 0.5, home.z);
        this.group.add(rb);
      }
      rig = buildMimic(o.model);
    }
    rig.root.rotation.order = 'YXZ';
    this.group.add(rig.root);
    const occU = shadeObject(rig.root);
    const mats = collectMats(rig.root);
    rig.mats = mats;
    let silk: THREE.Line | null = null;
    if (kind === 'aranha') {
      silk = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 1, 0)]), this.silkMat);
      silk.frustumCulled = false;
      this.group.add(silk);
    }
    const start: State = kind === 'minhocao' ? 'hidden' : kind === 'mimico' ? 'disguised' : kind === 'aranha' ? 'ceiling' : 'idle';
    const c: Creature = {
      object: segs ? segs[0] : rig.root, velocity: new THREE.Vector3(), radius: spec.radius, label: spec.nome,
      hookable: false, hooked: false, loot: kind === 'mimico' ? { [item]: 4 } : { ...spec.loot }, dead: false, id, creature: true,
      kind, spec, cave, rig, segs, pos: (segs ? segs[0] : rig.root).position, home: home.clone(), start, state: start, st: 0, hp: spec.hp, yaw: R() * Math.PI * 2, speed: 0,
      atk: 0, atkT: -1, hitDone: false, cd: 0, k: 0, flash: 0, stun: 0, deadK: 0, occU,
      base: mats.map((m) => ({ m, e: m.emissive.clone(), i: m.emissiveIntensity })),
      prey: null, way: null, wayT: 0, rest: 0, vy: 0, dustT: 0, trail: [], respawn: 0, item, silk,
      goal: new THREE.Vector3(), goalYaw: 0,
    };
    this.reset(c);
    this.list.push(c);
  }

  /** Volta ao começo: em casa, inteiro, sem perseguir ninguém. */
  private reset(c: Creature) {
    const s = this.game.surface;
    const F = s.heightAt(c.home.x, c.home.z);
    c.hp = c.spec.hp;
    c.prey = null;
    c.atk = 0; c.atkT = -1; c.cd = 0; c.stun = 0; c.deadK = 0; c.flash = 0; c.vy = 0; c.rest = 0;
    c.trail = [];
    c.pos.set(c.home.x, F, c.home.z);
    c.k = 0;
    if (c.kind === 'minhocao') c.pos.y = F - 5;
    if (c.kind === 'aranha') { c.pos.y = this.ceilingAt(c, c.home.x, c.home.z) - 0.1; c.k = 1; }
    if (c.segs) for (const g of c.segs) g.scale.setScalar(1);
    else c.rig.root.scale.setScalar(1);
    c.goal.copy(c.pos);
    c.goalYaw = c.yaw;
    this.set(c, c.start);
  }

  private set(c: Creature, st: State) {
    c.state = st;
    c.st = 0;
    c.way = null;
    c.wayT = 0;
    this.flags(c);
  }

  /** Gancho, rede, nome e mira de acordo com o estado. */
  private flags(c: Creature) {
    const disguised = c.kind === 'mimico' && c.state === 'disguised';
    c.hookable = disguised;
    c.creature = !disguised;
    if (!disguised) { c.hooked = false; c.netted = false; }
    c.label = disguised ? itemName(c.item) : `${c.spec.nome} · ${Math.max(0, Math.ceil(c.hp))}/${c.spec.hp}`;
  }

  private ceilingAt(c: Creature, x: number, z: number) {
    const s = this.game.surface;
    const smp = s.caves.sample(c.cave, x, z);
    return s.heightAt(x, z) + smp.room * ceilK(smp.m);
  }

  // ─── Quem hospeda ──────────────────────────────────────────────────
  private preys(): Prey[] {
    const g = this.game;
    const out: Prey[] = [];
    if (g.survival.health > 0) out.push({ id: 'me', body: g.player.position.clone().add(new THREE.Vector3(0, -0.7, 0)) });
    for (const [id, eye] of g.net?.peerPositions() ?? []) out.push({ id, body: eye.add(new THREE.Vector3(0, -0.7, 0)) });
    return out;
  }

  /** Ainda dentro do vão desta caverna (vale a rampa da boca)? */
  private inside(c: Creature, p: THREE.Vector3) {
    const s = this.game.surface;
    const smp = s.caves.sample(c.cave, p.x, p.z);
    if (smp.m < 0.2) return false;
    const F = s.heightAt(p.x, p.z);
    return p.y > F - 2 && p.y < F + smp.room * ceilK(smp.m) + 0.8;
  }

  /** Alguém embaixo da rocha desta caverna, a menos de `range`? (o mais perto) */
  private sense(c: Creature, preys: Prey[], range: number, flatOnly = true): Prey | null {
    let best: Prey | null = null, bd = range;
    for (const p of preys) {
      if (this.game.surface.insideCave(p.body) !== c.cave) continue;
      const d = flatOnly ? flat(p.body, c.pos) : p.body.distanceTo(c.pos);
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }

  private notify(c: Creature, text: string, tone: 'info' | 'warn' | 'bad' = 'bad') {
    if (c.prey === 'me') this.game.hud.toast(text, tone);
  }

  update(dt: number) {
    if (!this.list.length) return;
    const preys = this.preys();
    this.threat = 0;
    for (const c of this.list) {
      this.think(c, dt, preys);
      this.render(c, dt);
    }
  }

  private think(c: Creature, dt: number, preys: Prey[]) {
    const s = this.game.surface;
    const sp = c.spec;
    c.st += dt;
    c.cd = Math.max(0, c.cd - dt);
    c.stun = Math.max(0, c.stun - dt);
    if (c.state !== 'disguised') { c.hooked = false; c.netted = false; }
    const prey = c.prey ? preys.find((p) => p.id === c.prey) ?? null : null;
    const heal = (rate: number) => { c.hp = Math.min(sp.hp, c.hp + rate * dt); };

    switch (c.state) {
      case 'dead':
        c.deadK = Math.min(1, c.deadK + dt / 1.2);
        c.respawn -= dt;
        if (c.respawn <= 0 && !preys.some((p) => flat(p.body, c.home) < 35)) this.reset(c);
        return;

      // ── minhocão ──
      case 'hidden': {
        heal(6);
        // passeia devagar por baixo das salas
        c.wayT -= dt;
        if (!c.way || c.wayT <= 0) {
          const r = c.cave.rooms[Math.floor(Math.random() * c.cave.rooms.length)];
          c.way = { x: r.x, z: r.z, direct: true };
          c.wayT = 20 + Math.random() * 20;
        }
        this.under(c, c.way.x, c.way.z, 2, dt);
        c.rest -= dt;
        if (c.rest > 0) return;
        const p = this.sense(c, preys, sp.sense);
        if (p) { c.prey = p.id; this.set(c, 'tunnel'); this.notify(c, 'O chão da caverna está tremendo…', 'warn'); }
        return;
      }
      case 'tunnel': {
        if (!prey || !this.inside(c, prey.body) || flat(c.pos, prey.body) > sp.sense + 12) { this.lose(c); return; }
        const e = this.emergeSpot(c, prey.body);
        this.under(c, e.x, e.z, 6.5, dt);
        this.rumble(c, dt);
        if (c.st > 1.6 && Math.hypot(e.x - c.pos.x, e.z - c.pos.z) < 1.2) this.emerge(c);
        return;
      }
      case 'emerge': {
        const F = s.heightAt(c.pos.x, c.pos.z);
        c.pos.y = F - 3 + 6.4 * ss(c.st / 1.1, 0, 1);
        if (prey) c.yaw = Math.atan2(prey.body.x - c.pos.x, prey.body.z - c.pos.z);
        if (c.st > 1.1) this.set(c, 'chase');
        return;
      }
      case 'burrow': {
        const F = s.heightAt(c.pos.x, c.pos.z);
        const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw);
        if (s.caves.sample(c.cave, c.pos.x + fx, c.pos.z + fz).m > sp.wall) { c.pos.x += fx * 3 * dt; c.pos.z += fz * 3 * dt; }
        c.pos.y = Math.max(F - 6, c.pos.y - dt * (2 + c.st * 4));
        c.dustT -= dt;
        if (c.dustT <= 0 && c.st < 1) { c.dustT = 0.2; this.dust(c, c.pos.x, F, c.pos.z, 14); }
        if (c.st > 1.8) { this.set(c, 'hidden'); c.rest = 10; c.trail = []; }
        return;
      }

      // ── mímico ──
      case 'disguised': {
        c.k = Math.max(0, c.k - dt * 1.4);
        c.hp = sp.hp;
        const near = preys.find((p) => p.body.distanceTo(c.pos) < sp.sense + 0.6);
        if (c.hooked || c.netted) this.reveal(c, this.closest(c, preys)?.id ?? null);
        else if (near) this.reveal(c, near.id);
        return;
      }
      case 'reveal':
        c.k = Math.min(1, c.st / 0.6);
        if (prey) c.yaw = turn(c.yaw, Math.atan2(prey.body.x - c.pos.x, prey.body.z - c.pos.z), dt * 6);
        if (c.st > 0.75) this.set(c, prey ? 'chase' : 'return');
        return;

      // ── aranha ──
      case 'ceiling': {
        heal(4);
        c.k = 1;
        const p = this.sense(c, preys, sp.sense);
        if (p) { c.prey = p.id; c.vy = 0; this.set(c, 'drop'); this.notify(c, 'Algo caiu do teto!'); }
        return;
      }
      case 'drop': {
        const F = s.heightAt(c.pos.x, c.pos.z);
        const C = this.ceilingAt(c, c.pos.x, c.pos.z);
        c.vy -= 16 * dt;
        c.pos.y += c.vy * dt;
        c.k = ss((c.pos.y - F) / Math.max(1, C - F), 0.15, 0.85);
        if (prey) c.yaw = turn(c.yaw, Math.atan2(prey.body.x - c.pos.x, prey.body.z - c.pos.z), dt * 4);
        if (c.pos.y <= F) {
          c.pos.y = F; c.k = 0;
          this.dust(c, c.pos.x, F, c.pos.z, 20);
          this.set(c, prey ? 'chase' : 'return');
        }
        return;
      }
      case 'climb': {
        const C = this.ceilingAt(c, c.pos.x, c.pos.z);
        const F = s.heightAt(c.pos.x, c.pos.z);
        c.pos.y = Math.min(C - 0.1, c.pos.y + dt * 2.4);
        c.k = Math.min(1, c.k + dt * 1.2);
        heal(4);
        if (c.pos.y >= C - 0.12 && c.k >= 1) this.set(c, 'ceiling');
        else if (c.pos.y < F) c.pos.y = F;
        return;
      }

      // ── escorpião ──
      case 'idle': {
        heal(5);
        const p = this.sense(c, preys, sp.sense);
        if (p) { c.prey = p.id; this.set(c, 'chase'); this.notify(c, `Um ${sp.nome.toLowerCase()} viu você!`); return; }
        c.wayT -= dt;
        if (!c.way || c.wayT <= 0) {
          c.wayT = 3 + Math.random() * 4;
          c.way = null;
          if (Math.random() < 0.7) for (let n = 0; n < 8; n++) {
            const a = Math.random() * Math.PI * 2, d = 2 + Math.random() * 7;
            const x = c.home.x + Math.cos(a) * d, z = c.home.z + Math.sin(a) * d;
            if (s.caves.sample(c.cave, x, z).m >= 0.75) { c.way = { x, z, direct: true }; break; }
          }
        }
        if (c.way && Math.hypot(c.way.x - c.pos.x, c.way.z - c.pos.z) > 0.4) this.walk(c, c.way.x, c.way.z, 1.5, dt);
        else c.speed = 0;
        return;
      }

      case 'return': {
        heal(c.kind === 'mimico' ? 0 : 3);
        if (c.kind !== 'minhocao' && c.st > 1.5) {
          const p = this.sense(c, preys, Math.min(sp.sense, 10));
          if (p) { c.prey = p.id; this.set(c, 'chase'); return; }
        }
        const d = this.go(c, c.home.x, c.home.z, 3.4, dt);
        if (d < 0.6 || c.st > 40) {
          if (c.kind === 'mimico') { c.hp = sp.hp; this.set(c, 'disguised'); }
          else if (c.kind === 'aranha') this.set(c, 'climb');
          else this.set(c, 'idle');
          c.speed = 0;
        }
        return;
      }

      case 'chase': {
        if (!prey || !this.inside(c, prey.body) || prey.body.distanceTo(c.pos) > sp.leash || (c.kind !== 'minhocao' && flat(c.pos, c.home) > 60)) {
          if (prey) this.notify(c, `${sp.nome} perdeu você de vista`, 'info');
          this.lose(c);
          return;
        }
        const d = flat(c.pos, prey.body);
        if (c.atkT < 0 && c.cd <= 0 && d < sp.reach) { c.atkT = 0; c.hitDone = false; c.cd = sp.cd; }
        if (c.stun > 0) c.speed = 0;
        else if (d < c.radius + 0.35 && c.kind !== 'minhocao') {
          // não entra dentro de quem persegue: recua um pouco
          this.walk(c, c.pos.x * 2 - prey.body.x, c.pos.z * 2 - prey.body.z, 2, dt);
          c.yaw = Math.atan2(prey.body.x - c.pos.x, prey.body.z - c.pos.z);
        } else if (d > Math.max(sp.reach * 0.55, c.radius + 0.6)) this.go(c, prey.body.x, prey.body.z, sp.speed * (c.atkT >= 0 ? 1.5 : 1), dt);
        else { c.speed = 0; c.yaw = turn(c.yaw, Math.atan2(prey.body.x - c.pos.x, prey.body.z - c.pos.z), dt * 8); }
        if (c.kind === 'minhocao') {
          const F = s.heightAt(c.pos.x, c.pos.z);
          const want = F + 1.15 + Math.sin(this.game.time * 3) * 0.3 + (c.atkT >= 0 ? 0.6 - c.atk * 1.1 : 0);
          c.pos.y += (want - c.pos.y) * Math.min(1, dt * 3);
        }
        if (c.kind === 'aranha') c.k = Math.max(0, c.k - dt * 3);
        if (prey.id === 'me') this.threat = Math.max(this.threat, d < 25 ? 1 : 0.6);
        break;
      }
    }

    // ataque: o golpe vale no meio da animação, se a presa ainda estiver perto
    if (c.atkT >= 0) {
      c.atkT += dt;
      c.atk = Math.sin(Math.PI * Math.min(1, c.atkT / 0.6));
      if (!c.hitDone && c.atkT >= 0.28) {
        c.hitDone = true;
        if (prey && flat(c.pos, prey.body) < sp.reach + 0.5 && Math.abs(prey.body.y - (c.pos.y + 0.6)) < 2.8) this.bite(c, prey);
      }
      if (c.atkT >= 0.6) { c.atkT = -1; c.atk = 0; }
    }
  }

  private closest(c: Creature, preys: Prey[]) {
    let best: Prey | null = null, bd = Infinity;
    for (const p of preys) { const d = p.body.distanceTo(c.pos); if (d < bd) { bd = d; best = p; } }
    return best;
  }

  /** Desiste da presa e volta para casa. */
  private lose(c: Creature) {
    c.prey = null;
    c.atkT = -1;
    c.atk = 0;
    if (c.kind === 'minhocao') {
      if (c.state === 'tunnel' || c.state === 'hidden') { this.set(c, 'hidden'); c.rest = 6; }
      else this.set(c, 'burrow');
    } else this.set(c, 'return');
  }

  private bite(c: Creature, p: Prey) {
    const g = this.game;
    g.effects.burst(p.body, 0xff4040, 14, 3, 0.4, 0.25);
    if (p.id === 'me') g.hurtPlayer(c.spec.dmg, c.spec.nome);
    else g.net?.hurtPeer(p.id, c.spec.dmg, c.spec.nome);
  }

  private reveal(c: Creature, who: string | null) {
    if (c.state !== 'disguised') return;
    c.prey = who;
    c.hooked = false;
    c.netted = false;
    this.set(c, 'reveal');
    this.game.effects.burst(c.pos.clone().add(new THREE.Vector3(0, 0.8, 0)), 0xff8a1f, 24, 4, 0.6, 0.3);
    this.game.effects.shake = Math.max(this.game.effects.shake, 0.3);
    this.notify(c, `Não era ${itemName(c.item).toLowerCase()}: é um mímico!`);
  }

  /** Onde o minhocão sai do chão: uns 5 m na frente da presa, do lado de dentro da sala. */
  private emergeSpot(c: Creature, p: THREE.Vector3) {
    const caves = this.game.surface.caves;
    const rooms = c.cave.rooms;
    let room = rooms[0], bd = Infinity;
    for (const r of rooms) { const d = Math.hypot(p.x - r.x, p.z - r.z) / r.r; if (d < bd) { bd = d; room = r; } }
    let dx = room.x - p.x, dz = room.z - p.z;
    let len = Math.hypot(dx, dz);
    if (len < 5) { dx = c.pos.x - p.x; dz = c.pos.z - p.z; len = Math.hypot(dx, dz); }
    if (len < 0.01) return { x: p.x, z: p.z };
    const k = Math.min(5, len) / len;
    const x = p.x + dx * k, z = p.z + dz * k;
    return caves.sample(c.cave, x, z).m >= 0.6 ? { x, z } : { x: room.x, z: room.z };
  }

  private emerge(c: Creature) {
    const s = this.game.surface;
    const F = s.heightAt(c.pos.x, c.pos.z);
    c.pos.y = F - 3;
    // o corpo começa todo enterrado, na vertical
    c.trail = [];
    for (let i = 0; i < 70; i++) c.trail.push(new THREE.Vector3(c.pos.x, F - 3 - i * 0.25, c.pos.z));
    this.set(c, 'emerge');
    this.dust(c, c.pos.x, F, c.pos.z, 50);
    this.notify(c, 'O minhocão saiu do chão!');
    const me = this.game.player.position;
    const d = Math.hypot(me.x - c.pos.x, me.z - c.pos.z);
    if (d < 25) this.game.effects.shake = Math.max(this.game.effects.shake, 1.1 * (1 - d / 25));
  }

  /** Embaixo da terra: vai reto, sem paredes. */
  private under(c: Creature, tx: number, tz: number, speed: number, dt: number) {
    const dx = tx - c.pos.x, dz = tz - c.pos.z;
    const d = Math.hypot(dx, dz);
    if (d > 0.01) {
      const step = Math.min(d, speed * dt);
      c.pos.x += (dx / d) * step;
      c.pos.z += (dz / d) * step;
      c.yaw = Math.atan2(dx, dz);
    }
    c.pos.y = this.game.surface.heightAt(c.pos.x, c.pos.z) - 5;
  }

  /** Terra tremendo em cima do minhocão que cava. */
  private rumble(c: Creature, dt: number) {
    c.dustT -= dt;
    if (c.dustT > 0) return;
    c.dustT = 0.25;
    const F = this.game.surface.heightAt(c.pos.x, c.pos.z);
    this.dust(c, c.pos.x, F, c.pos.z, 10);
    const me = this.game.player.position;
    const d = Math.hypot(me.x - c.pos.x, me.z - c.pos.z);
    if (d < 22) this.game.effects.shake = Math.max(this.game.effects.shake, 0.35 * (1 - d / 22));
  }

  private dust(c: Creature, x: number, y: number, z: number, n: number) {
    const color = c.kind === 'aranha' ? 0xd8f0ff : this.game.surface.def?.id === 'vesper' ? 0x5a3b6e : 0x8d8478;
    this.game.effects.burst(new THREE.Vector3(x, y + 0.3, z), color, n, 3.5, 0.9, 0.45);
  }

  /** Anda até (tx, tz) pela caverna (sala por sala quando não dá para ir reto). */
  private go(c: Creature, tx: number, tz: number, speed: number, dt: number) {
    c.wayT -= dt;
    if (!c.way || c.wayT <= 0) { c.way = this.route(c, tx, tz); c.wayT = 0.35; }
    const w = c.way.direct ? { x: tx, z: tz } : c.way;
    this.walk(c, w.x, w.z, speed, dt);
    return Math.hypot(tx - c.pos.x, tz - c.pos.z);
  }

  private lineClear(c: Creature, ax: number, az: number, bx: number, bz: number) {
    const caves = this.game.surface.caves;
    const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 1.5);
    for (let i = 1; i < n; i++) {
      const t = i / n;
      if (caves.sample(c.cave, ax + (bx - ax) * t, az + (bz - az) * t).m < 0.45) return false;
    }
    return true;
  }

  private roomOf(c: Creature, x: number, z: number) {
    let best = 0, bd = Infinity;
    c.cave.rooms.forEach((r, i) => { const d = Math.hypot(x - r.x, z - r.z) / r.r; if (d < bd) { bd = d; best = i; } });
    return best;
  }

  private route(c: Creature, tx: number, tz: number): { x: number; z: number; direct: boolean } {
    const p = c.pos;
    if (this.lineClear(c, p.x, p.z, tx, tz)) return { x: tx, z: tz, direct: true };
    const rooms = c.cave.rooms;
    const mine = this.roomOf(c, p.x, p.z), theirs = this.roomOf(c, tx, tz);
    if (mine !== theirs) {
      const next = rooms[mine + Math.sign(theirs - mine)];
      if (this.lineClear(c, p.x, p.z, next.x, next.z)) return { x: next.x, z: next.z, direct: false };
    }
    return { x: rooms[mine].x, z: rooms[mine].z, direct: false };
  }

  /** Um passo no chão da caverna, escorregando pela parede quando bate nela. */
  private walk(c: Creature, tx: number, tz: number, speed: number, dt: number) {
    const s = this.game.surface;
    const caves = s.caves;
    const p = c.pos;
    let dx = tx - p.x, dz = tz - p.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.05) { c.speed = 0; return; }
    dx /= d; dz /= d;
    const step = Math.min(d, speed * dt);
    let nx = p.x + dx * step, nz = p.z + dz * step;
    const lim = c.spec.wall;
    if (caves.sample(c.cave, nx, nz).m < lim) {
      const e = 0.5;
      const gx = caves.sample(c.cave, p.x + e, p.z).m - caves.sample(c.cave, p.x - e, p.z).m;
      const gz = caves.sample(c.cave, p.x, p.z + e).m - caves.sample(c.cave, p.x, p.z - e).m;
      const gl = Math.hypot(gx, gz) || 1;
      let ux = -gz / gl, uz = gx / gl;
      if (ux * dx + uz * dz < 0) { ux = -ux; uz = -uz; }
      nx = p.x + (ux * 0.85 + (gx / gl) * 0.35) * step;
      nz = p.z + (uz * 0.85 + (gz / gl) * 0.35) * step;
      if (caves.sample(c.cave, nx, nz).m < lim * 0.85) { nx = p.x + (gx / gl) * step * 0.5; nz = p.z + (gz / gl) * step * 0.5; }
    }
    const mx = nx - p.x, mz = nz - p.z;
    c.speed = Math.hypot(mx, mz) / Math.max(dt, 1e-4);
    if (c.speed > 0.05) c.yaw = turn(c.yaw, Math.atan2(mx, mz), dt * 8);
    p.x = nx;
    p.z = nz;
    if (c.kind !== 'minhocao') p.y = s.heightAt(nx, nz);
  }

  /** Golpe num bicho (espada, laser). `from` = de onde veio; `who` = quem bateu. */
  damage(c: Creature, dmg: number, from: THREE.Vector3, who = 'me') {
    if (c.state === 'dead' || UNDER.has(c.state)) return;
    if (c.state === 'disguised') { this.reveal(c, who); if (dmg <= 0) return; }
    if (c.state === 'ceiling') { c.prey = who; c.vy = 0; this.set(c, 'drop'); }
    if (dmg <= 0) return;
    c.hp -= dmg;
    c.flash = 1;
    const at = c.pos.clone().add(new THREE.Vector3(0, c.kind === 'minhocao' ? 0 : 0.8, 0));
    this.game.effects.burst(at, c.spec.blood, 16, 4, 0.5, 0.28);
    // quem bate vira a presa
    if (c.state === 'idle' || c.state === 'return' || c.state === 'climb' || (c.state === 'chase' && !c.prey)) { c.prey = who; this.set(c, 'chase'); }
    if (c.kind !== 'minhocao') {
      // recuo
      const dx = c.pos.x - from.x, dz = c.pos.z - from.z, l = Math.hypot(dx, dz) || 1;
      const nx = c.pos.x + (dx / l) * 0.9, nz = c.pos.z + (dz / l) * 0.9;
      if (c.state === 'chase' && this.game.surface.caves.sample(c.cave, nx, nz).m >= c.spec.wall) { c.pos.x = nx; c.pos.z = nz; c.pos.y = this.game.surface.heightAt(nx, nz); }
      c.stun = 0.3;
    } else c.stun = 0.15;
    this.flags(c);
    if (c.hp <= 0) this.kill(c);
  }

  hitById(id: number, dmg: number, from: THREE.Vector3, who: string) {
    const c = this.byId(id);
    if (c) this.damage(c, dmg, from, who);
  }

  private kill(c: Creature) {
    const g = this.game;
    c.hp = 0;
    c.prey = null;
    c.atkT = -1;
    c.atk = 0;
    c.respawn = c.spec.respawn;
    this.set(c, 'dead');
    g.effects.burst(c.pos.clone().add(new THREE.Vector3(0, 0.8, 0)), c.spec.blood, 60, 6, 1, 0.45, true);
    const got: string[] = [];
    for (const [id, n] of Object.entries(c.loot)) if (n > 0) { g.inventory.add(id, n); got.push(`${n} ${itemName(id)}`); }
    g.hud.toast(`${c.spec.nome} derrotado${got.length ? `: ${got.join(', ')}` : ''}`, 'good');
  }

  /** Scanner sobre um bicho (ou sobre um mímico disfarçado). */
  scanned(t: Target) {
    const g = this.game;
    if (!this.has(t)) return false;
    const c = t;
    if (c.state === 'disguised') {
      g.hud.toast('Leitura estranha: esse minério está vivo!', 'bad');
      if (g.net?.isGuest) g.net.act({ k: 'hit', id: c.id!, dmg: 0 });
      else this.damage(c, 0, g.player.position, 'me');
      return true;
    }
    g.hud.toast(`${c.spec.nome}: vida ${Math.ceil(c.hp)}/${c.spec.hp}. ${c.spec.dica}`, 'info');
    return true;
  }

  // ─── Rede ──────────────────────────────────────────────────────────
  /** Estado de cada bicho: [id, estado, x, y, z, rumo, vida, k, ataque]. */
  snapshot(): number[][] {
    return this.list.map((c) => [c.id!, STATES.indexOf(c.state), r2(c.pos.x), r2(c.pos.y), r2(c.pos.z), r2(c.yaw), Math.ceil(c.hp), r2(c.k), r2(c.atk)]);
  }

  /** Convidado: aplica o estado recebido. */
  mirror(list: number[][]) {
    for (const r of list) {
      const c = this.byId(r[0]);
      if (!c) continue;
      const st = STATES[r[1]] ?? c.state;
      c.goal.set(r[2], r[3], r[4]);
      c.goalYaw = r[5];
      if (r[6] < c.hp && st !== 'dead') c.flash = 1;
      c.hp = r[6];
      c.k = r[7];
      c.atk = r[8];
      if (st !== c.state) {
        const was = c.state;
        if (st === 'emerge') { c.pos.copy(c.goal); this.emerge(c); }
        if (st === 'dead') this.game.effects.burst(c.goal.clone().add(new THREE.Vector3(0, 0.8, 0)), c.spec.blood, 60, 6, 1, 0.45, true);
        if (st === 'reveal') this.game.effects.burst(c.goal.clone().add(new THREE.Vector3(0, 0.8, 0)), 0xff8a1f, 24, 4, 0.6, 0.3);
        if (was === 'dead') { c.deadK = 0; if (c.segs) for (const g of c.segs) g.scale.setScalar(1); else c.rig.root.scale.setScalar(1); }
        if (UNDER.has(was) || was === 'dead' || flat(c.pos, c.goal) > 8) c.pos.copy(c.goal);
        c.state = st;
        c.st = 0;
      }
      this.flags(c);
    }
  }

  /** Convidado: anima o que veio de quem hospeda. */
  guestUpdate(dt: number) {
    if (!this.list.length) return;
    const me = this.game.player.position;
    this.threat = 0;
    for (const c of this.list) {
      c.st += dt;
      const px = c.pos.x, pz = c.pos.z;
      if (c.state !== 'emerge') c.pos.lerp(c.goal, Math.min(1, dt * 10));
      else c.pos.set(c.goal.x, c.pos.y + (c.goal.y - c.pos.y) * Math.min(1, dt * 10), c.goal.z);
      c.yaw = turn(c.yaw, c.goalYaw, dt * 10);
      c.speed += (Math.hypot(c.pos.x - px, c.pos.z - pz) / Math.max(dt, 1e-4) - c.speed) * Math.min(1, dt * 8);
      if (c.state === 'dead') c.deadK = Math.min(1, c.deadK + dt / 1.2);
      if (c.state === 'tunnel') this.rumble(c, dt);
      if ((c.state === 'chase' || c.state === 'emerge') && c.pos.distanceTo(me) < 20) this.threat = 0.9;
      this.render(c, dt);
    }
  }

  // ─── Visual (os dois lados) ────────────────────────────────────────
  private render(c: Creature, dt: number) {
    const g = this.game;
    const near = c.pos.distanceTo(g.camera.position) < 130;
    const show = near && !UNDER.has(c.state) && c.deadK < 1;
    c.rig.root.visible = show;
    if (c.silk) c.silk.visible = show && (c.state === 'drop' || c.state === 'climb' || c.state === 'ceiling');
    if (!show) return;
    c.flash = Math.max(0, c.flash - dt * 4);
    for (const b of c.base) {
      b.m.emissive.copy(b.e).lerp(RED, c.flash * 0.8);
      b.m.emissiveIntensity = Math.max(b.i, c.flash * 1.6);
    }
    c.occU.value = g.surface.lightAt(c.pos.x, c.pos.y + 0.8, c.pos.z);
    c.rig.update(dt, { speed: c.speed, attack: c.atk, reveal: c.k, time: g.time });
    const shrink = 1 - ss(c.deadK, 0, 1);
    if (c.segs) {
      this.wormBody(c);
      if (c.state === 'dead') for (const sg of c.segs) sg.scale.setScalar(Math.max(0.01, shrink));
    } else {
      c.rig.root.rotation.set(0, c.yaw, c.kind === 'aranha' ? Math.PI * c.k : 0);
      if (c.state === 'dead') c.rig.root.scale.setScalar(Math.max(0.01, shrink));
    }
    if (c.silk && c.silk.visible) {
      const C = this.ceilingAt(c, c.pos.x, c.pos.z);
      const a = c.silk.geometry.attributes.position as THREE.BufferAttribute;
      a.setXYZ(0, c.pos.x, c.pos.y, c.pos.z);
      a.setXYZ(1, c.pos.x, C, c.pos.z);
      a.needsUpdate = true;
    }
  }

  /** Corpo do minhocão: cada gomo segue o rastro da cabeça; o que falta fica enterrado. */
  private wormBody(c: Creature) {
    const segs = c.segs!;
    const head = c.pos;
    const tr = c.trail;
    if (!tr.length || tr[0].distanceToSquared(head) > 0.02) tr.unshift(head.clone());
    let total = 0;
    let prev = head;
    let i = 1;
    let need = WORM_SPACING;
    let k = 0;
    for (; k < tr.length && i < WORM_SEGS; k++) {
      const p = tr[k];
      const len = prev.distanceTo(p);
      while (i < WORM_SEGS && total + len >= need) {
        const t = len > 1e-6 ? (need - total) / len : 0;
        segs[i].position.copy(prev).lerp(p, t);
        i++;
        need = i * WORM_SPACING;
      }
      total += len;
      prev = p;
    }
    // rastro curto: o resto do corpo desce reto para dentro da terra
    for (; i < WORM_SEGS; i++) { segs[i].position.copy(prev); segs[i].position.y -= need - total; need = (i + 1) * WORM_SPACING; }
    if (k < tr.length - 2) tr.length = k + 2;
    // orientação: cada gomo olha para o da frente; a cabeça, para onde vai
    for (let n = WORM_SEGS - 1; n >= 1; n--) segs[n].lookAt(segs[n - 1].position);
    const dir = head.clone().sub(segs[1].position);
    if (c.state === 'chase' || c.state === 'emerge') {
      const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw);
      dir.normalize().add(new THREE.Vector3(fx, 0, fz).multiplyScalar(c.state === 'chase' ? 0.8 : 0.15));
    }
    if (dir.lengthSq() < 1e-6) dir.set(0, 1, 0.01);
    segs[0].lookAt(head.clone().add(dir));
  }
}
