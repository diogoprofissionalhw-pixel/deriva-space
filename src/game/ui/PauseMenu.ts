import type { Game } from '../core/Game';
import { Menu } from './Menu';
import { settingsForm } from './SettingsPanel';
import { MAX_PLAYERS } from '../net/NetSession';

type View = 'main' | 'settings' | 'confirm';

/**
 * Menu de pausa: botão ☰ no canto da tela ou Esc. Continuar, Configurações,
 * Salvar e sair (volta à tela inicial) e Sair sem salvar. Jogando sozinho o
 * mundo para; em dupla ele continua rodando.
 */
export class PauseMenu extends Menu {
  private view: View = 'main';
  private btn = document.createElement('button');
  /** O jogo já começou (passou da tela inicial). */
  private started = false;
  /** Fechou o menu mas o mouse ainda não voltou a ser capturado: o jogo espera o clique. */
  resumePending = false;
  private wasLocked = false;

  constructor(private game: Game) {
    super(game.input, 'pause');
    this.closeKeys = ['Escape'];
    this.btn.className = 'menu-btn';
    this.btn.title = 'Menu (Esc)';
    this.btn.innerHTML = '<span class="burger"><i></i><i></i><i></i></span>Menu <kbd>Esc</kbd>';
    this.btn.style.display = 'none';
    this.btn.addEventListener('mousedown', (e) => e.stopPropagation());
    this.btn.addEventListener('click', () => (this.open ? this.close() : this.show()));
    document.body.appendChild(this.btn);
  }

  /** Jogando sozinho (ou hospedando sem ninguém) o mundo pode parar. */
  private get canFreeze() { return !this.game.net; }

  show() {
    if (this.open) return;
    this.view = 'main';
    this.resumePending = false;
    if (this.canFreeze) this.game.paused = true;
    super.show();
  }

  close(relock = true) {
    if (!this.open) return;
    super.close(relock);
    // só volta a rodar quando o mouse for capturado de novo (ou no modo de mouse livre)
    if (this.canFreeze && this.game.paused) {
      if (this.input.active) this.game.paused = false;
      else this.resumePending = true;
    }
  }

  /** Chamado a cada quadro pelo Game. */
  update() {
    const g = this.game;
    const inp = this.input;
    if (!g.paused) this.started = true;
    this.btn.style.display = this.started ? '' : 'none';
    this.btn.classList.toggle('on', this.open);

    if (this.resumePending && inp.active) { this.resumePending = false; g.paused = false; }

    if (this.started && !this.open && !g.paused && !Menu.current) {
      // Esc (com o mouse livre) ou perda da captura do mouse (Esc do navegador, trocar de janela)
      const esc = inp.wasPressed('Escape') && !g.nav.piloting;
      const lost = this.wasLocked && !inp.locked && !inp.fallback;
      if (esc || lost) this.show();
    }
    this.wasLocked = inp.locked;
  }

  render() {
    const g = this.game;
    if (this.view === 'settings') {
      this.el.innerHTML = '<div class="menu-head"><span class="title">Configurações</span></div>';
      this.el.appendChild(settingsForm(() => { this.view = 'main'; this.render(); }));
      return;
    }
    const guest = !!g.net?.isGuest;
    const ago = this.savedAgo();
    if (this.view === 'confirm') {
      this.el.innerHTML = `<div class="menu-head"><span class="title">${guest ? 'Sair da sala' : 'Sair sem salvar'}</span></div>
        <div class="pause-body">
          <p>${guest ? 'Você volta à tela inicial. O mundo é de quem hospeda e continua salvo lá.' : `Você volta à tela inicial e perde o que fez desde o último salvamento${ago ? ` (${ago})` : ''}.`}</p>
          <button class="danger" data-a="quit">${guest ? 'Sair da sala' : 'Sair sem salvar'}</button>
          <button data-a="cancel">Cancelar</button>
        </div>`;
    } else {
      const status = g.net
        ? `Jogo em grupo · sala <b>${g.net.room}</b> · ${g.net.playerCount} de ${MAX_PLAYERS} · o mundo continua rodando`
        : 'Jogo pausado';
      const saveInfo = guest ? 'O jogo e o seu inventário ficam salvos no computador de quem hospeda (pelo seu nome).'
        : g.canSave ? `Salva sozinho a cada 30 s · ${ago ? `último salvamento ${ago}` : 'ainda não salvo'}` : '';
      this.el.innerHTML = `<div class="menu-head"><span class="title">Menu</span><span class="muted">${status}</span></div>
        <div class="pause-body">
          <button class="primary" data-a="resume">Continuar <kbd>Esc</kbd></button>
          <button data-a="settings">Configurações</button>
          ${guest ? '' : `<button data-a="save-quit"${g.canSave ? '' : ' disabled'}>Salvar e sair</button>`}
          <button class="danger" data-a="confirm">${guest ? 'Sair da sala' : 'Sair sem salvar'}</button>
          <div class="muted save-info">${saveInfo}</div>
        </div>`;
    }
    for (const b of this.el.querySelectorAll<HTMLButtonElement>('button[data-a]')) b.addEventListener('click', () => this.action(b.dataset.a!));
  }

  private action(a: string) {
    const g = this.game;
    switch (a) {
      case 'resume': this.close(); break;
      case 'settings': this.view = 'settings'; this.render(); break;
      case 'confirm': this.view = 'confirm'; this.render(); break;
      case 'cancel': this.view = 'main'; this.render(); break;
      case 'quit': g.exitToMenu(false); break;
      case 'save-quit':
        if (!g.exitToMenu(true)) {
          const info = this.el.querySelector('.save-info');
          if (info) info.innerHTML = '<span class="bad">Não foi possível salvar (o navegador bloqueou o armazenamento).</span>';
        }
        break;
    }
  }

  private savedAgo(): string {
    const t = this.game.lastSaveAt;
    if (!t) return '';
    const s = Math.round((performance.now() - t) / 1000);
    if (s < 5) return 'agora há pouco';
    if (s < 60) return `há ${s} s`;
    return `há ${Math.round(s / 60)} min`;
  }
}
