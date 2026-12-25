import { config } from '../core/Settings';

/**
 * Som dos planetas, gerado na hora com Web Audio (sem arquivos): vento,
 * insetos, chamados de coisas ao longe e as naves de Hydra (metal rangendo,
 * batidas atrás da escotilha soldada e o rádio pedindo socorro).
 * Segue a opção "Som ambiente" das configurações.
 */
export class SurfaceSound {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private verb: DelayNode | null = null;
  private quakeGain: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private planet = '';
  private callTimer = 0;

  start(planet: string) {
    this.stop();
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    let ctx: AudioContext;
    try { ctx = new AC(); } catch { return; }
    this.ctx = ctx;
    this.planet = planet;
    const now = ctx.currentTime;
    const master = ctx.createGain();
    master.gain.setValueAtTime(0, now);
    master.gain.linearRampToValueAtTime(this.volume, now + 4);
    master.connect(ctx.destination);
    this.master = master;
    // eco longo e escuro (lugar grande e vazio)
    const verb = ctx.createDelay(2);
    verb.delayTime.value = 0.62;
    const fb = ctx.createGain();
    fb.gain.value = 0.55;
    const damp = ctx.createBiquadFilter();
    damp.type = 'lowpass';
    damp.frequency.value = 1400;
    verb.connect(damp).connect(fb).connect(verb);
    const wet = ctx.createGain();
    wet.gain.value = 0.5;
    damp.connect(wet).connect(master);
    this.verb = verb;

    const len = ctx.sampleRate * 3;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.noise = buf;

    // fundo: vento uivando (Hydra), chiado de insetos e drone (Vesper), vento largo e grave com areia (Cinza)
    const bed = ctx.createBufferSource();
    bed.buffer = buf;
    bed.loop = true;
    const f = ctx.createBiquadFilter();
    const g = ctx.createGain();
    const lfo = ctx.createOscillator();
    const lfoG = ctx.createGain();
    if (planet === 'hydra') {
      f.type = 'bandpass'; f.frequency.value = 650; f.Q.value = 5; g.gain.value = 0.09;
      lfo.frequency.value = 0.09; lfoG.gain.value = 380; lfo.connect(lfoG).connect(f.frequency);
    } else if (planet === 'vesper') {
      f.type = 'bandpass'; f.frequency.value = 3200; f.Q.value = 1.2; g.gain.value = 0.02;
      lfo.frequency.value = 6.5; lfoG.gain.value = 0.012; lfo.connect(lfoG).connect(g.gain);
    } else if (planet === 'alisia') {
      // brisa mansa nas folhas
      f.type = 'bandpass'; f.frequency.value = 900; f.Q.value = 0.7; g.gain.value = 0.022;
      lfo.frequency.value = 0.11; lfoG.gain.value = 420; lfo.connect(lfoG).connect(f.frequency);
    } else {
      f.type = 'bandpass'; f.frequency.value = 380; f.Q.value = 1.6; g.gain.value = 0.1;
      lfo.frequency.value = 0.07; lfoG.gain.value = 210; lfo.connect(lfoG).connect(f.frequency);
    }
    lfo.start();
    bed.connect(f).connect(g).connect(master);
    bed.start();
    const drone = ctx.createOscillator();
    drone.type = 'sawtooth';
    drone.frequency.value = planet === 'vesper' ? 41.2 : planet === 'hydra' ? 49 : 36.7;
    const dl = ctx.createBiquadFilter();
    dl.type = 'lowpass'; dl.frequency.value = 160;
    const dg = ctx.createGain();
    dg.gain.value = planet === 'alisia' ? 0 : 0.035;
    drone.connect(dl).connect(dg).connect(master);
    drone.start();


    // tremor do chão (minhocas embaixo da terra): ronco grave que pulsa
    const quake = ctx.createGain();
    quake.gain.value = 0;
    const qs = ctx.createBufferSource();
    qs.buffer = buf;
    qs.loop = true;
    const ql = ctx.createBiquadFilter();
    ql.type = 'lowpass'; ql.frequency.value = 75; ql.Q.value = 1.4;
    const qn = ctx.createGain();
    qn.gain.value = 1.4;
    qs.connect(ql).connect(qn).connect(quake);
    qs.start();
    const qo = ctx.createOscillator();
    qo.type = 'sine'; qo.frequency.value = 31;
    const qog = ctx.createGain();
    qog.gain.value = 0.35;
    const qlfo = ctx.createOscillator(), qlg = ctx.createGain();
    qlfo.frequency.value = 2.3; qlg.gain.value = 0.25;
    qlfo.connect(qlg).connect(qog.gain);
    qo.connect(qog).connect(quake);
    qo.start(); qlfo.start();
    quake.connect(master);
    this.quakeGain = quake;
    this.callTimer = 6 + Math.random() * 8;
    if (ctx.state === 'suspended') {
      const go = () => { void ctx.resume(); window.removeEventListener('pointerdown', go, true); window.removeEventListener('keydown', go, true); };
      window.addEventListener('pointerdown', go, true);
      window.addEventListener('keydown', go, true);
      void ctx.resume();
    }
  }

  stop() {
    const ctx = this.ctx;
    if (!ctx) return;
    this.ctx = null;
    const m = this.master;
    this.master = this.verb = this.quakeGain = null;
    if (m) {
      m.gain.cancelScheduledValues(ctx.currentTime);
      m.gain.setValueAtTime(m.gain.value, ctx.currentTime);
      m.gain.linearRampToValueAtTime(0, ctx.currentTime + 1.2);
    }
    setTimeout(() => { void ctx.close(); }, 1400);
  }

  private get volume() { return config.ambience ? 0.55 : 0; }

  update(dt: number) {
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    this.master.gain.setTargetAtTime(this.volume, ctx.currentTime, 0.5);
    this.callTimer -= dt;
    if (this.callTimer <= 0) {
      this.callTimer = this.planet === 'alisia' ? 3 + Math.random() * 7 : 14 + Math.random() * 22;
      this.call();
    }
  }

  /** Saída com posição esquerda/direita aleatória (coisas ao longe). */
  private out(pan: number, gain: number): GainNode | null {
    const ctx = this.ctx;
    if (!ctx || !this.master || !this.verb) return null;
    const g = ctx.createGain();
    g.gain.value = gain;
    const p = ctx.createStereoPanner();
    p.pan.value = pan;
    g.connect(p);
    p.connect(this.master);
    p.connect(this.verb);
    return g;
  }

  /** Um chamado ao longe: gemido metálico (Cinza), canto grave (Hydra), estalos (Vesper). */
  private call() {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime, pan = Math.random() * 1.8 - 0.9;
    const out = this.out(pan, 0.55);
    if (!out) return;
    if (this.planet === 'alisia') {
      // pássaro: frase de assobios curtos, cada vez uma melodia
      const base = 1500 + Math.random() * 1500, n = 2 + Math.floor(Math.random() * 5), vol = 0.05 + Math.random() * 0.05;
      let ti = t;
      for (let i = 0; i < n; i++) {
        const d = 0.07 + Math.random() * 0.14, f0 = base * (0.8 + Math.random() * 0.5), o = ctx.createOscillator(), e = ctx.createGain();
        o.type = 'sine';
        o.frequency.setValueAtTime(f0, ti);
        o.frequency.exponentialRampToValueAtTime(f0 * (0.75 + Math.random() * 0.6), ti + d);
        e.gain.setValueAtTime(0.0001, ti);
        e.gain.exponentialRampToValueAtTime(vol, ti + 0.02);
        e.gain.exponentialRampToValueAtTime(0.0001, ti + d);
        o.connect(e).connect(out);
        o.start(ti); o.stop(ti + d + 0.02);
        ti += d + 0.03 + Math.random() * 0.12;
      }
    } else if (this.planet === 'hydra') {
      const o = ctx.createOscillator();
      o.type = 'sine';
      const f0 = 230 + Math.random() * 80;
      o.frequency.setValueAtTime(f0, t);
      o.frequency.exponentialRampToValueAtTime(f0 * 0.62, t + 3.8);
      const vib = ctx.createOscillator(), vg = ctx.createGain();
      vib.frequency.value = 4.5; vg.gain.value = 7;
      vib.connect(vg).connect(o.frequency);
      const e = ctx.createGain();
      e.gain.setValueAtTime(0, t);
      e.gain.linearRampToValueAtTime(0.12, t + 1.2);
      e.gain.exponentialRampToValueAtTime(0.0001, t + 4.4);
      o.connect(e).connect(out);
      o.start(t); vib.start(t); o.stop(t + 4.6); vib.stop(t + 4.6);
    } else if (this.planet === 'vesper') {
      const n = 6 + Math.floor(Math.random() * 9);
      for (let i = 0; i < n; i++) {
        const s = ctx.createBufferSource();
        s.buffer = this.noise;
        const hp = ctx.createBiquadFilter();
        hp.type = 'bandpass'; hp.frequency.value = 2200 + Math.random() * 1800; hp.Q.value = 6;
        const e = ctx.createGain();
        const ti = t + i * (0.05 + Math.random() * 0.04);
        e.gain.setValueAtTime(0.5, ti);
        e.gain.exponentialRampToValueAtTime(0.0001, ti + 0.035);
        s.connect(hp).connect(e).connect(out);
        s.start(ti, Math.random() * 2, 0.05);
      }
      const croak = ctx.createOscillator();
      croak.type = 'square';
      croak.frequency.setValueAtTime(85, t + 0.8);
      croak.frequency.linearRampToValueAtTime(62, t + 1.6);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass'; lp.frequency.value = 300;
      const ce = ctx.createGain();
      ce.gain.setValueAtTime(0, t + 0.8);
      ce.gain.linearRampToValueAtTime(0.08, t + 0.95);
      ce.gain.exponentialRampToValueAtTime(0.0001, t + 1.8);
      croak.connect(lp).connect(ce).connect(out);
      croak.start(t + 0.8); croak.stop(t + 1.9);
    } else {
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass'; bp.Q.value = 9;
      bp.frequency.setValueAtTime(280, t);
      bp.frequency.exponentialRampToValueAtTime(820, t + 2.2);
      bp.frequency.exponentialRampToValueAtTime(240, t + 3.6);
      const e = ctx.createGain();
      e.gain.setValueAtTime(0, t);
      e.gain.linearRampToValueAtTime(0.22, t + 0.9);
      e.gain.exponentialRampToValueAtTime(0.0001, t + 3.8);
      for (const fr of [68, 71.3, 103]) {
        const o = ctx.createOscillator();
        o.type = 'sawtooth'; o.frequency.value = fr;
        o.connect(bp);
        o.start(t); o.stop(t + 3.9);
      }
      bp.connect(e).connect(out);
    }
  }

  /** Estrondo grave no chão (o chefe de Hydra), com volume e atraso. */
  boom(vol: number, delay: number) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime + delay;
    const out = this.out((Math.random() - 0.5) * 0.6, vol);
    if (!out) return;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(58, t);
    o.frequency.exponentialRampToValueAtTime(24, t + 1.2);
    const e = ctx.createGain();
    e.gain.setValueAtTime(0.0001, t);
    e.gain.exponentialRampToValueAtTime(0.7, t + 0.04);
    e.gain.exponentialRampToValueAtTime(0.0001, t + 1.8);
    o.connect(e).connect(out);
    o.start(t); o.stop(t + 1.9);
    const s = ctx.createBufferSource();
    s.buffer = this.noise;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 180;
    const ne = ctx.createGain();
    ne.gain.setValueAtTime(0.5, t);
    ne.gain.exponentialRampToValueAtTime(0.0001, t + 1.1);
    s.connect(lp).connect(ne).connect(out);
    s.start(t, 0, 1.2);
  }

  /** Susto: acorde dissonante agudo que cresce e some. */
  sting(vol: number) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    const out = this.out(0, vol * 0.5);
    if (!out) return;
    for (const fr of [932, 988, 1397, 2093]) {
      const o = ctx.createOscillator();
      o.type = fr > 1500 ? 'sine' : 'triangle';
      o.frequency.setValueAtTime(fr, t);
      o.frequency.linearRampToValueAtTime(fr * 0.97, t + 1.6);
      const e = ctx.createGain();
      e.gain.setValueAtTime(0, t);
      e.gain.linearRampToValueAtTime(0.09, t + 0.06);
      e.gain.exponentialRampToValueAtTime(0.0001, t + 1.7);
      o.connect(e).connect(out);
      o.start(t); o.stop(t + 1.8);
    }
  }

  /** Tremor das minhocas por baixo da terra: 0 nada, ~1,5 em cima. */
  quake(k: number) {
    const ctx = this.ctx;
    if (!ctx || !this.quakeGain) return;
    this.quakeGain.gain.setTargetAtTime(Math.min(1.5, k) * 0.45, ctx.currentTime, 0.25);
  }

  /** Rugido da minhoca da morte (a rei é mais grave); `dying` = o último, descendo. */
  roar(vol: number, king: boolean, dying = false) {
    const ctx = this.ctx;
    if (!ctx || vol <= 0.01) return;
    const t = ctx.currentTime;
    const out = this.out((Math.random() - 0.5) * 0.5, vol);
    if (!out) return;
    const len = dying ? 3.6 : 2.6;
    // garganta: serras graves com tremor molhado
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.Q.value = 6;
    lp.frequency.setValueAtTime(260, t);
    lp.frequency.exponentialRampToValueAtTime(1300, t + 0.45);
    lp.frequency.exponentialRampToValueAtTime(dying ? 180 : 420, t + len);
    const trem = ctx.createGain();
    const tl = ctx.createOscillator(), tg = ctx.createGain();
    tl.frequency.value = king ? 17 : 23; tg.gain.value = 0.45;
    trem.gain.value = 0.6;
    tl.connect(tg).connect(trem.gain);
    const e = ctx.createGain();
    e.gain.setValueAtTime(0.0001, t);
    e.gain.exponentialRampToValueAtTime(0.55, t + 0.25);
    e.gain.setValueAtTime(0.55, t + len * 0.55);
    e.gain.exponentialRampToValueAtTime(0.0001, t + len);
    const base = king ? 38 : 52;
    for (const k of [1, 1.06, 1.51, 2.02]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(base * k, t);
      o.frequency.linearRampToValueAtTime(base * k * (dying ? 0.55 : 0.82), t + len);
      o.connect(lp);
      o.start(t); o.stop(t + len + 0.1);
    }
    tl.start(t); tl.stop(t + len + 0.1);
    lp.connect(trem).connect(e).connect(out);
    // chiado agudo por cima (ar passando pelos dentes)
    const n = ctx.createBufferSource();
    n.buffer = this.noise;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass'; bp.Q.value = 3;
    bp.frequency.setValueAtTime(king ? 1400 : 2100, t);
    bp.frequency.exponentialRampToValueAtTime(king ? 700 : 1100, t + len);
    const ne = ctx.createGain();
    ne.gain.setValueAtTime(0.0001, t);
    ne.gain.exponentialRampToValueAtTime(0.22, t + 0.15);
    ne.gain.exponentialRampToValueAtTime(0.0001, t + len * 0.9);
    n.connect(bp).connect(ne).connect(out);
    n.start(t, Math.random(), len);
  }

  /** O chão estourando (a minhoca saindo ou entrando): pancada e terra caindo. */
  erupt(vol: number, king: boolean) {
    const ctx = this.ctx;
    if (!ctx || vol <= 0.01) return;
    const t = ctx.currentTime;
    const out = this.out((Math.random() - 0.5) * 0.4, vol);
    if (!out) return;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(king ? 48 : 62, t);
    o.frequency.exponentialRampToValueAtTime(22, t + 1.4);
    const e = ctx.createGain();
    e.gain.setValueAtTime(0.0001, t);
    e.gain.exponentialRampToValueAtTime(0.9, t + 0.03);
    e.gain.exponentialRampToValueAtTime(0.0001, t + 1.8);
    o.connect(e).connect(out);
    o.start(t); o.stop(t + 1.9);
    const s = ctx.createBufferSource();
    s.buffer = this.noise;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(900, t);
    lp.frequency.exponentialRampToValueAtTime(140, t + 2.5);
    const ne = ctx.createGain();
    ne.gain.setValueAtTime(0.7, t);
    ne.gain.exponentialRampToValueAtTime(0.0001, t + 2.8);
    s.connect(lp).connect(ne).connect(out);
    s.start(t, 0, 2.9);
  }

  /** Metal do casco rangendo com o frio: gemido grave que prende e solta. */
  creak(vol: number, pan: number) {
    const ctx = this.ctx;
    if (!ctx || vol <= 0.01) return;
    const t = ctx.currentTime, len = 1.2 + Math.random() * 1.8;
    const out = this.out(pan, vol);
    if (!out) return;
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    const f0 = 50 + Math.random() * 70;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.linearRampToValueAtTime(f0 * (0.7 + Math.random() * 0.7), t + len);
    // atrito: o som some e volta rápido, sem ritmo certo
    const am = ctx.createGain();
    am.gain.value = 0.5;
    const lfo = ctx.createOscillator(), lg = ctx.createGain();
    lfo.type = 'square'; lfo.frequency.value = 9 + Math.random() * 16; lg.gain.value = 0.5;
    lfo.connect(lg).connect(am.gain);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass'; bp.Q.value = 8;
    bp.frequency.setValueAtTime(380 + Math.random() * 500, t);
    bp.frequency.linearRampToValueAtTime(240 + Math.random() * 700, t + len);
    const e = ctx.createGain();
    e.gain.setValueAtTime(0.0001, t);
    e.gain.exponentialRampToValueAtTime(0.5, t + 0.35);
    e.gain.setValueAtTime(0.5, t + len * 0.7);
    e.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(bp).connect(am).connect(e).connect(out);
    o.start(t); lfo.start(t); o.stop(t + len + 0.05); lfo.stop(t + len + 0.05);
  }

  /** Batidas abafadas numa porta de metal (do outro lado), num ritmo torto. */
  knock(vol: number, n: number, pan: number) {
    const ctx = this.ctx;
    if (!ctx || vol <= 0.01) return;
    const out = this.out(pan, vol);
    if (!out) return;
    let ti = ctx.currentTime + 0.05;
    for (let i = 0; i < n; i++) {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.setValueAtTime(105, ti);
      o.frequency.exponentialRampToValueAtTime(46, ti + 0.2);
      const e = ctx.createGain();
      e.gain.setValueAtTime(0.0001, ti);
      e.gain.exponentialRampToValueAtTime(0.9, ti + 0.008);
      e.gain.exponentialRampToValueAtTime(0.0001, ti + 0.3);
      o.connect(e).connect(out);
      o.start(ti); o.stop(ti + 0.32);
      const s = ctx.createBufferSource();
      s.buffer = this.noise;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass'; lp.frequency.value = 520;
      const ne = ctx.createGain();
      ne.gain.setValueAtTime(0.7, ti);
      ne.gain.exponentialRampToValueAtTime(0.0001, ti + 0.12);
      s.connect(lp).connect(ne).connect(out);
      s.start(ti, Math.random() * 2, 0.14);
      // a chapa vibrando depois da pancada
      const ring = ctx.createOscillator();
      ring.type = 'triangle'; ring.frequency.value = 170 + Math.random() * 50;
      const re = ctx.createGain();
      re.gain.setValueAtTime(0.06, ti);
      re.gain.exponentialRampToValueAtTime(0.0001, ti + 0.7);
      ring.connect(re).connect(out);
      ring.start(ti); ring.stop(ti + 0.75);
      ti += 0.3 + Math.random() * 0.25 + (i === 1 ? 0.35 : 0);
    }
  }

  /** O rádio da nave ainda pedindo socorro: · · · — — — · · · no meio do chiado. */
  sos(vol: number, pan: number) {
    const ctx = this.ctx;
    if (!ctx || vol <= 0.01) return;
    const out = this.out(pan, vol);
    if (!out) return;
    const t = ctx.currentTime, dot = 0.085;
    let ti = t + 0.15;
    const lp = ctx.createBiquadFilter();
    lp.type = 'bandpass'; lp.frequency.value = 1100; lp.Q.value = 1.4;
    lp.connect(out);
    for (const k of [1, 1, 1, 0, 3, 3, 3, 0, 1, 1, 1]) {
      if (!k) { ti += dot * 2; continue; }
      const o = ctx.createOscillator();
      o.type = 'square'; o.frequency.value = 820;
      const e = ctx.createGain();
      e.gain.setValueAtTime(0.0001, ti);
      e.gain.linearRampToValueAtTime(0.08, ti + 0.006);
      e.gain.setValueAtTime(0.08, ti + dot * k - 0.01);
      e.gain.linearRampToValueAtTime(0.0001, ti + dot * k);
      o.connect(e).connect(lp);
      o.start(ti); o.stop(ti + dot * k + 0.02);
      ti += dot * k + dot;
    }
    // chiado do rádio por baixo
    const s = ctx.createBufferSource();
    s.buffer = this.noise;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass'; bp.frequency.value = 1700; bp.Q.value = 0.8;
    const ne = ctx.createGain();
    ne.gain.setValueAtTime(0.0001, t);
    ne.gain.linearRampToValueAtTime(0.035, t + 0.12);
    ne.gain.setValueAtTime(0.035, ti);
    ne.gain.linearRampToValueAtTime(0.0001, ti + 0.25);
    s.connect(bp).connect(ne).connect(out);
    s.start(t, Math.random(), ti - t + 0.3);
  }
}
