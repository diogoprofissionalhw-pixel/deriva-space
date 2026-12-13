import { config, onConfig } from '../core/Settings';

/**
 * Trilha oficial: "Hull of the Drifting Raft" (o usuário escolheu). Fica
 * hospedada no Lovable (`src/assets/trilha.mp3.asset.json`, opcional): toca
 * inteira, faz uma pausa curta só com o ar da nave e recomeça. Sem o arquivo
 * (ou se ele não carregar), volta a trilha composta abaixo.
 */
const trackAsset = import.meta.glob<{ url: string }>('/src/assets/trilha.mp3.asset.json', { eager: true, import: 'default' });
const TRACK_URL = Object.values(trackAsset)[0]?.url ?? null;
/** Volume da trilha gravada (ela já vem masterizada: fora do compressor). */
const TRACK_GAIN = 0.75;

/**
 * Trilha composta na hora com Web Audio (sem arquivos de música).
 * Peças lentas de solidão com algo errado ao fundo: uma toca por 1,5–2 min,
 * Peças lentas de solidão com algo errado ao fundo: uma toca por 1,5–2 min,
 * vem um intervalo curto (só o ar da nave continua) e outra começa.
 * Em perigo (pouco O₂ fora da película, vida baixa, chuva de meteoros)
 * entra um pulso grave, como um coração, que acelera com o risco.
 */

const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);
const rand = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T>(xs: readonly T[]) => xs[Math.floor(Math.random() * xs.length)];
/** Ganho geral: a trilha é feita de partes bem baixas; isto a deixa num volume de fundo confortável. */
const MAKEUP = 3.8;

interface Piece { nome: string; dur: number; tick(until: number): void }

export class Music {
  private ctx: AudioContext | null = null;
  /** Contexto dos instrumentos (o mesmo `ctx`; separado para renderizar fora do jogo em testes). */
  private get ac(): BaseAudioContext { return this.ctx!; }
  /** Volume da música (configuração). */
  private out!: GainNode;
  /** Mistura antes do volume. */
  private bus!: GainNode;
  private send!: GainNode;
  private tensionBus!: GainNode;
  private noise!: AudioBuffer;
  private timer = 0;
  private piece: Piece | null = null;
  private pieceEnd = 0;
  private nextPieceAt = 0;
  private lastPiece = -1;
  private tension = 0;
  private nextBeat = 0;
  private unlock: (() => void) | null = null;
  /** Trilha gravada: 'loading' enquanto baixa, o áudio pronto, ou null (usa a composta). */
  private track: AudioBuffer | 'loading' | null = null;
  private trackOut: GainNode | null = null;
  private trackEnd = 0;
  private nextTrackAt = 0;
  /** Perigo atual de 0 a 1 (o jogo informa). */
  danger: () => number = () => 0;

  get playing() { return !!this.ctx; }

  /** Começa depois de `delay` segundos de silêncio. */
  start(delay = 6) {
    if (this.ctx) return;
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    let ctx: AudioContext;
    try { ctx = new AC(); } catch { return; }
    this.ctx = ctx;
    this.setup(ctx);
    this.setVolume(true);
    onConfig(() => this.setVolume());
    this.nextPieceAt = this.nextTrackAt = ctx.currentTime + delay;
    if (TRACK_URL) this.loadTrack(ctx, TRACK_URL);
    this.timer = window.setInterval(() => this.loop(), 200);

    if (ctx.state === 'suspended') {
      const go = () => { void ctx.resume(); this.dropUnlock(); };
      this.unlock = go;
      window.addEventListener('pointerdown', go, true);
      window.addEventListener('keydown', go, true);
      void ctx.resume().then(() => { if (ctx.state === 'running') this.dropUnlock(); });
    }
  }

  /** Monta a mistura: compressor, volume, reverberação, canal de tensão e o ar de fundo. */
  private setup(ctx: BaseAudioContext) {
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.ratio.value = 3;
    comp.connect(ctx.destination);
    this.out = ctx.createGain();
    this.out.gain.value = 0;
    this.out.connect(comp);
    this.bus = ctx.createGain();
    this.bus.connect(this.out);

    // sala enorme e vazia: reverberação longa feita de ruído que se apaga
    const reverb = ctx.createConvolver();
    const len = Math.floor(ctx.sampleRate * 5.5);
    const ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 2.8;
    }
    reverb.buffer = ir;
    this.send = ctx.createGain();
    this.send.gain.value = 0.9;
    this.send.connect(reverb).connect(this.out);

    this.tensionBus = ctx.createGain();
    this.tensionBus.gain.value = 0;
    this.tensionBus.connect(this.bus);

    const nlen = ctx.sampleRate * 3;
    this.noise = ctx.createBuffer(1, nlen, ctx.sampleRate);
    const nd = this.noise.getChannelData(0);
    for (let i = 0; i < nlen; i++) nd[i] = Math.random() * 2 - 1;

    this.air();
  }

  stop(fadeMs = 1500) {
    const ctx = this.ctx;
    if (!ctx) return;
    this.ctx = null;
    clearInterval(this.timer);
    this.dropUnlock();
    this.out.gain.cancelScheduledValues(ctx.currentTime);
    this.out.gain.setTargetAtTime(0, ctx.currentTime, fadeMs / 4000);
    if (this.trackOut) {
      this.trackOut.gain.cancelScheduledValues(ctx.currentTime);
      this.trackOut.gain.setTargetAtTime(0, ctx.currentTime, fadeMs / 4000);
      this.trackOut = null;
    }
    this.track = null;
    this.trackEnd = 0;
    setTimeout(() => { void ctx.close(); }, fadeMs + 200);
  }

  private dropUnlock() {
    if (!this.unlock) return;
    window.removeEventListener('pointerdown', this.unlock, true);
    window.removeEventListener('keydown', this.unlock, true);
    this.unlock = null;
  }

  private setVolume(slow = false) {
    const ctx = this.ctx;
    if (!ctx) return;
    this.out.gain.cancelScheduledValues(ctx.currentTime);
    this.out.gain.setTargetAtTime(config.music * MAKEUP, ctx.currentTime, slow ? 3 : 0.15);
    this.trackVolume(slow ? 3 : 0.15);
  }

  /** Baixa e decodifica a trilha gravada; se falhar, fica a composta. */
  private loadTrack(ctx: AudioContext, url: string) {
    this.track = 'loading';
    this.trackOut = ctx.createGain();
    this.trackOut.gain.value = 0;
    this.trackOut.connect(ctx.destination);
    fetch(url)
      .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.arrayBuffer(); })
      .then((b) => ctx.decodeAudioData(b))
      .then((buf) => { if (this.ctx === ctx) { this.track = buf; this.trackVolume(1); } })
      .catch((e) => { console.warn('Trilha não carregou, usando a composta:', e); if (this.ctx === ctx) this.track = null; });
  }

  /** Volume da trilha gravada: o da configuração, um pouco mais baixo quando o coração do perigo bate. */
  private trackVolume(tc: number) {
    const ctx = this.ctx;
    if (!ctx || !this.trackOut) return;
    this.trackOut.gain.setTargetAtTime(config.music * TRACK_GAIN * (1 - this.tension * 0.45), ctx.currentTime, tc);
  }

  /** Toca a trilha gravada inteira; depois uma pausa de 10–20 s e de novo. */
  private trackTick(ctx: AudioContext, buf: AudioBuffer, now: number) {
    if (now < this.trackEnd || now < this.nextTrackAt) return;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(this.trackOut!);
    const at = Math.max(now, this.nextTrackAt) + 0.05;
    src.start(at);
    this.trackEnd = at + buf.duration;
    this.nextTrackAt = this.trackEnd + rand(10, 20);
  }

  private loop() {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const until = now + 1.2;
    if (this.track === 'loading') { /* espera a trilha antes de decidir */ }
    else if (this.track) { if (config.music > 0) this.trackTick(ctx, this.track, now); }
    else if (config.music > 0) {
      if (this.piece) {
        if (now >= this.pieceEnd) { this.piece = null; this.nextPieceAt = now + rand(12, 28); }
        else this.piece.tick(until);
      } else if (now >= this.nextPieceAt) this.begin(now);
    }
    // coração: mais forte e mais rápido quanto maior o perigo
    const target = Math.max(0, Math.min(1, this.danger()));
    this.tension += (target - this.tension) * 0.06;
    this.tensionBus.gain.setTargetAtTime(this.tension, now, 0.6);
    if (this.track && this.track !== 'loading') this.trackVolume(1.2);
    if (this.tension > 0.04) {
      if (this.nextBeat < now) this.nextBeat = now + 0.1;
      while (this.nextBeat < until) {
        this.heartbeat(this.nextBeat);
        this.nextBeat += 60 / (54 + this.tension * 46);
      }
    }
  }

  private begin(now: number) {
    const makers = [() => this.silencio(now), () => this.sinal(now), () => this.casco(now), () => this.deriva(now)];
    let i = Math.floor(Math.random() * makers.length);
    if (i === this.lastPiece) i = (i + 1) % makers.length;
    this.lastPiece = i;
    this.piece = makers[i]();
    this.pieceEnd = now + this.piece.dur;
  }

  // ─── Peças ─────────────────────────────────────────────────────────

  /** "Silêncio da Aurora": acordes menores que respiram e sinos distantes. */
  private silencio(t0: number): Piece {
    const chords = [[45, 48, 52, 59], [41, 45, 48, 52], [38, 41, 45, 48], [40, 43, 47, 50]];
    const bells = [69, 72, 74, 76, 79, 81];
    const step = 14;
    const n = 8;
    this.drone(t0, hz(33), step * n + 6, 0.05);
    let c = 0;
    let nextBell = t0 + rand(5, 9);
    return {
      nome: 'Silêncio da Aurora', dur: step * n + 4,
      tick: (until) => {
        while (c < n && t0 + c * step < until) {
          // de vez em quando o quarto acorde vira um mi com nona menor: algo não está certo
          const ch = c % 4 === 3 && Math.random() < 0.4 ? [40, 44, 47, 53] : chords[c % 4];
          this.pad(t0 + c * step, ch.map(hz), step + 4, 0.07, 900);
          c++;
        }
        while (nextBell < until && nextBell < t0 + step * n) {
          this.bell(nextBell, hz(pick(bells)), 0.05, rand(-0.6, 0.6));
          if (Math.random() < 0.3) this.bell(nextBell + rand(0.6, 1.4), hz(pick(bells)), 0.035, rand(-0.6, 0.6));
          nextBell += rand(4, 9);
        }
      },
    };
  }

  /** "Sinal perdido": caixinha de música desafinada em ré frígio, com um trítono ao fundo. */
  private sinal(t0: number): Piece {
    const scale = [62, 63, 65, 67, 69, 70, 72, 74, 75];
    const dur = 100;
    this.drone(t0, hz(38), dur + 6, 0.05);
    this.drone(t0 + 30, hz(44), 40, 0.022);
    let next = t0 + 2;
    let idx = 2;
    let left = 0;
    return {
      nome: 'Sinal perdido', dur,
      tick: (until) => {
        while (next < until && next < t0 + dur - 4) {
          if (left <= 0) { left = Math.floor(rand(4, 8)); idx = Math.floor(rand(0, scale.length)); }
          idx = Math.max(0, Math.min(scale.length - 1, idx + pick([-2, -1, 1, 1, 2, -3])));
          // às vezes uma nota "errada", meio tom fora
          const wrong = Math.random() < 0.08 ? pick([-1, 1]) : 0;
          this.musicBox(next, hz(scale[idx] + wrong), 0.06, rand(-0.5, 0.5));
          left--;
          next += left <= 0 ? rand(3, 6) : pick([0.55, 0.55, 0.8, 1.1]);
        }
      },
    };
  }

  /** "Casco": quase sem melodia. Metal rangendo, um gemido que desce e brilhos dissonantes. */
  private casco(t0: number): Piece {
    const dur = 90;
    this.drone(t0, hz(24), dur + 8, 0.07);
    this.drone(t0 + 10, hz(36.2), dur - 10, 0.025);
    let creak = t0 + rand(3, 6);
    let swell = t0 + rand(12, 18);
    let moan = t0 + rand(8, 14);
    return {
      nome: 'Casco', dur,
      tick: (until) => {
        const end = t0 + dur - 6;
        while (creak < until && creak < end) { this.creak(creak, 0.12); creak += rand(6, 12); }
        while (swell < until && swell < end) { this.cluster(swell, rand(8, 12), 0.018); swell += rand(15, 24); }
        while (moan < until && moan < end) { this.moan(moan, hz(pick([57, 58, 62, 63])), 0.04); moan += rand(12, 20); }
      },
    };
  }

  /** "Deriva": acordes em mi menor e uma voz solitária, como um teremim ao longe. */
  private deriva(t0: number): Piece {
    const chords = [[40, 47, 50, 54, 55], [36, 43, 47, 52], [33, 40, 43, 48], [35, 42, 45, 50]];
    const melody = [64, 66, 67, 69, 71, 74, 76];
    const step = 12;
    const n = 8;
    let c = 0;
    let next = t0 + 6;
    let idx = 4;
    let phrase = 0;
    return {
      nome: 'Deriva', dur: step * n + 4,
      tick: (until) => {
        while (c < n && t0 + c * step < until) { this.pad(t0 + c * step, chords[c % 4].map(hz), step + 4, 0.06, 1100); c++; }
        while (next < until && next < t0 + step * n - 4) {
          if (phrase <= 0) phrase = Math.floor(rand(3, 6));
          idx = Math.max(0, Math.min(melody.length - 1, idx + pick([-2, -1, -1, 1, 1, 2])));
          const d = rand(2, 3.8);
          this.voice(next, hz(melody[idx]), d, 0.05);
          phrase--;
          next += d + (phrase <= 0 ? rand(4, 8) : rand(0.2, 0.8));
        }
      },
    };
  }

  // ─── Instrumentos ──────────────────────────────────────────────────

  /** Envia para a mistura (seco) e para a reverberação. */
  private route(node: AudioNode, wet: number, pan = 0) {
    const ctx = this.ac;
    const p = ctx.createStereoPanner();
    p.pan.value = pan;
    node.connect(p);
    p.connect(this.bus);
    if (wet > 0) {
      const w = ctx.createGain();
      w.gain.value = wet;
      p.connect(w).connect(this.send);
    }
  }

  private envelope(g: GainNode, t: number, peak: number, attack: number, hold: number, release: number) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.setValueAtTime(peak, t + attack + hold);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + hold + release);
  }

  private osc(type: OscillatorType, f: number, t: number, end: number, dest: AudioNode, detune = 0) {
    const o = this.ac.createOscillator();
    o.type = type;
    o.frequency.value = f;
    o.detune.value = detune;
    o.connect(dest);
    o.start(t);
    o.stop(end);
    return o;
  }

  /** Acorde lento: serras desafinadas atrás de um filtro que abre e fecha. */
  private pad(t: number, freqs: number[], dur: number, level: number, bright: number) {
    const ctx = this.ac;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = 0.6;
    lp.frequency.setValueAtTime(bright * 0.45, t);
    lp.frequency.linearRampToValueAtTime(bright, t + dur * 0.45);
    lp.frequency.linearRampToValueAtTime(bright * 0.4, t + dur);
    const g = ctx.createGain();
    this.envelope(g, t, level, dur * 0.35, dur * 0.25, dur * 0.4);
    lp.connect(g);
    this.route(g, 0.7, rand(-0.3, 0.3));
    const per = 1 / (freqs.length * 2);
    for (const f of freqs) {
      for (const det of [-7, 7]) {
        const v = ctx.createGain();
        v.gain.value = per;
        v.connect(lp);
        this.osc('sawtooth', f, t, t + dur + 0.1, v, det + rand(-2, 2));
      }
    }
  }

  /** Sino de cristal: parciais inarmônicas que se apagam devagar. */
  private bell(t: number, f: number, level: number, pan: number) {
    const ctx = this.ac;
    const parts: [number, number, number][] = [[1, 1, 6], [2.76, 0.45, 3.5], [5.4, 0.22, 2], [8.93, 0.1, 1.2]];
    const g = ctx.createGain();
    g.gain.value = level;
    this.route(g, 1, pan);
    for (const [ratio, amp, decay] of parts) {
      const v = ctx.createGain();
      v.gain.setValueAtTime(0.0001, t);
      v.gain.exponentialRampToValueAtTime(amp, t + 0.01);
      v.gain.exponentialRampToValueAtTime(0.0001, t + decay);
      v.connect(g);
      this.osc('sine', f * ratio, t, t + decay + 0.1, v);
    }
  }

  /** Nota de caixinha de música, levemente desafinada e trêmula. */
  private musicBox(t: number, f: number, level: number, pan: number) {
    const ctx = this.ac;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(level, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 2.6);
    this.route(g, 0.85, pan);
    const wobble = ctx.createOscillator();
    wobble.frequency.value = rand(4, 6);
    const depth = ctx.createGain();
    depth.gain.value = 9;
    wobble.connect(depth);
    wobble.start(t);
    wobble.stop(t + 2.7);
    const detune = rand(-14, 14);
    for (const [mult, amp] of [[1, 1], [2, 0.3], [3, 0.12], [4.2, 0.05]] as const) {
      const v = ctx.createGain();
      v.gain.value = amp;
      v.connect(g);
      const o = this.osc('sine', f * mult, t, t + 2.7, v, detune);
      depth.connect(o.detune);
    }
  }

  /** Voz solitária: seno com vibrato que chega deslizando na nota. */
  private voice(t: number, f: number, dur: number, level: number) {
    const ctx = this.ac;
    const g = ctx.createGain();
    this.envelope(g, t, level, 0.9, Math.max(0.1, dur - 1.6), 1.8);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 1800;
    lp.connect(g);
    this.route(g, 0.8, rand(-0.4, 0.4));
    const vib = ctx.createOscillator();
    vib.frequency.value = rand(4.8, 5.8);
    const depth = ctx.createGain();
    depth.gain.setValueAtTime(0, t);
    depth.gain.linearRampToValueAtTime(f * 0.007, t + 1.2);
    vib.connect(depth);
    vib.start(t);
    vib.stop(t + dur + 2);
    for (const [type, amp] of [['sine', 0.8], ['triangle', 0.25]] as const) {
      const v = ctx.createGain();
      v.gain.value = amp;
      v.connect(lp);
      const o = this.osc(type, f * 0.985, t, t + dur + 2, v);
      o.frequency.exponentialRampToValueAtTime(f, t + 0.5);
      depth.connect(o.frequency);
    }
  }

  /** Zumbido grave com batimento lento (duas frequências quase iguais). */
  private drone(t: number, f: number, dur: number, level: number) {
    const ctx = this.ac;
    const g = ctx.createGain();
    this.envelope(g, t, level, 6, Math.max(0.1, dur - 14), 8);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 320;
    lp.connect(g);
    this.route(g, 0.35);
    for (const [mult, amp, type] of [[1, 0.5, 'sine'], [1.004, 0.5, 'sine'], [2, 0.18, 'triangle']] as const) {
      const v = ctx.createGain();
      v.gain.value = amp;
      v.connect(lp);
      this.osc(type, f * mult, t, t + dur + 0.2, v);
    }
  }

  /** Metal rangendo: ruído num filtro ressonante que desce. */
  private creak(t: number, level: number) {
    const ctx = this.ac;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 16;
    const len = rand(1.4, 3);
    bp.frequency.setValueAtTime(rand(380, 760), t);
    bp.frequency.exponentialRampToValueAtTime(rand(70, 140), t + len);
    const g = ctx.createGain();
    this.envelope(g, t, level, len * 0.3, len * 0.3, len * 0.4);
    src.connect(bp).connect(g);
    this.route(g, 0.8, rand(-0.8, 0.8));
    src.start(t, rand(0, 2));
    src.stop(t + len + 0.1);
  }

  /** Brilho agudo dissonante (notas meio tom umas das outras) que cresce e some. */
  private cluster(t: number, dur: number, level: number) {
    const ctx = this.ac;
    const g = ctx.createGain();
    this.envelope(g, t, level, dur * 0.5, dur * 0.1, dur * 0.4);
    this.route(g, 1, rand(-0.5, 0.5));
    const base = rand(84, 92);
    for (let i = 0; i < 4; i++) this.osc('sine', hz(base + i), t, t + dur + 0.1, g, rand(-6, 6));
  }

  /** Gemido distante: uma nota que escorrega meio tom para baixo. */
  private moan(t: number, f: number, level: number) {
    const ctx = this.ac;
    const dur = rand(4, 6);
    const g = ctx.createGain();
    this.envelope(g, t, level, 1.5, dur - 3, 1.5);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 900;
    lp.connect(g);
    this.route(g, 1, rand(-0.7, 0.7));
    const o = this.osc('triangle', f, t, t + dur + 0.1, lp);
    o.frequency.setValueAtTime(f, t + 1);
    o.frequency.exponentialRampToValueAtTime(f * 0.94, t + dur);
  }

  /** Batida dupla de coração (no canal de tensão). */
  private heartbeat(t: number) {
    const ctx = this.ac;
    for (const [dt, amp] of [[0, 0.22], [0.27, 0.14]] as const) {
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t + dt);
      g.gain.exponentialRampToValueAtTime(amp, t + dt + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dt + 0.32);
      g.connect(this.tensionBus);
      const o = this.osc('sine', 62, t + dt, t + dt + 0.35, g);
      o.frequency.setValueAtTime(62, t + dt);
      o.frequency.exponentialRampToValueAtTime(38, t + dt + 0.18);
    }
  }

  /** Ar da nave: sopro grave e constante, para nunca ficar mudo de verdade. */
  private air() {
    const ctx = this.ac;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 380;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 60;
    const g = ctx.createGain();
    g.gain.value = 0.022;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.05;
    const depth = ctx.createGain();
    depth.gain.value = 0.012;
    lfo.connect(depth).connect(g.gain);
    lfo.start();
    src.connect(lp).connect(hp).connect(g).connect(this.bus);
    src.start();
  }
}

/** Trilha única do jogo. */
export const music = new Music();
