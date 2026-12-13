// O que passa sozinho e o que sempre vai para a mesa.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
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
escrever('qa/scripts/ok.mjs', "import { x } from '../apoio/a.mjs';");
escrever('qa/apoio/a.mjs', 'export const x = 1;');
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

const agentePode = (ferramenta, entrada, agente) => avaliar({ ferramenta, entrada, raiz, agente }).auto;

test('ffmpeg oficial: só para os agentes de vídeo, gravando só em marketing/ e qa/', () => {
  const rodar = (resto, agente = 'produtor-video', programa = 'ffmpeg') => agentePode('Bash', { command: `${programa} ${resto}` }, agente);
  for (const c of [
    '-hide_banner -encoders', '-v error -y -ss 1.5 -i marketing/a.mp4 -frames:v 1 -vf scale=216:-1 marketing/fin-%d.png',
    '-f lavfi -i "sine=frequency=200:duration=2" -c:a aac qa/som.m4a', '-i marketing/a.mp4 -f null -',
  ]) assert.equal(rodar(c), true, c);
  for (const c of [
    '-i marketing/a.mp4 src/b.mp4', '-i ../fora.mp4 marketing/b.mp4', '-i https://exemplo.com/a.mp4 marketing/b.mp4',
    '-i marketing/a.mp4 -vf "metadata=print:file=src/x" marketing/b.mp4', '-i marketing/a.mp4 -f tee "[f=mp4]src/x.mp4"',
    '-i marketing/a.mp4 -passlogfile src/x marketing/b.mp4', '-i marketing/a.mp4 ../b.mp4', '-f lavfi -i "movie=/etc/passwd" marketing/b.mp4',
    '-i marketing/a.mp4 marketing/scripts/b.mp4',
  ]) assert.equal(rodar(c), false, c);
  const simples = '-i marketing/a.mp4 marketing/b.mp4';
  assert.equal(rodar(simples, 'captador-cenas'), true);
  for (const agente of ['roteirista', 'revisor-conteudo', 'orquestrador', '']) assert.equal(rodar(simples, agente), false, agente);
  const oficial = path.join(process.env.ProgramFiles ?? 'C:/Program Files', 'WinGet', 'Links', 'ffmpeg.exe').replaceAll('\\', '/');
  if (process.platform === 'win32') assert.equal(rodar(simples, 'produtor-video', `"${oficial}"`), true);
  for (const outro of ['ffplay', '"C:/outro/ffmpeg.exe"', '"C:/Users/x/AppData/Local/CapCut/Apps/9.4/ffmpeg.exe"', 'marketing/ffmpeg.exe']) {
    assert.equal(rodar(simples, 'produtor-video', outro), false, outro);
  }
});

test('skills de motion: leitura só para quem precisa, e só nas pastas motion-*', () => {
  const motion = path.join(homedir(), '.claude', 'plugins', 'synced', 'conta', 'motion-x', 'SKILL.md');
  const outra = path.join(homedir(), '.claude', 'plugins', 'synced', 'conta', 'canva', 'SKILL.md');
  for (const agente of ['diretor-marketing', 'analista-skills-video', 'produtor-video']) {
    assert.equal(agentePode('Read', { file_path: motion }, agente), true, agente);
    assert.equal(agentePode('Glob', { path: path.dirname(motion), pattern: '**/*.md' }, agente), true, agente);
    assert.equal(agentePode('Read', { file_path: outra }, agente), false, agente);
    assert.equal(agentePode('Write', { file_path: motion }, agente), false, agente);
    assert.equal(agentePode('Glob', { pattern: path.join(homedir(), '**') }, agente), false, agente);
  }
  assert.equal(agentePode('Read', { file_path: motion }, 'roteirista'), false);
  assert.equal(agentePode('Glob', { pattern: path.join(tmpdir(), '*') }, 'roteirista'), false, 'padrão absoluto para fora');
});

test('scripts compartilhados: mudar pede o dono; rodar só o que está commitado', () => {
  const git = (...args) => execFileSync('git', ['-C', raiz, '-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { stdio: 'ignore' });
  escrever('marketing/scripts/conf.mjs', 'export const x = 1;');
  escrever('marketing/scripts/montar-video.mjs', 'export const y = 1;');
  escrever('marketing/usa.mjs', "import './scripts/conf.mjs';");
  escrever('marketing/videos/tema/render.mjs', "console.log('render')");
  git('init', '-q');
  assert.equal(bash('node marketing/scripts/conf.mjs').auto, false, 'novo, sem commit');
  git('add', 'marketing', 'qa');
  git('commit', '-qm', 'x');
  assert.equal(bash('node marketing/scripts/conf.mjs').auto, true);
  assert.equal(bash('node marketing/usa.mjs').auto, true);
  assert.equal(bash('node marketing/scripts/montar-video.mjs tema').auto, true);
  escrever('marketing/videos/tema/render.mjs', "spawnSync('git', ['push']);");
  assert.equal(bash('node marketing/scripts/montar-video.mjs tema').auto, false, 'o render é lido');
  escrever('marketing/scripts/conf.mjs', 'export const x = 2;');
  assert.equal(bash('node marketing/scripts/conf.mjs').auto, false, 'alterado');
  assert.equal(bash('node marketing/usa.mjs').auto, false, 'importa um alterado');
  for (const file_path of ['marketing/scripts/conf.mjs', 'marketing/scripts/novo.mjs', 'qa/lib/a.mjs']) {
    assert.equal(agentePode('Edit', { file_path }, 'produtor-video'), false, file_path);
  }
});
