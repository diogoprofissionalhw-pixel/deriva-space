import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Game } from '../core/Game';
import type { Surface } from './Surface';
import type { PlanetDef } from './planets';
import type { SurfaceSound } from './SurfaceSound';
import { glowTexture } from './Space';
import { config } from '../core/Settings';

/**
 * Presenças que só quem está no planeta vê (cada jogador tem as suas):
 * - o Vigia: uma silhueta alta parada na beira da névoa, olhando. Some quando
 *   você encara ou chega perto; se ninguém olha, chega um pouco mais perto.
 * - o Colosso: um andarilho de três pernas, enorme, que contorna o horizonte
 *   devagar. Cada passo faz o chão tremer.
 */
const COLOSSUS_R = 1250;
/** Escala do colosso (corpo, pernas e passadas). */
const S = 2.8;
const COLOSSUS_H = 190 * S;
const GAIT = 9;

function cyl(r0: number, r1: number, len: number, seg = 6) {
  const g = new THREE.CylinderGeometry(r1, r0, len, seg);
  g.translate(0, len / 2, 0);
  return g;
}

/** Peça de comprimento 1 (no eixo y), esticada entre dois pontos a cada quadro. */
function bone(mat: THREE.Material, r0: number, r1: number) {
  const m = new THREE.Mesh(cyl(r0, r1, 1, 7), mat);
  m.frustumCulled = false;
  return m;
}
const UP = new THREE.Vector3(0, 1, 0);
function stretch(m: THREE.Object3D, a: THREE.Vector3, b: THREE.Vector3) {
  const d = b.clone().sub(a);
  const len = d.length();
  m.position.copy(a);
  m.quaternion.setFromUnitVectors(UP, d.divideScalar(Math.max(1e-6, len)));
  m.scale.set(S, len, S);
}

interface Leg { hip: THREE.Vector3; foot: THREE.Vector3; from: THREE.Vector3; to: THREE.Vector3; swinging: boolean; thigh: THREE.Mesh; shin: THREE.Mesh }

export class Stalkers {
  private planet: PlanetDef | null = null;
  // Vigia
  private watcher: THREE.Group;
  private watcherMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true });
  private eyeMat = new THREE.SpriteMaterial({ map: glowTexture('#e8f0ff'), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  private state: 'gone' | 'standing' | 'fading' = 'gone';
  private timer = 0;
  private life = 0;
  private stare = 0;
  private unseen = 0;
  // Colosso
  /** Colosso (corpo) e as pernas, em coordenadas do mundo. */
  private colRoot = new THREE.Group();
  private colossus = new THREE.Group();
  /** Iluminado pelo sol do planeta (sem névoa: de tão grande, aparece por cima dela). */
  private colMat = new THREE.MeshLambertMaterial({ color: 0x1b1e26, flatShading: true, fog: false });
  private lights: THREE.Sprite[] = [];
  private legs: Leg[] = [];
  private theta = 0;
  private gait = 0;
  private time = 0;

  constructor(private game: Game, private surface: Surface, private sound: SurfaceSound) {
    this.watcher = this.buildWatcher();
    this.buildColossus();
  }

  start(p: PlanetDef) {
    this.planet = p;
    this.state = 'gone';
    this.watcher.visible = false;
    this.timer = 22 + Math.random() * 20;
    this.game.scene.add(this.watcher, this.colRoot);
    this.theta = Math.random() * Math.PI * 2;
    this.placeColossus();
    this.sound.start(p.id);
  }

  stop() {
    this.planet = null;
    this.game.scene.remove(this.watcher, this.colRoot);
    this.sound.stop();
  }

  // ─── Vigia ─────────────────────────────────────────────────────────
  private buildWatcher(): THREE.Group {
    const g = new THREE.Group();
    const parts: THREE.BufferGeometry[] = [];
    const put = (geo: THREE.BufferGeometry, x: number, y: number, z: number, rx = 0, rz = 0) => {
      geo.rotateX(rx); geo.rotateZ(rz); geo.translate(x, y, z);
      parts.push(geo.index ? geo.toNonIndexed() : geo);
    };
    // pernas compridas demais, tronco fino inclinado, braços até os joelhos, cabeça pequena e torta
    put(cyl(0.13, 0.07, 3.9), -0.32, 0, 0, 0, 0.04);
    put(cyl(0.13, 0.07, 3.9), 0.32, 0, 0, 0, -0.04);
    put(cyl(0.2, 0.38, 2.5), 0, 3.75, 0.05, 0.12);
    put(cyl(0.07, 0.05, 3.7), -0.62, 2.45, 0.15, -0.05, -0.08);
    put(cyl(0.07, 0.05, 3.7), 0.62, 2.45, 0.15, -0.05, 0.08);
    const head = new THREE.SphereGeometry(0.3, 8, 6);
    head.scale(1, 1.75, 1.1);
    put(head, 0.06, 6.75, 0.32, 0.25, 0.18);
    for (const p of parts) for (const k of Object.keys(p.attributes)) if (k !== 'position') p.deleteAttribute(k);
    const body = new THREE.Mesh(mergeGeometries(parts)!, this.watcherMat);
    g.add(body);
    for (const x of [-0.1, 0.2]) {
      const e = new THREE.Sprite(this.eyeMat);
      e.position.set(x, 6.85, 0.62);
      e.scale.setScalar(0.55);
      g.add(e);
    }
    g.scale.setScalar(1.45);
    g.visible = false;
    return g;
  }

  private spawnWatcher() {
    const g = this.game, s = this.surface, cam = g.camera.position;
    const fwd = g.player.forward;
    const fa = Math.atan2(fwd.x, fwd.z);
    const storm = g.weather.k > 0.5;
    for (let tries = 0; tries < 24; tries++) {
      // quase sempre fora da vista (do lado ou atrás); às vezes lá na frente, na beira da névoa
      const ahead = Math.random() < 0.3;
      const a = ahead ? fa + (Math.random() - 0.5) * 0.9 : fa + (Math.random() < 0.5 ? -1 : 1) * (1.0 + Math.random() * 1.6);
      const d = storm ? 48 + Math.random() * 20 : ahead ? 95 + Math.random() * 30 : 68 + Math.random() * 42;
      const x = cam.x + Math.sin(a) * d, z = cam.z + Math.cos(a) * d;
      const cs = s.caveAt(x, z);
      if (cs && cs.m > 0.001) continue;
      const y = s.topAt(x, z) - 0.2;
      if (!this.inSight(cam, x, y + 7, z)) continue;
      this.watcher.position.set(x, y, z);
      this.watcher.rotation.set(0, Math.atan2(cam.x - x, cam.z - z), 0);
      this.watcher.visible = true;
      this.watcherMat.opacity = 1;
      this.eyeMat.opacity = 1;
      this.state = 'standing';
      this.life = 0;
      this.stare = 0;
      this.unseen = 0;
      return;
    }
    this.timer = 5;
  }

  /** Nenhum morro no caminho entre a câmera e o ponto (para o vigia aparecer de verdade). */
  private inSight(cam: THREE.Vector3, x: number, y: number, z: number) {
    const s = this.surface;
    for (let i = 1; i < 12; i++) {
      const t = i / 12;
      const px = cam.x + (x - cam.x) * t, pz = cam.z + (z - cam.z) * t;
      if (s.topAt(px, pz) > cam.y + (y - cam.y) * t) return false;
    }
    return true;
  }

  private updateWatcher(dt: number) {
    const g = this.game, s = this.surface;
    const cam = g.camera.position;
    if (this.state === 'gone') {
      if (s.active && !s.insideCave(g.player.position)) this.timer -= dt * (g.weather.k > 0.5 ? 1.8 : 1);
      if (this.timer <= 0) this.spawnWatcher();
      return;
    }
    const w = this.watcher;
    if (this.state === 'fading') {
      this.watcherMat.opacity = Math.max(0, this.watcherMat.opacity - dt * 3.2);
      this.eyeMat.opacity = this.watcherMat.opacity;
      w.scale.y = 1.45 * (0.85 + 0.15 * this.watcherMat.opacity);
      if (this.watcherMat.opacity <= 0) {
        w.visible = false;
        w.scale.y = 1.45;
        this.state = 'gone';
        this.timer = 35 + Math.random() * 55;
      }
      return;
    }
    this.life += dt;
    const head = w.position.clone().setY(w.position.y + 8);
    const to = head.sub(cam);
    const dist = to.length();
    const angle = to.angleTo(g.player.forward);
    w.rotation.y = Math.atan2(cam.x - w.position.x, cam.z - w.position.z);
    w.rotation.z = Math.sin(this.life * 0.7) * 0.03;
    // encarou: some (com um susto no som); perto demais: some também
    if (angle < 0.12 + 3 / Math.max(10, dist)) this.stare += dt; else this.stare = Math.max(0, this.stare - dt * 0.5);
    if (this.stare > 0.5 || dist < 40 || s.insideCave(g.player.position)) {
      this.vanish(dist);
      return;
    }
    // ninguém olhando por um tempo: ele chega mais perto
    if (angle > 1.25) this.unseen += dt; else this.unseen = 0;
    if (this.unseen > 13) {
      const k = Math.max(46 / dist, 0.68);
      const x = cam.x + (w.position.x - cam.x) * k, z = cam.z + (w.position.z - cam.z) * k;
      const cs = s.caveAt(x, z);
      if (!cs || cs.m < 0.001) w.position.set(x, s.topAt(x, z) - 0.2, z);
      this.unseen = 0;
    }
    if (this.life > 55) { this.state = 'fading'; }
  }

  private vanish(dist: number) {
    const g = this.game;
    this.state = 'fading';
    this.sound.sting(0.35 + 0.65 * (1 - THREE.MathUtils.smoothstep(dist, 40, 150)));
    if (!g.eco.flags.has('vigia')) {
      g.eco.flags.add('vigia');
      setTimeout(() => g.eco.push('ECO', `${g.eco.playerName}... você viu aquilo? Os sensores não registraram nada. Nada mesmo. Fique perto da plataforma.`, g.eco.glitch + 0.15, '#00e5ff'), 1400);
    }
  }

  // ─── Colosso ───────────────────────────────────────────────────────
  private buildColossus() {
    const c = this.colossus;
    const body = new THREE.Mesh(new THREE.DodecahedronGeometry(1, 1), this.colMat);
    body.scale.set(26, 12, 22);
    body.name = 'body';
    c.add(body);
    // tentáculos pendurados e a "cabeça" na frente
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const t = new THREE.Mesh(cyl(1.4, 0.3, 70, 5), this.colMat);
      t.rotation.x = Math.PI;
      t.position.set(Math.cos(a) * 9, -6, Math.sin(a) * 8);
      t.name = `tent${i}`;
      c.add(t);
    }
    const headM = new THREE.Mesh(new THREE.DodecahedronGeometry(1, 0), this.colMat);
    headM.scale.set(8, 6, 10);
    headM.position.set(0, -4, 24);
    c.add(headM);
    const tex = glowTexture('#ff3020');
    for (const p of [[-5, -3, 31], [5, -3, 31], [0, 9, 4]]) {
      const l = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
      l.position.set(p[0], p[1], p[2]);
      l.scale.setScalar(14);
      c.add(l);
      this.lights.push(l);
    }
    c.traverse((o) => { o.frustumCulled = false; });
    c.scale.setScalar(S);
    this.colRoot.add(c);
    for (let i = 0; i < 3; i++) {
      const thigh = bone(this.colMat, 3.2, 2.2), shin = bone(this.colMat, 2.2, 0.8);
      this.colRoot.add(thigh, shin);
      this.legs.push({ hip: new THREE.Vector3(), foot: new THREE.Vector3(), from: new THREE.Vector3(), to: new THREE.Vector3(), swinging: false, thigh, shin });
    }
  }

  /** Centro do colosso no chão (circula o ponto de pouso). */
  private colossusXZ(theta: number) {
    const pad = this.surface.pad;
    const cx = pad?.x ?? 0, cz = pad?.z ?? 0;
    return new THREE.Vector3(cx + Math.cos(theta) * COLOSSUS_R, 0, cz + Math.sin(theta) * COLOSSUS_R);
  }

  private footTarget(i: number, theta: number, ahead: number) {
    const s = this.surface;
    const c = this.colossusXZ(theta + ahead);
    const dir = new THREE.Vector3(-Math.sin(theta), 0, Math.cos(theta));
    const a = Math.atan2(dir.x, dir.z) + (i / 3) * Math.PI * 2;
    const f = c.add(new THREE.Vector3(Math.sin(a) * 95 * S, 0, Math.cos(a) * 95 * S));
    f.y = s.heightAt(f.x, f.z) - 1;
    return f;
  }

  /** Pés plantados em volta do ponto atual (ao chegar no planeta). */
  private placeColossus() {
    this.gait = 0.3;
    this.legs.forEach((l, i) => {
      l.foot.copy(this.footTarget(i, this.theta, 0));
      l.from.copy(l.foot); l.to.copy(l.foot); l.swinging = false;
    });
  }

  private updateColossus(dt: number) {
    const s = this.surface;
    const speed = 4.5 * S / COLOSSUS_R;
    this.theta += speed * dt;
    this.gait += dt / GAIT;
    const c = this.colossusXZ(this.theta);
    const y = s.heightAt(c.x, c.z) + COLOSSUS_H + Math.sin(this.time * 0.25) * 5;
    this.colossus.position.set(c.x, y, c.z);
    this.colossus.rotation.y = Math.atan2(-Math.sin(this.theta), Math.cos(this.theta));
    this.colossus.rotation.z = Math.sin(this.gait * Math.PI * 2) * 0.03;
    for (let i = 0; i < 5; i++) { const t = this.colossus.getObjectByName(`tent${i}`); if (t) t.rotation.z = Math.sin(this.time * 0.4 + i) * 0.08; }
    const blink = Math.sin(this.time * 2.2) > 0.6 ? 1 : 0.15;
    for (const l of this.lights) (l.material as THREE.SpriteMaterial).opacity = blink;
    // pernas: uma de cada vez sai do chão e vai para frente; ao pisar, o chão treme
    const phase = this.gait % 1;
    this.legs.forEach((l, i) => {
      const u = (phase - i / 3 + 1) % 1, swing = u < 0.28;
      if (swing && !l.swinging) { l.from.copy(l.foot); l.to.copy(this.footTarget(i, this.theta, (40 * S) / COLOSSUS_R)); }
      if (swing) {
        const k = u / 0.28, e = k * k * (3 - 2 * k);
        l.foot.lerpVectors(l.from, l.to, e);
        l.foot.y += Math.sin(k * Math.PI) * 30 * S;
      } else if (l.swinging) {
        l.foot.copy(l.to);
        this.footstep(l.foot);
      }
      l.swinging = swing;
      const a = this.colossus.rotation.y + (i / 3) * Math.PI * 2;
      l.hip.set(c.x + Math.sin(a) * 16 * S, y - 2 * S, c.z + Math.cos(a) * 16 * S);
      const out = new THREE.Vector3(Math.sin(a), 0, Math.cos(a));
      const knee = l.hip.clone().lerp(l.foot, 0.42).addScaledVector(out, 45 * S).add(new THREE.Vector3(0, 55 * S, 0));
      stretch(l.thigh, l.hip, knee);
      stretch(l.shin, knee, l.foot);
    });
  }

  private footstep(foot: THREE.Vector3) {
    const g = this.game;
    const d = foot.distanceTo(g.camera.position);
    const vol = 1 - THREE.MathUtils.smoothstep(d, 400, 2600);
    if (vol <= 0) return;
    // no ar o som demora a chegar; na lua sem ar, só o tremor pelo chão (rápido)
    const delay = this.planet?.atmosfera === null ? d / 2400 : d / 340;
    this.sound.boom(vol, delay);
    if (config.shake) setTimeout(() => { g.effects.shake = Math.max(g.effects.shake, 0.22 * vol); }, delay * 1000);
  }

  update(dt: number) {
    if (!this.planet || !this.surface.active) return;
    this.time += dt;
    this.updateWatcher(dt);
    this.updateColossus(dt);
    this.sound.update(dt);
  }
}
