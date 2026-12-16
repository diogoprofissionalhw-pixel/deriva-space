// Vídeo 2026-12-16 · planetas-colagem · "Três mundos, três regras."
// Skill de motion: motion-colagem-papel. Roda no Chrome (render.mjs): window.iniciar() monta texturas e
// layout; window.desenhar(d) pinta o desenho d (12 desenhos por segundo, semente fixa) no canvas #c.
// As capturas reais entram recortadas pelo LEIAME (nunca esticadas) e com as cores originais.
(() => {
  const W = 1080, H = 1920, DPS = 12, TOTAL_D = 336;
  const COR = { kraft: '#C49A6C', pagina: '#EDE4D3', grade: '#D8CCB5', tira: '#F7F2E7', tinta: '#1C1A17', borda: '#FBF8F1', turquesa: '#3FE0C5' };
  const MC = { cinza: '#3E4247', hydra: '#1F5A6B', vesper: '#5E2A4E' };
  // recorte [x, y, largura, altura] de cada captura (LEIAME de marketing/cenas/2026-12-16-planetas-colagem)
  const RECORTE = {
    P1: [332, 0, 1255, 1080], C1: [200, 0, 1255, 1080], C2: [600, 0, 1255, 1080], V2: [600, 0, 1255, 1080],
    C3: [0, 220, 1080, 930], H1: [0, 500, 1080, 930], H2: [0, 600, 1080, 930], H3: [0, 620, 1080, 930],
    V1: [0, 250, 1080, 930], V3: [0, 540, 1080, 930],
  };
  const RAD = Math.PI / 180;
  const D = (t) => Math.round(t * DPS);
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
  // tremido por desenho: muda a cada desenho, igual em toda renderização
  const trem = (id, d, px, deg) => ({ x: sr(hs(id), d, 1) * px, y: sr(hs(id), d, 2) * px, a: sr(hs(id), d, 3) * deg * RAD });

  const tela = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  const cv = document.getElementById('c'), ctx = cv.getContext('2d');
  const aux = tela(W, H), actx = aux.getContext('2d');
  const IMG = {};
  let TEX = null;

  // ---------- texturas geradas ----------
  function papel(w, h, base, seed, o) {
    const c = tela(w, h), g = c.getContext('2d'), r = mb(seed);
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    if (o.manchas) { // manchas suaves: grade pequena de ruído ampliada
      const p = o.passoMancha || 150, sw = Math.ceil(w / p) + 3, sh = Math.ceil(h / p) + 3, s = tela(sw, sh), sg = s.getContext('2d'), id = sg.createImageData(sw, sh);
      for (let i = 0; i < sw * sh; i++) { const v = 128 + (r() - 0.5) * 255; id.data[i * 4] = id.data[i * 4 + 1] = id.data[i * 4 + 2] = v; id.data[i * 4 + 3] = 255; }
      sg.putImageData(id, 0, 0);
      g.save(); g.globalAlpha = o.manchas; g.globalCompositeOperation = 'soft-light'; g.imageSmoothingQuality = 'high';
      g.drawImage(s, -p, -p, sw * p, sh * p); g.restore();
    }
    if (o.fibras) {
      for (let i = 0; i < o.fibras; i++) {
        const x = r() * w, y = r() * h, a = r() * Math.PI, l = 6 + r() * 22;
        g.strokeStyle = r() < 0.5 ? 'rgba(255,240,215,0.10)' : 'rgba(60,35,10,0.09)'; g.lineWidth = 0.6 + r() * 1.1;
        g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(a) * l * 0.5 + (r() - 0.5) * 4, y + Math.sin(a) * l * 0.5 + (r() - 0.5) * 4, x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
      }
    }
    if (o.grade) {
      g.strokeStyle = COR.grade; g.lineWidth = 1.6; g.globalAlpha = 0.75;
      for (let x = o.grade0 || 20; x < w; x += 40) { g.beginPath(); g.moveTo(x + 0.5, 0); g.lineTo(x + 0.5, h); g.stroke(); }
      for (let y = o.grade0 || 20; y < h; y += 40) { g.beginPath(); g.moveTo(0, y + 0.5); g.lineTo(w, y + 0.5); g.stroke(); }
      g.globalAlpha = 1;
    }
    if (o.ruido) {
      const id = g.getImageData(0, 0, w, h), px = id.data;
      for (let i = 0; i < px.length; i += 4) { const n = (r() - 0.5) * 2 * o.ruido; px[i] += n; px[i + 1] += n; px[i + 2] += n; }
      g.putImageData(id, 0, 0);
    }
    return c;
  }
  function grao(n) {
    const c = tela(n, n), g = c.getContext('2d'), id = g.createImageData(n, n), r = mb(77);
    for (let i = 0; i < n * n; i++) { const v = 128 + (r() - 0.5) * 200; id.data[i * 4] = id.data[i * 4 + 1] = id.data[i * 4 + 2] = v; id.data[i * 4 + 3] = 255; }
    g.putImageData(id, 0, 0); return c;
  }

  // ---------- formas irregulares ----------
  // contorno de retângulo centrado em 0 com bordas tremidas; amp = [cima, direita, baixo, esquerda]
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

  // ---------- rabiscos (traço de marcador desenhado aos poucos) ----------
  function oscila(pts, seed, a) { const r = mb(seed); return pts.map(([x, y]) => [x + (r() - 0.5) * 2 * a, y + (r() - 0.5) * 2 * a]); }
  function curva(p0, c, p1, n) { const o = []; for (let i = 0; i <= n; i++) { const t = i / n, u = 1 - t; o.push([u * u * p0[0] + 2 * u * t * c[0] + t * t * p1[0], u * u * p0[1] + 2 * u * t * c[1] + t * t * p1[1]]); } return o; }
  function seta(p0, c, p1, seed) {
    const haste = curva(p0, c, p1, 30), q = haste[27], dx = p1[0] - q[0], dy = p1[1] - q[1], L = Math.hypot(dx, dy), ux = dx / L, uy = dy / L;
    const cab = (ang) => { const ca = Math.cos(ang), sa = Math.sin(ang), vx = -(ux * ca - uy * sa), vy = -(ux * sa + uy * ca);
      const o = []; for (let i = 0; i <= 6; i++) o.push([p1[0] + vx * 48 * i / 6, p1[1] + vy * 48 * i / 6]); return o; };
    return [oscila(haste, seed, 1.3), oscila(cab(28 * RAD), seed + 1, 1.1), oscila(cab(-28 * RAD), seed + 2, 1.1)];
  }
  function elipse(cx, cy, rx, ry, seed) {
    const o = []; for (let i = 0; i <= 72; i++) { const t = i / 72, a = (-115 + 375 * t) * RAD, k = 1 + 0.07 * t; o.push([cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k]); }
    return [oscila(o, seed, 1.6)];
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

  // ---------- entrada "posta pela mão" e empurrão ----------
  // 5 desenhos: k=0..2 deslizando (easeOutCubic), k=3 a 2 px do lugar (assentamento), k=4 no lugar.
  const RESTA = [0.42, 0.125, 0.016, 0, 0];
  function entrada(assenta, d) { const k = d - (assenta - 4); if (k < 0) return null; return { k, resta: RESTA[Math.min(k, 4)], extra: k === 3 ? 2 : 0 }; }
  // deslocamento x de quem é empurrado por uma peça que assenta em "assenta" vindo do lado "dir"
  function empurrado(e, d) {
    if (!e) return 0; const k = d - (e.assenta - 4); if (k < 0) return 0; if (k >= 3) return null;
    return -e.dir * (1 - RESTA[k]) * 1200;
  }

  // ---------- peças ----------
  function fazFoto(id, img, w, cx, cy, rot, cor, assenta, dir, extra = {}) {
    const [, , rw, rh] = RECORTE[img], b = w >= 700 ? 20 : 18, wi = w - 2 * b, hi = wi * rh / rw, ho = hi + 2 * b;
    const s = w / 800, fita = (k) => ({ w: 176 * s, h: 48 * s, pts: contorno(176 * s, 48 * s, [0.8, 5, 0.8, 5], 7, hs(id + 'f' + k)) });
    return { id, img, w, b, wi, hi, ho, cx, cy, rot: rot * RAD, cor, assenta, dir, pts: contorno(w, ho, [2.2, 2.2, 2.2, 2.2], 13, hs(id)), fitas: [fita(0), fita(1)], ...extra };
  }
  function desenhaFoto(g, f, d, ox = 0) {
    const e = entrada(f.assenta, d); if (!e) return;
    const t = trem(f.id, d, 1, 0.4);
    let x = f.cx + t.x + ox, y = f.cy + t.y, rot = f.rot + t.a, esc = 1, sombra = 1;
    if (f.queda) { esc = 1 + e.resta * 0.8 + e.extra * 0.004; y -= e.resta * 180; sombra = 1 + e.resta * 3; }
    else { x += f.dir * (e.resta * 1200 + e.extra); rot += f.dir * e.resta * 5 * RAD; }
    g.save(); g.translate(x, y); g.rotate(rot); g.scale(esc, esc);
    g.shadowColor = 'rgba(0,0,0,0.35)'; g.shadowBlur = 14 * sombra; g.shadowOffsetY = 8 * sombra;
    caminho(g, f.pts); g.fillStyle = COR.borda; g.fill();
    g.shadowColor = 'transparent';
    const [rx, ry, rw, rh] = RECORTE[f.img];
    let fonte = IMG[f.img];
    if (f.clipe && IMG[f.clipe]) { const q = IMG[f.clipe]; fonte = q[cl(d - f.assenta, 0, q.length - 1)]; }
    g.drawImage(fonte, rx, ry, rw, rh, -f.wi / 2, -f.hi / 2, f.wi, f.hi);
    // grão de papel bem leve por cima da captura (5%)
    g.save(); g.globalAlpha = 0.05; g.globalCompositeOperation = 'overlay'; g.fillStyle = TEX.graoPad;
    g.fillRect(-f.wi / 2, -f.hi / 2, f.wi, f.hi); g.restore();
    // rabisco preso à foto (seta ou círculo), traço a traço
    if (f.marca) {
      const k = d - (f.assenta + 2);
      if (k >= 0) {
        const n = f.marca.desenhos, tm = trem(f.id + 'm', d, 2, 1);
        g.save(); g.translate(tm.x, tm.y); g.rotate(tm.a);
        traco(g, f.marca.tracos(f), cl((k + 1) / n), COR.tinta, 7, true); g.restore();
      }
    }
    // fita adesiva na cor do mundo, um desenho depois da foto, em cantos opostos
    if (d >= f.assenta + 1 || f.queda && d >= f.assenta) {
      const cantos = [[-f.w / 2 + 34, -f.ho / 2 + 22, -38], [f.w / 2 - 34, f.ho / 2 - 22, -38]];
      cantos.forEach(([fx, fy, fa], k) => {
        const ft = f.fitas[k], tf = trem(f.id + 'fita' + k, d, 2, 1);
        g.save(); g.translate(fx + tf.x, fy + tf.y); g.rotate(fa * RAD + tf.a);
        g.globalAlpha = 0.8; caminho(g, ft.pts); g.fillStyle = f.cor; g.fill();
        g.globalAlpha = 0.18; g.fillStyle = '#FFFFFF'; g.fillRect(-ft.w / 2 + 6, -ft.h / 2 + 5, ft.w - 12, ft.h * 0.28);
        g.restore();
      });
    }
    g.restore();
  }

  const LH = 1.12;
  function fazTira(id, linhas, o) {
    const tam = o.tam || 50, peso = o.peso || 700, pad = o.pad ?? 24, padY = o.padY ?? pad;
    ctx.font = `${peso} ${tam}px CourierP`;
    const largs = linhas.map((l) => ctx.measureText(l).width), lh = tam * LH;
    const w = Math.max(...largs) + 2 * pad, h = linhas.length * lh + 2 * padY;
    return { id, linhas, largs, tam, peso, pad, padY, lh, w, h, cx: o.cx, top: o.top, cy: o.top + h / 2, rot: (o.rot || 0) * RAD, assenta: o.assenta, dir: o.dir,
      sub: o.sub || null, pts: contorno(w, h, [2.2, 6, 2.2, 6], 9, hs(id)) };
  }
  function desenhaTira(g, s, d, ox = 0) {
    const e = entrada(s.assenta, d); if (!e) return;
    const t = trem(s.id, d, 1, 0.4);
    const x = s.cx + t.x + ox + s.dir * (e.resta * 1200 + e.extra), y = s.cy + t.y;
    g.save(); g.translate(x, y); g.rotate(s.rot + t.a + s.dir * e.resta * 4 * RAD);
    g.shadowColor = 'rgba(0,0,0,0.22)'; g.shadowBlur = 6; g.shadowOffsetY = 3;
    caminho(g, s.pts); g.fillStyle = TEX.tiraPad; g.fill(); g.shadowColor = 'transparent';
    g.fillStyle = COR.tinta; g.font = `${s.peso} ${s.tam}px CourierP`; g.textBaseline = 'alphabetic'; g.textAlign = 'left';
    const x0 = -s.w / 2 + s.pad;
    s.linhas.forEach((l, i) => g.fillText(l, x0, -s.h / 2 + s.padY + i * s.lh + s.lh * 0.78));
    if (s.sub) { // sublinhado de marcador na cor do mundo, da esquerda para a direita
      const k = d - (s.assenta + 1);
      if (k >= 0) {
        const tracos = s.linhas.map((l, i) => { const yb = -s.h / 2 + s.padY + i * s.lh + s.lh * 0.78 + 13, o = [];
          for (let j = 0; j <= 24; j++) { const u = j / 24; o.push([x0 - 4 + (s.largs[i] + 8) * u, yb + Math.sin(u * Math.PI * 2.4 + i) * 1.6]); }
          return oscila(o, hs(s.id + 'sub' + i), 0.8); });
        g.globalAlpha = 0.9; traco(g, tracos, cl((k + 1) / 4), s.sub, 7, false);
      }
    }
    g.restore();
  }

  // letras recortadas: cada letra num retângulo de papel, Alfa Slab One e Archivo Black alternadas
  function fazLetras(id, texto, cy, h, maxW, palavrasEm) {
    const r = mb(hs(id)), cores = [COR.tinta, MC.cinza, COR.tinta, MC.hydra, COR.tinta, MC.vesper];
    const palavras = texto.split(' ');
    let fs = h * 0.64, itens = [], ultima = -1;
    const mede = (escala) => {
      itens = []; let x = 0, n = 0;
      palavras.forEach((p, pi) => {
        const caixas = []; for (const ch of p) { if (/[,.?!]/.test(ch) && caixas.length) caixas[caixas.length - 1] += ch; else caixas.push(ch); }
        for (const c of caixas) {
          const fonte = n % 2 === 0 ? 'Alfa' : 'Archivo'; ctx.font = `${fs * escala}px ${fonte}`;
          const bw = ctx.measureText(c).width + h * escala * 0.26;
          itens.push({ txt: c, fonte, w: bw, x: x + bw / 2, palavra: pi, n }); x += bw + 6 * escala; n++;
        }
        x += h * escala * 0.22;
      });
      return x - h * escala * 0.22 - 6 * escala;
    };
    let total = mede(1), esc = 1;
    if (total > maxW) { esc = maxW / total; total = mede(esc); }
    const hh = h * esc;
    for (const it of itens) {
      let c; do { c = cores[Math.floor(r() * cores.length)]; } while (c === ultima); ultima = c;
      it.cor = c; it.rot = (r() * 2 - 1) * 4 * RAD; it.cx = W / 2 - total / 2 + it.x; it.dy = (r() * 2 - 1) * 6;
      it.pts = contorno(it.w, hh, [2.5, 2.5, 2.5, 2.5], 14, hs(id + it.n));
      it.fs = fs * esc; it.h = hh; it.desde = palavrasEm[it.palavra];
      ctx.font = `${it.fs}px ${it.fonte}`; const m = ctx.measureText('H'); it.base = m.actualBoundingBoxAscent / 2;
    }
    return { id, itens, cy, total, h: hh };
  }
  function desenhaLetras(g, L, d, ox = 0) {
    for (const it of L.itens) {
      if (d < it.desde) continue;
      const t = trem(L.id + it.n, d, 1, 0); // giro fixo; só 1 px de tremido
      g.save(); g.translate(it.cx + t.x + ox, L.cy + it.dy + t.y); g.rotate(it.rot);
      g.shadowColor = 'rgba(0,0,0,0.25)'; g.shadowBlur = 5; g.shadowOffsetY = 3;
      caminho(g, it.pts); g.fillStyle = it.cor; g.fill(); g.shadowColor = 'transparent';
      g.fillStyle = COR.tira; g.font = `${it.fs}px ${it.fonte}`; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
      g.fillText(it.txt, 0, it.base); g.restore();
    }
  }

  // carimbo com falhas de tinta (~15%)
  function fazCarimbo(nome, cor, seed) {
    const fs = 136, r = mb(seed); ctx.font = `${fs}px Alfa`;
    const tw = ctx.measureText(nome).width, fw = tw + 90, fh = 150, c = tela(fw + 24, fh + 24), g = c.getContext('2d');
    g.translate(c.width / 2, c.height / 2);
    g.strokeStyle = cor; g.lineWidth = 9; g.beginPath(); g.roundRect(-fw / 2, -fh / 2, fw, fh, 12); g.stroke();
    g.lineWidth = 3; g.beginPath(); g.roundRect(-fw / 2 + 14, -fh / 2 + 14, fw - 28, fh - 28, 6); g.stroke();
    g.fillStyle = cor; g.font = `${fs}px Alfa`; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    const m = g.measureText(nome); g.fillText(nome, 0, (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'destination-out';
    const area = c.width * c.height * 0.10;
    for (let s = 0; s < area;) { const rx = 0.6 + r() * 2.6, ry = 0.6 + r() * 2.2; g.beginPath(); g.ellipse(r() * c.width, r() * c.height, rx, ry, r() * 3, 0, 7); g.fill(); s += Math.PI * rx * ry; }
    g.lineWidth = 1.4;
    for (let i = 0; i < 26; i++) { const x = r() * c.width, y = r() * c.height, a = (r() - 0.5) * 0.5, l = 20 + r() * 70; g.globalAlpha = 0.5 + r() * 0.5;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); }
    g.globalAlpha = 0.22; g.drawImage(papel(c.width, c.height, '#808080', seed + 9, { manchas: 1, passoMancha: 40 }), 0, 0);
    return c;
  }
  function desenhaCarimbo(g, m, d) {
    if (d < m.dS) return; const t = trem('car' + m.chave, d, 2, 1), c = TEX.carimbo[m.chave];
    g.save(); g.translate(W / 2 + t.x, 342 + t.y); g.rotate(m.rotC * RAD + t.a); g.globalAlpha = 0.93;
    if (d === m.dS + 1) { g.save(); g.filter = 'blur(2.5px)'; g.globalAlpha = 0.35; g.scale(1.015, 1.03); g.drawImage(c, -c.width / 2, -c.height / 2); g.restore(); }
    g.drawImage(c, -c.width / 2, -c.height / 2); g.restore();
  }

  // ---------- roteiro ----------
  const nf = (f, u, v) => [(u - 0.5) * f.wi, (v - 0.5) * f.hi];
  const MARCA = {
    P1: { desenhos: 5, tracos: (f) => seta(nf(f, 0.87, -0.26), nf(f, 0.99, 0.2), nf(f, 0.87, 0.6), 501) },
    C2: { desenhos: 5, tracos: (f) => seta(nf(f, 0.06, 0.16), nf(f, 0.04, 0.42), nf(f, 0.19, 0.465), 502) },
    C3: { desenhos: 6, tracos: (f) => elipse(...nf(f, 0.645, 0.47), 0.27 * f.wi, 0.55 * f.hi, 503) },
    H2: { desenhos: 5, tracos: (f) => seta(nf(f, 0.1, 0.93), nf(f, 0.13, 0.68), nf(f, 0.345, 0.605), 504) },
    V2: { desenhos: 5, tracos: (f) => seta(nf(f, 0.66, 0.09), nf(f, 0.5, 0.11), nf(f, 0.365, 0.39), 505) },
  };
  const MUNDOS = [
    { nome: 'CINZA', chave: 'cinza', T: 5.5, rotC: -2.2, fotos: ['C1', 'C2', 'C3'], rot: [-1.5, 1.6, -0.6], nota: true,
      tiras: [['Sem ar: 60 s de traje*'], ['Cave para achar metais'], ['Vermes caçam pelo barulho.', 'Agache.']] },
    { nome: 'HYDRA', chave: 'hydra', T: 12, rotC: 1.8, fotos: ['H1', 'H2', 'H3'], rot: [1.2, -1.7, 0.7], nota: true, clipe: { 2: 'H3c' },
      tiras: [['-55 °C, 100 s de traje*'], ['Saqueie os baús', 'das naves caídas'], ['Nevasca: procure abrigo']] },
    { nome: 'VESPER', chave: 'vesper', T: 18.5, rotC: -1.4, fotos: ['V1', 'V2', 'V3'], rot: [-1.1, 1.5, -0.4], nota: false,
      tiras: [['Ar respirável, 24 °C'], ['Puxe frutas com o gancho'], ['Tempestade de esporos.', 'Escorpiões nas cavernas.']] },
  ];
  const NOTA = '* traje básico, fora da película de oxigênio';
  const FOTO = { w: 800, top: 450, desloc: [[-30, 0], [28, -6], [-8, 6]] };
  const TIRA = { top: 1180, gap: 8, cx: [532, 546, 536], rot: [-0.7, 0.8, -0.5], notaCx: 548, notaRot: 0.5 };
  const D_COBRE = 296, D_PUXA = 300, D_FIM = 304; // folha kraft do fecho
  let L = null; // layout pronto

  function montar() {
    const eventos = [], caixas = [];
    const ev = (d, tipo) => eventos.push({ t: d / DPS, tipo });
    const cxTira = (s, nome) => caixas.push({ nome, top: s.top, bottom: s.top + s.h, left: s.cx - s.w / 2, right: s.cx + s.w / 2 });
    // gancho
    const hook = { letras: [fazLetras('tit1', 'TRÊS MUNDOS,', 360, 128, 980, [2, 3]), fazLetras('tit2', 'TRÊS REGRAS.', 520, 128, 980, [4, 5])] };
    hook.fotos = [fazFoto('hC1', 'C1', 620, 345, 1065, -9, MC.cinza, 9, 0, { queda: true }), fazFoto('hV1', 'V1', 620, 735, 1065, 9, MC.vesper, 12, 0, { queda: true }),
      fazFoto('hH1', 'H1', 620, 540, 1235, -2, MC.hydra, 15, 0, { queda: true })];
    ev(0, 'folha'); [9, 12, 15].forEach((d) => ev(d, 'toc'));
    for (const l of hook.letras) for (const it of l.itens) caixas.push({ nome: 'gancho ' + it.txt, top: l.cy + it.dy - it.h / 2, bottom: l.cy + it.dy + it.h / 2, left: it.cx - it.w / 2, right: it.cx + it.w / 2 });
    // chegada
    const cheg = { foto: fazFoto('P1', 'P1', 800, 540, FOTO.top + 347, 0.8, MC.cinza, 36, 1, { marca: MARCA.P1 }),
      tira: fazTira('tP1', ['Voe até perto.', 'O planeta puxa você.'], { cx: 536, top: TIRA.top, rot: -0.6, assenta: 38, dir: -1 }) };
    hook.empurra = { assenta: 36, dir: 1 };
    ev(32, 'desliza'); ev(34, 'desliza'); ev(38, 'clique'); cxTira(cheg.tira, 'chegada');
    // mundos
    const mundos = MUNDOS.map((m, mi) => {
      const T = m.T, cor = MC[m.chave];
      const dS = D(T), df = [D(T + 0.3), D(T + 2.0), D(T + 3.8)], ds = [D(T + 0.6), D(T + 2.35), D(T + 4.1)];
      const fotos = m.fotos.map((img, i) => {
        const f = fazFoto(m.chave + 'f' + i, img, FOTO.w, 540 + FOTO.desloc[i][0], 0, m.rot[i], cor, df[i], i === 1 ? -1 : 1,
          { marca: MARCA[img], clipe: m.clipe && m.clipe[i] });
        f.cy = FOTO.top + f.ho / 2 + FOTO.desloc[i][1]; return f;
      });
      let y = TIRA.top; const tiras = []; let nota = null;
      m.tiras.forEach((linhas, i) => {
        const s = fazTira(m.chave + 't' + i, linhas, { cx: TIRA.cx[i], top: y, rot: TIRA.rot[i], assenta: ds[i], dir: i === 1 ? 1 : -1, sub: i === 2 ? cor : null });
        tiras.push(s); y += s.h + TIRA.gap; cxTira(s, m.nome + ' tira ' + (i + 1));
        if (i === 0 && m.nota) {
          nota = fazTira(m.chave + 'nota', [NOTA], { tam: 36, peso: 400, pad: 12, padY: 14, cx: TIRA.notaCx, top: y, rot: TIRA.notaRot, assenta: ds[0] + 3, dir: -1 });
          y += nota.h + TIRA.gap; cxTira(nota, m.nome + ' nota');
        }
      });
      ev(dS, 'carimbo'); df.forEach((d) => ev(d - 4, 'desliza')); ds.forEach((d) => { ev(d - 4, 'desliza'); ev(d, 'clique'); });
      if (nota) { ev(nota.assenta - 4, 'desliza'); ev(nota.assenta, 'clique'); }
      if (mi > 0) ev(dS - 3, 'rasgo');
      caixas.push({ nome: m.nome + ' carimbo', top: 342 - 75, bottom: 342 + 75, left: 0, right: W });
      return { ...m, dS, fotos, tiras, nota, empurra: mi === 0 ? { foto: { assenta: df[0], dir: 1 }, tira: { assenta: ds[0], dir: -1 } } : null };
    });
    // fecho
    const fecho = {
      fotos: [fazFoto('zC1', 'C1', 560, 300, 850, -7, MC.cinza, 0, 0), fazFoto('zV1', 'V1', 560, 780, 850, 6, MC.vesper, 0, 0), fazFoto('zH1', 'H1', 560, 540, 875, 1.5, MC.hydra, 0, 0)],
      letras: fazLetras('deriva', 'DERIVA', 350, 150, 900, [D_PUXA]),
      coop: fazTira('zcoop', ['Co-op até 4'], { cx: 540, top: 1190, rot: -0.8, assenta: D(25.6), dir: -1 }),
      cta: fazTira('zcta', ['Qual você encara primeiro?', 'Salve.'], { cx: 545, top: 1372, rot: 0.6, assenta: D(25.9), dir: 1 }),
    };
    fecho.letras.itens.forEach((it, i) => { it.desde = D_PUXA + i; });
    const rab = []; for (let j = 0; j <= 40; j++) { const u = j / 40; rab.push([W / 2 - 250 + 500 * u, 458 + Math.sin(u * Math.PI * 5) * 9 + u * 6]); }
    fecho.rabisco = [oscila(rab, 909, 1.2)];
    ev(D_COBRE, 'kraft'); ev(D_PUXA, 'kraft'); ev(D_PUXA + 5, 'tocLeve'); ev(fecho.coop.assenta, 'tocLeve'); ev(fecho.cta.assenta, 'tocLeve');
    for (const it of fecho.letras.itens) caixas.push({ nome: 'DERIVA ' + it.txt, top: 350 + it.dy - it.h / 2, bottom: 350 + it.dy + it.h / 2, left: it.cx - it.w / 2, right: it.cx + it.w / 2 });
    cxTira(fecho.coop, 'co-op'); cxTira(fecho.cta, 'cta');
    L = { hook, cheg, mundos, fecho };
    return { eventos: eventos.sort((a, b) => a.t - b.t), caixas };
  }

  // ---------- páginas ----------
  function fundo(g, k) { g.drawImage(TEX.pagina[k], 0, 0); }
  function capa(g, d) { // a capa kraft gira para a esquerda em 4 desenhos
    const s = [0.8, 0.52, 0.24, 0.05][d]; if (s === undefined) return;
    const w = W * s;
    g.save(); g.shadowColor = 'rgba(0,0,0,0.35)'; g.shadowBlur = 24; g.shadowOffsetX = 10;
    g.fillStyle = COR.kraft; g.fillRect(0, 0, w, H); g.shadowColor = 'transparent';
    g.drawImage(TEX.kraft, 0, 0, W, H, 0, 0, w, H);
    const gr = g.createLinearGradient(0, 0, w, 0); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, `rgba(0,0,0,${0.35 * (1 - s)})`);
    g.fillStyle = gr; g.fillRect(0, 0, w, H); g.restore();
  }
  function paginaUm(g, d) {
    fundo(g, 0);
    if (d < 36) { // gancho (empurrado pela foto da chegada)
      const ox = empurrado(L.hook.empurra, d);
      if (ox !== null) { for (const l of L.hook.letras) desenhaLetras(g, l, d, ox); for (const f of L.hook.fotos) desenhaFoto(g, f, d, ox); }
    }
    const m = L.mundos[0];
    if (d >= 32) { // chegada (empurrada pela 1ª foto e pela 1ª tira da Cinza)
      const of = empurrado(m.empurra.foto, d), ot = empurrado(m.empurra.tira, d);
      if (of !== null) desenhaFoto(g, L.cheg.foto, d, of);
      if (ot !== null) desenhaTira(g, L.cheg.tira, d, ot);
    }
    mundo(g, m, d);
    capa(g, d);
  }
  function mundo(g, m, d) {
    desenhaCarimbo(g, m, d);
    for (const f of m.fotos) desenhaFoto(g, f, d);
    for (const s of m.tiras) desenhaTira(g, s, d);
    if (m.nota) desenhaTira(g, m.nota, d);
  }
  function pagina(g, idx, d) {
    if (idx === 0) return paginaUm(g, d);
    fundo(g, idx % 2); mundo(g, L.mundos[idx], d);
  }
  function fecho(g, d) {
    fundo(g, 1); const F = L.fecho;
    for (const f of F.fotos) desenhaFoto(g, f, Math.max(d, 4));
    desenhaLetras(g, F.letras, d);
    const k = d - (D_PUXA + 6);
    if (k >= 0) { const t = trem('rabisco', d, 2, 1); g.save(); g.translate(t.x, t.y); traco(g, F.rabisco, cl((k + 1) / 4), COR.turquesa, 8, false); g.restore(); }
    desenhaTira(g, F.coop, d); desenhaTira(g, F.cta, d);
  }
  function folhaKraft(g, d) { // cobre em 4 desenhos e é puxada em 4
    let ox, oy = 0, rot = 2 * RAD;
    if (d < D_PUXA) ox = (1 - [0.35, 0.68, 0.92, 1][d - D_COBRE]) * (W + 220);
    else { const p = [0.22, 0.52, 0.82, 1.0][d - D_PUXA]; ox = -p * (W + 380); oy = -p * 140; rot = (2 - 9 * p) * RAD; }
    g.save(); g.translate(W / 2 + ox, H / 2 + oy); g.rotate(rot);
    g.shadowColor = 'rgba(0,0,0,0.4)'; g.shadowBlur = 30; g.shadowOffsetX = -10;
    caminho(g, TEX.folhaPts); g.fillStyle = COR.kraft; g.fill(); g.shadowColor = 'transparent';
    g.save(); caminho(g, TEX.folhaPts); g.clip(); g.drawImage(TEX.kraft, -W / 2 - 60, -H / 2 - 60, W + 120, H + 120); g.restore();
    g.restore();
  }
  function rasgo(g, k) { // a página antiga (em aux) se rasga na diagonal e revela a nova (já em g)
    const p = [0.03, 0.13, 0.31, 0.55, 0.8, 1.0][k], R = TEX.rasgo;
    const peca = (pts, dx, dy, ang, cx, cy) => {
      g.save(); g.translate(cx + dx, cy + dy); g.rotate(ang); g.translate(-cx, -cy);
      g.shadowColor = 'rgba(0,0,0,0.35)'; g.shadowBlur = 22; g.shadowOffsetY = 6;
      caminho(g, pts); g.fillStyle = COR.pagina; g.fill(); g.shadowColor = 'transparent';
      g.save(); caminho(g, pts); g.clip(); g.drawImage(aux, 0, 0);
      // fibra branca na borda rasgada
      g.strokeStyle = COR.borda; g.lineWidth = 13; g.lineJoin = 'round'; g.beginPath(); R.linha.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke();
      g.strokeStyle = 'rgba(251,248,241,0.8)'; g.lineWidth = 1.2;
      for (const [x, y, a, l] of R.fios) { g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); }
      g.restore(); g.restore();
    };
    peca(R.a, -p * 1300, -p * 760, -p * 14 * RAD, 300, 500);
    peca(R.b, p * 1300, p * 860, p * 11 * RAD, 800, 1500);
  }

  window.desenhar = (d) => {
    d = Math.max(0, Math.min(TOTAL_D - 1, d | 0));
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, W, H);
    const t1 = D(L.mundos[1].T), t2 = D(L.mundos[2].T);
    if (d < t1 - 3) pagina(ctx, 0, d);
    else if (d <= t1 + 2) { pagina(ctx, 1, d); actx.clearRect(0, 0, W, H); pagina(actx, 0, d); rasgo(ctx, d - (t1 - 3)); }
    else if (d < t2 - 3) pagina(ctx, 1, d);
    else if (d <= t2 + 2) { pagina(ctx, 2, d); actx.clearRect(0, 0, W, H); pagina(actx, 1, d); rasgo(ctx, d - (t2 - 3)); }
    else if (d < D_PUXA) { pagina(ctx, 2, d); if (d >= D_COBRE) folhaKraft(ctx, d); }
    else { fecho(ctx, d); if (d < D_FIM) folhaKraft(ctx, d); }
  };

  window.iniciar = async (fontes) => {
    const carrega = (src) => new Promise((ok, erro) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => erro(new Error('não carregou ' + src)); i.src = src; });
    for (const id of Object.keys(RECORTE)) IMG[id] = await carrega(`/cenas/${id}.png`);
    IMG.H3c = []; for (const n of fontes.clipeH3) IMG.H3c.push(await carrega(`/clipe/${n}`));
    const r = mb(4242);
    const pagina0 = papel(W, H, COR.pagina, 11, { manchas: 0.32, ruido: 9, grade: true, grade0: 20 });
    const pagina1 = papel(W, H, COR.pagina, 23, { manchas: 0.32, ruido: 9, grade: true, grade0: 30 });
    const kraft = papel(W + 120, H + 120, COR.kraft, 31, { manchas: 0.45, ruido: 14, fibras: 9000 });
    const tiraT = papel(1080, 400, COR.tira, 41, { ruido: 5, manchas: 0.12, passoMancha: 90 });
    // linha do rasgo: da borda esquerda embaixo até a direita em cima, recortada
    const linha = [], n = 46;
    for (let i = 0; i <= n; i++) { const u = i / n, x = -60 + (W + 120) * u, y = 1480 - 1000 * u + (r() - 0.5) * 26 + Math.sin(u * 17) * 8; linha.push([x, y]); }
    const fios = []; for (let i = 0; i < 160; i++) { const j = Math.floor(r() * n), [x, y] = linha[j]; fios.push([x + (r() - 0.5) * 20, y + (r() - 0.5) * 8, -Math.PI / 4 + (r() - 0.5) * 2.4, 3 + r() * 9]); }
    TEX = {
      pagina: [pagina0, pagina1], kraft,
      tiraPad: ctx.createPattern(tiraT, 'repeat'), graoPad: ctx.createPattern(grao(512), 'repeat'),
      carimbo: Object.fromEntries(MUNDOS.map((m, i) => [m.chave, fazCarimbo(m.nome, MC[m.chave], 600 + i)])),
      folhaPts: contorno(W + 120, H + 120, [6, 6, 6, 6], 16, 808),
      rasgo: { linha, fios, a: [[-100, -100], [W + 100, -100], ...linha.slice().reverse(), [-100, linha[0][1]]].filter(Boolean), b: [...linha, [W + 100, linha[n][1]], [W + 100, H + 100], [-100, H + 100]] },
    };
    // peça A: tudo acima da linha; B: abaixo
    TEX.rasgo.a = [[-100, -100], [W + 100, -100], [W + 100, linha[n][1]], ...linha.slice().reverse(), [-100, linha[0][1]]];
    return montar();
  };
})();
