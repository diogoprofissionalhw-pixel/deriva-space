import * as THREE from 'three';
import type { Game } from '../core/Game';
import type { Surface } from './Surface';
import type { PlanetDef } from './planets';
import type { SurfaceSound } from './SurfaceSound';
import { glowTexture } from './Space';
import { config } from '../core/Settings';

/**
 * O Colosso (só em Cinza; cada jogador vê o seu): um andarilho de três pernas,
 * enorme, que contorna o horizonte devagar. Cada passo faz o chão tremer.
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
  /** O colosso anda neste planeta? (só em Cinza) */
  private walking = false;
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
    this.buildColossus();
  }

  start(p: PlanetDef) {
    this.planet = p;
    this.walking = p.id === 'cinza';
    if (this.walking) {
      this.game.scene.add(this.colRoot);
      this.theta = Math.random() * Math.PI * 2;
      this.placeColossus();
    }
    this.sound.start(p.id);
  }

  stop() {
    this.planet = null;
    this.walking = false;
    this.game.scene.remove(this.colRoot);
    this.sound.stop();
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
    if (this.walking) this.updateColossus(dt);
    this.sound.update(dt);
  }
}
