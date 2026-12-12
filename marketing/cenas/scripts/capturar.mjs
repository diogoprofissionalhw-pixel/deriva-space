// Captura cenas do Deriva no código local (npm run dev), em Chrome, 1080x1920.
// Não anda com o teclado: a câmera é posta direto pelos atalhos de teste (?teste= e window.__game).
//
// Uso: node marketing/cenas/scripts/capturar.mjs --planeta cinza --plano marketing/trabalho/p3.json
//        --saida marketing/cenas/<data-tema>/nome [--url http://localhost:8080] [--com-hud] [--ffmpeg caminho]
//
// Plano: lista de passos { "d": segundos, "de": pose, "ate": pose?, "gravar": true?, "foto": "nome.png"? }
//   pose: { "ref": "pad" | "navio:N" | "fruta:N", "x": m, "z": m, "yaw": graus | "ref", "pitch": graus }
//   x/z são o deslocamento a partir da referência; yaw "ref" olha para ela; pitch positivo olha para cima.
// Saída: <saida>.mp4 (se algum passo grava) e <saida>-<foto>. Sai com código 1 se faltar qualquer um.
import { chromium } from 'playwright';
import fs from 'fs'; import path from 'path'; import { spawnSync } from 'child_process';
import { fileURLToPath } from 'url';
import { usarAssetsPublicados } from '../../../qa/lib/assets-publicados.mjs';
import { acharFfmpeg } from './ffmpeg.mjs';

const TRABALHO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../trabalho');
const a = process.argv.slice(2);
const arg = (n, d) => { const i = a.indexOf('--' + n); return i < 0 ? d : a[i + 1]; };
const W = 1080, H = 1920, FPS = 30;

async function capturar() {
  const planeta = arg('planeta'), planoArq = arg('plano'), destino = arg('saida');
  if (!planeta || !planoArq || !destino) throw new Error('uso: --planeta <id> --plano <arquivo> --saida <pasta/nome>');
  if (!fs.existsSync(planoArq)) throw new Error(`plano não existe: ${path.resolve(planoArq)}`);
  const plano = JSON.parse(fs.readFileSync(planoArq, 'utf8'));
  const saida = path.resolve(destino);
  const base = arg('url', process.env.DERIVA_URL || 'http://localhost:8080');
  const grava = plano.some((p) => p.gravar);
  const esperados = [...plano.filter((p) => p.foto).map((p) => `${saida}-${p.foto}`), ...(grava ? [`${saida}.mp4`] : [])];
  if (!esperados.length) throw new Error('o plano não pede nenhuma foto nem gravação');
  const ffmpeg = grava ? acharFfmpeg(arg('ffmpeg')) : null;
  try { await fetch(base); } catch { throw new Error(`jogo fora do ar em ${base}. Rode "npm run dev" e passe --url com o endereço que ele imprimir.`); }

  fs.mkdirSync(path.dirname(saida), { recursive: true });
  fs.mkdirSync(TRABALHO, { recursive: true });
  // um arquivo de uma rodada antiga não pode passar por resultado desta
  for (const f of esperados) fs.rmSync(f, { force: true });

  const browser = await chromium.launch({ channel: 'chrome', headless: false, args: ['--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
  let quadrosDir;
  try {
    const ctx = await browser.newContext({ viewport: { width: W, height: H } });
    await usarAssetsPublicados(ctx);
    const page = await ctx.newPage();
    const erros = [];
    page.on('pageerror', (e) => erros.push(e.message));
    await page.goto(`${base}/?teste=${planeta}`);
    await page.waitForFunction(() => window.__game?.surface?.active, null, { timeout: 90000 })
      .catch(() => { throw new Error(`o jogo não pousou em ?teste=${planeta} (sem window.__game ou planeta inválido). ${erros.join(' | ')}`); });
    await page.waitForTimeout(+arg('espera', 8) * 1000);
    if (!a.includes('--com-hud')) await page.addStyleTag({ content: '.hud, .hud *, canvas.radar, .objective, .eco, .paused-hint, .menu-btn, .toast, .boss-bar{display:none !important}' });

    // diretor de câmera dentro da página: repõe o jogador a cada quadro
    await page.evaluate(() => {
      const g = window.__game, rad = Math.PI / 180;
      const referencia = (nome = 'pad') => {
        const [tipo, i = 0] = nome.split(':');
        if (tipo === 'pad') return g.surface.pad;
        if (tipo === 'navio') return g.surface.relics.ships[+i]?.at;
        if (tipo === 'fruta') return [...(g.surface.nodes.values?.() ?? g.surface.nodes)].filter((n) => n.item === 'fruta' && n.hang)[+i]?.hang.at;
      };
      const resolver = (p) => {
        const r = referencia(p.ref);
        if (!r) throw new Error(`referência não existe neste mundo: ${p.ref}`);
        const x = r.x + (p.x || 0), z = r.z + (p.z || 0);
        const yaw = p.yaw === 'ref' ? Math.atan2(-(r.x - x), -(r.z - z)) : (p.yaw || 0) * rad;
        return { x, z, yaw, pitch: (p.pitch || 0) * rad };
      };
      let cena = null;
      const quadro = () => {
        requestAnimationFrame(quadro);
        g.tools.selected = -1; // sem o braço em primeira pessoa
        g.survival.suitO2 = g.survival.suitO2Max; // fora da película por vários takes
        if (!cena) return;
        const t = Math.min(1, (performance.now() - cena.t0) / cena.ms), k = t * t * (3 - 2 * t);
        const m = (n) => cena.de[n] + (cena.ate[n] - cena.de[n]) * k;
        const x = m('x'), z = m('z');
        g.player.position.set(x, g.surface.heightAt(x, z) + 1.62, z);
        g.player.velocity.set(0, 0, 0);
        g.player.yaw = m('yaw'); g.player.pitch = m('pitch');
      };
      requestAnimationFrame(quadro);
      window.__camera = (de, ate, ms) => { cena = { de: resolver(de), ate: resolver(ate || de), ms: Math.max(1, ms), t0: performance.now() }; return cena.de; };
    });

    const cdp = await ctx.newCDPSession(page);
    const quadros = []; let gravando = false;
    cdp.on('Page.screencastFrame', async (f) => {
      if (gravando) quadros.push({ t: Date.now(), data: f.data });
      try { await cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }); } catch { /* sessão encerrando */ }
    });
    if (grava) await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: W, maxHeight: H, everyNthFrame: 1 });

    for (const [i, p] of plano.entries()) {
      gravando = false;
      const alvo = await page.evaluate((de) => window.__camera(de, de, 1), p.de);
      await page.waitForTimeout(500);
      const real = await page.evaluate(() => window.__game.player.position.toArray());
      if (Math.hypot(real[0] - alvo.x, real[2] - alvo.z) > 1.5) throw new Error(`passo ${i + 1}: a câmera não foi para (${alvo.x.toFixed(1)}, ${alvo.z.toFixed(1)}); ficou em (${real[0].toFixed(1)}, ${real[2].toFixed(1)})`);
      await page.evaluate(([de, ate, ms]) => window.__camera(de, ate, ms), [p.de, p.ate, p.d * 1000]);
      gravando = !!p.gravar;
      await page.waitForTimeout(p.d * 1000);
      gravando = false;
      if (p.foto) await page.screenshot({ path: `${saida}-${p.foto}` });
    }
    if (erros.length) throw new Error(`erro no jogo durante a captura: ${erros[0]}`);

    if (grava) {
      await cdp.send('Page.stopScreencast');
      if (quadros.length < 2) throw new Error('nenhum quadro gravado');
      quadrosDir = fs.mkdtempSync(path.join(TRABALHO, 'quadros-'));
      const lista = [];
      quadros.forEach((q, i) => {
        const nome = `q${String(i).padStart(5, '0')}.jpg`;
        fs.writeFileSync(path.join(quadrosDir, nome), Buffer.from(q.data, 'base64'));
        // o intervalo entre um take e outro não vira quadro parado
        const dur = i + 1 < quadros.length ? Math.min((quadros[i + 1].t - q.t) / 1000, 0.1) : 1 / FPS;
        lista.push(`file '${nome}'`, `duration ${Math.max(dur, 0.001).toFixed(4)}`);
      });
      lista.push(lista[lista.length - 2]);
      fs.writeFileSync(path.join(quadrosDir, 'lista.txt'), lista.join('\n'));
      console.log(`quadros: ${quadros.length}`);
      const r = spawnSync(ffmpeg, ['-y', '-v', 'error', '-f', 'concat', '-safe', '0', '-i', path.join(quadrosDir, 'lista.txt'),
        '-vf', `fps=${FPS},scale=${W}:${H},format=yuv420p`, '-c:v', 'h264_mf', '-b:v', '16M', '-movflags', '+faststart', `${saida}.mp4`], { encoding: 'utf8' });
      if (r.status !== 0) throw new Error(`ffmpeg falhou: ${(r.stderr || String(r.error)).slice(-600)}`);
    }
  } finally {
    await browser.close();
    if (quadrosDir) fs.rmSync(quadrosDir, { recursive: true, force: true });
  }

  const faltando = esperados.filter((f) => !fs.existsSync(f) || fs.statSync(f).size === 0);
  if (faltando.length) throw new Error(`arquivos não gerados:\n  ${faltando.join('\n  ')}`);
  console.log(`OK: ${esperados.length} arquivo(s) em ${path.dirname(saida)}`);
}

capturar().catch((e) => { console.error(`FALHOU: ${e.message}`); process.exit(1); });
