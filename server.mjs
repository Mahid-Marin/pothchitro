// Tiny static server for running the site on this computer: node server.mjs [port]
import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('.', import.meta.url));
const port = Number(process.argv[2] || process.env.PORT || 5173);
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };

// visitor counts need Node 22.5 or newer; the site itself runs without them
const api = await import('./server/local.mjs').then((m) => m.localApi(root)).catch((e) => { console.warn('counting is off:', e.message); return null; });

createServer(async (req, res) => {
  if (api && req.url.startsWith('/api/')) return api(req, res).catch((e) => { console.error(e); if (!res.headersSent) res.writeHead(500); res.end(); });
  try {
    let p = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname));
    if (p === `${sep}admin`) return res.writeHead(308, { Location: '/admin/' }).end();
    if (p.endsWith(sep)) p += 'index.html';
    const file = join(root, p);
    if (!file.startsWith(root) || !types[extname(file)] || !(await stat(file)).isFile()) throw 0;
    res.writeHead(200, { 'Content-Type': types[extname(file)], 'Cache-Control': 'no-cache' });
    createReadStream(file).pipe(res);
  } catch { res.writeHead(404).end('Not found'); }
}).listen(port, '127.0.0.1', () => console.log(`http://localhost:${port}`));
