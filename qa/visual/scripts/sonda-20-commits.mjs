// Sonda (não é check): prints de Vesper 2.0 com nave e rampa, e do personagem com armadura.
//   DERIVA_URL=... node qa/visual/scripts/sonda-20-commits.mjs
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { usarAssetsPublicados } from '../../lib/assets-publicados.mjs';

const prints = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../prints');
mkdirSync(prints, { recursive: true });
const URL_JOGO = process.env.DERIVA_URL ?? 'http://localhost:8080';
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
try {
  const context = await browser.newContext({ viewport: { width: 1024, height: 576 } });
  await usarAssetsPublicados(context);
  await context.addInitScript(() => localStorage.setItem('deriva.config.v1', JSON.stringify({ quality: 'alta' })));
  const page = await context.newPage();
  await page.goto(`${URL_JOGO}/?teste=vesper`);
  await page.waitForFunction(() => window.__game?.surface?.planet, null, { timeout: 120_000 });
  await page.waitForTimeout(12_000);
  await page.evaluate(() => {
    const g = window.__game, r = g.ramp, pl = g.player, V = pl.position.constructor;
    g.creatures.list.length = 0;
    const w = g.platform.group.localToWorld(new V(r.top.x + 7, r.top.y - 2.4, r.top.z + 12));
    w.y = Math.max(w.y, g.surface.heightAt(w.x, w.z));
    pl.placeAt(w);
    const t = g.platform.group.localToWorld(new V(0, r.top.y, 0));
    pl.yaw = Math.atan2(-(t.x - w.x), -(t.z - w.z));
    pl.pitch = 0.02;
  });
  await page.waitForTimeout(3500);
  await page.screenshot({ path: path.join(prints, '2026-12-15-vesper-nave-rampa.png') });
  await page.evaluate(() => {
    const inv = window.__game.inventory;
    for (const p of ['capacete', 'peitoral', 'pernas', 'botas']) { inv.add(`${p}_ermitao`, 1, true); inv.wear(p, `${p}_ermitao`); }
    inv.add('tanque_o2_criogenico', 1, true); inv.wear('costas', 'tanque_o2_criogenico');
    for (const id of ['espada', 'lanca', 'machado']) inv.add(id, 1, true);
    window.__game.inventoryUI.show();
  });
  await page.waitForTimeout(4000);
  await page.screenshot({ path: path.join(prints, '2026-12-15-personagem-armadura.png') });
} finally {
  await browser.close();
}
