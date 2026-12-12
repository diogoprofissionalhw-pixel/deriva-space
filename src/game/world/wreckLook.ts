import * as THREE from 'three';
import { occAttribute } from './caveLight';

/**
 * Aparência das naves caídas de Hydra: texturas pintadas em canvas (chapas do
 * casco com rebites e desgaste, forro acolchoado de dentro, piso de chapa
 * xadrez) e um atlas de decalques (sangue congelado, arrastos, mãos, garras,
 * recados nas paredes, pegadas, faixas de perigo, o nome das naves). Tudo é
 * gerado uma vez e dividido por todas as naves.
 */

function rng(seed: number) {
  let s = seed;
  return () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
}

function canvas(w: number, h = w) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return { c, g: c.getContext('2d')! };
}

function tex(c: HTMLCanvasElement, srgb = true, repeat = true) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  t.anisotropy = 4;
  return t;
}

/** Desenha `fn` também deslocado de ±S (o desenho dá a volta na textura repetida). */
function wrap(S: number, x: number, y: number, r: number, fn: (x: number, y: number) => void) {
  for (const dx of [-S, 0, S]) for (const dy of [-S, 0, S]) {
    if (x + dx + r < 0 || x + dx - r > S || y + dy + r < 0 || y + dy - r > S) continue;
    fn(x + dx, y + dy);
  }
}

function blot(g: CanvasRenderingContext2D, x: number, y: number, r: number, rgb: string, a: number) {
  const gr = g.createRadialGradient(x, y, 0, x, y, r);
  gr.addColorStop(0, `rgba(${rgb},${a})`);
  gr.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = gr;
  g.fillRect(x - r, y - r, r * 2, r * 2);
}

// ─── Casco por fora ─────────────────────────────────────────────────────

/** Metros que a textura do casco cobre (uma volta de 512 px). */
export const HULL_TILE = 4;

let hull: { map: THREE.Texture; bump: THREE.Texture } | null = null;
/** Chapas de 2 × 1 m desencontradas, costuras com rebites, tinta lascada, sujeira e escorridos. */
function hullTextures() {
  if (hull) return hull;
  const S = 512, R = rng(9137);
  const { c, g } = canvas(S), { c: cb, g: b } = canvas(S);
  g.fillStyle = '#aab3be'; g.fillRect(0, 0, S, S);
  b.fillStyle = '#808080'; b.fillRect(0, 0, S, S);
  const PW = 256, PH = 128;
  for (let row = 0; row < S / PH; row++) for (let col = -1; col < S / PW + 1; col++) {
    const x = col * PW + (row % 2) * (PW / 2), y = row * PH;
    const k = 0.9 + R() * 0.16;
    g.fillStyle = `rgb(${Math.round(170 * k)},${Math.round(179 * k)},${Math.round(190 * k)})`;
    g.fillRect(x, y, PW, PH);
  }
  // sujeira, manchas de fuligem e escorridos (o casco ficou anos no gelo)
  for (let i = 0; i < 70; i++) { const x = R() * S, y = R() * S, r = 20 + R() * 90; wrap(S, x, y, r, (xx, yy) => blot(g, xx, yy, r, '28,30,34', 0.04 + R() * 0.1)); }
  for (let i = 0; i < 14; i++) { const x = R() * S, y = R() * S, r = 30 + R() * 70; wrap(S, x, y, r, (xx, yy) => blot(g, xx, yy, r, '96,58,34', 0.05 + R() * 0.08)); }
  for (let i = 0; i < 90; i++) {
    const x = R() * S, y = R() * S, l = 20 + R() * 110;
    g.strokeStyle = `rgba(30,32,36,${0.05 + R() * 0.12})`;
    g.lineWidth = 1 + R() * 3;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + (R() - 0.5) * 6, y + l); g.stroke();
  }
  // costuras das chapas (sulco escuro, borda clara) e rebites
  const seam = (x1: number, y1: number, x2: number, y2: number) => {
    g.strokeStyle = 'rgba(22,26,30,0.9)'; g.lineWidth = 2.5;
    g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke();
    g.strokeStyle = 'rgba(205,214,224,0.35)'; g.lineWidth = 1;
    g.beginPath(); g.moveTo(x1 + 1.8, y1 + 1.8); g.lineTo(x2 + 1.8, y2 + 1.8); g.stroke();
    b.strokeStyle = '#1a1a1a'; b.lineWidth = 4;
    b.beginPath(); b.moveTo(x1, y1); b.lineTo(x2, y2); b.stroke();
    const n = Math.round(Math.hypot(x2 - x1, y2 - y1) / 11);
    for (let i = 0; i <= n; i++) {
      const t = i / n, ox = y1 === y2 ? 0 : 6, oy = y1 === y2 ? 6 : 0;
      for (const s of [-1, 1]) {
        const x = x1 + (x2 - x1) * t + ox * s, y = y1 + (y2 - y1) * t + oy * s;
        g.fillStyle = '#5f6872'; g.beginPath(); g.arc(x, y, 1.9, 0, Math.PI * 2); g.fill();
        g.fillStyle = 'rgba(220,228,236,0.7)'; g.beginPath(); g.arc(x - 0.6, y - 0.6, 0.8, 0, Math.PI * 2); g.fill();
        b.fillStyle = '#e8e8e8'; b.beginPath(); b.arc(x, y, 2.2, 0, Math.PI * 2); b.fill();
      }
    }
  };
  for (let row = 0; row <= S / PH; row++) seam(0, row * PH, S, row * PH);
  for (let row = 0; row < S / PH; row++) for (let col = 0; col <= S / PW; col++) {
    const x = (col * PW + (row % 2) * (PW / 2)) % S;
    seam(x, row * PH, x, row * PH + PH);
    if (x === 0) seam(S, row * PH, S, row * PH + PH);
  }
  // tinta lascada perto das costuras (aparece o metal escuro)
  for (let i = 0; i < 260; i++) {
    const near = R() < 0.7;
    const x = R() * S, y = near ? Math.round(R() * (S / PH)) * PH + (R() - 0.5) * 18 : R() * S;
    const r = 1.5 + R() * 6, pts = 6;
    g.fillStyle = `rgba(70,74,80,${0.5 + R() * 0.4})`;
    b.fillStyle = '#6a6a6a';
    for (const ctx2 of [g, b]) {
      ctx2.beginPath();
      for (let k = 0; k < pts; k++) { const a = (k / pts) * Math.PI * 2, rr = r * (0.5 + R() * 0.8); k ? ctx2.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr) : ctx2.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
      ctx2.closePath(); ctx2.fill();
    }
  }
  // riscos de arrasto no metal
  for (let i = 0; i < 40; i++) {
    const x = R() * S, y = R() * S, l = 30 + R() * 140, a = (R() - 0.5) * 0.5;
    g.strokeStyle = `rgba(200,208,216,${0.08 + R() * 0.15})`; g.lineWidth = 0.8;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
  }
  hull = { map: tex(c), bump: tex(cb, false) };
  return hull;
}

// ─── Forro de dentro ────────────────────────────────────────────────────

let liner: { map: THREE.Texture; bump: THREE.Texture } | null = null;
/** Painéis acolchoados com costura em losango, etiquetas, ferrugem escorrendo e geada. */
function linerTextures() {
  if (liner) return liner;
  const S = 512, R = rng(2281);
  const { c, g } = canvas(S), { c: cb, g: b } = canvas(S);
  g.fillStyle = '#23272c'; g.fillRect(0, 0, S, S);
  b.fillStyle = '#202020'; b.fillRect(0, 0, S, S);
  const PW = 128, PH = 128;
  for (let y = 0; y < S; y += PH) for (let x = 0; x < S; x += PW) {
    const metal = R() < 0.18;
    const k = 0.85 + R() * 0.25;
    const gr = g.createRadialGradient(x + PW / 2, y + PH / 2, 6, x + PW / 2, y + PH / 2, PW * 0.75);
    if (metal) { gr.addColorStop(0, `rgb(${84 * k | 0},${90 * k | 0},${98 * k | 0})`); gr.addColorStop(1, `rgb(${60 * k | 0},${64 * k | 0},${70 * k | 0})`); }
    else { gr.addColorStop(0, `rgb(${112 * k | 0},${110 * k | 0},${102 * k | 0})`); gr.addColorStop(1, `rgb(${66 * k | 0},${64 * k | 0},${60 * k | 0})`); }
    g.fillStyle = gr; g.fillRect(x + 3, y + 3, PW - 6, PH - 6);
    const bg = b.createRadialGradient(x + PW / 2, y + PH / 2, 6, x + PW / 2, y + PH / 2, PW * 0.7);
    bg.addColorStop(0, metal ? '#9a9a9a' : '#d8d8d8'); bg.addColorStop(1, '#5a5a5a');
    b.fillStyle = bg; b.fillRect(x + 3, y + 3, PW - 6, PH - 6);
    if (!metal) {
      // costura em losango
      g.strokeStyle = 'rgba(30,30,28,0.55)'; g.lineWidth = 1.5; b.strokeStyle = '#3a3a3a'; b.lineWidth = 3;
      for (const ctx2 of [g, b]) {
        ctx2.beginPath();
        for (let d = -PW; d <= PW; d += 32) { ctx2.moveTo(x + d, y); ctx2.lineTo(x + d + PH, y + PH); ctx2.moveTo(x + d + PH, y); ctx2.lineTo(x + d, y + PH); }
        ctx2.save(); ctx2.rect(x + 3, y + 3, PW - 6, PH - 6); ctx2.clip(); ctx2.stroke(); ctx2.restore();
      }
    } else {
      for (const [bx, by] of [[10, 10], [PW - 10, 10], [10, PH - 10], [PW - 10, PH - 10]]) { g.fillStyle = '#9aa2aa'; g.beginPath(); g.arc(x + bx, y + by, 3, 0, Math.PI * 2); g.fill(); }
    }
    // etiqueta amarela ou branca, de vez em quando
    if (R() < 0.22) {
      g.fillStyle = R() < 0.5 ? 'rgba(214,170,40,0.85)' : 'rgba(220,222,214,0.8)';
      const lw = 22 + R() * 26, lh = 10 + R() * 8, lx = x + 14 + R() * (PW - 40 - lw), ly = y + 14 + R() * (PH - 30);
      g.fillRect(lx, ly, lw, lh);
      g.fillStyle = 'rgba(20,20,20,0.7)';
      for (let k = 0; k < 3; k++) g.fillRect(lx + 3, ly + 2 + k * 3, lw * (0.4 + R() * 0.5), 1);
    }
  }
  // ferrugem escorrendo e manchas
  for (let i = 0; i < 26; i++) {
    const x = R() * S, y = R() * S * 0.8, l = 40 + R() * 160, w = 3 + R() * 9;
    const gr = g.createLinearGradient(0, y, 0, y + l);
    gr.addColorStop(0, `rgba(110,58,24,${0.35 + R() * 0.3})`); gr.addColorStop(1, 'rgba(110,58,24,0)');
    g.fillStyle = gr; g.fillRect(x - w / 2, y, w, l);
  }
  for (let i = 0; i < 40; i++) { const x = R() * S, y = R() * S, r = 20 + R() * 70; wrap(S, x, y, r, (xx, yy) => blot(g, xx, yy, r, '16,16,18', 0.15 + R() * 0.25)); }
  // geada nos cantos dos painéis
  for (let i = 0; i < 900; i++) {
    const x = Math.round(R() * (S / PW)) * PW + (R() - 0.5) * 30, y = R() * S;
    g.fillStyle = `rgba(210,228,240,${0.08 + R() * 0.2})`;
    g.fillRect(x, y, 1 + R() * 2, 1 + R() * 2);
  }
  liner = { map: tex(c), bump: tex(cb, false) };
  return liner;
}

// ─── Piso ───────────────────────────────────────────────────────────────

let deck: { map: THREE.Texture; bump: THREE.Texture } | null = null;
/** Chapa xadrez (losangos em relevo), parafusos nos cantos, graxa e geada. */
function deckTextures() {
  if (deck) return deck;
  const S = 256, R = rng(551);
  const { c, g } = canvas(S), { c: cb, g: b } = canvas(S);
  g.fillStyle = '#4d535b'; g.fillRect(0, 0, S, S);
  b.fillStyle = '#707070'; b.fillRect(0, 0, S, S);
  for (let y = 0; y < S; y += 16) for (let x = 0; x < S; x += 16) {
    const o = ((y / 16) % 2) * 8, a = ((x / 16 + y / 16) % 2) ? 0.6 : -0.6;
    for (const [ctx2, col, w] of [[g, 'rgba(150,158,168,0.55)', 2.5], [b, '#d0d0d0', 3]] as [CanvasRenderingContext2D, string, number][]) {
      ctx2.save(); ctx2.translate(x + o + 4, y + 8); ctx2.rotate(a);
      ctx2.strokeStyle = col; ctx2.lineWidth = w; ctx2.lineCap = 'round';
      ctx2.beginPath(); ctx2.moveTo(-4, 0); ctx2.lineTo(4, 0); ctx2.stroke(); ctx2.restore();
    }
  }
  for (let i = 0; i < 30; i++) { const x = R() * S, y = R() * S, r = 10 + R() * 50; wrap(S, x, y, r, (xx, yy) => blot(g, xx, yy, r, '18,18,20', 0.15 + R() * 0.3)); }
  g.strokeStyle = 'rgba(20,22,25,0.9)'; g.lineWidth = 4; g.strokeRect(2, 2, S - 4, S - 4);
  b.strokeStyle = '#202020'; b.lineWidth = 5; b.strokeRect(2, 2, S - 4, S - 4);
  for (const [x, y] of [[12, 12], [S - 12, 12], [12, S - 12], [S - 12, S - 12]]) { g.fillStyle = '#9aa2aa'; g.beginPath(); g.arc(x, y, 4, 0, Math.PI * 2); g.fill(); b.fillStyle = '#fff'; b.beginPath(); b.arc(x, y, 4, 0, Math.PI * 2); b.fill(); }
  for (let i = 0; i < 500; i++) { g.fillStyle = `rgba(215,230,242,${0.06 + R() * 0.16})`; g.fillRect(R() * S, R() * S, 1 + R() * 2, 1 + R() * 2); }
  deck = { map: tex(c), bump: tex(cb, false) };
  return deck;
}

// ─── Decalques ──────────────────────────────────────────────────────────

/** Casas do atlas de decalques (4 × 4). */
export const DECAL = {
  splatter: 0, drag: 1, hands: 2, claws: 3, naoAbra: 4, eleOuve: 5, contagem: 6, dias: 7,
  footprints: 8, hazard: 9, kestrel: 10, shuttleReg: 11, scorch: 12, pool: 13, sos: 14, gash: 15,
} as const;

/** Coordenadas de textura (u0, v0, u1, v1) de uma casa do atlas. */
export function decalUV(tile: number): [number, number, number, number] {
  const cx = tile % 4, cy = Math.floor(tile / 4), e = 0.004;
  // canvas com flipY: a linha 0 do atlas fica em cima (v = 1)
  return [cx / 4 + e, 1 - (cy + 1) / 4 + e, (cx + 1) / 4 - e, 1 - cy / 4 - e];
}

const BLOOD = (a: number) => `rgba(${70 + Math.random() * 30 | 0},4,${6 + Math.random() * 6 | 0},${a})`;

let atlas: THREE.Texture | null = null;
function decalAtlas() {
  if (atlas) return atlas;
  const T = 256, { c, g } = canvas(T * 4);
  const R = rng(7741);
  const cell = (tile: number, fn: () => void) => {
    g.save();
    g.translate((tile % 4) * T, Math.floor(tile / 4) * T);
    g.beginPath(); g.rect(0, 0, T, T); g.clip();
    fn();
    g.restore();
  };
  const blob = (x: number, y: number, r: number, color: string) => {
    g.fillStyle = color;
    g.beginPath();
    const n = 14;
    for (let k = 0; k <= n; k++) { const a = (k / n) * Math.PI * 2, rr = r * (0.7 + R() * 0.5); k ? g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr) : g.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
    g.fill();
  };
  const drips = (x0: number, x1: number, y: number, n: number) => {
    for (let i = 0; i < n; i++) {
      const x = x0 + R() * (x1 - x0), l = 10 + R() * 60, w = 1.5 + R() * 3;
      g.fillStyle = BLOOD(0.85);
      g.fillRect(x - w / 2, y, w, l);
      g.beginPath(); g.arc(x, y + l, w * 0.9, 0, Math.PI * 2); g.fill();
    }
  };
  /** Letras pintadas com o dedo: várias passadas tremidas e escorridos embaixo. */
  const scrawl = (lines: string[], size: number) => {
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = `900 ${size}px "Arial Black", Impact, sans-serif`;
    const lh = size * 1.1, y0 = T / 2 - ((lines.length - 1) * lh) / 2;
    lines.forEach((line, i) => {
      const y = y0 + i * lh;
      for (let p = 0; p < 6; p++) {
        g.fillStyle = BLOOD(0.25 + R() * 0.25);
        g.save(); g.translate(T / 2 + (R() - 0.5) * 5, y + (R() - 0.5) * 5); g.rotate((R() - 0.5) * 0.06); g.fillText(line, 0, 0); g.restore();
      }
      const w = g.measureText(line).width;
      drips(T / 2 - w / 2, T / 2 + w / 2, y + size * 0.3, Math.round(w / 22));
    });
  };
  // 0: respingo de sangue congelado
  cell(DECAL.splatter, () => {
    blob(128, 128, 54, BLOOD(0.92));
    for (let i = 0; i < 9; i++) { const a = R() * Math.PI * 2, d = 40 + R() * 40; g.strokeStyle = BLOOD(0.85); g.lineWidth = 3 + R() * 6; g.lineCap = 'round'; g.beginPath(); g.moveTo(128, 128); g.lineTo(128 + Math.cos(a) * d * 1.4, 128 + Math.sin(a) * d * 1.4); g.stroke(); }
    for (let i = 0; i < 40; i++) { const a = R() * Math.PI * 2, d = 50 + R() * 70; blob(128 + Math.cos(a) * d, 128 + Math.sin(a) * d, 2 + R() * 6, BLOOD(0.9)); }
    blot(g, 128, 128, 40, '20,0,2', 0.6);
  });
  // 1: rastro de arrasto (da esquerda para a direita)
  cell(DECAL.drag, () => {
    for (let x = 0; x < T; x += 2) {
      const w = 60 + Math.sin(x * 0.05) * 14 + (R() - 0.5) * 10, a = 0.35 + 0.5 * (1 - x / T);
      g.fillStyle = BLOOD(a * (0.6 + R() * 0.4));
      g.fillRect(x, 128 - w / 2, 2.5, w);
    }
    for (let k = 0; k < 5; k++) { const y = 128 + (k - 2) * 12 + (R() - 0.5) * 6; g.strokeStyle = BLOOD(0.55); g.lineWidth = 3; g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(80, y + (R() - 0.5) * 10, 170, y + (R() - 0.5) * 16, T, y + (R() - 0.5) * 20); g.stroke(); }
  });
  // 2: mãos escorregando parede abaixo
  cell(DECAL.hands, () => {
    const hand = (x: number, y: number, s: number, rot: number, smear: number) => {
      g.save(); g.translate(x, y); g.rotate(rot); g.scale(s, s);
      g.fillStyle = BLOOD(0.85);
      g.beginPath(); g.ellipse(0, 18, 22, 26, 0, 0, Math.PI * 2); g.fill();
      for (const [fx, len, a] of [[-15, 30, -0.18], [-5, 38, -0.05], [6, 36, 0.05], [16, 28, 0.2]]) { g.save(); g.translate(fx, 0); g.rotate(a); g.beginPath(); g.roundRect(-4.5, -len, 9, len + 6, 4.5); g.fill(); g.restore(); }
      g.save(); g.translate(-22, 22); g.rotate(-0.9); g.beginPath(); g.roundRect(-5, -22, 10, 26, 5); g.fill(); g.restore();
      for (let k = 0; k < 7; k++) { const sx = -18 + k * 6; g.fillStyle = BLOOD(0.5); g.fillRect(sx, 30, 3.5, smear * (0.6 + R() * 0.5)); }
      g.restore();
    };
    hand(80, 70, 1, -0.15, 90);
    hand(170, 110, 0.95, 0.12, 120);
  });
  // 3: marcas de garra no metal (riscos fundos e o metal claro por dentro)
  cell(DECAL.claws, () => {
    for (let k = 0; k < 4; k++) {
      const x0 = 50 + k * 34, y0 = 26 + k * 6;
      g.lineCap = 'round';
      g.strokeStyle = 'rgba(8,8,10,0.8)'; g.lineWidth = 11;
      g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo(x0 + 30, 128, x0 + 18, 232 - k * 8); g.stroke();
      g.strokeStyle = 'rgba(205,214,224,0.85)'; g.lineWidth = 3;
      g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo(x0 + 30, 128, x0 + 18, 232 - k * 8); g.stroke();
    }
  });
  // 4–7: recados escritos com sangue
  cell(DECAL.naoAbra, () => scrawl(['NÃO', 'ABRA'], 70));
  cell(DECAL.eleOuve, () => scrawl(['ELE', 'OUVE'], 74));
  cell(DECAL.contagem, () => scrawl(['A CONTAGEM', 'NÃO PARA'], 34));
  cell(DECAL.dias, () => {
    g.strokeStyle = BLOOD(0.85); g.lineWidth = 7; g.lineCap = 'round';
    for (let grp = 0; grp < 6; grp++) {
      const x0 = 18 + (grp % 3) * 78, y0 = 30 + Math.floor(grp / 3) * 80;
      const n = grp === 5 ? 2 : 4;
      for (let i = 0; i < n; i++) { g.beginPath(); g.moveTo(x0 + i * 13 + (R() - 0.5) * 3, y0); g.lineTo(x0 + i * 13 + (R() - 0.5) * 3, y0 + 52); g.stroke(); }
      if (n === 4) { g.beginPath(); g.moveTo(x0 - 6, y0 + 44); g.lineTo(x0 + 50, y0 + 8); g.stroke(); }
    }
    g.textAlign = 'center'; g.font = '900 34px "Arial Black", Impact, sans-serif'; g.fillStyle = BLOOD(0.85); g.fillText('DIA 27', 128, 222);
  });
  // 8: pegadas de bota na neve (um par)
  cell(DECAL.footprints, () => {
    const boot = (x: number, y: number, rot: number) => {
      g.save(); g.translate(x, y); g.rotate(rot);
      g.fillStyle = 'rgba(34,60,92,0.7)';
      g.beginPath(); g.ellipse(0, -26, 17, 30, 0, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.ellipse(0, 34, 14, 20, 0, 0, Math.PI * 2); g.fill();
      g.strokeStyle = 'rgba(20,40,64,0.6)'; g.lineWidth = 3;
      for (let k = -4; k <= 4; k++) { g.beginPath(); g.moveTo(-13, -26 + k * 6); g.lineTo(13, -26 + k * 6); g.stroke(); }
      g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 3;
      g.beginPath(); g.ellipse(0, -26, 19, 32, 0, Math.PI * 0.9, Math.PI * 2.1); g.stroke();
      g.restore();
    };
    boot(92, 90, -0.08);
    boot(162, 175, 0.06);
  });
  // 9: faixa de perigo gasta
  cell(DECAL.hazard, () => {
    g.fillStyle = '#d8a420'; g.fillRect(0, 64, T, 128);
    g.fillStyle = '#16181b';
    for (let x = -T; x < T * 2; x += 56) { g.beginPath(); g.moveTo(x, 64); g.lineTo(x + 28, 64); g.lineTo(x + 28 + 128, 192); g.lineTo(x + 128, 192); g.fill(); }
    for (let i = 0; i < 160; i++) { g.fillStyle = 'rgba(90,96,104,0.8)'; g.fillRect(R() * T, 64 + R() * 128, 2 + R() * 10, 1 + R() * 3); }
  });
  /** Letras de estêncil brancas, gastas. */
  const stencil = (lines: [string, number][]) => {
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = 'rgba(232,236,240,0.92)';
    let y = T / 2 - (lines.length - 1) * 30;
    for (const [txt, size] of lines) { g.font = `900 ${size}px "Arial Black", Impact, sans-serif`; g.fillText(txt, T / 2, y); y += size * 1.05 + 8; }
    g.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 380; i++) { g.fillStyle = `rgba(0,0,0,${0.3 + R() * 0.7})`; g.fillRect(R() * T, R() * T, 1 + R() * 9, 1 + R() * 3); }
    for (let x = 0; x < T; x += 34) g.fillRect(x, 0, 3, T); // pontes do estêncil
    g.globalCompositeOperation = 'source-over';
  };
  cell(DECAL.kestrel, () => stencil([['KESTREL-9', 46], ['CARGA PESADA · HX-77', 18]]));
  cell(DECAL.shuttleReg, () => stencil([['HX-4471', 58], ['TRANSPORTE', 22]]));
  // 12: fuligem
  cell(DECAL.scorch, () => { blot(g, 128, 128, 126, '8,8,10', 0.85); for (let i = 0; i < 30; i++) blot(g, 128 + (R() - 0.5) * 160, 128 + (R() - 0.5) * 160, 10 + R() * 30, '0,0,0', 0.3); });
  // 13: poça de sangue congelada
  cell(DECAL.pool, () => { blob(128, 128, 92, BLOOD(0.9)); blob(118, 132, 60, 'rgba(34,0,3,0.85)'); for (let i = 0; i < 16; i++) { const a = R() * 6.28; blob(128 + Math.cos(a) * 105, 128 + Math.sin(a) * 105, 4 + R() * 8, BLOOD(0.85)); } });
  // 14: SOS arranhado no metal e "DESCULPA" escrito embaixo
  cell(DECAL.sos, () => {
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = '900 96px "Arial Black", Impact, sans-serif';
    g.strokeStyle = 'rgba(10,10,12,0.8)'; g.lineWidth = 9; g.strokeText('SOS', 128, 96);
    g.strokeStyle = 'rgba(210,218,226,0.9)'; g.lineWidth = 2.5; g.strokeText('SOS', 128, 96);
    g.font = '900 30px "Arial Black", Impact, sans-serif'; g.fillStyle = BLOOD(0.85); g.fillText('DESCULPA', 128, 196);
  });
  // 15: rasgo de garra enorme no casco (por fora)
  cell(DECAL.gash, () => {
    for (let k = 0; k < 3; k++) {
      const y0 = 50 + k * 70;
      g.fillStyle = 'rgba(4,4,6,0.95)';
      g.beginPath(); g.moveTo(8, y0 + 18);
      for (let x = 8; x <= 248; x += 12) g.lineTo(x, y0 + 18 - Math.sin((x / 248) * Math.PI) * (10 + R() * 6));
      for (let x = 248; x >= 8; x -= 12) g.lineTo(x, y0 + 18 + Math.sin((x / 248) * Math.PI) * (8 + R() * 6));
      g.fill();
      g.strokeStyle = 'rgba(214,220,228,0.8)'; g.lineWidth = 2;
      g.beginPath(); g.moveTo(8, y0 + 18);
      for (let x = 8; x <= 248; x += 12) g.lineTo(x, y0 + 16 - Math.sin((x / 248) * Math.PI) * (14 + R() * 4));
      g.stroke();
    }
  });
  atlas = tex(c, true, false);
  return atlas;
}

// ─── Materiais (divididos por todas as naves) ───────────────────────────

let mats: ReturnType<typeof makeMats> | null = null;
function makeMats() {
  const h = hullTextures(), l = linerTextures(), d = deckTextures();
  return {
    /** Casco por fora (cor por vértice: fuligem nas pontas rasgadas, faixa pintada). */
    skin: occAttribute(new THREE.MeshStandardMaterial({ map: h.map, bumpMap: h.bump, bumpScale: 0.7, vertexColors: true, roughness: 0.58, metalness: 0.22 })),
    /** Forro de dentro (lado de trás do tubo), escuro como lá dentro. */
    liner: occAttribute(new THREE.MeshStandardMaterial({ color: 0x9a9a9a, map: l.map, bumpMap: l.bump, bumpScale: 1.4, vertexColors: true, roughness: 0.88, metalness: 0.1, side: THREE.BackSide })),
    /** Anteparos e painéis soltos (o mesmo forro, de frente). */
    bulk: occAttribute(new THREE.MeshStandardMaterial({ color: 0x9a9a9a, map: l.map, bumpMap: l.bump, bumpScale: 1.4, vertexColors: true, roughness: 0.88, metalness: 0.1 })),
    deck: occAttribute(new THREE.MeshStandardMaterial({ map: d.map, bumpMap: d.bump, bumpScale: 1.4, vertexColors: true, roughness: 0.7, metalness: 0.5 })),
    /** Gelo sujo do chão de dentro (por cima do terreno). */
    floor: occAttribute(new THREE.MeshStandardMaterial({ color: 0x59606a, roughness: 0.9, metalness: 0.05, vertexColors: true, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 })),
    frame: occAttribute(new THREE.MeshStandardMaterial({ color: 0x4f5761, roughness: 0.6, metalness: 0.45, flatShading: true, side: THREE.DoubleSide, vertexColors: true })),
    burnt: occAttribute(new THREE.MeshStandardMaterial({ color: 0x24282e, roughness: 0.85, metalness: 0.3, flatShading: true, side: THREE.DoubleSide, vertexColors: true })),
    snow: occAttribute(new THREE.MeshStandardMaterial({ color: 0xe8f2fa, roughness: 0.75, emissive: 0x16405e, emissiveIntensity: 0.12 })),
    suit: occAttribute(new THREE.MeshStandardMaterial({ color: 0xaab0b8, roughness: 0.92, metalness: 0.02, vertexColors: true })),
    visor: occAttribute(new THREE.MeshStandardMaterial({ color: 0x070a0e, roughness: 0.08, metalness: 0.85, vertexColors: true })),
    decal: occAttribute(new THREE.MeshStandardMaterial({ map: decalAtlas(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, roughness: 0.75, metalness: 0, side: THREE.DoubleSide, vertexColors: true })),
    glass: new THREE.MeshStandardMaterial({ color: 0x0c1a22, roughness: 0.08, metalness: 0.7, emissive: 0x0a3040, emissiveIntensity: 0.45 }),
  };
}
export function wreckMats() { return (mats ??= makeMats()); }

// ─── Tela do painel ─────────────────────────────────────────────────────

let screen: THREE.Texture | null = null;
/** Tela que ainda liga: o sinal de socorro e o último registro. */
export function screenTexture() {
  if (screen) return screen;
  const { c, g } = canvas(512, 256);
  g.fillStyle = '#021014'; g.fillRect(0, 0, 512, 256);
  g.font = 'bold 26px monospace'; g.textBaseline = 'top';
  const lines: [string, string][] = [
    ['#ff4a3a', '!! SINAL DE SOCORRO ATIVO'],
    ['#58e0d0', 'TEMPO DESDE A QUEDA: 4.211 DIAS'],
    ['#58e0d0', 'TRIPULAÇÃO A BORDO: 6'],
    ['#58e0d0', 'SINAIS VITAIS: 0'],
    ['#ffb84a', 'MOVIMENTO NO PORÃO: SIM'],
  ];
  lines.forEach(([col, txt], i) => { g.fillStyle = col; g.fillText(txt, 22, 22 + i * 44); });
  for (let y = 0; y < 256; y += 3) { g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(0, y, 512, 1); }
  screen = tex(c, true, false);
  return screen;
}
