import { match, readBody, HttpError, fail } from './http.js';
import { loadUser } from './auth.js';
import './shop.js';
import './payments.js';
import './admin.js';

const PG_MESSAGES = {
  23503: 'This item is used elsewhere and cannot be deleted. Turn off "Visible" instead.',
  23505: 'Already exists (code, name or URL)',
  23514: 'Invalid data',
};

export default async function handler(req, res) {
  const send = (status, data) => {
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.end(JSON.stringify(data));
  };
  res.setHeader('X-Content-Type-Options', 'nosniff');
  try {
    const url = new URL(req.url, 'http://x');
    const path = (url.searchParams.get('__path') ?? url.pathname).replace(/^\/?(api\/)?/, '/').replace(/\/$/, '');
    const r = match(req.method, path);
    if (!r) fail('Not found', 404);
    // CSRF protection: requests that change data must come from this site.
    if (req.method !== 'GET' && !r.opts.external) {
      const origin = req.headers.origin;
      let host = null;
      try { host = origin && new URL(origin).host; } catch { /* malformed origin */ }
      if (host !== (req.headers['x-forwarded-host'] || req.headers.host)) fail('Invalid request', 403);
    }
    const ctx = {
      req, res, params: r.params, query: Object.fromEntries(url.searchParams), body: await readBody(req),
      ip: String(req.headers['x-real-ip'] || req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '').split(',')[0].trim(),
      https: req.headers['x-forwarded-proto'] === 'https',
      user: null,
    };
    if (r.opts.auth || path === '/bootstrap') ctx.user = await loadUser(req);
    if (r.opts.auth && !ctx.user) fail('Please log in', 401);
    if (r.opts.auth === 'admin' && ctx.user.role !== 'admin') fail('You do not have access', 403);
    const out = await r.handler(ctx);
    if (!res.writableEnded) send(200, out ?? { ok: true });
  } catch (e) {
    if (e instanceof HttpError) return send(e.status, { error: e.message });
    if (PG_MESSAGES[e.code]) return send(400, { error: PG_MESSAGES[e.code] });
    console.error(req.method, req.url?.split('?')[0], e);
    send(500, { error: 'Something went wrong. Please try again later.' });
  }
}
