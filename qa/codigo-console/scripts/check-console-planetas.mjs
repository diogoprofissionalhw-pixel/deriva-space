// Três planetas em qualidade alta (atmosfera, sombra alternada, kit de Vesper, chama, baús):
// nenhum pageerror nem erro de shader/WebGL, inclusive depois de redimensionar.
import { chromium } from 'playwright';
import { usarAssetsPublicados } from '../../lib/assets-publicados.mjs';

const URL_JOGO = process.env.DERIVA_URL ?? 'http://localhost:8080';
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const falhas = [];
try {
  for (const planeta of ['hydra', 'cinza', 'vesper']) {
    const context = await browser.newContext({ viewport: { width: 800, height: 450 } });
    await usarAssetsPublicados(context);
    await context.addInitScript(() => localStorage.setItem('deriva.config.v1', JSON.stringify({ quality: 'alta' })));
    const page = await context.newPage();
    const erros = new Set();
    page.on('pageerror', (e) => erros.add(`pageerror: ${String(e.message ?? e).slice(0, 300)}`));
    page.on('console', (m) => {
      const t = m.text();
      if (/THREE\.WebGLProgram: Shader Error|VALIDATE_STATUS false|GL_INVALID|Feedback loop/i.test(t)) erros.add(`${m.type()}: ${t.slice(0, 300)}`);
    });
    await page.goto(`${URL_JOGO}/?teste=${planeta}`);
    await page.waitForFunction(() => window.__game?.surface?.planet, null, { timeout: 120_000 });
    await page.waitForTimeout(15_000);
    await page.setViewportSize({ width: 640, height: 400 });
    await page.waitForTimeout(6_000);
    // propulsor aceso (shader da chama)
    await page.evaluate(() => {
      const g = window.__game, c = g.platform.add(-1, 1, 1, 'propulsor');
      if (c) { const a = c.mesh.userData.animate; c.mesh.userData.animate = (...x) => { c.mesh.userData.thrust = 1; a?.(...x); }; }
      g.player.yaw += Math.PI;
    });
    await page.waitForTimeout(6_000);
    for (const e of erros) falhas.push(`${planeta}: ${e}`);
    await context.close();
  }
} catch (e) {
  falhas.push(`erro no script: ${e.message}`);
} finally {
  await browser.close();
}
for (const f of falhas) console.log(`FALHOU: ${f}`);
process.exit(falhas.length ? 1 : 0);
