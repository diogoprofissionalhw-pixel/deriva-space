// Vesper 2.0 (a08a11f..bea7ba0): um jogo salvo pousado em Vesper volta com o mesmo mundo
// quando os arquivos do pacote demoram para baixar (rede lenta).
import { chromium } from 'playwright';
import { usarAssetsPublicados } from '../../lib/assets-publicados.mjs';

const URL_JOGO = process.env.DERIVA_URL ?? 'http://localhost:8080';
const ATRASO_MS = 25_000;
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const falhas = [];
const retrato = (page) => page.evaluate(() => {
  const g = window.__game, bichos = {}, itens = {};
  for (const c of g.creatures.list) bichos[c.kind] = (bichos[c.kind] ?? 0) + 1;
  for (const n of g.surface.nodes) if (n.hang) itens[n.item] = (itens[n.item] ?? 0) + 1;
  return { planeta: g.surface.planet?.id ?? null, pes: g.surface.fruitTrees.length, bichos, frutos: itens };
});
try {
  const context = await browser.newContext({ viewport: { width: 480, height: 270 } });
  await usarAssetsPublicados(context);
  const page = await context.newPage();
  await page.goto(`${URL_JOGO}/?semabertura`);
  await page.locator('#new').click({ timeout: 90_000 });
  const comecar = page.getByRole('button', { name: /Começar/ });
  if (await comecar.isVisible({ timeout: 3000 }).catch(() => false)) await comecar.click();
  await page.waitForTimeout(30_000); // tempo de sobra para o pacote baixar
  await page.evaluate(() => { const g = window.__game; g.land(window.__planets.find((p) => p.id === 'vesper'), true); });
  await page.waitForTimeout(12_000);
  const antes = await retrato(page);
  if (!antes.bichos.paco) throw new Error(`o pacote Vesper 2.0 não carregou na 1ª parte (asset não publicado ou rede): ${JSON.stringify(antes)}`);
  if (!(await page.evaluate(() => window.__game.saveNow()))) falhas.push('saveNow devolveu false');

  await page.route(/__l5e\/.*vesper_/, async (route) => { await new Promise((r) => setTimeout(r, ATRASO_MS)); await route.fallback().catch(() => {}); });
  await page.reload();
  await page.locator('#continue').click({ timeout: 90_000 });
  await page.waitForTimeout(12_000);
  const cedo = await retrato(page);
  await page.waitForTimeout(ATRASO_MS + 25_000);
  const tarde = await retrato(page);
  if (JSON.stringify(cedo) !== JSON.stringify(antes) && JSON.stringify(tarde) !== JSON.stringify(antes)) {
    falhas.push(`"Continuar" com o pacote atrasado 25 s abriu outro Vesper e não se corrigiu depois do download. Salvo: ${JSON.stringify(antes)} | reaberto: ${JSON.stringify(tarde)}`);
  }
  await page.unrouteAll({ behavior: 'ignoreErrors' });
} catch (e) {
  falhas.push(`erro no script: ${e.message}`);
} finally {
  await browser.close();
}
for (const f of falhas) console.log(`FALHOU: ${f}`);
process.exit(falhas.length ? 1 : 0);
