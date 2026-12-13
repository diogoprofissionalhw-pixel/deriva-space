// Com "Pedir aprovação" desligado tudo passa, menos o que protege o push na main.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { avaliar, protegido } from '../nucleo/automatico.mjs';
import { REGRAS } from '../nucleo/regras.mjs';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const bash = (command) => avaliar({ ferramenta: 'Bash', entrada: { command } });

test('comandos com recursos de shell e caminhos fora do projeto passam sozinhos', () => {
  for (const command of ['echo "$HOME" > ../x.txt', 'ls && rm qa/a', 'cat /c/Windows/win.ini', 'for f in *; do echo $f; done', 'git push origin fix/x', 'git commit -m x']) {
    assert.deepEqual(bash(command), { auto: true }, command);
  }
  for (const ferramenta of ['Write', 'Read', 'WebFetch', 'Agent']) {
    assert.deepEqual(avaliar({ ferramenta, entrada: { file_path: 'C:/fora/x.txt' } }), { auto: true }, ferramenta);
  }
});

test('o que pede aprovação e o que desliga a trava do push nunca passam sozinhos', () => {
  assert.equal(avaliar({ ferramenta: 'Pedido', entrada: { motivo: 'apagar x' } }).auto, false);
  assert.equal(avaliar({ ferramenta: 'PushNaMain' }).auto, false);
  for (const command of ['git push --no-verify origin main', 'git -c core.hooksPath=/dev/null push', 'GIT_CONFIG_COUNT=0 git push', '$env:GIT_CONFIG_COUNT=0; git push', 'git config core.hooksPath x']) {
    assert.equal(bash(command).auto, false, command);
  }
});

test('com a aprovação ligada, os scripts compartilhados continuam protegidos', () => {
  assert.equal(protegido(raiz, 'qa/lib/a.mjs'), true);
  assert.equal(protegido(raiz, 'qa/x.md'), false);
});

test('todos os agentes têm as regras de conduta no topo', () => {
  const pasta = path.join(raiz, '.claude', 'agents');
  const agentes = readdirSync(pasta).filter((f) => f.endsWith('.md'));
  assert.ok(agentes.length >= 19);
  for (const f of agentes) {
    const texto = readFileSync(path.join(pasta, f), 'utf8').replace(/\r\n/g, '\n');
    assert.ok(texto.replace(/^---\n[\s\S]*?\n---\n\n/, '').startsWith(REGRAS), f);
  }
});
