// The live site on Cloudflare Workers: /api/* is answered here, everything else is a plain file.
import { hit, login, logout, stats, getSettings, putSettings } from './stats.js';

export const routes = { 'POST /api/hit': hit, 'POST /api/login': login, 'POST /api/logout': logout, 'GET /api/stats': stats, 'GET /api/settings': getSettings, 'PUT /api/settings': putSettings };

export default {
  async fetch(req, env) {
    const { pathname } = new URL(req.url), run = routes[`${req.method} ${pathname}`];
    if (run) return run(req, env);
    return pathname.startsWith('/api/') ? new Response(null, { status: 404 }) : env.ASSETS.fetch(req);
  },
};
