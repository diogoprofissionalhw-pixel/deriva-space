import * as THREE from 'three';
import type { Game } from '../core/Game';
import { bus } from '../core/EventBus';
import { rand } from '../core/util';

type Phase = 'calm' | 'warning' | 'shower';

/**
 * Eventos do Cinturão. A chuva de meteoros é prevista pelo radar com
 * antecedência e vem de uma direção conhecida.
 */
export class EventSystem {
  phase: Phase = 'calm';
  /** Segundos até a próxima mudança de fase. */
  /** Chuvas quase nunca acontecem: a primeira entre 45 e 60 min (aviso 1 min antes). */
  timer = rand(2700, 3600);
  showerDir = new THREE.Vector3(1, 0, 0);
  showersSurvived = 0;
  private spawnAcc = 0;

  constructor(private game: Game) {}

  update(dt: number) {
    const g = this.game;
    if (g.surface.active) return; // sem chuva de meteoros em solo
    this.timer -= dt;
    switch (this.phase) {
      case 'calm':
        g.radar.showerIn = null;
        g.radar.showerActive = false;
        if (this.timer <= 60) {
          this.phase = 'warning';
          this.showerDir = new THREE.Vector3(rand(-1, 1), rand(-0.25, 0.25), rand(-1, 1)).normalize();
          bus.emit('showerWarning', { seconds: 60 });
          bus.emit('toast', { text: 'Radar: chuva de meteoros prevista em 60 s', tone: 'warn' });
        }
        break;
      case 'warning':
        g.radar.showerIn = this.timer;
        g.radar.showerDir = this.showerDir;
        if (this.timer <= 0) {
          this.phase = 'shower';
          this.timer = 40;
          bus.emit('showerStart', {});
          bus.emit('toast', { text: 'CHUVA DE METEOROS!', tone: 'bad' });
        }
        break;
      case 'shower':
        g.radar.showerIn = null;
        g.radar.showerActive = true;
        this.spawnAcc += dt;
        // meteoros em sequência vindos da direção prevista
        const every = this.showersSurvived === 0 ? 1.5 : 1.1;
        while (this.spawnAcc > every) {
          this.spawnAcc -= every;
          const m = g.meteors.spawn(undefined, false);
          const center = g.platform.group.position;
          const from = this.showerDir.clone().add(new THREE.Vector3(rand(-0.25, 0.25), rand(-0.15, 0.15), rand(-0.25, 0.25))).normalize();
          m.object.position.copy(center).addScaledVector(from, rand(90, 110));
          const aim = center.clone().add(Math.random() < (this.showersSurvived === 0 ? 0.07 : 0.1) ? new THREE.Vector3(rand(-2, 2), rand(-1, 1), rand(-2, 2)) : g.meteors.missOffset(25, 10));
          m.velocity.copy(aim.sub(m.object.position).normalize().multiplyScalar(m.velocity.length()));
        }
        if (this.timer <= 0) {
          this.phase = 'calm';
          this.timer = rand(3600, 5400); // as seguintes a cada 60–90 min
          this.showersSurvived++;
          bus.emit('showerEnd', {});
          bus.emit('toast', { text: 'A chuva de meteoros passou', tone: 'good' });
        }
        break;
    }
  }
}
