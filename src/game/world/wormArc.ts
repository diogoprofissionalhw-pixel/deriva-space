import * as THREE from 'three';

/**
 * O bote das minhocas: a forma do corpo inteiro a cada instante, só a partir do
 * plano e do tempo (igual para quem hospeda e para os convidados, em qualquer FPS).
 *
 * O corpo é uma curva que sobe reta do buraco de saída, faz um arco e desce reta no
 * buraco de entrada. O que muda no tempo é quanto da curva já saiu do chão (`s`,
 * metros da saída até a cabeça) e quanto ela está dobrada (`bend`: pouco enquanto
 * ruge erguida, o arco inteiro quando cai). A posição vem de somar o ângulo ao longo
 * do corpo, então nunca há quina no pescoço nem pulo da cabeça entre as fases.
 */
export interface ArcPlan { x: number; z: number; fx: number; fz: number; D: number; H: number; y0: number; y1: number }

const ss = THREE.MathUtils.smoothstep;
/** Quanto do arco já está dobrado enquanto ela ruge erguida. */
const LEAN = 0.34;
/** Velocidade da cabeça ao entrar no chão, em relação à média da queda. */
const PUNCH = 1.8;
/** Tempo (s) em que ela freia da queda até a velocidade do mergulho. */
const BRAKE = 0.6;
/** Passo (m) da soma ao longo do corpo. */
const DS = 0.5;

export class WormArc {
  /** Raio do arco, trecho reto de subida, e a cabeça (m da saída) no chão da entrada e no fim da queda. */
  private a = 1; private up = 1; readonly sIn: number; private sEnd: number; private sLoom: number;
  readonly tr: number; readonly tl: number; readonly tf: number;
  /** Fim do bote e duração do mergulho (s). */
  readonly end: number; readonly sink: number;
  /** Metros da saída até a cabeça no último `at`. */
  s = 0;
  /** Costas da cabeça (o lado de fora da curva). */
  readonly dorsal = new THREE.Vector3(0, 1, 0);
  private vEnd: number;
  private fs: number[] = []; private ys: number[] = [];

  constructor(readonly p: ArcPlan, private R: number, private len: number, private S: number, loom: number, private speed: number) {
    this.a = p.D / 2;
    this.up = Math.max(p.H - this.a, p.y1 - p.y0 + 2, 3);
    this.sIn = this.up + Math.PI * this.a + this.up + p.y0 - p.y1;
    this.sEnd = this.sIn + R * 3;
    this.sLoom = this.up + this.a * 1.12;
    this.tr = 0.55 + R * 0.09;
    this.tl = loom;
    const fall = this.sEnd - this.sLoom;
    this.tf = Math.max(1.5, fall / (speed * 1.8));
    this.end = this.tr + this.tl + this.tf;
    this.vEnd = (PUNCH * fall) / this.tf;
    // até a ponta da cauda passar do chão
    this.sink = Math.max(1, (len - R * 3 + 3 - (this.vEnd - speed) * BRAKE) / speed);
  }

  /** Forma no instante `t` (s) do bote, ou do mergulho: ossos em `pts`, rumo da cabeça em `dir`. Devolve a abertura da boca. */
  at(t: number, sinking: boolean, pts: THREE.Vector3[], dir: THREE.Vector3): number {
    const { p, a, up, R } = this, { tr, tl, tf } = this;
    let s: number, bend = 1, bow = 0, sway = 0, open: number;
    if (sinking) {
      s = this.sEnd + this.speed * t + (this.vEnd - this.speed) * BRAKE * (1 - Math.exp(-t / BRAKE));
      open = Math.max(0.1, 0.95 - t * 0.6);
    } else if (t < tr) {
      const k = 1 - (1 - Math.max(0, t) / tr) ** 2.4;
      s = -2.5 * R + (this.sLoom + 2.5 * R) * k;
      bend = LEAN;
      open = 0.35 + 0.55 * k;
    } else if (t < tr + tl) {
      // erguida: joga a cabeça para trás rugindo, balança e se curva sobre a presa
      const q = t - tr, u = q / tl;
      s = this.sLoom;
      bend = LEAN;
      bow = -0.32 * Math.sin(Math.PI * Math.min(1, u / 0.6)) ** 2 + 0.55 * ss(u, 0.45, 1);
      sway = R * 0.55 * Math.sin(q * 2.6) * Math.sin(Math.PI * u) ** 2;
      open = 0.9 + 0.1 * Math.sin(q * 11);
    } else {
      const u = Math.min(1, (t - tr - tl) / tf);
      s = this.sLoom + (this.sEnd - this.sLoom) * ((3 - PUNCH) * u * u + (PUNCH - 2) * u ** 3);
      bend = LEAN + (1 - LEAN) * ss(u, 0, 0.62);
      bow = 0.55 * (1 - ss(u, 0, 0.5));
      open = 0.9 + 0.05 * ss(u, 0, 0.3);
    }
    this.s = s;
    // ângulo com a vertical a `x` m da saída (0 = subindo, π = descendo); a curva do
    // pescoço se espalha por 4 raios
    const neck = R * 4;
    const angle = (x: number) => {
      const w = Math.max(0, 1 - (s - x) / neck);
      return bend * Math.min(Math.PI, Math.max(0, (x - up) / a)) + bow * w * w;
    };
    const N = Math.max(0, Math.ceil(s / DS)), h = N ? s / N : 0;
    const fs = this.fs, ys = this.ys;
    fs[0] = 0; ys[0] = p.y0;
    for (let i = 0; i < N; i++) {
      const al = angle((i + 0.5) * h);
      fs[i + 1] = fs[i] + Math.sin(al) * h;
      ys[i + 1] = ys[i] + Math.cos(al) * h;
    }
    const top = up + a, side = (y: number) => sway * Math.max(0, (y - p.y0) / top) ** 2;
    const put = (x: number, out: THREE.Vector3) => {
      let f = 0, y = p.y0 + x;
      if (x > 0 && N) {
        const k = Math.min(N - 1, Math.floor(x / h)), e = x / h - k;
        f = fs[k] + (fs[k + 1] - fs[k]) * e;
        y = ys[k] + (ys[k + 1] - ys[k]) * e;
      }
      const d = side(y);
      out.set(p.x + p.fx * f + p.fz * d, y, p.z + p.fz * f - p.fx * d);
    };
    for (let i = 0; i < pts.length; i++) put(s - i * this.S, pts[i]);
    const al = s > 0 ? angle(s) : 0, sn = Math.sin(al), cs = Math.cos(al);
    const tilt = (2 * sway * Math.max(0, pts[0].y - p.y0) * cs) / (top * top);
    dir.set(p.fx * sn + p.fz * tilt, cs, p.fz * sn - p.fx * tilt).normalize();
    this.dorsal.set(-p.fx * cs, sn, -p.fz * cs).addScaledVector(dir, -(-(p.fx * dir.x + p.fz * dir.z) * cs + sn * dir.y)).normalize();
    return open;
  }
}
