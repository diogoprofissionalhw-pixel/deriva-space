// Anda no mundo com a colisão que vai no pacote, nas regras do Player do jogo.
import fs from 'fs'; import { criaColisao } from './col.mjs';
const O = '../out2/', b = fs.readFileSync(O + 'alisia_colisao.glb'), n = b.readUInt32LE(12), j = JSON.parse(b.subarray(20, 20 + n)), bin = b.buffer.slice(b.byteOffset + 28 + n, b.byteOffset + b.length), v = j.bufferViews, M = JSON.parse(fs.readFileSync(O + 'mundo.json'));
let t0 = Date.now(); const col = criaColisao({ attributes: { position: { array: new Float32Array(bin, 0, v[0].byteLength / 4) } }, index: { array: new Uint32Array(bin, v[1].byteOffset, v[1].byteLength / 4) } }); console.log('triângulos', col.triangulos, 'montar', Date.now() - t0, 'ms');
const R = .38, DT = 1 / 60, G = 8, VP = Math.sqrt(2 * G * 1.6), g = (p) => ({ x: p[0], y: p[2], z: -p[1] });
const passo = (s, dx, dz, V, pula) => { const k = s.no ? 1 : .15; s.v.x += (dx * V - s.v.x) * k; s.v.z += (dz * V - s.v.z) * k; if (pula && s.no) { s.v.y = VP; } s.v.y -= G * DT; s.p.x += s.v.x * DT; s.p.y += s.v.y * DT; s.p.z += s.v.z * DT; const c = { x: s.p.x, y: s.p.y + 1.1, z: s.p.z }, u = col.resolveSphere(s.p, R, s.v), c0 = { ...c, y: s.p.y + 1.1, x: s.p.x, z: s.p.z }, cc = { ...c0 }; col.resolveSphere(cc, R, s.v); s.p.x += cc.x - c0.x; s.p.y += cc.y - c0.y; s.p.z += cc.z - c0.z; s.no = u > .6; };
export function anda(nome, rota, V = 4.2) {
  const s = { p: g(rota[0]), v: { x: 0, y: 0, z: 0 }, no: false }; s.p.y += 1; for (let i = 0; i < 90; i++) passo(s, 0, 0, 0); let pul = 0;
  for (let k = 1; k < rota.length; k++) { const a = g(rota[k]); let t = 0, ult = 1e9, par = 0;
    for (;;) { const dx = a.x - s.p.x, dz = a.z - s.p.z, d = Math.hypot(dx, dz); if (d < .45) break; par = d < ult - .01 ? 0 : par + 1; ult = Math.min(ult, d); const des = par > 60 ? Math.sin(t * .7) * 1.2 : 0, c = Math.cos(des), q = Math.sin(des), pula = par > 25 && par % 40 === 26; pul += pula; passo(s, (dx * c - dz * q) / d, (dx * q + dz * c) / d, V, pula); t += DT;
      if (t > 40 + d / 2 || s.p.y < a.y - 14) { console.log('FALHOU', nome, 'trecho', k, 'de', rota.length - 1, 'em', [s.p.x, -s.p.z, s.p.y].map((q) => q.toFixed(1)).join(', '), 'alvo', rota[k].map((q) => +q.toFixed(1)).join(', ')); return false; } } }
  console.log('ok', nome, 'pulos', pul); return true;
}
const P = M.pontes, meio = (q, t) => { const L = q.b.map((x, i) => x - q.a[i]); return [q.a[0] + L[0] * t, q.a[1] + L[1] * t, q.a[2] + L[2] * t - q.barriga * Math.sin(Math.PI * t) ** 2 + .25]; };
// caminho no chão por busca em grade (evita rio fundo, paredão e pedra)
function via(e) {
  const C = 3, N = 160, id = (i, j) => (i + N) * 400 + j + N, h = (i, j) => col.chao(i * C, -j * C, 45), alvo = [Math.round(e[0] / C), Math.round(e[1] / C)], de = new Map([[id(0, 0), null]]), fila = [[0, 0, h(0, 0)]];
  for (let k = 0; k < fila.length; k++) { const [i, j, z] = fila[k]; if (Math.hypot(i - alvo[0], j - alvo[1]) < 1.5) { const r = [e.slice(0, 3)]; let q = id(i, j); while (q !== null) { const a = Math.floor(q / 400) - N, b = (q % 400) - N; r.push([a * C, b * C, h(a, b)]); q = de.get(q); } return r.reverse(); }
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const x = i + a, y = j + b, q = id(x, y); if (Math.abs(x) >= N - 1 || Math.abs(y) >= N - 1 || de.has(q)) continue; const w = h(x, y); if (w === null || Math.abs(w - z) > 2.2) continue; const pt = { x: x * C, y: w + 1.05, z: -y * C }, p0 = { ...pt }; col.resolveSphere(pt, .6, { x: 0, y: 0, z: 0 }); if (Math.hypot(pt.x - p0.x, pt.z - p0.z) > .3) continue; de.set(q, id(i, j)); fila.push([x, y, w]); } }
  console.log('sem caminho até', e.slice(0, 2)); return [e.slice(0, 3)];
}
// atravessa uma ilha contornando beiradas, como um jogador faria
function cruza(a, b) {
  const C = 1, ks = (i, j) => i + ',' + j, de = new Map([['0,0', null]]), ph = new Map([['0,0', a[2]]]), fila = [[0, 0]], h = (i, j, z) => col.chao(a[0] + i * C, -(a[1] + j * C), z + 1.6);
  for (let k = 0; k < fila.length && k < 40000; k++) { const [i, j] = fila[k], z = ph.get(ks(i, j)); if (Math.hypot(a[0] + i * C - b[0], a[1] + j * C - b[1]) < 1.3 && Math.abs(z - b[2]) < 3) { const r = []; let q = ks(i, j); while (q) { const [x, y] = q.split(',').map(Number); r.push([a[0] + x * C, a[1] + y * C, ph.get(q)]); q = de.get(q); } return r.reverse().filter((_, n) => n % 2 === 0).concat([b]); }
    for (const [x, y] of [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]]) { const q = ks(x, y); if (de.has(q)) continue; const w = h(x, y, z); if (w === null || Math.abs(w - z) > 1.3) continue; const pt = { x: a[0] + x * C, y: w + 1.05, z: -(a[1] + y * C) }, p0 = { ...pt }; col.resolveSphere(pt, .5, { x: 0, y: 0, z: 0 }); if (Math.hypot(pt.x - p0.x, pt.z - p0.z) > .12 && Math.hypot(x, y) > 1.5) continue; const longe = Math.hypot(x, y) > 3 && Math.hypot(a[0] + x * C - b[0], a[1] + y * C - b[1]) > 3; if (longe && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([p, s]) => { const g = h(x + p, y + s, w); return g === null || w - g > 2.5; })) continue; de.set(q, ks(i, j)); ph.set(q, w); fila.push([x, y]); } }
  console.log('SEM TRAVESSIA', a.map((q) => q | 0), b.map((q) => q | 0)); return [a, b];
}
let certo = 0, tot = 0; const conta = (x) => { tot++; certo += x; };
for (const m of M.morros) m.galerias.forEach((gl, i) => { const r = gl.map((q) => q.slice(0, 3)); conta(anda(`${m.id} galeria ${i} ida`, r)); conta(anda(`${m.id} galeria ${i} volta`, r.slice().reverse())); });
for (const q of P) { const r = [0, .15, .35, .5, .65, .85, 1].map((t) => meio(q, t)), d = [q.b[0] - q.a[0], q.b[1] - q.a[1]], L = Math.hypot(...d); r.push([q.b[0] + d[0] / L * 2.2, q.b[1] + d[1] / L * 2.2, q.b[2]]); conta(anda(`ponte ${q.de}-${q.para} ida`, r)); const i = r.slice(0, -1).reverse(); if (q.de !== 'morro_c' || 1) i.push([q.a[0] - d[0] / L * 2.2, q.a[1] - d[1] / L * 2.2, q.a[2]]); conta(anda(`ponte ${q.de}-${q.para} volta`, i)); }
// de uma ponte à próxima por cima de cada ilha
for (let i = 0; i < P.length - 1; i++) if (P[i].para === P[i + 1].de) { conta(anda(`ilha ${P[i].para} ida`, [P[i].b, P[i + 1].a])); conta(anda(`ilha ${P[i].para} volta`, [P[i + 1].a, P[i].b])); }
// subida inteira: da caverna do morro_c até a ilha A e de volta ao patamar
{ const g1 = M.morros.find((m) => m.id === 'morro_c').galerias, r = [...g1[0].slice(0, -1), ...g1[1]].map((q) => q.slice(0, 3)); P.forEach((q, i) => { r.push(...[0, .25, .5, .75, 1].map((t) => meio(q, t))); if (P[i + 1]) r.push(...cruza(q.b, P[i + 1].a).slice(1, -1)); }); conta(anda('SUBIDA INTEIRA', r)); conta(anda('DESCIDA INTEIRA', r.slice().reverse())); conta(anda('SUBIDA correndo', r, 6.8)); }
// do pouso a pé até cada boca de caverna no nível do chão
for (const m of M.morros) for (const gl of m.galerias) for (const e of [gl[0], gl.at(-1)]) if (Math.abs(e[2] - m.centro[2]) < .3) conta(anda(`pouso até ${m.id} (${e.slice(0, 2).map((q) => q | 0)})`, [[0, 0, 10], ...via(e)]));
// chuva de corpos
let fura = 0, N = 1500; for (let i = 0; i < N; i++) { const a = i * 2.39996, r = 415 * Math.sqrt((i + .5) / N), x = Math.cos(a) * r, z = Math.sin(a) * r, h = col.chao(x, z); if (h === null) { fura++; continue; } const s = { p: { x, y: h + 4, z }, v: { x: 0, y: 0, z: 0 }, no: false }; for (let k = 0; k < 150; k++) passo(s, 0, 0, 0); const e = col.chao(s.p.x, s.p.z, s.p.y); if (e === null) { fura++; console.log('furou', x.toFixed(1), (-z).toFixed(1)); } }
console.log('percursos certos', certo, 'de', tot, '| corpos que atravessaram', fura, 'de', N, '|', Date.now() - t0, 'ms');
