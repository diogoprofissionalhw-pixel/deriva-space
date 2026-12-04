import { TOUCH, enterFullscreen } from './device';

/**
 * Entrada de teclado e mouse com pointer lock. No celular os controles da
 * tela (`TouchControls`) alimentam as mesmas teclas e cliques, mais o
 * joystick analógico.
 */
export class Input {
  private down = new Set<string>();
  private pressed = new Set<string>();
  private mouseDown = new Set<number>();
  private mousePressed = new Set<number>();
  mouseDX = 0;
  mouseDY = 0;
  wheel = 0;
  locked = false;
  /**
   * Modo alternativo quando o navegador recusa o pointer lock (ex.: iframe
   * isolado): olhar arrastando com o botão direito; cliques continuam valendo.
   */
  fallback = false;
  private dragging = false;
  /** O pointer lock já funcionou uma vez: falhas depois são passageiras (ex.: logo após o Esc). */
  private everLocked = false;
  /** Movimentos a ignorar logo após capturar o mouse (o navegador às vezes manda um salto). */
  private skipMoves = 0;
  /** Quando true (menus abertos), teclas de jogo são ignoradas. */
  uiCapture = false;
  /** Celular/tablet: sem pointer lock, controles na tela. */
  readonly touch = TOUCH;
  /** Joystick virtual: x para a direita, y para trás (-1 = frente). */
  private sx = 0;
  private sy = 0;

  constructor(private canvas: HTMLElement) {
    // no toque o "mouse" já está sempre livre e valendo
    if (this.touch) { this.fallback = true; this.locked = true; }
    window.addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement) return;
      if (['Space', 'Tab'].includes(e.code)) e.preventDefault();
      // teclas usadas para fechar menus não vazam para o jogo
      if (!this.down.has(e.code) && !this.uiCapture) this.pressed.add(e.code);
      this.down.add(e.code);
    });
    window.addEventListener('keyup', (e) => this.down.delete(e.code));
    window.addEventListener('blur', () => { this.down.clear(); this.mouseDown.clear(); });
    canvas.addEventListener('mousedown', (e) => {
      if (this.fallback) {
        if (this.uiCapture) return;
        if (e.button === 2) { this.dragging = true; return; }
        this.mouseDown.add(e.button);
        this.mousePressed.add(e.button);
        return;
      }
      if (!this.locked && !this.uiCapture) { this.lock(); return; }
      this.mouseDown.add(e.button);
      this.mousePressed.add(e.button);
    });
    window.addEventListener('mouseup', (e) => { this.mouseDown.delete(e.button); if (e.button === 2) this.dragging = false; });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('mousemove', (e) => {
      if (this.fallback) {
        if (this.dragging) { this.mouseDX += e.movementX; this.mouseDY += e.movementY; }
        return;
      }
      if (!this.locked) return;
      if (this.skipMoves > 0) { this.skipMoves--; return; }
      // salto impossível num único evento: descarta
      if (Math.abs(e.movementX) > 400 || Math.abs(e.movementY) > 400) return;
      this.mouseDX += e.movementX;
      this.mouseDY += e.movementY;
    });
    window.addEventListener('wheel', (e) => { if (this.locked) this.wheel += Math.sign(e.deltaY); });
    document.addEventListener('pointerlockerror', () => { if (!this.everLocked) this.enableFallback(); });
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === canvas;
      if (this.locked) { this.everLocked = true; this.skipMoves = 2; }
      if (!this.locked) { this.down.clear(); this.mouseDown.clear(); }
    });
  }

  lock() {
    if (this.touch) { enterFullscreen(); return; }
    if (this.fallback) return;
    const c = this.canvas as HTMLCanvasElement;
    if (!c.requestPointerLock) { this.enableFallback(); return; }
    try {
      const r = c.requestPointerLock() as unknown as Promise<void> | undefined;
      r?.catch?.(() => { if (!this.everLocked) this.enableFallback(); });
    } catch { if (!this.everLocked) this.enableFallback(); }
  }

  private enableFallback() {
    if (this.fallback) return;
    this.fallback = true;
    this.locked = true;
    this.canvas.dispatchEvent(new CustomEvent('inputfallback'));
  }
  unlock() { if (document.pointerLockElement) document.exitPointerLock(); }

  /** Sem pointer lock, o mouse fica livre: em modo alternativo considera-se "capturado". */
  get active() { return this.locked || this.fallback; }

  isDown(code: string) { return !this.uiCapture && this.down.has(code); }
  wasPressed(code: string) { return this.pressed.has(code); }
  mouseHeld(b = 0) { return this.locked && this.mouseDown.has(b); }
  mouseClicked(b = 0) { return this.locked && this.mousePressed.has(b); }

  // ─── toque ───────────────────────────────────────────────────────
  get stickX() { return this.uiCapture ? 0 : this.sx; }
  get stickY() { return this.uiCapture ? 0 : this.sy; }
  setStick(x: number, y: number) { this.sx = x; this.sy = y; }
  /** Aperta (ou solta) uma tecla virtual, como se fosse do teclado. */
  setKey(code: string, on: boolean) {
    if (!on) { this.down.delete(code); return; }
    if (!this.down.has(code) && !this.uiCapture) this.pressed.add(code);
    this.down.add(code);
  }
  /** Um toque rápido numa tecla (vale neste quadro). */
  tapKey(code: string) { if (!this.uiCapture) this.pressed.add(code); }
  /** Botão virtual do mouse (0 = ação). */
  setButton(b: number, on: boolean) {
    if (on) { this.mouseDown.add(b); this.mousePressed.add(b); } else this.mouseDown.delete(b);
  }
  /** Arrastar o dedo para olhar (em "pixels de mouse"). */
  addLook(dx: number, dy: number) { this.mouseDX += dx; this.mouseDY += dy; }

  /** Chamar ao fim de cada frame (e entre sub-passos, para não repetir cliques). */
  endFrame() {
    this.pressed.clear();
    this.mousePressed.clear();
    this.mouseDX = 0;
    this.mouseDY = 0;
    this.wheel = 0;
  }
}
