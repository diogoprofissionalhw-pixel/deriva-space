// Vídeo 2026-12-12 · planetas-info · "Qual planeta te mata primeiro?"
// Skill de motion: motion-flat-infografico (fichas chapadas, ícones, contadores e barras; sem capturas do jogo).
// Uso:
//   node marketing/videos/2026-12-12-planetas-info/render.mjs --previa 1.5,5.8,10.3,14.8,19.5   (quadros soltos)
//   node marketing/videos/2026-12-12-planetas-info/render.mjs                                  (vídeo final)
// Cada quadro é SVG desenhado em função do tempo (cena.js) e fotografado no Chrome; cada cena vira um mp4
// (transições dentro do arquivo), junta com concat -c copy e põe o áudio sintetizado com -c:v copy.
// Temporários em marketing/trabalho/pinfo-render/. Fonte: Montserrat (OFL) do pacote @fontsource/montserrat,
// em marketing/trabalho/pinfo-fonte/package/files/ (npm pack @fontsource/montserrat@5 e extrair ali).
import { chromium } from 'playwright';
import fs from 'fs'; import path from 'path'; import { spawnSync } from 'child_process';
import { fileURLToPath } from 'url';
import { acharFfmpeg } from '../../cenas/scripts/ffmpeg.mjs';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const MKT = path.resolve(AQUI, '../..');
const TMP = path.join(MKT, 'trabalho/pinfo-render');
const FONTES = path.join(MKT, 'trabalho/pinfo-fonte/package/files');
const SAIDA = path.join(MKT, 'videos/2026-12-12-planetas-info.mp4');
const W = 1080, H = 1920, FPS = 30, TOTAL = 600; // 20 s
const PESOS = [500, 600, 700, 800];

function rodar(ff, args) {
  const r = spawnSync(ff, ['-y', '-v', 'error', ...args], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`ffmpeg falhou: ${(r.stderr || String(r.error)).slice(-800)}`);
  return r;
}

// NVENC às vezes falha logo depois que o Chrome fecha: tenta de novo após uma pausa
function rodarDeNovo(ff, args) {
  for (let i = 0; ; i++) {
    try { return rodar(ff, args); } catch (err) {
      if (i >= 2) throw err;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 3000);
    }
  }
}

// ---------- áudio original, sintetizado aqui (sem amostras nem música de terceiros) ----------
function sintetizar(arquivo) {
  const SR = 48000, N = SR * 20, L = new Float32Array(N), R = new Float32Array(N);
  let semente = 7;
  const ruido = () => { semente = (semente * 1664525 + 1013904223) >>> 0; return semente / 2147483648 - 1; };
  const coef = (fc) => 1 - Math.exp(-2 * Math.PI * fc / SR);
  const cl = (x) => Math.max(0, Math.min(1, x));
  const janela = (T, a, b, f = 0.3) => cl((T - a) / f) * cl((b - T) / f);
  const tom = (T, t0, f, dec, amp) => { const u = T - t0; if (u < 0 || u > dec * 7) return 0;
    return amp * Math.min(1, u / 0.005) * Math.exp(-u / dec) * Math.sin(2 * Math.PI * f * u); };
  const toques = [[0, 440], [4 / 30, 554.37], [8 / 30, 659.26]];
  const pulsos = [0.9, 2.1, 3.3].map((p) => 3 + p);
  const linhas = [3, 7.5, 12].flatMap((c) => [0, 1, 2].map((i) => c + 0.5 + i * 4 / 30));
  const brilhos = [...Array(8)].map((_, i) => 12.45 + i * 2 / 30).concat([13.6, 14.25, 14.9, 15.5, 16.0]);
  const notas = [2093, 2637, 3136, 2349];
  const metal = [[1180, 0.5], [1847, 0.35], [2693, 0.25], [3410, 0.18]];
  const transicoes = [3.0, 7.5, 12.0, 16.5];
  let lpL = 0, lpR = 0, hp1 = 0, hp2 = 0, gl = 0, wL = 0, wR = 0, fase = [0, 0, 0], fim = [0, 0, 0];
  for (let i = 0; i < N; i++) {
    const T = i / SR, nL = ruido(), nR = ruido();
    let s = 0, sl = 0, sr = 0;
    // drone grave contínuo, sobe uma quinta no fecho e some no fim
    const sobe = T < 16.5 ? 0 : T > 17.1 ? 1 : (1 - Math.cos(Math.PI * (T - 16.5) / 0.6)) / 2;
    const m = 1 + 0.5 * sobe, env = cl(T / 0.4) * (T < 18.5 ? 1 : cl((20 - T) / 1.5));
    [55, 82.41, 110.3].forEach((f, k) => { fase[k] += 2 * Math.PI * f * m / SR; });
    s += 0.09 * env * (Math.sin(fase[0]) + 0.6 * Math.sin(fase[1]) + 0.3 * Math.sin(fase[2]));
    // gancho: três toques, um por círculo
    for (const [t0, f] of toques) s += tom(T, t0, f, 0.28, 0.16) + tom(T, t0, f * 2, 0.12, 0.04);
    // sopro nas transições (ruído filtrado que cresce até o corte)
    lpL += coef(900) * (nL - lpL); lpR += coef(900) * (nR - lpR);
    for (const tc of transicoes) { const u = T - (tc - 0.45);
      if (u > 0 && u < 0.6) { const e = u < 0.45 ? Math.pow(u / 0.45, 2) : Math.exp(-(u - 0.45) / 0.05); sl += 0.22 * e * lpL; sr += 0.22 * e * lpR; } }
    // Cinza: vento seco + três pulsos graves com as ondas
    const vc = janela(T, 3, 7.5) * (0.6 + 0.4 * Math.sin(2 * Math.PI * 0.3 * T));
    wL += coef(380) * (nL - wL); wR += coef(380) * (nR - wR);
    sl += 0.16 * vc * wL; sr += 0.16 * vc * wR;
    for (const p of pulsos) { const u = T - p; if (u >= 0 && u < 1.2) s += 0.32 * Math.exp(-u / 0.22) * Math.min(1, u / 0.004) * Math.sin(2 * Math.PI * (62 * u - 18 * u * u)); }
    // Hydra: vento gelado (ruído agudo) + estalo metálico leve quando os cascos sobem
    hp1 += coef(2600) * (nL - hp1); hp2 += coef(7000) * ((nL - hp1) - hp2);
    gl += coef(3000) * (nR - gl);
    const vh = janela(T, 7.5, 12) * (0.5 + 0.3 * Math.sin(2 * Math.PI * 0.45 * T) + 0.2 * Math.sin(2 * Math.PI * 0.17 * T + 1));
    sl += 0.11 * vh * hp2; sr += 0.11 * vh * (nR - gl) * 0.6;
    for (const [f, d] of metal) s += tom(T, 8.0, f, d, 0.035);
    // Vesper: zumbido suave com tremolo + cintilar nos frutos
    const zv = janela(T, 12, 16.5) * (0.75 + 0.25 * Math.sin(2 * Math.PI * 4 * T));
    s += 0.045 * zv * (Math.sin(2 * Math.PI * 110 * T) + 0.5 * Math.sin(2 * Math.PI * 165 * T));
    brilhos.forEach((b, k) => { const v = tom(T, b, notas[k % 4], 0.16, 0.045); sl += v * (k % 2 ? 0.4 : 1.2); sr += v * (k % 2 ? 1.2 : 0.4); });
    // cliques curtos quando cada linha de dados entra
    for (const t0 of linhas) s += tom(T, t0, 880, 0.03, 0.07);
    // fecho: blips das barras + nota final sustentada que some
    for (let k = 0; k < 3; k++) s += tom(T, 16.5 + k * 4 / 30, 660 + k * 110, 0.05, 0.06);
    if (T >= 17) {
      const ef = Math.min(1, (T - 17) / 0.15) * (T < 18.5 ? 1 : cl((20 - T) / 1.5));
      [220, 329.63, 440].forEach((f, k) => { fim[k] += 2 * Math.PI * f * (1 + 0.002 * Math.sin(2 * Math.PI * 5 * T)) / SR; });
      s += ef * (0.07 * Math.sin(fim[0]) + 0.05 * Math.sin(fim[1]) + 0.035 * Math.sin(fim[2]));
    }
    L[i] = s + sl; R[i] = s + sr;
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
<script>${fs.readFileSync(path.join(AQUI, 'cena.js'), 'utf8')}</script></body></html>`;
}

// mp4 por cena: PNG (RGB) → BT.709 yuv420p, H.264 em qualidade constante 18
const COR709 = ['-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv'];
const ENCODERS = [
  { nome: 'h264_nvenc (cq 18)', a: ['-c:v', 'h264_nvenc', '-preset', 'p6', '-tune', 'hq', '-rc', 'vbr', '-cq', '18', '-b:v', '0', '-maxrate', '40M', '-bufsize', '80M', '-profile:v', 'high', '-g', '30'] },
  { nome: 'h264_qsv (global_quality 18)', a: ['-c:v', 'h264_qsv', '-global_quality', '18', '-profile:v', 'high', '-g', '30'] },
  { nome: 'h264_mf (16 Mb/s)', a: ['-c:v', 'h264_mf', '-b:v', '16M', '-g', '30'] },
];

function inspecionar(ff, arq) {
  const info = spawnSync(ff, ['-hide_banner', '-i', arq], { encoding: 'utf8' }).stderr;
  const cont = spawnSync(ff, ['-hide_banner', '-i', arq, '-map', '0:v', '-f', 'null', '-'], { encoding: 'utf8' }).stderr;
  const quadros = [...cont.matchAll(/frame=\s*(\d+)/g)].pop();
  return { info: info.split('\n').filter((l) => /Duration|Stream/.test(l)).map((l) => l.trim()).join('\n'), quadros: quadros ? Number(quadros[1]) : NaN };
}

async function principal() {
  const a = process.argv.slice(2);
  const previa = a.includes('--previa') ? a[a.indexOf('--previa') + 1].split(',').map(Number) : null;
  // conferência das entradas antes de qualquer ffmpeg (este vídeo não usa cenas capturadas, por pedido do dono)
  const faltam = [path.join(AQUI, 'cena.js'), ...PESOS.map((p) => path.join(FONTES, `montserrat-latin-${p}-normal.woff2`))]
    .filter((f) => !fs.existsSync(f) || fs.statSync(f).size === 0);
  if (faltam.length) throw new Error(`arquivos faltando:\n  ${faltam.join('\n  ')}`);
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
      return pesos.every((p) => document.fonts.check(`${p} 60px Montserrat`, 'ãçéíá°−'));
    }, PESOS);
    if (!ok) throw new Error('Montserrat não carregou no navegador');
    const cenas = await page.evaluate(() => window.CENAS);

    if (previa) {
      for (const T of previa) {
        const q = Math.min(TOTAL - 1, Math.round(T * FPS));
        await page.evaluate((x) => window.desenhar(x), q);
        const out = path.join(MKT, 'trabalho', `pinfo-previa-${T}.png`);
        await page.screenshot({ path: out });
        console.log('prévia:', out);
      }
      return;
    }

    fs.rmSync(TMP, { recursive: true, force: true }); fs.mkdirSync(TMP, { recursive: true });
    for (const c of cenas) { // 1) todos os quadros (o NVENC falha com o Chrome aberto, então codifica depois)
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
  await new Promise((ok) => setTimeout(ok, 3000)); // a GPU do Chrome precisa soltar o NVENC

  // 2) um mp4 por cena (transições dentro do arquivo), concat -c copy, áudio com -c:v copy
  let enc = null;
  const partes = [];
  for (const c of feitas) {
    const dir = path.join(TMP, c.id), mp4 = path.join(TMP, `${c.id}.mp4`);
    const base = ['-framerate', String(FPS), '-i', path.join(dir, '%04d.png'), '-frames:v', String(c.n),
      '-vf', 'scale=out_color_matrix=bt709:out_range=tv:flags=lanczos,format=yuv420p', '-pix_fmt', 'yuv420p', ...COR709, '-r', String(FPS)];
    for (const e of enc ? [enc] : ENCODERS) {
      try { rodarDeNovo(ff, [...base, ...e.a, mp4]); enc = e; break; } catch (err) {
        if (e === ENCODERS[ENCODERS.length - 1] || enc) throw err;
        console.warn(`aviso: ${e.nome} falhou, tentando o próximo: ${err.message.trim().split('\n').pop()}`);
      }
    }
    partes.push(mp4); console.log(`cena ${c.id}: ${c.n} quadros (${enc.nome})`);
  }
  const lista = path.join(TMP, 'lista.txt');
  fs.writeFileSync(lista, partes.map((p) => `file '${p.replace(/\\/g, '/')}'`).join('\n'));
  const mudo = path.join(TMP, 'video.mp4');
  rodar(ff, ['-f', 'concat', '-safe', '0', '-i', lista, '-c', 'copy', mudo]);
  const wav = path.join(TMP, 'audio.wav');
  sintetizar(wav);
  const pronto = path.join(TMP, 'final.mp4');
  rodar(ff, ['-i', mudo, '-i', wav, '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000',
    '-t', '20', '-movflags', '+faststart', pronto]);
  if (!fs.existsSync(pronto) || fs.statSync(pronto).size === 0) throw new Error('vídeo final não gerado');
  // a saída pode estar aberta num visualizador; tenta por até 60 s antes de desistir
  for (let i = 0; ; i++) {
    try { fs.copyFileSync(pronto, SAIDA); break; } catch (err) {
      if (i >= 30) throw new Error(`não consegui gravar ${SAIDA} (arquivo em uso?). O vídeo pronto está em ${pronto}`);
      await new Promise((ok) => setTimeout(ok, 2000));
    }
  }
  const r = inspecionar(ff, SAIDA);
  console.log(r.info); console.log(`quadros de vídeo: ${r.quadros}`);
  console.log(`OK: ${SAIDA} (encoder ${enc.nome})`);
}

principal().catch((e) => { console.error(`FALHOU: ${e.message}`); process.exit(1); });
