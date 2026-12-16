// Vídeo 2026-12-12 · planetas-info · "Qual planeta te mata primeiro?"
// Skill de motion: motion-flat-infografico. Só texto, formas, ícones, barras e contadores (sem capturas).
// Roda no navegador: window.desenhar(q) desenha o quadro global q (30 fps) no <svg id="v">.
(() => {
  const FPS = 30;
  const BG = '#0B0E17', TXT = '#F2F2F2', LAB = '#8A93A6';
  const CIN = '#B8BDC6', HYD = '#8FD3F4', VES = '#B04CC8', TUR = '#3FE0C5', ESP = '#FF7AE6';
  const COR = { cinza: CIN, hydra: HYD, vesper: VES };

  // Cenas: quadro inicial e número de quadros (um mp4 por cena)
  const CENAS = [
    { id: 's1', q0: 0, n: 90 },    // 0–3 s    gancho
    { id: 's2', q0: 90, n: 135 },  // 3–7,5 s  Cinza
    { id: 's3', q0: 225, n: 135 }, // 7,5–12 s Hydra
    { id: 's4', q0: 360, n: 135 }, // 12–16,5 s Vesper
    { id: 's5', q0: 495, n: 105 }, // 16,5–20 s fecho
  ];

  const cl = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
  const lerp = (a, b, p) => a + (b - a) * p;
  const E = {
    back: (x, c = 1.70158) => { x = cl(x); return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2); },
    cubic: (x) => { x = cl(x); return 1 - Math.pow(1 - x, 3); },
    inout: (x) => { x = cl(x); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; },
  };
  const rnd = (i) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
  // número no formato brasileiro, com sinal de menos tipográfico
  const num = (v, d) => {
    const s = Math.abs(v).toFixed(d).replace('.', ',');
    return (v < 0 && Number(s.replace(',', '.')) !== 0 ? '−' : '') + s;
  };
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const at = (o) => Object.entries(o).filter(([, v]) => v !== undefined && v !== null)
    .map(([k, v]) => `${k}="${v}"`).join(' ');
  const sobre = (px, py, k) => `translate(${px} ${py}) scale(${k}) translate(${-px} ${-py})`;
  let uid = 0;

  // halo: contorno da cor do fundo por baixo das letras, para neve/esporos não encostarem nelas (nem parecerem acento)
  let halo = false;
  function texto(x, y, s, o = {}) {
    const h = halo ? { 'paint-order': 'stroke', stroke: BG, 'stroke-width': 16, 'stroke-linejoin': 'round' } : {};
    return `<text ${at({ x, y, 'font-size': o.size || 40, 'font-weight': o.w || 800, fill: o.fill || TXT,
      'text-anchor': o.anchor || 'start', 'letter-spacing': o.ls, opacity: o.op, transform: o.tf, ...h })}>${o.raw ? s : esc(s)}</text>`;
  }

  // ---------- planetas: círculo chapado + elemento próprio ----------
  function planeta(id, cx, cy, r, fa = 1) {
    if (r <= 0.5) return '';
    let s = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${COR[id]}"/>`;
    if (fa <= 0.01) return s;
    const c = 'cp' + uid++;
    s += `<clipPath id="${c}"><circle cx="${cx}" cy="${cy}" r="${r}"/></clipPath>`;
    s += `<g clip-path="url(#${c})" opacity="${fa}"><g transform="translate(${cx} ${cy}) scale(${r})">`;
    if (id === 'cinza') {
      s += '<circle cx="-0.38" cy="-0.28" r="0.2" fill="#8E95A0"/><circle cx="0.3" cy="0.14" r="0.27" fill="#8E95A0"/>'
        + '<circle cx="-0.14" cy="0.56" r="0.13" fill="#8E95A0"/>';
    } else if (id === 'hydra') {
      s += '<rect x="-1" y="-0.64" width="2" height="0.1" fill="#C9EDFB"/><rect x="-1" y="-0.32" width="2" height="0.18" fill="#5FB2DA"/>'
        + '<rect x="-1" y="0.1" width="2" height="0.1" fill="#C9EDFB"/><rect x="-1" y="0.42" width="2" height="0.16" fill="#5FB2DA"/>'
        + '<rect x="-1" y="0.76" width="2" height="0.08" fill="#C9EDFB"/>';
    } else {
      s += '<ellipse cx="-0.32" cy="-0.3" rx="0.3" ry="0.18" fill="#7E2D94"/><ellipse cx="0.38" cy="0.1" rx="0.22" ry="0.28" fill="#7E2D94"/>'
        + `<ellipse cx="-0.05" cy="0.57" rx="0.34" ry="0.14" fill="#7E2D94"/><circle cx="0.12" cy="-0.52" r="0.06" fill="${TUR}"/>`
        + `<circle cx="-0.56" cy="0.24" r="0.05" fill="${TUR}"/>`;
    }
    return s + '</g></g>';
  }
  const fAlfa = (r) => cl(1 - (r - 170) / 250); // detalhes somem quando o círculo vira cobertura chapada

  // ---------- ícones de traço 6 px ----------
  const ICONE = {
    seta: 'M0,-48 V36 M-26,12 L0,38 L26,12 M-36,56 H36',
    termo: 'M-13,21 V-40 A13,13 0 0 1 13,-40 V21 M0,28 V-22',
    tanque: 'M-26,-14 A20,20 0 0 1 -6,-34 H6 A20,20 0 0 1 26,-14 V34 A18,18 0 0 1 8,52 H-8 A18,18 0 0 1 -26,34 Z M-9,-34 V-46 H9 V-34 M-20,-54 H20 M-26,6 H26',
    folha: 'M-30,46 C-54,-6 -18,-50 42,-50 C50,8 18,46 -30,46 Z M-30,46 L20,-22',
  };
  function icone(nome, cx, cy, k, cor) {
    let s = `<g transform="translate(${cx} ${cy}) scale(${k})" fill="none" stroke="${cor}" stroke-width="6" stroke-linecap="round" stroke-linejoin="round">`
      + `<path d="${ICONE[nome]}"/>`;
    if (nome === 'termo') s += `<circle cx="0" cy="38" r="22"/><circle cx="0" cy="38" r="9" fill="${cor}" stroke="none"/>`;
    return s + '</g>';
  }

  // ---------- rodapé fixo (escurece onde uma cobertura clara passa por cima) ----------
  function rodape(cobertas) {
    const frase = 'Dados do traje básico, fora da película.';
    const o = { size: 32, w: 500, anchor: 'middle', ls: 0.5 };
    let s = texto(540, 1640, frase, { ...o, fill: LAB });
    const cs = cobertas.filter((c) => c && c.r > 1);
    if (cs.length) {
      const id = 'rd' + uid++;
      s += `<clipPath id="${id}">${cs.map((c) => `<circle cx="${c.cx}" cy="${c.cy}" r="${c.r}"/>`).join('')}</clipPath>`;
      s += `<g clip-path="url(#${id})">${texto(540, 1640, frase, { ...o, fill: BG })}</g>`;
    }
    return s;
  }

  // ---------- cena 1: gancho ----------
  const GX = [210, 540, 870], GY = 1010, GR = 130;
  function gancho(t) {
    let s = '';
    ['Qual planeta', 'te mata', 'primeiro?'].forEach((l, i) => {
      const t0 = i * 4 / FPS;
      const k = t < t0 ? 0.6 : 0.6 + 0.4 * E.back((t - t0) / 0.3);
      const y = 420 + i * 135;
      s += texto(540, y, l, { size: 118, anchor: 'middle', tf: sobre(540, y - 42, k) });
    });
    const ids = ['cinza', 'hydra', 'vesper'];
    let cober = null;
    ids.forEach((id, i) => {
      const t0 = i * 4 / FPS;
      const k = t < t0 ? 0.6 : 0.6 + 0.4 * E.back((t - t0) / 0.333);
      const bob = 5 * Math.sin(2 * Math.PI * (t * 0.5 + i * 0.3)) * cl((t - 0.6) / 0.4) * cl((2.6 - t) / 0.2);
      const n0 = 0.5 + i * 2 / FPS, p = cl((t - n0) / 0.2);
      if (t >= n0) s += texto(GX[i], 1245 + 26 * (1 - E.cubic(p)), id.toUpperCase(), { size: 50, fill: COR[id], anchor: 'middle', ls: 4, op: p.toFixed(3) });
      if (id === 'cinza' && t >= 2.7 - 1 / FPS) { // expande a partir do próprio lugar e cobre a tela
        cober = { cx: GX[0], cy: GY, r: lerp(GR, 1340, E.inout(cl((t - 2.7 + 1 / FPS) / 0.3))) };
        return;
      }
      s += planeta(id, GX[i], GY + bob, GR * k);
    });
    if (cober) s += planeta('cinza', cober.cx, cober.cy, cober.r, fAlfa(cober.r));
    return { s, cobertas: [cober] };
  }

  // ---------- fichas dos planetas ----------
  const FICHAS = {
    cinza: { tipo: 'Lua rochosa', de: { cx: 210, cy: GY, r: 1340 }, prox: 'hydra',
      linhas: [{ rot: 'GRAVIDADE', ic: 'seta', v: 0.3, d: 1, u: 'g' }, { rot: 'TEMPERATURA', ic: 'termo', v: -40, d: 0, u: '°C' },
        { rot: 'AR NO TRAJE', ic: 'tanque', v: 60, d: 0, u: 's' }],
      frase: ['Vermes caçam', 'pelo seu barulho'] },
    hydra: { tipo: 'Mundo gelado', de: { cx: 540, cy: 960, r: 1120 }, prox: 'vesper',
      linhas: [{ rot: 'GRAVIDADE', ic: 'seta', v: 0.8, d: 1, u: 'g' }, { rot: 'TEMPERATURA', ic: 'termo', v: -55, d: 0, u: '°C' },
        { rot: 'AR NO TRAJE', ic: 'tanque', v: 100, d: 0, u: 's', pre: 'cerca de' }],
      frase: ['Nevasca e naves', 'caídas no gelo'] },
    vesper: { tipo: 'Selva alienígena', de: { cx: 540, cy: 960, r: 1120 }, prox: null,
      linhas: [{ rot: 'GRAVIDADE', ic: 'seta', v: 1.0, d: 1, u: 'g' }, { rot: 'TEMPERATURA', ic: 'termo', v: 24, d: 0, u: '°C' },
        { rot: 'AR', ic: 'folha', palavra: 'respirável', icor: TUR }],
      frase: ['Tempestade de esporos', 'entope o filtro'] },
  };
  const PC = { cx: 540, cy: 535, r: 110 }; // círculo do planeta na ficha
  const CHAO = 662;
  const LY = [735, 950, 1165];

  function chao(t, cor) {
    const e = E.cubic((t - 0.4) / 0.3);
    if (e <= 0) return '';
    return `<path d="M${540 - 420 * e},${CHAO} H${540 + 420 * e}" stroke="${cor}" stroke-width="6" stroke-linecap="round"/>`;
  }

  function motivoCinza(t) {
    let s = chao(t, CIN);
    const id = 'ond' + uid++;
    s += `<clipPath id="${id}"><rect x="90" y="${CHAO + 3}" width="900" height="58"/></clipPath><g clip-path="url(#${id})" fill="none" stroke="${CIN}" stroke-width="6">`;
    for (const p of [0.9, 2.1, 3.3]) for (const o of [0, 0.14, 0.28]) {
      const a = t - p - o;
      if (a < 0 || a >= 1.3) continue;
      const q = a / 1.3, e = E.cubic(q), rx = 30 + 400 * e, ry = 8 + 50 * e;
      s += `<path d="M${540 - rx},${CHAO} A${rx},${ry} 0 0 0 ${540 + rx},${CHAO}" opacity="${(1 - q).toFixed(3)}"/>`;
    }
    return s + '</g>';
  }

  const CASCOS = [
    '130,0 150,-40 230,-62 330,-70 350,-55 338,-38 362,-28 346,-12 372,0',
    '700,0 735,-30 770,-96 800,-99 790,-50 830,0',
    '852,0 870,-28 905,-36 925,-20 945,-30 962,0',
  ];
  function neve(t) {
    let s = `<g fill="${TXT}" stroke="${TXT}" stroke-width="4" stroke-linecap="round" opacity="0.4">`;
    for (let i = 0; i < 80; i++) {
      const vy = 90 + rnd(i + 0.3) * 120, vx = -30 - rnd(i + 0.7) * 40;
      const y = ((rnd(i + 0.5) * 2000 + vy * t) % 2000) - 40;
      const x = ((rnd(i) * 1200 + vx * t) % 1200 + 1200) % 1200 - 60;
      if (i % 3 === 0) s += `<path d="M${x},${y} l${vx * 0.12},${vy * 0.12}" fill="none"/>`;
      else s += `<circle cx="${x}" cy="${y}" r="${(3 + rnd(i + 0.9) * 3).toFixed(1)}" stroke="none"/>`;
    }
    return s + '</g>';
  }
  function motivoHydra(t) {
    let s = chao(t, HYD);
    const id = 'csc' + uid++;
    s += `<clipPath id="${id}"><rect x="0" y="0" width="1080" height="${CHAO}"/></clipPath><g clip-path="url(#${id})" fill="#4C86A6">`;
    CASCOS.forEach((pts, i) => {
      const e = E.cubic((t - 0.45 - i * 4 / FPS) / 0.4);
      if (e <= 0) return;
      s += `<polygon points="${pts}" transform="translate(0 ${CHAO + 110 * (1 - e)})"/>`;
    });
    return s + '</g>';
  }

  const FRUTOS = [[175, 455], [290, 590], [165, 650], [395, 678], [905, 445], [795, 585], [915, 650], [690, 680]];
  function esporos(t) {
    let s = `<g fill="${ESP}" opacity="0.75">`;
    for (let i = 0; i < 46; i++) {
      const vx = 70 + rnd(i + 0.2) * 80, vy = -18 + rnd(i + 0.4) * 36;
      const x = ((rnd(i) * 1240 + vx * t) % 1240) - 80;
      const y = ((rnd(i + 0.6) * 1920 + vy * t + 22 * Math.sin(t * 1.7 + i)) % 1920 + 1920) % 1920;
      s += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(3 + rnd(i + 0.8) * 3).toFixed(1)}"/>`;
    }
    return s + '</g>';
  }
  function motivoVesper(t) {
    let s = '';
    FRUTOS.forEach(([x, y], i) => {
      const t0 = 0.45 + i * 2 / FPS;
      if (t < t0) return;
      const k = E.back((t - t0) / 0.3) * (1 + 0.22 * Math.sin(2 * Math.PI * (1.1 * t + rnd(i))));
      s += `<circle cx="${x}" cy="${y}" r="${(13 * k).toFixed(2)}" fill="${TUR}"/>`;
    });
    return s;
  }

  function ficha(id, t, dur) {
    const F = FICHAS[id], cor = COR[id];
    let s = '';
    if (id === 'hydra') s += neve(t);
    if (id === 'vesper') s += esporos(t);
    s += id === 'cinza' ? motivoCinza(t) : id === 'hydra' ? motivoHydra(t) : motivoVesper(t);
    halo = id !== 'cinza';

    // nome e tipo
    if (t >= 0.25) s += texto(540, 340, id.toUpperCase(), { size: 110, fill: cor, anchor: 'middle', ls: 10,
      tf: sobre(540, 300, E.back((t - 0.25) / 0.35)) });
    if (t >= 0.38) { const p = cl((t - 0.38) / 0.25);
      s += texto(540, 402 + 20 * (1 - E.cubic(p)), F.tipo, { size: 46, w: 600, fill: LAB, anchor: 'middle', op: p.toFixed(3) }); }

    // três linhas de dados
    F.linhas.forEach((L, i) => {
      const t0 = 0.5 + i * 4 / FPS;
      if (t < t0) return;
      const y0 = LY[i], u = t - t0, p = cl(u / 0.25);
      s += icone(L.ic, 150, y0 + 112, E.back(u / 0.35), L.icor || cor);
      s += texto(260 - 30 * (1 - E.cubic(p)), y0 + 34, L.rot, { size: 40, w: 700, fill: LAB, ls: 3, op: p.toFixed(3) });
      const base = y0 + 180;
      if (L.palavra) {
        s += texto(260, base - 8, L.palavra, { size: 132, fill: TUR, tf: sobre(260, base - 50, 0.6 + 0.4 * E.back(u / 0.35)), op: cl(u / 0.1).toFixed(3) });
      } else {
        const v = lerp(0, L.v, E.cubic(u / 0.7));
        const pre = L.pre ? `<tspan font-size="48" font-weight="700">${esc(L.pre)}</tspan><tspan dx="16">` : '<tspan>';
        s += texto(260, base, `${pre}${esc(num(v, L.d))}</tspan><tspan font-size="96" font-weight="700" dx="20">${esc(L.u)}</tspan>`,
          { size: 180, raw: true, op: cl(u / 0.1).toFixed(3) });
      }
    });

    // frase de perigo
    if (t >= 1.0) {
      const e = E.cubic((t - 1.0) / 0.3);
      s += `<rect x="${540 - 70 * e}" y="1392" width="${140 * e}" height="8" rx="4" fill="${cor}"/>`;
      F.frase.forEach((l, i) => {
        const t0 = 1.0 + i * 4 / FPS;
        if (t < t0) return;
        const y = 1470 + i * 72;
        s += texto(540, y, l, { size: 62, anchor: 'middle', tf: sobre(540, y - 22, E.back((t - t0) / 0.35)) });
      });
    }

    halo = false;
    // círculo do planeta: começa cobrindo a tela e encolhe até o lugar (shape morph)
    const pe = cl(t / 0.4);
    const r = lerp(F.de.r, PC.r, E.back(pe, 1.2)), cx = lerp(F.de.cx, PC.cx, E.cubic(pe)), cy = lerp(F.de.cy, PC.cy, E.cubic(pe));
    s += planeta(id, cx, cy, r, fAlfa(r));
    const cobertas = [{ cx, cy, r }];

    // saída: círculo seguinte expande do centro e cobre a tela (9 quadros)
    if (t >= dur - 0.3 - 1e-6) {
      const rr = 1120 * E.inout(cl((t - (dur - 0.3) + 1 / FPS) / 0.3));
      if (F.prox) { s += planeta(F.prox, 540, 960, rr, fAlfa(rr)); cobertas.push({ cx: 540, cy: 960, r: rr }); }
      else s += `<circle cx="540" cy="960" r="${rr}" fill="${BG}" stroke="${VES}" stroke-width="8"/>`;
    }
    return { s, cobertas };
  }

  // ---------- cena 5: fecho ----------
  function fecho(t) {
    let s = '';
    s += texto(80, 680, 'GRAVIDADE', { size: 40, w: 700, fill: LAB, ls: 3, op: cl(t / 0.2).toFixed(3) });
    [['cinza', 0.3], ['hydra', 0.8], ['vesper', 1.0]].forEach(([id, g], i) => {
      const t0 = i * 4 / FPS, y = 720 + i * 110, e = E.cubic((t - t0) / 0.6);
      s += texto(80, y + 52, id.toUpperCase(), { size: 44, fill: COR[id], ls: 2, op: cl((t - t0) / 0.15).toFixed(3) });
      if (e > 0) {
        const w = 500 * g * e;
        s += `<rect x="300" y="${y}" width="${w.toFixed(1)}" height="70" rx="10" fill="${COR[id]}"/>`;
        s += texto(300 + w + 22, y + 54, `${num(g * e, 1)} g`, { size: 52 });
      }
    });
    if (t >= 0.4) s += texto(540, 470, 'DERIVA', { size: 190, anchor: 'middle', ls: 14, tf: sobre(540, 400, E.back((t - 0.4) / 0.4)) });
    if (t >= 0.6) { const p = cl((t - 0.6) / 0.25);
      s += texto(540, 560 + 20 * (1 - E.cubic(p)), 'Co-op até 4', { size: 56, w: 700, anchor: 'middle', op: p.toFixed(3) }); }
    ['cinza', 'hydra', 'vesper'].forEach((id, i) => {
      const t0 = 0.5 + i * 4 / FPS;
      if (t >= t0) s += planeta(id, 360 + i * 180, 1135, 55 * E.back((t - t0) / 0.35));
    });
    if (t >= 0.5) s += texto(540, 1320, 'Qual você escolhe?', { size: 84, anchor: 'middle', tf: sobre(540, 1290, E.back((t - 0.5) / 0.35)) });
    if (t >= 0.8) {
      const k = E.back((t - 0.8) / 0.35);
      s += `<g transform="${sobre(540, 1440, k)}"><rect x="280" y="1385" width="520" height="110" rx="55" fill="${TUR}"/>`
        + texto(540, 1462, 'Siga o perfil', { size: 60, fill: BG, anchor: 'middle' }) + '</g>';
    }
    return { s, cobertas: [] };
  }

  window.CENAS = CENAS;
  window.desenhar = (q) => {
    uid = 0;
    const c = CENAS.find((x) => q >= x.q0 && q < x.q0 + x.n) || CENAS[CENAS.length - 1];
    const t = (q - c.q0) / FPS, dur = c.n / FPS;
    const r = c.id === 's1' ? gancho(t) : c.id === 's2' ? ficha('cinza', t, dur) : c.id === 's3' ? ficha('hydra', t, dur)
      : c.id === 's4' ? ficha('vesper', t, dur) : fecho(t);
    document.getElementById('v').innerHTML = `<rect width="1080" height="1920" fill="${BG}"/>${r.s}${rodape(r.cobertas)}`;
  };
})();
