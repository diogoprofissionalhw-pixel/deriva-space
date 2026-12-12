// Encerra uma tarefa junto com os processos filhos. Só mexe em descendentes do que a central abriu.
import { execFile, execFileSync } from 'node:child_process';

const WIN = process.platform === 'win32';
const CONSULTA = 'Get-CimInstance Win32_Process | ForEach-Object { "{0},{1},{2}" -f $_.ProcessId,$_.ParentProcessId,$(if ($_.CreationDate) { $_.CreationDate.Ticks } else { 0 }) }';
const ARGS = ['-NoProfile', '-NonInteractive', '-Command', CONSULTA];

function ler(saida) {
  return saida.split(/\r?\n/).filter(Boolean).map((l) => {
    const [pid, pai, inicio] = l.trim().split(',');
    return { pid: Number(pid), pai: Number(pai), inicio };
  });
}
const listar = () => new Promise((ok) => {
  const [cmd, args] = WIN ? ['powershell.exe', ARGS] : ['ps', ['-A', '-o', 'pid=,ppid=']];
  execFile(cmd, args, { windowsHide: true, maxBuffer: 4e6 }, (e, out) => {
    ok(e ? [] : ler(WIN ? out : out.replace(/^\s+/gm, '').replace(/ +/g, ',')));
  });
});
function listarJa() {
  try {
    const [cmd, args] = WIN ? ['powershell.exe', ARGS] : ['ps', ['-A', '-o', 'pid=,ppid=']];
    const out = execFileSync(cmd, args, { windowsHide: true, maxBuffer: 4e6, encoding: 'utf8' });
    return ler(WIN ? out : out.replace(/^\s+/gm, '').replace(/ +/g, ','));
  } catch { return []; }
}

/** Acrescenta em `vistos` (pid → início) os descendentes de `raiz` e dos já vistos. */
function acrescentar(lista, raiz, vistos) {
  const vivos = new Map(lista.map((p) => [p.pid, p]));
  const familia = new Set([raiz]);
  for (const [pid, inicio] of vistos) if (vivos.get(pid)?.inicio === inicio) familia.add(pid);
  for (let achou = true; achou;) {
    achou = false;
    for (const p of lista) if (!familia.has(p.pid) && familia.has(p.pai)) { familia.add(p.pid); achou = true; }
  }
  for (const pid of familia) if (vivos.has(pid) && !vistos.has(pid)) vistos.set(pid, vivos.get(pid).inicio);
  return vistos;
}

/** Anota a família de um processo enquanto ele vive, para achar filhos que fiquem órfãos. */
export async function anotarFamilia(raiz, vistos) {
  acrescentar(await listar(), raiz, vistos);
}

function matarUm(pid) {
  try {
    if (WIN) execFileSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
    else process.kill(pid, 'SIGKILL');
  } catch { /* já morreu */ }
}

/**
 * Mata a árvore de `raiz` (se ainda viva) e tudo que já foi visto nela.
 * Um pid só é morto se o horário de início bater: o sistema reaproveita números.
 */
export function matarFamilia(raiz, vistos, raizViva = true) {
  if (raizViva) {
    acrescentar(listarJa(), raiz, vistos);
    matarUm(raiz);
  }
  const vivos = new Map(listarJa().map((p) => [p.pid, p.inicio]));
  for (const [pid, inicio] of vistos) if (pid !== process.pid && vivos.get(pid) === inicio) matarUm(pid);
}
