import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

/**
 * Caranguejo-ermitão gigante de Hydra: o modelo procedural que o jogador mandou
 * ("Caranguejo-ermitão realista"), trazido para o jogo. A concha é um pedaço de
 * casco de nave (chapas pintadas, rebites, sensor de LED vermelho, caixa âmbar,
 * respiros, canos); o resto é quitina laranja com faixas pretas. As partes moles
 * recolhem para dentro da concha (pose `HIDE`, calculada no original para nada
 * atravessar o casco).
 *
 * Diferenças do original: sem chão, câmera, luz e cenário (o jogo tem os seus),
 * menos segmentos nas malhas, texturas guardadas para os próximos pousos, pelos
 * só na qualidade média/alta e o golpe e o arremesso guiados por `u` (quem
 * comanda é `HermitBoss`). Em unidades do modelo o bicho tem ~1,6 de
 * comprimento; o chefe usa escala ~4.
 */

type Rnd = () => number;
function mulb(seed: number): Rnd {
  let s = seed;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const UP = new THREE.Vector3(0, 1, 0);
/** Semieixos da concha (domo). */
const SX = 0.62, SY = 0.6, SZ = 0.8;

/** Pose escondida (do original): ângulos para nada atravessar a concha ao recolher. */
const HIDE = {
  Py: 0.046, Pp: 0.164, sy: -0.05, sz: -0.292,
  leg: { kx: 0.301, kz: 0.775, dy: -0.042, yaw: 0.733, a1: -1.378, a2: -2.975, a3: 0.56 },
  rear: { kx: 0.457, kz: 0.302, dy: -0.1, yaw: -0.622, a1: -0.781, a2: -2.289, a3: 0.935 },
  cl: { kx: 0.4, dy: -0.1, dz: -0.35, sh: -0.719, el: -1.336, dip: 0.14, edip: 0.014 },
  ey: { rx: 0.3, sc: 0.3 },
};

// ─── Texturas (feitas uma vez) ──────────────────────────────────────────

interface ChitinTex { map: THREE.Texture; bump: THREE.Texture }
interface CrabTex {
  nz: THREE.Texture;
  shell: { color: THREE.Texture; bump: THREE.Texture; rm: THREE.Texture };
  legA: ChitinTex; legB: ChitinTex; legT: ChitinTex; claw: ChitinTex; head: ChitinTex; fin: ChitinTex; pale: ChitinTex;
  ant: THREE.Texture; facet: THREE.Texture;
}
let TEX: CrabTex | null = null;

const cvs = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const ctx2d = (c: HTMLCanvasElement) => c.getContext('2d')!;
function tex(c: HTMLCanvasElement, srgb: boolean, rep = 0) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (rep) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep, rep); }
  return t;
}

function noiseCanvas(rnd: Rnd, size: number, cell: number, oct: number) {
  const c = cvs(size, size), g = ctx2d(c), img = g.createImageData(size, size), d = img.data;
  const acc = new Float32Array(size * size);
  let amp = 1, tot = 0, n = Math.max(2, Math.round(size / cell));
  for (let o = 0; o < oct; o++) {
    const grid = new Float32Array(n * n);
    for (let i = 0; i < n * n; i++) grid[i] = rnd();
    for (let y = 0; y < size; y++) {
      const gy = (y / size) * n, y0 = Math.floor(gy), fy = gy - y0, sy = fy * fy * (3 - 2 * fy), ya = (y0 % n) * n, yb = ((y0 + 1) % n) * n;
      for (let x = 0; x < size; x++) {
        const gx = (x / size) * n, x0 = Math.floor(gx), fx = gx - x0, sx = fx * fx * (3 - 2 * fx), xa = x0 % n, xb = (x0 + 1) % n;
        const top = grid[ya + xa] + (grid[ya + xb] - grid[ya + xa]) * sx;
        const bot = grid[yb + xa] + (grid[yb + xb] - grid[yb + xa]) * sx;
        acc[y * size + x] += amp * (top + (bot - top) * sy);
      }
    }
    tot += amp; amp *= 0.5; n *= 2;
  }
  for (let i = 0; i < size * size; i++) { const v = Math.round((acc[i] / tot) * 255); d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v; d[i * 4 + 3] = 255; }
  g.putImageData(img, 0, 0);
  return c;
}

function textures(hi: boolean): CrabTex {
  if (TEX) return TEX;
  const rnd = mulb(23);
  const nz = noiseCanvas(rnd, 256, 64, 5);
  const BLK = '#1C1916';
  const ragged = (g: CanvasRenderingContext2D, W: number, ya: number, yb: number) => {
    g.fillStyle = BLK; g.beginPath(); g.moveTo(0, ya);
    for (let x = 0; x <= W; x += 3) g.lineTo(x, ya + (rnd() - 0.5) * 12);
    for (let x = W; x >= 0; x -= 3) g.lineTo(x, yb + (rnd() - 0.5) * 12);
    g.closePath(); g.fill();
  };
  /** Quitina: laranja-dourado com faixas pretas, pintas e grânulos (e o relevo deles). */
  const chitin = (W: number, H: number, bands: [number, number][], tip: number, spots: number, base?: [string, string]): ChitinTex => {
    const c = cvs(W, H), g = ctx2d(c);
    const gr = g.createLinearGradient(0, 0, 0, H);
    gr.addColorStop(0, base ? base[0] : '#E9B82C'); gr.addColorStop(1, base ? base[1] : '#CF961A');
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
    g.globalCompositeOperation = 'multiply'; g.globalAlpha = 0.42; g.drawImage(nz, 0, 0, W, H); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
    for (let i = 0; i < 18; i++) { g.fillStyle = `rgba(196,110,18,${(0.08 + rnd() * 0.14).toFixed(2)})`; g.beginPath(); g.ellipse(rnd() * W, rnd() * H, 6 + rnd() * W * 0.3, 4 + rnd() * H * 0.08, rnd() * 3, 0, 6.283); g.fill(); }
    g.filter = 'blur(1.6px)';
    for (const bd of bands) ragged(g, W, bd[0] * H, bd[1] * H);
    if (tip) { const gt = g.createLinearGradient(0, 0, 0, tip * H); gt.addColorStop(0, BLK); gt.addColorStop(0.72, BLK); gt.addColorStop(1, 'rgba(28,25,22,0)'); g.fillStyle = gt; g.fillRect(0, 0, W, tip * H); }
    for (let i = 0; i < spots; i++) { g.fillStyle = `rgba(28,25,22,${(0.45 + rnd() * 0.45).toFixed(2)})`; g.beginPath(); g.ellipse(rnd() * W, rnd() * H, 2 + rnd() * W * 0.06, 2 + rnd() * H * 0.03, rnd() * 3, 0, 6.283); g.fill(); }
    g.filter = 'none';
    const je = g.createLinearGradient(0, 0, 0, H);
    je.addColorStop(0, 'rgba(70,40,14,0.55)'); je.addColorStop(0.05, 'rgba(70,40,14,0)'); je.addColorStop(0.95, 'rgba(70,40,14,0)'); je.addColorStop(1, 'rgba(70,40,14,0.55)');
    g.fillStyle = je; g.fillRect(0, 0, W, H);
    const pts: [number, number, number][] = [];
    for (let i = 0; i < W * H * 0.012; i++) pts.push([rnd() * W, rnd() * H, 0.6 + rnd() * 1.6]);
    g.fillStyle = 'rgba(255,226,120,0.45)';
    for (const p of pts) { g.beginPath(); g.arc(p[0] - 0.4, p[1] - 0.4, p[2] * 0.6, 0, 6.283); g.fill(); }
    g.strokeStyle = 'rgba(80,50,10,0.06)'; g.lineWidth = 1;
    for (let i = 0; i < W * 0.4; i++) { const x = rnd() * W; g.beginPath(); g.moveTo(x, rnd() * H); g.lineTo(x + (rnd() - 0.5) * 4, rnd() * H); g.stroke(); }
    const b = cvs(W, H), bg = ctx2d(b);
    bg.fillStyle = 'rgb(128,128,128)'; bg.fillRect(0, 0, W, H);
    bg.globalAlpha = 0.35; bg.drawImage(nz, 0, 0, W, H); bg.globalAlpha = 1;
    for (const p of pts) { const gg = bg.createRadialGradient(p[0], p[1], 0, p[0], p[1], p[2] * 1.4); gg.addColorStop(0, 'rgba(245,245,245,0.95)'); gg.addColorStop(1, 'rgba(128,128,128,0)'); bg.fillStyle = gg; bg.fillRect(p[0] - 4, p[1] - 4, 8, 8); }
    return { map: tex(c, true), bump: tex(b, false) };
  };
  const antC = cvs(512, 16), ag = ctx2d(antC);
  ag.fillStyle = '#C4552B'; ag.fillRect(0, 0, 512, 16);
  ag.fillStyle = 'rgba(60,20,8,0.55)';
  for (let x = 0; x < 512; x += 7) ag.fillRect(x, 0, 1.5, 16);
  const facC = cvs(256, 256), fg = ctx2d(facC);
  fg.fillStyle = 'rgb(90,90,90)'; fg.fillRect(0, 0, 256, 256);
  fg.fillStyle = 'rgb(200,200,200)';
  for (let y = 0; y < 256; y += 7) for (let x = 0; x < 256; x += 8) { fg.beginPath(); fg.arc(x + ((y / 7) % 2) * 4, y, 3, 0, 6.283); fg.fill(); }

  TEX = {
    nz: tex(nz, false, 6),
    shell: shellMaps(rnd, nz, hi),
    legA: chitin(128, 256, [[0.05, 0.3]], 0, 4),
    legB: chitin(128, 256, [[0.07, 0.27], [0.56, 0.66]], 0, 5),
    legT: chitin(128, 256, [], 0.66, 2),
    claw: chitin(512, 512, [], 0.46, 22),
    head: chitin(512, 256, [[0.36, 0.42], [0.58, 0.62]], 0, 10),
    fin: chitin(128, 256, [], 0.85, 0),
    pale: chitin(128, 256, [], 0, 0, ['#EDE2C2', '#D9C9A0']),
    ant: tex(antC, true),
    facet: tex(facC, false, 3),
  };
  return TEX;
}

/**
 * Concha: chapas de casco pintadas (cinza-claro e azul-acinzentado), rebites,
 * respiros, faixas de perigo, códigos (CR-07, HX-2, LOT 4471...), ferrugem e a
 * poeira de baixo. Aspereza e metal vão juntos numa textura só (verde e azul).
 * Desenha em 2048×1024 (metade na qualidade baixa).
 */
function shellMaps(rnd: Rnd, nz: HTMLCanvasElement, hi: boolean) {
  const W = 2048, H = 1024, k = hi ? 1 : 0.5;
  const mk = () => { const c = cvs(W * k, H * k), x = ctx2d(c); x.scale(k, k); return { c, x }; };
  const C = mk(), B = mk(), Rg = mk(), Mt = mk();
  const g = C.x, b = B.x, r = Rg.x, m = Mt.x;
  g.fillStyle = '#E1E4E7'; g.fillRect(0, 0, W, H);
  b.fillStyle = 'rgb(150,150,150)'; b.fillRect(0, 0, W, H);
  r.fillStyle = 'rgb(125,125,125)'; r.fillRect(0, 0, W, H);
  m.fillStyle = 'rgb(0,0,0)'; m.fillRect(0, 0, W, H);
  const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)];
  const codes = ['CR-07', 'A-3', '07', 'HX-2', '12', 'B2', 'N-4', 'K9', 'MK-II', '03', 'LOT 4471'];
  const line = (c: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, col: string, w: number) => { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke(); };
  const bare = (x: number, y: number, rx: number, ry: number) => {
    g.fillStyle = 'rgba(70,74,80,0.5)'; g.beginPath(); g.ellipse(x + 0.8, y + 0.8, rx + 1, ry + 1, 0, 0, 6.283); g.fill();
    g.fillStyle = pick(['#9AA1A8', '#8A9198', '#B0B6BC']); g.beginPath(); g.ellipse(x, y, rx, ry, rnd() * 3, 0, 6.283); g.fill();
    m.fillStyle = 'rgb(255,255,255)'; m.beginPath(); m.ellipse(x, y, rx, ry, 0, 0, 6.283); m.fill();
    r.fillStyle = 'rgb(85,85,85)'; r.beginPath(); r.ellipse(x, y, rx, ry, 0, 0, 6.283); r.fill();
    b.fillStyle = 'rgb(110,110,110)'; b.beginPath(); b.ellipse(x, y, rx, ry, 0, 0, 6.283); b.fill();
  };
  const rivet = (x: number, y: number, rad: number) => {
    g.fillStyle = 'rgba(50,56,64,0.55)'; g.beginPath(); g.arc(x + 1, y + 1.6, rad + 1.4, 0, 6.283); g.fill();
    g.fillStyle = '#AEB5BD'; g.beginPath(); g.arc(x, y, rad, 0, 6.283); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.75)'; g.beginPath(); g.arc(x - rad * 0.35, y - rad * 0.35, rad * 0.4, 0, 6.283); g.fill();
    b.fillStyle = 'rgb(238,238,238)'; b.beginPath(); b.arc(x, y, rad, 0, 6.283); b.fill();
    m.fillStyle = 'rgb(200,200,200)'; m.beginPath(); m.arc(x, y, rad, 0, 6.283); m.fill();
    r.fillStyle = 'rgb(90,90,90)'; r.beginPath(); r.arc(x, y, rad, 0, 6.283); r.fill();
  };
  const rows = [0, 150, 330, 500, 660, 800, 920, 1024];
  for (let ri = 0; ri < rows.length - 1; ri++) {
    const y0 = rows[ri], y1 = rows[ri + 1], h = y1 - y0;
    let x0 = 0;
    while (x0 < W) {
      const w = Math.min(W - x0, 150 + rnd() * 300);
      const p = rnd();
      g.fillStyle = p < 0.4 ? pick(['#E3E6E9', '#E8EAEC']) : p < 0.76 ? pick(['#B3C6D4', '#C4D3DE', '#A7BDCD']) : p < 0.9 ? '#D1D6DB' : '#EFF0F1';
      g.fillRect(x0, y0, w, h);
      const gr = g.createLinearGradient(0, y0, 0, y1);
      gr.addColorStop(0, 'rgba(255,255,255,0.18)'); gr.addColorStop(1, 'rgba(0,0,0,0.08)');
      g.fillStyle = gr; g.fillRect(x0, y0, w, h);
      r.fillStyle = `rgb(${Math.round(105 + rnd() * 50)},${Math.round(105 + rnd() * 50)},${Math.round(105 + rnd() * 50)})`; r.fillRect(x0, y0, w, h);
      if (rnd() < 0.35) { b.fillStyle = 'rgb(170,170,170)'; b.fillRect(x0 + 6, y0 + 6, w - 12, h - 12); }
      if (rnd() < 0.45 && w > 120 && h > 80) {
        const ix = x0 + 18 + rnd() * 20, iy = y0 + 18 + rnd() * 14, iw = w * (0.35 + rnd() * 0.4), ih = h * (0.4 + rnd() * 0.35);
        g.strokeStyle = 'rgba(58,66,76,0.42)'; g.lineWidth = 2; g.strokeRect(ix, iy, iw, ih);
        g.strokeStyle = 'rgba(255,255,255,0.4)'; g.lineWidth = 1; g.strokeRect(ix + 2, iy + 2, iw, ih);
        b.strokeStyle = 'rgb(95,95,95)'; b.lineWidth = 3; b.strokeRect(ix, iy, iw, ih);
      }
      if (rnd() < 0.3) {
        const vw = 40 + rnd() * 60, vh = 26 + rnd() * 36, vx = x0 + 24 + rnd() * Math.max(1, w - vw - 48), vy = y0 + 24 + rnd() * Math.max(1, h - vh - 48);
        g.fillStyle = '#8F98A2'; g.fillRect(vx - 5, vy - 5, vw + 10, vh + 10);
        g.fillStyle = '#262B31'; g.fillRect(vx, vy, vw, vh);
        g.fillStyle = '#6A737E'; for (let i = 5; i < vw - 4; i += 9) g.fillRect(vx + i, vy + 4, 4, vh - 8);
        b.fillStyle = 'rgb(178,178,178)'; b.fillRect(vx - 5, vy - 5, vw + 10, vh + 10);
        b.fillStyle = 'rgb(35,35,35)'; b.fillRect(vx, vy, vw, vh);
        b.fillStyle = 'rgb(120,120,120)'; for (let i = 5; i < vw - 4; i += 9) b.fillRect(vx + i, vy + 4, 4, vh - 8);
        m.fillStyle = 'rgb(160,160,160)'; m.fillRect(vx - 5, vy - 5, vw + 10, vh + 10);
      }
      if (rnd() < 0.07 && w > 140) {
        const hx = x0 + 20, hy = y0 + h * 0.55, hw = Math.min(w - 40, 170), hh = 26;
        g.save(); g.beginPath(); g.rect(hx, hy, hw, hh); g.clip();
        g.fillStyle = '#DDB533'; g.fillRect(hx, hy, hw, hh);
        g.fillStyle = '#25292E';
        for (let i = -40; i < hw + 40; i += 28) { g.beginPath(); g.moveTo(hx + i, hy + hh); g.lineTo(hx + i + 14, hy + hh); g.lineTo(hx + i + 14 + hh, hy); g.lineTo(hx + i + hh, hy); g.closePath(); g.fill(); }
        g.restore();
      }
      if (rnd() < 0.16 && h > 70) {
        g.font = `bold ${Math.round(18 + rnd() * 14)}px Arial, sans-serif`;
        g.fillStyle = 'rgba(38,44,52,0.7)';
        g.fillText(pick(codes), x0 + 22 + rnd() * Math.max(1, w - 120), y0 + h - 22 - rnd() * 20);
      }
      if (rnd() < 0.08 && w > 120 && h > 80) {
        const bx = x0 + 20 + rnd() * (w - 100), by = y0 + 20 + rnd() * (h - 60);
        g.fillStyle = 'rgba(240,240,236,0.9)'; g.fillRect(bx, by, 70, 30);
        g.fillStyle = 'rgba(30,32,36,0.85)';
        for (let i = 0; i < 26; i++) g.fillRect(bx + 4 + i * 2.4, by + 4, rnd() < 0.5 ? 1 : 1.8, 22);
      }
      if (rnd() < 0.22) { g.fillStyle = pick(['#D9B433', '#CC5538', '#D9843A']); g.fillRect(x0 + 14 + rnd() * Math.max(1, w - 70), y0 + 14 + rnd() * Math.max(1, h - 50), 14 + rnd() * 40, 10 + rnd() * 26); }
      for (let q = 0; q < 8; q++) {
        if (rnd() < 0.4) continue;
        const sx = x0 + rnd() * w, sy = y0 + rnd() * h, an = rnd() * Math.PI, ln = 10 + rnd() * 60;
        const ex = sx + Math.cos(an) * ln, ey = sy + Math.sin(an) * ln * 0.4;
        line(g, sx, sy, ex, ey, 'rgba(150,156,162,0.8)', 1.2);
        line(g, sx, sy + 1.2, ex, ey + 1.2, 'rgba(255,255,255,0.35)', 0.8);
        line(b, sx, sy, ex, ey, 'rgb(110,110,110)', 1.5);
        line(m, sx, sy, ex, ey, 'rgb(255,255,255)', 1.5);
        line(r, sx, sy, ex, ey, 'rgb(70,70,70)', 2);
      }
      for (let q = 0; q < 34; q++) {
        const onTop = rnd() < 0.5;
        const ex = onTop ? x0 + rnd() * w : (rnd() < 0.5 ? x0 + 4 : x0 + w - 4);
        const ey = onTop ? (rnd() < 0.5 ? y0 + 4 : y1 - 4) : y0 + rnd() * h;
        bare(ex, ey, 1.5 + rnd() * 6, 1 + rnd() * 3.5);
      }
      for (let q = 0; q < 3; q++) { if (rnd() < 0.6) continue; bare(x0 + rnd() * w, y0 + rnd() * h, 4 + rnd() * 14, 3 + rnd() * 8); }
      for (let q = 0; q < 4; q++) {
        if (rnd() < 0.5) continue;
        const rx = x0 + rnd() * w, ry = y0 + 6 + rnd() * h * 0.5, rl = 30 + rnd() * 100, rw = 2 + rnd() * 5;
        const rg = g.createLinearGradient(0, ry, 0, ry + rl);
        rg.addColorStop(0, 'rgba(128,68,34,0.5)'); rg.addColorStop(1, 'rgba(128,68,34,0)');
        g.fillStyle = rg; g.fillRect(rx, ry, rw, rl);
        g.fillStyle = 'rgba(112,60,30,0.55)'; g.beginPath(); g.ellipse(rx + rw / 2, ry, rw * 1.5, rw, 0, 0, 6.283); g.fill();
        r.fillStyle = 'rgb(235,235,235)'; r.fillRect(rx, ry, rw, rl * 0.6);
        m.fillStyle = 'rgb(0,0,0)'; m.fillRect(rx, ry, rw, rl * 0.6);
      }
      const rv = 4 + rnd() * 1.5;
      for (const q of [[x0 + 12, y0 + 12], [x0 + w - 12, y0 + 12], [x0 + 12, y1 - 12], [x0 + w - 12, y1 - 12]]) rivet(q[0], q[1], rv);
      if (rnd() < 0.45) for (let x = x0 + 48; x < x0 + w - 36; x += 36) rivet(x, y0 + 12, rv * 0.85);
      g.save(); g.shadowColor = 'rgba(30,34,40,0.55)'; g.shadowBlur = 9 * k;
      g.strokeStyle = 'rgba(40,46,54,0.9)'; g.lineWidth = 3.5; g.strokeRect(x0 + 1, y0 + 1, w - 2, h - 2);
      g.restore();
      line(g, x0 + 4, y0 + 7, x0 + w - 4, y0 + 7, 'rgba(255,255,255,0.5)', 1.5);
      b.strokeStyle = 'rgb(30,30,30)'; b.lineWidth = 6; b.strokeRect(x0 + 1, y0 + 1, w - 2, h - 2);
      r.strokeStyle = 'rgb(210,210,210)'; r.lineWidth = 8; r.strokeRect(x0 + 1, y0 + 1, w - 2, h - 2);
      x0 += w;
    }
  }
  g.globalCompositeOperation = 'multiply'; g.globalAlpha = 0.22; g.drawImage(nz, 0, 0, W, H); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  for (let i = 0; i < 22000; i++) {
    const x = rnd() * W, y = rnd() * H, a = rnd();
    g.fillStyle = `rgba(70,62,54,${(a * 0.08).toFixed(3)})`; g.fillRect(x, y, 1 + rnd() * 3, 1 + rnd() * 3);
    if (a > 0.85) { r.fillStyle = 'rgba(220,220,220,0.5)'; r.fillRect(x, y, 3, 3); }
  }
  // a barra de baixo, que arrasta no chão: aqui é neve e gelo sujo (no original, areia)
  const dust = g.createLinearGradient(0, 760, 0, H);
  dust.addColorStop(0, 'rgba(214,226,236,0)'); dust.addColorStop(1, 'rgba(214,226,236,0.6)');
  g.fillStyle = dust; g.fillRect(0, 760, W, H - 760);
  for (let i = 0; i < 9000; i++) {
    g.fillStyle = rnd() < 0.5 ? 'rgba(236,242,248,0.55)' : 'rgba(170,186,200,0.45)';
    g.beginPath(); g.arc(rnd() * W, 800 + rnd() * (H - 800), 0.6 + rnd() * 1.6, 0, 6.283); g.fill();
  }
  const rd = r.createLinearGradient(0, 760, 0, H);
  rd.addColorStop(0, 'rgba(240,240,240,0)'); rd.addColorStop(1, 'rgba(240,240,240,0.8)');
  r.fillStyle = rd; r.fillRect(0, 760, W, H - 760);
  // aspereza no verde e metal no azul (o que o three lê de cada mapa)
  const cw = W * k, ch = H * k, ri = r.getImageData(0, 0, cw, ch).data, mi = m.getImageData(0, 0, cw, ch).data;
  const out = r.createImageData(cw, ch), o = out.data;
  for (let i = 0; i < o.length; i += 4) { o[i] = 255; o[i + 1] = ri[i]; o[i + 2] = mi[i]; o[i + 3] = 255; }
  r.putImageData(out, 0, 0);
  return { color: tex(C.c, true), bump: tex(B.c, false), rm: tex(Rg.c, false) };
}

// ─── Geometria ──────────────────────────────────────────────────────────

/** Elipse horizontal (de `a0` a `a1`) na altura `y`. */
class Ell extends THREE.Curve<THREE.Vector3> {
  constructor(private ra: number, private rb: number, private yy: number, private a0 = 0, private a1 = Math.PI * 2) { super(); }
  getPoint(t: number, o = new THREE.Vector3()) { const an = this.a0 + (this.a1 - this.a0) * t; return o.set(Math.cos(an) * this.ra, this.yy, Math.sin(an) * this.rb); }
}
/** Meridiano do domo na direção (dx, dz), de `t0` a `t1`. */
class Mer extends THREE.Curve<THREE.Vector3> {
  private dx: number; private dz: number;
  constructor(dx: number, dz: number, private t0: number, private t1: number, private k: number) { super(); const l = Math.hypot(dx, dz) || 1; this.dx = dx / l; this.dz = dz / l; }
  getPoint(t: number, o = new THREE.Vector3()) { const th = this.t0 + (this.t1 - this.t0) * t, s = Math.sin(th), c = Math.cos(th); return o.set(SX * this.k * s * this.dx, SY * this.k * c, SZ * this.k * s * this.dz); }
}

/** Segmento de pata (torno): engrossa no meio, achatado e curvo. */
function limbGeo(len: number, r0: number, r1: number, bulge: number, bend: number, flat: number) {
  const pts = [new THREE.Vector2(0.0001, 0)];
  const N = 14;
  for (let i = 0; i <= N; i++) {
    const t = i / N, sn = Math.sin(Math.PI * t);
    const rr = (r0 + (r1 - r0) * t) * (0.8 + 0.2 * Math.sqrt(sn)) * (1 + bulge * sn);
    pts.push(new THREE.Vector2(Math.max(0.0005, rr), t * len));
  }
  pts.push(new THREE.Vector2(0.0001, len));
  const g = new THREE.LatheGeometry(pts, 16);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const t = p.getY(i) / len; p.setX(i, p.getX(i) * flat + bend * len * Math.sin(Math.PI * t)); }
  g.computeVertexNormals();
  return g;
}

function palmGeo(k: number) {
  const g = new THREE.SphereGeometry(1, 40, 30);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i);
    const y = p.getY(i);
    let z = p.getZ(i);
    const taper = 1 - 0.25 * Math.max(0, y);
    x *= (x > 0 ? 1.14 : 0.86) * taper; z *= taper;
    const n = 1 + 0.028 * Math.sin(x * 9 + y * 7) * Math.sin(z * 8 - y * 5) + 0.012 * Math.sin(y * 23 + x * 17);
    p.setXYZ(i, x * 0.1 * k * n, y * 0.165 * k, z * 0.08 * k * n);
  }
  g.computeVertexNormals();
  return g;
}

const rb = (w: number, h: number, d: number, r: number) => new RoundedBoxGeometry(w, h, d, 2, Math.min(r, Math.min(w, h, d) / 2 - 0.0005));

interface LegDef { x: number; y: number; z: number; splay: number; a1: number; a2: number; a3: number }
interface Leg { root: THREE.Group; base: THREE.Vector3; fem: THREE.Group; tib: THREE.Group; dac: THREE.Group; yaw: THREE.Group; lift: THREE.Group; d: LegDef; rear: boolean; phase: number; amp: number; tip: THREE.Object3D }
interface Claw { side: number; root: THREE.Group; base: THREE.Vector3; sh: THREE.Group; pitch: THREE.Group; car: THREE.Group; mj: THREE.Group; cj: THREE.Group; tip: THREE.Object3D }
interface ArmPose { sh: number; el: number; op: number; lunge: number; pitch: number; yw?: number }

const ease = (x: number) => (x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2);
const ss = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const REST: ArmPose = { sh: 0, el: 0, op: 0, lunge: 0, pitch: 0 };

/** Golpe das garras (do original): arma (u < 0,38), bate (até 0,5) e volta. */
function atkPose(u: number): ArmPose {
  if (u <= 0 || u >= 1) return REST;
  if (u < 0.38) { const k = ease(u / 0.38); return { sh: -0.599 * k, el: 0.096 * k, op: 0.55 * k, lunge: -0.06 * k, pitch: -0.14 * k }; }
  if (u < 0.5) { const k = (u - 0.38) / 0.12, e = k * k; return { sh: -0.599 + 0.699 * e, el: 0.096 - 0.396 * e, op: 0.55 - 0.7 * Math.min(1, k * 1.4), lunge: -0.06 + 0.2 * e, pitch: -0.14 + 0.2 * e }; }
  const k = ease((u - 0.5) / 0.5);
  return { sh: 0.1 * (1 - k), el: -0.3 * (1 - k), op: -0.15 * (1 - k), lunge: 0.14 * (1 - k), pitch: 0.06 * (1 - k) };
}
/** Arremesso (do original): pega a pedra em 0,34, solta em 0,69. [u, ombro, cotovelo, abre, avança, inclina, gira] */
const THROW_KEYS = [
  [0, 0, 0, 0, 0, 0, 0],
  [0.28, -0.2, 0.27, 0.6, 0.04, 0.06, 0],
  [0.35, -0.2, 0.27, -0.1, 0.04, 0.06, 0],
  [0.46, -0.138, -0.312, -0.1, 0, -0.02, 0.361],
  [0.64, -0.345, -0.779, -0.1, -0.08, -0.16, 0.723],
  [0.7, 0.069, -0.069, 0.6, 0.12, 0.08, 0],
  [0.8, 0.042, -0.041, 0.3, 0.08, 0.05, 0],
  [1, 0, 0, 0, 0, 0, 0],
];
function keyPose(keys: number[][], u: number): ArmPose {
  if (u <= 0 || u >= 1) return REST;
  let i = 0;
  while (i < keys.length - 2 && u > keys[i + 1][0]) i++;
  const a = keys[i], b = keys[i + 1];
  let k = Math.min(1, Math.max(0, (u - a[0]) / (b[0] - a[0])));
  k = k * k * (3 - 2 * k);
  const f = (j: number) => a[j] + (b[j] - a[j]) * k;
  return { sh: f(1), el: f(2), op: f(3), lunge: f(4), pitch: f(5), yw: f(6) };
}

/** O que `HermitBoss` pede a cada quadro. */
export interface CrabDrive {
  /** Andar (0–1) e passadas por segundo. */
  walk: number;
  hz: number;
  /** Ação das garras e o progresso (0–1). */
  act: 'atk' | 'throw' | null;
  u: number;
  /** Recolher na concha (0/1) e os olhos espiando (0–1). */
  hide: number;
  peek: number;
  /** Morto (0 → 1: tomba e encolhe). */
  dead: number;
  /** Fúria: LEDs vermelhos acesos. */
  rage: number;
  /** Atordoado (olhos girando, garras caídas). */
  daze: number;
}

/** Caranguejo-ermitão montado (unidades do modelo; o chefe aplica a escala). */
export class HermitCrabModel {
  readonly root = new THREE.Group();
  /** Inclinação (rumo e chão) fica no `root`; o `pivot` balança e abaixa. */
  private pivot = new THREE.Group();
  private soft = new THREE.Group();
  readonly shell = new THREE.Group();
  private legs: Leg[] = [];
  readonly claws: Claw[] = [];
  private eyes: { g: THREE.Group; s: number }[] = [];
  private ants: THREE.Group[] = [];
  private antennules: THREE.Group[] = [];
  private mouth: { g: THREE.Group; base: number; ph: number }[] = [];
  private mats: Record<string, THREE.MeshStandardMaterial> = {};
  private fleshMats: THREE.MeshStandardMaterial[] = [];
  /** Pontos para alvos e golpes (no espaço do modelo). */
  readonly headRef = new THREE.Object3D();
  readonly eyeRef = new THREE.Object3D();
  readonly shellRef = new THREE.Object3D();
  readonly gripRef = new THREE.Object3D();
  private t = 0;
  private walkPh = 0;
  private walkW = 0;
  private hideV = 1;
  private ear = 0;
  private wasDown = true;
  /** A concha bateu no chão neste quadro (poeira e tremor). */
  thud = false;
  /** Passada que pisou neste quadro (para o tremor dos passos). */
  step = false;
  private lastStep = 0;

  constructor(hi: boolean) {
    const T = textures(hi);
    const phys = (o: THREE.MeshPhysicalMaterialParameters) => new THREE.MeshPhysicalMaterial(o);
    const std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(o);
    const chit = (t: ChitinTex, extra: THREE.MeshPhysicalMaterialParameters = {}) => phys({ map: t.map, bumpMap: t.bump, bumpScale: 0.012, roughness: 0.38, clearcoat: 0.6, clearcoatRoughness: 0.26, ...extra });
    const M = {
      shell: phys({ map: T.shell.color, bumpMap: T.shell.bump, bumpScale: 0.03, roughnessMap: T.shell.rm, roughness: 1, metalnessMap: T.shell.rm, metalness: 1, clearcoat: 0.25, clearcoatRoughness: 0.45 }),
      shellIn: std({ color: 0x2a2e33, roughness: 0.88, bumpMap: T.nz, bumpScale: 0.02, side: THREE.BackSide }),
      rim: phys({ color: 0xc6cace, roughness: 0.42, metalness: 0.55, bumpMap: T.nz, bumpScale: 0.01, clearcoat: 0.2 }),
      lip: phys({ color: 0x7e868f, roughness: 0.5, metalness: 0.6 }),
      belly: std({ color: 0x33383e, roughness: 0.75, bumpMap: T.nz, bumpScale: 0.02 }),
      dark: std({ color: 0x2b3036, roughness: 0.55, metalness: 0.35 }),
      bolt: std({ color: 0x9ca4ac, roughness: 0.32, metalness: 0.9 }),
      glass: phys({ color: 0x0e1216, roughness: 0.05, metalness: 0.2, clearcoat: 1 }),
      redLed: std({ color: 0xff4a3a, emissive: 0xff3a2a, emissiveIntensity: 2.4 }),
      amberLed: std({ color: 0xffb04a, emissive: 0xffa53a, emissiveIntensity: 2 }),
      legA: chit(T.legA), legB: chit(T.legB), legT: chit(T.legT), claw: chit(T.claw, { bumpScale: 0.018 }), head: chit(T.head), fin: chit(T.fin, { roughness: 0.3 }),
      pale: chit(T.pale, { roughness: 0.45, clearcoat: 0.45 }),
      mem: phys({ color: 0x5a3a22, roughness: 0.55, clearcoat: 0.35 }),
      abd: phys({ color: 0xe2d0a0, roughness: 0.45, clearcoat: 0.5, clearcoatRoughness: 0.3 }),
      hair: std({ color: 0x4a3322, roughness: 0.9 }),
      hairL: std({ color: 0x8a6a3e, roughness: 0.9 }),
      cornea: phys({ color: 0x0a0b0d, roughness: 0.06, clearcoat: 1, clearcoatRoughness: 0.02, bumpMap: T.facet, bumpScale: 0.004 }),
      eyeStalk: chit(T.legB),
      ant: phys({ map: T.ant, roughness: 0.4, clearcoat: 0.5 }),
    };
    this.mats = M;
    this.fleshMats = [M.legA, M.legB, M.legT, M.claw, M.head, M.fin, M.pale, M.mem, M.abd, M.eyeStalk];
    const rnd = mulb(4471);
    const hairs = hi;

    const hairGeo = new THREE.ConeGeometry(0.0016, 1, 3);
    hairGeo.translate(0, 0.5, 0);
    const memGeo = new THREE.SphereGeometry(1, 12, 9);
    const addHairs = (parent: THREE.Object3D, len: number, r0: number, r1: number, n: number, flat: number, lMax: number, mat: THREE.Material, tMin = 0.12) => {
      if (!hairs || n <= 0) return;
      const im = new THREE.InstancedMesh(hairGeo, mat, n);
      const o = new THREE.Object3D(), dir = new THREE.Vector3();
      for (let i = 0; i < n; i++) {
        const t = tMin + rnd() * (0.96 - tMin), ph = rnd() * Math.PI * 2, rr = (r0 + (r1 - r0) * t) * 0.97;
        o.position.set(Math.cos(ph) * rr * flat, t * len, Math.sin(ph) * rr);
        dir.set(Math.cos(ph) * flat, 0.5 + rnd() * 0.9, Math.sin(ph)).normalize();
        o.quaternion.setFromUnitVectors(UP, dir);
        o.scale.set(1, lMax * (0.4 + rnd() * 0.6), 1);
        o.updateMatrix();
        im.setMatrixAt(i, o.matrix);
      }
      parent.add(im);
    };
    const mesh = (geo: THREE.BufferGeometry, mat: THREE.Material, parent: THREE.Object3D, x = 0, y = 0, z = 0) => {
      const mm = new THREE.Mesh(geo, mat);
      mm.position.set(x, y, z);
      parent.add(mm);
      return mm;
    };
    interface SegOpt { flat?: number; bulge?: number; bend?: number; hairs?: number; hairLen?: number; hairMat?: THREE.Material; hairFrom?: number }
    const seg = (parent: THREE.Object3D, len: number, r0: number, r1: number, mat: THREE.Material, rx: number, rz: number, o: SegOpt = {}) => {
      const flat = o.flat ?? 0.84;
      const j = new THREE.Group();
      j.rotation.set(rx, 0, rz);
      parent.add(j);
      mesh(limbGeo(len, r0, r1, o.bulge ?? 0.12, o.bend ?? 0, flat), mat, j);
      const mm = mesh(memGeo, M.mem, j);
      mm.scale.set(r0 * 0.9 * flat, r0 * 0.7, r0 * 0.9);
      mm.userData.noShadow = true; // junta escondida: não precisa de sombra
      if (o.hairs) addHairs(j, len, r0, r1, o.hairs, flat, o.hairLen ?? 0.028, o.hairMat ?? M.hair, o.hairFrom);
      const end = new THREE.Group();
      end.position.y = len;
      j.add(end);
      return { j, end };
    };

    // ---------- Corpo ----------
    const crab = this.root, pivot = this.pivot;
    pivot.position.y = 0.45;
    crab.add(pivot);
    const body = new THREE.Group();
    body.position.y = -0.45;
    pivot.add(body);

    // Concha
    const shell = this.shell;
    shell.position.set(0, 0.5, -0.06);
    shell.rotation.x = -0.277;
    body.add(shell);
    const dome = new THREE.SphereGeometry(1, 72, 36, 0, Math.PI * 2, 0, Math.PI / 2);
    mesh(dome, M.shell, shell).scale.set(SX, SY, SZ);
    mesh(dome, M.shellIn, shell).scale.set(SX * 0.985, SY * 0.985, SZ * 0.985);
    mesh(new THREE.TubeGeometry(new Ell(SX + 0.012, SZ + 0.012, 0), 120, 0.032, 10, true), M.rim, shell);
    mesh(new THREE.TubeGeometry(new Ell(SX - 0.02, SZ - 0.02, -0.015), 120, 0.02, 8, true), M.lip, shell);
    mesh(new THREE.SphereGeometry(1, 32, 16), M.belly, shell, 0, 0.04, -0.1).scale.set(0.5, 0.05, 0.6);
    mesh(rb(0.22, 0.065, 0.05, 0.016), M.rim, shell, 0, 0.06, -0.795).rotation.x = 0.25;
    mesh(rb(0.14, 0.018, 0.02, 0.006), M.dark, shell, 0, 0.06, -0.825).rotation.x = 0.25;
    for (const s of [-1, 1]) {
      mesh(rb(0.035, 0.11, 0.1, 0.012), M.rim, shell, s * 0.612, 0.085, 0.05).rotation.z = -s * 0.5;
      mesh(rb(0.03, 0.075, 0.07, 0.008), M.dark, shell, s * 0.628, 0.085, 0.05).rotation.z = -s * 0.5;
    }
    const lat = (th: number, k: number) => new Ell(SX * Math.sin(th) * k, SZ * Math.sin(th) * k, SY * Math.cos(th) * k);
    mesh(new THREE.TubeGeometry(lat(0.95, 1.004), 120, 0.008, 6, true), M.rim, shell);
    mesh(new THREE.TubeGeometry(lat(1.28, 1.004), 120, 0.011, 6, true), M.rim, shell);
    mesh(new THREE.TubeGeometry(new Mer(0, 1, -1.42, 1.42, 1.006), 100, 0.017, 8, false), M.rim, shell);
    for (const d of [[0.95, -0.31], [-0.95, -0.31], [0.6, 0.8], [-0.6, 0.8]]) mesh(new THREE.TubeGeometry(new Mer(d[0], d[1], 0.35, 1.5, 1.004), 48, 0.009, 6, false), M.rim, shell);
    const visor = new Ell(SX + 0.035, SZ + 0.035, -0.005, 0.12 * Math.PI, 0.88 * Math.PI);
    mesh(new THREE.TubeGeometry(visor, 80, 0.042, 10, false), M.rim, shell).scale.y = 0.55;
    for (const t of [0, 1]) { const p = visor.getPoint(t); mesh(new THREE.SphereGeometry(0.042, 12, 8), M.rim, shell, p.x, p.y * 0.55, p.z).scale.y = 0.55; }
    const rivPts: number[][] = [];
    for (let i = 0; i < 64; i++) { const an = (i / 64) * Math.PI * 2; rivPts.push([Math.cos(an) * (SX + 0.012), 0.03, Math.sin(an) * (SZ + 0.012)]); }
    for (let i = 0; i < 44; i++) { const an = (i / 44) * Math.PI * 2, th = 1.22, k = 1.006; rivPts.push([SX * Math.sin(th) * k * Math.cos(an), SY * Math.cos(th) * k, SZ * Math.sin(th) * k * Math.sin(an)]); }
    for (let i = 0; i < 26; i++) { const th = -1.3 + (i / 25) * 2.6, k = 1.008; for (const x of [-0.035, 0.035]) rivPts.push([x, SY * Math.cos(th) * k, SZ * Math.sin(th) * k]); }
    const riv = new THREE.InstancedMesh(new THREE.SphereGeometry(0.011, 8, 6), M.bolt, rivPts.length);
    const dm = new THREE.Object3D();
    rivPts.forEach((q, i) => { dm.position.set(q[0], q[1], q[2]); dm.updateMatrix(); riv.setMatrixAt(i, dm.matrix); });
    shell.add(riv);
    const onShell = (dx: number, dz: number, th: number) => {
      const l = Math.hypot(dx, dz); dx /= l; dz /= l;
      const p = new THREE.Vector3(SX * Math.sin(th) * dx, SY * Math.cos(th), SZ * Math.sin(th) * dz);
      const n = new THREE.Vector3(p.x / (SX * SX), p.y / (SY * SY), p.z / (SZ * SZ)).normalize();
      const g = new THREE.Group();
      g.position.copy(p);
      g.quaternion.setFromUnitVectors(UP, n);
      shell.add(g);
      return g;
    };
    const s1 = onShell(-0.7, 0.7, 0.75);
    mesh(new THREE.CylinderGeometry(0.05, 0.058, 0.035, 24), M.rim, s1, 0, 0.012, 0);
    mesh(new THREE.CylinderGeometry(0.034, 0.034, 0.012, 24), M.glass, s1, 0, 0.032, 0);
    mesh(new THREE.SphereGeometry(0.011, 10, 6), M.redLed, s1, 0.012, 0.038, 0.006).userData.noShadow = true;
    const s2 = onShell(0.92, -0.39, 0.95);
    mesh(rb(0.1, 0.03, 0.055, 0.01), M.rim, s2, 0, 0.01, 0);
    mesh(rb(0.07, 0.012, 0.024, 0.005), M.amberLed, s2, 0, 0.028, 0).userData.noShadow = true;
    const s3 = onShell(0.3, -0.95, 0.55);
    mesh(rb(0.12, 0.024, 0.09, 0.01), M.rim, s3, 0, 0.008, 0);
    for (const x of [-0.03, 0, 0.03]) mesh(rb(0.016, 0.01, 0.07, 0.004), M.dark, s3, x, 0.022, 0);
    for (const r2 of [[1.15, 1.42], [1.58, 1.85]]) {
      const th = 1.15, k = 1.035;
      const curve = new Ell(SX * Math.sin(th) * k, SZ * Math.sin(th) * k, SY * Math.cos(th) * k, r2[0] * Math.PI, r2[1] * Math.PI);
      mesh(new THREE.TubeGeometry(curve, 32, 0.013, 8, false), M.dark, shell);
      for (const t of [0.08, 0.5, 0.92]) { const p = curve.getPoint(t); mesh(rb(0.036, 0.036, 0.036, 0.008), M.rim, shell, p.x, p.y, p.z); }
    }
    this.shellRef.position.set(0, SY * 0.45, 0);
    shell.add(this.shellRef);

    // Cabeça (escudo) e abdômen
    const headGeo = new THREE.SphereGeometry(1, 40, 26);
    {
      const p = headGeo.attributes.position;
      for (let i = 0; i < p.count; i++) {
        let x = p.getX(i), y = p.getY(i);
        const z = p.getZ(i);
        const fr = 1 - 0.22 * Math.max(0, z);
        x *= fr; y *= y > 0 ? 1 : 0.8;
        const n = 1 + 0.025 * Math.sin(x * 11 + z * 6) * Math.sin(y * 9);
        p.setXYZ(i, x * 0.19 * n, y * 0.145 * n, z * 0.215 * n);
      }
      headGeo.computeVertexNormals();
    }
    mesh(headGeo, M.head, body, 0, 0.47, 0.46);
    this.headRef.position.set(0, 0.47, 0.5);
    body.add(this.headRef);
    mesh(new THREE.SphereGeometry(1, 24, 14), M.head, body, 0, 0.445, 0.62).scale.set(0.075, 0.055, 0.06);
    for (const a of [[0.36, 0.14, 0.24, 0.1], [0.345, -0.1, 0.22, 0.09], [0.33, -0.32, 0.19, 0.08]]) mesh(new THREE.SphereGeometry(1, 24, 14), M.abd, body, 0, a[0], a[1]).scale.set(a[2], a[3], 0.15);

    // Olhos, antenas e peças bucais
    for (const s of [-1, 1]) {
      const eg = new THREE.Group();
      eg.position.set(0.06 * s, 0.5, 0.66);
      eg.rotation.set(0.793, 0, -0.3 * s);
      body.add(eg);
      const st = seg(eg, 0.24, 0.02, 0.015, M.eyeStalk, 0, 0, { bulge: 0.06, flat: 1, hairs: 10, hairLen: 0.012, hairMat: M.hairL });
      mesh(new THREE.SphereGeometry(0.043, 24, 16), M.cornea, st.end, 0, 0.02, 0.006).scale.set(1, 1.08, 1);
      mesh(new THREE.TorusGeometry(0.041, 0.007, 8, 28), M.legB, st.end, 0, 0.004, 0).rotation.x = Math.PI / 2;
      this.eyes.push({ g: eg, s });
      const ag = new THREE.Group();
      ag.position.set(0.035 * s, 0.5, 0.63);
      body.add(ag);
      const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.06 * s, 0.07, 0.15), new THREE.Vector3(0.2 * s, 0.12, 0.36), new THREE.Vector3(0.38 * s, 0.08, 0.54), new THREE.Vector3(0.52 * s, 0, 0.62)]);
      mesh(new THREE.TubeGeometry(curve, 40, 0.0042, 6, false), M.ant, ag).userData.noShadow = true;
      mesh(new THREE.SphereGeometry(0.009, 8, 6), M.ant, ag);
      this.ants.push(ag);
      const an = new THREE.Group();
      an.position.set(0.018 * s, 0.53, 0.64);
      an.rotation.set(0.9, 0, -0.15 * s);
      body.add(an);
      const a1 = seg(an, 0.07, 0.006, 0.004, M.ant, 0, 0, { flat: 1, bulge: 0 });
      for (const bb of [-0.35, 0.35]) {
        const fl = new THREE.Group();
        fl.rotation.z = bb;
        a1.end.add(fl);
        mesh(limbGeo(0.035, 0.0035, 0.0012, 0, 0, 1), M.ant, fl);
        addHairs(fl, 0.035, 0.0035, 0.0012, 10, 1, 0.008, M.hairL, 0.2);
      }
      this.antennules.push(an);
      [[0.03, 0.43, 0.6, 0.045], [0.05, 0.415, 0.58, 0.055], [0.068, 0.405, 0.555, 0.06]].forEach((q, i) => {
        const mp = new THREE.Group();
        mp.position.set(q[0] * s, q[1], q[2]);
        mp.rotation.set(2.35, 0, 0.18 * s);
        body.add(mp);
        const a = seg(mp, q[3], 0.012, 0.01, M.legA, 0, 0, { flat: 0.7, bulge: 0.1, hairs: 12, hairLen: 0.014, hairMat: M.hairL });
        seg(a.end, q[3] * 0.8, 0.01, 0.005, M.legT, 0.5, 0, { flat: 0.7, hairs: 10, hairLen: 0.014, hairMat: M.hairL });
        this.mouth.push({ g: mp, base: 2.35, ph: i * 1.3 + (s > 0 ? 0 : 0.7) });
      });
    }
    // o olho direito marca o ponto fraco (os olhos espiam da concha)
    this.eyeRef.position.set(0, 0.62, 0.72);
    body.add(this.eyeRef);

    // Patas (ângulos do original: nenhuma parte atravessa a concha)
    const L1 = 0.419, L2 = 0.316, L3 = 0.2;
    const coxa = (parent: THREE.Object3D, vec: number[], r: number, mat: THREE.Material) => {
      const dv = new THREE.Vector3(vec[0], vec[1], vec[2]), len = dv.length();
      const g = new THREE.Group();
      g.quaternion.setFromUnitVectors(UP, dv.normalize());
      parent.add(g);
      mesh(limbGeo(len, r, r * 1.1, 0.1, 0, 0.9), mat, g);
    };
    const makeLeg = (side: number, d: LegDef, k: number, mats: THREE.Material[], phase: number, amp: number, hairy: boolean) => {
      const root = new THREE.Group();
      root.position.set(d.x * side, d.y, d.z);
      if (side < 0) root.scale.x = -1;
      body.add(root);
      coxa(root, [0.05 - d.x, 0.02, 0], 0.05 * k, mats[0]);
      const yaw = new THREE.Group();
      yaw.rotation.y = d.splay;
      root.add(yaw);
      const lift = new THREE.Group();
      yaw.add(lift);
      const h = hairy ? 1 : 0.3;
      const fem = seg(lift, L1 * k, 0.05 * k, 0.041 * k, mats[0], 0, d.a1, { bulge: 0.2, bend: -0.03, hairs: Math.round(16 * h), hairLen: 0.026 });
      const tib = seg(fem.end, L2 * k, 0.041 * k, 0.032 * k, mats[1], 0, d.a2, { bulge: 0.12, bend: -0.02, hairs: Math.round(24 * h), hairLen: 0.03 });
      const dac = seg(tib.end, L3 * k, 0.031 * k, 0.003, mats[2], 0, d.a3, { bulge: 0.05, bend: 0.08, hairs: Math.round(22 * h), hairLen: 0.034, hairFrom: 0.05 });
      const tip = new THREE.Object3D();
      dac.end.add(tip);
      this.legs.push({ root, base: root.position.clone(), fem: fem.j, tib: tib.j, dac: dac.j, yaw, lift, d, rear: !hairy, phase, amp, tip });
    };
    const legDefs: LegDef[] = [
      { x: 0.238, y: 0.391, z: 0.3, splay: -0.55, a1: -1.315, a2: -1.406, a3: -0.273 },
      { x: 0.178, y: 0.355, z: 0.12, splay: -0.1, a1: -1.365, a2: -1.31, a3: 0.4 },
      { x: 0.14, y: 0.266, z: -0.08, splay: 0.4, a1: -1.141, a2: -1.66, a3: 0.636 },
    ];
    const rearDef: LegDef = { x: 0.302, y: 0.22, z: -0.373, splay: 0.652, a1: -1.363, a2: -1.31, a3: 0.7 };
    for (const s of [-1, 1]) {
      const off = s < 0 ? Math.PI : 0;
      const mats = [M.legA, M.legB, M.legT];
      makeLeg(s, legDefs[0], 1, mats, off, 1, true);
      makeLeg(s, legDefs[1], 1, mats, off + Math.PI, 1, true);
      makeLeg(s, legDefs[2], 1, mats, off, 1, true);
      makeLeg(s, rearDef, 0.8, [M.pale, M.pale, M.pale], off + Math.PI, 0.5, false);
    }
    mesh(new THREE.SphereGeometry(1, 28, 16), M.head, body, 0, 0.31, 0.12).scale.set(0.16, 0.07, 0.36);

    // Garras (a direita é maior)
    const teeth = (parent: THREE.Object3D, inward: number, k: number) => {
      const cone = new THREE.ConeGeometry(0.0055 * k, 0.014 * k, 5);
      for (let i = 0; i < 6; i++) mesh(cone, M.fin, parent, inward * 0.016 * k * (1 - i * 0.1), (0.03 + i * 0.021) * k, 0).rotation.z = (-inward * Math.PI) / 2;
    };
    for (const s of [-1, 1]) {
      const k = s > 0 ? 1.06 : 1;
      const root = new THREE.Group();
      root.position.set(0.18 * s, 0.36, 0.58);
      if (s < 0) root.scale.x = -1;
      body.add(root);
      coxa(root, [-0.13, 0.04, -0.08], 0.05, M.legA);
      const sh = new THREE.Group();
      sh.rotation.y = 0.15;
      root.add(sh);
      const pitch = new THREE.Group();
      sh.add(pitch);
      const mer = seg(pitch, 0.24, 0.05 * k, 0.058 * k, M.legA, 1.082, 0, { bulge: 0.22, hairs: 30, hairLen: 0.026 });
      const car = seg(mer.end, 0.17, 0.058 * k, 0.064 * k, M.legB, 0.936, 0, { bulge: 0.2, hairs: 26, hairLen: 0.024 });
      const cj = new THREE.Group();
      cj.rotation.x = 0.5;
      car.end.add(cj);
      mesh(palmGeo(k), M.claw, cj, 0, 0.14 * k, 0);
      if (hairs) {
        const ph = new THREE.InstancedMesh(hairGeo, M.hair, 60), o = new THREE.Object3D(), d = new THREE.Vector3();
        for (let i = 0; i < 60; i++) {
          const u = rnd() * Math.PI * 2, v = Math.acos(rnd() * 1.6 - 0.8);
          d.set(Math.sin(v) * Math.cos(u), Math.cos(v), Math.sin(v) * Math.sin(u));
          o.position.set(d.x * 0.1 * k * (d.x > 0 ? 1.1 : 0.88), 0.14 * k + d.y * 0.165 * k, d.z * 0.08 * k);
          o.quaternion.setFromUnitVectors(UP, d.clone().add(new THREE.Vector3(0, 0.6, 0)).normalize());
          o.scale.set(1, 0.012 + rnd() * 0.02, 1);
          o.updateMatrix();
          ph.setMatrixAt(i, o.matrix);
        }
        cj.add(ph);
      }
      const fj = new THREE.Group();
      fj.position.set(-0.042 * k, 0.27 * k, 0);
      fj.rotation.z = 0.1;
      cj.add(fj);
      mesh(limbGeo(0.16 * k, 0.034 * k, 0.004, 0.06, 0.05, 0.75), M.fin, fj);
      teeth(fj, 1, k);
      const tip = new THREE.Object3D();
      tip.position.y = 0.16 * k;
      fj.add(tip);
      const mj = new THREE.Group();
      mj.position.set(0.046 * k, 0.25 * k, 0);
      cj.add(mj);
      mesh(limbGeo(0.18 * k, 0.036 * k, 0.004, 0.06, -0.06, 0.75), M.fin, mj);
      teeth(mj, -1, k);
      const mm = mesh(memGeo, M.mem, mj);
      mm.scale.setScalar(0.03 * k);
      mm.userData.noShadow = true;
      if (s > 0) { this.gripRef.position.set(0.005, 0.4, 0.01); cj.add(this.gripRef); }
      this.claws.push({ side: s, root, base: root.position.clone(), sh, pitch, car: car.j, mj, cj, tip });
    }

    // Partes moles: tudo menos a concha, para poder recolher para dentro dela
    body.add(this.soft);
    for (const c of body.children.filter((c) => c !== shell && c !== this.soft)) this.soft.add(c);

    // sombra de contato (mancha fofa embaixo; ajuda quando não há sombra do sol)
    const cc = cvs(128, 128), cg = ctx2d(cc), grd = cg.createRadialGradient(64, 64, 0, 64, 64, 64);
    grd.addColorStop(0, 'rgba(20,28,38,0.55)'); grd.addColorStop(0.55, 'rgba(20,28,38,0.22)'); grd.addColorStop(1, 'rgba(20,28,38,0)');
    cg.fillStyle = grd; cg.fillRect(0, 0, 128, 128);
    const contact = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 2.0), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cc), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
    contact.rotation.x = -Math.PI / 2;
    contact.position.y = 0.02;
    crab.add(contact);
  }

  /** Pisca de dano nas partes moles (0–1). */
  flash(k: number) {
    for (const m of this.fleshMats) { m.emissive.setRGB(0.9, 0.25, 0.1); m.emissiveIntensity = k * 0.8; }
  }

  /** Anima um quadro. `dt` já vem com a velocidade do bicho. */
  animate(dt: number, d: CrabDrive) {
    this.t += dt;
    const tt = this.t;
    this.thud = false;
    this.step = false;
    // esconder (rápido) e sair da concha (devagar)
    const hideT = Math.max(d.hide, d.dead > 0 ? 1 : 0);
    this.hideV += (hideT - this.hideV) * Math.min(1, dt * (hideT > this.hideV ? 7 : 1.6));
    let fold = ss(0, 0.55, this.hideV), drop = ss(0.3, 1, this.hideV);
    if (d.dead > 0) { fold = Math.min(fold, 0.55 + 0.25 * (1 - d.dead)); drop = Math.max(drop, d.dead); }
    const keep = 1 - fold;
    const wantWalk = this.hideV < 0.05 ? d.walk : 0;
    this.walkW += (wantWalk - this.walkW) * Math.min(1, dt * 4);
    const walkW = this.walkW;
    this.walkPh += dt * Math.PI * 2 * d.hz * walkW;
    const walkPh = this.walkPh;
    const s4 = Math.floor(walkPh / Math.PI);
    if (s4 !== this.lastStep) { this.lastStep = s4; if (walkW > 0.4) this.step = true; }

    for (const L of this.legs) {
      const ph = walkPh + L.phase, c = Math.cos(ph);
      const lift = Math.max(0, c) * walkW * L.amp;
      const q = L.rear ? HIDE.rear : HIDE.leg;
      const yawW = L.d.splay - Math.sin(ph) * 0.3 * walkW * L.amp, tibW = L.d.a2 + lift * 0.387;
      L.yaw.rotation.y = yawW + (q.yaw - yawW) * fold;
      L.lift.rotation.z = Math.sin(tt * 1.8 + L.phase) * 0.004 * keep;
      L.tib.rotation.z = tibW + (q.a2 - tibW) * fold;
      L.fem.rotation.z = L.d.a1 + (q.a1 - L.d.a1) * fold;
      L.dac.rotation.z = L.d.a3 + (q.a3 - L.d.a3) * fold;
      L.root.position.set(L.base.x * (1 - (1 - q.kx) * fold), L.base.y + q.dy * fold, L.base.z * (1 - (1 - q.kz) * fold));
    }

    let pR: ArmPose, pL: ArmPose;
    if (d.act === 'throw') {
      pR = keyPose(THROW_KEYS, d.u);
      pL = { sh: pR.sh * 0.25, el: pR.el * 0.3, op: 0.1 * Math.min(1, d.u * 5), lunge: 0, pitch: 0 };
    } else if (d.act === 'atk') {
      pR = atkPose(d.u);
      pL = atkPose(d.u - 0.05);
    } else if (d.daze > 0) {
      // atordoado: garras caídas e abertas, balançando
      const k = d.daze;
      pR = { sh: 0.25 * k, el: -0.35 * k, op: 0.4 * k, lunge: 0, pitch: 0.08 * k + Math.sin(tt * 5) * 0.03 * k };
      pL = { ...pR };
    } else { pR = REST; pL = REST; }
    const busy = d.act !== null;
    for (const c of this.claws) {
      const p = c.side > 0 ? pR : pL;
      const idle = Math.sin(tt * 1.3 + c.side) * 0.035 + Math.sin(walkPh + (c.side > 0 ? 0 : Math.PI)) * 0.04 * walkW;
      const cl = HIDE.cl, dipS = Math.sin(Math.PI * fold);
      c.pitch.rotation.x = (p.sh + idle) * keep + cl.sh * fold + cl.dip * dipS;
      c.car.rotation.x = 0.936 + p.el * keep + cl.el * fold + cl.edip * dipS;
      c.sh.rotation.y = 0.15 + (p.yw ?? 0) * keep;
      c.root.position.set(c.base.x * (1 - (1 - cl.kx) * fold), c.base.y + cl.dy * fold, c.base.z + cl.dz * fold);
      const twitch = Math.pow(Math.max(0, Math.sin(tt * 0.9 + c.side * 1.3)), 10) * 0.25;
      c.mj.rotation.z = -(0.1 + p.op + twitch * (busy ? 0 : 1)) * keep - 0.02 * fold;
    }

    const pv = this.pivot;
    pv.position.z = pR.lunge * keep;
    pv.rotation.x = pR.pitch * keep + HIDE.Pp * drop;
    pv.position.y = 0.45 + (HIDE.Py - 0.45) * drop + (Math.sin(walkPh * 2) * 0.008 * walkW + Math.sin(tt * 1.7) * 0.004) * keep;
    pv.rotation.z = Math.sin(walkPh) * 0.025 * walkW * keep + d.dead * 0.2;
    this.soft.position.set(0, HIDE.sy * fold, HIDE.sz * fold);
    const down = drop > 0.97;
    if (down && !this.wasDown) this.thud = true;
    if (drop < 0.5) this.wasDown = false; else if (down) this.wasDown = true;

    // olhos recolhem no golpe; antenas e peças bucais sempre se mexem
    const scared = d.act === 'atk' ? Math.sin(Math.min(1, d.u * 1.6) * Math.PI) : 0;
    this.ear += (scared - this.ear) * Math.min(1, dt * 10);
    const peek = d.dead > 0 ? 0 : d.peek;
    const ef = fold * (1 - peek);
    const dz = d.daze;
    this.eyes.forEach((e, i) => {
      e.g.rotation.x = 0.793 + (this.ear * 0.5 + Math.sin(tt * 0.6 + i * 2) * 0.06 + dz * 0.4 * Math.sin(tt * 7 + i * 3)) * (1 - ef) + HIDE.ey.rx * ef;
      e.g.rotation.y = Math.sin(tt * (peek > 0 ? 2.2 : 0.7 + dz * 6) + i * 2.4) * (0.28 + dz * 0.3);
      e.g.scale.setScalar(1 - (1 - HIDE.ey.sc) * ef);
    });
    this.ants.forEach((a, i) => { a.rotation.y = (Math.sin(tt * 2.1 + i * 1.7) * 0.18 + Math.sin(tt * 7.3 + i) * 0.03) * keep + (i === 0 ? -0.8 : 0.8) * fold; a.rotation.x = Math.sin(tt * 1.7 + i) * 0.12 * keep; a.scale.setScalar(1 - 0.65 * fold); });
    this.antennules.forEach((a, i) => { const flick = Math.pow(Math.max(0, Math.sin(tt * 3.2 + i * 1.9)), 16); a.rotation.x = 0.9 - flick * 0.7 * keep; a.scale.setScalar(1 - 0.7 * fold); });
    for (const m of this.mouth) m.g.rotation.x = m.base + Math.sin(tt * 11 + m.ph) * 0.12 * (1 - d.dead);

    // LEDs da concha: âmbar calmo; vermelho piscando na fúria; apagados na morte
    const live = 1 - d.dead;
    this.mats.redLed.emissiveIntensity = live * (d.rage > 0 ? 3 + Math.sin(tt * 14) * 2.2 : 1.6 + Math.sin(tt * 2) * 0.8);
    this.mats.amberLed.emissiveIntensity = live * (1.4 + (Math.sin(tt * 3.1) > 0.6 ? 1.2 : 0));
  }

  /** Quanto está recolhido (0 fora, 1 dentro da concha). */
  get hidden() { return this.hideV; }

  /** Já começa escondido (dormindo) ou já fora. */
  setHidden(on: boolean) { this.hideV = on ? 1 : 0; this.wasDown = on; }

  dispose() {
    this.root.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) m.geometry.dispose(); });
    for (const m of Object.values(this.mats)) m.dispose();
  }
}
