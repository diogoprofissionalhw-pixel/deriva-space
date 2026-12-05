import * as THREE from 'three';
import type { Game } from '../core/Game';
import type { Inventory } from '../resources/Inventory';
import type { Cell } from '../platform/Platform';
import { config } from '../core/Settings';

/**
 * Escavação nos planetas.
 *  - Picareta: cada golpe abre uma tigela pequena no chão e solta sedimento.
 *  - Sugador de solo: segurando o clique, suga o chão (buraco maior e mais rápido)
 *    e guarda o sedimento no tanque dele.
 * O sedimento é o item `sedimento`, com limite: 20 sem o sugador (bolso do traje),
 * 60 com o tanque do sugador. Na nave ele vai para o Silo de sedimentos [E]; no
 * espaço, o botão do silo joga tudo para fora (some no vácuo).
 * Quem hospeda manda no chão (ver `GroundDigs`); o convidado cava "de mentira" na
 * hora para ver o buraco e pede a quem hospeda, que devolve os blocos que mudaram.
 */
export const SED = 'sedimento';
export const CAP_HAND = 20;
export const CAP_SUGADOR = 60;
export const SILO_CAP = 200;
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

export const sedCap = (inv: Inventory) => (inv.has('sugador') ? CAP_SUGADOR : CAP_HAND);
export const isDigTool = (id: string | null | undefined): id is DigTool => id === 'picareta' || id === 'sugador';

/** Nível do silo no modelo (0..1). */
export function siloFill(c: Cell) { c.mesh.userData.fill = Math.min(1, (c.sed ?? 0) / SILO_CAP); }

const V = THREE.Vector3;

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
type Tone = 'info' | 'good' | 'warn' | 'bad';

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
  private eject: EjectFx;
  private sound = new DigSound();
  private col = new THREE.Color();

  constructor(private game: Game) {
    this.fx = new SuctionFx(game.scene);
    this.eject = new EjectFx(game.scene);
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
    const p = this.aim(spec.reach);
    this.aimHas = !!p;
    this.why = !s.active ? 'Só dá para cavar no chão dos planetas' : p ? s.digBlock(p.x, p.z, spec.r) ?? '' : '';
    const full = Math.floor(inv.count(SED)) >= sedCap(inv);
    let on = false;
    if (fire) {
      if (!s.active || !p) { if (tool === 'picareta') this.sound.whoosh(); }
      else if (this.why) this.warn(this.why);
      else if (full) this.warn(inv.has('sugador') ? `Sugador cheio (${CAP_SUGADOR}/${CAP_SUGADOR}): descarregue no Silo de sedimentos da nave` : `Bolso cheio (${CAP_HAND}/${CAP_HAND}): descarregue no Silo de sedimentos da nave (com o Sugador de solo cabem ${CAP_SUGADOR})`);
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
   * dele) e põe o sedimento na mochila dele, até o limite. Devolve quantas unidades ganhou.
   */
  apply(tool: DigTool, x: number, z: number, amount: number): number {
    const g = this.game, s = g.surface, inv = g.inventory, spec = DIG_SPEC[tool];
    if (!inv.has(tool) || s.digBlock(x, z, spec.r)) return 0;
    const cap = sedCap(inv), have = Math.floor(inv.count(SED));
    if (have >= cap) return 0;
    const vol = s.dig(x, z, spec.r, amount);
    if (tool === 'picareta') s.flushDigs(true);
    const who = g.actingPeer ?? '';
    let f = (this.frac.get(who) ?? 0) + vol / UNIT;
    const n = Math.min(Math.floor(f), cap - have);
    f -= Math.floor(f);
    this.frac.set(who, f);
    if (n > 0) inv.add(SED, n, true);
    return n;
  }

  /** Texto da dica embaixo da mira com a ferramenta de cavar na mão. */
  hint(tool: DigTool): string {
    const inv = this.game.inventory, n = Math.floor(inv.count(SED)), cap = sedCap(inv);
    const load = `${tool === 'sugador' ? 'Tanque do sugador' : 'Sedimento'} <b>${n}/${cap}</b>`;
    if (!this.game.surface.active) return `${load} · só dá para cavar no chão dos planetas`;
    if (n >= cap) return `${load} · <span class="bad">cheio</span>: descarregue no Silo de sedimentos da nave`;
    if (this.why) return `${load} · <span class="bad">${this.why}</span>`;
    if (!this.aimHas) return `${load} · mire no chão`;
    return `${load} · ${tool === 'sugador' ? 'segure <kbd>Clique</kbd> para sugar' : '<kbd>Clique</kbd> para cavar'}`;
  }

  /** Tanque do sugador na mão (0..1): o vidro dele enche. */
  get fill() {
    const inv = this.game.inventory;
    return Math.min(1, inv.count(SED) / sedCap(inv));
  }

  update(dt: number) {
    const g = this.game;
    const held = g.tools.current;
    if (held !== 'sugador') this.suck = Math.max(0, this.suck - dt * 6);
    g.tools.viewModel.fill = held === 'sugador' ? this.fill : 0;
    this.sound.suck(g.surface.active ? this.suck : 0);
    this.fx.update(dt, g.tools.hand);
    this.eject.update(dt);
    if (g.net?.isGuest) this.syncGuest(dt);
  }

  // ─── Silo de sedimentos ─────────────────────────────────────────────
  /** Quem hospeda: descarrega o sedimento de quem está agindo no silo. Devolve quanto entrou. */
  siloPut(c: Cell): number {
    const inv = this.game.inventory;
    const k = Math.min(Math.floor(inv.count(SED)), SILO_CAP - (c.sed ?? 0));
    if (k <= 0 || !inv.remove(SED, k)) return 0;
    c.sed = (c.sed ?? 0) + k;
    siloFill(c);
    return k;
  }

  /** No espaço (nem pousado, nem na atmosfera, nem descendo). */
  get inSpace() { const d = this.game.descent; return !this.game.surface.active && !d.inAtmosphere && !d.busy; }

  /** Quem hospeda: descarrega no silo e diz como foi ([texto, tom] para o aviso). */
  putText(c: Cell): [string, Tone] {
    const had = Math.floor(this.game.inventory.count(SED));
    if (!had) return ['Você não carrega sedimento: cave com a picareta ou o sugador', 'info'];
    const k = this.siloPut(c);
    if (!k) return [`Silo cheio (${SILO_CAP}/${SILO_CAP}): suba para o espaço e ejete o sedimento`, 'warn'];
    return [`Descarregou ${k} de sedimento no silo (${c.sed}/${SILO_CAP})${k < had ? ' · o silo encheu' : ''}`, 'good'];
  }

  /** Quem hospeda: ejeta o silo no espaço e diz como foi. */
  ejectText(c: Cell): [string, Tone] {
    if (!(c.sed ?? 0)) return ['O silo está vazio', 'info'];
    if (!this.inSpace) return ['Só dá para ejetar no espaço: decole com a nave', 'warn'];
    const n = this.siloEject(c);
    return [`${n} de sedimento jogado no espaço`, 'good'];
  }

  /** Quem hospeda: joga o sedimento do silo no espaço. Devolve quanto saiu (0 = não deu). */
  siloEject(c: Cell): number {
    const n = c.sed ?? 0;
    if (!n || !this.inSpace) return 0;
    c.sed = 0;
    siloFill(c);
    this.ejectFx(c, n);
    this.game.net?.broadcastEject(c, n);
    return n;
  }

  /** Jato de sedimento saindo pelo bico do silo (todos veem). */
  ejectFx(c: Cell, n: number) {
    c.mesh.userData.ejected = true;
    const nozzle = c.mesh.userData.nozzle as THREE.Object3D | undefined;
    const p = new V(), d = new V(1, 0, 0);
    if (nozzle) { nozzle.getWorldPosition(p); nozzle.getWorldDirection(d); } else c.mesh.getWorldPosition(p);
    this.eject.burst(p, d, Math.min(260, 60 + n), this.game.nav.velocity);
    this.sound.eject(Math.min(1, 0.4 + n / SILO_CAP));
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

/** Nuvem de sedimento ejetada do silo: sai em jato, se espalha e some no vácuo. */
class EjectFx {
  private N = 320;
  private pos: Float32Array;
  private vel: Float32Array;
  private life: Float32Array;
  private pts: THREE.Points;
  private mat: THREE.PointsMaterial;
  private t = 0;

  constructor(scene: THREE.Scene) {
    this.pos = new Float32Array(this.N * 3);
    this.vel = new Float32Array(this.N * 3);
    this.life = new Float32Array(this.N);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.mat = new THREE.PointsMaterial({ color: 0x9a8064, map: grain(), size: 0.3, sizeAttenuation: true, transparent: true, opacity: 1, depthWrite: false });
    this.pts = new THREE.Points(geo, this.mat);
    this.pts.frustumCulled = false;
    this.pts.visible = false;
    scene.add(this.pts);
  }

  burst(at: THREE.Vector3, dir: THREE.Vector3, n: number, carry: THREE.Vector3) {
    const d = dir.clone().normalize(), side = new V().crossVectors(d, new V(0, 1, 0)).normalize(), up = new V().crossVectors(side, d);
    for (let i = 0; i < Math.min(n, this.N); i++) {
      const o = i * 3, sp = 3 + Math.random() * 5, a = Math.random() * Math.PI * 2, cone = Math.random() * 0.32;
      const v = d.clone().multiplyScalar(Math.cos(cone)).addScaledVector(side, Math.sin(cone) * Math.cos(a)).addScaledVector(up, Math.sin(cone) * Math.sin(a)).multiplyScalar(sp);
      this.pos[o] = at.x; this.pos[o + 1] = at.y; this.pos[o + 2] = at.z;
      // a nuvem sai com a velocidade da nave e fica para trás quando ela anda
      this.vel[o] = v.x + carry.x; this.vel[o + 1] = v.y + carry.y; this.vel[o + 2] = v.z + carry.z;
      // os grãos saem aos poucos (o jato dura ~0,8 s)
      this.life[i] = -Math.random() * 0.8;
    }
    for (let i = Math.min(n, this.N); i < this.N; i++) this.life[i] = 99;
    this.t = 0;
    this.pts.visible = true;
    this.mat.opacity = 1;
    this.mat.size = 0.3;
    this.start = at.clone();
  }

  private start = new V();

  update(dt: number) {
    if (!this.pts.visible) return;
    this.t += dt;
    let alive = 0;
    for (let i = 0; i < this.N; i++) {
      const o = i * 3;
      if (this.life[i] >= 3.2) { this.pos[o + 1] = -1e5; continue; }
      this.life[i] += dt;
      if (this.life[i] < 0) { this.pos[o] = this.start.x; this.pos[o + 1] = this.start.y; this.pos[o + 2] = this.start.z; alive++; continue; }
      alive++;
      // a nuvem se abre devagar (o vácuo não freia: os grãos só se espalham)
      for (let k = 0; k < 3; k++) { this.vel[o + k] += (Math.random() - 0.5) * 1.2 * dt; this.pos[o + k] += this.vel[o + k] * dt; }
    }
    // a nuvem fica rala e some
    const k = Math.min(1, this.t / 3.6);
    this.mat.opacity = 1 - k * k;
    this.mat.size = 0.3 + k * 0.45;
    (this.pts.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    if (!alive || this.t > 3.8) this.pts.visible = false;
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

  /** Silo ejetando: jato de ar e terra. */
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
