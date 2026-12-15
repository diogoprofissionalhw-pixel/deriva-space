import type { Game } from '../core/Game';
import { Menu } from './Menu';
import { itemIcon } from './icons';
import { canFullscreen, enterFullscreen, isFullscreen } from '../core/device';

/** Arrastar 1 px de dedo vale quantos "px de mouse" ao olhar. */
const LOOK = 1.7;
/** Raio do joystick (px). */
const STICK_R = 52;
/** O joystick vira teclas W/A/S/D (leme) a partir desta inclinação. */
const KEY_AT = 0.45;

const SVG = {
  jump: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V6"/><path d="M6 11l6-6 6 6"/></svg>',
  bag: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>',
  full: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>',
  close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  sneak: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v10"/><path d="M7.5 9l4.5 4.5L16.5 9"/><path d="M4 19h16"/></svg>',
  pieces: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><path d="M12 12l8-4.5M12 12v9M12 12L4 7.5"/></svg>',
};

/** Texto de uma tecla nas dicas do HUD → tecla do jogo. */
function chipCode(text: string): string | null {
  const t = text.trim();
  if (/^[A-Z]$/.test(t)) return `Key${t}`;
  if (/^[0-9]$/.test(t)) return `Digit${t}`;
  return ({ Esc: 'Escape', Tab: 'Tab', 'Espaço': 'Space', 'Ação': 'mouse', Clique: 'mouse' } as Record<string, string>)[t] ?? null;
}

/**
 * Controles de toque (celular/tablet): joystick na metade esquerda,
 * arrastar na direita para olhar, botões de ação, pular, usar, mochila,
 * martelo e comer. As teclas que aparecem nas dicas (E, Q, R, M...) e a
 * barra de itens também respondem ao toque.
 */
export class TouchControls {
  /** Superfície de andar/olhar: fica atrás do HUD, na frente do jogo. */
  private pad = document.createElement('div');
  private root = document.createElement('div');
  private base = document.createElement('div');
  private knob = document.createElement('div');
  private stickId: number | null = null;
  private stickO = { x: 0, y: 0 };
  private lookId: number | null = null;
  private lookP = { x: 0, y: 0 };
  private actId: number | null = null;
  private actP = { x: 0, y: 0 };
  private keys = new Set<string>();
  private b: Record<'act' | 'jump' | 'use' | 'bag' | 'build' | 'pieces' | 'eat' | 'sneak' | 'full' | 'close', HTMLButtonElement>;
  private hint: HTMLElement | null = null;
  private compass: HTMLElement | null = null;
  private last = '';

  constructor(private game: Game) {
    this.pad.className = 'touch-pad';
    this.base.className = 'tc-stick';
    this.knob.className = 'tc-knob';
    this.base.appendChild(this.knob);
    this.pad.appendChild(this.base);
    this.root.className = 'touch-ui';
    const btn = (cls: string, html: string) => {
      const b = document.createElement('button');
      b.className = `tc ${cls}`;
      b.innerHTML = html;
      b.addEventListener('contextmenu', (e) => e.preventDefault());
      this.root.appendChild(b);
      return b;
    };
    this.b = {
      act: btn('tc-act', '<i class="tc-ring"></i><span>Ação</span>'),
      jump: btn('tc-jump', `${SVG.jump}<span>Pular</span>`),
      use: btn('tc-use', '<b>E</b><span></span>'),
      pieces: btn('tc-pieces', `${SVG.pieces}<span>Peças</span>`),
      bag: btn('tc-side tc-bag', `${SVG.bag}<span>Mochila</span>`),
      build: btn('tc-side tc-build', '<img alt=""><span></span>'),
      eat: btn('tc-side tc-eat', `<img alt="" src="${itemIcon('racao')}"><span>Comer</span>`),
      sneak: btn('tc-side tc-sneak', `${SVG.sneak}<span>Agachar</span>`),
      full: btn('tc-full', SVG.full),
      close: btn('tc-close', `${SVG.close}<span>Fechar</span>`),
    };
    this.b.full.title = 'Tela cheia';
    const rotate = document.createElement('div');
    rotate.className = 'tc-rotate';
    rotate.innerHTML = '<div><div class="tc-phone"></div><b>Gire o aparelho</b><span>O DERIVA é jogado com a tela deitada.</span><button>Jogar assim mesmo</button></div>';
    rotate.querySelector('button')!.addEventListener('click', () => rotate.classList.add('dismissed'));
    document.body.append(this.pad, this.root, rotate);
    this.bind();
  }

  private get input() { return this.game.input; }

  /** Dá para controlar o personagem agora (sem menu aberto, jogo rodando). */
  private get live() {
    const g = this.game;
    return !g.paused && !g.cinematic && !Menu.current && !this.input.uiCapture;
  }

  private bind() {
    const inp = this.input;
    const pad = this.pad;
    pad.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (!this.live) return;
      pad.setPointerCapture?.(e.pointerId);
      if (this.stickId === null && e.clientX < window.innerWidth * 0.42) {
        this.stickId = e.pointerId;
        this.stickO = { x: e.clientX, y: e.clientY };
        this.base.classList.add('on');
        this.base.style.left = `${e.clientX}px`;
        this.base.style.top = `${e.clientY}px`;
        this.moveStick(e.clientX, e.clientY);
      } else if (this.lookId === null) {
        this.lookId = e.pointerId;
        this.lookP = { x: e.clientX, y: e.clientY };
      }
    });
    pad.addEventListener('pointermove', (e) => {
      if (e.pointerId === this.stickId) this.moveStick(e.clientX, e.clientY);
      else if (e.pointerId === this.lookId) {
        if (this.live) inp.addLook((e.clientX - this.lookP.x) * LOOK, (e.clientY - this.lookP.y) * LOOK);
        this.lookP = { x: e.clientX, y: e.clientY };
      }
    });
    const end = (e: PointerEvent) => {
      if (e.pointerId === this.stickId) this.releaseStick();
      if (e.pointerId === this.lookId) this.lookId = null;
    };
    pad.addEventListener('pointerup', end);
    pad.addEventListener('pointercancel', end);

    // ação: segurar = clique segurado; arrastar o dedo no botão também mira
    const act = this.b.act;
    act.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (!this.live) return;
      act.setPointerCapture?.(e.pointerId);
      this.actId = e.pointerId;
      this.actP = { x: e.clientX, y: e.clientY };
      inp.setButton(0, true);
      act.classList.add('down');
    });
    act.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.actId) return;
      if (this.live) inp.addLook((e.clientX - this.actP.x) * LOOK, (e.clientY - this.actP.y) * LOOK);
      this.actP = { x: e.clientX, y: e.clientY };
    });
    const actEnd = (e: PointerEvent) => {
      if (e.pointerId !== this.actId) return;
      this.actId = null;
      inp.setButton(0, false);
      act.classList.remove('down');
    };
    act.addEventListener('pointerup', actEnd);
    act.addEventListener('pointercancel', actEnd);

    const hold = (b: HTMLButtonElement, code: string) => {
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); if (this.live) { inp.setKey(code, true); b.classList.add('down'); } });
      const up = () => { inp.setKey(code, false); b.classList.remove('down'); };
      b.addEventListener('pointerup', up);
      b.addEventListener('pointercancel', up);
      b.addEventListener('pointerleave', up);
    };
    // no "click" (fim do toque), não no início: um painel que abre com o toque
    // não pode receber o clique fantasma do mesmo dedo
    const tap = (b: HTMLButtonElement, code: string) => {
      b.addEventListener('click', () => { if (this.live) inp.tapKey(code); });
    };
    hold(this.b.jump, 'Space');
    tap(this.b.use, 'KeyE');
    tap(this.b.bag, 'Tab');
    tap(this.b.build, 'KeyB');
    tap(this.b.pieces, 'KeyQ');
    tap(this.b.eat, 'KeyF');
    tap(this.b.sneak, 'KeyC');
    this.b.full.addEventListener('click', () => enterFullscreen());
    this.b.close.addEventListener('click', () => Menu.current?.close());

    // teclas das dicas do HUD e barra de itens
    document.addEventListener('pointerdown', (e) => {
      const t = e.target as HTMLElement | null;
      if (!t?.closest || !this.live) return;
      const slot = t.closest('.hud .hotbar .slot');
      if (slot) {
        e.preventDefault();
        const i = [...slot.parentElement!.children].indexOf(slot);
        inp.tapKey(`Digit${(i + 1) % 10}`);
        return;
      }
      const chip = t.closest('.hud kbd');
      if (!chip || chipCode(chip.textContent ?? '') !== 'mouse') return;
      e.preventDefault();
      inp.setButton(0, true);
      window.addEventListener('pointerup', () => inp.setButton(0, false), { once: true });
    }, true);
    // teclas das dicas (E, Q, R, M...): no fim do toque, pelo mesmo motivo dos botões
    document.addEventListener('click', (e) => {
      const chip = (e.target as HTMLElement | null)?.closest?.('.hud kbd');
      const code = chip ? chipCode(chip.textContent ?? '') : null;
      if (code && code !== 'mouse' && this.live) inp.tapKey(code);
    }, true);

    // primeira vez que o jogador toca para jogar: tela cheia deitada
    document.addEventListener('click', (e) => {
      const t = e.target as HTMLElement | null;
      if (t?.closest?.('.ts-menu button, .sv-list button, .creator .go, #host, #join')) enterFullscreen();
    }, true);
  }

  private moveStick(x: number, y: number) {
    let dx = x - this.stickO.x, dy = y - this.stickO.y;
    const len = Math.hypot(dx, dy);
    // passou do raio: a base acompanha o dedo (o joystick "arrasta")
    if (len > STICK_R * 1.35) {
      const k = (len - STICK_R * 1.35) / len;
      this.stickO.x += dx * k; this.stickO.y += dy * k;
      this.base.style.left = `${this.stickO.x}px`;
      this.base.style.top = `${this.stickO.y}px`;
      dx = x - this.stickO.x; dy = y - this.stickO.y;
    }
    const l = Math.hypot(dx, dy);
    const k = l > STICK_R ? STICK_R / l : 1;
    this.knob.style.transform = `translate(${dx * k}px, ${dy * k}px)`;
    let sx = (dx * k) / STICK_R, sy = (dy * k) / STICK_R;
    // zona morta pequena no centro
    const m = Math.hypot(sx, sy);
    if (m < 0.12) { sx = 0; sy = 0; } else { const r = (m - 0.12) / 0.88 / m; sx *= r; sy *= r; }
    this.input.setStick(sx, sy);
    this.setKeys(new Set([sy < -KEY_AT && 'KeyW', sy > KEY_AT && 'KeyS', sx < -KEY_AT && 'KeyA', sx > KEY_AT && 'KeyD'].filter(Boolean) as string[]));
  }

  private releaseStick() {
    this.stickId = null;
    this.input.setStick(0, 0);
    this.setKeys(new Set());
    this.base.classList.remove('on');
    this.base.style.left = this.base.style.top = '';
    this.knob.style.transform = '';
  }

  /** Teclas W/A/S/D do joystick (para o leme). */
  private setKeys(want: Set<string>) {
    for (const k of this.keys) if (!want.has(k)) this.input.setKey(k, false);
    for (const k of want) if (!this.keys.has(k)) this.input.setKey(k, true);
    this.keys = want;
  }

  private releaseAll() {
    if (this.stickId !== null) this.releaseStick();
    this.lookId = null;
    if (this.actId !== null) { this.actId = null; this.input.setButton(0, false); this.b.act.classList.remove('down'); }
    this.input.setKey('Space', false);
  }

  /** Chamado a cada quadro pelo Game. */
  update() {
    const g = this.game;
    const live = this.live;
    if (!live) this.releaseAll();
    const menu = Menu.current;
    // fechar: só nos painéis que não têm o próprio botão
    const needClose = !!menu && !menu.el.querySelector('.close') && menu !== g.pause;
    const build = g.build.active && !g.nav.piloting;
    this.hint ??= document.querySelector('.hud .hint');
    this.compass ??= document.querySelector('.hud .compass');
    // "E" aparece só quando há o que usar (a dica do HUD mostra a tecla)
    const src = `${this.hint?.style.display !== 'none' ? this.hint?.innerHTML ?? '' : ''}|${this.compass?.style.display !== 'none' ? this.compass?.innerHTML ?? '' : ''}`;
    const m = /<kbd>E<\/kbd>\s*([^<·|]*)/.exec(src);
    const useLabel = m ? m[1].trim().replace(/^o leme$/, 'leme') : '';
    const ground = g.surface.active && !g.nav.piloting;
    const key = [live, needClose, build, g.nav.piloting, useLabel, isFullscreen(), g.tools.current, ground, g.player.sneak].join('|');
    if (key === this.last) return;
    this.last = key;
    this.root.classList.toggle('off', !live);
    this.b.close.style.display = needClose ? '' : 'none';
    this.b.use.style.display = m ? '' : 'none';
    (this.b.use.querySelector('span') as HTMLElement).textContent = useLabel.length > 16 ? `${useLabel.slice(0, 15)}…` : useLabel || 'Usar';
    this.b.pieces.style.display = build ? '' : 'none';
    this.b.jump.style.display = g.nav.piloting ? 'none' : '';
    // agachar: passos quase sem barulho (as minhocas de Cinza caçam pelo som)
    this.b.sneak.style.display = ground ? '' : 'none';
    this.b.sneak.classList.toggle('on', g.player.sneak);
    this.b.full.style.display = canFullscreen() && !isFullscreen() ? '' : 'none';
    const toHook = g.build.active;
    (this.b.build.querySelector('img') as HTMLImageElement).src = itemIcon(toHook ? 'gancho' : 'martelo');
    (this.b.build.querySelector('span') as HTMLElement).textContent = toHook ? 'Gancho' : 'Construir';
    const actName: Record<string, string> = { gancho: 'Lançar', martelo: 'Construir', adaga: 'Golpear', espada: 'Golpear', lanca: 'Golpear', machado: 'Golpear', laser: 'Cortar', scanner: 'Escanear', rede: 'Rede' };
    (this.b.act.querySelector('span') as HTMLElement).textContent = actName[g.tools.current ?? ''] ?? 'Ação';
  }
}
