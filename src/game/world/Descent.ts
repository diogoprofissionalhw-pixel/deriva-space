import * as THREE from 'three';
import { vesperPack } from '../resources/vesperPack';
import { alisiaPack, startAlisiaPack } from '../resources/alisiaPack';
import type { Game } from '../core/Game';
import { planetById, type PlanetDef } from './planets';
import { surfaceAltitude } from './Globe';
import { CELL } from '../platform/Platform';

/** Distância (m) do chão do globo em que a descida automática começa. */
export const ENTRY_ALT = 100;
/** Altura (m) do plano em que a plataforma voa no espaço (os planetas ficam logo abaixo). */
export const FLIGHT_Y = 0;
/** Altitude (m) que só serve para as cores do céu e da neblina. */
const AIR_TOP = 600;
/** Entrada: a nuvem cobre a tela inteira aos `COVER` s (troca escondida) e abre aos `CLEAR` s. */
const COVER = 1.1;
const CLEAR = 2.8;
/** Duração do pouso, da troca até tocar o chão (s). */
const LAND_TIME = 10;
/** Freio horizontal durante o pouso (1/s). */
const LAND_DECAY = 1.1;
/** Ao decolar (ou carregar um jogo salvo no meio da descida), a plataforma fica a esta distância do chão (m). */
const RETURN_ALT = 500;

export type DescentPhase = 'none' | 'entry' | 'landing';

/** Estado enviado ao convidado. */
export interface DescentNet {
  ph: DescentPhase;
  id: string;
  seed: number;
  /** Relevo desta descida [origem x, origem z, nível, ponto do mapa x, z], depois da troca. */
  pr: number[] | null;
  /** Ponto de pouso [x, z, nível], depois de escolhido. */
  pad: [number, number, number] | null;
  /** Onde a plataforma volta ao decolar. */
  sp: number[] | null;
}

/** Distância da plataforma até o chão do globo (com o relevo). */
export const spaceAltitude = surfaceAltitude;

/**
 * Ponto de volta ao espaço: no plano de voo, do lado em que a plataforma está,
 * a uns `RETURN_ALT` m do chão do globo.
 */
/** Semente de um planeta num jogo (a semente do mundo e o nome do planeta). */
export function planetSeed(world: number, id: string) {
  let h = Math.imul(world | 0, 0x9e3779b1);
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 0x01000193);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  // pequena, como as sementes de antes (os ruídos do relevo multiplicam por números grandes)
  return ((h ^ (h >>> 13)) >>> 0) % 999983 + 1;
}

/** Raio (m) do círculo do mapa do planeta percorrido ao descer por lados diferentes do globo. */
const MAP_RING = 2600;

/**
 * Ponto do mapa do planeta embaixo de `pos`: o lado do globo por onde a plataforma
 * desce vira um lugar do mapa (lados vizinhos dão lugares vizinhos, que se cruzam).
 */
export function mapPoint(p: PlanetDef, pos: THREE.Vector3): [number, number] {
  const a = Math.atan2(pos.z - p.pos.z, pos.x - p.pos.x);
  return [Math.round(Math.cos(a) * MAP_RING), Math.round(Math.sin(a) * MAP_RING)];
}

export function aboveAtmosphere(p: PlanetDef, pos: THREE.Vector3) {
  const dir = new THREE.Vector3(pos.x - p.pos.x, 0, pos.z - p.pos.z);
  if (dir.lengthSq() < 1) dir.set(1, 0, 0);
  dir.normalize();
  const dy = FLIGHT_Y - p.pos.y, want = p.raio + RETURN_ALT;
  const horiz = Math.sqrt(Math.max(0, want * want - dy * dy));
  return new THREE.Vector3(p.pos.x + dir.x * horiz, FLIGHT_Y, p.pos.z + dir.z * horiz);
}

let cloudTex: THREE.Texture | null = null;
/** Textura de nuvem: bolas macias sobrepostas. */
function cloudTexture() {
  if (cloudTex) return cloudTex;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  for (const [x, y, r] of [[64, 70, 40], [40, 74, 26], [88, 76, 28], [56, 52, 26], [78, 56, 22], [26, 82, 16], [104, 84, 16]]) {
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, 'rgba(255,255,255,0.55)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, 128, 128);
  }
  cloudTex = new THREE.CanvasTexture(c);
  cloudTex.colorSpace = THREE.SRGBColorSpace;
  return cloudTex;
}

/**
 * Descida num planeta, sem botão. No espaço o planeta é o globo redondo, com o
 * chão de verdade; a 100 m dele começa a animação: a plataforma mergulha, as
 * nuvens (ou a poeira, sem ar) cobrem a tela e, escondido atrás delas, o globo
 * vira o chão plano — na mesma altura em que a plataforma estava. A nuvem abre
 * e a plataforma pousa sozinha: freia, levanta poeira, toca o chão e crava âncoras.
 */
export class Descent {
  phase: DescentPhase = 'none';
  planet: PlanetDef | null = null;
  /** Onde a plataforma volta ao decolar (no espaço, perto do globo). */
  spacePos: THREE.Vector3 | null = null;
  /** Altitude atual (m) e velocidade de descida (m/s), para o HUD. */
  altitude = 0;
  sinkRate = 0;
  /** Tempo desde o começo da descida (nuvem) e desde o começo do pouso. */
  private fx = 0;
  private t = 0;
  private swapped = false;
  private seed = 1;
  /** Ponto do mapa do planeta embaixo da plataforma (depende do lado por onde ela desceu). */
  private anchor: [number, number] = [0, 0];
  /** Relevo desta descida (origem, nível e ponto do mapa), para o convidado. */
  private prep: { o: [number, number]; gy: number; a: [number, number] } | null = null;
  /** Velocidade ao chegar no planeta e deriva horizontal no pouso. */
  private approach = new THREE.Vector3();
  private drift = new THREE.Vector3();
  private land = { y0: 0, yEnd: 0, m0: 1, from: new THREE.Vector3(), v0: new THREE.Vector3(), dustT: 0 };
  private anchors: THREE.Group | null = null;
  private anchorT = -1;
  private clouds: THREE.Group | null = null;
  private overlay = document.createElement('div');

  constructor(private game: Game) {
    this.overlay.className = 'atm-entry';
    document.body.appendChild(this.overlay);
  }

  /** O globo já foi trocado pelo chão (pousando ou pousado). */
  get inAtmosphere() { return this.swapped || this.game.surface.active; }
  get busy() { return this.phase !== 'none'; }
  /** Ainda mergulhando no globo (antes da troca). */
  get covered() { return this.phase === 'entry'; }

  /** Sozinho ou hospedando: a plataforma chegou a 100 m do chão do globo. */
  enter(p: PlanetDef) {
    const g = this.game;
    const gp = g.platform.group.position;
    this.phase = 'entry';
    this.planet = p;
    this.fx = 0;
    this.t = 0;
    this.swapped = false;
    this.prep = null;
    // o planeta é o mesmo mundo o jogo inteiro (outro em cada jogo novo); o lugar
    // depende de por qual lado do globo a plataforma desceu
    this.seed = planetSeed(g.worldSeed, p.id);
    this.anchor = mapPoint(p, gp);
    this.spacePos = aboveAtmosphere(p, gp);
    this.approach.copy(g.nav.velocity);
    this.drift.copy(g.nav.velocity).setY(0);
    if (this.drift.length() > 8) this.drift.setLength(8);
    g.nav.velocity.set(0, 0, 0);
    g.nav.autopilot = null;
    g.nav.cruise = 0;
    g.nav.throttle = 0;
    g.nav.yawRate = 0;
    this.altitude = this.groundAlt();
    g.hud.banner(`Descida em ${p.nome}`, p.atmosfera === null ? 'Sem ar: os propulsores seguram a queda' : 'Atravessando as nuvens: segure firme');
  }

  /** Altura do ponto mais baixo da plataforma até o chão do globo. */
  private groundAlt() {
    const g = this.game;
    const gp = g.platform.group.position;
    return spaceAltitude(gp, this.planet!) - (gp.y - g.platform.lowestY());
  }

  update(dt: number) {
    if (this.phase === 'none') { this.animateAnchors(dt); return; }
    const g = this.game;
    this.fx += dt;
    for (const c of g.platform.cells.values()) if (c.type === 'propulsor') c.mesh.userData.thrust = 1;
    if (this.fx < CLEAR) this.entryFx(); else this.overlayOff();
    if (this.phase === 'entry') {
      this.plunge(dt);
      if (this.fx >= COVER) {
        if (this.pronto()) this.swap();
        else if (alisiaPack.falhou) this.desiste();
        else this.fx = COVER; // a nuvem segura a tela até o mundo chegar
      }
      return;
    }
    // pouso automático
    this.t += dt;
    const L = this.land;
    const s = Math.min(1, this.t / LAND_TIME);
    const h = (s * s * s - 2 * s * s + s) * L.m0 + (-2 * s * s * s + 3 * s * s);
    const gp = g.platform.group.position;
    const k = (1 - Math.exp(-LAND_DECAY * Math.min(this.t, LAND_TIME))) / LAND_DECAY;
    const target = L.from.clone().addScaledVector(L.v0, k);
    target.y = L.y0 + (L.yEnd - L.y0) * h;
    g.nav.moveTo(target, 0);
    this.altitude = Math.max(0, g.platform.lowestY() - g.surface.heightAt(gp.x, gp.z));
    g.surface.setAir(1 - this.altitude / AIR_TOP);
    this.sinkRate = this.t < LAND_TIME ? ((L.y0 - L.yEnd) * this.dh(s)) / LAND_TIME : 0;
    this.landingFx(dt);
    if (s >= 1) this.touchdown();
  }

  /** O mundo de Alísia é baixado: já chegou? (os outros são feitos na hora) Escreve o andamento na nuvem. */
  private pronto() {
    if (this.planet?.id !== 'alisia' || alisiaPack.pronto) { this.overlay.textContent = ''; return true; }
    if (!alisiaPack.falhou) void startAlisiaPack();
    this.overlay.textContent = `Atravessando as nuvens de Alísia… ${Math.round(alisiaPack.progresso * 100)}%`;
    return false;
  }

  /** O mundo não baixou (sem internet?): a plataforma sobe de volta. */
  private desiste() {
    const g = this.game, sp = this.spacePos;
    this.reset();
    if (sp) g.nav.moveTo(sp, 0);
    g.nav.velocity.set(0, 0, 0);
    g.hud.toast('Não deu para pousar em Alísia: o mundo não carregou. Confira a internet e tente de novo.', 'bad', 8000);
  }

  /** Derivada da curva de pouso (para a velocidade no HUD). */
  private dh(s: number) { return (3 * s * s - 4 * s + 1) * this.land.m0 + (-6 * s * s + 6 * s); }

  /** Antes da troca: a plataforma continua indo para o chão do globo, freando, sem encostar nele. */
  private plunge(dt: number) {
    const g = this.game;
    const p = this.planet!;
    const gp = g.platform.group.position;
    this.approach.multiplyScalar(Math.exp(-2.5 * dt));
    const inward = p.pos.clone().sub(gp).normalize();
    const move = this.approach.clone();
    const vin = move.dot(inward);
    if (vin < 8) move.addScaledVector(inward, 8 - vin);
    const next = gp.clone().addScaledVector(move, dt);
    const alt = spaceAltitude(next, p);
    if (alt < 30) next.addScaledVector(inward, alt - 30);
    g.nav.moveTo(next, 0);
    this.altitude = this.groundAlt();
    this.sinkRate = Math.max(0, move.dot(inward));
  }

  /**
   * Com a tela coberta: some o globo e o espaço e o chão plano aparece embaixo,
   * na mesma altura em que estava o chão do globo. O pouso começa dali.
   */
  private swap() {
    const g = this.game;
    const p = this.planet!;
    const gp = g.platform.group.position;
    const alt = Math.max(20, this.groundAlt());
    g.enterAtmosphere();
    g.surface.prepare(p, this.seed, g.platform.lowestY() - alt, gp, true, this.anchor, false);
    this.prep = { o: [gp.x, gp.z], gy: g.surface.level, a: this.anchor };
    this.swapped = true;
    this.buildClouds();
    this.startLanding();
  }

  /** Escolhe o ponto de pouso (onde a plataforma vai parar) e aplaina o chão ali. */
  private startLanding() {
    const g = this.game;
    const gp = g.platform.group.position;
    const v0 = this.drift.clone();
    const pad = gp.clone().addScaledVector(v0, (1 - Math.exp(-LAND_DECAY * LAND_TIME)) / LAND_DECAY);
    // nivela na altura do próprio ponto: a altitude continua a mesma de antes da troca
    const level = g.surface.settle(pad.x, pad.z, g.surface.baseHeight(pad.x, pad.z));
    g.surface.warm();
    const y0 = gp.y;
    const yEnd = gp.y + (level + 0.02 - g.platform.lowestY());
    const drop = Math.max(1, y0 - yEnd);
    this.land = { y0, yEnd, m0: THREE.MathUtils.clamp((this.sinkRate * LAND_TIME) / drop, 0, 2.6), from: gp.clone(), v0, dustT: 0 };
    g.nav.velocity.set(0, 0, 0);
    this.phase = 'landing';
    this.t = 0;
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
    this.buildClouds();
    this.overlayOff();
  }

  /** Decolou: volta ao estado do espaço. */
  reset() {
    this.phase = 'none';
    this.swapped = false;
    this.prep = null;
    this.overlayOff();
    if (this.anchors) { this.anchors.parent?.remove(this.anchors); this.anchors = null; }
    this.removeClouds();
  }

  // ─── Convidado ────────────────────────────────────────────────────────
  netState(): DescentNet | null {
    const s = this.game.surface;
    if (this.phase === 'none' && !s.active) return null;
    return {
      ph: this.phase, id: this.planet?.id ?? s.planet?.id ?? '', seed: this.seed,
      pr: this.prep ? [this.prep.o[0], this.prep.o[1], this.prep.gy, this.prep.a[0], this.prep.a[1]] : null,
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
      this.fx = first || s.ph !== 'entry' ? COVER : 0;
      this.swapped = false;
    }
    this.phase = s.ph;
    this.seed = s.seed;
    if (s.pr) this.prep = { o: [s.pr[0], s.pr[1]], gy: s.pr[2], a: [s.pr[3] ?? 0, s.pr[4] ?? 0] };
    if (!this.swapped && this.prep && this.fx >= COVER) this.guestSwap();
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
    if (!s || !this.planet || !this.pronto()) return;
    this.game.enterAtmosphere();
    this.game.surface.prepare(this.planet, this.seed, s.gy, new THREE.Vector3(s.o[0], 0, s.o[1]), false, s.a);
    this.swapped = true;
    this.buildClouds();
  }

  guestUpdate(dt: number) {
    if (this.phase === 'none') { this.animateAnchors(dt); return; }
    const g = this.game;
    this.fx += dt;
    if (!this.swapped && this.prep && this.fx >= COVER) this.guestSwap();
    if (this.fx < CLEAR || !this.swapped) this.entryFx(); else this.overlayOff();
    if (!this.swapped) { if (this.planet) this.altitude = this.groundAlt(); return; }
    const gp = g.platform.group.position;
    this.altitude = Math.max(0, g.platform.lowestY() - g.surface.heightAt(gp.x, gp.z));
    g.surface.setAir(1 - this.altitude / AIR_TOP);
    if (this.phase === 'landing') this.landingFx(dt);
  }

  // ─── Efeitos ──────────────────────────────────────────────────────────
  /**
   * Plasma nas bordas e nuvem cobrindo a tela: fica totalmente opaca antes da
   * troca do globo pelo chão (ninguém vê a troca) e depois abre devagar.
   */
  private entryFx() {
    const p = this.planet!;
    // enquanto a troca não acontece, a nuvem fica fechada
    const t = this.swapped ? this.fx : Math.min(this.fx, COVER);
    const ss = THREE.MathUtils.smoothstep;
    const air = p.atmosfera !== null;
    const plasma = (air ? 1 : 0.55) * ss(t, 0.05, 0.6) * (1 - ss(t, COVER + 0.1, COVER + 1.0));
    const haze = this.swapped ? 1 - ss(t, COVER + 0.35, CLEAR) : ss(t, 0.15, COVER - 0.05);
    const o = this.overlay.style;
    o.display = 'block';
    o.setProperty('--plasma', plasma.toFixed(3));
    o.setProperty('--haze', haze.toFixed(3));
    o.setProperty('--haze-color', air ? `#${new THREE.Color(p.atmosfera!).lerp(new THREE.Color(0xffffff), 0.55).getHexString()}` : '#34363d');
    this.game.effects.shake = Math.max(this.game.effects.shake, 0.3 + plasma * 0.8);
  }

  private overlayOff() { this.overlay.style.display = 'none'; this.overlay.textContent = ''; }

  /**
   * Nuvens (só em planeta com ar) no céu, acima da plataforma: ela acabou de
   * atravessá-las e elas ficam lá depois do pouso.
   */
  private buildClouds() {
    this.removeClouds();
    const g = this.game;
    const p = this.planet ?? g.surface.def;
    // Hydra fica sem nuvens: o céu de aurora é limpo (pedido do plano Hydra 2.0)
    // nem Cinza (o céu nublado dela já tem as nuvens, que andam com o vento)
    // nem Vesper com o céu do pacote do Blender (as nuvens cinza destoavam do céu pintado)
    if (!p || p.atmosfera === null || p.id === 'hydra' || p.id === 'cinza' || p.id === 'alisia' || (p.id === 'vesper' && vesperPack.sky)) return;
    const gp = g.platform.group.position;
    const base = g.surface.baseHeight(gp.x, gp.z);
    const color = new THREE.Color(p.neblina).lerp(new THREE.Color(0xffffff), 0.6);
    const group = new THREE.Group();
    let s = this.seed;
    const R = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    for (let i = 0; i < 46; i++) {
      const mat = new THREE.SpriteMaterial({ map: cloudTexture(), color, transparent: true, opacity: 0.35 + R() * 0.35, depthWrite: false });
      const c = new THREE.Sprite(mat);
      const a = R() * Math.PI * 2, r = 30 + R() * 520;
      const size = 70 + R() * 130;
      c.position.set(gp.x + Math.cos(a) * r, base + 130 + R() * 190, gp.z + Math.sin(a) * r);
      c.scale.set(size, size * 0.55, 1);
      group.add(c);
    }
    g.scene.add(group);
    this.clouds = group;
  }

  private removeClouds() {
    if (!this.clouds) return;
    this.clouds.parent?.remove(this.clouds);
    this.clouds.traverse((o) => { const m = (o as THREE.Sprite).material as THREE.Material | undefined; m?.dispose(); });
    this.clouds = null;
  }

  /** Poeira subindo do chão nos últimos metros e tremor crescente. */
  private landingFx(dt: number) {
    const g = this.game;
    const alt = this.altitude;
    g.effects.shake = Math.max(g.effects.shake, 0.12 + Math.max(0, 1 - alt / ENTRY_ALT) * 0.3);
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
    const floor = [...P.cells.values()].filter((c) => c.type === 'estrutura' || c.type === 'rede' || c.type === 'fosso');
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
