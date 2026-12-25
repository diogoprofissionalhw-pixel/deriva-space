import * as THREE from 'three';
import type { Game } from '../../core/Game';
import type { Target, TargetSource } from '../targets';
import { config } from '../../core/Settings';
import { alisiaPack } from '../../resources/alisiaPack';
import { alisiaItem } from '../../resources/alisiaModels';
import { criaTita, CLIPES, ESTADOS, type EventoTita, type TitaModelo } from './titaModelo';

/**
 * O Titã de Alísia no jogo: um morro que dorme (com grama, pedra e cachoeiras do lugar).
 * Só a explosão de uma bomba de pedra o acorda; acordado, bombas, lâminas e laser tiram
 * vida (nos olhos vale o dobro). Quem hospeda decide os ataques; o convidado segue o clipe
 * e recebe os golpes na própria tela. Vencido, vira morro de vez (marco `tita:alisia`).
 */
export const FLAG_TITA = 'tita:alisia';
const NOME = 'Titã de Alísia';
const VIDA = 4200;
const PREMIO: Record<string, number> = { nucleo_ion: 3, fragmento_anel: 1, supercondutor: 3, nucleo: 6, cristal: 8 };
/** Bomba: velocidade, gravidade, alcance da explosão e dano no titã. */
const BOMBA = { v: 46, sobe: 5, g: 14, raio: 6, dano: 200, espera: 0.45, max: 8 };

interface Bomba { o: THREE.Object3D; v: THREE.Vector3; vida: number }
type Parte = Target & { tita: true; parte: 'corpo' | 'olho' };

export class AlisiaTita implements TargetSource {
  modelo: TitaModelo | null = null;
  /** Perigo para a trilha (0..1). */
  threat = 0;
  private partes: Parte[] = [];
  private bombas: Bomba[] = [];
  private barra: HTMLElement | null = null;
  private dicas = new Set<string>();
  private esperaT = 0;
  private tv = new THREE.Vector3();
  private tq = new THREE.Vector3();
  private premiado = false;

  constructor(private game: Game) {}

  targets(): Target[] { return this.modelo?.acordado ? this.partes : []; }
  has(t: Target | null | undefined): t is Parte { return !!t && (t as Partial<Parte>).tita === true; }

  clear() {
    this.modelo?.grupo.removeFromParent();
    this.modelo?.dispose();
    this.modelo = null;
    this.partes = [];
    for (const b of this.bombas) b.o.removeFromParent();
    this.bombas = [];
    this.threat = 0;
    this.premiado = false;
    this.barra?.classList.remove('on');
  }

  /** Pousou em Alísia: o titã dorme no lugar dele (ou jaz, se já foi vencido). */
  populate() {
    this.clear();
    const g = this.game, w = g.surface.alisia;
    if (!w || !alisiaPack.tita || !alisiaPack.dados) return;
    const T = alisiaPack.dados.tita;
    const outros = g.net && !g.net.isGuest ? g.net.peers.size : 0;
    const m = (this.modelo = criaTita(alisiaPack.tita, {
      mundo: w.cena,
      lugar: { pos: new THREE.Vector3(T.pos[0], T.pos[2], -T.pos[1]).add(w.off), giro: T.giro, escala: T.escala },
      piso: (x, z) => w.chao(x, z, w.off.y + 60),
      evento: (e) => this.evento(e),
      vidaMax: Math.round(VIDA * (1 + 0.6 * outros)),
    }));
    g.scene.add(m.grupo);
    this.partes = (['corpo', 'olho', 'olho'] as const).map((parte, i) => ({
      object: new THREE.Object3D(), velocity: new THREE.Vector3(), radius: parte === 'corpo' ? 1.2 : 2.4, label: NOME, hookable: false, hooked: false,
      loot: {}, dead: false, id: 7100 + i, creature: true, tita: true as const, parte,
    }));
    if (g.eco.flags.has(FLAG_TITA)) { m.jaMorto(); this.premiado = true; }
  }

  resolveSphere(pos: THREE.Vector3, r: number, vel: THREE.Vector3) { return this.modelo?.resolveSphere(pos, r, vel) ?? -Infinity; }

  // ─── Dano ───────────────────────────────────────────────────────────
  /** Arma do jogador deste computador. */
  arma(t: Target, dano: number) {
    const g = this.game, p = t.object.position;
    if (g.net?.isGuest) g.net.act({ k: 'thit', p: [p.x, p.y, p.z], dmg: dano });
    else this.modelo?.impacto(p, 3, dano, false);
    if (dano > 8) g.effects.burst(p, 0xffa060, 14, 5, 0.5, 0.3);
  }

  /** Golpe de um convidado (quem hospeda confere). */
  golpeDe(p: THREE.Vector3, dano: number) { this.modelo?.impacto(p, 3, dano, false); }

  /** Arremessa uma bomba; devolve false se ainda está recarregando. */
  arremessa(de: THREE.Vector3, dir: THREE.Vector3) {
    const g = this.game, o = alisiaItem('bomba')!;
    if (this.bombas.length >= BOMBA.max) this.bombas.shift()!.o.removeFromParent();
    o.position.copy(de);
    g.scene.add(o);
    this.bombas.push({ o, v: dir.clone().multiplyScalar(BOMBA.v).add(this.tv.set(0, BOMBA.sobe, 0)), vida: 8 });
    this.esperaT = BOMBA.espera;
  }
  get recarregando() { return this.esperaT > 0; }

  private voa(dt: number) {
    const g = this.game;
    this.esperaT = Math.max(0, this.esperaT - dt);
    this.bombas = this.bombas.filter((b) => {
      b.vida -= dt;
      b.v.y -= BOMBA.g * dt;
      const passo = b.v.length() * dt, n = Math.max(1, Math.ceil(passo / 0.45));
      let bate = b.vida <= 0;
      for (let i = 0; i < n && !bate; i++) {
        b.o.position.addScaledVector(b.v, dt / n);
        this.tq.copy(b.o.position);
        bate = !!this.modelo?.toca(b.o.position, 0.6) || g.player.collider.resolveSphere(this.tq, 0.3, this.tv.copy(b.v)) > -Infinity;
      }
      b.o.rotation.x += dt * 9;
      b.o.rotation.z += dt * 5;
      if (!bate) return true;
      b.o.removeFromParent();
      if (b.vida > 0) this.explode(b.o.position);
      return false;
    });
  }

  /** Explosão de uma bomba deste jogador. */
  private explode(p: THREE.Vector3) {
    const g = this.game;
    this.clarao(p);
    if (g.net) g.net.boom([p.x, p.y, p.z]);
    if (!g.net?.isGuest) this.impacto(p);
    const d = g.player.position.distanceTo(p);
    if (d < BOMBA.raio) g.hurtPlayer(Math.round(28 * (1 - d / BOMBA.raio)), 'Bomba de pedra');
  }

  /** Quem hospeda: a explosão vale para o titã, os bichos e os minérios presos. */
  impacto(p: THREE.Vector3) {
    const g = this.game;
    this.modelo?.impacto(p, BOMBA.raio, BOMBA.dano, true);
    if (g.surface.active) {
      for (const c of g.creatures.targets()) if (c.object.position.distanceTo(p) < BOMBA.raio) g.creatures.hitById(c.id!, 60, p, 'me');
      g.surface.blast(p, 3.2);
      g.worms.noiseAt(p.x, p.z, 1.6, 0.8);
    }
  }

  clarao(p: THREE.Vector3) {
    const g = this.game, d = g.camera.position.distanceTo(p);
    g.effects.burst(p, 0xffb060, 50, 13, 0.8, 0.7, true);
    g.effects.burst(p, 0x4affe0, 24, 8, 0.7, 0.4);
    g.effects.burst(p, 0x7a756c, 36, 6, 1.6, 1.1);
    g.effects.shake = Math.max(g.effects.shake, 1.1 * Math.max(0, 1 - d / 70));
    g.surface.relics.sound.boom(Math.max(0.05, 1 - d / 160), 0);
  }

  // ─── Eventos do modelo ──────────────────────────────────────────────
  private evento(e: EventoTita) {
    const g = this.game, eu = g.player.position, d = Math.hypot(eu.x - e.pos.x, eu.z - e.pos.z), som = g.surface.relics.sound;
    switch (e.tipo) {
      case 'acorda':
        g.hud.banner('O morro acordou', 'Titã de Alísia: fuja das marcas no chão e jogue bombas nos olhos');
        som.roar(1, true);
        break;
      case 'rugido': som.roar(Math.max(0.25, 1 - d / 400), true); if (d < e.raio) g.effects.shake = Math.max(g.effects.shake, 1.2); break;
      case 'dorme': if (d < 400) g.hud.toast('O titã perdeu você de vista e voltou a dormir', 'info', 5000); break;
      case 'tremor': g.effects.shake = Math.max(g.effects.shake, e.forca * Math.max(0, 1 - d / 260)); break;
      case 'golpe': {
        if (g.survival.health <= 0 || d > e.raio || eu.y - 1.6 > e.pos.y + (e.altura ?? 7) || eu.y < e.pos.y - 8) break;
        this.tv.set(eu.x - e.pos.x, 0, eu.z - e.pos.z);
        if (e.arco && e.frente && this.tv.lengthSq() > 1 && this.tv.angleTo(e.frente) > e.arco) break;
        if (this.tv.lengthSq() < 0.01) this.tv.set(0, 0, 1);
        this.tv.normalize().multiplyScalar(e.forca).setY(Math.min(9, 3 + e.forca * 0.3));
        g.player.velocity.copy(this.tv);
        g.player.grounded = false;
        g.hurtPlayer(e.dano, NOME);
        break;
      }
      case 'morre': this.morreu(); break;
    }
  }

  private morreu() {
    const g = this.game;
    g.eco.flags.add(FLAG_TITA);
    g.surface.relics.sound.roar(0.9, true, true);
    g.hud.banner('Titã vencido', 'Ele deitou e virou montanha de vez');
    if (this.premiado) return;
    this.premiado = true;
    if (g.net?.isGuest) return; // quem hospeda manda o prêmio de cada um
    const da = () => { for (const [id, n] of Object.entries(PREMIO)) g.inventory.add(id, n, true); };
    da();
    g.net?.eachGuest(da, 'Prêmio do titã: 3 núcleos de íon, 3 supercondutores, 1 fragmento do anel e cristais', 'good');
    g.hud.toast('Prêmio do titã: 3 núcleos de íon, 3 supercondutores, 1 fragmento do anel e cristais', 'good', 9000);
  }

  // ─── Quadro a quadro ────────────────────────────────────────────────
  private presa(): THREE.Vector3 | null {
    const g = this.game, m = this.modelo!, c = m.lugar.pos;
    let best: THREE.Vector3 | null = g.survival.health > 0 ? g.player.position : null, bd = best ? best.distanceToSquared(c) : Infinity;
    for (const [, p] of g.net?.peerPositions() ?? []) { const d = p.distanceToSquared(c); if (d < bd) { bd = d; best = p; } }
    return best;
  }

  update(dt: number) {
    this.voa(dt);
    const m = this.modelo, g = this.game;
    if (!m) return;
    // o marco do jogo salvo chega depois de o chão ser montado
    if (!this.premiado && m.estado === 'dormindo' && g.eco.flags.has(FLAG_TITA)) { m.jaMorto(); this.premiado = true; }
    const guest = !!g.net?.isGuest, eu = g.player.position, d = Math.hypot(eu.x - m.lugar.pos.x, eu.z - m.lugar.pos.z);
    // longe e dormindo: nem anima (o esqueleto dele é o mais pesado do mapa)
    m.grupo.visible = d < (config.quality === 'baixa' ? 420 : 900);
    if (!(m.estado === 'dormindo' && d > 260) && !(m.estado === 'morto' && d > 60)) m.update(dt, guest ? eu : this.presa(), !guest);
    g.surface.relics.sound.quake(m.tremor * Math.max(0, 1 - d / 260) * 1.4);
    if (m.tremor > 0.01 && d < 260) g.effects.shake = Math.max(g.effects.shake, m.tremor * (1 - d / 260));
    if (m.estado === 'dormindo' && d < 78 && !this.dicas.has('dorme')) {
      this.dicas.add('dorme');
      g.hud.toast('Esse morro… está respirando. Só uma explosão acordaria o que dorme aqui. (Bomba de pedra: Bancada de Expedição)', 'warn', 9000);
    }
    const luta = m.acordado || m.estado === 'acordando' || m.estado === 'voltando';
    this.threat = luta && d < 220 ? 1 : 0;
    if (m.acordado) {
      const [corpo, o0, o1] = this.partes, cam = g.camera;
      cam.getWorldDirection(this.tv);
      const t = m.raio(cam.position, this.tv, 60);
      // o corpo é o ponto da pele na mira; sem mira nele, longe de tudo
      corpo.object.position.copy(cam.position).addScaledVector(this.tv, t ?? -500);
      m.olho(0, o0.object.position);
      m.olho(1, o1.object.position);
      for (const p of this.partes) p.label = `${NOME} · ${p.parte === 'olho' ? 'olho (dano em dobro)' : `${Math.ceil(m.vida)}/${m.vidaMax}`}`;
    }
    this.poeBarra(luta && d < 260, m);
  }

  private poeBarra(on: boolean, m: TitaModelo) {
    if (on && !this.barra) {
      const el = document.createElement('div');
      el.className = 'boss-bar';
      el.innerHTML = `<b>${NOME.toUpperCase()}</b><div class="bb"><i></i></div><small></small>`;
      this.game.hud.root.appendChild(el);
      this.barra = el;
    }
    const b = this.barra;
    if (!b) return;
    b.classList.toggle('on', on);
    if (!on) return;
    const k = m.vida / m.vidaMax, st = m.estado === 'acordando' ? 'acordando' : m.estado === 'voltando' ? 'voltando a dormir' : k < 0.4 ? 'FÚRIA' : '';
    (b.querySelector('i') as HTMLElement).style.width = `${k * 100}%`;
    const s = b.querySelector('small') as HTMLElement;
    if (s.textContent !== st) { s.textContent = st; b.classList.toggle('rage', st === 'FÚRIA'); }
  }

  // ─── Rede ───────────────────────────────────────────────────────────
  snapshot(): number[] | null {
    if (!this.modelo) return null;
    const [e, n, t, v, g] = this.modelo.rede;
    return [ESTADOS.indexOf(e), CLIPES.indexOf(n), +t.toFixed(2), Math.ceil(v), +g.toFixed(3)];
  }
  mirror(r: unknown) {
    if (!this.modelo || !Array.isArray(r)) return;
    const e = ESTADOS[r[0]], n = CLIPES[r[1]];
    if (e && n) this.modelo.segue(e, n, +r[2], +r[3], +r[4]);
  }
}
