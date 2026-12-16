// Mapa estelar com M fora do leme (e04ab16): abre, fecha, não abre pousado; rota sem leme.
import { chromium } from 'playwright';
import { usarAssetsPublicados } from '../../lib/assets-publicados.mjs';

const URL_JOGO = process.env.DERIVA_URL ?? 'http://localhost:8080';
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const falhas = [];
try {
  const context = await browser.newContext({ viewport: { width: 960, height: 540 } });
  await usarAssetsPublicados(context);
  const page = await context.newPage();
  await page.goto(`${URL_JOGO}/?semabertura`);
  await page.locator('#new').click({ timeout: 90_000 });
  const comecar = page.getByRole('button', { name: /Começar/ });
  if (await comecar.isVisible({ timeout: 3000 }).catch(() => false)) await comecar.click();
  await page.waitForTimeout(4000);
  const aberto = () => page.evaluate(() => window.__game.starMap.open);
  const M = async () => { await page.keyboard.down('KeyM'); await page.waitForTimeout(250); await page.keyboard.up('KeyM'); await page.waitForTimeout(700); };
  await M();
  if (!(await aberto())) falhas.push('M fora do leme, no espaço, não abriu o mapa');
  await M();
  if (await aberto()) falhas.push('o segundo M não fechou o mapa');
  // propulsor ligado, sem nenhum leme: não deveria dar para viajar
  await page.evaluate(() => {
    const g = window.__game, p = g.platform;
    const prop = p.add(-1, 1, 1, 'propulsor');
    const cap = [...p.cells.values()].find((c) => c.type === 'capsula');
    p.wires.add(cap, prop);
  });
  await page.waitForTimeout(1500);
  const antes = await page.evaluate(() => ({ lemes: window.__game.platform.count('leme'), motores: window.__game.nav.thrusters() }));
  if (antes.lemes !== 0 || antes.motores < 1) falhas.push(`cenário inválido: ${JSON.stringify(antes)}`);
  await M();
  if (await aberto()) {
    await page.locator('.dest button[data-id="cinza"]').click();
    await page.waitForTimeout(2500);
    const rota = await page.evaluate(() => window.__game.nav.autopilot?.id ?? null);
    if (rota) falhas.push(`sem nenhum leme construído, M + "Traçar rota" ligou o piloto automático (${rota})`);
  }
  // pousado: não abre
  await page.evaluate(() => { const g = window.__game; g.nav.autopilot = null; g.land(window.__planets.find((p) => p.id === 'cinza'), true); });
  await page.waitForTimeout(5000);
  if (await aberto()) await M();
  await M();
  if (await aberto()) falhas.push('M abriu o mapa com a nave pousada');
} catch (e) {
  falhas.push(`erro no script: ${e.message}`);
} finally {
  await browser.close();
}
for (const f of falhas) console.log(`FALHOU: ${f}`);
process.exit(falhas.length ? 1 : 0);
