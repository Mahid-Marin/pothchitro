// Visitor counts and the owner's sign-in. Runs as Cloudflare Pages Functions (functions/api) and in server.mjs.
// Needs env.DB (a D1 database), env.ADMIN_EMAIL and env.ADMIN_PASSWORD (secrets; the password at least 10 characters).
import { cleanSettings } from '../js/settings.js';

export const TYPES = ['visit', 'try', 'make', 'done', 'share', 'fail'];
const COOKIE = 'pothchitro_admin', SESSION = 30 * 864e5, SLOT = 15 * 6e4, MAX_TRIES = 8;
const TABLES = [
  'CREATE TABLE IF NOT EXISTS hits (day TEXT, type TEXT, vid TEXT, dev TEXT, n INTEGER, PRIMARY KEY (day, type, vid)) WITHOUT ROWID',
  'CREATE TABLE IF NOT EXISTS settings (id INTEGER PRIMARY KEY, body TEXT)',
  'CREATE TABLE IF NOT EXISTS tries (who TEXT, slot INTEGER, n INTEGER, PRIMARY KEY (who, slot)) WITHOUT ROWID',
];
const enc = new TextEncoder();
const json = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers } });
const dhakaDay = (ts) => new Date(ts + 6 * 36e5).toISOString().slice(0, 10);
const sameSite = (req) => { try { return new URL(req.headers.get('Origin')).host === new URL(req.url).host; } catch { return false; } };
const mail = (v) => String(v ?? '').trim().toLowerCase().slice(0, 200);
const isSetUp = (env) => !!env.DB && mail(env.ADMIN_EMAIL).includes('@') && (env.ADMIN_PASSWORD?.length ?? 0) >= 10;
const keyOf = (env) => `${mail(env.ADMIN_EMAIL)}\n${env.ADMIN_PASSWORD}`; // changing either one signs every device out

async function withTables(db, run) { // the tables are made the first time they are missed
  try { return await run(); } catch (e) {
    if (!/no such table/i.test(String(e?.message))) throw e;
    for (const t of TABLES) await db.prepare(t).run();
    return run();
  }
}
async function sign(secret, text) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return [...new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(text)))].map((b) => b.toString(16).padStart(2, '0')).join('');
}
function same(a, b) { let d = a.length ^ b.length; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i % b.length); return d === 0; }

export async function hit(req, env) {
  const no = new Response(null, { status: 204 }), ua = req.headers.get('User-Agent') ?? '';
  if (!env.DB || !sameSite(req) || /bot|crawl|spider|preview|facebookexternalhit/i.test(ua)) return no;
  let b; try { const text = await req.text(); if (text.length > 200) return no; b = JSON.parse(text); } catch { return no; }
  if (!TYPES.includes(b?.type) || !/^[0-9a-f]{16}$/.test(b.id)) return no;
  const dev = /Mobi|Android|iPhone|iPad/i.test(ua) ? 'phone' : 'computer';
  await withTables(env.DB, () => env.DB.prepare('INSERT INTO hits (day, type, vid, dev, n) VALUES (?, ?, ?, ?, 1) ON CONFLICT (day, type, vid) DO UPDATE SET n = n + 1').bind(dhakaDay(Date.now()), b.type, b.id, dev).run());
  return no;
}

export async function login(req, env) {
  if (!isSetUp(env)) return json({ error: 'setup' }, 503);
  if (!sameSite(req)) return json({ error: 'origin' }, 403);
  const { DB } = env, secret = keyOf(env), now = Date.now(), slot = Math.floor(now / SLOT);
  const who = (await sign(secret, 'ip:' + (req.headers.get('CF-Connecting-IP') ?? 'local'))).slice(0, 24);
  let given = ''; try { const b = await req.json(); given = `${mail(b.email)}\n${String(b.password ?? '').slice(0, 200)}`; } catch { /* treated as wrong */ }
  // counted before checking, so parallel guesses cannot slip past the limit
  const row = await withTables(DB, () => DB.prepare('INSERT INTO tries (who, slot, n) VALUES (?, ?, 1) ON CONFLICT (who, slot) DO UPDATE SET n = n + 1 RETURNING n').bind(who, slot).first());
  if (row.n > MAX_TRIES) return json({ error: 'wait' }, 429);
  if (!same(await sign(secret, 'pw:' + given), await sign(secret, 'pw:' + secret))) return json({ error: 'wrong' }, 401);
  await DB.prepare('DELETE FROM tries WHERE who = ? OR slot < ?').bind(who, slot - 4).run();
  const exp = now + SESSION;
  return json({ ok: true }, 200, { 'Set-Cookie': `${COOKIE}=${exp}.${await sign(secret, 'session:' + exp)}; Path=/api; Max-Age=${SESSION / 1000}; HttpOnly; Secure; SameSite=Strict` });
}
export const logout = () => json({ ok: true }, 200, { 'Set-Cookie': `${COOKIE}=; Path=/api; Max-Age=0; HttpOnly; Secure; SameSite=Strict` });

async function signedIn(req, env) {
  const [, exp, mac] = (req.headers.get('Cookie') ?? '').match(new RegExp(`(?:^|;\\s*)${COOKIE}=(\\d+)\\.([0-9a-f]{64})`)) ?? [];
  return !!exp && +exp > Date.now() && same(mac, await sign(keyOf(env), 'session:' + exp));
}

/** Counts for the last ?days=1|7|30 days (Dhaka time), or for all time. people = different browsers, times = every occurrence. */
export async function stats(req, env) {
  if (!isSetUp(env)) return json({ error: 'setup' }, 503);
  if (!(await signedIn(req, env))) return json({ error: 'login' }, 401);
  const { DB } = env, asked = +new URL(req.url).searchParams.get('days'), days = [1, 7, 30].includes(asked) ? asked : 0, today = dhakaDay(Date.now());
  const all = async (sql, ...v) => (await DB.prepare(sql).bind(...v).all()).results;
  return withTables(DB, async () => {
    const first = (await DB.prepare('SELECT MIN(day) AS d FROM hits').first())?.d ?? today;
    const from = days ? dhakaDay(Date.now() - (days - 1) * 864e5) : first;
    const grain = !days && Date.parse(today) - Date.parse(first) > 60 * 864e5 ? 'month' : 'day', part = grain === 'month' ? 'substr(day, 1, 7)' : 'day';
    const [totals, series, devices] = await Promise.all([
      all('SELECT type, COUNT(DISTINCT vid) AS people, SUM(n) AS times FROM hits WHERE day >= ? GROUP BY type', from),
      all(`SELECT ${part} AS at, type, COUNT(DISTINCT vid) AS people, SUM(n) AS times FROM hits WHERE day >= ? GROUP BY at, type ORDER BY at`, from),
      all("SELECT dev, COUNT(DISTINCT vid) AS people FROM hits WHERE day >= ? AND type = 'visit' GROUP BY dev", from),
    ]);
    return json({ from, today, grain, totals, series, devices });
  });
}

/** What the owner set for the site. Public, because every visitor's page needs it. */
export async function getSettings(req, env) {
  const row = env.DB ? await withTables(env.DB, () => env.DB.prepare('SELECT body FROM settings WHERE id = 1').first()) : null;
  return json(cleanSettings(row ? JSON.parse(row.body) : null));
}
export async function putSettings(req, env) {
  if (!isSetUp(env)) return json({ error: 'setup' }, 503);
  if (!sameSite(req)) return json({ error: 'origin' }, 403);
  if (!(await signedIn(req, env))) return json({ error: 'login' }, 401);
  let clean; try { const body = await req.text(); if (body.length > 60000) return json({ error: 'size' }, 413); clean = cleanSettings(JSON.parse(body)); } catch { return json({ error: 'bad' }, 400); }
  await withTables(env.DB, () => env.DB.prepare('INSERT INTO settings (id, body) VALUES (1, ?) ON CONFLICT (id) DO UPDATE SET body = excluded.body').bind(JSON.stringify(clean)).run());
  return json(clean);
}
