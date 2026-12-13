// Ponto de restauração num projeto de mentira.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { Restauracao } from '../nucleo/restauracao.mjs';

const base = mkdtempSync(path.join(tmpdir(), 'predio-rest-'));
after(() => rmSync(base, { recursive: true, force: true }));
const projeto = path.join(base, 'projeto');
const escrever = (arquivo, texto) => {
  mkdirSync(path.dirname(path.join(projeto, arquivo)), { recursive: true });
  writeFileSync(path.join(projeto, arquivo), texto);
};
const ler = (arquivo) => readFileSync(path.join(projeto, arquivo), 'utf8');
const existe = (arquivo) => existsSync(path.join(projeto, arquivo));
const git = (...args) => execFileSync('git', ['-C', projeto, '-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { encoding: 'utf8' });

test('desfazer volta só o que a tarefa mexeu, inclusive vídeos ignorados pelo git', () => {
  escrever('.gitignore', 'marketing/**/*.mp4\nmarketing/trabalho/\n');
  escrever('src/jogo.ts', 'um\r\ndois\r\n');
  escrever('marketing/videos/v.mp4', 'video original');
  escrever('qa/apagado.md', 'volta');
  git('init', '-q');
  git('add', '-A');
  git('commit', '-qm', 'x');
  escrever('src/meu.ts', 'mudança minha, sem commit');
  const estado = git('status', '--porcelain');

  const r = new Restauracao({ projeto, dados: path.join(base, 'dados') });
  r.antes('t1');
  assert.equal(git('status', '--porcelain'), estado, 'a foto não mexe no seu stage');

  // a "tarefa"
  escrever('src/jogo.ts', 'estragado');
  escrever('marketing/videos/v.mp4', 'video novo');
  escrever('qa/novo.md', 'criado');
  escrever('marketing/trabalho/temp.txt', 'temporário');
  rmSync(path.join(projeto, 'qa/apagado.md'));
  escrever('qa/depois.md', 'da tarefa');
  r.depois('t1');
  escrever('qa/depois.md', 'mudei depois');
  escrever('qa/outro.md', 'meu, depois da tarefa');

  // uma central nova acha os mesmos pontos
  const outra = new Restauracao({ projeto, dados: path.join(base, 'dados') });
  assert.equal(outra.tem('t1'), true);
  assert.deepEqual(outra.mudancas('t1').arquivos.map((a) => [a.arquivo, a.acao, Boolean(a.pulado)]), [
    ['marketing/videos/v.mp4', 'voltar', false], ['qa/apagado.md', 'recriar', false], ['qa/depois.md', 'apagar', true],
    ['qa/novo.md', 'apagar', false], ['src/jogo.ts', 'voltar', false],
  ]);
  assert.deepEqual(outra.desfazer('t1'), { feitos: 4, pulados: 1 });
  assert.equal(ler('src/jogo.ts'), 'um\r\ndois\r\n');
  assert.equal(ler('marketing/videos/v.mp4'), 'video original');
  assert.equal(ler('qa/apagado.md'), 'volta');
  assert.equal(existe('qa/novo.md'), false);
  assert.equal(ler('qa/depois.md'), 'mudei depois');
  assert.equal(ler('src/meu.ts'), 'mudança minha, sem commit');
  assert.ok(existe('qa/outro.md') && existe('marketing/trabalho/temp.txt'));
  assert.equal(outra.desfeita('t1'), true);
  assert.equal(git('branch', '--list').trim().split('\n').length, 1, 'não cria branch');
});
