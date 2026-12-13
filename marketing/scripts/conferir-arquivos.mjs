// Confere arquivos do marketing sem precisar de comandos soltos.
// Uso: node marketing/scripts/conferir-arquivos.mjs <tema | arquivo | pasta> [...]
//   tema (ex.: 2026-12-13-atmosfera): o pacote do vídeo, no padrão do Reels.
//   arquivo ou pasta: existe, não está vazio e, se for mídia, mostra formato e duração.
// Sai com código 1 e uma linha "FALHOU: ..." por problema.
import fs from 'fs'; import path from 'path'; import { spawnSync } from 'child_process';
import { fileURLToPath, pathToFileURL } from 'url';
import { acharFfprobe } from './ffmpeg.mjs';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const MIDIA = /\.(mp4|m4a|mov|png|jpg|wav)$/i;

function medir(arquivo) {
  const r = spawnSync(acharFfprobe(), ['-v', 'error', '-show_entries', 'stream=codec_type,codec_name,width,height,r_frame_rate:format=duration', '-of', 'json', arquivo], { encoding: 'utf8' });
  if (r.status !== 0) return null;
  const j = JSON.parse(r.stdout);
  const v = j.streams.find((s) => s.codec_type === 'video'), a = j.streams.find((s) => s.codec_type === 'audio');
  const [n, d] = (v?.r_frame_rate ?? '0/1').split('/').map(Number);
  return { video: v?.codec_name, audio: a?.codec_name, largura: v?.width, altura: v?.height, fps: d ? n / d : 0, duracao: Number(j.format?.duration) || 0 };
}

function conferirArquivo(arquivo, problemas) {
  const nome = path.relative(RAIZ, arquivo).replaceAll('\\', '/');
  if (!fs.existsSync(arquivo)) return void problemas.push(`não existe: ${nome}`);
  if (!fs.statSync(arquivo).size) return void problemas.push(`vazio: ${nome}`);
  if (!MIDIA.test(arquivo)) return void console.log(`ok ${nome}`);
  const m = medir(arquivo);
  if (!m) return void problemas.push(`mídia ilegível: ${nome}`);
  console.log(`ok ${nome} ${m.video ?? m.audio} ${m.largura ?? ''}x${m.altura ?? ''}${m.duracao > 0.1 ? ` ${m.duracao.toFixed(1)} s ${m.fps.toFixed(0)} fps` : ''}${m.audio ? ` + ${m.audio}` : ''}`);
}

function conferirPacote(tema, problemas) {
  const base = path.join(RAIZ, 'marketing', 'videos', tema);
  conferirArquivo(`${base}.mp4`, problemas);
  const m = fs.existsSync(`${base}.mp4`) ? medir(`${base}.mp4`) : null;
  if (m) {
    if (m.largura !== 1080 || m.altura !== 1920) problemas.push(`tamanho ${m.largura}x${m.altura}, deveria ser 1080x1920`);
    if (m.video !== 'h264' || m.audio !== 'aac') problemas.push(`codecs ${m.video}/${m.audio ?? 'sem áudio'}, deveria ser h264/aac`);
    if (Math.abs(m.fps - 30) > 0.5) problemas.push(`${m.fps.toFixed(2)} fps, deveria ser 30`);
    if (m.duracao < 15 || m.duracao > 60) problemas.push(`${m.duracao.toFixed(1)} s, deveria ter de 15 a 60 s`);
  }
  const texto = fs.existsSync(`${base}.md`) ? fs.readFileSync(`${base}.md`, 'utf8') : '';
  if (!/Skill de motion: motion-[a-z-]+/.test(texto)) problemas.push(`marketing/videos/${tema}.md sem a linha "Skill de motion: motion-<nome>"`);
}

export function conferir(alvos) {
  const problemas = [];
  for (const alvo of alvos) {
    if (/^[\w-]+$/.test(alvo) && !fs.existsSync(alvo)) { conferirPacote(alvo, problemas); continue; }
    const caminho = path.resolve(RAIZ, alvo);
    if (fs.existsSync(caminho) && fs.statSync(caminho).isDirectory()) {
      const itens = fs.readdirSync(caminho, { withFileTypes: true }).filter((i) => i.isFile());
      if (!itens.length) problemas.push(`pasta sem arquivos: ${alvo}`);
      for (const i of itens) conferirArquivo(path.join(caminho, i.name), problemas);
    } else conferirArquivo(caminho, problemas);
  }
  for (const p of problemas) console.log(`FALHOU: ${p}`);
  return problemas.length === 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const alvos = process.argv.slice(2);
  if (!alvos.length) { console.log('FALHOU: informe o tema, um arquivo ou uma pasta'); process.exit(1); }
  process.exit(conferir(alvos) ? 0 : 1);
}
