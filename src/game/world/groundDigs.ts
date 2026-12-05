import * as THREE from 'three';

/**
 * O que os jogadores cavaram no chão dos planetas: uma grade fina (0,4 m) de
 * profundidades, em blocos de 32×32 pontos, nas coordenadas do mapa do planeta
 * (fixas entre pousos). `offset` é somado à altura do chão (`Surface.heightAt`).
 * Quem hospeda manda: cada bloco tem uma versão, e o convidado pede os blocos
 * que mudaram (ver `Digging`).
 */
export const DIG_STEP = 0.4;
const CS = 32;
/** O mais fundo que dá para cavar (m abaixo do chão original). */
export const DIG_MAX = 6;

export interface DigChunk { d: Float32Array; v: number }
/** Blocos salvos: chave → profundidades em cm (zeros em sequência viram "zN"). */
export type DigMarks = Record<string, Record<string, string>>;

const keyOf = (ci: number, cj: number) => (ci + 4096) * 8192 + (cj + 4096);
const SOIL = new THREE.Color();

export class GroundDigs {
  /** Por planeta. */
  planets: Record<string, Map<number, DigChunk>> = {};
  /** Muda a cada escavação (a rede só reenvia quando muda). */
  version = 0;
  private cur: Map<number, DigChunk> | null = null;
  /** Mundo → mapa: u = x + du. */
  private du = 0;
  private dv = 0;
  private last: DigChunk | null = null;
  private lastKey = -1;

  /** Pousou: passa a usar o que foi cavado neste planeta. */
  enter(planet: string, du: number, dv: number) {
    this.cur = (this.planets[planet] ??= new Map());
    this.du = du;
    this.dv = dv;
    this.lastKey = -1;
  }

  leave() { this.cur = null; this.lastKey = -1; }

  get chunks() { return this.cur; }

  private vertex(I: number, J: number): number {
    const ci = Math.floor(I / CS), cj = Math.floor(J / CS), k = keyOf(ci, cj);
    let c: DigChunk | null | undefined;
    if (k === this.lastKey) c = this.last;
    else { c = this.cur!.get(k) ?? null; this.last = c; this.lastKey = k; }
    return c ? c.d[(I - ci * CS) * CS + (J - cj * CS)] : 0;
  }

  /** Quanto o chão desceu em (x, z) (≤ 0). */
  offset(x: number, z: number): number {
    if (!this.cur || !this.cur.size) return 0;
    const u = (x + this.du) / DIG_STEP, v = (z + this.dv) / DIG_STEP;
    const I = Math.floor(u), J = Math.floor(v), a = u - I, b = v - J;
    const h00 = this.vertex(I, J), h10 = this.vertex(I + 1, J), h01 = this.vertex(I, J + 1), h11 = this.vertex(I + 1, J + 1);
    if (!h00 && !h10 && !h01 && !h11) return 0;
    return (h00 * (1 - a) + h10 * a) * (1 - b) + (h01 * (1 - a) + h11 * a) * b;
  }

  /** Terra recém-revirada: mais escura e com mais cor quanto mais fundo. */
  tint(x: number, z: number, c: THREE.Color) {
    const d = this.offset(x, z);
    if (d > -0.02) return;
    const k = Math.min(1, -d / 1.6);
    SOIL.copy(c).multiplyScalar(0.55);
    SOIL.offsetHSL(0, 0.08, 0);
    c.lerp(SOIL, 0.25 + k * 0.4);
  }

  /**
   * Cava uma tigela de raio `r` e `amount` m no meio, até `DIG_MAX`. Devolve o volume
   * tirado (m³). `before` guarda uma cópia dos blocos antes da primeira mudança
   * (para pedras e recursos acompanharem o chão).
   */
  brush(x: number, z: number, r: number, amount: number, before?: Map<number, Float32Array | null>): number {
    if (!this.cur) return 0;
    const u = (x + this.du) / DIG_STEP, v = (z + this.dv) / DIG_STEP, R = r / DIG_STEP;
    let vol = 0;
    const touched = new Set<DigChunk>();
    for (let I = Math.ceil(u - R); I <= Math.floor(u + R); I++) for (let J = Math.ceil(v - R); J <= Math.floor(v + R); J++) {
      const q = ((I - u) ** 2 + (J - v) ** 2) / (R * R);
      if (q >= 1) continue;
      const ci = Math.floor(I / CS), cj = Math.floor(J / CS), k = keyOf(ci, cj);
      let c = this.cur.get(k);
      if (before && !before.has(k)) before.set(k, c ? c.d.slice() : null);
      const i = (I - ci * CS) * CS + (J - cj * CS);
      const old = c ? c.d[i] : 0;
      const next = Math.max(-DIG_MAX, old - amount * (1 - q) * (1 - q));
      if (next >= old) continue;
      if (!c) { c = { d: new Float32Array(CS * CS), v: 0 }; this.cur.set(k, c); this.lastKey = -1; }
      c.d[i] = next;
      vol += (old - next) * DIG_STEP * DIG_STEP;
      touched.add(c);
    }
    for (const c of touched) c.v++;
    if (touched.size) this.version++;
    return vol;
  }

  /** Altura de antes num ponto, com a cópia guardada por `brush`. */
  offsetBefore(x: number, z: number, before: Map<number, Float32Array | null>): number {
    if (!this.cur) return 0;
    const u = (x + this.du) / DIG_STEP, v = (z + this.dv) / DIG_STEP;
    const I = Math.floor(u), J = Math.floor(v), a = u - I, b = v - J;
    const at = (P: number, Q: number) => {
      const ci = Math.floor(P / CS), cj = Math.floor(Q / CS), k = keyOf(ci, cj);
      const d = before.has(k) ? before.get(k) : this.cur!.get(k)?.d;
      return d ? d[(P - ci * CS) * CS + (Q - cj * CS)] : 0;
    };
    return (at(I, J) * (1 - a) + at(I + 1, J) * a) * (1 - b) + (at(I, J + 1) * (1 - a) + at(I + 1, J + 1) * a) * b;
  }

  /** Área (mundo) de um bloco: [x, z, raio]. */
  area(k: number): [number, number, number] {
    const ci = Math.floor(k / 8192) - 4096, cj = (k % 8192) - 4096;
    const half = (CS * DIG_STEP) / 2;
    return [ci * CS * DIG_STEP + half - this.du, cj * CS * DIG_STEP + half - this.dv, half * Math.SQRT2 + 1];
  }

  /** Áreas de todos os blocos cavados neste planeta. */
  areas(): [number, number, number][] {
    return this.cur ? [...this.cur.keys()].map((k) => this.area(k)) : [];
  }

  // ─── Rede ──────────────────────────────────────────────────────────
  /** Para o convidado: [versão, chave, versão do bloco, ...]. */
  snapshot(): number[] {
    const out = [this.version];
    if (this.cur) for (const [k, c] of this.cur) out.push(k, c.v);
    return out;
  }

  /** Convidado: blocos que precisa pedir (e os que sumiram do lado de quem hospeda). */
  diff(snap: number[]): { need: number[]; gone: number[] } {
    const need: number[] = [], gone: number[] = [];
    if (!this.cur) return { need, gone };
    const host = new Map<number, number>();
    for (let i = 1; i + 1 < snap.length; i += 2) host.set(snap[i], snap[i + 1]);
    for (const [k, v] of host) if (this.cur.get(k)?.v !== v) need.push(k);
    for (const k of this.cur.keys()) if (!host.has(k)) gone.push(k);
    return { need, gone };
  }

  /** Convidado: troca um bloco pelo de quem hospeda (`null` = apagar). Devolve a cópia de antes. */
  setChunk(k: number, data: string | null, v: number, before: Map<number, Float32Array | null>) {
    if (!this.cur) return;
    const c = this.cur.get(k);
    if (!before.has(k)) before.set(k, c ? c.d.slice() : null);
    if (data === null) this.cur.delete(k);
    else this.cur.set(k, { d: decode(data), v });
    this.lastKey = -1;
  }

  /** O convidado cavou antes da resposta de quem hospeda: o bloco vai ser pedido de novo. Devolve as chaves. */
  dirty(x: number, z: number, r: number): number[] {
    const out: number[] = [];
    if (!this.cur) return out;
    const u = (x + this.du) / DIG_STEP, v = (z + this.dv) / DIG_STEP, R = r / DIG_STEP + 1;
    for (let ci = Math.floor((u - R) / CS); ci <= Math.floor((u + R) / CS); ci++) for (let cj = Math.floor((v - R) / CS); cj <= Math.floor((v + R) / CS); cj++) {
      const k = keyOf(ci, cj), c = this.cur.get(k);
      if (c) { c.v = -1; out.push(k); }
    }
    return out;
  }

  encodeChunk(k: number): string | null {
    const c = this.cur?.get(k);
    return c ? encode(c.d) : null;
  }

  // ─── Salvar ────────────────────────────────────────────────────────
  save(): DigMarks {
    const out: DigMarks = {};
    for (const [p, m] of Object.entries(this.planets)) {
      if (!m.size) continue;
      out[p] = {};
      for (const [k, c] of m) out[p][k] = encode(c.d);
    }
    return out;
  }

  load(data: DigMarks | undefined) {
    this.planets = {};
    this.cur = null;
    this.lastKey = -1;
    if (!data || typeof data !== 'object') return;
    for (const [p, m] of Object.entries(data)) {
      if (!m || typeof m !== 'object') continue;
      const map = new Map<number, DigChunk>();
      for (const [k, s] of Object.entries(m)) if (typeof s === 'string') map.set(Number(k), { d: decode(s), v: 1 });
      this.planets[p] = map;
    }
  }
}

/** Profundidades em cm; zeros seguidos viram "zN". */
function encode(d: Float32Array): string {
  const out: string[] = [];
  let zeros = 0;
  for (let i = 0; i < d.length; i++) {
    const cm = Math.round(-d[i] * 100);
    if (cm <= 0) { zeros++; continue; }
    if (zeros) { out.push(`z${zeros}`); zeros = 0; }
    out.push(String(cm));
  }
  if (zeros) out.push(`z${zeros}`);
  return out.join(',');
}

function decode(s: string): Float32Array {
  const d = new Float32Array(CS * CS);
  let i = 0;
  for (const t of s.split(',')) {
    if (i >= d.length) break;
    if (t[0] === 'z') { i += Number(t.slice(1)) || 0; continue; }
    const cm = Number(t);
    d[i++] = Number.isFinite(cm) ? -Math.min(DIG_MAX * 100, Math.max(0, cm)) / 100 : 0;
  }
  return d;
}
