// Rampa de desembarque (c6b91f4): existe pousado, sobe-se andando, recolhe no espaço,
// e continua existindo depois de construir uma peça abaixo do convés.
import { chromium } from 'playwright';
import { usarAssetsPublicados } from '../../lib/assets-publicados.mjs';

const URL_JOGO = process.env.DERIVA_URL ?? 'http://localhost:8080';
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const falhas = [];
try {
  const context = await browser.newContext({ viewport: { width: 480, height: 270 } });
  await usarAssetsPublicados(context);
  const page = await context.newPage();
  await page.goto(`${URL_JOGO}/?semabertura`);
  await page.locator('#new').click({ timeout: 90_000 });
  const comecar = page.getByRole('button', { name: /Começar/ });
  if (await comecar.isVisible({ timeout: 3000 }).catch(() => false)) await comecar.click();
  await page.waitForTimeout(4000);
  const estado = () => page.evaluate(() => {
    const r = window.__game.ramp;
    return { visivel: r.pivot.visible && r.plate.visible, aberta: r.open, topo: r.top.toArray() };
  });
  if ((await estado()).visivel) falhas.push('rampa visível no espaço num jogo novo');
  await page.evaluate(() => { const g = window.__game; g.land(window.__planets.find((p) => p.id === 'cinza'), true); });
  await page.waitForTimeout(9000);
  const pousada = await estado();
  if (!pousada.visivel || pousada.aberta < 0.98) falhas.push(`pousado, a rampa não desceu: ${JSON.stringify(pousada)}`);
  // andar do pé da rampa até o convés (W de verdade, câmera virada para a nave)
  const inicio = await page.evaluate(() => {
    const g = window.__game, r = g.ramp, pl = g.player;
    const V = pl.position.constructor;
    const local = new V(r.top.x, r.top.y - 2.4, r.top.z + 6.2);
    const w = g.platform.group.localToWorld(local);
    w.y = Math.max(w.y, g.surface.heightAt(w.x, w.z));
    pl.placeAt(w);
    const t = g.platform.group.localToWorld(new V(r.top.x, r.top.y, r.top.z));
    pl.yaw = Math.atan2(-(t.x - w.x), -(t.z - w.z));
    pl.pitch = 0;
    g.input.fallback = true; g.input.locked = true; g.input.uiCapture = false;
    return g.platform.group.worldToLocal(pl.feet.clone()).toArray();
  });
  let fim = inicio;
  await page.keyboard.down('KeyW');
  for (let i = 0; i < 40; i++) {
    await page.waitForTimeout(250);
    fim = await page.evaluate(() => window.__game.platform.group.worldToLocal(window.__game.player.feet.clone()).toArray());
    if (fim[2] < pousada.topo[2] - 0.3) break;
  }
  await page.keyboard.up('KeyW');
  if (!(fim[2] < pousada.topo[2] + 0.2 && fim[1] > pousada.topo[1] - 0.35)) falhas.push(`andando com W não chegou ao convés: início ${inicio.map((n) => n.toFixed(2))}, fim ${fim.map((n) => n.toFixed(2))}, topo ${pousada.topo}`);
  // uma placa abaixo do convés, no fundo da nave
  await page.evaluate(() => { window.__game.platform.add(0, -1, -1, 'estrutura'); });
  await page.waitForTimeout(3000);
  const comPorao = await estado();
  const saida = await page.evaluate((t) => {
    const p = window.__game.platform, C = 2.4;
    const x = Math.round(t[0] / C), y = Math.round((t[1] - C / 2) / C), z = Math.round((t[2] - C / 2) / C);
    return { celula: [x, y, z], tampadaPor: p.get(x, y + 1, z)?.type ?? null };
  }, comPorao.topo);
  if (!comPorao.visivel) falhas.push('a rampa sumiu depois de construir uma placa abaixo do convés');
  else if (saida.tampadaPor) falhas.push(`com uma placa em (0,-1,-1), a rampa pulou para a célula ${saida.celula}, que tem "${saida.tampadaPor}" em cima: termina numa parede, debaixo do convés`);
} catch (e) {
  falhas.push(`erro no script: ${e.message}`);
} finally {
  await browser.close();
}
for (const f of falhas) console.log(`FALHOU: ${f}`);
process.exit(falhas.length ? 1 : 0);
