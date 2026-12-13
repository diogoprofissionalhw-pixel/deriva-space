// Acha o ffmpeg/ffprobe oficiais (winget: Gyan.FFmpeg). Sem caminho por parâmetro nem variável:
// os scripts daqui rodam sem pedir aprovação, então não podem rodar um programa qualquer.
import fs from 'fs'; import path from 'path'; import { spawnSync } from 'child_process';

function achar(nome) {
  const links = [process.env.ProgramFiles, process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Microsoft')]
    .filter(Boolean).map((base) => path.join(base, 'WinGet', 'Links', `${nome}.exe`)).filter((f) => fs.existsSync(f));
  const achado = [nome, ...links].find((c) => spawnSync(c, ['-version']).status === 0);
  if (!achado) throw new Error(`${nome} não encontrado. Instale com "winget install Gyan.FFmpeg --scope machine" e abra um terminal novo.`);
  return achado;
}

export const acharFfmpeg = () => achar('ffmpeg');
export const acharFfprobe = () => achar('ffprobe');
