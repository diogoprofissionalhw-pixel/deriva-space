import { Menu, closeLabel } from './Menu';
import type { Game } from '../core/Game';
import { STATION_NAME, RECIPE_MAP, type StationId, type Recipe } from '../crafting/recipes';
import { itemName } from '../resources/items';
import { bus } from '../core/EventBus';
import { itemIcon } from './icons';

/** Interface de bancada estilo Subnautica: receitas, custos, tempo e fila. */
export class CraftUI extends Menu {
  station: StationId = 'basico';
  private selected: string | null = null;

  constructor(private game: Game) {
    super(game.input, 'craft');
    bus.on('crafted', () => { if (this.open) this.render(); });
    setInterval(() => { if (this.open) this.renderQueue(); }, 200);
  }

  openStation(s: StationId) {
    this.station = s;
    this.selected = null;
    this.show();
  }

  private costHtml(r: Recipe, n = 1) {
    const inv = this.game.inventory;
    return Object.entries(r.custo).map(([k, v]) => {
      const ok = inv.has(k, v * n);
      return `<span class="cost ${ok ? '' : 'missing'}"><img src="${itemIcon(k)}">${itemName(k)} ${Math.floor(inv.count(k))}/${v * n}</span>`;
    }).join('');
  }

  render() {
    const c = this.game.crafting;
    const recipes = c.recipesFor(this.station);
    if (!this.selected || !recipes.some((r) => r.id === this.selected)) this.selected = recipes.find((r) => !c.blocker(r))?.id ?? recipes[0]?.id ?? null;
    const sel = this.selected ? RECIPE_MAP[this.selected] : null;
    const working = c.canWork(this.station);
    this.el.innerHTML = `
      <div class="menu-head"><span class="title">${STATION_NAME[this.station]}</span>${working ? '' : '<span class="warn-tag">SEM ENERGIA</span>'}<button class="close">${closeLabel('E')}</button></div>
      <div class="menu-body">
        <div class="list">${recipes.map((r) => {
          const locked = !c.isUnlocked(r);
          const b = c.blocker(r);
          return `<div class="recipe ${r.id === this.selected ? 'sel' : ''} ${locked ? 'locked' : b ? 'cant' : 'can'}" data-id="${r.id}">
            <img src="${itemIcon(Object.keys(r.produz)[0])}">${locked ? '🔒 ???' : r.nome}</div>`;
        }).join('')}</div>
        <div class="detail">${sel ? this.detailHtml(sel) : ''}</div>
      </div>
      <div class="queue"></div>`;
    this.el.querySelector('.close')!.addEventListener('click', () => this.close());
    this.el.querySelectorAll('.recipe').forEach((el) => el.addEventListener('click', () => { this.selected = (el as HTMLElement).dataset.id!; this.render(); }));
    this.el.querySelectorAll('[data-make]').forEach((el) => el.addEventListener('click', () => {
      const n = Number((el as HTMLElement).dataset.make);
      if (this.game.crafting.enqueue(this.selected!, n)) this.render();
    }));
    this.renderQueue();
  }

  private detailHtml(r: Recipe) {
    const c = this.game.crafting;
    if (!c.isUnlocked(r)) return `<div class="muted">Receita desconhecida.<br>Use o Scanner em destroços de naves para descobri-la.</div>`;
    const b = c.blocker(r);
    const t = (r.tempo / c.speed).toFixed(0);
    const out = Object.entries(r.produz).map(([k, v]) => `${v}× ${itemName(k)}`).join(', ');
    return `<img class="big-icon" src="${itemIcon(Object.keys(r.produz)[0])}"><h3>${r.nome}</h3><p>${r.descricao}</p>
      <div class="label">Custo</div><div class="costs">${this.costHtml(r)}</div>
      <div class="label">Produz</div><div>${out} · ⏱ ${t}s</div>
      <div class="actions"><button data-make="1" ${b ? 'disabled' : ''}>Fabricar</button>${r.unica ? '' : `<button data-make="5" ${c.blocker(r, 5) ? 'disabled' : ''}>×5</button>`}</div>
      ${b ? `<div class="reason">${b}</div>` : ''}`;
  }

  private renderQueue() {
    const q = this.game.crafting.queues[this.station];
    const el = this.el.querySelector('.queue');
    if (!el) return;
    const c = this.game.crafting;
    // em grupo cada um recebe o que pediu: os pedidos dos outros mostram o nome e não se cancelam daqui
    const esc = (t: string) => t.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);
    el.innerHTML = q.length === 0 ? '<span class="muted">Fila vazia</span>' : q.map((j, i) => {
      const r = RECIPE_MAP[j.recipeId];
      const pct = Math.min(100, (j.progress / r.tempo) * 100);
      const mine = c.isMine(j);
      const owner = mine ? '' : esc(j.who ?? this.game.net?.hostName ?? '');
      return `<div class="job${mine ? ' mine' : ' other'}" data-i="${i}" title="${mine ? 'Clique para cancelar' : `Pedido de ${owner}`}">${r.nome}${owner ? ` <small>· ${owner}</small>` : ''}<div class="bar"><div style="width:${pct}%"></div></div></div>`;
    }).join('');
    el.querySelectorAll('.job.mine').forEach((j) => j.addEventListener('click', () => { c.cancel(this.station, Number((j as HTMLElement).dataset.i)); this.render(); }));
  }
}
