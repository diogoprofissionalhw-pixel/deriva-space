import { Menu, closeLabel } from './Menu';
import type { Game } from '../core/Game';
import type { Cell } from '../platform/Platform';
import { ITEMS, itemName } from '../resources/items';
import { itemIcon } from './icons';
import { bus } from '../core/EventBus';
import { applyChestOp, emptyChest, encodeChest, storable, usedSlots, CHEST_SLOTS, CHEST_STACK, type ChestOp } from '../platform/Chest';
import { TOUCH } from '../core/device';

/**
 * Janela do mini baú espacial: em cima os 20 espaços do baú (duas linhas como a
 * barra de itens), embaixo a mochila. Clique move a pilha inteira; botão direito, uma unidade.
 */
export class ChestUI extends Menu {
  private cell: Cell | null = null;
  private timer = 0;
  private sig = '';

  constructor(private game: Game) {
    super(game.input, 'chest');
    this.el.addEventListener('contextmenu', (e) => e.preventDefault());
    this.el.addEventListener('mousedown', (e) => this.onClick(e));
  }

  openFor(cell: Cell) {
    this.cell = cell;
    cell.chest ??= emptyChest();
    this.show();
    // o convidado vê as mudanças quando quem hospeda responde; o baú também pode sumir
    clearInterval(this.timer);
    this.timer = window.setInterval(() => {
      if (!this.open) { clearInterval(this.timer); return; }
      const c = this.cell;
      if (!c || this.game.platform.cells.get(c.key) !== c) {
        const now = c && this.game.platform.cells.get(c.key);
        if (now?.type === 'bau') this.cell = now;
        else { this.close(); return; }
      }
      if (this.signature() !== this.sig) this.render();
    }, 200);
  }

  close(relock = true) {
    clearInterval(this.timer);
    super.close(relock);
  }

  private signature() {
    const inv = this.game.inventory.items;
    return encodeChest(this.cell?.chest) + '|' + Object.entries(inv).map(([k, v]) => `${k}:${Math.floor(v)}`).join(',');
  }

  render() {
    const c = this.cell;
    if (!c) return;
    const chest = (c.chest ??= emptyChest());
    this.sig = this.signature();
    const slot = (html: string, attrs: string, title = '') => `<div class="cslot${html ? '' : ' empty'}" ${attrs}${title ? ` title="${title}"` : ''}>${html}</div>`;
    const chestCells = chest.map((s, i) => (s
      ? slot(`<img src="${itemIcon(s.id)}"><span>${s.n}</span>`, `data-slot="${i}"`, `${itemName(s.id)} — ${s.n}/${CHEST_STACK}`)
      : slot('', ''))).join('');
    // na mesma ordem dos espaços do inventário [Tab]
    const inv = this.game.inventory;
    const bag = inv.layout().filter((id): id is string => !!id && inv.count(id) >= 1 && storable(id)).map((id) => [id, inv.count(id)] as const);
    const bagCells = bag.map(([id, n]) => slot(`<img src="${itemIcon(id)}"><span>${Math.floor(n)}</span>`, `data-item="${id}"`, `${itemName(id)} — ${ITEMS[id]?.descricao ?? ''}`)).join('')
      || '<div class="muted cempty">Nada para guardar: as ferramentas ficam sempre com você.</div>';
    const used = usedSlots(chest);
    this.el.innerHTML = `<div class="menu-head"><span class="title">Mini baú espacial</span><span class="muted">${used}/${CHEST_SLOTS} espaços · até ${CHEST_STACK} por espaço</span><button class="close">${closeLabel('E')}</button></div>
      <div class="chest-body">
        <div class="label">Baú</div>
        <div class="cgrid">${chestCells}</div>
        <div class="chest-bar">
          <span class="muted">${TOUCH ? 'Toque num item para mover a pilha inteira' : '<kbd>Clique</kbd> move a pilha inteira · <kbd>Botão direito</kbd> move 1'}</span>
          <button data-a="takeAll"${used ? '' : ' disabled'}>Pegar tudo</button>
          <button data-a="putAll"${bag.length ? '' : ' disabled'}>Guardar tudo</button>
        </div>
        <div class="label">Mochila</div>
        <div class="cgrid bag">${bagCells}</div>
      </div>`;
  }

  private onClick(e: MouseEvent) {
    const t = e.target as HTMLElement;
    if (t.closest('.close')) { this.close(); return; }
    const one = e.button === 2;
    if (e.button !== 0 && !one) return;
    const a = t.closest<HTMLElement>('button[data-a]')?.dataset.a;
    const s = t.closest<HTMLElement>('[data-slot]')?.dataset.slot;
    const it = t.closest<HTMLElement>('[data-item]')?.dataset.item;
    let o: ChestOp | null = null;
    if (a === 'takeAll' || a === 'putAll') o = { op: a };
    else if (s !== undefined) o = { op: 'take', slot: Number(s), n: one ? 1 : Infinity };
    else if (it) o = { op: 'put', id: it, n: one ? 1 : Infinity };
    if (o) this.apply(o);
  }

  private apply(o: ChestOp) {
    const c = this.cell;
    const g = this.game;
    if (!c) return;
    // Infinity não passa pela rede: vira o máximo possível
    const wire: ChestOp = o.op === 'put' || o.op === 'take' ? { ...o, n: Number.isFinite(o.n) ? o.n : 1e6 } : o;
    if (g.net?.isGuest) { g.net.act({ k: 'chest', x: c.x, y: c.y, z: c.z, o: wire }); return; }
    const moved = applyChestOp(g.inventory, (c.chest ??= emptyChest()), wire);
    if (!moved && (o.op === 'put' || o.op === 'putAll')) bus.emit('toast', { text: 'O baú está cheio', tone: 'warn' });
    this.render();
  }
}
