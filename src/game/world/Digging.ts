import * as THREE from 'three';
import type { Game } from '../core/Game';
import type { Inventory } from '../resources/Inventory';
import type { Cell } from '../platform/Platform';
import { config } from '../core/Settings';
import { planetById } from './planets';
import { ITEMS, itemName } from '../resources/items';
import type { Vein } from './oreVeins';
import type { Target } from './targets';

/**
 * Escavação nos planetas.
 *  - Picareta: cada golpe abre uma tigela pequena no chão (a terra solta fica por ali).
 *  - Sugador de solo: segurando o clique, suga o chão (buraco maior e mais rápido) e a
 *    terra entra no tanque dele (até `TANK_CAP`). Ela não vai para a mochila: fica
 *    guardada dentro da arma, por mundo (itens escondidos `sed_<planeta>`, ver `insideTool`).
 *  - Fosso de sedimentos: mini fosso quadrado no piso da nave, abaixo do convés [E] despeja
 *    o tanque; no espaço, a alavanca abre o fundo e os sedimentos caem no vácuo como
 *    pequenos geoides, cada um com a cor do mundo de onde saiu.
 * Quem hospeda manda no chão (ver `GroundDigs`); o convidado cava "de mentira" na hora
 * para ver o buraco e pede a quem hospeda, que devolve os blocos que mudaram.
 */
export const SED_PREFIX = 'sed_';
/** Quanto cabe no tanque do sugador. */
export const TANK_CAP = 60;
/** Quanto cabe no fosso da nave. */
export const FOSSO_CAP = 200;
/** m³ de chão por unidade de sedimento. */
const UNIT = 0.3;
export type DigTool = 'picareta' | 'sugador';
export const DIG_SPEC: Record<DigTool, { r: number; amount: number; reach: number }> = {
  /** Por golpe. */
  picareta: { r: 0.95, amount: 0.38, reach: 4.2 },
  /** Por segundo. */
  sugador: { r: 1.35, amount: 0.8, reach: 7 },
};
/** Tempo entre golpes de picareta. */
export const PICK_COOLDOWN = 0.55;
export const isDigTool = (id: string | null | undefined): id is DigTool => id === 'picareta' || id === 'sugador';

/** Sedimento por mundo (planeta → unidades). */
export type SedMix = Record<string, number>;

/** Cor dos sedimentos de cada mundo (geoides ejetados, terra no vidro e no fosso). */
const SED_COLOR: Record<string, number> = { cinza: 0x8e8a84, hydra: 0x9fd2ee, vesper: 0x8e5ad6, alisia: 0x7a5a38 };
export function sedColor(planet: string): number {
  return SED_COLOR[planet] ?? planetById(planet)?.chao[1] ?? 0x8a6d4f;
}

/** O que está no tanque do sugador de um jogador. */
export function tankOf(inv: Inventory): SedMix {
  const out: SedMix = {};
  for (const [k, v] of Object.entries(inv.items)) if (k.startsWith(SED_PREFIX) && v >= 1) out[k.slice(SED_PREFIX.length)] = Math.floor(v);
  return out;
}
export const mixTotal = (m: SedMix | undefined) => (m ? Object.values(m).reduce((a, b) => a + b, 0) : 0);
export const tankTotal = (inv: Inventory) => mixTotal(tankOf(inv));

/** Cor média de uma mistura de sedimentos. */
export function mixColor(m: SedMix | undefined, out = new THREE.Color()): THREE.Color {
  const n = mixTotal(m);
  if (!m || !n) return out.setHex(0x7a5c40);
  out.setRGB(0, 0, 0);
  const c = new THREE.Color();
  for (const [p, k] of Object.entries(m)) { c.setHex(sedColor(p)); out.r += c.r * (k / n); out.g += c.g * (k / n); out.b += c.b * (k / n); }
  return out;
}

/** Mistura como texto para a rede ("cinza:12,vesper:3"). */
export const encodeMix = (m: SedMix | undefined) => Object.entries(m ?? {}).filter(([, n]) => n > 0).map(([p, n]) => `${p}:${Math.floor(n)}`).join(',');
export function decodeMix(s: string | undefined): SedMix {
  const out: SedMix = {};
  for (const part of (s ?? '').split(',')) {
    const [p, n] = part.split(':');
    const k = Math.floor(Number(n));
    if (p && /^[a-z0-9_-]{1,24}$/.test(p) && k > 0) out[p] = Math.min(FOSSO_CAP, k);
  }
  return out;
}
/** Mistura vinda de um save (valida). */
export function cleanMix(v: unknown): SedMix {
  if (!v || typeof v !== 'object') return {};
  return decodeMix(encodeMix(v as SedMix));
}

/** Nível e cor da terra dentro do fosso. */
export function fossoFill(c: Cell) {
  c.mesh.userData.fill = Math.min(1, mixTotal(c.sed) / FOSSO_CAP);
  c.mesh.userData.fillColor = mixColor(c.sed).getHex();
}

const V = THREE.Vector3;
type Tone = 'info' | 'good' | 'warn' | 'bad';

/** Grão redondo e macio (os pontos do three.js são quadrados sem textura). */
let grainTex: THREE.Texture | null = null;
function grain() {
  if (grainTex) return grainTex;
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const x = c.getContext('2d')!;
  const gr = x.createRadialGradient(16, 16, 0, 16, 16, 16);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.55, 'rgba(255,255,255,0.85)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = gr;
  x.fillRect(0, 0, 32, 32);
  grainTex = new THREE.CanvasTexture(c);
  return grainTex;
}

export class Digging {
  /** Sobra (fração de unidade) do sedimento de cada jogador; quem hospeda guarda. */
  private frac = new Map<string, number>();
  private aimP = new V();
  private aimHas = false;
  private why = '';
  private suck = 0;
  private warnT = 0;
  // convidado
  private sendT = 0;
  private sendAmt = 0;
  private reqT = 0;
  private asked = new Map<number, number>();
  /** Blocos que o convidado cavou por conta própria (esperando quem hospeda): quando. */
  private pending = new Map<number, number>();
  /** Blocos do chão na versão de quem hospeda (vem no estado do mundo). */
  hostDigs: number[] | null = null;
  private fx: SuctionFx;
  private geoids: GeoidFx;
  private dust: DustFx;
  private sound = new DigSound();
  private col = new THREE.Color();

  constructor(private game: Game) {
    this.fx = new SuctionFx(game.scene);
    this.geoids = new GeoidFx(game.scene);
    this.dust = new DustFx(game.scene);
  }

  /** Ponto do chão na mira, até `reach` m (null se não alcança ou se outra coisa está na frente). */
  private aim(reach: number): THREE.Vector3 | null {
    const g = this.game, s = g.surface;
    if (!s.active) return null;
    const o = g.camera.getWorldPosition(new V()), d = g.camera.getWorldDirection(new V());
    const p = new V(), q = new V(), vel = new V();
    let prev = 0;
    for (let t = 0.3; t <= reach; t += 0.12) {
      p.copy(o).addScaledVector(d, t);
      if (p.y <= s.heightAt(p.x, p.z)) {
        let a = prev, b = t;
        for (let k = 0; k < 6; k++) {
          const m = (a + b) / 2;
          p.copy(o).addScaledVector(d, m);
          if (p.y <= s.heightAt(p.x, p.z)) b = m; else a = m;
        }
        p.copy(o).addScaledVector(d, b);
        p.y = s.heightAt(p.x, p.z);
        return this.aimP.copy(p);
      }
      // bateu antes em outra coisa (nave caída, rocha, módulo)? Rente ao chão, o empurrão é do próprio chão.
      if (p.y - s.heightAt(p.x, p.z) > 0.2) {
        q.copy(p);
        vel.set(0, 0, 0);
        g.player.collider.resolveSphere(q, 0.05, vel);
        if (q.distanceToSquared(p) > 1e-6) return null;
      }
      prev = t;
    }
    return null;
  }

  /**
   * Ferramenta de cavar na mão (chamado todo quadro pelo `Tools`). `fire`: picareta = golpe
   * neste quadro; sugador = clique segurado.
   */
  use(tool: DigTool, fire: boolean, dt: number) {
    const g = this.game, s = g.surface, inv = g.inventory, spec = DIG_SPEC[tool];
    // picareta num minério de caverna preso na rocha: os golpes soltam ele
    this.ore = tool === 'picareta' && s.active ? this.oreInSight(3.4) : null;
    if (this.ore) {
      this.aimHas = false;
      this.why = '';
      if (fire) this.chipOre(this.ore);
      this.suck = Math.max(0, this.suck - dt * 6);
      return;
    }
    const p = this.aim(spec.reach);
    this.aimHas = !!p;
    this.why = !s.active ? 'Só dá para cavar no chão dos planetas' : p ? s.digBlock(p.x, p.z, spec.r) ?? '' : '';
    const full = tool === 'sugador' && tankTotal(inv) >= TANK_CAP;
    let on = false;
    if (fire) {
      if (!s.active || !p) { if (tool === 'picareta') this.sound.whoosh(); }
      else if (this.why) this.warn(this.why);
      else if (full) this.warn(`Tanque do sugador cheio (${TANK_CAP}/${TANK_CAP}): despeje no Fosso de sedimentos da nave`);
      else {
        on = true;
        const amount = tool === 'picareta' ? spec.amount : spec.amount * Math.min(dt, 0.1);
        this.strike(tool, p.x, p.z, amount, dt);
        s.groundColor(p.x, p.z, p.y, 0.2, this.col);
        if (tool === 'picareta') {
          g.effects.burst(p.clone().setY(p.y + 0.15), this.col.getHex(), 18, 2.4, 0.6, 0.22);
          this.sound.pick();
          g.worms?.bump(0.3);
        } else g.worms?.bump(0.12);
      }
    }
    if (tool === 'sugador') {
      this.suck += ((on ? 1 : 0) - this.suck) * Math.min(1, dt * 8);
      g.tools.viewModel.firing = fire;
      if (on && p) this.fx.emit(p, spec.r, this.col, dt);
    } else this.suck = Math.max(0, this.suck - dt * 6);
  }

  /** Minério preso na rocha na mira (só nas cavernas). */
  private ore: Target | null = null;
  private oreInSight(reach: number): Target | null {
    const g = this.game;
    return g.surface.stuckOreAt(g.camera.getWorldPosition(new V()), g.camera.getWorldDirection(new V()), reach);
  }

  /** Golpe de picareta num minério preso (quem hospeda solta; o convidado pede). */
  private chipOre(t: Target) {
    const g = this.game, item = Object.keys(t.loot)[0] ?? 'ferro';
    const at = t.object.position.clone();
    if (g.surface.alisia) at.lerp(g.player.position, 0.15); else at.y += 0.4;
    g.effects.burst(at, new THREE.Color(ITEMS[item]?.cor ?? '#c9b8a8').getHex(), 16, 2.6, 0.5, 0.2);
    g.effects.burst(at, 0x6a6470, 10, 2, 0.5, 0.18);
    this.sound.pick();
    this.sound.clink();
    g.worms?.bump(0.3);
    if (g.net?.isGuest) { if (t.id !== undefined) g.net.act({ k: 'chip', id: t.id }); return; }
    if (this.game.surface.chip(t as Parameters<typeof this.game.surface.chip>[0]) && t.hookable) g.hud.toast(`${t.label} ${item === 'madeira' ? 'solta do tronco' : item === 'pedra' ? 'solta do chão' : 'solto da rocha'}: puxe com o gancho`, 'good');
  }

  /** Dica para quem mira um minério preso sem a picareta na mão. */
  stuckHint(): string {
    const g = this.game;
    if (!g.surface.active) return '';
    const t = this.oreInSight(5);
    return t ? `${t.label} ${t.loot.madeira ? 'presa no tronco' : t.loot.pedra ? 'presa no chão' : 'preso na rocha'} · solte com a <b>Picareta</b>` : '';
  }

  /** Um veio ficou à mostra (todos veem; avisa quem está perto). */
  veinExposed(at: THREE.Vector3, v: Vein) {
    const g = this.game, col = new THREE.Color(ITEMS[v.item]?.cor ?? '#c9b8a8').getHex();
    const p = at.clone().setY(at.y + 0.4);
    g.effects.burst(p, col, 34, 3.2, 0.8, 0.26);
    if (g.player.position.distanceTo(at) > 14) return;
    this.sound.clink();
    g.hud.toast(`Minério desenterrado: ${itemName(v.item)}${v.n > 1 ? ` ×${v.n}` : ''} · puxe com o gancho`, 'good');
  }

  private warn(text: string) {
    if (this.game.time - this.warnT < 2.5) return;
    this.warnT = this.game.time;
    this.game.hud.toast(text, 'warn');
  }

  /** Cava (quem hospeda de verdade; o convidado prevê e pede). */
  private strike(tool: DigTool, x: number, z: number, amount: number, dt: number) {
    const g = this.game, s = g.surface, spec = DIG_SPEC[tool];
    if (!g.net?.isGuest) { this.apply(tool, x, z, amount); return; }
    s.dig(x, z, spec.r, amount);
    for (const k of s.digs.dirty(x, z, spec.r)) this.pending.set(k, g.time);
    if (tool === 'picareta') {
      s.flushDigs(true);
      g.net.act({ k: 'dig', t: tool, x: +x.toFixed(2), z: +z.toFixed(2), a: +amount.toFixed(3) });
      return;
    }
    this.sendAmt += amount;
    this.sendT += dt;
    if (this.sendT >= 0.1) {
      g.net.act({ k: 'dig', t: tool, x: +x.toFixed(2), z: +z.toFixed(2), a: +this.sendAmt.toFixed(3) });
      this.sendT = 0;
      this.sendAmt = 0;
    }
  }

  /**
   * Quem hospeda: cava em (x, z) para o jogador que está agindo (`Game.inventory` já é o
   * dele). Com o sugador, a terra entra no tanque dele, até o limite. Devolve quantas unidades entraram.
   */
  apply(tool: DigTool, x: number, z: number, amount: number): number {
    const g = this.game, s = g.surface, inv = g.inventory, spec = DIG_SPEC[tool];
    if (!inv.has(tool) || s.digBlock(x, z, spec.r)) return 0;
    if (tool === 'picareta') { s.dig(x, z, spec.r, amount); s.flushDigs(true); return 0; }
    const have = tankTotal(inv);
    if (have >= TANK_CAP) return 0;
    const vol = s.dig(x, z, spec.r, amount);
    const who = g.actingPeer ?? '';
    let f = (this.frac.get(who) ?? 0) + vol / UNIT;
    const n = Math.min(Math.floor(f), TANK_CAP - have);
    f -= Math.floor(f);
    this.frac.set(who, f);
    if (n > 0) inv.add(SED_PREFIX + (s.planet?.id ?? 'solo'), n, true);
    return n;
  }

  /** Texto da dica embaixo da mira com a ferramenta de cavar na mão. */
  hint(tool: DigTool): string {
    const inv = this.game.inventory, n = tankTotal(inv);
    if (this.ore && tool === 'picareta') {
      const k = (this.ore as { stuck?: number }).stuck ?? 1;
      return `${this.ore.label} preso na rocha · <kbd>Clique</kbd> para soltar (${k} ${k === 1 ? 'golpe' : 'golpes'})`;
    }
    const load = tool === 'sugador' ? `Tanque do sugador <b>${n}/${TANK_CAP}</b>` : 'Picareta';
    if (!this.game.surface.active) return `${load} · só dá para cavar no chão dos planetas`;
    if (tool === 'sugador' && n >= TANK_CAP) return `${load} · <span class="bad">cheio</span>: despeje no Fosso de sedimentos da nave`;
    if (this.why) return `${load} · <span class="bad">${this.why}</span>`;
    if (!this.aimHas) return `${load} · mire no chão`;
    const a = this.aimP, s = this.game.surface;
    if (s.digOffset(a.x, a.z) < -0.2 && s.veins.buriedNear(a.x, a.z, 1.4)) return `${load} · <span class="ok">algo brilha na terra: continue cavando</span>`;
    return tool === 'sugador' ? `${load} · segure <kbd>Clique</kbd> para sugar` : `${load} · <kbd>Clique</kbd> para cavar · só o Sugador de solo guarda terra`;
  }

  update(dt: number) {
    const g = this.game;
    const held = g.tools.current;
    if (held !== 'sugador') this.suck = Math.max(0, this.suck - dt * 6);
    const vm = g.tools.viewModel;
    if (held === 'sugador') {
      const mix = tankOf(g.inventory);
      vm.fill = Math.min(1, mixTotal(mix) / TANK_CAP);
      vm.fillColor = mixColor(mix, this.col).getHex();
    } else vm.fill = 0;
    this.sound.suck(g.surface.active ? this.suck : 0);
    this.fx.update(dt, g.tools.hand);
    this.geoids.update(dt);
    this.dust.update(dt);
    // luz da alavanca: verde no espaço com terra no fosso
    const space = this.inSpace;
    for (const c of g.platform.cells.values()) if (c.type === 'fosso') c.mesh.userData.ready = space;
    if (g.net?.isGuest) this.syncGuest(dt);
  }

  // ─── Fosso de sedimentos ────────────────────────────────────────────
  /** No espaço (nem pousado, nem na atmosfera, nem descendo). */
  get inSpace() { const d = this.game.descent; return !this.game.surface.active && !d.inAtmosphere && !d.busy; }

  /** Quem hospeda: despeja o tanque de quem está agindo no fosso. Devolve quanto entrou. */
  fossoPut(c: Cell): number {
    const inv = this.game.inventory;
    const sed = (c.sed ??= {});
    let room = FOSSO_CAP - mixTotal(sed), moved = 0;
    for (const [p, n] of Object.entries(tankOf(inv))) {
      const k = Math.min(n, room);
      if (k <= 0 || !inv.remove(SED_PREFIX + p, k)) continue;
      sed[p] = (sed[p] ?? 0) + k;
      room -= k;
      moved += k;
    }
    fossoFill(c);
    return moved;
  }

  /** Quem hospeda: despeja no fosso e diz como foi ([texto, tom] para o aviso). */
  putText(c: Cell): [string, Tone] {
    const had = tankTotal(this.game.inventory);
    if (!had) return [this.game.inventory.has('sugador') ? 'O tanque do sugador está vazio' : 'Traga terra no Sugador de solo (Bancada de Expedição)', 'info'];
    const k = this.fossoPut(c);
    if (!k) return [`Fosso cheio (${FOSSO_CAP}/${FOSSO_CAP}): suba para o espaço e puxe a alavanca`, 'warn'];
    return [`Despejou ${k} de sedimento no fosso (${mixTotal(c.sed)}/${FOSSO_CAP})${k < had ? ' · o fosso encheu' : ''}`, 'good'];
  }

  /** Quem hospeda: alavanca puxada. Ejeta no espaço e diz como foi. */
  ejectText(c: Cell): [string, Tone] {
    const n = mixTotal(c.sed);
    if (!this.inSpace) return ['A alavanca só abre o fosso no espaço: decole com a nave', 'warn'];
    if (!n) return ['O fosso está vazio', 'info'];
    const mix = c.sed!;
    c.sed = {};
    fossoFill(c);
    this.ejectFx(c, mix);
    this.game.net?.broadcastEject(c, encodeMix(mix));
    return [`${n} de sedimento jogado no espaço`, 'good'];
  }

  /** [E] em cima do fosso: despeja o tanque do sugador. */
  pour(c: Cell) {
    const g = this.game;
    if (g.net?.isGuest) { g.net.act({ k: 'fosso', x: c.x, y: c.y, z: c.z, op: 'put' }); return; }
    const [text, tone] = this.putText(c);
    g.hud.toast(text, tone);
  }

  /** Alavanca puxada: no espaço o fundo abre; no planeta ela só dá um tranco (travada). */
  pullLever(c: Cell) {
    const g = this.game;
    if (g.time - this.leverT < 0.5) return;
    this.leverT = g.time;
    if (g.net?.isGuest) {
      // quem hospeda ejeta e avisa todo mundo; travada, o tranco aparece na hora
      if (!this.inSpace || !mixTotal(c.sed)) this.leverFx(c);
      g.net.act({ k: 'fosso', x: c.x, y: c.y, z: c.z, op: 'lever' });
      return;
    }
    const [text, tone] = this.ejectText(c);
    if (tone !== 'good') this.leverFx(c);
    g.hud.toast(text, tone);
  }
  private leverT = -9;

  /** Só a alavanca mexendo (puxou sem poder ejetar). */
  leverFx(c: Cell) {
    c.mesh.userData.pull = 2;
    this.sound.lever();
  }

  /** O fundo do fosso abre e os sedimentos caem no vácuo como geoides (todos veem). */
  ejectFx(c: Cell, mix: SedMix) {
    c.mesh.userData.pull = 1;
    const nozzle = c.mesh.userData.nozzle as THREE.Object3D | undefined;
    const p = new V();
    if (nozzle) nozzle.getWorldPosition(p); else c.mesh.getWorldPosition(p);
    const g = this.game, q = g.platform.group.quaternion;
    const down = new V(0, -1, 0).applyQuaternion(q), side = new V(1, 0, 0).applyQuaternion(q), fwd = new V(0, 0, 1).applyQuaternion(q);
    const n = mixTotal(mix);
    this.geoids.burst(p, down, side, fwd, mix, Math.min(240, 40 + n), g.nav.velocity);
    const col = mixColor(mix);
    this.dust.burst(p, down, Math.min(140, 30 + n * 0.5), g.nav.velocity, col);
    this.sound.lever();
    this.sound.eject(Math.min(1, 0.4 + n / FOSSO_CAP));
  }

  // ─── Dupla ──────────────────────────────────────────────────────────
  /** Convidado: pede os blocos do chão que mudaram (e apaga os que sumiram). */
  private syncGuest(dt: number) {
    const g = this.game, s = g.surface;
    this.reqT -= dt;
    if (!s.active || !this.hostDigs || this.reqT > 0) return;
    this.reqT = 0.3;
    const now = g.time;
    // o que eu acabei de cavar ainda não chegou em quem hospeda: não apaga nem pede ainda
    for (const [k, t] of this.pending) if (now - t > 2) this.pending.delete(k);
    const fresh = (k: number, age: number) => now - (this.pending.get(k) ?? -9) < age;
    const d = s.digs.diff(this.hostDigs);
    const gone = d.gone.filter((k) => !fresh(k, 1.5));
    if (gone.length) s.applyDigChunks(gone.map((k) => [k, 0, null]));
    const ask = d.need.filter((k) => !fresh(k, 0.25) && now - (this.asked.get(k) ?? -9) > 1.5).slice(0, 12);
    if (!ask.length) return;
    for (const k of ask) this.asked.set(k, now);
    g.net!.act({ k: 'dgq', ks: ask });
  }

  /** Convidado: blocos que chegaram de quem hospeda. */
  received(list: [number, number, string | null][]) {
    if (!this.game.surface.active) return;
    for (const [k] of list) this.asked.delete(k);
    this.game.surface.applyDigChunks(list);
  }

  /** Quem hospeda: os blocos pedidos (até 16 por vez). */
  chunksFor(keys: number[]): [number, number, string | null][] {
    const d = this.game.surface.digs;
    return keys.slice(0, 16).map((k) => [k, d.chunks?.get(k)?.v ?? 0, d.encodeChunk(k)]);
  }
}

/** Grãos de terra voando do chão para o bico do sugador. */
class SuctionFx {
  private N = 240;
  private pos: Float32Array;
  private vel: Float32Array;
  private life: Float32Array;
  private pts: THREE.Points;
  private mat: THREE.PointsMaterial;
  private next = 0;
  private acc = 0;

  constructor(scene: THREE.Scene) {
    this.pos = new Float32Array(this.N * 3);
    this.vel = new Float32Array(this.N * 3);
    this.life = new Float32Array(this.N);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.mat = new THREE.PointsMaterial({ color: 0x8a7258, map: grain(), size: 0.03, sizeAttenuation: true, transparent: true, opacity: 0.95, depthWrite: false });
    this.pts = new THREE.Points(geo, this.mat);
    this.pts.frustumCulled = false;
    this.pts.visible = false;
    scene.add(this.pts);
  }

  emit(at: THREE.Vector3, r: number, color: THREE.Color, dt: number) {
    this.mat.color.copy(color).multiplyScalar(0.85);
    this.acc += dt * 160;
    while (this.acc >= 1) {
      this.acc--;
      const i = this.next;
      this.next = (this.next + 1) % this.N;
      const a = Math.random() * Math.PI * 2, rr = Math.sqrt(Math.random()) * r * 0.9;
      this.pos[i * 3] = at.x + Math.cos(a) * rr;
      this.pos[i * 3 + 1] = at.y + 0.05 + Math.random() * 0.1;
      this.pos[i * 3 + 2] = at.z + Math.sin(a) * rr;
      this.vel[i * 3] = (Math.random() - 0.5) * 0.6;
      this.vel[i * 3 + 1] = 1 + Math.random() * 1.5;
      this.vel[i * 3 + 2] = (Math.random() - 0.5) * 0.6;
      this.life[i] = 1.2;
    }
    this.pts.visible = true;
  }

  update(dt: number, to: THREE.Vector3) {
    if (!this.pts.visible) return;
    let alive = 0;
    for (let i = 0; i < this.N; i++) {
      if (this.life[i] <= 0) continue;
      const o = i * 3;
      const dx = to.x - this.pos[o], dy = to.y - this.pos[o + 1], dz = to.z - this.pos[o + 2];
      const d = Math.hypot(dx, dy, dz);
      this.life[i] -= dt;
      // some antes de chegar no bico (perto da câmera o grão ficaria enorme)
      if (d < 0.4 || this.life[i] <= 0) { this.life[i] = 0; this.pos[o + 1] = -1e5; continue; }
      alive++;
      // puxão cada vez mais forte perto do bico, com um rodopio
      const pull = 26 / Math.max(0.6, d);
      this.vel[o] += ((dx / d) * pull + (-dz / d) * 3) * dt;
      this.vel[o + 1] += (dy / d) * pull * dt;
      this.vel[o + 2] += ((dz / d) * pull + (dx / d) * 3) * dt;
      const damp = Math.exp(-dt * 2.5);
      for (let k = 0; k < 3; k++) { this.vel[o + k] *= damp; this.pos[o + k] += this.vel[o + k] * dt; }
    }
    (this.pts.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    if (!alive) this.pts.visible = false;
  }
}


/**
 * Sedimentos ejetados do fosso: pedrinhas tortas (pequenos geoides), cada uma com a cor
 * do mundo de onde saiu. Caem pelo fundo aberto, girando, e se perdem no vácuo.
 */
class GeoidFx {
  private N = 240;
  private mesh: THREE.InstancedMesh;
  private pos: Float32Array;
  private vel: Float32Array;
  private rot: Float32Array;
  private spin: Float32Array;
  private size: Float32Array;
  private life: Float32Array;
  private t = 99;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();
  private s = new V();
  private p = new V();
  private start = new V();

  constructor(scene: THREE.Scene) {
    // pedra torta: icosaedro com os vértices puxados para dentro/fora (mesmo ruído em vértices iguais)
    const geo = new THREE.IcosahedronGeometry(1, 1);
    const a = geo.attributes.position as THREE.BufferAttribute, v = new V();
    for (let i = 0; i < a.count; i++) {
      v.fromBufferAttribute(a, i);
      const n = Math.sin(v.x * 5.1 + v.y * 2.3) * 0.5 + Math.sin(v.y * 4.7 - v.z * 3.1) * 0.5 + Math.sin(v.z * 6.3 + v.x * 1.7) * 0.4;
      v.multiplyScalar(1 + n * 0.16).multiply(this.s.set(1.15, 0.85, 1));
      a.setXYZ(i, v.x, v.y, v.z);
    }
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.92, metalness: 0.05, flatShading: true });
    // um pouco de brilho próprio na cor de cada pedra: no escuro do espaço elas sumiriam
    mat.onBeforeCompile = (sh) => {
      sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n\ttotalEmissiveRadiance += diffuseColor.rgb * 0.35;');
    };
    this.mesh = new THREE.InstancedMesh(geo, mat, this.N);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.setColorAt(0, new THREE.Color(1, 1, 1));
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.count = 0;
    scene.add(this.mesh);
    this.pos = new Float32Array(this.N * 3);
    this.vel = new Float32Array(this.N * 3);
    this.rot = new Float32Array(this.N * 3);
    this.spin = new Float32Array(this.N * 3);
    this.size = new Float32Array(this.N);
    this.life = new Float32Array(this.N);
  }

  /** `down`/`side`/`fwd`: eixos da nave; `carry`: velocidade da nave. */
  burst(at: THREE.Vector3, down: THREE.Vector3, side: THREE.Vector3, fwd: THREE.Vector3, mix: SedMix, n: number, carry: THREE.Vector3) {
    n = Math.min(this.N, Math.max(1, Math.round(n)));
    const total = mixTotal(mix) || 1, worlds = Object.entries(mix), col = new THREE.Color(), tint = new THREE.Color();
    let wi = 0, acc = worlds.length ? worlds[0][1] / total : 1;
    for (let i = 0; i < n; i++) {
      // cada mundo ganha pedras na proporção do que foi guardado dele
      const f = (i + 0.5) / n;
      while (wi < worlds.length - 1 && f > acc) { wi++; acc += worlds[wi][1] / total; }
      col.setHex(worlds.length ? sedColor(worlds[wi][0]) : 0x8a6d4f);
      // um pouco de variação de tom em cada pedra
      const k = 0.78 + Math.random() * 0.4;
      tint.setRGB(col.r * k, col.g * k, col.b * k);
      this.mesh.setColorAt(i, tint);
      const o = i * 3;
      // saem espalhadas pelo fundo do fosso (1 m × 1 m) e caem para "baixo" da nave
      const sx = (Math.random() - 0.5) * 0.9, sz = (Math.random() - 0.5) * 0.9;
      this.pos[o] = at.x + side.x * sx + fwd.x * sz;
      this.pos[o + 1] = at.y + side.y * sx + fwd.y * sz;
      this.pos[o + 2] = at.z + side.z * sx + fwd.z * sz;
      const sp = 1.6 + Math.random() * 3.2, spread = 0.9;
      const vx = down.x * sp + (side.x * sx + fwd.x * sz) * spread * 2 + (Math.random() - 0.5) * 0.8;
      const vy = down.y * sp + (side.y * sx + fwd.y * sz) * spread * 2 + (Math.random() - 0.5) * 0.8;
      const vz = down.z * sp + (side.z * sx + fwd.z * sz) * spread * 2 + (Math.random() - 0.5) * 0.8;
      // as pedras saem com a velocidade da nave e ficam para trás quando ela anda
      this.vel[o] = vx + carry.x; this.vel[o + 1] = vy + carry.y; this.vel[o + 2] = vz + carry.z;
      for (let j = 0; j < 3; j++) { this.rot[o + j] = Math.random() * 6.28; this.spin[o + j] = (Math.random() - 0.5) * 6; }
      this.size[i] = 0.05 + Math.random() * Math.random() * 0.11;
      // o fosso esvazia aos poucos (~0,9 s)
      this.life[i] = -Math.random() * 0.9;
    }
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    this.mesh.count = n;
    this.mesh.visible = true;
    this.start.copy(at);
    this.t = 0;
    this.update(0);
  }

  update(dt: number) {
    if (!this.mesh.visible) return;
    this.t += dt;
    const n = this.mesh.count;
    let alive = 0;
    for (let i = 0; i < n; i++) {
      const o = i * 3;
      this.life[i] += dt;
      const L = this.life[i];
      let sc = 0;
      if (L >= 0 && L < 3.6) {
        alive++;
        for (let j = 0; j < 3; j++) { this.pos[o + j] += this.vel[o + j] * dt; this.rot[o + j] += this.spin[o + j] * dt; }
        // vão ficando pequenas ao longe e somem no fim
        const fade = L > 2.6 ? 1 - (L - 2.6) : 1;
        sc = this.size[i] * Math.min(1, L * 8) * fade;
      } else if (L < 0) alive++;
      this.p.set(this.pos[o], this.pos[o + 1], this.pos[o + 2]);
      if (L < 0) this.p.copy(this.start);
      this.q.setFromEuler(this.e.set(this.rot[o], this.rot[o + 1], this.rot[o + 2]));
      this.m.compose(this.p, this.q, this.s.setScalar(Math.max(1e-4, sc)));
      this.mesh.setMatrixAt(i, this.m);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    if (!alive || this.t > 5) { this.mesh.visible = false; this.mesh.count = 0; }
  }
}

/** Poeira fina que sai junto com os geoides (some rápido no vácuo). */
class DustFx {
  private N = 160;
  private pos: Float32Array;
  private vel: Float32Array;
  private life: Float32Array;
  private pts: THREE.Points;
  private mat: THREE.PointsMaterial;
  private t = 0;
  private start = new V();

  constructor(scene: THREE.Scene) {
    this.pos = new Float32Array(this.N * 3);
    this.vel = new Float32Array(this.N * 3);
    this.life = new Float32Array(this.N);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.mat = new THREE.PointsMaterial({ color: 0x9a8064, map: grain(), size: 0.07, sizeAttenuation: true, transparent: true, opacity: 0.45, depthWrite: false });
    this.pts = new THREE.Points(geo, this.mat);
    this.pts.frustumCulled = false;
    this.pts.visible = false;
    scene.add(this.pts);
  }

  burst(at: THREE.Vector3, dir: THREE.Vector3, n: number, carry: THREE.Vector3, color: THREE.Color) {
    const d = dir.clone().normalize(), side = new V().crossVectors(d, Math.abs(d.y) > 0.9 ? new V(1, 0, 0) : new V(0, 1, 0)).normalize(), up = new V().crossVectors(side, d);
    n = Math.min(Math.round(n), this.N);
    for (let i = 0; i < n; i++) {
      const o = i * 3, sp = 1.2 + Math.random() * 3, a = Math.random() * Math.PI * 2, cone = Math.random() * 0.6;
      const v = d.clone().multiplyScalar(Math.cos(cone)).addScaledVector(side, Math.sin(cone) * Math.cos(a)).addScaledVector(up, Math.sin(cone) * Math.sin(a)).multiplyScalar(sp);
      this.pos[o] = at.x; this.pos[o + 1] = at.y; this.pos[o + 2] = at.z;
      this.vel[o] = v.x + carry.x; this.vel[o + 1] = v.y + carry.y; this.vel[o + 2] = v.z + carry.z;
      this.life[i] = -Math.random() * 0.9;
    }
    for (let i = n; i < this.N; i++) this.life[i] = 99;
    this.mat.color.copy(color);
    this.t = 0;
    this.pts.visible = true;
    this.start.copy(at);
  }

  update(dt: number) {
    if (!this.pts.visible) return;
    this.t += dt;
    let alive = 0;
    for (let i = 0; i < this.N; i++) {
      const o = i * 3;
      if (this.life[i] >= 2.4) { this.pos[o + 1] = -1e5; continue; }
      this.life[i] += dt;
      alive++;
      if (this.life[i] < 0) { this.pos[o] = this.start.x; this.pos[o + 1] = this.start.y; this.pos[o + 2] = this.start.z; continue; }
      for (let k = 0; k < 3; k++) { this.vel[o + k] += (Math.random() - 0.5) * 1.2 * dt; this.pos[o + k] += this.vel[o + k] * dt; }
    }
    const k = Math.min(1, this.t / 2.6);
    this.mat.opacity = 0.45 * (1 - k * k);
    this.mat.size = 0.07 + k * 0.18;
    (this.pts.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    if (!alive || this.t > 2.8) this.pts.visible = false;
  }
}

/** Sons da escavação (Web Audio, sem arquivos). Seguem a opção "Som ambiente". */
class DigSound {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private suckG: GainNode | null = null;
  private suckF: BiquadFilterNode | null = null;
  private motor: OscillatorNode | null = null;

  private ensure(): AudioContext | null {
    if (!config.ambience) { if (this.suckG && this.ctx) this.suckG.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05); return null; }
    if (this.ctx) return this.ctx;
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    try { this.ctx = new AC(); } catch { return null; }
    const ctx = this.ctx;
    this.master = ctx.createGain();
    this.master.gain.value = 0.5;
    this.master.connect(ctx.destination);
    const len = ctx.sampleRate * 2;
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const ch = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) ch[i] = Math.random() * 2 - 1;
    return ctx;
  }

  private burstNoise(t: number, len: number, freq: number, q: number, gain: number) {
    const ctx = this.ctx!;
    const s = ctx.createBufferSource();
    s.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = freq;
    f.Q.value = q;
    const e = ctx.createGain();
    e.gain.setValueAtTime(gain, t);
    e.gain.exponentialRampToValueAtTime(0.0001, t + len);
    s.connect(f).connect(e).connect(this.master!);
    s.start(t, Math.random(), len + 0.05);
  }

  /** Picareta no chão: pancada surda e terra esfarelando. */
  pick() {
    const ctx = this.ensure();
    if (!ctx) return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(120, t);
    o.frequency.exponentialRampToValueAtTime(45, t + 0.16);
    const e = ctx.createGain();
    e.gain.setValueAtTime(0.5, t);
    e.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
    o.connect(e).connect(this.master!);
    o.start(t);
    o.stop(t + 0.25);
    this.burstNoise(t, 0.12, 2200, 1.2, 0.25);
    this.burstNoise(t + 0.03, 0.45, 700, 0.8, 0.22);
  }

  /** Metal/cristal batendo: minério aparecendo ou lasca da rocha. */
  clink() {
    const ctx = this.ensure();
    if (!ctx) return;
    const t = ctx.currentTime;
    for (const [f, d, g] of [[1650, 0.35, 0.12], [2470, 0.25, 0.07], [3300, 0.18, 0.04]] as const) {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.setValueAtTime(f * (0.97 + Math.random() * 0.06), t);
      const e = ctx.createGain();
      e.gain.setValueAtTime(g, t);
      e.gain.exponentialRampToValueAtTime(0.0001, t + d);
      o.connect(e).connect(this.master!);
      o.start(t);
      o.stop(t + d + 0.02);
    }
  }

  /** Golpe no ar (nada para cavar). */
  whoosh() {
    const ctx = this.ensure();
    if (!ctx) return;
    this.burstNoise(ctx.currentTime, 0.18, 1200, 0.7, 0.08);
  }

  /** Sugador ligado (0..1): ronco do motor e terra correndo pelo tubo. */
  suck(k: number) {
    if (k < 0.01 && !this.suckG) return;
    const ctx = this.ensure();
    if (!ctx) return;
    if (!this.suckG) {
      const s = ctx.createBufferSource();
      s.buffer = this.noise;
      s.loop = true;
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = 600;
      f.Q.value = 0.9;
      const g = ctx.createGain();
      g.gain.value = 0;
      s.connect(f).connect(g).connect(this.master!);
      s.start();
      const m = ctx.createOscillator();
      m.type = 'sawtooth';
      m.frequency.value = 95;
      const mf = ctx.createBiquadFilter();
      mf.type = 'lowpass';
      mf.frequency.value = 380;
      const mg = ctx.createGain();
      mg.gain.value = 0.18;
      m.connect(mf).connect(mg).connect(g);
      m.start();
      this.suckG = g;
      this.suckF = f;
      this.motor = m;
    }
    const t = ctx.currentTime;
    this.suckG.gain.setTargetAtTime(k * 0.42, t, 0.06);
    this.suckF!.frequency.setTargetAtTime(500 + k * 700 + Math.random() * 120, t, 0.08);
    this.motor!.frequency.setTargetAtTime(80 + k * 45, t, 0.15);
  }

  /** Alavanca do fosso: estalo metálico e a trava correndo. */
  lever() {
    const ctx = this.ensure();
    if (!ctx) return;
    const t = ctx.currentTime;
    this.burstNoise(t, 0.06, 3200, 3, 0.3);
    this.burstNoise(t + 0.09, 0.14, 1500, 2, 0.22);
    const o = ctx.createOscillator();
    o.type = 'square';
    o.frequency.setValueAtTime(240, t + 0.08);
    o.frequency.exponentialRampToValueAtTime(110, t + 0.2);
    const e = ctx.createGain();
    e.gain.setValueAtTime(0.06, t + 0.08);
    e.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
    o.connect(e).connect(this.master!);
    o.start(t + 0.08);
    o.stop(t + 0.26);
  }

  /** Fosso abrindo no vácuo: escotilha, ar escapando e pedras rolando para fora. */
  eject(vol: number) {
    const ctx = this.ensure();
    if (!ctx) return;
    const t = ctx.currentTime;
    this.burstNoise(t, 1.4, 500, 0.6, 0.5 * vol);
    this.burstNoise(t, 0.9, 1800, 0.9, 0.25 * vol);
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(70, t);
    o.frequency.exponentialRampToValueAtTime(30, t + 0.6);
    const e = ctx.createGain();
    e.gain.setValueAtTime(0.45 * vol, t);
    e.gain.exponentialRampToValueAtTime(0.0001, t + 0.7);
    o.connect(e).connect(this.master!);
    o.start(t);
    o.stop(t + 0.75);
  }
}
