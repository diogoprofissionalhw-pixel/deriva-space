import type { Game } from '../core/Game';
import type { Target } from '../world/targets';
import type { Meteor } from '../world/Meteors';
import { FRAGMENTS } from './fragments';
import { bus } from '../core/EventBus';
import { itemName } from '../resources/items';
import { MODULES } from '../platform/modules';
import { RECIPE_MAP } from './recipes';

const SCAN_TIME = 2.5;

/**
 * Scanner de Fragmentos: segure o clique sobre um destroço de nave para
 * escaneá-lo. Cada fragmento exige vários escaneamentos para revelar a
 * receita. Em meteoros, o scanner mostra a composição.
 */
export class ScannerTool {
  progress = 0;
  private current: Target | null = null;

  constructor(private game: Game) {
    bus.on('unlocked', ({ recipeId }) => {
      const nome = MODULES[recipeId as keyof typeof MODULES]?.nome ?? RECIPE_MAP[recipeId]?.nome ?? recipeId;
      game.hud.toast(`Nova planta desbloqueada: ${nome}`, 'good');
    });
  }

  handle(target: Target | null, holding: boolean, dt: number) {
    const g = this.game;
    if (!holding || !target) { this.progress = 0; this.current = null; return; }
    if (target !== this.current) { this.current = target; this.progress = 0; }
    g.tools.drawBeam(target.object.position, 0x5eead4, 0.4);
    this.progress += dt;
    const pct = Math.min(100, (this.progress / SCAN_TIME) * 100);
    g.hud.setHint(`Escaneando ${target.label}… ${pct.toFixed(0)}%`);
    if (this.progress < SCAN_TIME) return;
    this.progress = 0;
    this.current = null;
    if (g.net?.isGuest && target.id !== undefined && target.fragment) {
      g.net.act({ k: 'scan', id: target.id });
      g.effects.burst(target.object.position, 0x5eead4, 30, 3, 1, 0.4);
      return;
    }
    this.complete(target);
  }

  /** Efeito do escaneamento concluído (executado por quem hospeda o mundo). */
  complete(target: Target) {
    const g = this.game;
    if (g.creatures.scanned(target) || g.worms.scanned(target) || g.surface.relics.scanned(target)) return;
    if (target.fragment) {
      const f = FRAGMENTS[target.fragment];
      if (g.crafting.fragmentDone(f.id)) {
        g.hud.toast(`${f.nome}: já analisado. Destroço reciclado em sucata.`, 'info');
        g.inventory.add('sucata', 2);
      } else {
        const done = g.crafting.scan(f.id);
        const n = g.crafting.scanProgress[f.id];
        g.hud.toast(done ? `Fragmento completo: ${f.nome}` : `Fragmento escaneado: ${f.nome} (${n}/${f.scans})`, done ? 'good' : 'info');
      }
      target.dead = true;
      g.effects.burst(target.object.position, 0x5eead4, 30, 3, 1, 0.4);
    } else if ((target as Meteor).type) {
      const comp = Object.entries(target.loot).filter(([, v]) => v > 0).map(([k, v]) => `${v} ${itemName(k)}`).join(', ');
      g.hud.toast(`Composição: ${comp}`, 'info');
    } else {
      g.hud.toast(`${target.label}: nada de novo para aprender.`, 'info');
    }
  }
}
