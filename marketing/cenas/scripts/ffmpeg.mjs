// Acha o ffmpeg: --ffmpeg, variável FFMPEG, PATH ou o que vem com o CapCut.
import fs from 'fs'; import path from 'path'; import { spawnSync } from 'child_process';

export function acharFfmpeg(informado) {
  const capcut = path.join(process.env.LOCALAPPDATA || '', 'CapCut', 'Apps');
  const versoes = fs.existsSync(capcut)
    ? fs.readdirSync(capcut).sort((a, b) => b.localeCompare(a, undefined, { numeric: true })).map((v) => path.join(capcut, v, 'ffmpeg.exe'))
    : [];
  const achado = [informado, process.env.FFMPEG, 'ffmpeg', ...versoes].filter(Boolean)
    .find((c) => spawnSync(c, ['-version']).status === 0);
  if (!achado) throw new Error('ffmpeg não encontrado. Informe --ffmpeg <caminho> ou a variável FFMPEG.');
  return achado;
}
