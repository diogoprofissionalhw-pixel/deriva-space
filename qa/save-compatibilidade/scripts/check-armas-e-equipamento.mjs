// Armas e equipamento novos (fc18f92) sobrevivem a salvar, recarregar e "Continuar".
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
  const antes = await page.evaluate(() => {
    const g = window.__game, inv = g.inventory;
    for (const id of ['adaga', 'espada', 'lanca', 'machado', 'capacete_liga', 'tanque_o2_criogenico']) inv.add(id, 1, true);
    inv.layout();
    inv.wear('capacete', 'capacete_liga');
    inv.wear('costas', 'tanque_o2_criogenico');
    return { ok: g.saveNow(), items: { ...inv.items }, gear: { ...inv.gear } };
  });
  if (!antes.ok) falhas.push('saveNow devolveu false');
  await page.reload();
  await page.locator('#continue').click({ timeout: 90_000 });
  await page.waitForTimeout(4000);
  const depois = await page.evaluate(() => ({
    items: { ...window.__game.inventory.items }, gear: { ...window.__game.inventory.gear }, max: window.__game.survival.suitO2Max,
  }));
  for (const id of ['adaga', 'espada', 'lanca', 'machado']) {
    if (!depois.items[id]) falhas.push(`"${id}" estava no inventário ao salvar (${antes.items[id]}) e sumiu ao recarregar + Continuar`);
  }
  if (depois.gear.capacete !== 'capacete_liga') falhas.push('capacete_liga vestido não voltou');
  if (depois.gear.costas !== 'tanque_o2_criogenico') falhas.push('cilindro criogênico vestido não voltou');
  if (depois.max < 300) falhas.push(`suitO2Max ${depois.max} depois de carregar (esperado >= 300)`);
} catch (e) {
  falhas.push(`erro no script: ${e.message}`);
} finally {
  await browser.close();
}
for (const f of falhas) console.log(`FALHOU: ${f}`);
process.exit(falhas.length ? 1 : 0);
