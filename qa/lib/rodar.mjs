// Roda os scripts de teste de uma área e mostra só o que falhou.
//   node qa/lib/rodar.mjs <area> [url do jogo]
// Cada qa/<area>/scripts/check-*.mjs sai com 0 (passou) ou outro código (falhou).
import { spawnSync } from 'node:child_process';
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const QA = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [area, url] = process.argv.slice(2);
if (!area) { console.error('uso: node qa/lib/rodar.mjs <area> [url]'); process.exit(2); }
const scripts = path.join(QA, area, 'scripts');
let checks = [];
try { checks = readdirSync(scripts).filter((f) => /^check-.*\.mjs$/.test(f)).sort(); } catch { /* área nova */ }
if (!checks.length) { console.log(`SEM SCRIPTS em qa/${area}/scripts/: escreva os check-*.mjs desta área.`); process.exit(3); }

const tmp = path.join(QA, area, 'tmp');
mkdirSync(tmp, { recursive: true });
const falhas = [];
for (const check of checks) {
  const r = spawnSync(process.execPath, [path.join(scripts, check)], {
    cwd: path.resolve(QA, '..'), encoding: 'utf8', timeout: 10 * 60_000, maxBuffer: 2e7,
    env: { ...process.env, ...(url && { DERIVA_URL: url }) },
  });
  const saida = `${r.stdout ?? ''}${r.stderr ?? ''}${r.error ? r.error.message : ''}`;
  const log = path.join(tmp, check.replace('.mjs', '.log'));
  writeFileSync(log, saida);
  if (r.status !== 0) falhas.push({ check, fim: saida.trim().split('\n').slice(-20).join('\n'), log });
}
console.log(`${checks.length - falhas.length} passaram, ${falhas.length} falharam.`);
for (const f of falhas) console.log(`\n=== FALHOU ${f.check} (log completo: ${path.relative(path.resolve(QA, '..'), f.log).replaceAll('\\', '/')})\n${f.fim}`);
process.exit(falhas.length ? 1 : 0);
