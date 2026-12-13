// Renderiza o vídeo de um tema e confere o resultado. Não monta nada por conta própria:
// roda o render.mjs que a skill de motion escreveu em marketing/videos/<tema>/.
// Uso: node marketing/scripts/montar-video.mjs <tema> [--previa 2.5,5.8]
import fs from 'fs'; import path from 'path'; import { spawnSync } from 'child_process';
import { fileURLToPath } from 'url';
import { conferir } from './conferir-arquivos.mjs';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const [tema, ...opcoes] = process.argv.slice(2);
const falhar = (msg) => { console.log(`FALHOU: ${msg}`); process.exit(1); };

if (!/^[\w-]+$/.test(tema ?? '')) falhar('informe o tema, ex.: 2026-12-13-atmosfera');
const render = path.join(RAIZ, 'marketing', 'videos', tema, 'render.mjs');
if (!fs.existsSync(render)) falhar(`falta marketing/videos/${tema}/render.mjs (escrito com a skill de motion)`);
const cenas = path.join(RAIZ, 'marketing', 'cenas', tema);
if (fs.existsSync(cenas) && !conferir([cenas])) process.exit(1);

const r = spawnSync(process.execPath, [render, ...opcoes], { cwd: RAIZ, stdio: 'inherit' });
if (r.status !== 0) falhar(`o render saiu com código ${r.status}`);
if (!opcoes.includes('--previa') && !conferir([tema])) process.exit(1);
