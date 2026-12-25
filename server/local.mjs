// Lets server.mjs run the same counting code on this computer: SQLite in .local/ stands in for Cloudflare D1.
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, readFileSync, writeFileSync, appendFileSync, existsSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { join } from 'node:path';
import { hit, login, logout, stats, getSettings, putSettings } from './stats.js';

export function localApi(root) {
  mkdirSync(join(root, '.local'), { recursive: true });
  const db = new DatabaseSync(join(root, '.local', 'stats.db')), vars = join(root, '.dev.vars');
  if (!existsSync(vars)) writeFileSync(vars, `# Sign-in for http://localhost:5173/admin/ on this computer only. Never uploaded.\nADMIN_PASSWORD=${randomBytes(6).toString('hex')}\n`);
  if (!/^ADMIN_EMAIL=/m.test(readFileSync(vars, 'utf8'))) appendFileSync(vars, '\nADMIN_EMAIL=admin@example.com\n');
  const read = (k) => readFileSync(vars, 'utf8').match(new RegExp(`^${k}=(.+?)\\s*$`, 'm'))?.[1]; // read each time, so an edit works at once
  const env = { get ADMIN_EMAIL() { return read('ADMIN_EMAIL'); }, get ADMIN_PASSWORD() { return read('ADMIN_PASSWORD'); }, DB: { prepare: (sql) => stmt(sql, []) } };
  const stmt = (sql, v) => ({
    bind: (...a) => stmt(sql, a),
    run: async () => db.prepare(sql).run(...v),
    first: async () => db.prepare(sql).get(...v) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...v) }),
  });
  const routes = { 'POST /api/hit': hit, 'POST /api/login': login, 'POST /api/logout': logout, 'GET /api/stats': stats, 'GET /api/settings': getSettings, 'PUT /api/settings': putSettings };
  return async (req, res) => {
    const url = new URL(req.url, `http://${req.headers.host}`), run = routes[`${req.method} ${url.pathname}`];
    if (!run) return res.writeHead(404).end();
    const parts = []; let size = 0;
    for await (const c of req) { if ((size += c.length) > 65536) return res.writeHead(413).end(); parts.push(c); }
    const headers = new Headers(Object.entries(req.headers).map(([k, x]) => [k, String(x)]));
    const out = await run(new Request(url, { method: req.method, headers, body: parts.length ? Buffer.concat(parts) : undefined }), env);
    res.writeHead(out.status, Object.fromEntries(out.headers)).end(Buffer.from(await out.arrayBuffer()));
  };
}
