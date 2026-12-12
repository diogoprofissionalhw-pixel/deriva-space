// Monta o vídeo vertical "cinematográfico sóbrio" a partir de um arquivo de dados.
// Uso: node montar.mjs <dados.json> [--ffmpeg caminho]
// Confere todos os arquivos de entrada antes do ffmpeg e sai com código 1 se algo faltar.
import { chromium } from 'playwright';
import fs from 'fs'; import path from 'path'; import { spawnSync } from 'child_process';
import { fileURLToPath } from 'url';
import { acharFfmpeg } from '../../cenas/scripts/ffmpeg.mjs';

const TRABALHO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../trabalho');
const a = process.argv.slice(2);
const W = 1080, H = 1920, FPS = 30, FADE = 0.15;

async function montar() {
  if (!a[0] || !fs.existsSync(a[0])) throw new Error(`arquivo de dados não existe: ${a[0] ?? '(não informado)'}`);
  const dados = JSON.parse(fs.readFileSync(a[0], 'utf8'));
  const aqui = path.dirname(path.resolve(a[0]));
  const clipes = dados.clipes.map((c) => ({ ...c, arquivo: path.resolve(aqui, c.arquivo) }));
  const faltando = [...new Set(clipes.map((c) => c.arquivo))].filter((f) => !fs.existsSync(f) || fs.statSync(f).size === 0);
  if (faltando.length) throw new Error(`faltam cenas; nada foi montado:\n  ${faltando.join('\n  ')}`);
  const i = a.indexOf('--ffmpeg');
  const ffmpeg = acharFfmpeg(i < 0 ? null : a[i + 1]);
  const rodar = (args) => spawnSync(ffmpeg, ['-hide_banner', ...args], { encoding: 'utf8' });
  // cada cena precisa cobrir o trecho pedido
  for (const c of clipes) {
    const m = /Duration: (\d+):(\d+):([\d.]+)/.exec(rodar(['-i', c.arquivo]).stderr);
    const dur = m ? +m[1] * 3600 + +m[2] * 60 + +m[3] : 0;
    if (dur + 0.05 < c.inicio + c.dur) throw new Error(`${path.basename(c.arquivo)} tem ${dur} s; o trecho pede ${c.inicio} + ${c.dur} s`);
  }
  const saida = path.resolve(aqui, dados.saida);
  const total = clipes.reduce((s, c) => s + c.dur, 0);
  fs.mkdirSync(path.dirname(saida), { recursive: true });
  fs.mkdirSync(TRABALHO, { recursive: true });
  fs.rmSync(saida, { force: true });
  const textosDir = fs.mkdtempSync(path.join(TRABALHO, 'textos-'));
  try {
    // cartelas em PNG transparente (o ffmpeg do CapCut não tem drawtext)
    const browser = await chromium.launch({ channel: 'chrome' });
    const page = await browser.newPage({ viewport: { width: W, height: H } });
    const cartelas = [];
    for (const [n, t] of dados.textos.entries()) {
      await page.setContent(`<body style="margin:0;width:${W}px;height:${H}px;font-family:'Segoe UI',sans-serif;color:#fff">
        <div style="position:absolute;left:60px;right:60px;top:${t.y}px;text-align:center;font-size:${t.tam}px;line-height:1.3;font-weight:${t.peso ?? 600};
        letter-spacing:${t.espaco ?? 2}px;white-space:pre-line;text-shadow:0 2px 18px rgba(0,0,0,.85),0 0 4px rgba(0,0,0,.7)"></div></body>`);
      await page.evaluate((s) => { document.querySelector('div').textContent = s; }, t.texto);
      const f = path.join(textosDir, `t${n}.png`);
      await page.screenshot({ path: f, omitBackground: true });
      cartelas.push(f);
    }
    await browser.close();

    const entradas = [], filtros = [];
    clipes.forEach((c, n) => {
      entradas.push('-ss', String(c.inicio), '-t', String(c.dur), '-i', c.arquivo);
      filtros.push(`[${n}:v]fps=${FPS},scale=${W}:${H},${c.cor ? c.cor + ',' : ''}fade=t=in:d=${FADE},fade=t=out:st=${c.dur - FADE}:d=${FADE},setsar=1,format=yuv420p[c${n}]`);
    });
    filtros.push(`${clipes.map((_, n) => `[c${n}]`).join('')}concat=n=${clipes.length}:v=1:a=0[v0]`);
    dados.textos.forEach((t, n) => {
      const k = clipes.length + n;
      entradas.push('-loop', '1', '-framerate', String(FPS), '-t', String(total), '-i', cartelas[n]);
      filtros.push(`[${k}:v]format=rgba,fade=t=in:st=${t.de}:d=0.3:alpha=1,fade=t=out:st=${t.ate - 0.2}:d=0.2:alpha=1[x${n}]`,
        `[v${n}][x${n}]overlay=enable='between(t,${t.de},${t.ate})'[v${n + 1}]`);
    });
    // trilha muda: o captador não grava o som do jogo
    entradas.push('-f', 'lavfi', '-t', String(total), '-i', 'anullsrc=r=48000:cl=stereo');
    const r = rodar(['-y', '-v', 'error', ...entradas, '-filter_complex', filtros.join(';'), '-map', `[v${dados.textos.length}]`,
      '-map', `${clipes.length + dados.textos.length}:a`, '-t', String(total), '-c:v', 'h264_mf', '-b:v', '12M', '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', saida]);
    if (r.status !== 0) throw new Error(`ffmpeg falhou: ${(r.stderr || String(r.error)).slice(-800)}`);
  } finally {
    fs.rmSync(textosDir, { recursive: true, force: true });
  }
  if (!fs.existsSync(saida) || fs.statSync(saida).size === 0) throw new Error(`o vídeo não foi gerado: ${saida}`);
  console.log(rodar(['-i', saida]).stderr.split('\n').filter((l) => /Duration|Stream/.test(l)).join('\n'));
  console.log(`OK: ${saida}`);
}

montar().catch((e) => { console.error(`FALHOU: ${e.message}`); process.exit(1); });
