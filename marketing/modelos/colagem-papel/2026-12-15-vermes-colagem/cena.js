// Vídeo 2026-12-15 · vermes-colagem · "Em Cinza, o chão escuta."
// Skill de motion: motion-colagem-papel. Tipo de vídeo: só animação (nenhuma captura, render, modelo ou ícone do jogo:
// tudo aqui é recorte de papel desenhado para este vídeo). Roda no Chrome (render.mjs): window.iniciar() monta
// texturas e layout; window.desenhar(d) pinta o desenho d (12 desenhos por segundo, semente fixa) no canvas #c.
(() => {
  const W = 1080, H = 1920, DPS = 12, TOTAL_D = 288, SUP = 820;
  const COR = {
    ceu: '#141317', furo: '#EDE4D3', sup: '#9A9DA3', c2: '#6E7177', c3: '#4E5157', fundo: '#34363B',
    osso: '#C9BDA6', tinta: '#1C1A17', poro: '#FF8A2A', boca: '#D2562E', traje: '#F7F2E7', reflexo: '#EDE4D3',
    mochila: '#6E7177', anel: '#EDE4D3', mostarda: '#E3A834', placa: '#3E4247', tira: '#F7F2E7', turquesa: '#3FE0C5', kraft: '#C49A6C',
  };
  const RAD = Math.PI / 180;
  const cl = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));

  // ---------- aleatório com semente ----------
  const hs = (s) => { let h = 2166136261 >>> 0; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; } return h; };
  function rnd(a, b = 0, c = 0) {
    let x = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(c | 0, 1274126177)) | 0;
    x = Math.imul(x ^ (x >>> 13), 1274126177); x ^= x >>> 16; x = Math.imul(x ^ (x >>> 15), 2246822519); x ^= x >>> 13;
    return (x >>> 0) / 4294967296;
  }
  const sr = (a, b, c) => rnd(a, b, c) * 2 - 1;
  function mb(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  // tremido por desenho (três níveis: enfeites ±2 px ±1°, bonecos ±1 px ±0,6°, texto ±1 px ±0,4°; chão só ±1 px)
  const trem = (id, d, px, deg) => ({ x: sr(hs(id), d, 1) * px, y: sr(hs(id), d, 2) * px, a: sr(hs(id), d, 3) * deg * RAD });

  const tela = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  const cv = document.getElementById('c'), ctx = cv.getContext('2d');
  let TEX = null, PAT = null, L = null;

  // ---------- texturas de papel geradas ----------
  function papel(w, h, base, seed, o) {
    const c = tela(w, h), g = c.getContext('2d'), r = mb(seed);
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    if (o.manchas) {
      const p = o.passoMancha || 150, sw = Math.ceil(w / p) + 3, sh = Math.ceil(h / p) + 3, s = tela(sw, sh), sg = s.getContext('2d'), id = sg.createImageData(sw, sh);
      for (let i = 0; i < sw * sh; i++) { const v = 128 + (r() - 0.5) * 255; id.data[i * 4] = id.data[i * 4 + 1] = id.data[i * 4 + 2] = v; id.data[i * 4 + 3] = 255; }
      sg.putImageData(id, 0, 0);
      g.save(); g.globalAlpha = o.manchas; g.globalCompositeOperation = 'soft-light'; g.imageSmoothingQuality = 'high';
      g.drawImage(s, -p, -p, sw * p, sh * p); g.restore();
    }
    if (o.fibras) {
      for (let i = 0; i < o.fibras; i++) {
        const x = r() * w, y = r() * h, a = r() * Math.PI, l = 6 + r() * 22;
        g.strokeStyle = r() < 0.5 ? `rgba(255,240,215,${o.fibraClara ?? 0.1})` : 'rgba(20,15,10,0.10)'; g.lineWidth = 0.6 + r() * 1.1;
        g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(a) * l * 0.5 + (r() - 0.5) * 4, y + Math.sin(a) * l * 0.5 + (r() - 0.5) * 4, x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
      }
    }
    if (o.ruido) {
      const id = g.getImageData(0, 0, w, h), px = id.data;
      for (let i = 0; i < px.length; i += 4) { const n = (r() - 0.5) * 2 * o.ruido; px[i] += n; px[i + 1] += n; px[i + 2] += n; }
      g.putImageData(id, 0, 0);
    }
    return c;
  }
  const padrao = (cor, seed) => ctx.createPattern(papel(512, 512, cor, seed, { manchas: 0.16, passoMancha: 80, ruido: 6, fibras: 220 }), 'repeat');

  // ---------- formas irregulares ----------
  function contorno(w, h, amp, passo, seed) {
    const r = mb(seed), pts = [];
    const lado = (x0, y0, x1, y1, nx, ny, a) => {
      const n = Math.max(2, Math.round(Math.hypot(x1 - x0, y1 - y0) / passo));
      for (let i = 0; i < n; i++) { const t = i / n, o = (r() * 2 - 1) * a; pts.push([x0 + (x1 - x0) * t + nx * o, y0 + (y1 - y0) * t + ny * o]); }
    };
    const a = w / 2, b = h / 2;
    lado(-a, -b, a, -b, 0, -1, amp[0]); lado(a, -b, a, b, 1, 0, amp[1]); lado(a, b, -a, b, 0, 1, amp[2]); lado(-a, b, -a, -b, -1, 0, amp[3]);
    return pts;
  }
  const caminho = (g, pts) => { g.beginPath(); g.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]); g.closePath(); };

  // ---------- rabiscos (marcador desenhado traço a traço) ----------
  function oscila(pts, seed, a) { const r = mb(seed); return pts.map(([x, y]) => [x + (r() - 0.5) * 2 * a, y + (r() - 0.5) * 2 * a]); }
  function curva(p0, c, p1, n) { const o = []; for (let i = 0; i <= n; i++) { const t = i / n, u = 1 - t; o.push([u * u * p0[0] + 2 * u * t * c[0] + t * t * p1[0], u * u * p0[1] + 2 * u * t * c[1] + t * t * p1[1]]); } return o; }
  function seta(p0, c, p1, seed) {
    const haste = curva(p0, c, p1, 30), q = haste[27], dx = p1[0] - q[0], dy = p1[1] - q[1], Lh = Math.hypot(dx, dy), ux = dx / Lh, uy = dy / Lh;
    const cab = (ang) => { const ca = Math.cos(ang), sa = Math.sin(ang), vx = -(ux * ca - uy * sa), vy = -(ux * sa + uy * ca);
      const o = []; for (let i = 0; i <= 6; i++) o.push([p1[0] + vx * 44 * i / 6, p1[1] + vy * 44 * i / 6]); return o; };
    return [oscila(haste, seed, 1.3), oscila(cab(28 * RAD), seed + 1, 1.1), oscila(cab(-28 * RAD), seed + 2, 1.1)];
  }
  function xis(cx, cy, s, seed) {
    const a = [], b = []; for (let i = 0; i <= 12; i++) { const u = i / 12; a.push([cx - s + 2 * s * u, cy - s + 2 * s * u + Math.sin(u * 3) * 3]); b.push([cx + s - 2 * s * u + Math.sin(u * 4) * 2, cy - s * 0.9 + 1.9 * s * u]); }
    return [oscila(a, seed, 1.4), oscila(b, seed + 1, 1.4)];
  }
  const compr = (pts) => { let s = 0; for (let i = 1; i < pts.length; i++) s += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); return s; };
  function traco(g, tracos, frac, cor, larg, halo) {
    const total = tracos.reduce((s, t) => s + compr(t), 0); let resta = frac * total;
    const parciais = [];
    for (const t of tracos) {
      if (resta <= 0) break; const o = [t[0]];
      for (let i = 1; i < t.length && resta > 0; i++) {
        const l = Math.hypot(t[i][0] - t[i - 1][0], t[i][1] - t[i - 1][1]);
        if (l <= resta) { o.push(t[i]); resta -= l; } else { const k = resta / l; o.push([t[i - 1][0] + (t[i][0] - t[i - 1][0]) * k, t[i - 1][1] + (t[i][1] - t[i - 1][1]) * k]); resta = 0; }
      }
      parciais.push(o);
    }
    g.save(); g.lineCap = 'round'; g.lineJoin = 'round';
    const pinta = (w, c, dx, dy, al) => { g.strokeStyle = c; g.lineWidth = w; g.globalAlpha = al;
      for (const p of parciais) { g.beginPath(); g.moveTo(p[0][0] + dx, p[0][1] + dy); for (let i = 1; i < p.length; i++) g.lineTo(p[i][0] + dx, p[i][1] + dy); g.stroke(); } };
    if (halo) pinta(larg + 10, COR.tira, 0, 0, 1);
    pinta(larg, cor, 0, 0, 1); pinta(larg - 2, cor, 0.9, -0.7, 0.85);
    g.restore();
  }
  function rabisco(g, r, d) {
    const k = d - r.desde; if (k < 0 || (r.ate && d > r.ate)) return;
    const t = trem(r.id, d, 2, 1);
    g.save(); g.translate(t.x, t.y); traco(g, r.tracos, cl((k + 1) / r.n), r.cor, 7, r.halo); g.restore();
  }

  // ---------- entrada "posta pela mão" e saída empurrada ----------
  const RESTA = [0.42, 0.125, 0.016, 0, 0]; // 5 desenhos: desliza (easeOutCubic), assenta 2 px, parado
  const SAI = [0.3, 0.7, 1.0];
  function deslocTira(s, d) { // null = fora de cena
    const k = d - (s.assenta - 4); if (k < 0) return null;
    if (s.sai !== undefined && d >= s.sai) { const j = d - s.sai; if (j >= 3) return null; return { x: s.dirSai * SAI[j] * 1300, a: s.dirSai * SAI[j] * 4 * RAD }; }
    const resta = RESTA[Math.min(k, 4)], extra = k === 3 ? 2 : 0;
    return { x: s.dir * (resta * 1200 + extra), a: s.dir * resta * 4 * RAD };
  }

  // ---------- tiras de texto (Courier Prime Bold sobre papel liso) ----------
  const LH = 1.12;
  function fazTira(id, linhas, o) {
    const tam = o.tam || 52, pad = 24;
    ctx.font = `700 ${tam}px CourierP`;
    const largs = linhas.map((l) => ctx.measureText(l).width), lh = tam * LH;
    const w = Math.max(...largs) + 2 * pad, h = linhas.length * lh + 2 * pad;
    return { id, linhas, tam, pad, lh, w, h, cx: o.cx ?? 540, top: o.top, cy: o.top + h / 2, rot: (o.rot || 0) * RAD,
      assenta: o.assenta, dir: o.dir, sai: o.sai, dirSai: o.dirSai ?? -o.dir, pts: contorno(w, h, [3, 7, 3, 7], 9, hs(id)) };
  }
  function desenhaTira(g, s, d) {
    const m = deslocTira(s, d); if (!m) return;
    const t = trem(s.id, d, 1, 0.4);
    g.save(); g.translate(s.cx + t.x + m.x, s.cy + t.y); g.rotate(s.rot + t.a + m.a);
    g.shadowColor = 'rgba(0,0,0,0.45)'; g.shadowBlur = 10; g.shadowOffsetY = 5;
    caminho(g, s.pts); g.fillStyle = PAT.tira; g.fill(); g.shadowColor = 'transparent';
    g.fillStyle = COR.tinta; g.font = `700 ${s.tam}px CourierP`; g.textBaseline = 'alphabetic'; g.textAlign = 'left';
    const x0 = -s.w / 2 + s.pad;
    s.linhas.forEach((l, i) => g.fillText(l, x0, -s.h / 2 + s.pad + i * s.lh + s.lh * 0.78));
    g.restore();
  }

  // ---------- letras recortadas (Alfa Slab One e Archivo Black alternadas, giro fixo ±4°) ----------
  function fazLetras(id, texto, cy, h, maxW) {
    const r = mb(hs(id)), cores = [COR.tinta, COR.c3, COR.boca];
    const palavras = texto.split(' ');
    const fs = h * 0.64; let itens = [], ultima = -1;
    const mede = (esc) => {
      itens = []; let x = 0, n = 0;
      palavras.forEach((p) => {
        const caixas = []; for (const ch of p) { if (/[,.?!]/.test(ch) && caixas.length) caixas[caixas.length - 1] += ch; else caixas.push(ch); }
        for (const c of caixas) {
          const fonte = n % 2 === 0 ? 'Alfa' : 'Archivo'; ctx.font = `${fs * esc}px ${fonte}`;
          const bw = ctx.measureText(c).width + h * esc * 0.26;
          itens.push({ txt: c, fonte, w: bw, x: x + bw / 2, n }); x += bw + 6 * esc; n++;
        }
        x += h * esc * 0.22;
      });
      return x - h * esc * 0.22 - 6 * esc;
    };
    let total = mede(1), esc = 1;
    if (total > maxW) { esc = maxW / total; total = mede(esc); }
    const hh = h * esc;
    for (const it of itens) {
      let c; do { c = cores[Math.floor(r() * cores.length)]; } while (c === ultima); ultima = c;
      it.cor = c; it.rot = (r() * 2 - 1) * 4 * RAD; it.cx = W / 2 - total / 2 + it.x; it.dy = (r() * 2 - 1) * 6;
      it.pts = contorno(it.w, hh, [2.5, 2.5, 2.5, 2.5], 14, hs(id + it.n));
      it.fs = fs * esc; it.h = hh;
      ctx.font = `${it.fs}px ${it.fonte}`; it.base = ctx.measureText('H').actualBoundingBoxAscent / 2;
    }
    return { id, itens, cy, h: hh };
  }
  function desenhaLetras(g, Ls, d, ox = 0) {
    for (const it of Ls.itens) {
      if (d < it.desde) continue;
      const t = trem(Ls.id + it.n, d, 1, 0);
      g.save(); g.translate(it.cx + t.x + ox, Ls.cy + it.dy + t.y); g.rotate(it.rot);
      g.shadowColor = 'rgba(0,0,0,0.35)'; g.shadowBlur = 6; g.shadowOffsetY = 3;
      caminho(g, it.pts); g.fillStyle = it.cor; g.fill(); g.shadowColor = 'transparent';
      g.strokeStyle = 'rgba(237,228,211,0.38)'; g.lineWidth = 1.6; g.stroke(); // borda do recorte pegando luz (lê sobre o céu preto)
      g.fillStyle = COR.tira; g.font = `${it.fs}px ${it.fonte}`; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
      g.fillText(it.txt, 0, it.base); g.restore();
    }
  }

  // ---------- corte do terreno (camadas de papel rasgado, fixas do começo ao fim) ----------
  const MG = 10; // margem para o tremido de 1 px e o tranco de 6 px
  function camada(cor, top, seed, o = {}) {
    const c = tela(W + 2 * MG, H + 2 * MG), g = c.getContext('2d'), r = mb(seed);
    const pts = [];
    for (let x = -MG; x <= W + MG; x += 7) {
      let y = top + (r() - 0.5) * 7 + Math.sin(x * 0.011 + seed) * 3 + Math.sin(x * 0.047 + seed * 2) * 1.5;
      for (const [cx, cw, cd] of (o.crateras || [])) { const u = (x - cx) / (cw / 2); if (Math.abs(u) < 1) y += cd * Math.sqrt(1 - u * u); }
      pts.push([x + MG, y + MG]);
    }
    const forma = [...pts, [W + 2 * MG, H + 2 * MG], [0, H + 2 * MG]];
    const tex = papel(W + 2 * MG, H + 2 * MG, cor, seed + 1, { manchas: 0.22, passoMancha: 120, ruido: 7, fibras: 1600 });
    g.save(); g.shadowColor = 'rgba(0,0,0,0.5)'; g.shadowBlur = 12; g.shadowOffsetY = -3;
    caminho(g, forma); g.fillStyle = cor; g.fill(); g.restore();
    g.save(); caminho(g, forma); g.clip(); g.drawImage(tex, 0, 0);
    g.strokeStyle = 'rgba(247,242,231,0.5)'; g.lineWidth = 3; g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y + 1.5) : g.moveTo(x, y + 1.5))); g.stroke();
    g.restore();
    g.strokeStyle = 'rgba(247,242,231,0.55)'; g.lineWidth = 1;
    for (let i = 0; i < W / 5; i++) { const [x, y] = pts[Math.floor(r() * pts.length)]; const a = -Math.PI / 2 + (r() - 0.5) * 1.8, l = 2 + r() * 6; g.beginPath(); g.moveTo(x, y + 1); g.lineTo(x + Math.cos(a) * l, y + 1 + Math.sin(a) * l); g.stroke(); }
    return c;
  }
  function ceu() {
    const c = papel(W + 2 * MG, H + 2 * MG, COR.ceu, 5, { manchas: 0.18, passoMancha: 160, ruido: 4, fibras: 2600, fibraClara: 0.05 }), g = c.getContext('2d'), r = mb(99);
    for (let i = 0; i < 26; i++) { // furos de alfinete
      const x = 30 + r() * (W - 60) + MG, y = 40 + r() * 740 + MG, rr = 1.5 + r() * 1;
      g.fillStyle = 'rgba(0,0,0,0.6)'; g.beginPath(); g.arc(x + 0.8, y + 0.8, rr + 1, 0, 7); g.fill();
      g.fillStyle = COR.furo; g.beginPath(); g.arc(x, y, rr, 0, 7); g.fill();
    }
    return c;
  }
  const poeCamada = (g, c, id, d, ox = 0, oy = 0, rot = 0) => {
    const t = trem(id, d, 1, 0);
    if (!rot) { g.drawImage(c, -MG + t.x + ox, -MG + t.y + oy); return; }
    g.save(); g.translate(W / 2 + ox, H / 2 + oy); g.rotate(rot); g.drawImage(c, -W / 2 - MG + t.x, -H / 2 - MG + t.y); g.restore();
  };

  // ---------- roteiro: tempos em desenhos (d = t·12) ----------
  const D_PUXA = 44, D_REVELA = 44;          // camada 3 puxada (3,67 s)
  const D_BOTE = 146, D_SAI = 164, D_MERGULHO = 175, D_PARA = 188; // rasgo 12,2 s · irrompe 13,7 s
  const D_JOGA = 196, D_POUSA = 200;        // sinalizador
  const D_MAO = 203, D_PLACA = 206, D_VEG = 210; // mão põe a plataforma; papel vegetal
  const D_KRAFT = 246;                        // folha kraft do fecho (20,5 s)
  const RASGO = { x: 440, w: 150, prof: 86 };
  const FLARE = { x: 180, y: 816 };
  const ZONA = { x: 910, y: 822, r: 260 };
  const PLACA = { x0: 780, x1: 1040, y: 800 };

  // ---------- vermes (recortes: 14 discos de papel osso com colchetes, sem olhos, boca de 5 pétalas) ----------
  const VERMES = {
    w1: { id: 'w1', R: 34, n: 14, sp: 37, y0: 1110, hx: 360, face: -1, A: 8 },
    w2: { id: 'w2', R: 34, n: 14, sp: 37, y0: 1225, hx: 700, face: 1, A: 8 },
    rei: { id: 'rei', R: 54.4, n: 14, sp: 59, y0: 1345, hx: 430, face: -1, A: 12 }, // 1,6× (raio 5,4 m contra 3,3 m)
  };
  const raio = (w, i) => w.R * (1 - 0.42 * Math.pow(i / (w.n - 1), 1.4));
  function passeio(w, d) {
    const dx = w.id === 'w2' ? cl(d - 160, 0, 86) * 2 : 0; // o 2º normal segue passando ao longe
    const k = 2 * Math.PI / 12, f = hs(w.id) % 7, segs = [];
    for (let i = 0; i < w.n; i++) segs.push({ x: w.hx + dx - w.face * i * w.sp, y: w.y0 + w.A * Math.sin(k * (i - d) + f), r: raio(w, i) });
    return segs;
  }
  function catmull(pts, sub) {
    const o = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
      for (let j = 0; j < sub; j++) {
        const t = j / sub, t2 = t * t, t3 = t2 * t;
        const f = (k) => 0.5 * (2 * p1[k] + (-p0[k] + p2[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2 + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t3);
        o.push([f(0), f(1)]);
      }
    }
    o.push(pts[pts.length - 1]); return o;
  }
  let TRILHA = null; // caminho do bote do verme 1 (montado no desenho D_BOTE)
  function montaTrilha() {
    const corpo = passeio(VERMES.w1, D_BOTE).map((s) => [s.x, s.y]).reverse(); // cauda → cabeça
    const ida = [[338, 1072], [370, 1012], [414, 952], [440, 896], [440, 830]];
    const arco = []; for (let i = 1; i <= 10; i++) { const t = i / 10, u = 1 - t; arco.push([u * u * 440 + 2 * u * t * 315 + t * t * 190, u * u * 830 + 2 * u * t * 170 + t * t * 830]); }
    const volta = [[183, 905], [172, 990], [205, 1066], [252, 1106], [312, 1110], [356, 1082], [352, 1036], [300, 1010]];
    const ctrl = [...corpo, ...ida, ...arco, ...volta], SUB = 8, pts = catmull(ctrl, SUB);
    const s = [0]; for (let i = 1; i < pts.length; i++) s.push(s[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    const at = (ci) => s[ci * SUB];
    TRILHA = { pts, s, total: s[s.length - 1], s0: at(corpo.length - 1), sRasgo: at(corpo.length - 1 + ida.length), sMerg: at(corpo.length - 1 + ida.length + arco.length) };
  }
  function naTrilha(sv) {
    const { pts, s } = TRILHA;
    if (sv <= 0) { const a = Math.atan2(pts[1][1] - pts[0][1], pts[1][0] - pts[0][0]); return [pts[0][0] + Math.cos(a) * sv, pts[0][1] + Math.sin(a) * sv, a]; }
    let lo = 0, hi = s.length - 1; if (sv >= s[hi]) { const a = Math.atan2(pts[hi][1] - pts[hi - 1][1], pts[hi][0] - pts[hi - 1][0]); return [pts[hi][0], pts[hi][1], a]; }
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (s[m] <= sv) lo = m; else hi = m; }
    const k = (sv - s[lo]) / (s[hi] - s[lo] || 1), a = Math.atan2(pts[hi][1] - pts[lo][1], pts[hi][0] - pts[lo][0]);
    return [pts[lo][0] + (pts[hi][0] - pts[lo][0]) * k, pts[lo][1] + (pts[hi][1] - pts[lo][1]) * k, a];
  }
  function sCabeca(d) {
    const T = TRILHA, alvo = T.sRasgo - 55;
    if (d < D_SAI) { const p = Math.pow((d - D_BOTE) / (D_SAI - D_BOTE), 3); return T.s0 + p * (alvo - T.s0); }
    if (d < D_MERGULHO) return alvo + (d - D_SAI) / (D_MERGULHO - D_SAI) * (T.sMerg - alvo);
    if (d < D_PARA) { const p = (d - D_MERGULHO) / (D_PARA - D_MERGULHO); return T.sMerg + (1 - (1 - p) * (1 - p)) * (T.total - T.sMerg); }
    return T.total;
  }
  function estadoVerme(w, d) {
    if (w.id === 'w1' && d >= D_BOTE) {
      const sh = sCabeca(d), segs = [];
      for (let i = 0; i < w.n; i++) { const [x, y] = naTrilha(sh - i * w.sp); segs.push({ x, y, r: raio(w, i) }); }
      const ang = naTrilha(sh)[2];
      const abre = d < D_SAI ? 0 : d < D_MERGULHO - 3 ? [0.33, 0.66][d - D_SAI] ?? 1 : [0.66, 0.33][d - (D_MERGULHO - 3)] ?? 0;
      return { segs, ang, abre, trilha: d < D_PARA };
    }
    const segs = passeio(w, d);
    return { segs, ang: Math.atan2(segs[0].y - segs[1].y, segs[0].x - segs[1].x), abre: 0, trilha: false };
  }
  const VIRA = {}; // giro da cabeça para o som, por verme e desenho (calculado em montar)
  function cabecaVirada(w, e, vira) {
    if (!vira) return { cab: e.segs[0], ang: e.ang };
    const s1 = e.segs[1], s0 = e.segs[0], dx = s0.x - s1.x, dy = s0.y - s1.y, c = Math.cos(vira), s = Math.sin(vira);
    return { cab: { x: s1.x + dx * c - dy * s, y: s1.y + dx * s + dy * c, r: s0.r }, ang: e.ang + vira };
  }
  const pontaBoca = (cab, ang, R) => [cab.x + Math.cos(ang) * R * 1.65, cab.y + Math.sin(ang) * R * 1.65];

  function boca(g, c, a, R, abre) {
    const ux = Math.cos(a), uy = Math.sin(a), M = [c.x + ux * R * 0.78, c.y + uy * R * 0.78];
    if (abre > 0) {
      g.beginPath(); g.arc(M[0] + ux * R * 0.25 * abre, M[1] + uy * R * 0.25 * abre, R * 0.52 * abre + 2, 0, 7);
      g.fillStyle = COR.boca; g.fill(); g.lineWidth = 2.5; g.strokeStyle = COR.tinta; g.stroke();
    }
    const spread = (9 + 30 * abre) * RAD, Lp = R * (0.85 + 0.5 * abre), Wp = R * 0.6;
    for (const k of [0, 4, 1, 3, 2]) {
      const pa = a + (k - 2) * spread, vx = Math.cos(pa), vy = Math.sin(pa), px = -vy, py = vx;
      const b = [M[0] + vx * R * 0.32 * abre, M[1] + vy * R * 0.32 * abre];
      const p = [[b[0] + px * Wp / 2, b[1] + py * Wp / 2], [b[0] + vx * Lp * 0.55 + px * Wp * 0.4, b[1] + vy * Lp * 0.55 + py * Wp * 0.4], [b[0] + vx * Lp, b[1] + vy * Lp],
        [b[0] + vx * Lp * 0.55 - px * Wp * 0.4, b[1] + vy * Lp * 0.55 - py * Wp * 0.4], [b[0] - px * Wp / 2, b[1] - py * Wp / 2]];
      caminho(g, p); g.fillStyle = PAT.osso; g.fill(); g.lineWidth = 2.5; g.strokeStyle = COR.tinta; g.lineJoin = 'round'; g.stroke();
      g.globalAlpha = 0.45; g.lineWidth = 1.5; g.beginPath(); g.moveTo(b[0] + vx * Lp * 0.15, b[1] + vy * Lp * 0.15); g.lineTo(b[0] + vx * Lp * 0.78, b[1] + vy * Lp * 0.78); g.stroke(); g.globalAlpha = 1;
    }
  }
  function desenhaVerme(g, w, e, vira, d, id = w.id) {
    const t = trem(id, d, 1, 0.6), mid = e.segs[Math.floor(e.segs.length / 2)];
    const { cab, ang } = cabecaVirada(w, e, vira);
    const lista = e.segs.slice(); lista[0] = cab;
    g.save(); g.translate(mid.x + t.x, mid.y + t.y); g.rotate(t.a); g.translate(-mid.x, -mid.y);
    for (let i = lista.length - 1; i >= 0; i--) {
      const s = lista[i];
      g.save(); g.shadowColor = 'rgba(0,0,0,0.4)'; g.shadowBlur = 9; g.shadowOffsetY = 4;
      g.beginPath(); g.arc(s.x, s.y, s.r, 0, 7); g.fillStyle = PAT.osso; g.fill(); g.restore();
      g.lineWidth = 3; g.strokeStyle = COR.tinta; g.stroke();
      g.beginPath(); g.arc(s.x, s.y, s.r * 0.64, 0, 7); g.strokeStyle = 'rgba(28,26,23,0.22)'; g.lineWidth = 2; g.stroke();
      const rr = mb(hs(w.id + 'poro' + i)), np = rr() < 0.5 ? 1 : 2, esc = w.R / 34;
      for (let k = 0; k < np; k++) {
        const pa = rr() * Math.PI * 2, pd = s.r * (0.3 + rr() * 0.32);
        g.beginPath(); g.arc(s.x + Math.cos(pa) * pd, s.y + Math.sin(pa) * pd, (3 + rr() * 2.2) * esc, 0, 7);
        g.fillStyle = COR.poro; g.fill(); g.lineWidth = 1.2; g.strokeStyle = COR.tinta; g.stroke();
      }
    }
    for (let i = 0; i < lista.length - 1; i++) { // colchetes nas juntas
      const a = lista[i], b = lista[i + 1], x = (a.x + b.x) / 2, y = (a.y + b.y) / 2, rc = 3.6 * w.R / 34;
      g.beginPath(); g.arc(x, y, rc, 0, 7); g.fillStyle = COR.tinta; g.fill();
      g.beginPath(); g.arc(x - rc * 0.3, y - rc * 0.3, rc * 0.4, 0, 7); g.fillStyle = COR.sup; g.fill();
    }
    boca(g, cab, ang, w.R, e.abre);
    g.restore();
  }

  // ---------- astronauta (boneco de papel genérico, ~220 px, colchetes nas juntas) ----------
  const LEN = { th: 44, sh: 42, bota: 10, torso: 62, ua: 36, fa: 33 };
  const P = (a, b, c, d, e, f, g, h, lean = 0) => ({ th: [a, b], kn: [c, d], sh: [e, f], el: [g, h], lean });
  const POSE = { // [trás, frente]; coxa/ombro: graus a partir de "para baixo", + = para a frente
    st: P(-3, 4, 3, 4, -6, 8, 12, 14),
    w0: P(-20, 22, 10, 5, 18, -16, 14, 14, 2), w1: P(-2, 6, 35, 4, 4, -4, 14, 14, 2),
    r0: P(-35, 42, 65, 18, 45, -40, 80, 70, 14), r1: P(12, 4, 105, 22, 10, -5, 85, 80, 14),
    r2: P(42, -35, 18, 65, -40, 45, 70, 80, 14), r3: P(4, 12, 22, 105, -5, 10, 80, 85, 14),
    ag: P(58, 72, 112, 122, 35, 45, 55, 60, 26),
    a0: P(48, 80, 100, 130, 30, 50, 55, 60, 26), a1: P(64, 66, 120, 112, 38, 42, 55, 60, 26),
    a2: P(80, 48, 130, 100, 50, 30, 60, 55, 26), a3: P(66, 64, 112, 120, 42, 38, 60, 55, 26),
    t0: P(-14, 18, 6, 8, 10, -150, 20, 40, -6), t1: P(-14, 18, 6, 8, 5, -170, 20, 60, -10),
    t2: P(-10, 22, 6, 10, -10, 130, 20, 10, 10), t3: P(-6, 20, 6, 8, -10, 80, 20, 10, 12),
  };
  function kin(p) {
    const legs = [0, 1].map((i) => {
      const a = p.th[i] * RAD, b = (p.th[i] - p.kn[i]) * RAD, hip = [i ? 3 : -3, 0];
      const knee = [hip[0] + Math.sin(a) * LEN.th, hip[1] + Math.cos(a) * LEN.th];
      return { hip, knee, ank: [knee[0] + Math.sin(b) * LEN.sh, knee[1] + Math.cos(b) * LEN.sh] };
    });
    const Lr = p.lean * RAD, ax = [Math.sin(Lr), -Math.cos(Lr)];
    const ombro = [ax[0] * (LEN.torso - 8), ax[1] * (LEN.torso - 8)];
    const arms = [0, 1].map((i) => {
      const s = p.sh[i] * RAD, e = (p.sh[i] + p.el[i]) * RAD;
      const elb = [ombro[0] + Math.sin(s) * LEN.ua, ombro[1] + Math.cos(s) * LEN.ua];
      return { sh: ombro, elb, hand: [elb[0] + Math.sin(e) * LEN.fa, elb[1] + Math.cos(e) * LEN.fa] };
    });
    return { legs, arms, Lr, low: Math.max(legs[0].ank[1], legs[1].ank[1]) + LEN.bota };
  }
  function desenhaAstro(g, a, d, S = 1, id = 'astro') {
    const k = kin(POSE[a.pose]), t = trem(id, d, 1, 0.6);
    g.save(); g.translate(a.x + t.x, a.footY + t.y); g.rotate(t.a); g.scale(a.face * S, S); g.translate(0, -k.low);
    g.lineCap = 'round'; g.lineJoin = 'round';
    const membro = (p0, p1, w, pat) => { g.beginPath(); g.moveTo(p0[0], p0[1]); g.lineTo(p1[0], p1[1]); g.strokeStyle = COR.tinta; g.lineWidth = w + 6; g.stroke(); g.strokeStyle = pat; g.lineWidth = w; g.stroke(); };
    const colchete = (p) => { g.beginPath(); g.arc(p[0], p[1], 3.4, 0, 7); g.fillStyle = COR.tinta; g.fill(); g.beginPath(); g.arc(p[0] - 1, p[1] - 1, 1.3, 0, 7); g.fillStyle = COR.sup; g.fill(); };
    const bota = (lg) => { g.beginPath(); g.roundRect(lg.ank[0] - 9, lg.ank[1] - 4, 30, 14, 5); g.fillStyle = PAT.mochila; g.fill(); g.lineWidth = 3; g.strokeStyle = COR.tinta; g.stroke(); };
    const perna = (lg) => { bota(lg); membro(lg.knee, lg.ank, 18, PAT.traje); membro(lg.hip, lg.knee, 21, PAT.traje); colchete(lg.knee); };
    const braco = (am) => { membro(am.elb, am.hand, 15, PAT.traje); membro(am.sh, am.elb, 17, PAT.traje); colchete(am.elb);
      g.beginPath(); g.arc(am.hand[0], am.hand[1], 8, 0, 7); g.fillStyle = PAT.traje; g.fill(); g.lineWidth = 3; g.strokeStyle = COR.tinta; g.stroke(); };
    perna(k.legs[0]); braco(k.arms[0]);
    g.save(); g.rotate(k.Lr);
    g.beginPath(); g.roundRect(-36, -64, 20, 52, 5); g.fillStyle = PAT.mochila; g.fill(); g.lineWidth = 3; g.strokeStyle = COR.tinta; g.stroke();
    g.beginPath(); g.roundRect(-22, -70, 44, 76, 12); g.fillStyle = PAT.traje; g.fill(); g.lineWidth = 3; g.stroke();
    g.beginPath(); g.roundRect(2, -52, 14, 11, 3); g.fillStyle = PAT.mochila; g.fill(); g.lineWidth = 2; g.stroke();
    g.beginPath(); g.moveTo(-20, -8); g.lineTo(20, -8); g.lineWidth = 2; g.stroke();
    g.beginPath(); g.arc(0, -92, 30, 0, 7); g.fillStyle = PAT.traje; g.fill(); g.lineWidth = 3; g.strokeStyle = COR.tinta; g.stroke();
    g.beginPath(); g.ellipse(12, -93, 17, 13, 0, 0, 7); g.fillStyle = COR.tinta; g.fill();
    g.beginPath(); g.ellipse(9, -98, 8, 4, -0.5, 0, 7); g.fillStyle = COR.reflexo; g.fill();
    g.restore();
    colchete(k.legs[0].hip); perna(k.legs[1]); colchete(k.legs[1].hip); braco(k.arms[1]); colchete(k.arms[1].sh);
    g.restore();
    const h = k.arms[1].hand;
    return [a.x + a.face * S * h[0], a.footY + S * (h[1] - k.low)];
  }
  // posição, pose e passos do astronauta em cada desenho
  const naPlaca = (x, d) => d >= D_PLACA && x >= PLACA.x0 + 5 && x <= PLACA.x1;
  function astro(d) {
    const ciclo = (lista, k) => lista[k % lista.length];
    let x, pose = 'st', face = 1, passo = null;
    if (d < 4) x = 300;
    else if (d < 6) { x = d === 4 ? 308 : 316; pose = d === 4 ? 'w0' : 'w1'; if (d === 4) passo = 'anda'; }
    else if (d < 86) x = 322;
    else if (d < 102) { const k = d - 86; x = 322 + 258 * (k + 1) / 16; pose = ciclo(['r0', 'r1', 'r2', 'r3'], k); if (k % 2 === 0) passo = 'corre'; }
    else if (d < 114) { const k = d - 102; x = 580 - 140 * (k + 1) / 12; pose = ciclo(['a0', 'a1', 'a2', 'a3'], k); face = -1; if (k % 2 === 0) passo = 'agacha'; }
    else if (d <= D_BOTE) { x = 440; face = -1; }
    else if (d < 159) { const k = d - 147; x = 440 + 280 * (k + 1) / 12; pose = ciclo(['r0', 'r1', 'r2', 'r3'], k); if (k % 2 === 0) passo = 'corre'; }
    else if (d < 206) { x = 720; face = d < 160 ? 1 : -1; pose = { 194: 't0', 195: 't1', 196: 't2', 197: 't3' }[d] || 'st'; }
    else if (d < 227) { const k = d - 206; x = 720 + 130 * k / 20; face = 1; pose = k === 0 ? 'ag' : ciclo(['a0', 'a1', 'a2', 'a3'], k - 1); if (k > 0 && k % 2 === 1) passo = 'agacha'; }
    else { x = 850; pose = 'ag'; }
    return { x, footY: naPlaca(x, d) ? PLACA.y + 2 : SUP, pose, face, passo };
  }

  // ---------- anéis de barulho (meio círculo de papel creme, raio em degraus) ----------
  const ANEL = { anda: { max: 260, passo: 44 }, corre: { max: 520, passo: 65 }, agacha: { max: 62, passo: 21 }, isca: { max: 286, passo: 48 } };
  const raioAnel = (a, d) => Math.min(a.max, a.passo * (d - a.d0 + 1));
  function desenhaAnel(g, a, d) {
    const k = d - a.d0; if (k < 0 || k >= a.vida) return;
    let al = 1; if (a.apaga) { if (k >= 2) return; al = [1, 0.45][k]; }
    const r = raioAnel(a, d), t = trem(a.id, d, 2, 1), rr = mb(hs(a.id)), n = Math.max(16, Math.round(r / 7)), esp = 10;
    const fora = [], dentro = [];
    for (let i = 0; i <= n; i++) { const an = Math.PI * i / n, j1 = (rr() - 0.5) * 5, j2 = (rr() - 0.5) * 4;
      fora.push([a.x + Math.cos(an) * (r + esp / 2 + j1), a.y + Math.sin(an) * (r + esp / 2 + j1)]); dentro.push([a.x + Math.cos(an) * Math.max(1, r - esp / 2 + j2), a.y + Math.sin(an) * Math.max(1, r - esp / 2 + j2)]); }
    g.save(); g.translate(a.x + t.x, a.y + t.y); g.rotate(t.a); g.translate(-a.x, -a.y); g.globalAlpha = al;
    g.shadowColor = 'rgba(0,0,0,0.45)'; g.shadowBlur = 6; g.shadowOffsetY = 3;
    caminho(g, [...fora, ...dentro.reverse()]); g.fillStyle = PAT.anel; g.fill();
    g.restore();
  }

  // ---------- lascas de papel (terra cuspida) ----------
  function lascas(lista, d0, x, y, n, seed, forca) {
    const r = mb(seed);
    for (let i = 0; i < n; i++) { const s = 9 + r() * 13;
      lista.push({ id: 'l' + seed + i, d0: d0 + Math.floor(r() * 2), x: x + (r() - 0.5) * 70, y, vx: (r() - 0.5) * 16, vy: -(16 + r() * 16) * forca, gr: 3.2, rot: r() * 6, vr: (r() - 0.5) * 0.7, cor: r() < 0.6 ? COR.sup : COR.c2, pts: contorno(s, s * 0.75, [2, 2, 2, 2], 4, seed * 7 + i) });
    }
  }
  function desenhaLasca(g, l, d) {
    const k = d - l.d0; if (k < 0 || k > 12) return;
    const x = l.x + l.vx * k, y = l.y + l.vy * k + 0.5 * l.gr * k * k; if (y > SUP + 30) return;
    const t = trem(l.id, d, 2, 1);
    g.save(); g.translate(x + t.x, y + t.y); g.rotate(l.rot + l.vr * k + t.a);
    g.shadowColor = 'rgba(0,0,0,0.4)'; g.shadowBlur = 4; g.shadowOffsetY = 2; caminho(g, l.pts); g.fillStyle = l.cor; g.fill();
    g.shadowColor = 'transparent'; g.strokeStyle = 'rgba(247,242,231,0.5)'; g.lineWidth = 1; g.stroke(); g.restore();
  }

  // ---------- rasgo no chão (fica aberto até o fim) ----------
  function fazRasgo() {
    const r = mb(321), base = [], fios = [];
    for (let i = 0; i <= 30; i++) { const u = i / 30, x = RASGO.x - RASGO.w / 2 + RASGO.w * u, q = 1 - Math.pow(Math.abs(u * 2 - 1), 2.2);
      base.push([x, SUP - 2 + RASGO.prof * Math.pow(q, 0.6) + (r() - 0.5) * 12]); }
    for (let i = 0; i < 50; i++) { const j = Math.floor(r() * base.length); fios.push([j, (r() - 0.5) * 1.6, 3 + r() * 7]); }
    const rachas = [[[RASGO.x - 50, SUP + 40], [RASGO.x - 95, SUP + 70], [RASGO.x - 120, SUP + 66]], [[RASGO.x + 45, SUP + 50], [RASGO.x + 92, SUP + 92], [RASGO.x + 118, SUP + 98]], [[RASGO.x + 6, SUP + 84], [RASGO.x - 6, SUP + 118]]];
    return { base, fios, rachas };
  }
  function desenhaRasgo(g, d) {
    if (d < D_BOTE) return;
    const R = TEX.rasgo, k = d - D_BOTE, sw = [0.45, 0.72][k] ?? 1, sd = [0.3, 0.62][k] ?? 1;
    const pts = R.base.map(([x, y]) => [RASGO.x + (x - RASGO.x) * sw, SUP - 2 + (y - SUP + 2) * sd]);
    const forma = [[pts[0][0], SUP - 14], ...pts, [pts[pts.length - 1][0], SUP - 14]];
    g.save(); caminho(g, forma); g.fillStyle = COR.ceu; g.fill();
    g.strokeStyle = 'rgba(247,242,231,0.85)'; g.lineWidth = 3.5; g.lineJoin = 'round'; g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke();
    g.lineWidth = 1.1; for (const [j, a, l] of R.fios) { const [x, y] = pts[j]; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(Math.PI / 2 + a) * l, y + Math.sin(Math.PI / 2 + a) * l); g.stroke(); }
    if (k >= 1) { g.strokeStyle = COR.tinta; g.lineWidth = 3; g.globalAlpha = 0.7; for (const rc of R.rachas) { g.beginPath(); rc.forEach(([x, y], i) => { const X = RASGO.x + (x - RASGO.x) * sw, Y = SUP + (y - SUP) * sd; i ? g.lineTo(X, Y) : g.moveTo(X, Y); }); g.stroke(); } }
    g.restore();
  }

  // ---------- sinalizador (haste preta, chama mostarda com miolo laranja, 3 recortes) ----------
  function fazChamas() {
    // gota com a ponta para cima (base no topo da haste), borda recortada em bicos que mudam por recorte
    const gota = (r, n, larg, alt, bico) => { const o = [];
      for (let i = 0; i < n; i++) { const t = Math.PI * 2 * i / n, k = (i % 2 ? bico : 1) * (0.88 + r() * 0.24);
        o.push([larg * Math.sin(t) * Math.sin(t / 2) * k, -alt * (1 + Math.cos(t)) / 2 * (0.9 + 0.1 * k) + 4]); }
      return o; };
    return [0, 1, 2].map((v) => { const r = mb(700 + v);
      return { fora: gota(r, 16, 24, 50 + v * 5, 0.72), dentro: gota(r, 10, 12, 26 + v * 3, 0.8) }; });
  }
  function desenhaSinalizador(g, x, y, ang, d) {
    const t = trem('flare', d, 2, 1), ch = TEX.chamas[d % 3];
    g.save(); g.translate(x + t.x, y + t.y); g.rotate(ang + t.a); g.scale(1.4, 1.4);
    g.beginPath(); g.roundRect(-4, -36, 8, 38, 3); g.fillStyle = COR.tinta; g.fill(); g.strokeStyle = 'rgba(247,242,231,0.5)'; g.lineWidth = 1.2; g.stroke();
    g.translate(0, -36);
    g.shadowColor = 'rgba(0,0,0,0.4)'; g.shadowBlur = 4; caminho(g, ch.fora); g.fillStyle = COR.mostarda; g.fill(); g.shadowColor = 'transparent';
    g.lineWidth = 2; g.strokeStyle = COR.tinta; g.stroke(); caminho(g, ch.dentro); g.fillStyle = COR.poro; g.fill();
    g.restore();
  }

  // ---------- plataforma, mão e papel vegetal ----------
  function desenhaPlaca(g, ox, oy, d) {
    const t = trem('placa', d, 1, 0.6), x0 = PLACA.x0, x1 = PLACA.x1, y = PLACA.y;
    g.save(); g.translate(ox + t.x, oy + t.y); g.translate(910, 800); g.rotate(t.a); g.translate(-910, -800);
    g.lineJoin = 'round';
    g.shadowColor = 'rgba(0,0,0,0.45)'; g.shadowBlur = 8; g.shadowOffsetY = 4;
    g.beginPath(); g.moveTo(900, y); g.lineTo(900, 702); g.strokeStyle = COR.tinta; g.lineWidth = 5; g.stroke(); g.shadowColor = 'transparent';
    g.beginPath(); g.arc(900, 696, 9, 0, 7); g.fillStyle = PAT.placa; g.fill(); g.lineWidth = 3; g.stroke();
    g.beginPath(); g.moveTo(886, 716); g.quadraticCurveTo(900, 728, 914, 716); g.strokeStyle = COR.sup; g.lineWidth = 2.5; g.stroke();
    const caixa = (x, yy, w, h) => { g.beginPath(); g.rect(x, yy, w, h); g.fillStyle = PAT.placa; g.fill(); g.strokeStyle = COR.tinta; g.lineWidth = 3; g.stroke();
      g.strokeStyle = COR.sup; g.lineWidth = 2; g.beginPath(); g.moveTo(x + 6, yy + 7); g.lineTo(x + w - 6, yy + h - 7); g.moveTo(x + w - 6, yy + 7); g.lineTo(x + 6, yy + h - 7); g.stroke(); };
    caixa(952, 752, 48, 48); caixa(1004, 768, 30, 32);
    g.save(); g.shadowColor = 'rgba(0,0,0,0.5)'; g.shadowBlur = 10; g.shadowOffsetY = 5;
    caminho(g, TEX.placaPts); g.fillStyle = PAT.placa; g.fill(); g.restore();
    g.strokeStyle = COR.tinta; g.lineWidth = 3; caminho(g, TEX.placaPts); g.stroke();
    g.strokeStyle = COR.sup; g.lineWidth = 2; g.lineCap = 'round';
    for (const [a, b] of TEX.placaRisco) { g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); }
    for (let x = x0 + 14; x < x1; x += 40) { g.beginPath(); g.arc(x, y + 11, 2, 0, 7); g.fillStyle = COR.sup; g.fill(); }
    g.restore();
  }
  function desenhaMao(g, x, y, d) {
    const t = trem('mao', d, 1, 0.6);
    g.save(); g.translate(x + t.x, y + t.y); g.rotate(t.a); g.lineJoin = 'round'; g.lineCap = 'round';
    g.shadowColor = 'rgba(0,0,0,0.45)'; g.shadowBlur = 12; g.shadowOffsetY = 6;
    caminho(g, [[50, -62], [84, -18], [460, -300], [420, -360]]); g.fillStyle = PAT.c3; g.fill(); g.shadowColor = 'transparent';
    g.strokeStyle = COR.tinta; g.lineWidth = 3; g.stroke();
    g.beginPath(); g.ellipse(36, -30, 46, 33, -0.6, 0, 7); g.fillStyle = PAT.mao; g.fill(); g.stroke();
    const dedo = (a, b, w) => { g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.strokeStyle = COR.tinta; g.lineWidth = w + 6; g.stroke(); g.strokeStyle = PAT.mao; g.lineWidth = w; g.stroke(); };
    dedo([14, -46], [-18, -32], 15);
    dedo([8, -18], [-10, 14], 15); dedo([22, -12], [6, 24], 15); dedo([36, -6], [24, 26], 14); dedo([50, -2], [42, 22], 12);
    g.strokeStyle = COR.tinta; g.lineWidth = 1.6; g.globalAlpha = 0.6;
    g.beginPath(); g.moveTo(30, -40); g.quadraticCurveTo(44, -30, 54, -40); g.stroke(); g.globalAlpha = 1;
    g.restore();
  }
  function desenhaZona(g, d) {
    if (d < D_VEG) return;
    const k = d - D_VEG, esc = k === 0 ? 1.06 : 1, al = k === 0 ? 0.6 : 1, t = trem('zona', d, 1, 0);
    g.save(); g.translate(ZONA.x + t.x, ZONA.y + t.y); g.scale(esc, esc); g.translate(-ZONA.x, -ZONA.y); g.globalAlpha = al;
    caminho(g, TEX.zonaPts); g.fillStyle = 'rgba(255,255,255,0.35)'; g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.55)'; g.lineWidth = 2; g.stroke();
    g.restore();
  }

  // ---------- montagem do roteiro ----------
  function montar() {
    const eventos = [], caixas = [];
    const ev = (d, tipo) => eventos.push({ t: d / DPS, tipo });
    const cxTira = (s, nome) => caixas.push({ nome, top: s.top - 4, bottom: s.top + s.h + 4, left: s.cx - s.w / 2 - 7, right: s.cx + s.w / 2 + 7 });
    const cxLetras = (Ls, nome) => { for (const it of Ls.itens) caixas.push({ nome: nome + ' ' + it.txt, top: Ls.cy + it.dy - it.h / 2 - 3, bottom: Ls.cy + it.dy + it.h / 2 + 3, left: it.cx - it.w / 2, right: it.cx + it.w / 2 }); };
    montaTrilha();

    // gancho: letras de duas em duas por desenho
    const g1 = fazLetras('g1', 'EM CINZA,', 330, 112, 960), g2 = fazLetras('g2', 'O CHÃO ESCUTA.', 452, 112, 960);
    [...g1.itens, ...g2.itens].forEach((it, i) => { it.desde = Math.floor(i / 2); });
    cxLetras(g1, 'gancho'); cxLetras(g2, 'gancho');
    ev(35, 'desliza');

    // tiras (faixa A no céu, faixa B na camada mais escura)
    const A2 = 285, A1 = 318, B2 = 1478, B1 = 1510;
    const tiras = [
      fazTira('s2', ['Três vermes cegos', 'caçam pelo barulho.'], { top: A2, rot: -0.6, assenta: 41, dir: -1, sai: 83, dirSai: 1 }),
      fazTira('s3a', ['Correr chama.', 'Agachar quase esconde.'], { top: A2, rot: 0.7, assenta: 91, dir: 1, sai: 143, dirSai: -1 }),
      fazTira('s3b', ['Parado: silêncio.'], { top: B1, rot: -0.8, assenta: 119, dir: -1, sai: 143, dirSai: 1 }),
      fazTira('s4', ['Chão rachou? Saia daí.'], { top: A1, rot: -0.5, assenta: 150, dir: -1, sai: 191, dirSai: 1 }),
      fazTira('s5a', ['Sinalizador serve de isca.'], { top: A1, rot: 0.6, assenta: 197, dir: 1 }),
      fazTira('s5b', ['Perto da plataforma,', 'não ouvem.'], { top: B2, rot: -0.6, assenta: 221, dir: -1 }),
    ];
    tiras.forEach((s) => { cxTira(s, s.id); ev(s.assenta - 4, 'desliza'); });

    // passos e anéis
    const aneis = [];
    const poeAnel = (tipo, x, y, d0, apaga = false) => { const c = ANEL[tipo]; aneis.push({ id: 'a' + aneis.length, tipo, x, y, d0, max: c.max, passo: c.passo, vida: Math.ceil(c.max / c.passo), apaga }); };
    const SOM = { anda: 'toc', corre: 'tocAlto', agacha: 'tocMudo' };
    for (let d = 0; d < D_KRAFT; d++) {
      const a = astro(d); if (!a.passo) continue;
      const naZona = d >= D_VEG && Math.hypot(a.x - ZONA.x, a.footY - ZONA.y) < ZONA.r;
      poeAnel(a.passo, a.x, a.footY, d, naZona);
      if (a.passo === 'anda') poeAnel('anda', a.x, a.footY, d + 2);
      ev(d, SOM[a.passo]);
    }
    for (let d = D_POUSA + 1; d < D_KRAFT; d += 4) poeAnel('isca', FLARE.x, SUP, d);

    // cabeças que viram para o som (15–20°, em 3 desenhos) e roncos
    const HOLD = 12, toques = [];
    for (const w of Object.values(VERMES)) {
      const arr = new Float32Array(TOTAL_D); let cur = 0, ultimo = -99, fonte = null, atento = false;
      for (let d = 0; d < TOTAL_D; d++) {
        const e = estadoVerme(w, d), h = e.segs[0];
        const visivel = w.id === 'w1' || d >= D_REVELA, livre = !e.trilha && d < D_KRAFT;
        if (visivel && livre) for (const a of aneis) {
          const k = d - a.d0; if (k < 0 || k >= a.vida || a.apaga) continue;
          if (raioAnel(a, d) >= Math.hypot(h.x - a.x, h.y - a.y) - w.R) { ultimo = d; fonte = [a.x, a.y, a.tipo]; }
        }
        const ativo = livre && d - ultimo <= HOLD;
        if (ativo && !atento) { toques.push({ verme: w.id, t: +(d / DPS).toFixed(2), som: fonte[2] }); if (d < D_BOTE || d >= D_PARA) ev(d, 'ronco'); }
        atento = ativo;
        let alvo = 0;
        if (ativo) { let df = Math.atan2(fonte[1] - h.y, fonte[0] - h.x) - e.ang; while (df > Math.PI) df -= 2 * Math.PI; while (df < -Math.PI) df += 2 * Math.PI; alvo = cl(df, -18 * RAD, 18 * RAD); }
        cur += cl(alvo - cur, -6 * RAD, 6 * RAD); arr[d] = cur;
      }
      VIRA[w.id] = arr;
    }

    // perigo, bote, truques, fecho
    ev(D_PUXA, 'folha'); ev(D_PUXA + 3, 'roncoBaixo');
    const pedacos = [];
    [147, 151, 155, 159].forEach((d, i) => lascas(pedacos, d, RASGO.x, SUP + 4, i === 0 ? 3 : 2, 40 + i, 1));
    lascas(pedacos, D_SAI, RASGO.x, SUP + 4, 6, 60, 1.25); lascas(pedacos, D_MERGULHO, 190, SUP + 4, 5, 70, 0.9);
    ev(D_BOTE, 'rasgo'); ev(D_BOTE, 'roncoCresce'); ev(D_SAI, 'rasgo'); ev(D_MERGULHO, 'baque');
    ev(D_JOGA, 'estalo'); ev(D_POUSA, 'tocLeve'); ev(D_POUSA, 'chiado'); ev(D_MAO, 'desliza'); ev(D_PLACA, 'toc'); ev(D_VEG, 'desliza');
    const rab = [
      { id: 'rSeta', tracos: seta([300, 846], [236, 985], [318, 1072], 501), desde: 10, n: 5, ate: 35, cor: COR.tinta, halo: true },
      { id: 'rX', tracos: xis(RASGO.x, SUP + 40, 40, 502), desde: 178, n: 5, ate: 191, cor: COR.tinta, halo: true },
      { id: 'rIsca', tracos: seta([330, 510], [210, 560], [196, 742], 503), desde: 203, n: 5, ate: D_KRAFT, cor: COR.tinta, halo: true },
    ];

    // fecho
    const deriva = fazLetras('deriva', 'DERIVA', 380, 150, 860); deriva.itens.forEach((it, i) => { it.desde = 251 + i; }); cxLetras(deriva, 'DERIVA');
    const coop = fazTira('zcoop', ['Co-op até 4'], { top: 1190, rot: -0.8, assenta: 257, dir: -1 });
    const cta = fazTira('zcta', ['Você corre ou agacha?'], { top: 1380, rot: 0.6, assenta: 259, dir: 1, tam: 56 });
    cxTira(coop, 'co-op'); cxTira(cta, 'cta');
    const rl = []; for (let j = 0; j <= 40; j++) { const u = j / 40; rl.push([W / 2 - 250 + 500 * u, 478 + Math.sin(u * Math.PI * 5) * 9 + u * 6]); }
    const sub = { id: 'rTurq', tracos: [oscila(rl, 909, 1.2)], desde: 257, n: 4, cor: COR.turquesa, halo: false };
    ev(D_KRAFT, 'kraft'); ev(coop.assenta, 'tocLeve'); ev(cta.assenta, 'tocLeve');

    // conferência: a boca nunca a menos de 250 px do astronauta
    let minBoca = { dist: 1e9 };
    for (let d = 0; d < D_KRAFT; d++) {
      const a = astro(d);
      for (const w of Object.values(VERMES)) {
        const e = estadoVerme(w, d), { cab, ang } = cabecaVirada(w, e, e.trilha ? 0 : VIRA[w.id][d]);
        const [mx, my] = pontaBoca(cab, ang, w.R), yy = cl(my, a.footY - 220, a.footY), dist = Math.hypot(mx - a.x, my - yy);
        if (dist < minBoca.dist) minBoca = { dist: Math.round(dist), t: +(d / DPS).toFixed(2), verme: w.id };
      }
    }
    L = { g1, g2, tiras, aneis, pedacos, rab, deriva, coop, cta, sub };
    return { eventos: eventos.sort((a, b) => a.t - b.t), caixas, minBoca, toques };
  }

  // ---------- desenho ----------
  function mundo(g, d) {
    poeCamada(g, TEX.ceu, 'ceu', d);
    poeCamada(g, TEX.sup, 'sup', d);
    poeCamada(g, TEX.c2, 'c2', d);
    desenhaRasgo(g, d);
    poeCamada(g, TEX.base, 'base', d);
    for (const id of ['w2', 'rei']) desenhaVerme(g, VERMES[id], estadoVerme(VERMES[id], d), VIRA[id][d], d);
    if (d < D_PUXA + 4) { // camada 3 puxada de lado como uma tira (4 desenhos, easeOutCubic)
      const p = d < D_PUXA ? 0 : [0.22, 0.55, 0.84, 1.0][d - D_PUXA];
      poeCamada(g, TEX.c3, 'c3', d, p * (W + 260), -p * 6, p * 1.2 * RAD);
    }
    poeCamada(g, TEX.fundo, 'fundo', d);
    const e1 = estadoVerme(VERMES.w1, d);
    desenhaVerme(g, VERMES.w1, e1, e1.trilha ? 0 : VIRA.w1[d], d);
    desenhaZona(g, d);
    if (d >= D_MAO) { // a mão põe a plataforma
      const o = { 203: [380, -300], 204: [160, -130], 205: [40, -32], 206: [0, 2] }[d] || [0, 0];
      desenhaPlaca(g, o[0], o[1], d);
      const m = { 203: [380, -300], 204: [160, -130], 205: [40, -32], 206: [0, 2], 207: [70, -80], 208: [270, -240] }[d];
      if (m) desenhaMao(g, PLACA.x1 - 6 + m[0], PLACA.y + m[1], d);
    }
    for (const a of L.aneis) desenhaAnel(g, a, d);
    for (const l of L.pedacos) desenhaLasca(g, l, d);
    // sinalizador
    let mao = null;
    const a = astro(d);
    if (d >= D_POUSA) desenhaSinalizador(g, FLARE.x, FLARE.y, -0.5, d);
    mao = desenhaAstro(g, a, d);
    if (d === 194 || d === 195) desenhaSinalizador(g, mao[0], mao[1], -2.4 + (d - 194) * 0.4, d);
    if (d >= D_JOGA && d < D_POUSA) {
      const ini = L.soltura, tt = [0.1, 0.38, 0.66, 0.9][d - D_JOGA], u = 1 - tt, cx = 440, cy = 280;
      desenhaSinalizador(g, u * u * ini[0] + 2 * u * tt * cx + tt * tt * FLARE.x, u * u * ini[1] + 2 * u * tt * cy + tt * tt * FLARE.y, -1.1 * (d - D_JOGA + 1), d);
    }
    for (const r of L.rab) rabisco(g, r, d);
  }
  function capaKraft(g, d) {
    const k = d - D_KRAFT, p = [0.4, 0.72, 0.93, 1.0][k], rot = [3, 2, 1, 0][k] * RAD;
    g.save(); g.translate(W / 2 + (1 - p) * (W + 240), H / 2); g.rotate(rot);
    g.shadowColor = 'rgba(0,0,0,0.5)'; g.shadowBlur = 30; g.shadowOffsetX = -12;
    caminho(g, TEX.folhaPts); g.fillStyle = COR.kraft; g.fill(); g.shadowColor = 'transparent';
    g.save(); caminho(g, TEX.folhaPts); g.clip(); g.drawImage(TEX.kraft, -W / 2 - 60, -H / 2 - 60); g.restore();
    g.restore();
  }
  function fecho(g, d) {
    g.drawImage(TEX.kraft, -60, -60);
    if (d >= 252) {
      const esc = d === 252 ? 1.1 : 1;
      desenhaAstro(g, { x: 540, footY: 1112 - (esc - 1) * 60, pose: 'ag', face: 1 }, d, 1.5 * esc, 'astroFecho');
    }
    if (d >= 257) { // pétalas espiando na borda de baixo
      const y = [1880, 1835][d - 257] ?? 1800, w = { id: 'peek', R: 80, sp: 87, n: 3 };
      const e = { segs: [{ x: 842, y, r: 80 }, { x: 836, y: y + 86, r: 76 }, { x: 832, y: y + 170, r: 72 }], ang: -Math.PI / 2 - 0.06, abre: 0.35 };
      desenhaVerme(g, w, e, 0, d, 'peek');
    }
    desenhaLetras(g, L.deriva, d);
    rabisco(g, L.sub, d);
    desenhaTira(g, L.coop, d); desenhaTira(g, L.cta, d);
  }

  window.desenhar = (d) => {
    d = Math.max(0, Math.min(TOTAL_D - 1, d | 0));
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, W, H);
    if (d >= D_KRAFT + 3) { fecho(ctx, d); return; }
    ctx.save();
    if (d === D_SAI || d === D_SAI + 1) ctx.translate(0, 6); // o único tranco do vídeo
    mundo(ctx, d);
    if (d < 38) { const ox = [0, 0.3, 0.7, 1.0][Math.max(0, d - 34)] * 1300; desenhaLetras(ctx, L.g1, d, -ox); desenhaLetras(ctx, L.g2, d, ox); }
    for (const s of L.tiras) desenhaTira(ctx, s, d);
    ctx.restore();
    if (d >= D_KRAFT) capaKraft(ctx, d);
  };

  window.iniciar = async () => {
    PAT = { traje: padrao(COR.traje, 1), osso: padrao(COR.osso, 2), tira: padrao(COR.tira, 3), placa: padrao(COR.placa, 4), mao: padrao(COR.reflexo, 5),
      anel: padrao(COR.anel, 6), mochila: padrao(COR.mochila, 7), c3: padrao(COR.c3, 8) };
    const r = mb(4242);
    const placaPts = []; for (let i = 0; i <= 26; i++) placaPts.push([PLACA.x0 + (PLACA.x1 - PLACA.x0) * i / 26, PLACA.y + (r() - 0.5) * 2]);
    for (let i = 26; i >= 0; i--) placaPts.push([PLACA.x0 + (PLACA.x1 - PLACA.x0) * i / 26, PLACA.y + 22 + (r() - 0.5) * 3]);
    const placaRisco = []; for (let i = 0; i < 7; i++) { const x = PLACA.x0 + 20 + r() * 220; placaRisco.push([[x, PLACA.y + 6 + r() * 4], [x + 14 + r() * 20, PLACA.y + 8 + r() * 8]]); }
    const zonaPts = []; for (let i = 0; i <= 60; i++) { const a = Math.PI * i / 60, rr = ZONA.r + (r() - 0.5) * 6; zonaPts.push([ZONA.x + Math.cos(a) * rr, ZONA.y + Math.sin(a) * rr]); }
    TEX = {
      ceu: ceu(),
      sup: camada(COR.sup, SUP, 11, { crateras: [[70, 110, 12], [640, 90, 9], [1060, 120, 14]] }),
      c2: camada(COR.c2, 960, 23), base: camada(COR.fundo, 1168, 31), c3: camada(COR.c3, 1150, 37), fundo: camada(COR.fundo, 1460, 41),
      kraft: papel(W + 120, H + 120, COR.kraft, 51, { manchas: 0.45, ruido: 14, fibras: 9000 }),
      folhaPts: contorno(W + 120, H + 120, [6, 6, 6, 6], 16, 808),
      rasgo: fazRasgo(), chamas: fazChamas(), placaPts, placaRisco, zonaPts,
    };
    const info = montar();
    // onde a mão solta o sinalizador (pose t2 no desenho D_JOGA)
    const a = astro(D_JOGA), k = kin(POSE.t2), h = k.arms[1].hand;
    L.soltura = [a.x + a.face * h[0], a.footY + h[1] - k.low];
    return info;
  };
})();
