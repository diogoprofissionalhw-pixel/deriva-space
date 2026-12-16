// Vídeo 2026-12-16 · planetas-colagem · "Três mundos, três regras."
// Skill de motion: motion-colagem-papel (caderno de campo: capturas reais com borda, fita e sombra,
// tiras de papel, carimbos, letras recortadas, rabiscos; stop-motion a 12 desenhos/s; rasgo e folha kraft).
// Tipo de vídeo: com cenas do jogo (capturas de marketing/cenas/2026-12-16-planetas-colagem/).
// Uso (pela raiz do projeto):
//   node marketing/scripts/montar-video.mjs 2026-12-16-planetas-colagem --previa 0.9,10,12,26.5
//   node marketing/scripts/montar-video.mjs 2026-12-16-planetas-colagem
// Cada desenho é pintado em canvas no Chrome (cena.js) em função do índice do desenho, com semente fixa.
// Saída a 30 fps: cada desenho fica 2 ou 3 quadros (a entrega pede 30 fps). Um mp4 por cena
// (libx264 veryfast CRF 18, yuv420p), concat -c copy, áudio sintetizado com -c:v copy.
// Fontes OFL (pacotes @fontsource) em marketing/trabalho/colagem-fontes/. Temporários em marketing/trabalho/colagem-render/.
import { chromium } from 'playwright';
import fs from 'fs'; import path from 'path'; import { spawnSync } from 'child_process';
import { fileURLToPath } from 'url';
import { acharFfmpeg } from '../../scripts/ffmpeg.mjs';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const MKT = path.resolve(AQUI, '../..');
const CENAS = path.join(MKT, 'cenas/2026-12-16-planetas-colagem');
const TMP = path.join(MKT, 'trabalho/colagem-render');
const FONTES = path.join(MKT, 'trabalho/colagem-fontes');
const SAIDA = path.join(MKT, 'videos/2026-12-16-planetas-colagem.mp4');
const W = 1080, H = 1920, DPS = 12, FPS = 30, DUR = 28, TOTAL_D = DUR * DPS;
// cenas (em desenhos): gancho, chegada, Cinza, Hydra, Vesper, fecho. Os cortes caem no meio das transições,
// que ficam dentro dos arquivos porque cada quadro é desenhado pelo tempo global.
const CORTES = [0, 36, 66, 144, 222, 300, 336];
const NOMES = ['gancho', 'chegada', 'cinza', 'hydra', 'vesper', 'fecho'];
const FOTOS = ['P1', 'C1', 'C2', 'C3', 'H1', 'H2', 'H3', 'V1', 'V2', 'V3'];
const FONTE_ARQ = {
  alfa: 'alfa/package/files/alfa-slab-one-latin-400-normal.woff2',
  archivo: 'archivo/package/files/archivo-black-latin-400-normal.woff2',
  cp400: 'courier/package/files/courier-prime-latin-400-normal.woff2',
  cp700: 'courier/package/files/courier-prime-latin-700-normal.woff2',
};

function rodar(ff, args) {
  const r = spawnSync(ff, ['-y', '-v', 'error', ...args], { encoding: 'utf8', maxBuffer: 1 << 26 });
  if (r.status !== 0) throw new Error(`ffmpeg falhou: ${(r.stderr || String(r.error)).slice(-1200)}`);
}

// ---------- áudio: sons de papel sintetizados aqui (sem amostras nem trilha de terceiros) ----------
function sintetizar(eventos, arquivo) {
  const SR = 48000, N = SR * DUR, L = new Float32Array(N), R = new Float32Array(N);
  let semente = 7;
  const ruido = () => { semente = (semente * 1664525 + 1013904223) >>> 0; return semente / 2147483648 - 1; };
  const coef = (fc) => 1 - Math.exp(-2 * Math.PI * fc / SR);
  const soma = (t0, dur, pan, fn) => { // fn(u) devolve a amostra no tempo u desde t0
    const i0 = Math.round(t0 * SR), n = Math.round(dur * SR);
    for (let i = 0; i < n && i0 + i < N; i++) { if (i0 + i < 0) continue; const v = fn(i / SR); L[i0 + i] += v * (1 - pan); R[i0 + i] += v * (1 + pan); }
  };
  // ruído filtrado (passa-banda simples com dois polos) e envelope
  const chiado = (t0, dur, lo, hi, amp, env, pan = 0) => {
    let a = 0, b = 0; const ka = coef(hi), kb = coef(lo);
    soma(t0, dur, pan, (u) => { const x = ruido(); a += ka * (x - a); b += kb * (a - b); return (a - b) * amp * env(u / dur); });
  };
  const baque = (t0, f, dec, amp, pan = 0) => soma(t0, dec * 6, pan, (u) => amp * Math.min(1, u / 0.002) * Math.exp(-u / dec) * Math.sin(2 * Math.PI * f * u * (1 - 0.25 * Math.min(1, u / (dec * 3)))));
  const sino = (x) => Math.sin(Math.PI * Math.min(1, Math.max(0, x)));
  for (const { t, tipo } of eventos) {
    const pan = ((Math.round(t * 37) % 5) - 2) * 0.08;
    if (tipo === 'folha') { chiado(t, 0.42, 900, 6000, 0.5, (x) => sino(x) * (0.6 + 0.4 * Math.sin(x * 40)), -0.2); baque(t + 0.36, 120, 0.03, 0.12); }
    if (tipo === 'toc') { baque(t, 150, 0.028, 0.32, pan); chiado(t, 0.05, 1500, 7000, 0.35, (x) => Math.exp(-x * 6), pan); }
    if (tipo === 'tocLeve') { baque(t, 170, 0.022, 0.16, pan); chiado(t, 0.04, 1500, 7000, 0.16, (x) => Math.exp(-x * 6), pan); }
    if (tipo === 'desliza') chiado(t, 0.36, 700, 4200, 0.22, (x) => Math.pow(sino(x), 1.5) * (1 - 0.5 * x), pan);
    if (tipo === 'clique') for (let k = 0; k < 3; k++) {
      const tk = t + k * (0.055 + 0.012 * k);
      chiado(tk, 0.018, 2500, 9000, 0.4, (x) => Math.exp(-x * 5), pan);
      baque(tk, 2100 + 180 * k, 0.006, 0.05, pan);
    }
    if (tipo === 'carimbo') { baque(t, 95, 0.05, 0.5, 0); chiado(t, 0.08, 400, 3000, 0.4, (x) => Math.exp(-x * 5)); }
    if (tipo === 'rasgo') {
      let crack = 0;
      chiado(t, 0.55, 1200, 7000, 0.75, (x) => { if (Math.random() < 0.02) crack = 1; crack *= 0.9; return sino(x * 0.9 + 0.05) * (0.45 + 0.55 * crack); }, 0.1);
    }
    if (tipo === 'kraft') chiado(t, 0.4, 300, 2500, 0.4, (x) => sino(x), -0.1);
  }
  let pico = 0; for (let i = 0; i < N; i++) pico = Math.max(pico, Math.abs(L[i]), Math.abs(R[i]));
  const g = 0.5 / (pico || 1); // volume baixo: pico em ~-6 dBFS
  const buf = Buffer.alloc(44 + N * 4);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + N * 4, 4); buf.write('WAVE', 8); buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(2, 22); buf.writeUInt32LE(SR, 24);
  buf.writeUInt32LE(SR * 4, 28); buf.writeUInt16LE(4, 32); buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(N * 4, 40);
  for (let i = 0; i < N; i++) {
    const f = Math.min(1, i / (SR * 0.01), (N - i) / (SR * 0.3));
    buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, L[i] * g * f)) * 32767), 44 + i * 4);
    buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, R[i] * g * f)) * 32767), 46 + i * 4);
  }
  fs.writeFileSync(arquivo, buf);
}

function html() {
  const face = (fam, arq, peso = 400) => `@font-face{font-family:${fam};font-weight:${peso};src:url(/fontes/${arq}) format('woff2')}`;
  return `<!doctype html><html><head><meta charset="utf-8"><style>
${face('Alfa', FONTE_ARQ.alfa)}${face('Archivo', FONTE_ARQ.archivo)}${face('CourierP', FONTE_ARQ.cp400, 400)}${face('CourierP', FONTE_ARQ.cp700, 700)}
html,body{margin:0;width:${W}px;height:${H}px;overflow:hidden;background:#EDE4D3}canvas{display:block}
</style></head><body><canvas id="c" width="${W}" height="${H}"></canvas><script src="/cena.js"></script></body></html>`;
}

const COR709 = ['-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv'];

async function principal() {
  const a = process.argv.slice(2);
  const previa = a.includes('--previa') ? a[a.indexOf('--previa') + 1].split(',').map(Number) : null;
  // 1) conferência de cenas e fontes antes de qualquer ffmpeg
  const exigidos = [...FOTOS.map((f) => path.join(CENAS, `${f}.png`)), path.join(CENAS, 'H3.mp4'), path.join(AQUI, 'cena.js'),
    ...Object.values(FONTE_ARQ).map((f) => path.join(FONTES, f))];
  const faltam = exigidos.filter((f) => !fs.existsSync(f) || fs.statSync(f).size === 0);
  if (faltam.length) { console.error(`FALTAM ARQUIVOS (capture/baixe antes de montar):\n  ${faltam.join('\n  ')}`); process.exit(2); }
  const ff = acharFfmpeg();
  fs.mkdirSync(TMP, { recursive: true });

  // 2) clipe da nevasca amostrado a 12 desenhos/s, na velocidade real (o recorte é feito no canvas)
  const dirClipe = path.join(TMP, 'H3');
  fs.rmSync(dirClipe, { recursive: true, force: true }); fs.mkdirSync(dirClipe);
  rodar(ff, ['-i', path.join(CENAS, 'H3.mp4'), '-vf', `fps=${DPS}`, '-t', '2', path.join(dirClipe, '%02d.png')]);
  const clipeH3 = fs.readdirSync(dirClipe).filter((f) => f.endsWith('.png')).sort();
  if (clipeH3.length < 12) throw new Error(`clipe H3 com só ${clipeH3.length} desenhos`);

  const browser = await chromium.launch({ channel: 'chrome' });
  let eventos = null;
  try {
    const page = await browser.newPage({ viewport: { width: W, height: H } });
    await page.route('http://colagem.local/**', async (route) => {
      const u = new URL(route.request().url()), p = decodeURIComponent(u.pathname);
      const tipo = (f) => (f.endsWith('.png') ? 'image/png' : f.endsWith('.woff2') ? 'font/woff2' : f.endsWith('.js') ? 'text/javascript' : 'text/html');
      let arq = null;
      if (p === '/' || p === '/index.html') return route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: html() });
      if (p === '/cena.js') arq = path.join(AQUI, 'cena.js');
      else if (p.startsWith('/cenas/')) arq = path.join(CENAS, path.basename(p));
      else if (p.startsWith('/clipe/')) arq = path.join(dirClipe, path.basename(p));
      else if (p.startsWith('/fontes/')) arq = path.join(FONTES, p.slice('/fontes/'.length));
      if (!arq || !fs.existsSync(arq)) return route.fulfill({ status: 404, body: 'não achado' });
      return route.fulfill({ status: 200, contentType: tipo(arq), body: fs.readFileSync(arq) });
    });
    await page.goto('http://colagem.local/index.html');
    const fontesOk = await page.evaluate(async () => {
      const amostra = 'ÁÉÍÓÚÂÊÔÃÕÇáéíóúâêôãõç°*?.,';
      await Promise.all(['60px Alfa', '60px Archivo', '400 40px CourierP', '700 40px CourierP'].map((f) => document.fonts.load(f, amostra)));
      await document.fonts.ready;
      return ['60px Alfa', '60px Archivo', '400 40px CourierP', '700 40px CourierP'].every((f) => document.fonts.check(f, 'Êçá°'));
    });
    if (!fontesOk) throw new Error('fontes (Alfa Slab One, Archivo Black, Courier Prime) não carregaram');
    const info = await page.evaluate((c) => window.iniciar({ clipeH3: c }), clipeH3);
    eventos = info.eventos;

    // 3) área segura: texto entre y=250 e y=1670 e dentro da largura
    const erros = [];
    for (const c of info.caixas) {
      if (c.top < 250 || c.bottom > 1670) erros.push(`${c.nome}: y ${Math.round(c.top)}–${Math.round(c.bottom)} fora de 250–1670`);
      if (c.left < 0 || c.right > W) erros.push(`${c.nome}: x ${Math.round(c.left)}–${Math.round(c.right)} fora da tela`);
    }
    const maisBaixa = Math.max(...info.caixas.map((c) => c.bottom));
    console.log(`área segura: texto mais baixo termina em y=${Math.round(maisBaixa)}`);
    if (erros.length) { console.error(`ÁREA SEGURA:\n  ${erros.join('\n  ')}`); process.exit(3); }

    if (previa) {
      for (const T of previa) {
        const d = Math.min(TOTAL_D - 1, Math.floor(T * DPS + 1e-6));
        await page.evaluate((x) => window.desenhar(x), d);
        const out = path.join(MKT, 'trabalho', `colagem-previa-${T}.png`);
        await page.screenshot({ path: out });
        console.log(`prévia ${T} s (desenho ${d}):`, out);
      }
      return;
    }

    // 4) um PNG por desenho
    const dirDes = path.join(TMP, 'desenhos');
    fs.rmSync(dirDes, { recursive: true, force: true }); fs.mkdirSync(dirDes);
    for (let d = 0; d < TOTAL_D; d++) {
      await page.evaluate((x) => window.desenhar(x), d);
      await page.screenshot({ path: path.join(dirDes, `${String(d).padStart(4, '0')}.png`) });
      if (d % 24 === 23) console.log(`desenhos: ${d + 1}/${TOTAL_D}`);
    }
  } finally { await browser.close(); }
  if (!eventos) return;

  // 5) uma parte por cena a 30 fps (quadro q mostra o desenho floor(q·12/30), ligação dura sem copiar), concat -c copy
  const dirDes = path.join(TMP, 'desenhos');
  const partes = [];
  for (let i = 0; i < NOMES.length; i++) {
    const q0 = CORTES[i] * FPS / DPS, q1 = CORTES[i + 1] * FPS / DPS, dir = path.join(TMP, `cena-${i}-${NOMES[i]}`);
    fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir);
    for (let q = q0; q < q1; q++) {
      const src = path.join(dirDes, `${String(Math.floor(q * DPS / FPS + 1e-9)).padStart(4, '0')}.png`), dst = path.join(dir, `${String(q - q0).padStart(4, '0')}.png`);
      try { fs.linkSync(src, dst); } catch { fs.copyFileSync(src, dst); }
    }
    const mp4 = path.join(TMP, `cena-${i}-${NOMES[i]}.mp4`);
    rodar(ff, ['-framerate', String(FPS), '-i', path.join(dir, '%04d.png'), '-frames:v', String(q1 - q0),
      '-vf', 'scale=out_color_matrix=bt709:out_range=tv:flags=lanczos,format=yuv420p', '-pix_fmt', 'yuv420p', ...COR709,
      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-profile:v', 'high', '-g', '30', '-r', String(FPS), mp4]);
    partes.push(mp4); console.log(`cena ${NOMES[i]}: ${q1 - q0} quadros`);
    fs.rmSync(dir, { recursive: true, force: true });
  }
  const lista = path.join(TMP, 'lista.txt');
  fs.writeFileSync(lista, partes.map((p) => `file '${p.replace(/\\/g, '/')}'`).join('\n'));
  const mudo = path.join(TMP, 'video.mp4');
  rodar(ff, ['-f', 'concat', '-safe', '0', '-i', lista, '-c', 'copy', mudo]);
  const wav = path.join(TMP, 'papel.wav');
  sintetizar(eventos, wav);
  fs.writeFileSync(path.join(TMP, 'eventos.json'), JSON.stringify(eventos, null, 1));
  const pronto = path.join(TMP, 'final.mp4');
  rodar(ff, ['-i', mudo, '-i', wav, '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '160k', '-ar', '48000',
    '-t', String(DUR), '-movflags', '+faststart', pronto]);
  if (!fs.existsSync(pronto) || fs.statSync(pronto).size === 0) throw new Error('vídeo final não gerado');
  fs.copyFileSync(pronto, SAIDA);
  console.log(`OK: ${SAIDA} (${DUR} s)`);
}

principal().catch((e) => { console.error(`FALHOU: ${e.message}`); process.exit(1); });
