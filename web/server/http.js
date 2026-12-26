export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
export const fail = (message, status = 400) => { throw new HttpError(status, message); };

const routes = [];
/** route('GET', '/accounts/:id', handler, { auth: 'user' | 'admin', external: true }) */
export function route(method, path, handler, opts = {}) {
  const keys = [];
  const re = new RegExp('^' + path.replace(/:(\w+)/g, (_, k) => (keys.push(k), '([^/]+)')) + '$');
  routes.push({ method, re, keys, handler, opts });
}
export function match(method, path) {
  for (const r of routes) {
    if (r.method !== method) continue;
    const m = r.re.exec(path);
    if (m) return { ...r, params: Object.fromEntries(r.keys.map((k, i) => [k, m[i + 1]])) };
  }
}

const MAX_BODY = 2_000_000;
export async function readBody(req) {
  if (req.method === 'GET' || req.method === 'HEAD') return {};
  let raw;
  try {
    raw = req.body; // already parsed on Vercel
  } catch { fail('Invalid request data'); }
  if (raw === undefined) {
    const chunks = []; let size = 0;
    for await (const c of req) {
      size += c.length;
      if (size > MAX_BODY) fail('Request is too large', 413);
      chunks.push(c);
    }
    raw = Buffer.concat(chunks).toString('utf8');
  }
  if (Buffer.isBuffer(raw)) raw = raw.toString('utf8');
  if (typeof raw === 'string') {
    if (!raw) return {};
    if (/x-www-form-urlencoded/.test(req.headers['content-type'] || '')) return Object.fromEntries(new URLSearchParams(raw));
    try { raw = JSON.parse(raw); } catch { fail('Invalid request data'); }
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) fail('Invalid request data');
  return raw;
}

// ---- Input validation ----
export function str(v, label, { min = 1, max = 255 } = {}) {
  const s = v === undefined || v === null ? '' : String(v).trim();
  if (s.length < min) fail(min === 1 ? `${label} is required` : `${label} must be at least ${min} characters`);
  if (s.length > max) fail(`${label} must be at most ${max} characters`);
  return s;
}
export function int(v, label, { min = 0, max = 1e13 } = {}) {
  const n = v === null || v === undefined || (typeof v === 'string' && v.trim() === '') ? NaN : Number(v);
  if (!Number.isSafeInteger(n)) fail(`${label} must be a whole number`);
  if (n < min || n > max) fail(`${label} must be between ${min.toLocaleString('en-US')} and ${max.toLocaleString('en-US')}`);
  return n;
}
export function oneOf(v, label, list) {
  if (!list.includes(v)) fail(`${label} is not valid`);
  return v;
}
export const idParam = (v) => (/^\d{1,15}$/.test(v) ? Number(v) : fail('Not found', 404));

export const PAGE_SIZE = 20;
export const pageOf = (query) => {
  const p = Number(query.page);
  return Number.isInteger(p) && p > 0 && p < 1e6 ? p : 1;
};
