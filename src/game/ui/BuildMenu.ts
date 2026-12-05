import { Menu } from './Menu';
import { TOUCH } from '../core/device';
import type { Game } from '../core/Game';
import { BUILD_ORDER, MODULES, type ModuleId } from '../platform/modules';
import { itemIcon, moduleThumb } from './icons';
import { WIRE_COST } from '../platform/Wires';

/** Menu de construção (martelo): cartões com miniatura 3D, custo e efeito. */
export class BuildMenu extends Menu {
  constructor(private game: Game, private onPick: (id: ModuleId | 'fio') => void) {
    super(game.input, 'buildmenu');
    window.addEventListener('keydown', (e) => { if (this.open && e.code === 'KeyQ') { e.preventDefault(); this.close(); } });
  }

  render() {
    const g = this.game;
    const inv = g.inventory;
    const cards = BUILD_ORDER.map((id) => {
      const d = MODULES[id];
      const unlocked = g.crafting.moduleUnlocked(id);
      const afford = inv.canAfford(d.custo);
      const sel = !g.build.wireMode && g.build.selected === id;
      const fx = [id === 'bau' ? 'guarda 20 pilhas' : id === 'fosso' ? 'guarda 200 de sedimento · alavanca no espaço' : '', d.energia ? `⚡${d.energia > 0 ? '+' : ''}${d.energia}` : '', d.oxigenio ? `O₂ +${d.oxigenio}` : '', d.comida ? `comida +${d.comida}` : ''].filter(Boolean).join(' · ');
      const cost = Object.entries(d.custo).map(([k, v]) => `<span class="${inv.has(k, v) ? '' : 'miss'}"><img src="${itemIcon(k)}">${v}</span>`).join('');
      return `<button class="bcard ${sel ? 'sel' : ''} ${unlocked ? '' : 'locked'} ${afford ? '' : 'poor'}" data-id="${id}" ${unlocked ? '' : 'disabled'} title="${d.descricao}">
        <img class="thumb" src="${moduleThumb(id)}">
        <b>${unlocked ? d.nome : '???'}</b>
        <small>${unlocked ? fx || '&nbsp;' : 'escaneie destroços'}</small>
        <div class="bcost">${unlocked ? cost : ''}</div>
      </button>`;
    }).join('');
    const wireCost = Object.entries(WIRE_COST).map(([k, v]) => `<span class="${inv.has(k, v) ? '' : 'miss'}"><img src="${itemIcon(k)}">${v}</span>`).join('');
    const wire = `<button class="bcard wire ${g.build.wireMode ? 'sel' : ''} ${inv.canAfford(WIRE_COST) ? '' : 'poor'}" data-id="fio" title="Caminho da energia: painel/gerador → cápsula (a energia fica limpa e é guardada) → máquinas. Clique num módulo e depois noutro para ligar (até 3 placas de distância).">
        <img class="thumb" src="${itemIcon('fio')}">
        <b>Fio de energia</b>
        <small>leva ⚡ entre módulos</small>
        <div class="bcost">${wireCost}</div>
      </button>`;
    this.el.innerHTML = `<div class="menu-head"><span class="title">Construção</span><span class="muted">Escolha uma peça${TOUCH ? '' : ' · Q para fechar'}</span><button class="close">Fechar</button></div>
      <div class="bgrid">${wire}${cards}</div>`;
    this.el.querySelector('.close')!.addEventListener('click', () => this.close());
    this.el.querySelectorAll('.bcard').forEach((b) => b.addEventListener('click', () => {
      this.onPick((b as HTMLElement).dataset.id as ModuleId | 'fio');
      this.close();
    }));
  }
}
