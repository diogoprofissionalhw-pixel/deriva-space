/**
 * Colisão de Alísia: a malha leve `alisia_colisao.glb` (chão, morros com cavernas, ilhas
 * e pontes) numa grade de 3 m. Ao contrário dos outros planetas, aqui há vários andares
 * no mesmo (x, z), então tudo pergunta também a altura.
 *
 * Tudo em coordenadas do mapa de Alísia (quem chama soma a posição do mundo na cena).
 */
interface V3 { x: number; y: number; z: number }

export interface Colisao {
  triangulos: number;
  /** Caixa da malha: [x0, y0, z0, x1, y1, z1]. */
  caixa: [number, number, number, number, number, number];
  /** Empurra a esfera para fora; devolve o maior y de normal (> 0,6 = no chão) ou -Infinity sem contato. */
  resolveSphere(pos: V3, r: number, vel: V3): number;
  /** Altura do primeiro piso abaixo de `y` em (x, z); null = nada embaixo. */
  chao(x: number, z: number, y?: number): number | null;
  /** Distância até bater na direção `d` (unitária), ou null. */
  raio(o: V3, d: V3, max?: number): number | null;
}

/** Monta a grade. Assíncrono: divide o trabalho para não travar o jogo enquanto carrega. */
export async function criaColisaoAsync(P: Float32Array, I: ArrayLike<number>, pausa: () => Promise<void>): Promise<Colisao> {
  const it = monta(P, I);
  for (;;) {
    const r = it.next();
    if (r.done) return r.value;
    await pausa();
  }
}

/** O mesmo, de uma vez só (malhas pequenas, como a pele do titã). */
export function criaColisao(P: Float32Array, I: ArrayLike<number>): Colisao {
  const it = monta(P, I);
  for (;;) { const r = it.next(); if (r.done) return r.value; }
}

const C = 3;
const LOTE = 60000;

function* monta(P: Float32Array, I: ArrayLike<number>): Generator<void, Colisao> {
  const nT = Math.floor(I.length / 3);
  const cx: Colisao['caixa'] = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (let i = 0; i < P.length; i += 3) for (let k = 0; k < 3; k++) {
    if (P[i + k] < cx[k]) cx[k] = P[i + k];
    if (P[i + k] > cx[k + 3]) cx[k + 3] = P[i + k];
  }
  const X0 = Math.floor(cx[0] / C), Z0 = Math.floor(cx[2] / C);
  const NX = Math.max(1, Math.floor(cx[3] / C) - X0 + 1), NZ = Math.max(1, Math.floor(cx[5] / C) - Z0 + 1);
  yield;
  // grade compacta: conta quantos triângulos caem em cada célula, soma e preenche
  const ini = new Uint32Array(NX * NZ + 1);
  const faixa = new Int32Array(4);
  const celulas = (t: number) => {
    const a = I[t * 3] * 3, b = I[t * 3 + 1] * 3, c = I[t * 3 + 2] * 3;
    faixa[0] = Math.floor(Math.min(P[a], P[b], P[c]) / C) - X0;
    faixa[1] = Math.floor(Math.max(P[a], P[b], P[c]) / C) - X0;
    faixa[2] = Math.floor(Math.min(P[a + 2], P[b + 2], P[c + 2]) / C) - Z0;
    faixa[3] = Math.floor(Math.max(P[a + 2], P[b + 2], P[c + 2]) / C) - Z0;
  };
  for (let t = 0; t < nT; t++) {
    celulas(t);
    for (let i = faixa[0]; i <= faixa[1]; i++) for (let j = faixa[2]; j <= faixa[3]; j++) ini[i * NZ + j + 1]++;
    if (t % LOTE === LOTE - 1) yield;
  }
  for (let k = 0; k < NX * NZ; k++) ini[k + 1] += ini[k];
  const lista = new Uint32Array(ini[NX * NZ]), pos = ini.slice(0, NX * NZ);
  yield;
  for (let t = 0; t < nT; t++) {
    celulas(t);
    for (let i = faixa[0]; i <= faixa[1]; i++) for (let j = faixa[2]; j <= faixa[3]; j++) lista[pos[i * NZ + j]++] = t;
    if (t % LOTE === LOTE - 1) yield;
  }

  const q = [0, 0, 0];
  /** Ponto do triângulo mais perto de p (Ericson), em `q`. */
  const perto = (a: number, b: number, c: number, px: number, py: number, pz: number) => {
    const ax = P[a], ay = P[a + 1], az = P[a + 2];
    const abx = P[b] - ax, aby = P[b + 1] - ay, abz = P[b + 2] - az, acx = P[c] - ax, acy = P[c + 1] - ay, acz = P[c + 2] - az;
    let x = px - ax, y = py - ay, z = pz - az, v = 0, w = 0;
    const d1 = abx * x + aby * y + abz * z, d2 = acx * x + acy * y + acz * z;
    if (!(d1 <= 0 && d2 <= 0)) {
      x -= abx; y -= aby; z -= abz;
      const d3 = abx * x + aby * y + abz * z, d4 = acx * x + acy * y + acz * z;
      x = px - P[c]; y = py - P[c + 1]; z = pz - P[c + 2];
      const d5 = abx * x + aby * y + abz * z, d6 = acx * x + acy * y + acz * z;
      const vc = d1 * d4 - d3 * d2, vb = d5 * d2 - d1 * d6, va = d3 * d6 - d5 * d4;
      if (d3 >= 0 && d4 <= d3) v = 1;
      else if (vc <= 0 && d1 >= 0 && d3 <= 0) v = d1 / (d1 - d3);
      else if (d6 >= 0 && d5 <= d6) w = 1;
      else if (vb <= 0 && d2 >= 0 && d6 <= 0) w = d2 / (d2 - d6);
      else if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { w = (d4 - d3) / (d4 - d3 + d5 - d6); v = 1 - w; }
      else { const s = 1 / (va + vb + vc); v = vb * s; w = vc * s; }
    }
    q[0] = ax + abx * v + acx * w; q[1] = ay + aby * v + acy * w; q[2] = az + abz * v + acz * w;
  };

  return {
    triangulos: nT,
    caixa: cx,
    resolveSphere(p, r, vel) {
      let up = -Infinity;
      for (let volta = 0; volta < 3; volta++) {
        let bateu = false;
        const i0 = Math.max(0, Math.floor((p.x - r) / C) - X0), i1 = Math.min(NX - 1, Math.floor((p.x + r) / C) - X0);
        const j0 = Math.max(0, Math.floor((p.z - r) / C) - Z0), j1 = Math.min(NZ - 1, Math.floor((p.z + r) / C) - Z0);
        for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
          const k = i * NZ + j;
          for (let s = ini[k]; s < ini[k + 1]; s++) {
            const t = lista[s] * 3, a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3, y = p.y;
            const ya = P[a + 1], yb = P[b + 1], yc = P[c + 1];
            if ((ya > y + r && yb > y + r && yc > y + r) || (ya < y - r && yb < y - r && yc < y - r)) continue;
            perto(a, b, c, p.x, y, p.z);
            let nx = p.x - q[0], ny = y - q[1], nz = p.z - q[2];
            const d = Math.hypot(nx, ny, nz);
            if (d >= r || d < 1e-7) continue;
            nx /= d; ny /= d; nz /= d;
            p.x += nx * (r - d); p.y += ny * (r - d); p.z += nz * (r - d);
            bateu = true;
            if (ny > up) up = ny;
            const vn = vel.x * nx + vel.y * ny + vel.z * nz;
            if (vn < 0) { vel.x -= nx * vn; vel.y -= ny * vn; vel.z -= nz * vn; }
          }
        }
        if (!bateu) break;
      }
      return up;
    },
    chao(x, z, y = 1e4) {
      const i = Math.floor(x / C) - X0, j = Math.floor(z / C) - Z0;
      if (i < 0 || j < 0 || i >= NX || j >= NZ) return null;
      let m: number | null = null;
      const k = i * NZ + j;
      for (let s = ini[k]; s < ini[k + 1]; s++) {
        const t = lista[s] * 3, a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
        const ax = P[a], az = P[a + 2], bx = P[b] - ax, bz = P[b + 2] - az, cxx = P[c] - ax, cz = P[c + 2] - az, D = bx * cz - cxx * bz;
        if (Math.abs(D) < 1e-6) continue; // parede
        const u = ((x - ax) * cz - cxx * (z - az)) / D, w = (bx * (z - az) - (x - ax) * bz) / D;
        if (u < -1e-5 || w < -1e-5 || u + w > 1.00001) continue;
        const h = P[a + 1] + (P[b + 1] - P[a + 1]) * u + (P[c + 1] - P[a + 1]) * w;
        if (h <= y && (m === null || h > m)) m = h;
      }
      return m;
    },
    raio(o, d, max = 60) {
      let best = max, achou = false, ultimo = -1;
      const passo = C * 0.5, plano = Math.hypot(d.x, d.z);
      // quase na vertical basta a célula de cima
      const fim = plano < 0.02 ? 0 : max;
      for (let s = 0; s <= Math.min(fim, best) + passo; s += passo) {
        const i = Math.floor((o.x + d.x * s) / C) - X0, j = Math.floor((o.z + d.z * s) / C) - Z0, k = i * NZ + j;
        if (k === ultimo || i < 0 || j < 0 || i >= NX || j >= NZ) continue;
        ultimo = k;
        for (let e = ini[k]; e < ini[k + 1]; e++) {
          const t = lista[e] * 3, a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
          // Möller–Trumbore, dos dois lados
          const e1x = P[b] - P[a], e1y = P[b + 1] - P[a + 1], e1z = P[b + 2] - P[a + 2], e2x = P[c] - P[a], e2y = P[c + 1] - P[a + 1], e2z = P[c + 2] - P[a + 2];
          const hx = d.y * e2z - d.z * e2y, hy = d.z * e2x - d.x * e2z, hz = d.x * e2y - d.y * e2x, det = e1x * hx + e1y * hy + e1z * hz;
          if (Math.abs(det) < 1e-9) continue;
          const f = 1 / det, sx = o.x - P[a], sy = o.y - P[a + 1], sz = o.z - P[a + 2], u = f * (sx * hx + sy * hy + sz * hz);
          if (u < 0 || u > 1) continue;
          const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x, v = f * (d.x * qx + d.y * qy + d.z * qz);
          if (v < 0 || u + v > 1) continue;
          const h = f * (e2x * qx + e2y * qy + e2z * qz);
          if (h > 1e-4 && h < best) { best = h; achou = true; }
        }
      }
      return achou ? best : null;
    },
  };
}
