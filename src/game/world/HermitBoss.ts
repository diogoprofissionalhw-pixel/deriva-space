import * as THREE from 'three';
import type { Game } from '../core/Game';
import type { Target, TargetSource } from './targets';
import { HermitCrabModel, type CrabDrive } from './hermitCrab';
import { rock } from './relicKit';
import { config } from '../core/Settings';

/**
 * Ermitão-Guardião: o chefe de Hydra (pedido do jogador), um caranguejo-ermitão
 * gigante que veste a cápsula do nariz do transporte HX-2 como concha e guarda
 * o porão-cofre da nave (ver `buildVault`). A trava magnética dos baús-cofre
 * está ligada ao módulo de LEDs da concha: só soltam quando ele morre.
 *
 *  sleep  → recolhido na concha na frente do cofre (parece um pedaço de casco);
 *           acorda com alguém perto ou com um golpe
 *  wake   → sai da concha, ruge (o painel de vida aparece)
 *  fight  → anda até o alvo; garrada (o chão marca onde vai bater), arremesso de
 *           pedra de gelo (marca onde cai) e, abaixo de 2/3 da vida, investida
 *           (marca o caminho). Abaixo de 30%: fúria (mais rápido, LEDs vermelhos)
 *  hide   → tomou dano demais de uma vez: fecha-se na concha por 6 s, invulnerável,
 *           e se cura um pouco; os olhos espiam no meio — acertá-los o atordoa.
 *           Ao sair, a concha explode para cima (onda de choque em volta)
 *  daze   → atordoado: dano ×1,5 e nada de ataques
 *  home   → todo mundo fugiu: volta para a toca, se cura e dorme
 *  dead   → a concha fica no ninho; os baús-cofre abrem (fica salvo no jogo)
 *
 * A concha é casco de nave: quase nada passa (×0,06). Pernas ×1, garras ×0,45,
 * cabeça ×1,6. Não sai de perto da toca (coleira) e, se quem ele caça se esconde
 * dentro do cofre, fica de guarda na porta, fechado na concha.
 * Quem hospeda simula; o convidado recebe estado, pose, pedras e marcas.
 */
const NAME = 'Ermitão-Guardião';
/** Escala do modelo (~6,7 m de comprimento, ~4,5 m de altura). */
const S = 4.2;
const HP = 3200;
const LEASH = 40;
const AGGRO = 24;
const LOSE = 62;
const SPEED = 3.4, SPEED_RAGE = 4.6;
const TURN = 1.5, TURN_RAGE = 2.2;
/** Da frente do bicho até o meio da garrada, e o raio do golpe. */
const REACH = 5.4, SWIPE_R = 3.3;
const ROCK_G = 14, ROCK_R = 3.6;
const SLAM_R = 7.5;
const DMG = { atk: 32, rock: 26, charge: 34, slam: 22, buck: 8 };
const HIDE_T = 6;
const PEEK0 = 2.2, PEEK1 = 4;
const DAZE_T = 3.6;
/** Dano nos olhos (espiando) que o atordoa. */
const STUN = 70;
const SHELL_TOP = 4.3;

type BState = 'sleep' | 'wake' | 'fight' | 'hide' | 'daze' | 'home' | 'dead';
const STATES: BState[] = ['sleep', 'wake', 'fight', 'hide', 'daze', 'home', 'dead'];
type Act = 'atk' | 'throw' | 'charge' | null;
const ACTS: Act[] = [null, 'atk', 'throw', 'charge'];
type PartId = 'concha' | 'cabeca' | 'olhos' | 'garraD' | 'garraE' | 'patasD' | 'patasE';
const MUL: Record<PartId, number> = { concha: 0.06, cabeca: 1.6, olhos: 1.25, garraD: 0.45, garraE: 0.45, patasD: 1, patasE: 1 };
const PART_NAME: Record<PartId, string> = { concha: 'concha (casco blindado)', cabeca: 'cabeça · ponto fraco', olhos: 'OLHOS · acerte!', garraD: 'garra', garraE: 'garra', patasD: 'patas', patasE: 'patas' };

interface BTarget extends Target { part: PartId; boss: true }
interface Prey { id: string; feet: THREE.Vector3; vel: THREE.Vector3 | null }
interface Rock { id: number; mesh: THREE.Mesh; p0: THREE.Vector3; v: THREE.Vector3; to: THREE.Vector3; T: number; age: number; landed: number }
/** Aviso no chão: disco (`r`) ou faixa (`len`, largura `r`) virada para `yaw`; `k` = quanto falta (0–1). */
interface Mark { lane: boolean; x: number; z: number; r: number; yaw: number; len: number; k: number }

const r2 = (v: number) => Math.round(v * 100) / 100;
const turnTo = (a: number, b: number, max: number) => { const d = Math.atan2(Math.sin(b - a), Math.cos(b - a)); return a + THREE.MathUtils.clamp(d, -max, max); };
const angDiff = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a)));
const ICHOR = 0x7fc4ff;
const SPARK = 0xffd27a;
const SNOW = 0xe6f0fa;

/** Textura dos avisos no chão: miolo fraco, borda forte. */
let MARK_TEX: THREE.Texture | null = null;
function markTexture() {
  if (MARK_TEX) return MARK_TEX;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!, gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,255,0.22)'); gr.addColorStop(0.8, 'rgba(255,255,255,0.32)');
  gr.addColorStop(0.9, 'rgba(255,255,255,1)'); gr.addColorStop(0.97, 'rgba(255,255,255,0.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 128, 128);
  MARK_TEX = new THREE.CanvasTexture(c);
  return MARK_TEX;
}

/** Malha de um aviso, deitada no relevo (refeita quando muda). */
class MarkMesh {
  readonly mesh: THREE.Mesh;
  private geo = new THREE.BufferGeometry();
  private pos: Float32Array;
  private uv: Float32Array;
  private mat: THREE.MeshBasicMaterial;
  private static NR = 3;
  private static NA = 36;
  constructor() {
    const NR = MarkMesh.NR, NA = MarkMesh.NA, n = (NR + 1) * NA + 1;
    this.pos = new Float32Array(n * 3);
    this.uv = new Float32Array(n * 2);
    const idx: number[] = [];
    // disco: centro (0) e anéis; a faixa usa a mesma grade (anel = posição ao longo, ângulo = largura)
    for (let a = 0; a < NA; a++) idx.push(0, 1 + ((a + 1) % NA), 1 + a);
    for (let r = 0; r < NR; r++) for (let a = 0; a < NA; a++) {
      const i0 = 1 + r * NA + a, i1 = 1 + r * NA + ((a + 1) % NA), j0 = i0 + NA, j1 = i1 + NA;
      idx.push(i0, i1, j1, i0, j1, j0);
    }
    this.geo.setIndex(idx);
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.geo.setAttribute('uv', new THREE.BufferAttribute(this.uv, 2));
    this.mat = new THREE.MeshBasicMaterial({ map: markTexture(), color: 0xff3a24, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, side: THREE.DoubleSide });
    this.mesh = new THREE.Mesh(this.geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
    this.mesh.userData.noShadow = true;
  }
  set(m: Mark, h: (x: number, z: number) => number, t: number) {
    const NR = MarkMesh.NR, NA = MarkMesh.NA, P = this.pos, U = this.uv;
    const put = (i: number, x: number, z: number, u: number, v: number) => { P[i * 3] = x; P[i * 3 + 1] = h(x, z) + 0.12; P[i * 3 + 2] = z; U[i * 2] = u; U[i * 2 + 1] = v; };
    if (!m.lane) {
      put(0, m.x, m.z, 0.5, 0.5);
      for (let r = 0; r <= NR; r++) for (let a = 0; a < NA; a++) {
        const rr = 0.35 + (0.65 * r) / NR, an = (a / NA) * Math.PI * 2, c = Math.cos(an), s = Math.sin(an);
        put(1 + r * NA + a, m.x + c * rr * m.r, m.z + s * rr * m.r, 0.5 + c * rr * 0.5, 0.5 + s * rr * 0.5);
      }
    } else {
      // faixa: o "anel" vira a posição ao longo e o "ângulo" a largura (bordas fortes dos dois lados)
      const fx = Math.sin(m.yaw), fz = Math.cos(m.yaw), rx = fz, rz = -fx;
      put(0, m.x, m.z, 0.5, 0.5);
      for (let r = 0; r <= NR; r++) for (let a = 0; a < NA; a++) {
        const along = (a / (NA - 1)) * m.len, across = ((r / NR) - 0.5) * 2 * m.r;
        put(1 + r * NA + a, m.x + fx * along + rx * across, m.z + fz * along + rz * across, 0.5 + (r / NR - 0.5) * 0.98, 0.5);
      }
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.uv.needsUpdate = true;
    this.geo.computeBoundingSphere();
    // pisca mais rápido quando está para bater
    this.mat.opacity = (0.45 + 0.45 * (1 - m.k)) * (0.75 + 0.25 * Math.sin(t * (10 + (1 - m.k) * 18)));
    this.mesh.visible = true;
  }
  dispose() { this.geo.dispose(); this.mat.dispose(); }
}

export class HermitBoss implements TargetSource {
  readonly group = new THREE.Group();
  private model: HermitCrabModel | null = null;
  private parts: BTarget[] = [];
  private state: BState = 'sleep';
  private st = 0;
  private pos = new THREE.Vector3();
  private goal = new THREE.Vector3();
  private yaw = 0;
  private goalYaw = 0;
  private lair = { x: 0, z: 0, yaw: 0 };
  private hp = HP;
  private max = HP;
  private rage = false;
  private act: Act = null;
  /** Progresso da ação (0–1) e quanto ela dura (s); na investida, a fase (0 arma, 1 corre, 2 volta). */
  private au = 0;
  private dur = 1;
  private cph = 0;
  private fired = false;
  private chargeDir = new THREE.Vector2();
  private chargeLen = 0;
  private chargeHit = new Set<string>();
  private cd = { atk: 1, throw: 3, charge: 6, hide: 0 };
  private dmgWin = 0;
  private peekDmg = 0;
  private wait = false;
  private walk = 0;
  private speedNow = 0;
  private deadK = 0;
  private flash = 0;
  private buckT = 0;
  private tgt: Prey | null = null;
  private aggroId = '';
  private aggroT = 0;
  private aim = new THREE.Vector3();
  private rocks: Rock[] = [];
  private rockId = 0;
  private held: THREE.Mesh | null = null;
  private rockGeo: THREE.BufferGeometry | null = null;
  private rockMat: THREE.MeshStandardMaterial | null = null;
  private marks: Mark[] = [];
  private markPool: MarkMesh[] = [];
  private tilt = new THREE.Vector2();
  private hinted = new Set<string>();
  private bar: HTMLElement | null = null;
  private barKey = '';
  private lastX = 0;
  private lastZ = 0;
  private tv = new THREE.Vector3();
  private tv2 = new THREE.Vector3();
  private noVel = new THREE.Vector3();
  /** Música e o painel: 0–1. */
  threat = 0;

  constructor(private game: Game) {
    game.scene.add(this.group);
  }

  /** Há um guardião neste chão? */
  get active() { return this.model !== null; }
  /** Morreu (os baús-cofre abrem). */
  get defeated() { return this.state === 'dead'; }

  private get flag() { return `guardiao:hydra:${this.game.surface.site}`; }

  // ─── Montar e desmontar ─────────────────────────────────────────────
  clear() {
    if (this.model) { this.group.remove(this.model.root); this.model.dispose(); }
    this.model = null;
    for (const r of this.rocks) this.group.remove(r.mesh);
    this.rocks = [];
    if (this.held) { this.group.remove(this.held); this.held = null; }
    for (const m of this.markPool) { this.group.remove(m.mesh); m.dispose(); }
    this.markPool = [];
    this.marks = [];
    this.parts = [];
    this.threat = 0;
    this.showBar(false);
  }

  /** Pousou em Hydra: o guardião dorme na frente do cofre (ou só a concha, se já morreu). */
  populate() {
    this.clear();
    const s = this.game.surface, lair = s.relics.lair;
    if (s.def?.id !== 'hydra' || !lair) return;
    this.lair = { ...lair };
    this.model = new HermitCrabModel(config.quality !== 'baixa');
    this.model.root.scale.setScalar(S);
    this.group.add(this.model.root);
    this.rockGeo ??= rock(() => Math.random());
    this.rockMat ??= new THREE.MeshStandardMaterial({ color: 0xc9dbea, roughness: 0.35, metalness: 0.05, flatShading: true, emissive: 0x0c2236, emissiveIntensity: 0.4 });
    this.pos.set(lair.x, s.heightAt(lair.x, lair.z), lair.z);
    this.goal.copy(this.pos);
    this.yaw = this.goalYaw = lair.yaw;
    const ids: PartId[] = ['concha', 'cabeca', 'olhos', 'garraD', 'garraE', 'patasD', 'patasE'];
    const radius: Record<PartId, number> = { concha: 2.5, cabeca: 1.05, olhos: 0.8, garraD: 0.95, garraE: 0.9, patasD: 1.4, patasE: 1.4 };
    this.parts = ids.map((part, i) => ({
      object: new THREE.Object3D(), velocity: new THREE.Vector3(), radius: radius[part], label: '', hookable: false, hooked: false,
      loot: {}, dead: false, id: 7000 + i, creature: true, part, boss: true as const,
    }));
    this.hp = this.max = HP;
    this.rage = false;
    this.act = null;
    this.cd = { atk: 1, throw: 3, charge: 6, hide: 0 };
    this.dmgWin = 0;
    this.deadK = 0;
    this.hinted.clear();
    const dead = this.game.eco.flags.has(this.flag);
    this.set(dead ? 'dead' : 'sleep');
    this.deadK = dead ? 1 : 0;
    this.model.setHidden(true);
    s.relics.vaultOpen = dead;
    this.label();
    this.place(0, true);
  }

  private set(st: BState) {
    this.state = st;
    this.st = 0;
  }

  // ─── Alvos (adaga, laser, scanner) ──────────────────────────────────
  targets(): Target[] {
    if (!this.model || this.state === 'dead') return [];
    const hid = this.model.hidden > 0.5;
    return this.parts.filter((p) => (p.part === 'olhos' ? this.peekK() > 0.3 : p.part === 'concha' || !hid));
  }

  has(t: Target | null): t is BTarget {
    return !!t && (t as BTarget).boss === true && this.parts.includes(t as BTarget);
  }

  /** Olhos espiando da concha (0–1). */
  private peekK() {
    if (this.state !== 'hide') return 0;
    const t = this.wait ? this.st % 7 : this.st;
    return t > PEEK0 && t < PEEK1 ? Math.sin(((t - PEEK0) / (PEEK1 - PEEK0)) * Math.PI) : 0;
  }

  private label() {
    const base = `${NAME} · ${Math.max(0, Math.ceil(this.hp))}/${this.max}`;
    for (const p of this.parts) p.label = `${base} · ${PART_NAME[p.part]}`;
  }

  // ─── Golpes que ele leva ────────────────────────────────────────────
  /** Adaga ou laser (quem hospeda). `who` = quem bateu. */
  damage(t: Target, dmg: number, from: THREE.Vector3, who = 'me') {
    if (!this.has(t) || !this.model || this.state === 'dead') return;
    const part = t.part, g = this.game;
    if (this.state === 'sleep') this.wake();
    if (who !== (this.tgt?.id ?? '')) { this.aggroId = who; this.aggroT = 6; }
    const shut = this.model.hidden > 0.5 && part !== 'olhos';
    let k = shut ? 0 : MUL[part];
    if (this.state === 'daze' && part !== 'concha') k *= 1.5;
    if (part === 'olhos') {
      this.peekDmg += dmg;
      if (this.peekDmg >= STUN) this.daze();
    }
    const at = t.object.position;
    if (part === 'concha' || shut) {
      if (Math.random() < 0.5) g.effects.burst(at.clone().lerp(from, 0.25), SPARK, 8, 6, 0.25, 0.14);
      this.hint('casco', 'A concha é casco de nave: a lâmina e o laser quase não passam. Mire nas PATAS, nas GARRAS e na CABEÇA.', 'warn');
    } else {
      g.effects.burst(at, ICHOR, 10, 4, 0.45, 0.28);
      this.flash = 1;
    }
    const eff = dmg * k;
    if (eff <= 0) return;
    this.hp -= eff;
    this.dmgWin += eff;
    if (!this.rage && this.hp < this.max * 0.3) this.enrage();
    this.label();
    if (this.hp <= 0) this.kill();
  }

  hitById(id: number, dmg: number, from: THREE.Vector3, who: string) {
    const t = this.parts.find((p) => p.id === id);
    if (t) this.damage(t, dmg, from, who);
  }

  private hint(key: string, text: string, tone: 'info' | 'warn' | 'bad' | 'good' = 'info', ms = 6000) {
    if (this.hinted.has(key)) return;
    this.hinted.add(key);
    this.game.hud.toast(text, tone, ms);
  }

  // ─── Quem hospeda ───────────────────────────────────────────────────
  update(dt: number) {
    if (!this.model) return;
    this.think(dt);
    this.rocksUpdate(dt, true);
    this.place(dt);
    this.feel();
  }

  private preys(): Prey[] {
    const g = this.game, out: Prey[] = [];
    if (g.survival.health > 0) out.push({ id: 'me', feet: g.player.feet.clone(), vel: g.player.velocity });
    for (const [id, eye] of g.net?.peerPositions() ?? []) out.push({ id, feet: eye.add(this.tv.set(0, -1.6, 0)).clone(), vel: null });
    return out;
  }

  private fromLair(p: THREE.Vector3) { return Math.hypot(p.x - this.lair.x, p.z - this.lair.z); }
  private sheltered(p: THREE.Vector3) { return this.game.surface.relics.shelter(p.x, p.y + 1, p.z) < 0.6; }

  private think(dt: number) {
    const g = this.game;
    this.st += dt;
    this.cd.atk -= dt; this.cd.throw -= dt; this.cd.charge -= dt; this.cd.hide -= dt;
    this.aggroT -= dt;
    const preys = this.preys().filter((p) => this.fromLair(p.feet) < LOSE);
    const open = preys.filter((p) => !this.sheltered(p.feet));
    switch (this.state) {
      case 'dead': return;
      case 'sleep':
        this.walk = 0;
        if (preys.some((p) => this.fromLair(p.feet) < AGGRO && !this.sheltered(p.feet))) this.wake();
        return;
      case 'wake':
        this.walk = 0;
        if (this.st > 2.6) this.set('fight');
        return;
      case 'home': {
        if (open.some((p) => this.fromLair(p.feet) < AGGRO)) { this.set('fight'); return; }
        this.hp = Math.min(this.max, this.hp + this.max * 0.05 * dt);
        this.label();
        const d = Math.hypot(this.pos.x - this.lair.x, this.pos.z - this.lair.z);
        if (d > 1.2) this.stepTo(this.lair.x, this.lair.z, SPEED, dt);
        else {
          this.walk = 0;
          this.yaw = turnTo(this.yaw, this.lair.yaw, TURN * dt);
          if (angDiff(this.yaw, this.lair.yaw) < 0.05 && this.hp >= this.max) {
            this.set('sleep');
            this.hp = this.max = HP;
            this.rage = false;
            this.label();
          }
        }
        return;
      }
      case 'daze':
        this.walk = 0;
        if (this.st > DAZE_T) { this.set('fight'); this.cd.atk = 0.6; }
        return;
      case 'hide': {
        this.walk = 0;
        this.hp = Math.min(this.max, this.hp + this.max * 0.0035 * dt);
        this.label();
        if (this.peekK() <= 0) this.peekDmg = Math.max(0, this.peekDmg - dt * 20);
        const leave = this.wait ? open.some((p) => this.fromLair(p.feet) < AGGRO + 8) || !preys.length : this.st > HIDE_T;
        if (leave) {
          this.slam(preys);
          if (!preys.length) { this.set('home'); return; }
          this.set('fight');
          this.cd.atk = 1.2; this.cd.throw = Math.max(this.cd.throw, 1.5);
          this.dmgWin = 0;
        }
        return;
      }
      case 'fight': break;
    }
    // ─── luta ───
    if (!preys.length) { this.cancelAct(); this.set('home'); return; }
    if (!open.length) {
      // todo mundo dentro do cofre: fica de guarda na porta, fechado na concha
      this.cancelAct();
      const d = Math.hypot(this.pos.x - this.lair.x, this.pos.z - this.lair.z);
      if (d > 2) { this.stepTo(this.lair.x, this.lair.z, SPEED, dt); return; }
      this.startHide(true);
      this.hint('porta', 'O guardião fechou a porta: ficou de guarda na entrada, encolhido na concha. Saia e lute — ou acerte os olhos quando ele espiar.', 'warn', 7000);
      return;
    }
    if (this.dmgWin >= this.max * 0.15 && this.cd.hide <= 0 && this.act !== 'charge') { this.startHide(false); return; }
    this.tgt = this.pick(open);
    const tg = this.tgt!;
    this.buckOff(preys, dt);
    if (this.act) { this.runAct(dt, preys); return; }
    const dx = tg.feet.x - this.pos.x, dz = tg.feet.z - this.pos.z, d = Math.hypot(dx, dz);
    const want = Math.atan2(dx, dz), off = angDiff(this.yaw, want);
    const tgtFar = this.fromLair(tg.feet) > LEASH + 4;
    if (d < REACH + SWIPE_R * 0.6 && off < 0.55 && this.cd.atk <= 0) { this.start('atk'); return; }
    if (this.hp < this.max * 0.66 && d > 10 && d < 28 && off < 0.5 && this.cd.charge <= 0 && !tgtFar) { this.start('charge'); return; }
    if (d > 9 && d < 38 && this.cd.throw <= 0) { this.start('throw'); return; }
    if (d > REACH - 0.5 && !tgtFar) this.stepTo(tg.feet.x, tg.feet.z, this.rage ? SPEED_RAGE : SPEED, dt);
    else { this.walk = 0; this.yaw = turnTo(this.yaw, want, (this.rage ? TURN_RAGE : TURN) * dt); }
  }

  /** Quem bateu por último (por uns segundos) ou o mais perto. */
  private pick(list: Prey[]): Prey {
    if (this.aggroT > 0) { const a = list.find((p) => p.id === this.aggroId); if (a && this.fromLair(a.feet) < LEASH + 15) return a; }
    const cur = this.tgt && list.find((p) => p.id === this.tgt!.id);
    let best = list[0], bd = Infinity;
    for (const p of list) {
      const d = Math.hypot(p.feet.x - this.pos.x, p.feet.z - this.pos.z) - (cur && p.id === cur.id ? 6 : 0);
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }

  /** Anda para a frente (vira primeiro), sem sair da coleira nem atravessar a nave. */
  private stepTo(x: number, z: number, speed: number, dt: number) {
    const want = Math.atan2(x - this.pos.x, z - this.pos.z);
    this.yaw = turnTo(this.yaw, want, (this.rage ? TURN_RAGE : TURN) * dt);
    const face = Math.cos(angDiff(this.yaw, want));
    this.walk = face > 0.2 ? Math.min(1, face) : 0;
    this.move(Math.sin(this.yaw) * speed * this.walk * dt, Math.cos(this.yaw) * speed * this.walk * dt);
  }

  /** Desloca (x, z) respeitando a coleira e as paredes das naves; devolve o quanto andou. */
  private move(dx: number, dz: number): number {
    const s = this.game.surface, p = this.pos;
    const ox = p.x, oz = p.z;
    p.x += dx; p.z += dz;
    const lx = p.x - this.lair.x, lz = p.z - this.lair.z, ld = Math.hypot(lx, lz);
    if (ld > LEASH) { p.x = this.lair.x + (lx / ld) * LEASH; p.z = this.lair.z + (lz / ld) * LEASH; }
    const c = this.tv.set(p.x, s.heightAt(p.x, p.z) + 1.5, p.z);
    s.relics.collide(c, 2.8, this.noVel.set(0, 0, 0));
    p.x = c.x; p.z = c.z;
    return Math.hypot(p.x - ox, p.z - oz);
  }

  private start(a: Exclude<Act, null>) {
    this.act = a;
    this.au = 0;
    this.cph = 0;
    this.fired = false;
    const k = this.rage ? 0.78 : 1;
    this.dur = a === 'atk' ? 1.6 * k : a === 'throw' ? 2.2 * k : (this.rage ? 0.7 : 0.95);
    this.walk = 0;
    if (a === 'atk') this.clack(3);
    if (a === 'charge') {
      this.chargeHit.clear();
      this.hint('investida', 'Ele vai correr na sua direção: saia da faixa vermelha!', 'bad', 3500);
    }
    if (a === 'throw') this.hint('pedra', 'Pedra de gelo! O círculo vermelho mostra onde ela vai cair.', 'warn', 3500);
  }

  private cancelAct() {
    if (this.act === 'throw' && this.held) this.held.visible = false;
    this.act = null;
    this.au = 0;
    this.cph = 0;
  }

  /** Garrada: arma até 0,38 (devagar, o aviso no chão), bate até 0,5 e volta. */
  private atkU(t: number) {
    const W = this.dur * 0.52, H = this.dur * 0.1;
    return t < W ? (0.38 * t) / W : t < W + H ? 0.38 + (0.12 * (t - W)) / H : Math.min(1, 0.5 + (0.5 * (t - W - H)) / (this.dur - W - H));
  }

  private runAct(dt: number, preys: Prey[]) {
    const tg = this.tgt!;
    const want = Math.atan2(tg.feet.x - this.pos.x, tg.feet.z - this.pos.z);
    this.walk = 0;
    if (this.act === 'atk') {
      const t = this.au * this.dur + dt;
      this.au = t / this.dur;
      const u = this.atkU(t);
      if (u < 0.38) this.yaw = turnTo(this.yaw, want, 0.7 * dt);
      if (!this.fired && u >= 0.46) {
        this.fired = true;
        const c = this.strikePoint(this.tv2);
        for (const p of preys) {
          if (Math.hypot(p.feet.x - c.x, p.feet.z - c.z) < SWIPE_R + 0.4 && p.feet.y < c.y + 3.5) this.hurt(p, this.rage ? DMG.atk + 6 : DMG.atk, c.x, c.z, 10, 6);
        }
        this.impact(c, 1, 34);
      }
      if (this.au >= 1) { this.act = null; this.cd.atk = this.rage ? 1.1 : 1.7; }
      return;
    }
    if (this.act === 'throw') {
      this.au += dt / this.dur;
      if (this.au < 0.5) this.yaw = turnTo(this.yaw, want, 1.2 * dt);
      this.predict(tg, this.aim);
      if (!this.fired && this.au >= 0.69) { this.fired = true; this.launch(this.aim); }
      if (this.au >= 1) { this.act = null; this.cd.throw = this.rage ? 3.2 : 5.2; }
      return;
    }
    // investida: arma (vira para o alvo), corre reto e se recompõe
    if (this.cph === 0) {
      this.au += dt / this.dur;
      this.yaw = turnTo(this.yaw, want, 3 * dt);
      const d = Math.hypot(tg.feet.x - this.pos.x, tg.feet.z - this.pos.z);
      this.chargeLen = Math.min(26, d + 7);
      if (this.au >= 1) { this.cph = 1; this.au = 0; this.chargeDir.set(Math.sin(this.yaw), Math.cos(this.yaw)); this.dur = this.chargeLen / 15; }
      return;
    }
    if (this.cph === 1) {
      this.au += dt / this.dur;
      this.walk = 1;
      const want = 15 * dt, got = this.move(this.chargeDir.x * want, this.chargeDir.y * want);
      for (const p of preys) {
        if (this.chargeHit.has(p.id)) continue;
        if (Math.hypot(p.feet.x - this.pos.x, p.feet.z - this.pos.z) < 3.8 && p.feet.y < this.pos.y + 4) {
          this.chargeHit.add(p.id);
          this.hurt(p, DMG.charge, this.pos.x - this.chargeDir.x * 2, this.pos.z - this.chargeDir.y * 2, 15, 7);
        }
      }
      // bateu na coleira ou num casco: para de vez (e se atrapalha)
      if (got < want * 0.4 && this.au > 0.1) { this.impact(this.pos, 0.7, 30); this.au = 1; }
      if (this.au >= 1) { this.cph = 2; this.au = 0; this.dur = 0.9; }
      return;
    }
    this.au += dt / this.dur;
    if (this.au >= 1) { this.act = null; this.cd.charge = this.rage ? 6 : 9; this.cd.atk = Math.min(this.cd.atk, 0.4); }
  }

  /** Onde a garrada bate (no chão, na frente). */
  private strikePoint(out: THREE.Vector3) {
    const x = this.pos.x + Math.sin(this.yaw) * REACH, z = this.pos.z + Math.cos(this.yaw) * REACH;
    return out.set(x, this.game.surface.heightAt(x, z), z);
  }

  /** Onde a pedra deve cair: um pouco à frente de quem anda. */
  private predict(p: Prey, out: THREE.Vector3) {
    const d = Math.hypot(p.feet.x - this.pos.x, p.feet.z - this.pos.z), T = THREE.MathUtils.clamp(d / 17, 0.8, 1.9);
    const v = p.vel ?? this.noVel.set(0, 0, 0);
    const x = p.feet.x + v.x * T * 0.55, z = p.feet.z + v.z * T * 0.55;
    return out.set(x, this.game.surface.heightAt(x, z), z);
  }

  private launch(to: THREE.Vector3) {
    if (!this.model) return;
    const from = this.model.gripRef.getWorldPosition(this.tv);
    const d = Math.hypot(to.x - from.x, to.z - from.z), T = THREE.MathUtils.clamp(d / 17, 0.8, 1.9);
    const v = new THREE.Vector3((to.x - from.x) / T, (to.y - from.y) / T + 0.5 * ROCK_G * T, (to.z - from.z) / T);
    this.addRock(++this.rockId, from, v, to, T, 0);
  }

  private addRock(id: number, p0: THREE.Vector3, v: THREE.Vector3, to: THREE.Vector3, T: number, age: number) {
    const mesh = new THREE.Mesh(this.rockGeo!, this.rockMat!);
    mesh.scale.setScalar(0.95);
    mesh.position.copy(p0);
    this.group.add(mesh);
    this.rocks.push({ id, mesh, p0: p0.clone(), v: v.clone(), to: to.clone(), T, age, landed: 0 });
  }

  /** Pedras no ar (os dois lados; quem hospeda decide o dano). */
  private rocksUpdate(dt: number, host: boolean) {
    for (const r of this.rocks) {
      if (r.landed > 0) {
        r.landed += dt;
        if (r.landed > 5) r.mesh.position.y -= dt * 0.6;
        continue;
      }
      r.age += dt;
      const a = Math.min(r.age, r.T);
      r.mesh.position.set(r.p0.x + r.v.x * a, r.p0.y + r.v.y * a - 0.5 * ROCK_G * a * a, r.p0.z + r.v.z * a);
      r.mesh.rotation.x += dt * 5; r.mesh.rotation.z += dt * 3.3;
      if (r.age >= r.T) {
        r.landed = 0.001;
        this.impact(r.to, 0.8, 40);
        if (host) for (const p of this.preys()) if (Math.hypot(p.feet.x - r.to.x, p.feet.z - r.to.z) < ROCK_R && p.feet.y < r.to.y + 3) this.hurt(p, DMG.rock, r.to.x, r.to.z, 8, 6);
      }
    }
    const gone = this.rocks.filter((r) => r.landed > 7.5);
    for (const r of gone) this.group.remove(r.mesh);
    if (gone.length) this.rocks = this.rocks.filter((r) => r.landed <= 7.5);
  }

  private startHide(wait: boolean) {
    this.cancelAct();
    this.set('hide');
    this.wait = wait;
    this.walk = 0;
    this.peekDmg = 0;
    this.cd.hide = 9;
    this.dmgWin = 0;
    this.creak(0.6);
    if (!wait) this.hint('concha', 'Ele se fechou na concha — assim nada o fere. Quando os OLHOS espiarem, acerte-os para atordoá-lo! Afaste-se antes de ele sair: a concha explode para cima.', 'warn', 8000);
  }

  /** Sai da concha de uma vez: onda de choque em volta. */
  private slam(preys: Prey[]) {
    for (const p of preys) {
      const d = Math.hypot(p.feet.x - this.pos.x, p.feet.z - this.pos.z);
      if (d < SLAM_R && p.feet.y < this.pos.y + 5) this.hurt(p, DMG.slam, this.pos.x, this.pos.z, 11, 7);
    }
    this.impact(this.pos, 1.2, 45);
  }

  private daze() {
    this.set('daze');
    this.peekDmg = 0;
    this.cancelAct();
    this.game.hud.toast(`${NAME} ATORDOADO! Ele leva +50% de dano por alguns segundos.`, 'good', 3500);
    this.game.surface.relics.sound.sting(0.3);
  }

  /** Alguém em cima da concha: ele sacode e derruba. */
  private buckOff(preys: Prey[], dt: number) {
    if (!this.model) return;
    const sc = this.model.shellRef.getWorldPosition(this.tv);
    const on = preys.filter((p) => Math.hypot(p.feet.x - sc.x, p.feet.z - sc.z) < 3.2 && p.feet.y > this.pos.y + SHELL_TOP - 1.2);
    if (!on.length) { this.buckT = Math.min(0, this.buckT + dt); return; }
    this.buckT += dt;
    if (this.buckT < 0.6) return;
    this.buckT = -1.5;
    for (const p of on) this.hurt(p, DMG.buck, sc.x, sc.z, 9, 8);
    this.impact(this.pos, 0.6, 25);
  }

  private wake() {
    if (this.state !== 'sleep') return;
    const g = this.game;
    this.set('wake');
    // mais gente, mais vida
    const n = 1 + (g.net?.peerPositions().length ?? 0);
    if (this.hp >= this.max) this.hp = this.max = Math.round(HP * (1 + 0.6 * (n - 1)));
    this.label();
    this.announceWake();
    this.cd = { atk: 1, throw: 3.5, charge: 6, hide: 4 };
  }

  private announceWake() {
    const g = this.game;
    g.hud.banner(NAME.toUpperCase(), 'Ele veste a cápsula do HX-2 e guarda o cofre — a trava dos baús está na concha');
    const d = this.distToMe(this.pos.x, this.pos.z);
    g.surface.relics.sound.roar(Math.max(0.1, 1 - d / 160), true);
    g.effects.shake = Math.max(g.effects.shake, d < 60 ? 0.9 : 0.3);
  }

  private enrage() {
    this.rage = true;
    const g = this.game;
    g.hud.toast(`${NAME} ENFURECIDO: mais rápido e mais forte!`, 'bad', 4000);
    g.surface.relics.sound.roar(Math.max(0.1, 1 - this.distToMe(this.pos.x, this.pos.z) / 160) * 0.9, true);
  }

  private kill() {
    this.hp = 0;
    this.cancelAct();
    this.set('dead');
    if (!this.game.net?.isGuest) this.game.eco.flags.add(this.flag);
    this.onDeath();
  }

  private onDeath() {
    const g = this.game;
    g.surface.relics.vaultOpen = true;
    this.label();
    this.showBar(false);
    g.hud.banner(`${NAME.toUpperCase()} ABATIDO`, 'A trava magnética soltou: os baús-cofre do HX-2 estão abertos');
    g.hud.toast('O módulo da concha apagou. Entre no porão do HX-2 e abra os baús-cofre [E].', 'good', 8000);
    g.surface.relics.sound.roar(Math.max(0.1, 1 - this.distToMe(this.pos.x, this.pos.z) / 160), true, true);
    g.effects.shake = Math.max(g.effects.shake, 0.8);
  }

  /** Dano e empurrão em alguém (eu ou um convidado). */
  private hurt(p: Prey, dmg: number, fx: number, fz: number, push: number, up: number) {
    const g = this.game;
    const dx = p.feet.x - fx, dz = p.feet.z - fz, d = Math.hypot(dx, dz) || 1;
    const v: [number, number, number] = [(dx / d) * push, up, (dz / d) * push];
    g.effects.burst(p.feet.clone().add(this.tv2.set(0, 1, 0)), 0xff4030, 16, 4, 0.5, 0.3);
    if (p.id === 'me') {
      g.player.velocity.set(v[0], v[1], v[2]);
      g.player.grounded = false;
      g.hurtPlayer(dmg, NAME);
    } else g.net?.hurtPeer(p.id, dmg, NAME, v);
  }

  // ─── Visual (os dois lados) ─────────────────────────────────────────
  private drive(): CrabDrive {
    const st = this.state;
    const hide = st === 'sleep' || st === 'hide' || st === 'dead' ? 1 : 0;
    const d: CrabDrive = { walk: this.walk, hz: 1.4, act: null, u: 0, hide, peek: this.peekK(), dead: this.deadK, rage: this.rage ? 1 : 0, daze: st === 'daze' ? 1 : 0 };
    const sp = this.speedNow;
    d.hz = THREE.MathUtils.clamp((sp / (0.4 * S)) * 1.4, 0.9, 7.5);
    if (this.act === 'atk') { d.act = 'atk'; d.u = this.atkU(this.au * this.dur); }
    else if (this.act === 'throw') { d.act = 'throw'; d.u = this.au; }
    else if (this.act === 'charge') {
      if (this.cph === 0) { d.act = 'atk'; d.u = 0.3 * Math.min(1, this.au * 1.6); }
      else if (this.cph === 1) { d.walk = 1; d.hz = 7.5; }
    }
    return d;
  }

  /** Põe o bicho no chão (inclinado com o relevo) e anima. */
  private place(dt: number, snap = false) {
    const m = this.model;
    if (!m) return;
    const s = this.game.surface, p = this.pos;
    if (this.state === 'dead') this.deadK = Math.min(1, this.deadK + dt / 1.6);
    // velocidade de verdade (para o ritmo das patas, igual nos dois lados)
    if (dt > 0) this.speedNow += (Math.hypot(p.x - this.lastX, p.z - this.lastZ) / dt - this.speedNow) * Math.min(1, dt * 6);
    this.lastX = p.x; this.lastZ = p.z;
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw), rx = fz, rz = -fx;
    const hc = s.heightAt(p.x, p.z), hf = s.heightAt(p.x + fx * 2.6, p.z + fz * 2.6), hb = s.heightAt(p.x - fx * 2.6, p.z - fz * 2.6);
    const hr = s.heightAt(p.x + rx * 2.2, p.z + rz * 2.2), hl = s.heightAt(p.x - rx * 2.2, p.z - rz * 2.2);
    const pitch = Math.atan2(hb - hf, 5.2), roll = Math.atan2(hr - hl, 4.4);
    const k = snap ? 1 : Math.min(1, dt * 5);
    this.tilt.x += (THREE.MathUtils.clamp(pitch, -0.35, 0.35) - this.tilt.x) * k;
    this.tilt.y += (THREE.MathUtils.clamp(roll, -0.35, 0.35) - this.tilt.y) * k;
    p.y = (hc * 2 + hf + hb + hr + hl) / 6 - 0.15;
    m.root.position.copy(p);
    m.root.rotation.set(this.tilt.x, this.yaw, this.tilt.y, 'YXZ');
    this.flash = Math.max(0, this.flash - dt * 4);
    m.flash(this.flash);
    m.animate(dt, this.drive());
    m.root.updateMatrixWorld(true);
    // pontos dos alvos
    const [sh, hd, ey, gD, gE, pD, pE] = this.parts;
    m.shellRef.getWorldPosition(sh.object.position);
    m.headRef.getWorldPosition(hd.object.position);
    m.eyeRef.getWorldPosition(ey.object.position);
    const right = m.claws.find((c) => c.side > 0)!, left = m.claws.find((c) => c.side < 0)!;
    gD.object.position.copy(right.cj.localToWorld(this.tv.set(0, 0.14, 0)));
    gE.object.position.copy(left.cj.localToWorld(this.tv.set(0, 0.14, 0)));
    pD.object.position.set(p.x - rx * 2.4, p.y + 1.2, p.z - rz * 2.4);
    pE.object.position.set(p.x + rx * 2.4, p.y + 1.2, p.z + rz * 2.4);
    // a pedra na garra (antes de soltar): sai da neve na frente e vai para a garra direita
    if (this.act === 'throw' && this.au < 0.69) {
      if (!this.held) { this.held = new THREE.Mesh(this.rockGeo!, this.rockMat!); this.group.add(this.held); }
      this.held.visible = true;
      if (this.au < 0.34) {
        const x = p.x + fx * 4.7 - rx * 1.1, z = p.z + fz * 4.7 - rz * 1.1, grow = Math.min(1, this.au * 5);
        this.held.position.set(x, s.heightAt(x, z) - 0.9 + grow * 0.9, z);
        this.held.scale.setScalar(0.95 * Math.max(0.05, grow));
      } else {
        m.gripRef.getWorldPosition(this.held.position);
        this.held.scale.setScalar(0.95);
      }
    } else if (this.held) this.held.visible = false;
    // a concha bate no chão ao recolher; passos pesados
    if (m.thud && !snap) this.impact(p, 0.5, 30);
    if (m.step && this.distToMe(p.x, p.z) < 35) this.game.effects.shake = Math.max(this.game.effects.shake, 0.12 * (1 - this.distToMe(p.x, p.z) / 35));
  }

  /** Pancada no chão: neve voando, tremor e um baque. */
  private impact(at: THREE.Vector3, k: number, range: number) {
    const g = this.game;
    g.effects.burst(this.tv2.set(at.x, this.game.surface.heightAt(at.x, at.z) + 0.4, at.z), SNOW, Math.round(26 * k), 6 * k, 0.9, 0.45);
    const d = this.distToMe(at.x, at.z);
    if (d < range) g.effects.shake = Math.max(g.effects.shake, k * (1 - d / range));
    g.surface.relics.sound.boom(Math.max(0, 1 - d / 120) * 0.8 * k, 0);
  }

  private clack(n: number) {
    const d = this.distToMe(this.pos.x, this.pos.z);
    this.game.surface.relics.sound.knock(Math.max(0, 1 - d / 70) * 0.9, n, 0);
  }

  private creak(k: number) {
    const d = this.distToMe(this.pos.x, this.pos.z);
    this.game.surface.relics.sound.creak(Math.max(0, 1 - d / 80) * k, 0);
  }

  private distToMe(x: number, z: number) {
    const me = this.game.player.position;
    return Math.hypot(me.x - x, me.z - z);
  }

  /** Avisos no chão, música e o painel de vida. */
  private feel() {
    const g = this.game;
    if (!g.net?.isGuest) this.marks = this.makeMarks();
    this.drawMarks();
    const d = this.distToMe(this.pos.x, this.pos.z);
    const fighting = this.state === 'fight' || this.state === 'wake' || this.state === 'hide' || this.state === 'daze';
    this.threat = fighting && d < 90 ? 1 : this.state === 'home' && d < 70 ? 0.5 : 0;
    this.showBar(fighting && d < 110);
    if (this.bar && fighting) {
      const hp = Math.max(0, this.hp) / this.max;
      (this.bar.querySelector('i') as HTMLElement).style.width = `${hp * 100}%`;
      const st = this.state === 'hide' ? (this.peekK() > 0.3 ? 'OLHOS PARA FORA — ACERTE!' : this.wait ? 'de guarda na porta' : 'fechado na concha · invulnerável')
        : this.state === 'daze' ? 'ATORDOADO · dano +50%' : this.state === 'wake' ? 'acordou' : this.rage ? 'FÚRIA' : '';
      const key = `${st}|${this.rage}`;
      if (key !== this.barKey) {
        this.barKey = key;
        (this.bar.querySelector('small') as HTMLElement).textContent = st;
        this.bar.classList.toggle('rage', this.rage);
        this.bar.classList.toggle('shut', this.state === 'hide');
      }
    }
  }

  /** Quem hospeda: os avisos do momento. */
  private makeMarks(): Mark[] {
    const out: Mark[] = [];
    if (this.state === 'dead' || !this.model) return out;
    if (this.act === 'atk') {
      const t = this.au * this.dur, u = this.atkU(t);
      if (u < 0.47) { const c = this.strikePoint(this.tv); out.push({ lane: false, x: c.x, z: c.z, r: SWIPE_R, yaw: 0, len: 0, k: u / 0.47 }); }
    }
    if (this.act === 'throw' && this.au >= 0.3 && this.au < 0.69) out.push({ lane: false, x: this.aim.x, z: this.aim.z, r: ROCK_R, yaw: 0, len: 0, k: this.au });
    for (const r of this.rocks) if (r.landed === 0) out.push({ lane: false, x: r.to.x, z: r.to.z, r: ROCK_R, yaw: 0, len: 0, k: r.age / r.T });
    if (this.act === 'charge' && this.cph === 0) out.push({ lane: true, x: this.pos.x, z: this.pos.z, r: 2.9, yaw: this.yaw, len: this.chargeLen, k: this.au });
    if (this.state === 'hide' && !this.wait && this.st > HIDE_T - 1.3) out.push({ lane: false, x: this.pos.x, z: this.pos.z, r: SLAM_R, yaw: 0, len: 0, k: (this.st - (HIDE_T - 1.3)) / 1.3 });
    return out;
  }

  private drawMarks() {
    const h = (x: number, z: number) => this.game.surface.heightAt(x, z);
    while (this.markPool.length < this.marks.length) { const m = new MarkMesh(); this.markPool.push(m); this.group.add(m.mesh); }
    this.markPool.forEach((mm, i) => {
      const m = this.marks[i];
      if (m) mm.set(m, h, this.game.time); else mm.mesh.visible = false;
    });
  }

  private showBar(on: boolean) {
    if (on && !this.bar) {
      const el = document.createElement('div');
      el.className = 'boss-bar';
      el.innerHTML = `<b>${NAME.toUpperCase()}</b><div class="bb"><i></i></div><small></small>`;
      this.game.hud.root.appendChild(el);
      this.bar = el;
      this.barKey = '';
    }
    this.bar?.classList.toggle('on', on);
  }

  /** O corpo é sólido (dá para subir na concha — mas ele sacode). */
  collide(pos: THREE.Vector3, radius: number, vel: THREE.Vector3): number {
    const m = this.model;
    if (!m) return -Infinity;
    if (Math.abs(pos.x - this.pos.x) > 12 || Math.abs(pos.z - this.pos.z) > 12) return -Infinity;
    const sc = m.shellRef.getWorldPosition(this.tv);
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
    const balls: [number, number, number, number][] = [
      [sc.x + fx * 0.8, sc.y - 0.3, sc.z + fz * 0.8, 2.5],
      [sc.x - fx * 0.9, sc.y - 0.3, sc.z - fz * 0.9, 2.5],
    ];
    if (m.hidden < 0.5 && this.state !== 'dead') {
      const hp = this.parts[1].object.position;
      balls.push([hp.x, hp.y, hp.z, 1.1]);
    }
    let up = -Infinity;
    for (const [cx, cy, cz, r0] of balls) {
      const r = r0 + radius;
      const dx = pos.x - cx, dy = pos.y - cy, dz = pos.z - cz, d2 = dx * dx + dy * dy + dz * dz;
      if (d2 >= r * r || d2 < 1e-8) continue;
      const d = Math.sqrt(d2), nx = dx / d, ny = dy / d, nz = dz / d;
      pos.set(cx + nx * r, cy + ny * r, cz + nz * r);
      const vn = vel.x * nx + vel.y * ny + vel.z * nz;
      if (vn < 0) { vel.x -= nx * vn; vel.y -= ny * vn; vel.z -= nz * vn; }
      up = Math.max(up, ny);
    }
    return up;
  }

  /** Scanner no guardião. */
  scanned(t: Target) {
    if (!this.has(t)) return false;
    this.game.hud.toast(`${NAME}: vida ${Math.ceil(this.hp)}/${this.max}. A concha é a cápsula do HX-2 (dano ×0,06). Patas ×1, garras ×0,45, cabeça ×1,6. Quando se fecha na concha, acerte os olhos ao espiar: fica atordoado. A trava dos baús-cofre está no módulo de LEDs das costas.`, 'info', 9000);
    return true;
  }

  // ─── Rede ───────────────────────────────────────────────────────────
  snapshot(): unknown {
    if (!this.model) return null;
    return {
      s: STATES.indexOf(this.state), p: [r2(this.pos.x), r2(this.pos.z), r2(this.yaw)], h: [Math.ceil(this.hp), this.max], st: r2(this.st),
      a: [ACTS.indexOf(this.act), r2(this.au), this.cph, r2(this.dur)], w: r2(this.walk), rg: this.rage ? 1 : 0, wt: this.wait ? 1 : 0,
      r: this.rocks.filter((r) => r.landed === 0).map((r) => [r.id, r2(r.p0.x), r2(r.p0.y), r2(r.p0.z), r2(r.v.x), r2(r.v.y), r2(r.v.z), r2(r.to.x), r2(r.to.y), r2(r.to.z), r2(r.T), r2(r.age)]),
      m: this.marks.map((m) => [m.lane ? 1 : 0, r2(m.x), r2(m.z), r2(m.r), r2(m.yaw), r2(m.len), r2(m.k)]),
    };
  }

  /** Convidado: aplica o que veio de quem hospeda. */
  mirror(o: unknown) {
    if (!this.model || !o || typeof o !== 'object') return;
    const w = o as { s: number; p: number[]; h: number[]; st: number; a: number[]; w: number; rg: number; wt: number; r: number[][]; m: number[][] };
    const st = STATES[w.s] ?? this.state;
    if (st !== this.state) {
      const was = this.state;
      this.state = st;
      if (st === 'wake' && was === 'sleep') this.announceWake();
      if (st === 'dead') this.onDeath();
      if (st === 'daze') this.game.hud.toast(`${NAME} ATORDOADO! Ele leva +50% de dano por alguns segundos.`, 'good', 3500);
      if (st === 'hide' && !w.wt) this.creak(0.6);
    }
    if (st === 'dead') this.game.surface.relics.vaultOpen = true;
    this.st = w.st;
    this.goal.set(w.p[0], 0, w.p[1]);
    this.goalYaw = w.p[2];
    if (w.h[0] < this.hp && st !== 'dead') this.flash = 1;
    this.hp = w.h[0];
    this.max = w.h[1];
    if (!this.rage && w.rg) this.game.hud.toast(`${NAME} ENFURECIDO: mais rápido e mais forte!`, 'bad', 4000);
    this.rage = !!w.rg;
    this.wait = !!w.wt;
    const act = ACTS[w.a[0]] ?? null;
    if (act === 'atk' && this.act !== 'atk') { this.fired = false; this.clack(3); }
    this.act = act;
    this.au = w.a[1]; this.cph = w.a[2]; this.dur = w.a[3] || 1;
    this.walk = w.w;
    this.label();
    for (const r of w.r ?? []) {
      if (this.rocks.some((k) => k.id === r[0])) continue;
      this.addRock(r[0], new THREE.Vector3(r[1], r[2], r[3]), new THREE.Vector3(r[4], r[5], r[6]), new THREE.Vector3(r[7], r[8], r[9]), r[10], r[11]);
    }
    this.marks = (w.m ?? []).map((m) => ({ lane: !!m[0], x: m[1], z: m[2], r: m[3], yaw: m[4], len: m[5], k: m[6] }));
  }

  /** Convidado: anima o que veio de quem hospeda. */
  guestUpdate(dt: number) {
    if (!this.model) return;
    this.st += dt;
    const dx = this.goal.x - this.pos.x, dz = this.goal.z - this.pos.z;
    if (Math.hypot(dx, dz) > 25) this.pos.set(this.goal.x, this.pos.y, this.goal.z);
    else { this.pos.x += dx * Math.min(1, dt * 6); this.pos.z += dz * Math.min(1, dt * 6); }
    this.yaw = turnTo(this.yaw, this.goalYaw, Math.max(0.02, angDiff(this.yaw, this.goalYaw) * Math.min(1, dt * 8)));
    if (this.act) {
      this.au = Math.min(1, this.au + dt / this.dur);
      if (this.act === 'atk' && !this.fired && this.atkU(this.au * this.dur) >= 0.46) { this.fired = true; this.impact(this.strikePoint(this.tv), 1, 34); }
    }
    this.rocksUpdate(dt, false);
    this.place(dt);
    this.feel();
  }
}
