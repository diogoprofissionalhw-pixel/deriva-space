import { Menu, closeLabel } from './Menu';
import type { Game } from '../core/Game';
import { destinations } from '../platform/Navigation';
import { PLANETS } from '../world/planets';
import { REGIONS } from '../world/regions';

/** Mapa estelar [M no leme]: destinos, distância, tempo estimado e rota automática. */
export class StarMap extends Menu {
  constructor(private game: Game) {
    super(game.input, 'starmap');
    window.addEventListener('keydown', (e) => { if (this.open && e.code === 'KeyM') { e.preventDefault(); this.close(); } });
  }

  render() {
    const g = this.game;
    const nav = g.nav;
    const here = g.platform.group.position;
    const cruise = nav.routeSpeed();
    const fmtT = (s: number) => (s > 3600 ? '> 1 h' : `${Math.floor(s / 60)} min ${Math.round(s % 60)} s`);

    // mapa visto de cima
    const pts = [...PLANETS.map((p) => p.pos), ...REGIONS.map((r) => r.center), here];
    const minX = Math.min(...pts.map((p) => p.x)) - 1500, maxX = Math.max(...pts.map((p) => p.x)) + 1500;
    const minZ = Math.min(...pts.map((p) => p.z)) - 1500, maxZ = Math.max(...pts.map((p) => p.z)) + 1500;
    const W = 360, H = 360;
    const sx = (x: number) => ((x - minX) / (maxX - minX)) * W;
    const sz = (z: number) => ((z - minZ) / (maxZ - minZ)) * H;
    const regions = REGIONS.map((r) => `<circle cx="${sx(r.center.x)}" cy="${sz(r.center.z)}" r="${(r.radius / (maxX - minX)) * W}" fill="${r.cor}" opacity="0.12"/><text x="${sx(r.center.x)}" y="${sz(r.center.z) + 3}" fill="${r.cor}" font-size="9" text-anchor="middle" opacity="0.8">${r.nome}</text>`).join('');
    const planets = PLANETS.map((p) => `<circle cx="${sx(p.pos.x)}" cy="${sz(p.pos.z)}" r="${4 + p.raio / 400}" fill="${p.cores[1]}" stroke="${p.cores[2]}"/><text x="${sx(p.pos.x)}" y="${sz(p.pos.z) - 10}" fill="#fff" font-size="11" text-anchor="middle">${p.nome}</text>`).join('');
    const route = nav.autopilot ? `<line x1="${sx(here.x)}" y1="${sz(here.z)}" x2="${sx(nav.autopilot.pos.x)}" y2="${sz(nav.autopilot.pos.z)}" stroke="#6fe3ff" stroke-dasharray="4 4"/>` : '';
    const svg = `<svg viewBox="0 0 ${W} ${H}" class="smap">${regions}${route}${planets}<circle cx="${sx(here.x)}" cy="${sz(here.z)}" r="5" fill="#ffd23f"/><text x="${sx(here.x) + 8}" y="${sz(here.z) + 4}" fill="#ffd23f" font-size="10">você</text></svg>`;

    const list = destinations().map((d) => {
      const dist = Math.hypot(d.pos.x - here.x, d.pos.z - here.z);
      const on = nav.autopilot?.id === d.id;
      const planet = PLANETS.find((p) => p.id === d.id);
      return `<div class="dest ${on ? 'on' : ''}">
        <div><b>${d.nome}</b><small>${planet ? `${planet.tipo} · gravidade ${(planet.gravidade / 9.8).toFixed(1)} g · ${planet.consumoO2 === 0 ? 'ar respirável' : 'sem ar respirável'}` : 'região do Cinturão'}</small></div>
        <span>${(dist / 1000).toFixed(1)} km · ${fmtT(dist / cruise)}</span>
        <button data-id="${d.id}">${on ? 'Em rota' : 'Traçar rota'}</button>
      </div>`;
    }).join('');
    this.el.innerHTML = `<div class="menu-head"><span class="title">Mapa estelar</span><span class="muted">${nav.thrusters()} propulsor(es) ligado(s)${g.platform.poweredCount('motor_ion') ? ' + motor de ionização' : ''} · cruzeiro ${cruise.toFixed(0)} m/s</span>
      ${nav.autopilot ? '<button class="cancel">Cancelar rota</button>' : ''}<button class="close">${closeLabel('M')}</button></div>
      <div class="menu-body"><div class="smap-wrap">${svg}</div><div class="dests">${list}</div></div>`;
    this.el.querySelector('.close')!.addEventListener('click', () => this.close());
    this.el.querySelector('.cancel')?.addEventListener('click', () => { nav.setAutopilot(null); this.render(); });
    this.el.querySelectorAll('.dest button').forEach((b) => b.addEventListener('click', () => {
      const d = destinations().find((x) => x.id === (b as HTMLElement).dataset.id)!;
      nav.setAutopilot(d);
      this.close();
    }));
  }
}
