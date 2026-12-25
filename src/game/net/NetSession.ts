import * as THREE from 'three';
import { MODULES } from '../platform/modules';
import type { Game } from '../core/Game';
import { createTransport, type NetMessage, type Transport } from './Transport';
import { Avatar, type Appearance } from '../player/Avatar';
import { bus } from '../core/EventBus';
import { planetById } from '../world/planets';
import type { SurfaceGround } from '../world/Surface';
import type { ModuleId } from '../platform/modules';
import { destinations } from '../platform/Navigation';
import type { Target } from '../world/targets';
import type { StationId } from '../crafting/recipes';
import type { Meteor } from '../world/Meteors';
import type { DescentNet } from '../world/Descent';
import { applyChestOp, decodeChest, emptyChest, encodeChest, type ChestOp } from '../platform/Chest';
import { ITEMS } from '../resources/items';
import { takeFruit } from '../resources/vesperFruits';
import type { Bag, Inventory } from '../resources/Inventory';
import { chestTitle, lootText } from '../world/shipwrecks';
import { DIG_SPEC, decodeMix, encodeMix, fossoFill, type DigTool } from '../world/Digging';
import { isHidden } from '../resources/Inventory';

export type Action =
  | { k: 'build'; x: number; y: number; z: number; type: ModuleId }
  | { k: 'decon' | 'repair' | 'collect'; x: number; y: number; z: number }
  | { k: 'hook' | 'unhook' | 'net'; id: number; src: 'd' | 'm' | 'n' | 'c' }
  | { k: 'hit'; id: number; dmg: number }
  | { k: 'mine'; id: number; dt: number }
  | { k: 'scan'; id: number }
  | { k: 'craft'; r: string; n: number }
  | { k: 'cancel'; s: StationId; i: number }
  | { k: 'eat' }
  /** O convidado morreu: perde 30% do próprio inventário (como quem hospeda). */
  | { k: 'died' }
  | { k: 'use'; id: string }
  /** Cinto de O₂ do convidado: n > 0 tira tanques do inventário, n < 0 devolve. */
  | { k: 'belt'; n: number }
  | { k: 'nav'; th: number; st: number }
  | { k: 'land' } | { k: 'takeoff' }
  | { k: 'route'; id: string | null }
  | { k: 'cruise'; v: number }
  | { k: 'wire'; a: number[]; b: number[] }
  | { k: 'unwire'; x: number; y: number; z: number }
  | { k: 'chest'; x: number; y: number; z: number; o: ChestOp }
  /** Baú de nave caída (Hydra): os itens vão para o inventário de quem abriu. */
  | { k: 'loot'; id: string }
  /** Golpe numa minhoca da morte (parte `id`). */
  | { k: 'whit'; id: number; dmg: number }
  | { k: 'bhit'; id: number; dmg: number }
  /** Titã de Alísia: golpe na pele num ponto, e a explosão de uma bomba de pedra. */
  | { k: 'thit'; p: [number, number, number]; dmg: number }
  | { k: 'bomba'; p: [number, number, number] }
  /** Barulho num ponto (sinalizador do convidado): isca para as minhocas. */
  | { k: 'noise'; x: number; z: number; l: number; t: number }
  /** Picareta (um golpe) ou sugador (o que sugou desde o último envio) em (x, z). */
  | { k: 'dig'; t: DigTool; x: number; z: number; a: number }
  /** Convidado pede blocos do chão cavado (quem hospeda responde com 'dgc'). */
  | { k: 'dgq'; ks: number[] }
  /** Golpe de picareta num minério de caverna preso na rocha. */
  | { k: 'chip'; id: number }
  /** Fosso de sedimentos: despejar o sugador ou puxar a alavanca. */
  | { k: 'fosso'; x: number; y: number; z: number; op: 'put' | 'lever' };

interface Peer {
  id: string; look: Appearance; avatar: Avatar; holder: THREE.Group;
  local: THREE.Vector3; cur: THREE.Vector3; hand: THREE.Vector3;
  yaw: number; pitch: number; held: string; spd: number; gr: boolean; pilot: boolean; seen: number;
  /** Barulho que ele faz (as minhocas de Cinza ouvem) e o que veste. */
  nz: number; gear: string;
}

/** Jogadores numa sala (quem hospeda + convidados). */
export const MAX_PLAYERS = 4;

const v3 = (a: number[]) => new THREE.Vector3(a[0], a[1], a[2]);
const arr = (v: THREE.Vector3) => [+v.x.toFixed(3), +v.y.toFixed(3), +v.z.toFixed(3)];

/**
 * Sessão de jogo em grupo (até `MAX_PLAYERS`). Quem cria a sala hospeda o
 * mundo e o envia ~8x/s; cada jogador envia sua posição ~15x/s. Ações dos
 * convidados (construir, gancho, fabricar, pilotar...) são executadas por quem
 * hospeda, que também decide quem entra (sala cheia: o convidado volta).
 * Cada jogador tem o próprio inventário: quem hospeda guarda o de cada
 * convidado (`Game.bags`, pelo nome) e faz as ações dele com o inventário dele.
 */
export class NetSession {
  readonly id = Math.random().toString(36).slice(2, 10);
  readonly peers = new Map<string, Peer>();
  connected = false;
  status = 'conectando…';
  private transport: Transport;
  private accP = 0;
  private accW = 0;
  private accC = 0;
  private cellsSig = '';
  private owners = new Map<Target, string>();
  private plat = { pos: new THREE.Vector3(), rot: 0, vel: new THREE.Vector3(), yr: 0, t: 0, has: false };
  private lastInv: Record<string, number> | null = null;
  /** Convidado: pedidos de entrada a cada 1 s (2 s com a sala cheia), pelo relógio (não pelos quadros). */
  private helloLoop = 0;
  private helloTick = 0;
  /** Quem hospeda: convidados aceitos na sala. Convidado: os outros jogadores aceitos. */
  private members = new Set<string>();
  /** Convidado: id de quem hospeda. */
  private hostId = '';
  /** Quem hospeda: quando cada convidado foi aceito (para soltar a vaga de quem caiu sem avisar). */
  private joinedAt = new Map<string, number>();
  /** Convidado com a sala cheia: desde quando (tenta de novo por um tempo, alguém pode sair). */
  private fullSince = 0;
  /** Convidado recusado (sala cheia por tempo demais): para de falar com a sala. */
  private refused = false;
  /** Quem hospeda: chave do inventário de cada convidado (o nome; "Nome (2)" se repetir na sala). */
  private keyOf = new Map<string, string>();
  /** Convidado: nome de quem hospeda (para a fila da bancada). */
  hostName = '';

  constructor(private game: Game, public role: 'host' | 'guest', public room: string, serverUrl: string, public look: Appearance) {
    this.transport = createTransport(serverUrl);
  }

  get isGuest() { return this.role === 'guest'; }
  get isHost() { return this.role === 'host'; }
  get transportKind() { return this.transport.kind; }

  async start() {
    this.transport.onMessage((m) => this.onMessage(m));
    await this.transport.connect(this.room);
    window.addEventListener('beforeunload', () => this.send({ t: 'bye' }));
    if (this.isHost) { this.connected = true; this.status = this.roomStatus(); return; }
    // convidado: o mundo vem de quem hospeda
    const g = this.game;
    for (const p of g.debris.pieces) { p.dead = true; g.scene.remove(p.object); }
    g.debris.pieces = [];
    for (const m of g.meteors.list) { m.dead = true; g.scene.remove(m.object); }
    g.meteors.list = [];
    this.send({ t: 'hello', look: this.look });
    this.helloLoop = window.setInterval(() => {
      if (this.connected || this.refused) { clearInterval(this.helloLoop); return; }
      if (this.fullSince && ++this.helloTick % 2) return;
      this.send({ t: 'hello', look: this.look });
    }, 1000);
  }

  send(m: Omit<NetMessage, 'from'>) { if (!this.refused) this.transport.send({ ...m, from: this.id } as NetMessage); }

  /** Quantos jogadores na sala (com você). */
  get playerCount() { return 1 + (this.isHost ? this.members.size : this.peers.size); }

  private roomStatus() {
    const n = this.playerCount;
    return n <= 1 ? `aguardando jogadores (até ${MAX_PLAYERS})` : `${n} de ${MAX_PLAYERS} na sala`;
  }

  /** Executa (quem hospeda) ou envia (convidado) uma ação sobre o mundo. */
  act(a: Action) {
    if (this.isHost) this.handleAct(a, this.id);
    else this.send({ t: 'act', a });
  }

  // ─── Recebimento ────────────────────────────────────────────────────
  private onMessage(m: NetMessage) {
    if (m.from === this.id || (m.to && m.to !== this.id)) return;
    const g = this.game;
    switch (m.t) {
      case 'hello':
        if (this.isHost) {
          const known = this.members.has(m.from);
          if (!known) this.dropSilent();
          if (!known && this.members.size >= MAX_PLAYERS - 1) { this.send({ t: 'full', to: m.from }); break; }
          this.members.add(m.from);
          this.joinedAt.set(m.from, performance.now());
          if (!this.keyOf.has(m.from)) this.keyOf.set(m.from, this.freeKey((m.look as Appearance).name, m.from));
          g.bagOf(this.keyOf.get(m.from)!);
          this.send({ t: 'welcome', to: m.from, key: this.keyOf.get(m.from), cells: this.cellsList(), wires: g.platform.wires.serialize(), w: this.worldSnapshot(), look: this.look });
          if (!known) g.hud.toast(`${(m.look as Appearance).name} entrou na sala (${this.playerCount} de ${MAX_PLAYERS})`, 'good');
          this.status = this.roomStatus();
        }
        break;
      case 'full':
        if (this.isGuest && !this.connected && !this.refused) {
          const now = performance.now();
          if (!this.fullSince) {
            this.fullSince = now;
            this.status = 'sala cheia';
            g.hud.banner('Sala cheia', `Já há ${MAX_PLAYERS} jogadores na sala ${this.room}. Esperando uma vaga…`);
          } else if (now - this.fullSince > 15000) {
            this.refused = true;
            g.hud.banner('Sala cheia', 'Nenhuma vaga abriu. Voltando à tela inicial…');
            setTimeout(() => g.exitToMenu(false), 4000);
          }
        }
        break;
      case 'welcome':
        if (this.isGuest && !this.refused) {
          this.hostId = m.from;
          g.crafting.me = (m.key as string) ?? '';
          this.hostName = (m.look as Appearance | undefined)?.name ?? '';
          if (this.fullSince) g.hud.banner('Vaga aberta', `Entrando na sala ${this.room}`);
          this.fullSince = 0;
          this.applyCells(m.cells as (string | number)[][]);
          g.platform.wires.apply((m.wires as number[][]) ?? []);
          this.applyWorld(m.w as Record<string, unknown>, true);
          this.connected = true;
          this.status = 'conectado';
          g.hud.toast(`Conectado à sala ${this.room}`, 'good');
          // cada convidado aparece num canto perto da cápsula (não um em cima do outro)
          const k = Math.floor(Math.random() * 4), off = [[1, 1], [-1, 1], [1, -1], [-1, -1]][k];
          const sp = g.freeFloorNear(off[0], 0, off[1]) ?? g.freeFloorNear(0, 0, 1);
          if (sp) g.player.placeAt(g.platform.floorTop(sp));
        }
        break;
      case 'p': this.onPlayer(m); break;
      case 'w': if (this.isGuest && this.connected) this.applyWorld(m.w as Record<string, unknown>, false); break;
      case 'cells':
        if (this.isGuest && this.connected) { this.applyCells(m.cells as (string | number)[][]); g.platform.wires.apply((m.wires as number[][]) ?? []); }
        break;
      case 'act': if (this.isHost && this.members.has(m.from)) this.handleAct(m.a as Action, m.from); break;
      case 'ate': if (m.id) g.survival.fruitEffect(m.id as string); g.survival.satiety = Math.min(100, g.survival.satiety + (m.amt as number)); g.survival.health = Math.max(1, Math.min(100, g.survival.health + ((m.vida as number) || 0))); if ((m.amt as number) > 0) bus.emit('toast', { text: 'Você comeu', tone: 'good' }); else bus.emit('toast', { text: 'Nada para comer', tone: 'warn' }); break;
      case 'hurt': {
        const push = m.push as number[] | undefined;
        if (push) { g.player.velocity.set(push[0], push[1], push[2]); g.player.grounded = false; }
        g.hurtPlayer(m.dmg as number, m.cause as string);
        break;
      }
      case 'used': g.applyItem(m.id as string); break;
      case 'belt': g.survival.o2Tanks = Math.min(10, g.survival.o2Tanks + (m.n as number)); g.inventoryUI.refresh(); break;
      case 'toast': g.hud.toast(m.text as string, m.tone as 'info' | 'good' | 'warn' | 'bad'); break;
      case 'dgc': if (this.isGuest && this.connected) g.digging.received((m.c as [number, number, string | null][]) ?? []); break;
      case 'boom': if (this.isGuest && m.by !== this.id && g.surface.active && Array.isArray(m.p)) g.tita.clarao(v3(m.p as number[])); break;
      case 'eject': {
        if (!this.isGuest) break;
        const c = g.platform.get(m.x as number, m.y as number, m.z as number);
        if (c?.type === 'fosso') g.digging.ejectFx(c, decodeMix(m.s as string));
        break;
      }
      case 'eco': g.eco.push('ECO', m.text as string, 0, m.color as string, true); break;
      case 'bye': if (this.isHost) { this.members.delete(m.from); this.joinedAt.delete(m.from); } this.removePeer(m.from); this.status = this.roomStatus(); break;
    }
  }

  /** Quem hospeda: solta a vaga de quem caiu sem avisar (nada dele há 6 s). */
  private dropSilent() {
    const now = performance.now();
    for (const id of [...this.members]) {
      const p = this.peers.get(id);
      const last = p ? p.seen : this.joinedAt.get(id) ?? 0;
      if (now - last > 6000) { this.members.delete(id); this.joinedAt.delete(id); if (p) this.removePeer(id); }
    }
  }

  /** Quem está na sala: quem hospeda aceita os convidados; o convidado segue a lista dela. */
  private admitted(id: string) {
    if (this.isHost) return this.members.has(id);
    return this.connected && (id === this.hostId || this.members.has(id));
  }

  private onPlayer(m: NetMessage) {
    if (!this.admitted(m.from)) return;
    let p = this.peers.get(m.from);
    const look = m.look as Appearance;
    if (!p) {
      const avatar = new Avatar(look, true);
      const holder = new THREE.Group();
      holder.add(avatar.group);
      this.game.scene.add(holder);
      p = { id: m.from, look, avatar, holder, local: v3(m.l as number[]), cur: v3(m.l as number[]), hand: v3(m.h as number[]), yaw: 0, pitch: 0, held: '', spd: 0, gr: true, pilot: false, seen: 0, nz: 0, gear: '' };
      this.peers.set(m.from, p);
      this.status = this.roomStatus();
    }
    p.local.copy(v3(m.l as number[]));
    p.hand.copy(v3(m.h as number[]));
    p.yaw = m.yaw as number;
    p.pitch = m.pitch as number;
    p.held = m.held as string;
    p.spd = m.spd as number;
    p.gr = !!m.gr;
    p.pilot = !!m.pilot;
    p.nz = Math.max(0, Math.min(1.6, +(m.nz as number) || 0));
    const gear = typeof m.gear === 'string' ? m.gear : '';
    if (gear !== p.gear) { p.gear = gear; p.avatar.setGear(gear ? gear.split(',') : []); }
    p.seen = performance.now();
  }

  private removePeer(id: string) {
    const p = this.peers.get(id);
    if (!p) return;
    this.game.scene.remove(p.holder);
    this.peers.delete(id);
    if (this.isHost) { this.members.delete(id); this.joinedAt.delete(id); }
    this.game.hud.toast(`${p.look.name} saiu da sala`, 'warn');
    this.status = this.roomStatus();
  }

  // ─── Quem hospeda: ações do convidado ───────────────────────────────
  private peerWorld(id: string, which: 'pos' | 'hand') {
    const p = this.peers.get(id);
    const g = this.game;
    if (!p) return g.player.position.clone();
    return g.platform.group.localToWorld((which === 'hand' ? p.hand : p.local).clone());
  }

  /** Posição (olhos, no mundo) de cada convidado. */
  peerPositions(): [string, THREE.Vector3][] {
    return [...this.peers.keys()].map((id) => [id, this.peerWorld(id, 'pos')]);
  }

  /** Posição e barulho de cada jogador da sala (para as minhocas ouvirem). */
  peerNoise(): [string, THREE.Vector3, number][] {
    return [...this.peers.values()].map((p) => [p.id, this.peerWorld(p.id, 'pos'), p.nz]);
  }

  /** Um bicho acertou o convidado `id` (`push` = empurrão, velocidade). */
  hurtPeer(id: string, dmg: number, cause: string, push?: [number, number, number]) { this.send({ t: 'hurt', to: id, dmg, cause, ...(push ? { push } : {}) }); }

  private findTarget(src: 'd' | 'm' | 'n' | 'c', id: number): Target | undefined {
    const g = this.game;
    const list: Target[] = src === 'd' ? g.debris.pieces : src === 'm' ? g.meteors.list : src === 'c' ? g.creatures.targets() : g.surface.targets();
    return list.find((t) => t.id === id && !t.dead);
  }

  /** Chave do inventário de um convidado: o nome dele, sem repetir com outro que está na sala agora. */
  private freeKey(name: string, id: string) {
    const base = name.trim().slice(0, 40) || 'Jogador';
    const taken = new Set([...this.members].filter((o) => o !== id).map((o) => this.keyOf.get(o)));
    let key = base;
    for (let n = 2; taken.has(key); n++) key = `${base} (${n})`;
    return key;
  }

  /** Inventário de quem fez a ação (null = quem hospeda). */
  private invFor(id: string): Inventory | null {
    if (id === this.id) return null;
    return this.game.bagOf(this.keyOf.get(id) ?? id);
  }

  /** Objeto puxado por um convidado: o que ele traz vai para o inventário dele. */
  ownerInv(t: Target): Inventory | null {
    const o = this.owners.get(t);
    return o ? this.invFor(o) : null;
  }

  /** Quem hospeda: o que cada convidado tem (vai no mundo, cada um lê o seu). */
  private bagsSnapshot() {
    const out: Record<string, Bag> = {};
    for (const id of this.members) out[id] = this.game.bagOf(this.keyOf.get(id) ?? id).items;
    return out;
  }

  /** Executa a ação de um jogador com o inventário dele. */
  private handleAct(a: Action, from: string) {
    const g = this.game;
    const prev = g.actingPeer;
    g.actingPeer = from === this.id ? null : from;
    try { g.asPlayer(this.invFor(from), () => this.doAct(a, from)); } finally { g.actingPeer = prev; }
  }

  /** Quem hospeda: os convidados também veem o fosso ejetando (`mix` = sedimento de cada mundo). */
  broadcastEject(c: { x: number; y: number; z: number }, mix: string) { if (this.isHost && this.peers.size) this.send({ t: 'eject', x: c.x, y: c.y, z: c.z, s: mix }); }

  /** Aviso na tela de um convidado (o resultado de uma ação dele). */
  /** Bomba deste jogador explodiu: o convidado pede a quem hospeda, que avisa a sala. */
  boom(p: [number, number, number]) {
    if (this.isGuest) this.act({ k: 'bomba', p });
    else this.send({ t: 'boom', p, by: this.id });
  }

  /** Quem hospeda: faz `fn` com o inventário de cada convidado e avisa cada um. */
  eachGuest(fn: () => void, text: string, tone: string) {
    for (const id of this.members) { this.game.asPlayer(this.invFor(id), fn); this.toastTo(id, text, tone); }
  }

  toastTo(id: string, text: string, tone: string) { this.send({ t: 'toast', to: id, text, tone }); }

  private doAct(a: Action, from: string) {
    const g = this.game;
    const who = from === this.id ? undefined : this.keyOf.get(from) ?? from;
    switch (a.k) {
      case 'build': {
        const t = { x: a.x, y: a.y, z: a.z };
        if (MODULES[a.type] && !g.build.blocker(a.type, t, true)) g.build.place(a.type, t, true);
        break;
      }
      case 'decon': case 'repair': {
        const c = g.platform.get(a.x, a.y, a.z);
        if (c) { if (a.k === 'decon') g.build.deconstruct(c, true); else g.build.repair(c, true); }
        break;
      }
      case 'collect': {
        const c = g.platform.get(a.x, a.y, a.z);
        if (c?.type === 'rede') g.nets.collect(c);
        break;
      }
      case 'hook': case 'net': {
        const t = this.findTarget(a.src, a.id);
        if (!t || t.hooked) break;
        // minério de caverna ainda preso na rocha: só depois da picareta
        if (a.src === 'n' && !t.hookable) break;
        if (a.k === 'net' && t.fragment) break;
        t.hooked = true;
        if (a.k === 'net') t.netted = true;
        this.owners.set(t, from);
        break;
      }
      case 'unhook': {
        const t = this.findTarget(a.src, a.id);
        if (t && this.owners.get(t) === from) { t.hooked = false; t.pullTo = undefined; this.owners.delete(t); }
        break;
      }
      case 'mine': {
        const m = this.findTarget('m', a.id) as Meteor | undefined;
        if (!m) break;
        g.survival.extraDemand += 2.5;
        const powered = g.survival.energy > 1 || g.survival.powerRatio > 0.5;
        g.meteors.mine(m, Math.min(0.3, a.dt), powered ? 1 : 0.25, this.peerWorld(from, 'pos'), () => {}, (id, n) => g.inventory.add(id, n));
        break;
      }
      case 'hit': g.creatures.hitById(a.id, Math.min(62, a.dmg), this.peerWorld(from, 'pos'), from); break;
      case 'whit': g.worms.hitById(a.id, Math.min(62, a.dmg), this.peerWorld(from, 'pos'), from); break;
      case 'bhit': g.boss.hitById(a.id, Math.min(62, a.dmg), this.peerWorld(from, 'pos'), from); break;
      case 'thit': if (Array.isArray(a.p) && a.p.every(Number.isFinite)) g.tita.golpeDe(v3(a.p), Math.min(62, Math.max(0, +a.dmg || 0))); break;
      case 'bomba': {
        if (!g.surface.active || !Array.isArray(a.p) || !a.p.every(Number.isFinite)) break;
        const p = v3(a.p);
        if (p.distanceTo(this.peerWorld(from, 'pos')) > 400) break;
        g.tita.clarao(p);
        g.tita.impacto(p);
        this.send({ t: 'boom', p: a.p, by: from });
        break;
      }
      case 'noise': g.worms.remoteNoise(+a.x, +a.z, +a.l, +a.t); break;
      case 'scan': { const t = this.findTarget('d', a.id); if (t) g.scanner.complete(t); break; }
      case 'craft': g.crafting.enqueue(a.r, Math.max(1, Math.min(10, Math.trunc(a.n))), who); break;
      case 'cancel': g.crafting.cancel(a.s, a.i, who); break;
      case 'died': g.inventory.loseFraction(0.3, (id) => ITEMS[id]?.categoria === 'ferramenta'); break;
      case 'eat': {
        const s = g.survival;
        let amt = 0, vida = 0, id = '';
        const f = s.food >= 10 ? null : takeFruit(g.inventory);
        if (s.food >= 10) { s.food -= 10; amt = 30; }
        else if (f) { amt = Math.max(1, f.fome); vida = f.vida; id = f.id; }
        else if (g.inventory.remove('racao')) amt = 35;
        this.send({ t: 'ate', to: from, amt, vida, id });
        break;
      }
      case 'use': if (g.inventory.remove(a.id)) this.send({ t: 'used', to: from, id: a.id }); break;
      case 'belt': {
        const n = Math.max(-10, Math.min(10, Math.trunc(a.n)));
        if (n < 0) g.inventory.add('tanque_o2', -n, true);
        else { const k = Math.min(n, Math.floor(g.inventory.count('tanque_o2'))); if (k > 0 && g.inventory.remove('tanque_o2', k)) this.send({ t: 'belt', to: from, n: k }); }
        break;
      }
      case 'nav': g.nav.remoteInput = { throttle: a.th, steer: a.st, t: performance.now() }; break;
      case 'land': break; // pouso agora é automático (descida pela atmosfera)
      case 'takeoff': g.takeoff(); break;
      case 'route': g.nav.setAutopilot(a.id ? destinations().find((d) => d.id === a.id) ?? null : null); break;
      case 'cruise': g.nav.setCruise(a.v); break;
      case 'wire': {
        const ca = g.platform.get(a.a[0], a.a[1], a.a[2]), cb = g.platform.get(a.b[0], a.b[1], a.b[2]);
        if (ca && cb) g.build.placeWire(ca, cb, true);
        break;
      }
      case 'unwire': { const c = g.platform.get(a.x, a.y, a.z); if (c) g.build.removeWires(c, true); break; }
      case 'chest': { const c = g.platform.get(a.x, a.y, a.z); if (c?.type === 'bau') applyChestOp(g.inventory, (c.chest ??= emptyChest()), a.o); break; }
      case 'dig': {
        const spec = DIG_SPEC[a.t];
        if (!spec || !g.surface.active || !Number.isFinite(+a.x) || !Number.isFinite(+a.z)) break;
        const p = this.peerWorld(from, 'pos');
        if (Math.hypot(p.x - a.x, p.z - a.z) > spec.reach + 3) break;
        const amt = Math.max(0, Math.min(a.t === 'picareta' ? spec.amount : spec.amount * 0.35, +a.a || 0));
        if (amt > 0) g.digging.apply(a.t, +a.x, +a.z, amt);
        break;
      }
      case 'chip': {
        const n = g.surface.active ? g.surface.nodeById(+a.id) : undefined;
        if (!n?.stuck || !g.inventory.has('picareta')) break;
        if (this.peerWorld(from, 'pos').distanceTo(n.object.position) > 6) break;
        g.effects.burst(n.object.position.clone().setY(n.object.position.y + 0.4), 0x6a6470, 10, 2, 0.5, 0.18);
        if (g.surface.chip(n) && n.hookable) this.toastTo(from, `${n.label} ${n.item === 'madeira' ? 'solta do tronco' : n.item === 'pedra' ? 'solta do chão' : 'solto da rocha'}: puxe com o gancho`, 'good');
        break;
      }
      case 'dgq': if (g.surface.active && Array.isArray(a.ks)) this.send({ t: 'dgc', to: from, c: g.digging.chunksFor(a.ks.map(Number)) }); break;
      case 'fosso': {
        const c = g.platform.get(a.x, a.y, a.z);
        if (c?.type !== 'fosso') break;
        const [text, tone] = a.op === 'lever' ? g.digging.ejectText(c) : g.digging.putText(c);
        if (a.op === 'lever' && tone !== 'good') g.digging.leverFx(c);
        this.toastTo(from, text, tone);
        break;
      }
      case 'loot': { const got = g.surface.active ? g.surface.relics.loot(String(a.id)) : null; if (got) this.toastTo(from, lootText(got, chestTitle(g.surface.relics.kindOf(String(a.id)))), 'good'); break; }
    }
  }

  // ─── Estado do mundo ────────────────────────────────────────────────
  private cellsList() {
    return [...this.game.platform.cells.values()].map((c) => [c.x, c.y, c.z, c.type, Math.round(c.hp), c.type === 'rede' ? (c.store ?? []).map((s) => s.kind).join(',') : c.type === 'bau' ? encodeChest(c.chest) : c.type === 'fosso' ? encodeMix(c.sed) : '']);
  }

  private worldSnapshot() {
    const g = this.game;
    const s = g.survival;
    const gp = g.platform.group;
    return {
      plat: [...arr(gp.position), +gp.rotation.y.toFixed(4)], vel: arr(g.nav.velocity), yr: g.nav.yawRate,
      nv: [+g.nav.throttle.toFixed(2), +g.nav.steer.toFixed(2)], ap: g.nav.autopilot?.id ?? null, cr: g.nav.cruise,
      landed: g.surface.planet?.id ?? null, seed: g.surface.seed, gr: g.surface.groundState(), ds: g.descent.netState(),
      surv: [s.energy, s.energyCap, s.oxygen, s.oxygenCap, s.food, s.foodCap, s.powerRatio, s.energyIn, s.energyOut, s.capsuleHealth].map((v) => +v.toFixed(2)),
      iv: this.bagsSnapshot(), q: g.crafting.queues,
      unl: { r: [...g.crafting.unlockedRecipes], m: [...g.crafting.unlockedModules], s: g.crafting.scanProgress },
      deb: g.descent.inAtmosphere ? [] : g.debris.snapshot(), met: g.descent.inAtmosphere ? [] : g.meteors.snapshot(), nodes: g.surface.active ? g.surface.snapshot() : [], mob: g.surface.active ? g.creatures.snapshot() : [], wm: g.surface.active ? g.worms.snapshot() : [], bs: g.surface.active ? g.boss.snapshot() : null, tt: g.surface.active ? g.tita.snapshot() : null, wh: g.surface.active ? g.worms.holesSnapshot() : null, dg: g.surface.active ? g.surface.digs.snapshot() : null, lt: g.surface.active ? g.surface.relics.lootedIdx() : [], we: g.weather.netState(),
      ev: [g.events.phase, +g.events.timer.toFixed(1)], eco: [g.eco.memory, g.eco.objectiveIndex],
      pl: [...this.members],
    };
  }

  private applyCells(list: (string | number)[][]) {
    const P = this.game.platform;
    const keys = new Set<string>();
    for (const [x, y, z, type, hp, kinds] of list as [number, number, number, ModuleId, number, string?][]) {
      keys.add(`${x},${y},${z}`);
      const c = P.get(x, y, z);
      if (c && c.type !== type) P.remove(c);
      const cell = P.get(x, y, z) ?? P.add(x, y, z, type);
      if (cell) cell.hp = hp;
      if (cell && type === 'rede') this.game.nets.setKinds(cell, kinds ? kinds.split(',') : []);
      if (cell && type === 'bau') cell.chest = decodeChest(kinds ?? '');
      if (cell && type === 'fosso') { cell.sed = decodeMix(kinds); fossoFill(cell); }
    }
    for (const c of [...P.cells.values()]) if (!keys.has(c.key)) P.remove(c);
  }

  private applyWorld(w: Record<string, unknown>, first: boolean) {
    const g = this.game;
    const plat = w.plat as number[];
    this.plat = { pos: v3(plat), rot: plat[3], vel: v3(w.vel as number[]), yr: w.yr as number, t: performance.now(), has: true };
    if (first) { g.platform.group.position.copy(this.plat.pos); g.platform.group.rotation.y = this.plat.rot; g.platform.group.updateMatrixWorld(true); }
    g.nav.velocity.copy(this.plat.vel);
    const nv = w.nv as number[];
    for (const c of g.platform.cells.values()) {
      if (c.type === 'propulsor') c.mesh.userData.thrust = Math.max(0, nv[0]);
      if (c.type === 'leme') c.mesh.userData.steer = nv[1];
    }
    g.nav.autopilot = w.ap ? destinations().find((d) => d.id === w.ap) ?? null : null;
    g.nav.cruise = (w.cr as number) ?? 0;
    // pouso/decolagem
    const landed = w.landed as string | null;
    // o chão cavado vem de quem hospeda (nada do que eu tinha antes de entrar vale)
    if (first && !g.surface.active) g.surface.digs.load(undefined);
    g.digging.hostDigs = (w.dg as number[] | null | undefined) ?? null;
    g.descent.mirror((w.ds as DescentNet | undefined) ?? null, first);
    if (landed && !g.surface.active) { const p = planetById(landed); if (p && !g.descent.guestTouchdown()) g.land(p, first, w.seed as number, w.gr as SurfaceGround | null); }
    if (!landed && g.surface.active) g.takeoff();
    // plataforma
    const s = g.survival;
    [s.energy, s.energyCap, s.oxygen, s.oxygenCap, s.food, s.foodCap, s.powerRatio, s.energyIn, s.energyOut, s.capsuleHealth] = w.surv as number[];
    // o meu inventário (cada jogador tem o seu; quem hospeda manda nas quantidades)
    const inv = (w.iv as Record<string, Bag> | undefined)?.[this.id] ?? {};
    if (this.lastInv && !first) {
      for (const [k, v] of Object.entries(inv)) {
        const gain = Math.floor(v) - Math.floor(this.lastInv[k] ?? 0);
        if (gain > 0 && !isHidden(k)) bus.emit('itemGained', { id: k, amount: gain });
      }
    }
    this.lastInv = { ...inv };
    g.inventory.items = { ...inv };
    g.crafting.queues = { basico: [], avancado: [], fusao: [], expedicao: [], ...(w.q as Partial<typeof g.crafting.queues>) };
    const unl = w.unl as { r: string[]; m: ModuleId[]; s: Record<string, number> };
    g.crafting.unlockedRecipes = new Set(unl.r);
    g.crafting.unlockedModules = new Set(unl.m);
    g.crafting.scanProgress = unl.s;
    if (!g.descent.inAtmosphere) {
      g.debris.mirror(w.deb as Parameters<typeof g.debris.mirror>[0]);
      g.meteors.mirror(w.met as Parameters<typeof g.meteors.mirror>[0]);
    } else { g.surface.mirror(w.nodes as number[][]); g.creatures.mirror((w.mob as number[][]) ?? []); g.worms.mirror((w.wm as number[][]) ?? [], (w.wh as number[] | null) ?? undefined); g.boss.mirror(w.bs); g.tita.mirror(w.tt); g.surface.relics.mirrorLooted((w.lt as number[] | undefined) ?? []); g.weather.mirror(w.we as number[] | undefined); }
    const ev = w.ev as [typeof g.events.phase, number];
    g.events.phase = ev[0];
    g.events.timer = ev[1];
    const eco = w.eco as number[];
    g.eco.memory = eco[0];
    g.eco.objectiveIndex = eco[1];
    // quem está na sala (avatares de fora da lista somem)
    this.members = new Set(((w.pl as string[] | undefined) ?? []).filter((id) => id !== this.id));
    for (const id of [...this.peers.keys()]) if (id !== this.hostId && !this.members.has(id)) this.removePeer(id);
  }

  /** Repasse das falas da ECO para os convidados. */
  shareEco(text: string, color: string) { if (this.isHost && this.peers.size) this.send({ t: 'eco', text, color }); }

  // ─── Por quadro ─────────────────────────────────────────────────────
  update(dt: number) {
    const g = this.game;
    const now = performance.now();
    const gp = g.platform.group;

    if (this.refused) return;

    // convidado: plataforma segue quem hospeda (com previsão) e carrega o jogador
    if (this.isGuest && this.plat.has) {
      const age = (now - this.plat.t) / 1000;
      const predPos = this.plat.pos.clone().addScaledVector(this.plat.vel, Math.min(age, 0.5));
      const predRot = this.plat.rot + this.plat.yr * Math.min(age, 0.5);
      const prevPos = gp.position.clone();
      const prevRot = gp.rotation.y;
      gp.position.lerp(predPos, Math.min(1, dt * 10));
      gp.rotation.y += Math.atan2(Math.sin(predRot - gp.rotation.y), Math.cos(predRot - gp.rotation.y)) * Math.min(1, dt * 10);
      gp.updateMatrixWorld(true);
      const dYaw = gp.rotation.y - prevRot;
      const pl = g.player;
      if (pl.grounded || g.platform.distanceTo(pl.feet) < 6) {
        const rel = pl.position.clone().sub(prevPos).applyAxisAngle(new THREE.Vector3(0, 1, 0), dYaw);
        pl.position.copy(gp.position).add(rel);
        pl.yaw += dYaw;
      }
      if (!g.descent.inAtmosphere) g.meteors.extrapolate(dt);
    }

    // quem hospeda: objetos puxados por um convidado vão até a mão dele
    if (this.isHost) {
      for (const [t, owner] of this.owners) {
        if (t.dead || !t.hooked) { t.pullTo = undefined; this.owners.delete(t); continue; }
        t.pullTo = this.peerWorld(owner, 'hand');
      }
    }

    // envio do meu jogador (~15x/s)
    this.accP += dt;
    if (this.accP > 1 / 15) {
      this.accP = 0;
      const p = g.player;
      const slot = g.tools.slots[g.tools.selected];
      this.send({
        t: 'p', look: this.look, l: arr(gp.worldToLocal(p.position.clone())), h: arr(gp.worldToLocal(g.tools.hand)),
        yaw: +(p.yaw - gp.rotation.y).toFixed(3), pitch: +p.pitch.toFixed(3), held: slot?.id ?? '',
        spd: +Math.hypot(p.velocity.x - g.nav.velocity.x, p.velocity.z - g.nav.velocity.z).toFixed(2), gr: p.grounded ? 1 : 0, pilot: g.nav.piloting ? 1 : 0,
        nz: this.isGuest ? g.worms.takeNoise() : 0, gear: Object.values(g.ownInventory.gear).filter(Boolean).join(','),
      });
    }
    // quem hospeda envia o mundo (~8x/s) e as peças da plataforma quando mudam
    if (this.isHost && this.peers.size) {
      this.accW += dt;
      if (this.accW > 1 / 8) { this.accW = 0; this.send({ t: 'w', w: this.worldSnapshot() }); }
      this.accC += dt;
      const sig = [...g.platform.cells.values()].map((c) => c.key + c.type + (c.store?.length ?? '') + (c.chest ? encodeChest(c.chest) : '') + (c.sed ? encodeMix(c.sed) : '')).join('|') + '#' + [...g.platform.wires.list.keys()].join(';');
      if (sig !== this.cellsSig || this.accC > 2) { this.cellsSig = sig; this.accC = 0; this.send({ t: 'cells', cells: this.cellsList(), wires: g.platform.wires.serialize() }); }
    }

    // avatares dos outros jogadores
    for (const p of this.peers.values()) {
      if (now - p.seen > 6000) { this.removePeer(p.id); continue; }
      p.cur.lerp(p.local, Math.min(1, dt * 12));
      const world = gp.localToWorld(p.cur.clone());
      p.holder.position.set(world.x, world.y - 1.6, world.z);
      p.holder.rotation.y = gp.rotation.y + p.yaw + Math.PI;
      p.avatar.setHeld(p.held);
      p.avatar.animate(dt, p.spd, p.gr, p.pitch);
    }
  }
}
