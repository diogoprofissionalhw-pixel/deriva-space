import * as THREE from 'three';
import type { Game } from '../core/Game';
import { planetById, type PlanetDef } from './planets';
import { CELL } from '../platform/Platform';

/** Altitude (m) em que a plataforma entra na atmosfera, sozinha, sem tecla. */
export const ATMOSPHERE = 1000;
/** Altitude (m) em que começa o pouso automático. */
export const LAND_AT = 100;
/** Duração do efeito de entrada (s) e momento da troca do espaço pelo céu do planeta. */
const ENTRY_TIME = 3.4;
const SWAP_AT = 1.5;
/** Duração do pouso automático, dos 100 m até o chão (s). */
const LAND_TIME = 7.5;
/** Freio horizontal durante o pouso (1/s). */
const LAND_DECAY = 1.1;

export type DescentPhase = 'none' | 'entry' | 'descent' | 'landing';

/** Estado enviado ao convidado. */
export interface DescentNet {
  ph: DescentPhase;
  id: string;
  seed: number;
  /** Origem do relevo [x, z] e nível de referência do chão. */
  o: [number, number];
  gy: number;
  /** Ponto de pouso [x, z, nível], depois de escolhido. */
  pad: [number, number, number] | null;
  /** Onde a plataforma volta ao decolar. */
  sp: number[] | null;
}

/** Altitude no espaço: distância ao centro do planeta menos o raio. */
export const spaceAltitude = (pos: THREE.Vector3, p: PlanetDef) => pos.distanceTo(p.pos) - p.raio;

/** Ponto acima da atmosfera, na direção (horizontal) em que a plataforma está. */
export function aboveAtmosphere(p: PlanetDef, pos: THREE.Vector3) {
  const dir = new THREE.Vector3(pos.x - p.pos.x, 0, pos.z - p.pos.z);
  if (dir.lengthSq() < 1) dir.set(1, 0, 0);
  dir.normalize();
  return new THREE.Vector3(p.pos.x, pos.y, p.pos.z).addScaledVector(dir, p.raio + ATMOSPHERE + 220);
}

/**
 * Descida num planeta, sem botão: a 1000 m a plataforma atravessa a atmosfera
 * (clarão de plasma e névoa), o espaço vira o céu do planeta com o chão lá embaixo
 * e ela vai descendo enquanto você pilota. Aos 100 m começa o pouso automático:
 * freia, levanta poeira, toca o chão e crava âncoras no solo.
 */
export class Descent {
  phase: DescentPhase = 'none';
  planet: PlanetDef | null = null;
  /** Onde a plataforma volta ao decolar (no espaço, acima da atmosfera). */
  spacePos: THREE.Vector3 | null = null;
  /** Altitude atual sobre o chão (m) e velocidade de descida (m/s), para o HUD. */
  altitude = 0;
  sinkRate = 0;
  private t = 0;
  private swapped = false;
  private seed = 1;
  /** Parâmetros do terreno desta descida (origem e nível), para o convidado. */
  private prep: { o: [number, number]; gy: number } | null = null;
  private land = { y0: 0, yEnd: 0, m0: 1, from: new THREE.Vector3(), v0: new THREE.Vector3(), yaw: 0, dustT: 0 };
  private anchors: THREE.Group | null = null;
  private anchorT = -1;
  private overlay = document.createElement('div');

  constructor(private game: Game) {
    this.overlay.className = 'atm-entry';
    document.body.appendChild(this.overlay);
  }

  /** O espaço já foi trocado pelo céu do planeta (descendo, pousando ou pousado). */
  get inAtmosphere() { return this.swapped || this.game.surface.active; }
  get busy() { return this.phase !== 'none'; }

  /** Sozinho ou hospedando: a navegação chegou a 1000 m de um planeta. */
  enter(p: PlanetDef) {
    const g = this.game;
    this.phase = 'entry';
    this.planet = p;
    this.t = 0;
    this.swapped = false;
    this.seed = Math.floor(Math.random() * 1e6) + 1;
    this.spacePos = aboveAtmosphere(p, g.platform.group.position);
    g.nav.autopilot = null;
    g.nav.cruise = 0;
    g.hud.banner(`Atmosfera de ${p.nome}`, p.atmosfera === null ? 'Sem ar aqui: a gravidade puxa a plataforma para baixo' : 'Entrada atmosférica: segure firme');
  }

  update(dt: number) {
    if (this.phase === 'none') { this.animateAnchors(dt); return; }
    const g = this.game;
    this.t += dt;
    if (this.phase === 'entry') {
      this.entryFx();
      if (!this.swapped && this.t >= SWAP_AT) this.swap();
      if (this.swapped) this.sink(dt);
      if (this.t >= ENTRY_TIME) { this.phase = 'descent'; this.overlayOff(); }
      return;
    }
    if (this.phase === 'descent') { this.sink(dt); return; }
    // pouso automático
    const L = this.land;
    const s = Math.min(1, this.t / LAND_TIME);
    const h = (s * s * s - 2 * s * s + s) * L.m0 + (-2 * s * s * s + 3 * s * s);
    const gp = g.platform.group.position;
    const k = (1 - Math.exp(-LAND_DECAY * Math.min(this.t, LAND_TIME))) / LAND_DECAY;
    const target = L.from.clone().addScaledVector(L.v0, k);
    target.y = L.y0 + (L.yEnd - L.y0) * h;
    g.nav.moveTo(target, L.yaw * Math.exp(-2 * this.t) * dt);
    this.altitude = Math.max(0, g.platform.lowestY() - g.surface.heightAt(gp.x, gp.z));
    this.sinkRate = this.t < LAND_TIME ? ((L.y0 - L.yEnd) * this.dh(s)) / LAND_TIME : 0;
    this.landingFx(dt);
    if (s >= 1) this.touchdown();
  }

  /** Derivada da curva de pouso (para a velocidade no HUD). */
  private dh(s: number) { return (3 * s * s - 4 * s + 1) * this.land.m0 + (-6 * s * s + 6 * s); }

  /** Troca o espaço pelo céu do planeta: o chão fica lá embaixo, a ~1000 m. */
  private swap() {
    const g = this.game;
    const p = this.planet!;
    const gp = g.platform.group.position;
    const alt = Math.max(LAND_AT + 150, Math.min(ATMOSPHERE, spaceAltitude(gp, p)));
    const gy = g.platform.lowestY() - alt;
    g.enterAtmosphere();
    g.surface.prepare(p, this.seed, gy, gp);
    this.prep = { o: [gp.x, gp.z], gy };
    this.swapped = true;
  }

  /** Descendo: a plataforma afunda sozinha; [S] no leme segura a descida. */
  private sink(dt: number) {
    const g = this.game;
    const gp = g.platform.group.position;
    this.altitude = g.platform.lowestY() - g.surface.baseHeight(gp.x, gp.z);
    g.surface.setAir(1 - this.altitude / ATMOSPHERE);
    let rate = 15 + this.altitude * 0.035;
    if (g.nav.throttle < -0.15) rate *= 0.4;
    this.sinkRate = rate;
    g.nav.moveBy(new THREE.Vector3(0, -rate * dt, 0), 0);
    if (this.phase === 'descent' && this.altitude - rate * dt <= LAND_AT) this.startLanding();
  }

  /** Aos 100 m: escolhe o ponto de pouso (onde a plataforma vai parar) e aplaina o chão ali. */
  private startLanding() {
    const g = this.game;
    const gp = g.platform.group.position;
    const v0 = g.nav.velocity.clone().setY(0);
    const pad = gp.clone().addScaledVector(v0, (1 - Math.exp(-LAND_DECAY * LAND_TIME)) / LAND_DECAY);
    const level = g.surface.settle(pad.x, pad.z);
    const y0 = gp.y;
    const yEnd = gp.y + (level + 0.02 - g.platform.lowestY());
    const drop = Math.max(1, y0 - yEnd);
    this.land = { y0, yEnd, m0: THREE.MathUtils.clamp((this.sinkRate * LAND_TIME) / drop, 0, 2.6), from: gp.clone(), v0, yaw: g.nav.yawRate, dustT: 0 };
    g.nav.velocity.set(0, 0, 0);
    g.nav.yawRate = 0;
    this.phase = 'landing';
    this.t = 0;
    g.hud.toast('Pouso automático: segure-se', 'info');
  }

  /** Tocou o chão: trava a plataforma, levanta poeira e crava as âncoras. */
  private touchdown() {
    const g = this.game;
    const p = this.planet!;
    this.phase = 'none';
    this.sinkRate = 0;
    this.altitude = 0;
    g.surface.activate();
    g.effects.shake = Math.max(g.effects.shake, 1.1);
    this.dust(36, 2.2);
    this.buildAnchors(true);
    g.hud.banner(p.nome, `${p.tipo} — ${p.descricao}`);
    setTimeout(() => g.hud.toast('Plataforma fixada no chão. No leme, [P] decola.', 'good'), 2200);
  }

  /** Pouso imediato (carregar um jogo pousado ou entrar numa sala já pousada). */
  landedNow(p: PlanetDef) {
    this.phase = 'none';
    this.planet = p;
    this.swapped = true;
    this.spacePos ??= aboveAtmosphere(p, this.game.platform.group.position);
    this.buildAnchors(false);
    this.overlayOff();
  }

  /** Decolou: volta ao estado do espaço. */
  reset() {
    this.phase = 'none';
    this.swapped = false;
    this.prep = null;
    this.overlayOff();
    if (this.anchors) { this.anchors.parent?.remove(this.anchors); this.anchors = null; }
  }

  // ─── Convidado ────────────────────────────────────────────────────────
  netState(): DescentNet | null {
    const s = this.game.surface;
    if (this.phase === 'none' && !s.active) return null;
    return {
      ph: this.phase, id: this.planet?.id ?? s.planet?.id ?? '', seed: this.seed, o: this.prep?.o ?? [0, 0], gy: this.prep?.gy ?? 0,
      pad: s.pad ? [s.pad.x, s.pad.z, s.pad.level] : null, sp: this.spacePos?.toArray() ?? null,
    };
  }

  /** Convidado: segue o estado de quem hospeda. */
  mirror(s: DescentNet | null, first: boolean) {
    const g = this.game;
    if (!s) return;
    if (s.sp) this.spacePos = new THREE.Vector3().fromArray(s.sp);
    if (s.ph === 'none') return;
    const p = planetById(s.id);
    if (!p) return;
    if (this.phase === 'none' && !g.surface.ready) {
      this.planet = p;
      this.t = first || s.ph !== 'entry' ? SWAP_AT : 0;
      this.swapped = false;
    }
    this.phase = s.ph;
    this.seed = s.seed;
    this.prep = { o: s.o, gy: s.gy };
    if (!this.swapped && this.t >= SWAP_AT) this.guestSwap();
    if (s.pad && this.swapped && !g.surface.pad) g.surface.settle(s.pad[0], s.pad[1], s.pad[2]);
  }

  /** Convidado: quem hospeda tocou o chão. */
  guestTouchdown() {
    const g = this.game;
    if (!g.surface.pad) return false;
    this.phase = 'none';
    g.surface.activate();
    g.effects.shake = Math.max(g.effects.shake, 1.1);
    this.dust(36, 2.2);
    this.buildAnchors(true);
    if (this.planet) g.hud.banner(this.planet.nome, `${this.planet.tipo} — ${this.planet.descricao}`);
    return true;
  }

  private guestSwap() {
    const s = this.prep;
    if (!s || !this.planet) return;
    this.game.enterAtmosphere();
    this.game.surface.prepare(this.planet, this.seed, s.gy, new THREE.Vector3(s.o[0], 0, s.o[1]));
    this.swapped = true;
  }

  guestUpdate(dt: number) {
    if (this.phase === 'none') { this.animateAnchors(dt); return; }
    const g = this.game;
    this.t += dt;
    if (this.phase === 'entry') {
      this.entryFx();
      if (!this.swapped && this.t >= SWAP_AT) this.guestSwap();
      if (this.t >= ENTRY_TIME) this.overlayOff();
    } else this.overlayOff();
    if (!this.swapped) return;
    const gp = g.platform.group.position;
    this.altitude = Math.max(0, g.platform.lowestY() - g.surface.heightAt(gp.x, gp.z));
    g.surface.setAir(1 - this.altitude / ATMOSPHERE);
    if (this.phase === 'landing') this.landingFx(dt);
  }

  // ─── Efeitos ──────────────────────────────────────────────────────────
  /** Plasma nas bordas da tela e clarão de névoa no meio da entrada. */
  private entryFx() {
    const p = this.planet!;
    const t = this.t;
    const ss = THREE.MathUtils.smoothstep;
    const air = p.atmosfera !== null;
    const plasma = (air ? 1 : 0.35) * ss(t, 0.1, 1.2) * (1 - ss(t, 1.5, 2.6));
    const haze = t < SWAP_AT ? ss(t, 0.9, SWAP_AT) : 1 - ss(t, SWAP_AT + 0.1, ENTRY_TIME);
    const o = this.overlay.style;
    o.display = 'block';
    o.setProperty('--plasma', plasma.toFixed(3));
    o.setProperty('--haze', (haze * (air ? 0.95 : 0.8)).toFixed(3));
    o.setProperty('--haze-color', air ? `#${new THREE.Color(p.atmosfera!).lerp(new THREE.Color(0xffffff), 0.55).getHexString()}` : '#2a2c33');
    this.game.effects.shake = Math.max(this.game.effects.shake, 0.25 + plasma * 0.7);
  }

  private overlayOff() { this.overlay.style.display = 'none'; }

  /** Poeira subindo do chão nos últimos metros e tremor crescente. */
  private landingFx(dt: number) {
    const g = this.game;
    const alt = this.altitude;
    g.effects.shake = Math.max(g.effects.shake, 0.12 + (1 - alt / LAND_AT) * 0.3);
    for (const c of g.platform.cells.values()) if (c.type === 'propulsor') c.mesh.userData.thrust = 1;
    this.land.dustT -= dt;
    if (alt < 30 && this.land.dustT <= 0) { this.land.dustT = 0.09; this.dust(5, 1 - alt / 30); }
  }

  /** Nuvem de poeira em volta da plataforma, no chão. */
  private dust(count: number, power: number) {
    const g = this.game;
    const p = this.planet ?? g.surface.def;
    if (!p) return;
    const gp = g.platform.group.position;
    const r = (g.surface.pad?.r ?? 12) - 4;
    const color = new THREE.Color(p.chao[1]).lerp(new THREE.Color(p.neblina), 0.3).getHex();
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const x = gp.x + Math.cos(a) * r * (0.8 + Math.random() * 0.4), z = gp.z + Math.sin(a) * r * (0.8 + Math.random() * 0.4);
      g.effects.burst(new THREE.Vector3(x, g.surface.heightAt(x, z) + 0.6, z), color, 14, 3 + power * 4, 1.6 + power, 1.4 + power * 0.8);
    }
  }

  /**
   * Âncoras: dos cantos da plataforma saem cabos com arpões que cravam no chão,
   * um de cada vez (`animate`), e ficam lá até decolar.
   */
  private buildAnchors(animate: boolean) {
    const g = this.game;
    const P = g.platform;
    if (this.anchors) this.anchors.parent?.remove(this.anchors);
    const floor = [...P.cells.values()].filter((c) => c.type === 'estrutura' || c.type === 'rede');
    if (!floor.length) return;
    const minY = Math.min(...floor.map((c) => c.y));
    const base = floor.filter((c) => c.y === minY);
    const group = new THREE.Group();
    const dark = new THREE.MeshStandardMaterial({ color: 0x2a3038, metalness: 0.7, roughness: 0.35 });
    const orange = new THREE.MeshStandardMaterial({ color: 0xff8c1a, metalness: 0.3, roughness: 0.4 });
    const cableMat = new THREE.MeshStandardMaterial({ color: 0x9aa6b2, metalness: 0.8, roughness: 0.3 });
    const glow = new THREE.MeshStandardMaterial({ color: 0x331a00, emissive: 0xffa040, emissiveIntensity: 2.2 });
    const H = CELL / 2;
    const groundLocal = minY * CELL - H;
    // um arpão em cada canto (a placa mais longe naquela diagonal)
    const picks = new Map<string, { c: (typeof base)[number]; sx: number; sz: number }>();
    for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      let best = base[0];
      for (const c of base) if (c.x * sx + c.z * sz > best.x * sx + best.z * sz) best = c;
      picks.set(`${best.key}${sx}${sz}`, { c: best, sx, sz });
    }
    let i = 0;
    for (const { c, sx, sz } of picks.values()) {
      const top = new THREE.Vector3(c.x * CELL + sx * (H - 0.05), minY * CELL + H * 0.2, c.z * CELL + sz * (H - 0.05));
      const out = new THREE.Vector3(sx, 0, sz).normalize();
      const ground = top.clone().addScaledVector(out, 3.2);
      ground.y = groundLocal;
      const a = new THREE.Group();
      // trava no canto da placa
      const clamp = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 0.42), dark);
      clamp.position.copy(top);
      a.add(clamp);
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.1, 0.44), orange);
      stripe.position.copy(top).add(new THREE.Vector3(0, 0.1, 0));
      a.add(stripe);
      // cabo (cresce do canto até o chão)
      const dir = ground.clone().sub(top);
      const len = dir.length();
      const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 1, 6), cableMat);
      cable.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
      a.add(cable);
      // arpão cravado + anel brilhante no chão
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.7, 8), dark);
      spike.quaternion.copy(cable.quaternion);
      spike.rotateX(Math.PI);
      a.add(spike);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.05, 8, 20), glow);
      ring.rotation.x = Math.PI / 2;
      ring.position.copy(ground).add(new THREE.Vector3(0, 0.04, 0));
      a.add(ring);
      a.userData = { top, ground, dir, len, cable, spike, ring, delay: 0.35 + i * 0.22, hit: false };
      group.add(a);
      i++;
    }
    P.group.add(group);
    this.anchors = group;
    this.anchorT = animate ? 0 : 99;
    this.animateAnchors(0);
  }

  private animateAnchors(dt: number) {
    if (!this.anchors || this.anchorT < 0) return;
    this.anchorT += dt;
    const g = this.game;
    for (const a of this.anchors.children) {
      const u = a.userData as { top: THREE.Vector3; ground: THREE.Vector3; dir: THREE.Vector3; len: number; cable: THREE.Mesh; spike: THREE.Mesh; ring: THREE.Mesh; delay: number; hit: boolean };
      const k = THREE.MathUtils.clamp((this.anchorT - u.delay) / 0.22, 0, 1);
      const tip = u.top.clone().addScaledVector(u.dir, k);
      u.cable.visible = u.spike.visible = k > 0;
      u.cable.scale.set(1, Math.max(0.001, u.len * k), 1);
      u.cable.position.copy(u.top).lerp(tip, 0.5);
      u.spike.position.copy(tip);
      const since = this.anchorT - u.delay - 0.22;
      u.ring.visible = since >= 0;
      if (since >= 0) {
        u.ring.scale.setScalar(1 + Math.max(0, 0.6 - since) * 2);
        if (!u.hit) {
          u.hit = true;
          if (this.anchorT < 50) {
            const w = this.game.platform.group.localToWorld(u.ground.clone());
            g.effects.burst(w, 0xffb060, 26, 5, 0.6, 0.35, true);
            g.effects.shake = Math.max(g.effects.shake, 0.45);
          }
        }
      }
    }
    if (this.anchorT > 4 && this.anchorT < 50) this.anchorT = 99;
    if (this.anchorT >= 99) this.anchorT = -1;
  }
}
