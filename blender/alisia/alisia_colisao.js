// Colisão de Alísia: usa alisia_colisao.glb (só posições). Sem dependências além do GLB já carregado.
//   const col = criaColisao(gltf.scene.getObjectByName('colisao').geometry);
//   col.resolveSphere(pos, raio, vel)  -> empurra a esfera para fora, tira a velocidade contra a parede e devolve o maior y de normal (> 0.6 = no chão)
//   col.chao(x, z, y)                  -> altura do primeiro piso abaixo de y (ou null): serve por cima e por dentro das cavernas e ilhas
//   col.raio(origem, direcao, max)     -> distância até bater (ou null): gancho, tiro, câmera
export function criaColisao(geo, C = 3) {
  const P = geo.attributes.position.array, I = geo.index.array, nT = I.length / 3, celas = new Map(), ch = (a, b) => a * 65536 + b + 2147483648;
  const T = new Float32Array(nT * 12); // a, b, c, normal
  for (let t = 0; t < nT; t++) {
    const a = I[t * 3] * 3, b = I[t * 3 + 1] * 3, c = I[t * 3 + 2] * 3, o = t * 12; for (let k = 0; k < 3; k++) { T[o + k] = P[a + k]; T[o + 3 + k] = P[b + k]; T[o + 6 + k] = P[c + k]; }
    const ux = T[o + 3] - T[o], uy = T[o + 4] - T[o + 1], uz = T[o + 5] - T[o + 2], vx = T[o + 6] - T[o], vy = T[o + 7] - T[o + 1], vz = T[o + 8] - T[o + 2]; let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; T[o + 9] = nx / l; T[o + 10] = ny / l; T[o + 11] = nz / l;
    const x0 = Math.floor(Math.min(T[o], T[o + 3], T[o + 6]) / C), x1 = Math.floor(Math.max(T[o], T[o + 3], T[o + 6]) / C), z0 = Math.floor(Math.min(T[o + 2], T[o + 5], T[o + 8]) / C), z1 = Math.floor(Math.max(T[o + 2], T[o + 5], T[o + 8]) / C);
    for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) { const k = ch(i, j); let l2 = celas.get(k); if (!l2) celas.set(k, (l2 = [])); l2.push(t); }
  }
  for (const [k, v] of celas) celas.set(k, Uint32Array.from(v));
  const q = [0, 0, 0];
  /** ponto do triângulo mais perto de p (Ericson) */
  const perto = (o, px, py, pz) => {
    const ax = T[o], ay = T[o + 1], az = T[o + 2], abx = T[o + 3] - ax, aby = T[o + 4] - ay, abz = T[o + 5] - az, acx = T[o + 6] - ax, acy = T[o + 7] - ay, acz = T[o + 8] - az;
    let x = px - ax, y = py - ay, z = pz - az; const d1 = abx * x + aby * y + abz * z, d2 = acx * x + acy * y + acz * z; let v = 0, w = 0;
    if (!(d1 <= 0 && d2 <= 0)) {
      x -= abx; y -= aby; z -= abz; const d3 = abx * x + aby * y + abz * z, d4 = acx * x + acy * y + acz * z; x = px - T[o + 6]; y = py - T[o + 7]; z = pz - T[o + 8]; const d5 = abx * x + aby * y + abz * z, d6 = acx * x + acy * y + acz * z;
      const vc = d1 * d4 - d3 * d2, vb = d5 * d2 - d1 * d6, va = d3 * d6 - d5 * d4;
      if (d3 >= 0 && d4 <= d3) v = 1; else if (vc <= 0 && d1 >= 0 && d3 <= 0) v = d1 / (d1 - d3); else if (d6 >= 0 && d5 <= d6) w = 1; else if (vb <= 0 && d2 >= 0 && d6 <= 0) w = d2 / (d2 - d6);
      else if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { w = (d4 - d3) / (d4 - d3 + d5 - d6); v = 1 - w; } else { const s = 1 / (va + vb + vc); v = vb * s; w = vc * s; }
    }
    q[0] = ax + abx * v + acx * w; q[1] = ay + aby * v + acy * w; q[2] = az + abz * v + acz * w;
  };
  return {
    triangulos: nT,
    resolveSphere(pos, r, vel) {
      let up = -1;
      for (let volta = 0; volta < 3; volta++) {
        let bateu = false;
        for (let i = Math.floor((pos.x - r) / C); i <= Math.floor((pos.x + r) / C); i++) for (let j = Math.floor((pos.z - r) / C); j <= Math.floor((pos.z + r) / C); j++) {
          const l = celas.get(ch(i, j)); if (!l) continue;
          for (const t of l) {
            const o = t * 12, y = pos.y; if (Math.min(T[o + 1], T[o + 4], T[o + 7]) > y + r || Math.max(T[o + 1], T[o + 4], T[o + 7]) < y - r) continue;
            perto(o, pos.x, y, pos.z); let nx = pos.x - q[0], ny = y - q[1], nz = pos.z - q[2]; const d = Math.hypot(nx, ny, nz); if (d >= r || d < 1e-7) continue;
            nx /= d; ny /= d; nz /= d; pos.x += nx * (r - d); pos.y += ny * (r - d); pos.z += nz * (r - d); bateu = true; if (ny > up) up = ny;
            const vn = vel.x * nx + vel.y * ny + vel.z * nz; if (vn < 0) { vel.x -= nx * vn; vel.y -= ny * vn; vel.z -= nz * vn; }
          }
        }
        if (!bateu) break;
      }
      return up;
    },
    chao(x, z, y = 1e4) {
      let m = null; const l = celas.get(ch(Math.floor(x / C), Math.floor(z / C))); if (!l) return m;
      for (const t of l) {
        const o = t * 12; if (Math.abs(T[o + 10]) < 0.05) continue; const ax = T[o], az = T[o + 2], bx = T[o + 3] - ax, bz = T[o + 5] - az, cx = T[o + 6] - ax, cz = T[o + 8] - az, D = bx * cz - cx * bz; if (Math.abs(D) < 1e-9) continue;
        const u = ((x - ax) * cz - cx * (z - az)) / D, w = (bx * (z - az) - (x - ax) * bz) / D; if (u < -1e-5 || w < -1e-5 || u + w > 1.00001) continue;
        const h = T[o + 1] + (T[o + 4] - T[o + 1]) * u + (T[o + 7] - T[o + 1]) * w; if (h <= y && (m === null || h > m)) m = h;
      }
      return m;
    },
    raio(o0, d, max = 60) {
      let best = max, achou = false; const visto = new Set(), passo = C * 0.5;
      for (let s = 0; s <= best + passo; s += passo) {
        const k = ch(Math.floor((o0.x + d.x * s) / C), Math.floor((o0.z + d.z * s) / C)); if (visto.has(k)) continue; visto.add(k); const l = celas.get(k); if (!l) continue;
        for (const t of l) {
          const o = t * 12, dn = d.x * T[o + 9] + d.y * T[o + 10] + d.z * T[o + 11]; if (Math.abs(dn) < 1e-6) continue; const h = ((T[o] - o0.x) * T[o + 9] + (T[o + 1] - o0.y) * T[o + 10] + (T[o + 2] - o0.z) * T[o + 11]) / dn; if (h < 0 || h >= best) continue;
          const x = o0.x + d.x * h, y = o0.y + d.y * h, z = o0.z + d.z * h; perto(o, x, y, z); if ((x - q[0]) ** 2 + (y - q[1]) ** 2 + (z - q[2]) ** 2 < 1e-4) { best = h; achou = true; }
        }
      }
      return achou ? best : null;
    },
  };
}
