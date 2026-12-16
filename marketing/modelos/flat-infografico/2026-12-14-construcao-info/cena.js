// Vídeo 2026-12-14 · construcao-info · "Sua energia chega suja."
// Skill de motion: motion-flat-infografico. Só animação: texto, formas, ícones, fios e contadores (sem capturas do jogo).
// Roda no navegador: window.desenhar(q) desenha o quadro global q (30 fps) no <svg id="v">.
// O diagrama nunca muda de lugar; tudo é função do tempo global t, com easing explícito.
(() => {
  const FPS = 30;
  const BG = '#0B0E17', PL = '#161B27', TXT = '#F2F2F2', LAB = '#8A93A6';
  const SUJA = '#FF9A1A', LIMPA = '#18C8FF', SEM = '#FF3B5C', TUR = '#3FE0C5';

  // um mp4 por cena (as transições ficam dentro do arquivo)
  const CENAS = [
    { id: 's1', q0: 0, n: 90 },    // 0–3 s      gancho
    { id: 's2', q0: 90, n: 120 },  // 3–7 s      geradores
    { id: 's3', q0: 210, n: 105 }, // 7–10,5 s   cápsula
    { id: 's4', q0: 315, n: 51 },  // 10,5–12,2 s o erro
    { id: 's5', q0: 366, n: 54 },  // 12,2–14 s  o conserto
    { id: 's6', q0: 420, n: 90 },  // 14–17 s    tanque
    { id: 's7', q0: 510, n: 90 },  // 17–20 s    fecho
  ];

  const cl = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
  const lerp = (a, b, p) => a + (b - a) * p;
  const E = {
    back: (x, c = 1.4) => { x = cl(x); return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2); },
    cubic: (x) => { x = cl(x); return 1 - Math.pow(1 - x, 3); },
    inout: (x) => { x = cl(x); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; },
  };
  // chaves [t, valor]: segura o valor e passa ao seguinte com easeInOutCubic
  const kf = (t, ks) => {
    if (t <= ks[0][0]) return ks[0][1];
    for (let i = 0; i < ks.length - 1; i++) {
      const [a, va] = ks[i], [b, vb] = ks[i + 1];
      if (t <= b) return lerp(va, vb, E.inout((t - a) / (b - a)));
    }
    return ks[ks.length - 1][1];
  };
  const rnd = (i) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
  const num = (v, d) => { // formato brasileiro, menos tipográfico
    const s = Math.abs(v).toFixed(d).replace('.', ',');
    return (v < 0 && Number(s.replace(',', '.')) !== 0 ? '−' : '') + s;
  };
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const at = (o) => Object.entries(o).filter(([, v]) => v !== undefined && v !== null).map(([k, v]) => `${k}="${v}"`).join(' ');
  const sobre = (px, py, k) => `translate(${px} ${py}) scale(${k}) translate(${-px} ${-py})`;
  let uid = 0;

  function texto(x, y, s, o = {}) {
    return `<text ${at({ x, y, 'font-size': o.size || 42, 'font-weight': o.w || 800, fill: o.fill || TXT,
      'text-anchor': o.anchor || 'start', 'letter-spacing': o.ls, opacity: o.op, transform: o.tf })}>${o.raw ? s : esc(s)}</text>`;
  }
  // "2" subscrito desenhado na mesma fonte (Montserrat latin não tem o caractere ₂), nunca abaixo de 36 px
  const sub2 = (dy = 10) => `<tspan font-size="36" dy="${dy}">2</tspan>`;

  // ---------- fios: trilho a 35% + traços 24/18 correndo a 240 px/s, revelados até "prog" ----------
  const medidas = {};
  function comp(d) {
    if (medidas[d] == null) {
      const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      p.setAttribute('d', d); document.getElementById('medir').appendChild(p);
      medidas[d] = p.getTotalLength(); p.remove();
    }
    return medidas[d];
  }
  function fio(d, t, cor, prog, w = 14) {
    if (prog <= 0.001) return '';
    const L = comp(d), id = 'fm' + uid++;
    const corte = prog >= 0.999 ? '' : `stroke-dasharray="${(L * prog).toFixed(1)} ${(L * 2 + 40).toFixed(1)}"`;
    return `<mask id="${id}" maskUnits="userSpaceOnUse" x="0" y="0" width="1080" height="1920">`
      + `<path d="${d}" fill="none" stroke="#fff" stroke-width="${w + 2}" stroke-linecap="round" stroke-linejoin="round" ${corte}/></mask>`
      + `<g mask="url(#${id})" fill="none" stroke="${cor}" stroke-width="${w.toFixed(2)}" stroke-linejoin="round">`
      + `<path d="${d}" stroke-linecap="round" stroke-opacity="0.35"/>`
      + `<path d="${d}" stroke-dasharray="24 18" stroke-dashoffset="${(-240 * t).toFixed(1)}"/></g>`;
  }
  const P_PAINEL = 'M180,700 V760 A30,30 0 0 0 210,790 H300';
  const P_GER = 'M420,700 V760 A30,30 0 0 1 390,790 H300';
  const P_TRONCO = 'M300,790 V895';
  const P_AZUL = 'M300,1125 V1270';
  const P_ACC = 'M165,1010 H220';
  const P_ERRO = 'M460,700 V1340 A40,40 0 0 1 420,1380 H410';

  // ---------- ícones: placa #161B27, traço 6 px #8A93A6 ----------
  const TR = `stroke-width="6" stroke-linecap="round" stroke-linejoin="round"`;
  const pop = (t, t0, d = 0.4) => (t < t0 ? 0 : E.back((t - t0) / d));
  const grupo = (cx, cy, k, op, s) => (k <= 0.001 ? '' : `<g transform="${sobre(cx, cy, k)}" opacity="${op.toFixed(3)}">${s}</g>`);

  function painel() {
    return `<rect x="100" y="590" width="160" height="110" rx="10" fill="${PL}" stroke="${LAB}" ${TR}/>`
      + `<path d="M153.3,590 V700 M206.7,590 V700 M100,645 H260" fill="none" stroke="${LAB}" ${TR}/>`;
  }
  function gerador(t) {
    const f = 1 + 0.07 * Math.sin(2 * Math.PI * 3.1 * t) + 0.04 * Math.sin(2 * Math.PI * 7.3 * t);
    return `<rect x="345" y="580" width="150" height="120" rx="16" fill="${PL}" stroke="${LAB}" ${TR}/>`
      + `<g transform="translate(405 676) scale(1 ${f.toFixed(3)}) translate(0 -24)">`
      + `<path d="M0,-40 C18,-18 26,-2 22,12 C18,28 8,34 0,34 C-8,34 -18,28 -22,12 C-26,-2 -10,-14 0,-40 Z" fill="${SUJA}"/>`
      + `<path d="M0,-6 C8,4 11,12 9,20 C7,27 3,30 0,30 C-3,30 -7,27 -9,20 C-11,12 -5,6 0,-6 Z" fill="${PL}"/></g>`
      + `<rect x="432" y="556" width="84" height="56" rx="10" fill="${PL}" stroke="${LAB}" ${TR}/>`
      + texto(445, 600, `H${sub2(4)}`, { size: 44, raw: true });
  }
  function capsula(barras) {
    let s = `<rect x="220" y="895" width="160" height="230" rx="80" fill="${PL}" stroke="${LAB}" ${TR}/>`;
    for (let i = 0; i < 6; i++) {
      const acesa = cl(barras(i));
      const y = 1080 - i * 24;
      s += `<rect x="265" y="${y}" width="70" height="16" rx="4" fill="${LAB}" opacity="0.25"/>`;
      if (acesa > 0) s += `<rect x="${300 - 35 * acesa}" y="${y}" width="${(70 * acesa).toFixed(1)}" height="16" rx="4" fill="${LIMPA}"/>`;
    }
    return s;
  }
  function acumulador() {
    return `<rect x="102" y="931" width="36" height="16" rx="4" fill="${LAB}"/>`
      + `<rect x="75" y="945" width="90" height="130" rx="14" fill="${PL}" stroke="${LAB}" ${TR}/>`
      + [0, 1, 2].map((i) => `<rect x="95" y="${1040 - i * 32}" width="50" height="18" rx="4" fill="${LIMPA}"/>`).join('');
  }
  function tanque(t, aceso) {
    const cor = aceso ? LIMPA : LAB;
    let s = `<rect x="190" y="1270" width="220" height="220" rx="18" fill="${PL}" stroke="${cor}" ${TR}/>`
      + `<path d="M196,1308 H404" stroke="${cor}" ${TR} fill="none"/>`;
    [245, 300, 355].forEach((x, i) => {
      const b = aceso ? 9 * Math.sin(2 * Math.PI * (0.5 * t + i * 0.33)) : 0;
      s += `<path d="M${x},1482 C${x - 18},1452 ${x + 18 + b * 0.5},1422 ${x + b * 0.6},1394 C${x - 14 + b},1374 ${x + 10 + b},1360 ${x + b},1346" fill="none" stroke="${cor}" ${TR}/>`;
    });
    if (aceso && t >= 14) { // bolhas subindo
      for (let i = 0; i < 3; i++) {
        const per = 1.4, u = ((t - 14 + i * per / 3) % per) / per;
        const y = lerp(1468, 1322, u), x = [272, 328, 382][i] + 5 * Math.sin(2 * Math.PI * (u * 1.5 + i));
        const r = 7 + 4 * u, op = cl(u / 0.15) * cl((1 - u) / 0.15) * cl((t - 14) / 0.2);
        s += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r.toFixed(1)}" fill="none" stroke="${TXT}" stroke-width="5" opacity="${op.toFixed(3)}"/>`;
      }
    }
    return s;
  }
  function gotaEO2(t) { // gota de água entrando, "O₂" saindo
    if (t < 14.3) return '';
    let s = '';
    const per = 1.6, u = ((t - 14.3) % per) / per;
    const x = lerp(96, 176, E.inout(u)), op = cl(u / 0.15) * cl((1 - u) / 0.2);
    s += `<g transform="translate(${x.toFixed(1)} 1392)" opacity="${op.toFixed(3)}"><path d="M0,-28 C12,-10 18,0 18,8 A18,18 0 0 1 -18,8 C-18,0 -12,-10 0,-28 Z" fill="${TXT}"/></g>`;
    if (t >= 14.7) {
      const v = ((t - 14.7) % per) / per, oy = lerp(1300, 1206, E.cubic(v)), oo = cl(v / 0.15) * cl((1 - v) / 0.3);
      s += texto(424, oy, `O${sub2(8)}`, { size: 48, raw: true, op: oo.toFixed(3) });
    }
    return s;
  }

  // ---------- coluna da direita: rótulo + número (contador de 1 s, easeOutCubic) ----------
  const CX = 530, NS = 118;
  function rotulo(t, t0, y, s, op, o = {}) {
    if (t < t0) return '';
    const p = cl((t - t0) / 0.25);
    return texto(CX - 24 * (1 - E.cubic(p)), y, s, { size: o.size || 42, w: o.w || 700, fill: o.fill || LAB, op: (p * op).toFixed(3), raw: o.raw });
  }
  function numero(t, t0, y, v, d, pre, unid, cor, op) {
    if (t < t0) return '';
    const x = lerp(0, v, E.cubic((t - t0) / 1.0));
    const k = 0.85 + 0.15 * E.back((t - t0) / 0.35);
    const u = unid ? `<tspan font-size="${Math.round(NS * 0.6)}" font-weight="800">${esc(unid)}</tspan>` : '';
    return texto(CX, y, `${esc(pre + num(x, d))}${u}`, { size: NS, fill: cor, raw: true,
      op: (cl((t - t0) / 0.12) * op).toFixed(3), tf: sobre(CX, y - 40, k) });
  }

  // ---------- títulos: sobem com máscara (0,35 s, easeOutCubic), saem em 5 quadros ----------
  const TITULOS = [
    { t0: 0, t1: 3, l: [[['Sua energia']], [['chega '], ['suja.', SUJA]]], d: 0.25, cas: 2 },
    { t0: 3, t1: 7, l: [[['Geradores mandam']], [['energia '], ['suja', SUJA]]] },
    { t0: 7, t1: 10.5, l: [[['A cápsula '], ['limpa', LIMPA]], [['e guarda']]] },
    { t0: 10.5, t1: 12.2, l: [[['Ligou direto no']], [['gerador? Nada.']]] },
    { t0: 12.2, t1: 14, l: [[['O fio certo passa']], [['pela cápsula']]] },
    { t0: 14, t1: 99, l: [[['Energia '], ['limpa', LIMPA]], [['liga o tanque']]] },
  ];
  function titulos(t) {
    const id = 'tm' + uid++;
    let s = `<clipPath id="${id}"><rect x="0" y="250" width="1080" height="212"/></clipPath><g clip-path="url(#${id})">`;
    for (const T of TITULOS) {
      if (t < T.t0 || t >= T.t1) continue;
      const sai = cl((t - (T.t1 - 5 / FPS)) / (5 / FPS));
      T.l.forEach((linha, i) => {
        const a = T.t0 + i * (T.cas ?? 4) / FPS;
        if (t < a) return;
        const y = 336 + i * 96;
        const dy = 110 * (1 - E.cubic((t - a) / (T.d ?? 0.35))) - 60 * E.inout(sai);
        const spans = linha.map(([w, c]) => `<tspan fill="${c || TXT}">${esc(w)}</tspan>`).join('');
        s += `<g class="fit" data-max="940" data-x="540" data-y="${y - 30}"><text x="540" y="${(y + dy).toFixed(1)}" font-size="88" font-weight="800" text-anchor="middle" opacity="${(1 - sai).toFixed(3)}" xml:space="preserve">${spans}</text></g>`;
      });
    }
    return s + '</g>';
  }

  // ---------- diagrama ----------
  function diagrama(t) {
    let s = '';
    const opGen = kf(t, [[7, 1], [7.25, 0.35], [10.5, 0.35], [10.75, 1]]);
    const opCap = kf(t, [[7, 0.35], [7.25, 1], [10.5, 1], [10.75, 0.35], [12.2, 0.35], [12.45, 1]]);
    const opTan = kf(t, [[10.5, 0.35], [10.75, 1]]);
    const opNGen = kf(t, [[7, 1], [7.25, 0.6], [14, 0.6], [14.25, 1]]);
    const opNCap = kf(t, [[11.3, 1], [11.55, 0.6], [14, 0.6], [14.25, 1]]);

    // largura do fio laranja: 2 pulsos no gancho (14 → 18 px) e 1 no conserto
    let w = 14;
    for (const p of [0.9, 1.6, 12.5]) if (t >= p && t < p + 0.35) w += 4 * Math.sin(Math.PI * (t - p) / 0.35);

    // fios (por baixo dos ícones)
    const pr = E.inout(t / 0.3 - 0.33), tr = E.inout((t - 0.35) / 0.25);
    s += fio(P_PAINEL, t, SUJA, pr, w) + fio(P_GER, t, SUJA, pr, w) + fio(P_TRONCO, t, SUJA, tr, w);
    // azul: sai da cápsula aos 7,2 s, some no erro (10,5 s) e volta no conserto (12,75 s)
    const az = t < 10.5 ? E.inout((t - 7.2) / 0.6) : t < 12.75 ? 1 - E.inout((t - 10.5) / 0.3) : E.inout((t - 12.75) / 0.5);
    s += fio(P_AZUL, t, LIMPA, az);
    // o erro: direto do gerador ao tanque, contornando a cápsula; continua laranja; apaga ao contrário
    const er = t < 12.2 ? E.inout((t - 10.75) / 0.5) : 1 - E.inout((t - 12.2) / 0.4);
    s += fio(P_ERRO, t, SUJA, er);
    if (t >= 8.8) s += `<g opacity="${opCap.toFixed(3)}">${fio(P_ACC, t, LIMPA, E.inout((t - 8.8) / 0.3), 12)}</g>`;

    // ícones
    const re = t >= 3 && t < 3.5 ? 1 + 0.06 * Math.sin(Math.PI * (t - 3) / 0.5) : 1; // destaque ao virar a cena
    s += grupo(180, 645, pop(t, 0) * re, opGen, painel());
    s += grupo(420, 640, pop(t, 4 / FPS) * re, opGen, gerador(t));
    // medidor: 2 barras desde o início (a cápsula nunca aparece vazia); enche barra a barra a partir de 7,3 s
    const barras = (i) => (i < 2 ? 1 : E.cubic((t - (7.3 + (i - 2) * 0.3)) / 0.15));
    const rc = t >= 7 && t < 7.5 ? 1 + 0.06 * Math.sin(Math.PI * (t - 7) / 0.5) : 1;
    s += grupo(300, 1010, pop(t, 8 / FPS) * rc, opCap, capsula(barras));
    if (t >= 8.8) s += grupo(120, 1010, pop(t, 8.8), opCap, acumulador());
    const aceso = t >= 13.2;
    const kt = aceso ? 1 + 0.08 * Math.sin(Math.PI * cl((t - 13.2) / 0.35)) : 1;
    s += grupo(300, 1380, pop(t, 12 / FPS) * kt, opTan, tanque(t, aceso));
    s += gotaEO2(t);

    // X vermelho e etiqueta "sem energia" (só no erro)
    if (t >= 11.25 && t < 12.4) {
      const k = t < 12.2 ? E.back((t - 11.25) / (8 / FPS), 1.6) : 1 - E.inout((t - 12.2) / (5 / FPS));
      s += `<g transform="${sobre(300, 1380, k)}"><path d="M240,1320 L360,1440 M360,1320 L240,1440" stroke="${SEM}" stroke-width="26" stroke-linecap="round" fill="none"/></g>`;
    }
    if (t >= 11.35 && t < 12.4) {
      const p = t < 12.2 ? E.cubic((t - 11.35) / 0.3) : 1 - E.inout((t - 12.2) / (5 / FPS));
      s += `<g opacity="${p.toFixed(3)}" transform="translate(${(-24 * (1 - p)).toFixed(1)} 0)">`
        + `<rect x="${CX}" y="1340" width="330" height="88" rx="44" fill="none" stroke="${SEM}" stroke-width="6"/>`
        + texto(CX + 165, 1400, 'sem energia', { size: 46, fill: SEM, anchor: 'middle' }) + '</g>';
    }

    // números e rótulos à direita (x 530–1010)
    s += rotulo(t, 3.2, 505, 'Painel solar', opNGen);
    s += numero(t, 3.2, 625, 1.5, 1, '+', '/s', SUJA, opNGen);
    s += rotulo(t, 3.8, 702, 'Gerador', opNGen);
    s += numero(t, 3.8, 822, 5, 0, '+', '/s', SUJA, opNGen);
    s += rotulo(t, 3.8 + 4 / FPS, 872, 'queima hidrogênio', opNGen, { size: 40, w: 600 });
    s += rotulo(t, 7.4, 950, 'Cápsula guarda', opNCap);
    s += numero(t, 7.4, 1070, 60, 0, '', '', LIMPA, opNCap);
    s += rotulo(t, 8.8, 1150, 'Cada acumulador', opNCap);
    s += numero(t, 8.8, 1270, 150, 0, '+', '', LIMPA, opNCap);
    s += rotulo(t, 14.1, 1358, 'Tanque de algas', 1);
    s += numero(t, 14.2, 1478, -0.5, 1, '', '/s', TXT, 1);
    s += rotulo(t, 14.6, 1534, `usa água · gera O${sub2(8)}`, 1, { size: 42, w: 600, raw: true });
    return s;
  }

  // ---------- fecho: círculo azul da cápsula (9 quadros), círculo escuro 4 quadros depois ----------
  const R = 1320;
  function fecho(t) {
    let s = '';
    const ra = R * E.inout((t - 17) / 0.3), re = R * E.inout((t - 17 - 4 / FPS) / 0.3);
    if (ra > 0.5) s += `<circle cx="300" cy="1010" r="${ra.toFixed(1)}" fill="${LIMPA}"/>`;
    if (re > 0.5) s += `<circle cx="300" cy="1010" r="${re.toFixed(1)}" fill="${BG}"/>`;
    if (t < 17.25) return s;
    const id = 'fc' + uid++;
    s += `<clipPath id="${id}"><circle cx="300" cy="1010" r="${re.toFixed(1)}"/></clipPath><g clip-path="url(#${id})">`;
    // DERIVA em pop 1,2 → 1,0
    const pd = cl((t - 17.25) / 0.4);
    s += texto(540, 800, 'DERIVA', { size: 200, fill: TUR, anchor: 'middle', ls: 16,
      tf: sobre(540, 730, lerp(1.2, 1, E.back(pd))), op: cl((t - 17.25) / 0.1).toFixed(3) });
    // linhas sobem com máscara, em cascata
    const linhas = [
      { t0: 17.33, y: 900, s: 'Co-op até 4', size: 60, w: 700, fill: LAB },
      { t0: 17.4, y: 1150, s: 'Salve para montar sua base.', size: 60, w: 800, fill: TXT },
      { t0: 17.6, y: 1250, s: 'Siga o perfil.', size: 60, w: 700, fill: TXT },
    ];
    for (const L of linhas) {
      if (t < L.t0) continue;
      const m = 'fl' + uid++, dy = 90 * (1 - E.cubic((t - L.t0) / 0.35));
      s += `<clipPath id="${m}"><rect x="0" y="${L.y - 72}" width="1080" height="96"/></clipPath>`
        + `<g clip-path="url(#${m})"><g class="fit" data-max="940" data-x="540" data-y="${L.y - 20}">`
        + texto(540, (L.y + dy).toFixed(1), L.s, { size: L.size, w: L.w, fill: L.fill, anchor: 'middle' }) + '</g></g>';
    }
    // traço azul sob o CTA (se desenha)
    const tr = E.inout((t - 17.75) / 0.5);
    if (tr > 0) s += `<rect x="${540 - 160 * tr}" y="1288" width="${320 * tr}" height="8" rx="4" fill="${LIMPA}"/>`;
    return s + '</g>';
  }

  function ajustar() { // reduz o que passar da largura máxima (só textos fixos)
    for (const g of document.querySelectorAll('#v g.fit')) {
      const w = g.getBBox().width, max = Number(g.dataset.max);
      if (w > max) g.setAttribute('transform', sobre(Number(g.dataset.x), Number(g.dataset.y), max / w));
    }
  }

  window.CENAS = CENAS;
  window.desenhar = (q) => {
    uid = 0;
    const t = q / FPS;
    let s = `<rect width="1080" height="1920" fill="${BG}"/>`;
    if (t < 17.5) s += titulos(t) + diagrama(t);
    s += fecho(t);
    document.getElementById('v').innerHTML = s;
    ajustar();
  };
})();
