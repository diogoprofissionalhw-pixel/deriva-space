import openingAsset from '@/assets/abertura.mp4.asset.json';
/** Vídeo de abertura (Estação Aurora → buraco negro → plataforma), 35 s com música. */
const VIDEO_URL = openingAsset.url;

/**
 * Toca a abertura em tela cheia com botão de pular (também Esc, Enter ou
 * Espaço). Se o navegador bloquear vídeo com som antes de um clique,
 * mostra "Iniciar" e espera o clique. Resolve ao terminar ou pular; se o
 * vídeo não carregar, segue direto para o jogo.
 */
export function playOpening(): Promise<void> {
  return new Promise((resolve) => {
    const el = document.createElement('div');
    el.className = 'opening';
    el.innerHTML = `<video playsinline preload="auto"></video>
      <button class="op-start" hidden><span class="op-play"></span><b>Iniciar</b><small>abertura com som</small></button>
      <button class="op-skip">Pular abertura <kbd>Esc</kbd></button>
      <div class="op-bar"><i></i></div>`;
    document.body.appendChild(el);
    const video = el.querySelector('video')!;
    const startBtn = el.querySelector('.op-start') as HTMLButtonElement;
    const skipBtn = el.querySelector('.op-skip') as HTMLButtonElement;
    const bar = el.querySelector('.op-bar i') as HTMLElement;
    let done = false;

    const finish = () => {
      if (done) return;
      done = true;
      window.removeEventListener('keydown', onKey, true);
      el.classList.add('out');
      // som e imagem somem juntos em meio segundo
      const v0 = video.volume;
      const t0 = performance.now();
      const fade = () => {
        const k = Math.min(1, (performance.now() - t0) / 500);
        video.volume = v0 * (1 - k);
        if (k < 1) { requestAnimationFrame(fade); return; }
        video.pause();
        video.removeAttribute('src');
        video.load();
        el.remove();
        resolve();
      };
      requestAnimationFrame(fade);
    };

    const start = () => {
      startBtn.hidden = true;
      video.muted = false;
      // se nem com o clique o som for liberado, toca mudo
      video.play().catch(() => { video.muted = true; video.play().catch(finish); });
    };

    const onKey = (e: KeyboardEvent) => {
      const waiting = !startBtn.hidden;
      if (e.code === 'Escape' || (!waiting && (e.code === 'Enter' || e.code === 'Space'))) { e.preventDefault(); e.stopPropagation(); finish(); }
      else if (waiting && (e.code === 'Enter' || e.code === 'Space')) { e.preventDefault(); e.stopPropagation(); start(); }
    };

    const progress = () => {
      if (done) return;
      if (video.duration) bar.style.width = `${(video.currentTime / video.duration) * 100}%`;
      requestAnimationFrame(progress);
    };

    video.addEventListener('ended', finish);
    video.addEventListener('error', finish);
    skipBtn.addEventListener('click', (e) => { e.stopPropagation(); finish(); });
    startBtn.addEventListener('click', (e) => { e.stopPropagation(); start(); });
    video.addEventListener('click', () => { if (!startBtn.hidden) start(); });
    window.addEventListener('keydown', onKey, true);
    video.src = VIDEO_URL;
    requestAnimationFrame(progress);
    // tenta tocar com som; bloqueado (antes de qualquer clique) → espera "Iniciar"
    video.play().catch((err: DOMException) => {
      if (done) return;
      if (err?.name === 'NotAllowedError') startBtn.hidden = false;
      else finish();
    });
  });
}
