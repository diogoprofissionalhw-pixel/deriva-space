/**
 * Resolução automática: mede o tempo dos quadros e ajusta a resolução da imagem
 * aos poucos, para o jogo ficar fluido em qualquer aparelho. Só mexe na
 * resolução (nunca no que existe no mundo) e desiste quando ela não é o gargalo.
 */
const SLOW = 1000 / 47, FAST = 1000 / 56, STEP = 0.1;

export class AutoRes {
  /** Multiplica a resolução da qualidade escolhida. */
  scale = 1;
  private min = 0.6;
  private max = 1;
  private last = 0;
  private dts: number[] = [];
  private slow = 0;
  private fast = 0;
  /** Espera (ms do relógio) antes de voltar a mexer. */
  private wait = 0;
  /** Teto que já se mostrou pesado demais, e até quando vale. */
  private cap = Infinity;
  private capUntil = 0;
  private upAt = -1e9;
  /** Reduções seguidas: resolução e tempo de quadro de antes da primeira. */
  private from: { scale: number; dt: number } | null = null;

  constructor(private changed: () => void) {}

  /** Troca de qualidade: recomeça de 1× dentro dos limites novos. */
  reset(min: number, max: number) {
    this.min = min; this.max = max; this.scale = 1;
    this.dts = []; this.slow = this.fast = 0; this.cap = Infinity; this.from = null;
    this.wait = performance.now() + 4000;
  }

  /** Chamado uma vez por quadro. */
  frame(now: number) {
    const dt = now - this.last;
    this.last = now;
    // travada isolada (pouso, aba escondida, carregamento): não conta
    if (dt > 250 || dt <= 0 || document.hidden) { this.dts = []; return; }
    if (now < this.wait) return;
    this.dts.push(dt);
    let sum = 0;
    for (const d of this.dts) sum += d;
    if (sum < 1000) return;
    const med = [...this.dts].sort((a, b) => a - b)[this.dts.length >> 1];
    this.dts = [];
    this.slow = med > SLOW ? this.slow + 1 : 0;
    this.fast = med < FAST ? this.fast + 1 : 0;
    if (this.slow >= 2) {
      this.slow = 0;
      // subiu há pouco e pesou: esse é o teto por um tempo
      if (now - this.upAt < 8000) { this.cap = this.scale - STEP / 2; this.capUntil = now + 90000; }
      if (this.scale <= this.min + 0.01) {
        // já no mínimo e nada melhorou (aparelho travado em 30 quadros ou gargalo no
        // processador): devolve a nitidez e só tenta de novo bem depois
        if (this.from && med > this.from.dt * 0.93) { this.set(this.from.scale); this.wait = now + 300000; }
        this.from = null;
        return;
      }
      this.from ??= { scale: this.scale, dt: med };
      this.set(this.scale - STEP);
    } else if (this.fast >= 6) {
      this.fast = 0;
      this.from = null;
      if (now > this.capUntil) this.cap = Infinity;
      const s = Math.min(this.max, this.scale + STEP);
      if (s <= this.cap && s > this.scale + 0.01) { this.upAt = now; this.set(s); }
    }
  }

  private set(s: number) {
    s = Math.round(Math.min(this.max, Math.max(this.min, s)) * 100) / 100;
    if (s === this.scale) return;
    this.scale = s;
    this.wait = performance.now() + 700;
    this.changed();
  }
}
