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
const env = { ...process.env, PREDIO_DADOS: dados, PREDIO_PORTA: '4318', PREDIO_PASSAGEM_MS: '6000' };
const simular = spawn('node', [path.join(testes, 'simular.mjs')], { env, stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 500));
const central = spawn('node', [path.join(testes, '..', 'central.mjs')], { env, stdio: 'inherit' });
const navegador = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu'] });
try {
  await new Promise((r) => setTimeout(r, 700));
  const pagina = await navegador.newPage({ viewport: { width: 1600, height: 900 } });
  const erros = [];
  pagina.on('pageerror', (e) => erros.push(e.message));
  pagina.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') erros.push(m.text()); });
  await pagina.goto('http://127.0.0.1:4318/');
  await pagina.waitForFunction(() => window.__predio?.foto.atores.length > 0);
  const print = async (nome) => { await pagina.screenshot({ path: path.join(saida, `${nome}.png`) }); console.log('print', nome); };
  const vista = async (botao) => { await pagina.getByRole('button', { name: botao, exact: true }).click(); await pagina.waitForTimeout(1600); };
  await pagina.waitForTimeout(6500);
  await print('1-passando-tarefa');
  await pagina.waitForTimeout(9000);
  await print('2-geral');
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
