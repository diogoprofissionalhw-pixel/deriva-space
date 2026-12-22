// Porta da frente para testar a tela nova com a central de verdade, sem mexer na main.
// Serve os arquivos de predio/web desta pasta (a branch) e repassa /api, /eventos e o resto
// para a central que já roda na 4317. Abra http://127.0.0.1:4321/#chave=... (a mesma chave).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const WEB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'web');
const PORTA = Number(process.env.VER_PORTA) || 4321;
const CENTRAL = Number(process.env.PREDIO_PORTA) || 4317;
const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json' };
const locais = [`127.0.0.1:${PORTA}`, `localhost:${PORTA}`];

http.createServer((req, res) => {
  // a mesma proteção da central: só esta máquina, só páginas desta porta
  if (!locais.includes(req.headers.host)) return res.writeHead(403).end();
  if (req.headers.origin && !locais.map((h) => `http://${h}`).includes(req.headers.origin)) return res.writeHead(403).end();

  const url = new URL(req.url, 'http://x');
  if (req.method === 'GET' && !url.pathname.startsWith('/api/') && url.pathname !== '/eventos') {
    const arquivo = path.join(WEB, url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname));
    if (arquivo.startsWith(WEB + path.sep) && fs.existsSync(arquivo) && fs.statSync(arquivo).isFile()) {
      res.writeHead(200, { 'content-type': TIPOS[path.extname(arquivo)] || 'application/octet-stream', 'cache-control': 'no-store' });
      return fs.createReadStream(arquivo).pipe(res);
    }
  }
  const headers = { ...req.headers, host: `127.0.0.1:${CENTRAL}` };
  if (headers.origin) headers.origin = `http://127.0.0.1:${CENTRAL}`;
  delete headers.referer;
  const ida = http.request({ host: '127.0.0.1', port: CENTRAL, path: req.url, method: req.method, headers }, (volta) => {
    res.writeHead(volta.statusCode, volta.headers);
    volta.pipe(res);
  });
  ida.on('error', () => { if (!res.headersSent) res.writeHead(502, { 'content-type': 'text/plain; charset=utf-8' }); res.end('A central não está ligada na porta ' + CENTRAL + '. Rode: node predio/central.mjs'); });
  req.pipe(ida);
  res.on('close', () => ida.destroy());
}).listen(PORTA, '127.0.0.1', () => console.log(`Tela nova em http://127.0.0.1:${PORTA}/ (use a chave da central: #chave=...)`));
