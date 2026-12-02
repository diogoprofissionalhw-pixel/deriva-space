/** Entrada de teclado e mouse com pointer lock. */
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

  constructor(private canvas: HTMLElement) {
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

  /** Chamar ao fim de cada frame (e entre sub-passos, para não repetir cliques). */
  endFrame() {
    this.pressed.clear();
    this.mousePressed.clear();
    this.mouseDX = 0;
    this.mouseDY = 0;
    this.wheel = 0;
  }
}
