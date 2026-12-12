// Central do Prédio dos Agentes. Escuta só em 127.0.0.1.
//   node predio/central.mjs
import { closeSync, createReadStream, openSync, readSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { StringDecoder } from 'node:string_decoder';
import { fileURLToPath } from 'node:url';
import { arquivosDaPasta, lerAgentes } from './nucleo/agentes.mjs';
import { pendencias } from './nucleo/pendencias.mjs';
import { aplicar, criarEstado, diaDe, fotografar } from './nucleo/estado.mjs';

const PREDIO = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.resolve(PREDIO, '..');
const PORTA = Number(process.env.PREDIO_PORTA) || 4317;
const EVENTOS = path.join(process.env.PREDIO_DADOS || path.join(PREDIO, 'dados'), 'eventos.jsonl');

const agentes = lerAgentes(RAIZ);
let estado = criarEstado(agentes);
let lido = 0;
let resto = '';
let decodificador = new StringDecoder('utf8');

/** Lê só o que entrou no arquivo desde a última vez. */
function acompanhar() {
  let tamanho;
  try { tamanho = statSync(EVENTOS).size; } catch { return; }
  if (tamanho < lido) { lido = 0; resto = ''; decodificador = new StringDecoder('utf8'); } // o arquivo foi trocado
  if (tamanho === lido) return;
  const fd = openSync(EVENTOS, 'r');
  try {
    const buf = Buffer.alloc(tamanho - lido);
    const n = readSync(fd, buf, 0, buf.length, lido);
    lido += n;
    const linhas = (resto + decodificador.write(buf.subarray(0, n))).split('\n');
    resto = linhas.pop();
    const eventos = [];
    for (const l of linhas) { try { eventos.push(JSON.parse(l)); } catch { /* linha cortada */ } }
    for (const ev of eventos.sort((a, b) => a.t - b.t)) aplicar(estado, ev);
  } finally { closeSync(fd); }
}

function foto() {
  const agora = Date.now();
  const pastas = new Map(agentes.map((a) => [a.nome, a]));
  const atores = fotografar(estado, agora).map((a) => ({
    ...a,
    descricao: pastas.get(a.id)?.descricao,
    pasta: arquivosDaPasta(RAIZ, pastas.get(a.id)?.saida),
  }));
  const hoje = estado.dia.data === diaDe(agora) ? estado.dia : { concluidas: 0, erros: 0 };
  const resumo = {
    concluidas: hoje.concluidas,
    erros: hoje.erros,
    trabalhando: atores.filter((a) => a.estado === 'trabalhando').length,
    esperando: atores.filter((a) => a.estado === 'esperando').length,
    ...pendencias(RAIZ),
  };
  return { agora, atores, resumo };
}

const ouvintes = new Set();
let ultima = '';
let atual = foto();
setInterval(() => {
  try {
    acompanhar();
    atual = foto();
    const corpo = JSON.stringify([atual.atores, atual.resumo]);
    if (corpo === ultima) return;
    ultima = corpo;
    for (const r of ouvintes) r.write(`data: ${JSON.stringify(atual)}\n\n`);
  } catch (e) { console.error('erro ao ler eventos:', e.message); }
}, 700);

const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css' };
const PASTAS = [
  ['/vendor/three/build/', path.join(RAIZ, 'node_modules', 'three', 'build')],
  ['/vendor/three/addons/', path.join(RAIZ, 'node_modules', 'three', 'examples', 'jsm')],
  ['/', path.join(PREDIO, 'web')],
];

function servirArquivo(url, res) {
  const [prefixo, pasta] = PASTAS.find(([p]) => url.startsWith(p));
  const arquivo = path.resolve(pasta, decodeURIComponent(url.slice(prefixo.length)) || 'index.html');
  const tipo = TIPOS[path.extname(arquivo)];
  let existe = false;
  try { existe = statSync(arquivo).isFile(); } catch { /* 404 */ }
  if (!tipo || !existe || !arquivo.startsWith(pasta + path.sep)) { res.writeHead(404).end('não encontrado'); return; }
  res.writeHead(200, { 'content-type': `${tipo}; charset=utf-8`, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
  createReadStream(arquivo).pipe(res);
}

const servidor = createServer((req, res) => {
  try {
    // só atende quem chegou pelo endereço local (barra DNS rebinding)
    if (![`127.0.0.1:${PORTA}`, `localhost:${PORTA}`].includes(req.headers.host)) { res.writeHead(403).end(); return; }
    if (req.method !== 'GET') { res.writeHead(405).end(); return; }
    const url = new URL(req.url, 'http://local').pathname;
    if (url === '/api/estado') {
      res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' }).end(JSON.stringify(atual));
    } else if (url === '/eventos') {
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' });
      res.write(`data: ${JSON.stringify(atual)}\n\n`);
      ouvintes.add(res);
      req.on('close', () => ouvintes.delete(res));
    } else servirArquivo(url, res);
  } catch {
    res.writeHead(400).end();
  }
});

acompanhar();
atual = foto();
servidor.on('error', (e) => {
  console.error(e.code === 'EADDRINUSE' ? `A porta ${PORTA} já está em uso: o prédio já está aberto?` : e.message);
  process.exit(1);
});
servidor.listen(PORTA, '127.0.0.1', () => console.log(`Prédio dos Agentes: http://127.0.0.1:${PORTA}/`));
