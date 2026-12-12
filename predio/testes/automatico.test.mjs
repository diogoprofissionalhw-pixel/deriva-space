// O que passa sozinho e o que sempre vai para a mesa.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { avaliar } from '../nucleo/automatico.mjs';

const raiz = mkdtempSync(path.join(tmpdir(), 'predio-auto-'));
after(() => rmSync(raiz, { recursive: true, force: true }));
const escrever = (arquivo, texto = '') => {
  const f = path.join(raiz, arquivo);
  mkdirSync(path.dirname(f), { recursive: true });
  writeFileSync(f, texto);
};
escrever('qa/scripts/ok.mjs', "import { x } from '../lib/a.mjs';");
escrever('qa/lib/a.mjs', 'export const x = 1;');
escrever('qa/scripts/empurra.mjs', "spawnSync('git', ['push']);");
escrever('qa/scripts/indireto.mjs', "import './empurra.mjs';");
escrever('marketing/postar.mjs', "fetch('https://graph.facebook.com/v1/media')");

const bash = (command) => avaliar({ ferramenta: 'Bash', entrada: { command }, raiz });
const ps = (command) => avaliar({ ferramenta: 'PowerShell', entrada: { command }, raiz });

test('rotina passa', () => {
  for (const c of [
    'npm run dev', 'npm test', 'npm run build', 'npm install --no-package-lock', 'npm install -D sharp', 'npm i --save-dev @types/node@22 --no-save',
    'node qa/scripts/ok.mjs', 'node qa/scripts/ok.mjs http://localhost:8080 --saida qa/x/y.png', 'cd qa/scripts && node ok.mjs',
    'ls -la src', 'cat AGENTS.md | head -n 20', 'git status', 'git log --oneline -5 2>&1', 'mkdir -p marketing/cenas/hoje', 'npx tsc --noEmit',
  ]) assert.deepEqual(bash(c), { auto: true }, c);
  assert.deepEqual(ps('Get-Content qa\\lib\\a.mjs'), { auto: true });
  for (const file_path of ['marketing/a.md', path.join(raiz, 'qa', 'novo.md')]) {
    assert.deepEqual(avaliar({ ferramenta: 'Write', entrada: { file_path }, raiz }), { auto: true }, file_path);
  }
});

test('npm test lê os testes das pastas dos agentes antes', () => {
  assert.equal(bash('npm test').auto, true);
  escrever('qa/x.test.mjs', "spawnSync('git', ['push']);");
  assert.equal(bash('npm test').auto, false);
  assert.equal(bash('npx vitest run').auto, false);
  rmSync(path.join(raiz, 'qa/x.test.mjs'));
});

test('o que é do dono vai para a mesa', () => {
  for (const c of [
    // publicar, git, PR e issue
    'git push origin main', 'git merge fix/x', 'git commit -am x', 'git -c core.pager=calc log', 'git diff --output=src/x', 'gh pr create', 'gh issue create', 'npm publish',
    'node marketing/postar.mjs', 'node qa/scripts/empurra.mjs', 'node qa/scripts/indireto.mjs', 'curl -X POST https://exemplo.com',
    // apagar e mover
    'rm qa/scripts/ok.mjs', 'mv qa/a qa/b', 'git clean -fd', 'find qa -delete',
    // src/ e fora do projeto
    'mkdir src/novo', 'node src/x.mjs', 'node qa/scripts/ok.mjs --saida src/x.js', 'node qa/scripts/ok.mjs https://exemplo.com',
    'cat ../outro.txt', 'cat /etc/passwd', 'cat ~/x', 'cd .. && ls', 'npm install -g pm2', 'npm install -D github:a/b', 'npm install left-pad', 'npx playwright install',
    // atalhos para rodar o que não foi lido
    'cd qa && npm run dev', 'cd marketing && npm test', 'cd qa && npx tsc --noEmit',
    // senhas
    'cat .env', 'echo TOKEN', 'cat .git/config',
    // escondido no meio
    'ls && git push', 'ls; rm x', 'ls | xargs rm', 'echo $(git push)', 'echo "$HOME"', 'echo oi > src/a.ts', 'ls & git push', 'node -e "1"',
    'node --import ./x.mjs qa/scripts/ok.mjs', 'ls\ngit push', 'echo `git push`', 'r\\m x', 'npm run dev -- --config qa/x.js', 'node --test qa/*.mjs',
  ]) assert.equal(bash(c).auto, false, c);
  for (const c of ['Remove-Item qa\\lib\\a.mjs', '& git push', 'Get-Content qa\\a,C:\\Windows\\win.ini', 'Get-Content $env:USERPROFILE\\x']) {
    assert.equal(ps(c).auto, false, c);
  }
  for (const file_path of ['src/game/main.ts', 'package.json', '.claude/settings.json', 'predio/central.mjs', 'qa/../src/a.ts', 'marketing/.env', path.join(tmpdir(), 'x.txt')]) {
    assert.equal(avaliar({ ferramenta: 'Edit', entrada: { file_path }, raiz }).auto, false, file_path);
  }
  for (const ferramenta of ['WebFetch', 'WebSearch', 'mcp__gmail__send_message', 'Agent']) {
    assert.equal(avaliar({ ferramenta, raiz }).auto, false, ferramenta);
  }
});
