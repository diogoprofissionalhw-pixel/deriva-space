// Sobe a central com eventos simulados e tira prints:  node predio/testes/prints.mjs
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const testes = path.dirname(fileURLToPath(import.meta.url));
const dados = path.join(testes, '..', 'dados', 'simulacao');
const saida = path.join(testes, '..', 'dados', 'prints');
mkdirSync(saida, { recursive: true });
// claude falso e agenda à parte: nada aqui gasta uso nem mexe nos seus arquivos
const env = {
  ...process.env, PREDIO_DADOS: dados, PREDIO_PORTA: '4318', PREDIO_PASSAGEM_MS: '6000',
  PREDIO_CLAUDE: path.join(testes, 'claude-falso.mjs'), PREDIO_SEM_GH: '1',
};
const simular = spawn('node', [path.join(testes, 'simular.mjs')], { env, stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 500));
const central = spawn('node', [path.join(testes, '..', 'central.mjs')], { env, stdio: ['ignore', 'pipe', 'inherit'] });
const chave = new Promise((ok) => central.stdout.on('data', (d) => { const m = /#chave=([0-9a-f]+)/.exec(String(d)); if (m) ok(m[1]); }));
const navegador = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu'] });
try {
  await new Promise((r) => setTimeout(r, 700));
  const pagina = await navegador.newPage({ viewport: { width: 1600, height: 900 } });
  const erros = [];
  pagina.on('pageerror', (e) => erros.push(e.message));
  pagina.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') erros.push(m.text()); });
  await pagina.goto(`http://127.0.0.1:4318/#chave=${await chave}`);
  await pagina.waitForFunction(() => window.__predio?.foto.atores.length > 0);
  // o painel da central tem de aparecer sozinho, sem clicar em ninguém
  await pagina.getByRole('button', { name: '⏻ LIGAR' }).waitFor({ timeout: 5000 });
  await pagina.getByRole('button', { name: '🗣 Reunião' }).waitFor({ timeout: 5000 });
  const print = async (nome) => { await pagina.screenshot({ path: path.join(saida, `${nome}.png`) }); console.log('print', nome); };
  const vista = async (botao) => { await pagina.getByRole('button', { name: botao, exact: true }).click(); await pagina.waitForTimeout(1600); };
  await pagina.waitForTimeout(6500);
  await print('1-passando-tarefa');
  await pagina.waitForTimeout(9000);
  await print('2-geral');
  await pagina.getByRole('switch').click();
  await pagina.waitForTimeout(800);
  await print('2b-aprovacao-desligada');
  await pagina.getByRole('switch').click();
  await vista('Marketing');
  await print('3-marketing');
  await vista('QA');
  await print('4-qa');
  await vista('Térreo');
  await print('5-terreo');
  await vista('Cobertura');
  await print('6-cobertura');
  await pagina.evaluate(() => window.__predio.escolher('produtor-video'));
  await pagina.waitForTimeout(1800);
  await print('8-escritorio-marketing');
  await pagina.evaluate(() => window.__predio.escolher('testador-jogabilidade'));
  await pagina.waitForTimeout(1800);
  await print('7-escritorio');
  await vista('Visão geral');
  await pagina.getByRole('button', { name: '⏻ LIGAR' }).click();
  await print('9-ligar');
  await pagina.locator('#dialogo select').selectOption('testador-desempenho');
  await pagina.locator('#dialogo textarea').fill('aprovar');
  await pagina.getByRole('button', { name: 'Ligar e enviar esta mensagem' }).click();
  await pagina.getByRole('button', { name: '✔ Aprovar (só esta vez)' }).waitFor();
  await pagina.waitForTimeout(1500);
  await print('10-aprovacao');
  await pagina.getByRole('button', { name: '✘ Negar' }).click();
  await pagina.waitForTimeout(2000);
  await pagina.getByRole('button', { name: '⏻ DESLIGAR' }).click();
  await pagina.waitForTimeout(1000);
  await print('11-desligada');
  await pagina.getByRole('button', { name: '🗣 Reunião' }).click();
  await pagina.waitForTimeout(3500);
  await print('12-indo-para-a-reuniao');
  await pagina.waitForFunction(() => window.__predio.reuniao.chegaram && window.__predio.reuniao.falando);
  await pagina.waitForTimeout(2500);
  await print('13-reuniao');
  await pagina.getByRole('button', { name: 'Próximo ▶' }).click();
  await pagina.waitForTimeout(600);
  await print('14-reuniao-segunda-fala');
  await pagina.getByRole('button', { name: 'Pular para o fim' }).click();
  await pagina.locator('#reuniao select').selectOption('revisor-conteudo');
  await pagina.locator('#reuniao textarea').fill('Qual foi o problema?');
  await pagina.getByRole('button', { name: 'Perguntar', exact: true }).click();
  await pagina.waitForTimeout(2500);
  await print('15-pergunta');
  await pagina.getByRole('button', { name: '⏹ Encerrar reunião' }).click();
  await pagina.waitForTimeout(12000);
  await print('16-de-volta');
  const antes = await pagina.evaluate(() => window.__predio.quadros);
  await pagina.waitForTimeout(3000);
  console.log(await pagina.evaluate((a) => {
    const p = window.__predio;
    const gl = p.renderer.getContext();
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    return { quadrosPorSegundo: Math.round((p.quadros - a) / 3), desenhos: p.renderer.info.render.calls, triangulos: p.renderer.info.render.triangles, placa: ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : '?' };
  }, antes));
  console.log('erros no console:', erros.length ? erros : 'nenhum');
} finally {
  await navegador.close();
  central.kill();
  simular.kill();
}
