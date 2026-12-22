// Navegação a pé: grade de 0,25 m com paredes e móveis marcados, A* e caminho suavizado.
import * as THREE from 'three';
import { PISO } from './planta.js';

const PASSO = 0.25;
const RAIO = 0.28;
const COLS = Math.round((PISO.x1 - PISO.x0) / PASSO);
const LINHAS = Math.round((PISO.z1 - PISO.z0) / PASSO);

export class Grade {
  constructor() {
    this.bloqueado = new Uint8Array(COLS * LINHAS);
  }

  celula(x, z) {
    const i = Math.floor((x - PISO.x0) / PASSO);
    const j = Math.floor((z - PISO.z0) / PASSO);
    return i < 0 || j < 0 || i >= COLS || j >= LINHAS ? -1 : j * COLS + i;
  }
  centro(c) { return [PISO.x0 + ((c % COLS) + 0.5) * PASSO, PISO.z0 + (Math.floor(c / COLS) + 0.5) * PASSO]; }

  /** Marca um retângulo (já alargado pelo raio de quem anda). */
  bloquear(x0, x1, z0, z1) {
    for (let j = 0; j < LINHAS; j++) {
      const z = PISO.z0 + (j + 0.5) * PASSO;
      if (z < z0 - RAIO || z > z1 + RAIO) continue;
      for (let i = 0; i < COLS; i++) {
        const x = PISO.x0 + (i + 0.5) * PASSO;
        if (x >= x0 - RAIO && x <= x1 + RAIO) this.bloqueado[j * COLS + i] = 1;
      }
    }
  }

  livre(x, z) {
    const c = this.celula(x, z);
    return c >= 0 && !this.bloqueado[c];
  }

  /** Célula livre mais perto (para alvos encostados num móvel). */
  maisPerto(x, z) {
    const c0 = this.celula(x, z);
    if (c0 >= 0 && !this.bloqueado[c0]) return c0;
    let melhor = -1;
    let dist = Infinity;
    for (let r = 1; r < 12 && melhor < 0; r++) {
      for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) {
        if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue;
        const c = this.celula(x + di * PASSO, z + dj * PASSO);
        if (c < 0 || this.bloqueado[c]) continue;
        const d = di * di + dj * dj;
        if (d < dist) { dist = d; melhor = c; }
      }
    }
    return melhor;
  }

  /** Linha reta sem esbarrar em nada? */
  visao(ax, az, bx, bz) {
    const n = Math.ceil(Math.hypot(bx - ax, bz - az) / (PASSO * 0.5));
    for (let k = 1; k < n; k++) {
      if (!this.livre(ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n)) return false;
    }
    return true;
  }

  /** Pontos de `de` até `ate` (Vector3, y = 0). O último é o próprio alvo. */
  caminho(de, ate) {
    const inicio = this.maisPerto(de.x, de.z);
    const fim = this.maisPerto(ate.x, ate.z);
    if (inicio < 0 || fim < 0) return [ate.clone()];
    if (this.visao(de.x, de.z, ate.x, ate.z)) return [ate.clone()];
    const custo = new Float32Array(COLS * LINHAS).fill(Infinity);
    const veio = new Int32Array(COLS * LINHAS).fill(-1);
    const fechado = new Uint8Array(COLS * LINHAS);
    const [fx, fz] = [fim % COLS, Math.floor(fim / COLS)];
    const h = (c) => Math.hypot((c % COLS) - fx, Math.floor(c / COLS) - fz);
    const fila = new Heap();
    custo[inicio] = 0;
    fila.push(inicio, h(inicio));
    const VIZ = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2]];
    while (fila.tamanho) {
      const c = fila.pop();
      if (c === fim) break;
      if (fechado[c]) continue;
      fechado[c] = 1;
      const ci = c % COLS;
      const cj = Math.floor(c / COLS);
      for (const [di, dj, k] of VIZ) {
        const i = ci + di;
        const j = cj + dj;
        if (i < 0 || j < 0 || i >= COLS || j >= LINHAS) continue;
        const n = j * COLS + i;
        if (this.bloqueado[n]) continue;
        // diagonal não corta quina
        if (di && dj && (this.bloqueado[cj * COLS + i] || this.bloqueado[j * COLS + ci])) continue;
        const novo = custo[c] + k;
        if (novo < custo[n]) { custo[n] = novo; veio[n] = c; fila.push(n, novo + h(n)); }
      }
    }
    if (veio[fim] < 0 && fim !== inicio) return [ate.clone()];
    const celulas = [];
    for (let c = fim; c >= 0 && c !== inicio; c = veio[c]) celulas.push(c);
    celulas.reverse();
    // suaviza: pula pontos enquanto houver linha reta livre
    const pontos = [];
    let [ax, az] = [de.x, de.z];
    let k = 0;
    while (k < celulas.length) {
      let ultimo = k;
      for (let m = k; m < celulas.length; m++) {
        const [mx, mz] = this.centro(celulas[m]);
        if (this.visao(ax, az, mx, mz)) ultimo = m;
      }
      const [x, z] = this.centro(celulas[ultimo]);
      pontos.push(new THREE.Vector3(x, 0, z));
      [ax, az] = [x, z];
      k = ultimo + 1;
    }
    pontos.pop();
    pontos.push(ate.clone());
    return pontos;
  }
}

class Heap {
  constructor() { this.itens = []; }
  get tamanho() { return this.itens.length; }
  push(v, p) {
    const a = this.itens;
    a.push([p, v]);
    let i = a.length - 1;
    while (i > 0) {
      const pai = (i - 1) >> 1;
      if (a[pai][0] <= a[i][0]) break;
      [a[pai], a[i]] = [a[i], a[pai]];
      i = pai;
    }
  }
  pop() {
    const a = this.itens;
    const topo = a[0][1];
    const ultimo = a.pop();
    if (a.length) {
      a[0] = ultimo;
      let i = 0;
      for (;;) {
        const e = 2 * i + 1;
        const d = e + 1;
        let m = i;
        if (e < a.length && a[e][0] < a[m][0]) m = e;
        if (d < a.length && a[d][0] < a[m][0]) m = d;
        if (m === i) break;
        [a[m], a[i]] = [a[i], a[m]];
        i = m;
      }
    }
    return topo;
  }
}
