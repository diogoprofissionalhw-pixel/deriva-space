import { Menu } from './Menu';
import type { Game } from '../core/Game';
import { ITEMS } from '../resources/items';
import { FRAGMENTS } from '../crafting/fragments';
import { LOGS } from '../story/logs';
import { itemIcon } from './icons';

/** Inventário [Tab] em grade (estilo Raft) + estado da plataforma, plantas e gravações. */
export class InventoryUI extends Menu {
  private tab: 'itens' | 'plataforma' | 'diario' = 'itens';

  constructor(private game: Game) { super(game.input, 'inventory'); }

  render() {
    const g = this.game;
    const s = g.survival;
    const entries = Object.entries(g.inventory.items).filter(([, n]) => n >= 1);
    const cells = [...entries.map(([id, n]) => {
      const tool = ITEMS[id]?.categoria === 'ferramenta';
      return `<div class="islot" title="${ITEMS[id]?.nome ?? id} — ${ITEMS[id]?.descricao ?? ''}"><img src="${itemIcon(id)}">${tool ? '' : `<span>${Math.floor(n)}</span>`}<small>${ITEMS[id]?.nome ?? id}</small></div>`;
    }), ...Array.from({ length: Math.max(0, 30 - entries.length) }, () => '<div class="islot empty"></div>')].join('');
    const net = s.energyIn - s.energyOut;
    const bar = (label: string, v: number, max: number, color: string, txt: string) =>
      `<div class="pbar"><div class="pl"><span>${label}</span><span>${txt}</span></div><div class="vt"><div style="width:${Math.min(100, (v / Math.max(1, max)) * 100)}%;background:${color}"></div></div></div>`;
    const plat = `
      ${bar('Energia', s.energy, s.energyCap, '#ffd23f', `${s.energy.toFixed(0)}/${s.energyCap} (${net >= 0 ? '+' : ''}${net.toFixed(1)}/s)`)}
      ${bar('Tanque de O₂', s.oxygen, s.oxygenCap, '#38bdf8', `${s.oxygen.toFixed(0)}/${s.oxygenCap}`)}
      ${bar('Estoque de comida', s.food, s.foodCap, '#b8ff5e', `${s.food.toFixed(0)}/${s.foodCap}`)}
      ${bar('Suporte de vida da cápsula', s.capsuleHealth, 1, '#ff9f43', `${Math.round(s.capsuleHealth * 100)}%`)}
      <div class="muted" style="margin-top:8px">Região: <b>${g.nav.region.nome}</b> · ${g.platform.cells.size} peças · ${g.platform.count('propulsor')} propulsor(es)</div>`;
    const frags = Object.values(FRAGMENTS).map((f) => {
      const p = g.crafting.scanProgress[f.id] ?? 0;
      return `<div class="frag ${p >= f.scans ? 'done' : ''}">${p > 0 ? f.nome : '???'}<span>${Math.min(p, f.scans)}/${f.scans}</span></div>`;
    }).join('');
    const logs = LOGS.filter((l) => g.eco.logsFound.includes(l.id)).map((l) => `<div class="log"><b>${l.autor}</b><br>${l.texto}</div>`).join('') || '<div class="muted">Procure gravadores de voz na sucata.</div>';
    const tabs = (['itens', 'plataforma', 'diario'] as const).map((t) => `<button class="tabb ${this.tab === t ? 'on' : ''}" data-t="${t}">${t === 'itens' ? 'Itens' : t === 'plataforma' ? 'Plataforma' : 'Diário'}</button>`).join('');
    this.el.innerHTML = `<div class="menu-head"><span class="title">${g.look?.name ?? "Kael Voss"}</span>${tabs}<button class="close">Fechar [Tab]</button></div>
      <div class="menu-body">${this.tab === 'itens' ? `<div class="igrid">${cells}</div>`
        : this.tab === 'plataforma' ? `<div class="ipanel">${plat}</div>`
        : `<div class="ipanel two"><div><div class="label">Plantas (scanner)</div>${frags}</div><div><div class="label">Gravações (${g.eco.logsFound.length}/${LOGS.length})</div>${logs}</div></div>`}</div>`;
    this.el.querySelector('.close')!.addEventListener('click', () => this.close());
    this.el.querySelectorAll('.tabb').forEach((b) => b.addEventListener('click', () => { this.tab = (b as HTMLElement).dataset.t as typeof this.tab; this.render(); }));
  }
}
