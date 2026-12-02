/**
 * Som ambiente da tela inicial, gerado na hora com Web Audio (sem arquivos):
 * um drone grave que respira, vento solar e notas de cristal ao longe.
 * Navegadores só liberam som depois de um clique ou tecla: se ainda não houve,
 * começa no primeiro gesto.
 */
export class Ambience {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private echo: DelayNode | null = null;
  private timer = 0;
  private unlock: (() => void) | null = null;

  get playing() { return !!this.ctx; }

  start() {
    if (this.ctx) return;
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    let ctx: AudioContext;
    try { ctx = new AC(); } catch { return; }
    this.ctx = ctx;
    const now = ctx.currentTime;

    const master = ctx.createGain();
    master.gain.setValueAtTime(0, now);
    master.gain.linearRampToValueAtTime(0.6, now + 5);
    master.connect(ctx.destination);
    this.master = master;

    // eco longo (dá a sensação de espaço aberto)
    const echo = ctx.createDelay(2);
    echo.delayTime.value = 0.48;
    const feedback = ctx.createGain();
    feedback.gain.value = 0.5;
    const wet = ctx.createGain();
    wet.gain.value = 0.45;
    echo.connect(feedback).connect(echo);
    echo.connect(wet).connect(master);
    this.echo = echo;

    // drone: lá grave com quinta, abafado por um filtro que abre e fecha devagar
    const lowpass = ctx.createBiquadFilter();
    lowpass.type = 'lowpass';
    lowpass.frequency.value = 480;
    lowpass.Q.value = 0.8;
    lowpass.connect(master);
    const breathe = ctx.createOscillator();
    breathe.frequency.value = 0.04;
    const depth = ctx.createGain();
    depth.gain.value = 240;
    breathe.connect(depth).connect(lowpass.frequency);
    breathe.start();
    const voices: [number, OscillatorType, number][] = [
      [55, 'sawtooth', 0.045], [55.35, 'sawtooth', 0.045], [82.4, 'triangle', 0.06], [110.25, 'sine', 0.05], [164.8, 'sine', 0.022],
    ];
    for (const [f, type, g] of voices) {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = f;
      const v = ctx.createGain();
      v.gain.value = g;
      o.connect(v).connect(lowpass);
      o.start();
    }

    // vento solar: ruído filtrado que sobe e desce
    const len = ctx.sampleRate * 3;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource();
    noise.buffer = buf;
    noise.loop = true;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 650;
    band.Q.value = 0.5;
    const wind = ctx.createGain();
    wind.gain.value = 0.018;
    const gust = ctx.createOscillator();
    gust.frequency.value = 0.07;
    const gustDepth = ctx.createGain();
    gustDepth.gain.value = 0.014;
    gust.connect(gustDepth).connect(wind.gain);
    gust.start();
    noise.connect(band).connect(wind).connect(master);
    noise.start();

    this.scheduleBell(2.5);
    if (ctx.state === 'suspended') {
      const go = () => { void ctx.resume(); this.dropUnlock(); };
      this.unlock = go;
      window.addEventListener('pointerdown', go, true);
      window.addEventListener('keydown', go, true);
      void ctx.resume().then(() => { if (ctx.state === 'running') this.dropUnlock(); });
    }
  }

  /** Nota de cristal (pentatônica de lá) a cada poucos segundos, com eco. */
  private scheduleBell(delay: number) {
    this.timer = window.setTimeout(() => {
      const ctx = this.ctx;
      if (!ctx || !this.master || !this.echo) return;
      const notes = [440, 493.9, 554.4, 659.3, 739.99, 880];
      const t = ctx.currentTime;
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = notes[Math.floor(Math.random() * notes.length)] * (Math.random() < 0.3 ? 0.5 : 1);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.03, t + 1.4);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 7);
      o.connect(g);
      g.connect(this.master);
      g.connect(this.echo);
      o.start(t);
      o.stop(t + 7.2);
      this.scheduleBell(3.5 + Math.random() * 5);
    }, delay * 1000);
  }

  private dropUnlock() {
    if (!this.unlock) return;
    window.removeEventListener('pointerdown', this.unlock, true);
    window.removeEventListener('keydown', this.unlock, true);
    this.unlock = null;
  }

  /** Some devagar e libera o áudio (pode começar de novo depois). */
  stop(fadeMs = 1500) {
    const ctx = this.ctx;
    if (!ctx) return;
    this.ctx = null;
    clearTimeout(this.timer);
    this.dropUnlock();
    const m = this.master;
    this.master = null;
    this.echo = null;
    if (m) {
      m.gain.cancelScheduledValues(ctx.currentTime);
      m.gain.setValueAtTime(m.gain.value, ctx.currentTime);
      m.gain.linearRampToValueAtTime(0, ctx.currentTime + fadeMs / 1000);
    }
    setTimeout(() => { void ctx.close(); }, fadeMs + 100);
  }
}
