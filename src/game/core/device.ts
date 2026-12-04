/**
 * Celular ou tablet: a tela de toque é o controle principal (sem mouse
 * preciso). Nesses aparelhos o jogo mostra joystick e botões na tela
 * (`TouchControls`) e começa com gráficos mais leves.
 * `?toque` força o modo de toque; `?mouse` força teclado e mouse.
 */
export const TOUCH: boolean = (() => {
  if (typeof window === 'undefined') return false;
  const q = new URLSearchParams(location.search);
  if (q.has('toque')) return true;
  if (q.has('mouse')) return false;
  return !!window.matchMedia?.('(pointer: coarse)').matches && navigator.maxTouchPoints > 0;
})();

type FsElement = HTMLElement & { webkitRequestFullscreen?: () => Promise<void> | void };
type FsDocument = Document & { webkitFullscreenElement?: Element | null; webkitFullscreenEnabled?: boolean };

export function canFullscreen() {
  const d = document as FsDocument;
  return !!(d.fullscreenEnabled || d.webkitFullscreenEnabled);
}

export function isFullscreen() {
  const d = document as FsDocument;
  return !!(d.fullscreenElement || d.webkitFullscreenElement);
}

/** Tela cheia deitada (só funciona logo após um toque do jogador). */
export function enterFullscreen() {
  if (!canFullscreen() || isFullscreen()) return;
  const el = document.documentElement as FsElement;
  try {
    const r = el.requestFullscreen ? el.requestFullscreen({ navigationUI: 'hide' }) : el.webkitRequestFullscreen?.();
    void Promise.resolve(r).then(() => {
      const o = screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> };
      return o?.lock?.('landscape');
    }).catch(() => { /* recusado: segue na janela normal */ });
  } catch { /* sem suporte */ }
}

/** Marca a página para o CSS de toque e evita zoom por gesto (iOS). */
export function setupDevice() {
  if (!TOUCH) return;
  document.body.classList.add('touch');
  document.addEventListener('gesturestart', (e) => e.preventDefault());
  document.addEventListener('dblclick', (e) => e.preventDefault());
}
