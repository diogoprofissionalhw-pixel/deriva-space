import { Menu, closeLabel } from './Menu';
import type { Game } from '../core/Game';
import type { Cell } from '../platform/Platform';
import { SED, SILO_CAP, sedCap } from '../world/Digging';

/**
 * Silo de sedimentos: ao abrir [E], descarrega o sedimento que você carrega.
 * Mostra o nível do silo e, no espaço, deixa jogar tudo para fora (botão vermelho).
 */
export class SiloUI extends Menu {
  private cell: Cell | null = null;
  private timer = 0;
  private sig = '';

  constructor(private game: Game) {
    super(game.input, 'silo');
    this.el.addEventListener('click', (e) => this.onClick(e));
  }

  openFor(cell: Cell) {
    this.cell = cell;
    this.show();
    // abriu: já descarrega o que você trouxe
    if (Math.floor(this.game.inventory.count(SED)) > 0) this.op('put');
    clearInterval(this.timer);
    this.timer = window.setInterval(() => {
      if (!this.open) { clearInterval(this.timer); return; }
      const c = this.cell;
      if (!c || this.game.platform.cells.get(c.key) !== c) {
        const now = c && this.game.platform.cells.get(c.key);
        if (now?.type === 'silo') this.cell = now;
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
    return `${this.cell?.sed ?? 0}|${Math.floor(this.game.inventory.count(SED))}|${this.game.digging.inSpace}`;
  }

  render() {
    const c = this.cell;
    if (!c) return;
    this.sig = this.signature();
    const g = this.game, inv = g.inventory;
    const n = c.sed ?? 0, carry = Math.floor(inv.count(SED)), cap = sedCap(inv);
    const pct = Math.round((n / SILO_CAP) * 100);
    const space = g.digging.inSpace;
    const why = !n ? 'O silo está vazio' : !space ? 'Só no espaço: decole com a nave para ejetar' : '';
    this.el.innerHTML = `<div class="menu-head"><span class="title">Silo de sedimentos</span><span class="muted">${n}/${SILO_CAP}</span><button class="close">${closeLabel('E')}</button></div>
      <div class="silo-body">
        <div class="silo-gauge"><i style="height:${pct}%"></i><span>${pct}%</span></div>
        <div class="silo-side">
          <p>Você carrega <b>${carry}/${cap}</b> de sedimento${inv.has('sugador') ? ' (tanque do sugador)' : ''}.</p>
          <button data-a="put"${carry && n < SILO_CAP ? '' : ' disabled'}>Descarregar${carry ? ` (${Math.min(carry, SILO_CAP - n)})` : ''}</button>
          <p class="muted">${n >= SILO_CAP ? '<span class="bad">Silo cheio.</span> Suba para o espaço e ejete o sedimento.' : 'Cave com a picareta ou o sugador e descarregue aqui.'}</p>
          <button class="danger eject" data-a="eject"${why ? ' disabled' : ''}>Ejetar no espaço</button>
          <p class="muted">${why || 'O sedimento sai pela calha e se perde no vácuo.'}</p>
        </div>
      </div>`;
  }

  private onClick(e: MouseEvent) {
    const t = e.target as HTMLElement;
    if (t.closest('.close')) { this.close(); return; }
    const a = t.closest<HTMLElement>('button[data-a]')?.dataset.a;
    if (a === 'put' || a === 'eject') this.op(a);
  }

  private op(op: 'put' | 'eject') {
    const c = this.cell, g = this.game;
    if (!c) return;
    if (g.net?.isGuest) { g.net.act({ k: 'silo', x: c.x, y: c.y, z: c.z, op }); return; }
    const text = op === 'put' ? g.digging.putText(c) : g.digging.ejectText(c);
    if (text) g.hud.toast(text[0], text[1]);
    this.render();
  }
}
