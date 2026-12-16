// Vídeo 2026-12-14 · construcao-info · "Sua energia chega suja."
// Skill de motion: motion-flat-infografico (diagrama chapado fixo, fios que se desenham, contadores; sem capturas do jogo).
// Tipo de vídeo: só animação. Nenhum arquivo de marketing/cenas/ é lido aqui.
// Uso (pela raiz do projeto):
//   node marketing/scripts/montar-video.mjs 2026-12-14-construcao-info --previa 1,7.5,11.5,18.5   (quadros soltos)
//   node marketing/scripts/montar-video.mjs 2026-12-14-construcao-info                           (vídeo final)
// Cada quadro é SVG desenhado em função do tempo (cena.js) e fotografado no Chrome; cada cena vira um mp4
// (libx264 veryfast CRF 18, yuv420p), junta com concat -c copy e põe o áudio sintetizado com -c:v copy.
// Temporários em marketing/trabalho/cinfo-render/. Fonte: Montserrat (OFL, pacote @fontsource/montserrat)
// em marketing/trabalho/pinfo-fonte/package/files/ (a mesma do vídeo planetas-info).
import { chromium } from 'playwright';
import fs from 'fs'; import path from 'path'; import { spawnSync } from 'child_process';
import { fileURLToPath } from 'url';
import { acharFfmpeg } from '../../scripts/ffmpeg.mjs';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const MKT = path.resolve(AQUI, '../..');
const TMP = path.join(MKT, 'trabalho/cinfo-render');
const FONTES = path.join(MKT, 'trabalho/pinfo-fonte/package/files');
const SAIDA = path.join(MKT, 'videos/2026-12-14-construcao-info.mp4');
const W = 1080, H = 1920, FPS = 30, TOTAL = 600, DUR = 20;
const PESOS = [600, 700, 800];

function rodar(ff, args) {
  const r = spawnSync(ff, ['-y', '-v', 'error', ...args], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`ffmpeg falhou: ${(r.stderr || String(r.error)).slice(-800)}`);
  return r;
}

// ---------- áudio original, sintetizado aqui (sem amostras nem música de terceiros) ----------
function sintetizar(arquivo) {
  const SR = 48000, N = SR * DUR, L = new Float32Array(N), R = new Float32Array(N);
  let semente = 11;
  const ruido = () => { semente = (semente * 1664525 + 1013904223) >>> 0; return semente / 2147483648 - 1; };
  const coef = (fc) => 1 - Math.exp(-2 * Math.PI * fc / SR);
  const cl = (x) => Math.max(0, Math.min(1, x));
  const suave = (x) => { x = cl(x); return x * x * (3 - 2 * x); };
  const kf = (T, ks) => { // chaves [t, v] com passagem suave
    if (T <= ks[0][0]) return ks[0][1];
    for (let i = 0; i < ks.length - 1; i++) { const [a, va] = ks[i], [b, vb] = ks[i + 1]; if (T <= b) return va + (vb - va) * suave((T - a) / (b - a)); }
    return ks[ks.length - 1][1];
  };
  const tom = (T, t0, f, dec, amp) => { const u = T - t0; if (u < 0 || u > dec * 7) return 0;
    return amp * Math.min(1, u / 0.004) * Math.exp(-u / dec) * Math.sin(2 * Math.PI * f * u); };

  // zumbido sujo (áspero): sobe no gancho e nos geradores, some na cápsula, volta no fio errado e cai
  const sujo = [[0, 0], [0.3, 1], [7.2, 1], [7.6, 0], [10.75, 0], [11.2, 0.75], [11.25, 0.75], [11.9, 0.3], [12.2, 0.25], [12.6, 0]];
  const tomSujo = [[0, 55], [11.25, 55], [12.0, 42]];
  // zumbido limpo: entra na troca de cor, cai no erro, sobe no conserto, vira a nota final
  const limpo = [[7.2, 0], [7.6, 1], [10.5, 1], [10.8, 0.45], [11.25, 0.15], [12.6, 0.15], [13.2, 1], [17.0, 1], [17.4, 0]];
  const pops = [0, 4 / 30, 8 / 30, 12 / 30, 3.2, 3.8, 7.4, 8.8, 14.2];
  const pulsos = [0.9, 1.6];
  const barras = [7.3, 7.6, 7.9, 8.2];
  const bolhas = [];
  for (let k = 0, x = 14.05; x < 17.0; k++) { bolhas.push([x, 500 + ((k * 137) % 5) * 90]); x += 0.18 + ((k * 61) % 7) * 0.035; }
  let fs1 = 0, fs2 = 0, fl = 0, lpN = 0, lpW = 0, wL = 0, wR = 0, fimF = [0, 0, 0];
  for (let i = 0; i < N; i++) {
    const T = i / SR, nL = ruido(), nR = ruido();
    let s = 0, sl = 0, sr = 0;
    // sujo: dente de serra em 6 harmônicos + rugosidade a 31 Hz + ruído grave
    const as = kf(T, sujo), f0 = kf(T, tomSujo);
    fs1 += 2 * Math.PI * f0 / SR; fs2 += 2 * Math.PI * f0 * 1.007 / SR;
    if (as > 0.001) {
      let saw = 0; for (let k = 1; k <= 6; k++) saw += (Math.sin(k * fs1) + Math.sin(k * fs2)) / (2 * k);
      lpN += coef(260) * (nL - lpN);
      const rug = 0.7 + 0.3 * Math.sin(2 * Math.PI * 31 * T);
      s += as * (0.11 * saw * rug + 0.25 * lpN);
    }
    // limpo: senoides puras 110/220/330
    const al = kf(T, limpo);
    fl += 2 * Math.PI * 110 / SR;
    if (al > 0.001) s += al * (0.07 * Math.sin(fl) + 0.03 * Math.sin(2 * fl) + 0.012 * Math.sin(3 * fl));
    // toques do gancho (um por pulso) e cliques dos pops
    for (const p of pulsos) s += tom(T, p, 196, 0.16, 0.22) + tom(T, p, 392, 0.06, 0.06);
    for (const p of pops) s += tom(T, p, 1320, 0.018, 0.09) + tom(T, p, 660, 0.03, 0.05);
    for (const [k, p] of barras.entries()) s += tom(T, p, 1760 + k * 220, 0.03, 0.045);
    // baque no X
    { const u = T - 11.25; if (u >= 0 && u < 0.6) s += 0.42 * Math.exp(-u / 0.09) * Math.min(1, u / 0.003) * Math.sin(2 * Math.PI * (70 * u - 25 * u * u)); }
    // toque claro quando o tanque acende
    s += tom(T, 13.2, 880, 0.35, 0.1) + tom(T, 13.2, 1318.5, 0.25, 0.05) + tom(T, 13.2, 1760, 0.15, 0.025);
    // bolhas: blips subindo de tom
    for (const [b, f] of bolhas) { const u = T - b; if (u >= 0 && u < 0.07) { const v = 0.05 * Math.sin(Math.PI * u / 0.07) * Math.sin(2 * Math.PI * (f * u + 2500 * u * u));
      const lado = (Math.round(b * 10) % 2) ? 0.6 : 1.2; sl += v * lado; sr += v * (1.8 - lado); } }
    // sopro do círculo do fecho
    lpW += coef(1200) * (nL - lpW); wL += coef(1200) * (nL - wL); wR += coef(1200) * (nR - wR);
    { const u = T - 16.7; if (u > 0 && u < 0.75) { const e = u < 0.45 ? Math.pow(u / 0.45, 2) : Math.exp(-(u - 0.45) / 0.08); sl += 0.2 * e * wL; sr += 0.2 * e * wR; } }
    // nota final sustentada, some em fade
    if (T >= 17.25) {
      const ef = Math.min(1, (T - 17.25) / 0.2) * (T < 18 ? 1 : cl((DUR - T) / 2));
      [220, 329.63, 440].forEach((f, k) => { fimF[k] += 2 * Math.PI * f * (1 + 0.002 * Math.sin(2 * Math.PI * 4.5 * T)) / SR; });
      s += ef * (0.08 * Math.sin(fimF[0]) + 0.05 * Math.sin(fimF[1]) + 0.03 * Math.sin(fimF[2]));
      s += tom(T, 17.25, 880, 0.4, 0.06);
    }
    const fade = cl(T / 0.05) * cl((DUR - T) / 0.05);
    L[i] = (s + sl) * fade; R[i] = (s + sr) * fade;
  }
  let pico = 0;
  for (let i = 0; i < N; i++) { L[i] = Math.tanh(L[i] * 1.1); R[i] = Math.tanh(R[i] * 1.1); pico = Math.max(pico, Math.abs(L[i]), Math.abs(R[i])); }
  const g = 0.79 / pico; // pico em ~-2 dBFS
  const buf = Buffer.alloc(44 + N * 4);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + N * 4, 4); buf.write('WAVE', 8); buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(2, 22); buf.writeUInt32LE(SR, 24);
  buf.writeUInt32LE(SR * 4, 28); buf.writeUInt16LE(4, 32); buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(N * 4, 40);
  for (let i = 0; i < N; i++) {
    buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, L[i] * g)) * 32767), 44 + i * 4);
    buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, R[i] * g)) * 32767), 46 + i * 4);
  }
  fs.writeFileSync(arquivo, buf);
}

function pagina() {
  const faces = PESOS.map((p) => {
    const f = path.join(FONTES, `montserrat-latin-${p}-normal.woff2`);
    return `@font-face{font-family:Montserrat;font-weight:${p};src:url(data:font/woff2;base64,${fs.readFileSync(f).toString('base64')}) format('woff2')}`;
  }).join('\n');
  return `<!doctype html><html><head><meta charset="utf-8"><style>${faces}
html,body{margin:0;width:${W}px;height:${H}px;background:#0B0E17;overflow:hidden}
svg{display:block;font-family:Montserrat}</style></head><body>
<svg id="v" xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"></svg>
<svg id="medir" width="0" height="0" style="position:absolute"></svg>
<script>${fs.readFileSync(path.join(AQUI, 'cena.js'), 'utf8')}</script></body></html>`;
}

const COR709 = ['-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv'];

async function principal() {
  const a = process.argv.slice(2);
  const previa = a.includes('--previa') ? a[a.indexOf('--previa') + 1].split(',').map(Number) : null;
  // conferência das entradas antes de qualquer ffmpeg (só animação: nenhuma cena capturada é usada)
  const faltam = [path.join(AQUI, 'cena.js'), ...PESOS.map((p) => path.join(FONTES, `montserrat-latin-${p}-normal.woff2`))]
    .filter((f) => !fs.existsSync(f) || fs.statSync(f).size === 0);
  if (faltam.length) { console.error(`FALHOU: arquivos faltando:\n  ${faltam.join('\n  ')}`); process.exit(1); }
  const ff = acharFfmpeg();
  fs.mkdirSync(TMP, { recursive: true });

  let feitas = null;
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    const page = await browser.newPage({ viewport: { width: W, height: H } });
    await page.setContent(pagina());
    const ok = await page.evaluate(async (pesos) => {
      await Promise.all(pesos.map((p) => document.fonts.load(`${p} 60px Montserrat`, 'ÁÉÍÓÚáéíóúãçê°−·?')));
      await document.fonts.ready;
      return pesos.every((p) => document.fonts.check(`${p} 60px Montserrat`, 'ãçéíá−·'));
    }, PESOS);
    if (!ok) throw new Error('Montserrat não carregou no navegador');
    const cenas = await page.evaluate(() => window.CENAS);
    if (cenas.reduce((n, c) => n + c.n, 0) !== TOTAL) throw new Error('as cenas não somam 600 quadros');

    if (previa) {
      for (const T of previa) {
        const q = Math.min(TOTAL - 1, Math.round(T * FPS));
        await page.evaluate((x) => window.desenhar(x), q);
        const out = path.join(MKT, 'trabalho', `cinfo-previa-${T}.png`);
        await page.screenshot({ path: out });
        console.log('prévia:', out);
      }
      return;
    }

    fs.rmSync(TMP, { recursive: true, force: true }); fs.mkdirSync(TMP, { recursive: true });
    for (const c of cenas) {
      const dir = path.join(TMP, c.id); fs.mkdirSync(dir);
      for (let k = 0; k < c.n; k++) {
        await page.evaluate((x) => window.desenhar(x), c.q0 + k);
        await page.screenshot({ path: path.join(dir, `${String(k).padStart(4, '0')}.png`) });
      }
      console.log(`quadros ${c.id}: ${c.n}`);
    }
    feitas = cenas;
  } finally { await browser.close(); }
  if (!feitas) return;

  // um mp4 por cena, concat -c copy, áudio com -c:v copy
  const partes = [];
  for (const c of feitas) {
    const mp4 = path.join(TMP, `${c.id}.mp4`);
    rodar(ff, ['-framerate', String(FPS), '-i', path.join(TMP, c.id, '%04d.png'), '-frames:v', String(c.n),
      '-vf', 'scale=out_color_matrix=bt709:out_range=tv:flags=lanczos,format=yuv420p', '-pix_fmt', 'yuv420p', ...COR709,
      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-profile:v', 'high', '-g', '30', '-r', String(FPS), mp4]);
    partes.push(mp4); console.log(`cena ${c.id}: ${c.n} quadros`);
  }
  const lista = path.join(TMP, 'lista.txt');
  fs.writeFileSync(lista, partes.map((p) => `file '${p.replace(/\\/g, '/')}'`).join('\n'));
  const mudo = path.join(TMP, 'video.mp4');
  rodar(ff, ['-f', 'concat', '-safe', '0', '-i', lista, '-c', 'copy', mudo]);
  const wav = path.join(TMP, 'audio.wav');
  sintetizar(wav);
  const pronto = path.join(TMP, 'final.mp4');
  rodar(ff, ['-i', mudo, '-i', wav, '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000',
    '-t', String(DUR), '-movflags', '+faststart', pronto]);
  if (!fs.existsSync(pronto) || fs.statSync(pronto).size === 0) throw new Error('vídeo final não gerado');
  fs.copyFileSync(pronto, SAIDA);
  console.log(`OK: ${SAIDA}`);
}

principal().catch((e) => { console.error(`FALHOU: ${e.message}`); process.exit(1); });
