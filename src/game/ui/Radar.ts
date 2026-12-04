import type { Game } from '../core/Game';
import type * as THREE from 'three';
import { METEOR_INFO } from '../world/Meteors';

/**
 * Radar de proximidade (visão de cima, girado com a direção do olhar).
 * Mostra trajetórias previstas dos meteoros — vermelhas se em rota de
 * colisão com a plataforma — e a contagem da próxima chuva prevista.
 */
export class Radar {
  canvas = document.createElement('canvas');
  private ctx: CanvasRenderingContext2D;
  range = 130;
  /** Segundos até a chuva prevista (null = nenhuma). */
  showerIn: number | null = null;
  showerActive = false;
  /** Direção de onde vem a chuva (mundo). */
  showerDir: THREE.Vector3 | null = null;

  constructor(private game: Game) {
    this.canvas.width = this.canvas.height = 220;
    this.canvas.className = 'radar';
    document.body.appendChild(this.canvas);
    this.ctx = this.canvas.getContext('2d')!;
  }

  update() {
    const g = this.game;
    const c = this.ctx;
    const S = 220, R = 100, cx = S / 2, cy = S / 2 + 4;
    c.clearRect(0, 0, S, S);
    c.save();
    c.beginPath(); c.arc(cx, cy, R, 0, Math.PI * 2);
    c.fillStyle = 'rgba(2,10,20,0.78)'; c.fill();
    c.strokeStyle = 'rgba(0,229,255,0.5)'; c.lineWidth = 1.5; c.stroke();
    c.clip();
    c.strokeStyle = 'rgba(0,229,255,0.15)';
    for (const r of [R / 3, (2 * R) / 3]) { c.beginPath(); c.arc(cx, cy, r, 0, Math.PI * 2); c.stroke(); }
    // varredura
    const sweep = (g.time * 1.5) % (Math.PI * 2);
    const grad = c.createConicGradient?.(sweep - Math.PI / 2, cx, cy);
    if (grad) { grad.addColorStop(0, 'rgba(0,229,255,0.25)'); grad.addColorStop(0.08, 'rgba(0,229,255,0)'); grad.addColorStop(1, 'rgba(0,229,255,0)'); c.fillStyle = grad; c.fillRect(0, 0, S, S); }

    const scale = R / this.range;
    const center = g.player.position;
    const yaw = g.player.yaw;
    const cos = Math.cos(yaw), sin = Math.sin(yaw);
    // mundo (x,z) → radar, com "frente" para cima
    const map = (x: number, z: number) => {
      const dx = x - center.x, dz = z - center.z;
      const rx = dx * cos - dz * sin;
      const rz = dx * sin + dz * cos;
      return [cx + rx * scale, cy + rz * scale];
    };

    // plataforma
    const pc = g.platform.group.position;
    const [px, py] = map(pc.x, pc.z);
    c.fillStyle = 'rgba(0,229,255,0.8)';
    c.fillRect(px - 4, py - 4, 8, 8);

    // sucata
    c.fillStyle = 'rgba(160,175,190,0.6)';
    for (const d of (g.surface.active ? g.surface.targets() : g.debris.pieces) as { object: { position: { x: number; z: number } }; fragment?: string; cave?: boolean }[]) {
      // o que está dentro das cavernas não aparece (elas ficam escondidas)
      if (d.cave) continue;
      const [x, y] = map(d.object.position.x, d.object.position.z);
      c.fillRect(x - 1, y - 1, d.fragment ? 4 : 2, d.fragment ? 4 : 2);
    }

    const threats = g.meteors.list.filter((m) => m.threat);
    if (threats.length) {
      const soon = Math.min(...threats.map((m) => m.impactIn));
      c.fillStyle = '#ff3b5c';
      c.fillText(`⚠ ${threats.length} em colisão · ${soon.toFixed(0)}s`, 8, S - 6);
    }
    if (this.showerActive) { c.fillStyle = '#ff3b5c'; c.fillText('CHUVA DE METEOROS!', 8, 26); }
    else if (this.showerIn !== null) { c.fillStyle = '#ffb020'; c.fillText(`Chuva em ${Math.ceil(this.showerIn)}s`, 8, 26); }
  }
}
