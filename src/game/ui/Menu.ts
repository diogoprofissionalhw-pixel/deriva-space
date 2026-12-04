import type { Input } from '../core/Input';
import { TOUCH } from '../core/device';

/** Texto do botão de fechar: no celular sem a tecla. */
export const closeLabel = (key: string) => (TOUCH ? 'Fechar' : `Fechar [${key}]`);

/** Painel modal genérico: libera o mouse ao abrir e recaptura ao fechar. */
export class Menu {
  static current: Menu | null = null;
  el = document.createElement('div');
  open = false;
  /** Teclas que fecham o painel. */
  protected closeKeys = ['Escape', 'Tab', 'KeyE'];

  constructor(protected input: Input, className: string) {
    this.el.className = `menu panel ${className}`;
    this.el.style.display = 'none';
    document.body.appendChild(this.el);
    this.el.addEventListener('mousedown', (e) => e.stopPropagation());
    window.addEventListener('keydown', (e) => {
      if (!this.open) return;
      if (this.closeKeys.includes(e.code) && !(e.code === 'KeyE' && e.target instanceof HTMLInputElement)) {
        e.preventDefault();
        // ignora a mesma tecla que abriu o menu
        if (performance.now() - this.openedAt < 150) return;
        this.close();
      }
    });
  }

  private openedAt = 0;

  show() {
    Menu.current?.close(false);
    Menu.current = this;
    this.open = true;
    this.openedAt = performance.now();
    this.input.uiCapture = true;
    this.input.unlock();
    this.el.style.display = 'flex';
    this.render();
  }

  close(relock = true) {
    if (!this.open) return;
    this.open = false;
    if (Menu.current === this) Menu.current = null;
    this.el.style.display = 'none';
    this.input.uiCapture = false;
    if (relock && !this.input.fallback) this.input.lock();
  }

  render() {}
}
