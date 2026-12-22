// Sobe a central com eventos simulados, usa cada parte do escritório com o mouse e o teclado e tira prints:
//   node predio/testes/prints.mjs            (PREDIO_NAVEGADOR=msedge para usar o Edge)
import { execFileSync, spawn } from 'node:child_process';
import { appendFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const testes = path.dirname(fileURLToPath(import.meta.url));
const dados = path.join(testes, '..', 'dados', 'simulacao');
const saida = process.env.PREDIO_PRINTS || path.join(testes, '..', 'dados', 'prints');
mkdirSync(saida, { recursive: true });
rmSync(path.join(dados, 'modo.json'), { force: true });
// claude falso, agenda à parte e um projeto de mentira: nada aqui gasta uso nem mexe nos seus arquivos
const projeto = mkdtempSync(path.join(tmpdir(), 'predio-prints-'));
writeFileSync(path.join(projeto, 'alvo.txt'), 'original');
execFileSync('git', ['init', '-q', projeto]);
const env = {
  ...process.env, PREDIO_PROJETO: projeto, FALSO_PROJETO: projeto, PREDIO_DADOS: dados, PREDIO_PORTA: '4318', PREDIO_PASSAGEM_MS: '6000',
  PREDIO_CLAUDE: path.join(testes, 'claude-falso.mjs'), PREDIO_SEM_GH: '1',
};
const simular = spawn('node', [path.join(testes, 'simular.mjs')], { env, stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 500));
const central = spawn('node', [path.join(testes, '..', 'central.mjs')], { env, stdio: ['ignore', 'pipe', 'inherit'] });
const chave = new Promise((ok) => central.stdout.on('data', (d) => { const m = /#chave=([0-9a-f]+)/.exec(String(d)); if (m) ok(m[1]); }));
const navegador = await chromium.launch({ channel: process.env.PREDIO_NAVEGADOR || 'chrome', args: ['--use-angle=d3d11', '--enable-gpu'] });
const confere = (ok, texto) => { console.log(`${ok ? '✔' : '✘'} ${texto}`); if (!ok) process.exitCode = 1; };
try {
  await new Promise((r) => setTimeout(r, 700));
  const pagina = await navegador.newPage({ viewport: { width: 1600, height: 900 } });
  const erros = [];
  pagina.on('pageerror', (e) => erros.push(e.message));
  pagina.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') erros.push(m.text()); });
  await pagina.goto(`http://127.0.0.1:4318/#chave=${await chave}`);
  await pagina.waitForFunction(() => window.__predio?.foto.atores.length > 0);
  const print = async (nome) => { await pagina.screenshot({ path: path.join(saida, `${nome}.png`) }); console.log('print', nome); };
  const espera = (ms) => pagina.waitForTimeout(ms);
  const janela = () => pagina.evaluate(() => window.__predio.janela);
  // onde um objeto do cenário aparece na tela (para clicar nele de verdade)
  const naTela = (tipo, nome) => pagina.evaluate(([tipo, nome]) => {
    const { predio, camera } = window.__predio;
    const alvo = tipo === 'objeto' ? predio.interativos.find((o) => o.id === nome).malhas[0] : predio.pessoas.get(nome).raiz;
    const p = alvo.getWorldPosition(alvo.position.clone());
    if (tipo === 'agente') p.y += 1.1;
    p.project(camera);
    const r = document.getElementById('cena').getBoundingClientRect();
    return [r.left + ((p.x + 1) / 2) * r.width, r.top + ((1 - p.y) / 2) * r.height];
  }, [tipo, nome]);
  const clicar = async (tipo, nome) => { const [x, y] = await naTela(tipo, nome); await pagina.mouse.click(x, y); };
  const usar = async (nome) => {
    // como quem rola a vista até o objeto: a câmera para em cima dele antes do clique
    await pagina.evaluate((n) => { const p = window.__predio; p.cam.focar(p.predio.interativos.find((o) => o.id === n).ponto, 22); }, nome);
    await espera(1800);
    const [x, y] = await naTela('objeto', nome);
    await pagina.mouse.click(x, y);
    try {
      await pagina.waitForFunction((n) => window.__predio.janela === n || (n === 'mural' && !document.getElementById('mural').hidden), nome, { timeout: 20000 });
    } catch (e) {
      await print(`falhou-${nome}`);
      console.log('falhou', nome, [x, y], await pagina.evaluate(([x, y]) => [window.__predio.apontar(x, y), window.__predio.janela, window.__predio.eu.raiz.position.toArray(), document.elementFromPoint(x, y)?.id], [x, y]));
      throw e;
    }
    await espera(700);
  };
  const fechar = () => pagina.keyboard.press('Escape');

  await espera(6000);
  await print('01-inicio-no-meu-escritorio');
  confere(await pagina.locator('#barra-limite').isVisible(), 'barra de tokens no topo');
  confere(!(await pagina.locator('aside:not(#janela)').count()), 'sem painéis laterais fixos');
  await pagina.keyboard.press('KeyV');
  await espera(2500);
  await print('02-escritorio-inteiro');
  await pagina.mouse.move(800, 450);
  for (let i = 0; i < 4; i++) { await pagina.mouse.wheel(0, -300); await espera(120); }
  await espera(1500);
  await print('03-zoom-perto');
  await pagina.keyboard.press('Space');
  await espera(1500);

  // andar: W A S D e clique no chão
  const antes = await pagina.evaluate(() => window.__predio.eu.raiz.position.toArray());
  await pagina.keyboard.down('KeyW');
  await espera(900);
  await pagina.keyboard.up('KeyW');
  await pagina.keyboard.down('KeyA');
  await espera(500);
  await pagina.keyboard.up('KeyA');
  const depois = await pagina.evaluate(() => window.__predio.eu.raiz.position.toArray());
  confere(depois[2] < antes[2] - 1 && depois[0] < antes[0], `W A S D movem (${antes.map((n) => n.toFixed(1))} → ${depois.map((n) => n.toFixed(1))})`);
  await pagina.keyboard.down('KeyW');
  await espera(4000);
  await pagina.keyboard.up('KeyW');
  const parede = await pagina.evaluate(() => window.__predio.eu.raiz.position.z);
  confere(parede > 1.9, `a parede segura (z = ${parede.toFixed(2)})`);
  await print('04-andando-com-wasd');
  await pagina.mouse.click(1100, 300);
  await espera(400);
  await print('05-clique-no-chao');
  await espera(4000);

  // clicar num agente: o que está fazendo e o histórico
  await clicar('agente', 'produtor-video');
  await pagina.waitForFunction(() => window.__predio.janela === 'agente');
  await espera(1800);
  await print('06-agente-escolhido');
  confere(await pagina.locator('#detalhe').getByText('O que fez').isVisible(), 'janela do agente mostra o histórico');
  await fechar();
  await pagina.keyboard.press('Space');

  // quadros do hall
  await usar('estatisticas');
  await print('07-quadro-estatisticas');
  confere(await pagina.locator('#numeros').getByText('Tarefas concluídas').isVisible(), 'estatísticas com o resumo do dia');
  await fechar();
  await usar('tokens');
  await print('08-quadro-tokens');
  await fechar();
  await usar('mural');
  await pagina.locator('.mural-cartao').first().waitFor();
  await print('09-mural');
  await pagina.locator('.mural-filtros select').nth(1).selectOption('reprovada');
  await print('10-mural-filtro');
  await pagina.locator('.mural-filtros select').nth(1).selectOption('');
  await fechar();

  // interruptor: ligar, escolher tarefas paradas, excluir
  await usar('interruptor');
  await print('11-interruptor');
  await pagina.locator('#interruptor-central').getByRole('button', { name: '⏻ LIGAR' }).click();
  await pagina.locator('#dialogo input[type=checkbox]').first().check();
  await pagina.locator('#dialogo input[type=checkbox]').nth(1).check();
  await print('12-ligar-escolher-tarefas');
  await pagina.locator('#dialogo').getByRole('button', { name: '🗑 Excluir', exact: true }).nth(2).click();
  await espera(400);
  await print('13-excluir-confirmacao');
  await pagina.getByRole('button', { name: 'Sim, excluir' }).click();
  await espera(800);
  await pagina.getByRole('button', { name: 'Cancelar' }).click();
  // som e voz
  const som = await pagina.locator('#som').textContent();
  await pagina.locator('#som').click();
  confere((await pagina.locator('#som').textContent()) !== som, 'botão de voz e som alterna');
  await pagina.locator('#som').click();
  await fechar();

  // minha mesa: ligar e mandar uma tarefa que pede aprovação
  await usar('mesa');
  await print('14-minha-mesa');
  await pagina.getByRole('switch').click();
  await espera(800);
  await print('15-aprovacao-automatica');
  await pagina.getByRole('switch').click();
  await pagina.locator('#tarefas-central').getByRole('button', { name: '⏻ Ligar e escolher tarefas' }).click();
  await pagina.locator('#dialogo select').selectOption('testador-desempenho');
  await pagina.locator('#dialogo textarea').fill('aprovar');
  await pagina.evaluate(() => { window.__apitos = 0; });
  await pagina.getByRole('button', { name: 'Ligar e enviar esta mensagem' }).click();
  await fechar();
  // sai da mesa e volta pelo aviso da barra
  await pagina.mouse.click(1000, 250);
  await pagina.locator('#aviso-aprovacao').waitFor({ state: 'visible', timeout: 20000 });
  await espera(1200);
  await print('16-aviso-de-aprovacao-na-barra');
  await pagina.locator('#aviso-aprovacao').click();
  await pagina.waitForFunction(() => window.__predio.janela === 'mesa', null, { timeout: 20000 });
  await espera(900);
  await print('17-aviso-leva-a-mesa');
  confere(await pagina.getByRole('button', { name: '✔ Aprovar (só esta vez)' }).isVisible(), 'pedido de aprovação na mesa');
  await pagina.getByRole('button', { name: '✘ Negar' }).click();
  await espera(2000);
  confere(await pagina.locator('#aviso-aprovacao').isHidden(), 'aviso some depois de decidir');
  await pagina.locator('#tarefas-central').getByRole('button', { name: '➕ Nova tarefa' }).click();
  await print('18-nova-tarefa');
  await pagina.getByRole('button', { name: 'Cancelar' }).click();
  await fechar();

  // uma entrega acontece agora: balão, aviso na barra e voz
  await pagina.evaluate(() => {
    window.__falas = [];
    const falar = speechSynthesis.speak.bind(speechSynthesis);
    speechSynthesis.speak = (u) => { window.__falas.push(u.text); falar(u); };
  });
  const entrega = (ev, extra) => appendFileSync(path.join(dados, 'eventos.jsonl'), JSON.stringify({ t: Date.now(), ev, s: 'ao-vivo', tarefa: 'ao-vivo', ...extra }) + '\n');
  entrega('UserPromptSubmit', { ag: 'produtor-video', desc: 'Monte o vídeo dos planetas.' });
  await espera(900);
  entrega('TarefaFim', { ag: 'produtor-video', texto: 'TÍTULO: vídeo dos planetas\nRESUMO: O vídeo está pronto.\nPROBLEMAS: nenhum\nSITUAÇÃO: aguardando sua aprovação' });
  await pagina.locator('.aviso-entrega').first().waitFor();
  await pagina.evaluate(() => window.__predio.cam.focar(window.__predio.predio.pessoas.get('produtor-video').raiz.position, 20));
  await espera(1800);
  await print('19-entrega');
  console.log('falas:', await pagina.evaluate(() => window.__falas));

  // reunião
  await pagina.keyboard.press('Space');
  await usar('reuniao');
  await print('20-sala-de-reuniao');
  await pagina.locator('#reuniao-central').getByRole('button', { name: '🗣 Iniciar reunião' }).click();
  await espera(3500);
  await print('21-indo-para-a-reuniao');
  await pagina.waitForFunction(() => window.__predio.reuniao.chegaram && window.__predio.reuniao.falando, null, { timeout: 40000 });
  await espera(2500);
  await print('22-reuniao');
  await pagina.getByRole('button', { name: 'Próximo ▶' }).click();
  await espera(600);
  await pagina.getByRole('button', { name: 'Pular para o fim' }).click();
  await pagina.locator('#reuniao select').selectOption('revisor-conteudo');
  await pagina.locator('#reuniao textarea').fill('Qual foi o problema?');
  await pagina.getByRole('button', { name: 'Perguntar', exact: true }).click();
  await espera(2500);
  await print('23-pergunta');
  await pagina.locator('#reuniao-central').getByRole('button', { name: '⏹ Encerrar reunião' }).click();
  await espera(8000);
  await print('24-de-volta');

  // emergência: Ctrl+Shift+X pede confirmação e desliga
  await pagina.evaluate(() => window.__predio.abrirJanela('interruptor'));
  if (await pagina.locator('#interruptor-central').getByRole('button', { name: '⏻ LIGAR' }).isVisible()) {
    await pagina.locator('#interruptor-central').getByRole('button', { name: '⏻ LIGAR' }).click();
    await pagina.getByRole('button', { name: 'Só ligar (para a agenda rodar)' }).click();
    await espera(1500);
  }
  await fechar();
  await pagina.keyboard.press('Control+Shift+KeyX');
  await pagina.locator('#emergencia[open]').waitFor();
  await print('25-emergencia');
  await pagina.locator('#emergencia-sim').click();
  await espera(2000);
  await pagina.evaluate(() => window.__predio.abrirJanela('interruptor'));
  await espera(500);
  await print('26-desligada-pela-emergencia');
  confere(await pagina.locator('#interruptor-central').getByRole('button', { name: '⏻ LIGAR' }).isVisible(), 'emergência desligou a central');
  await fechar();

  // agenda e filtros na mesa; uma tarefa que cria arquivos e o desfazer pelo mural
  await usar('mesa');
  await pagina.locator('#agenda').scrollIntoViewIfNeeded();
  await print('27-mesa-agenda-e-filtros');
  await pagina.locator('#tarefas-central').getByRole('button', { name: '⏻ Ligar e escolher tarefas' }).click();
  await pagina.getByRole('button', { name: 'Só ligar (para a agenda rodar)' }).click();
  await pagina.locator('#tarefas-central').getByRole('button', { name: '➕ Nova tarefa' }).click();
  await pagina.locator('#dialogo select').selectOption('roteirista');
  await pagina.locator('#dialogo textarea').fill('criar os arquivos');
  await pagina.getByRole('button', { name: 'Enviar', exact: true }).click();
  await espera(5000);
  await fechar();
  await usar('mural');
  const cartaoDe = (titulo) => pagina.locator('.mural-cartao', { hasText: titulo }).first();
  await cartaoDe('criar os arquivos').getByRole('button', { name: '↩ Desfazer esta tarefa' }).click();
  await pagina.locator('.confirmar-desfazer').waitFor();
  await print('28-desfazer');
  await pagina.getByRole('button', { name: 'Sim, desfazer' }).click();
  await espera(1500);
  await print('29-desfeita');
  await fechar();
  await pagina.keyboard.press('Control+Shift+KeyX');
  await pagina.locator('#emergencia-sim').click();
  await espera(1000);

  const quadros = await pagina.evaluate(() => window.__predio.quadros);
  await espera(3000);
  console.log(await pagina.evaluate((a) => {
    const p = window.__predio;
    const gl = p.renderer.getContext();
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    return { quadrosPorSegundo: Math.round((p.quadros - a) / 3), desenhos: p.renderer.info.render.calls, triangulos: p.renderer.info.render.triangles, placa: ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : '?' };
  }, quadros));
  console.log('erros no console:', erros.length ? erros : 'nenhum');
} finally {
  await navegador.close();
  central.kill();
  simular.kill();
  rmSync(projeto, { recursive: true, force: true });
}
