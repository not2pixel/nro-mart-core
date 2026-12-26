import { randomBytes, scrypt as _scrypt, timingSafeEqual, createHash } from 'node:crypto';
import { promisify } from 'node:util';
import { query, one, tx } from './db.js';
import { route, fail, str } from './http.js';

const scrypt = promisify(_scrypt);
const COOKIE = 'duoshop_session';
const DAYS = 30;
export const sha256 = (s) => createHash('sha256').update(s).digest('hex');

export async function hashPassword(password) {
  const salt = randomBytes(16);
  const key = await scrypt(password, salt, 32);
  return `scrypt$${salt.toString('base64')}$${key.toString('base64')}`;
}
async function verifyPassword(password, stored) {
  const [, salt, key] = stored.split('$');
  const expected = Buffer.from(key, 'base64');
  return timingSafeEqual(await scrypt(password, Buffer.from(salt, 'base64'), expected.length), expected);
}
const dummyHash = hashPassword('does-not-exist');

/** Counts hits inside a time window and blocks above the limit. */
export async function rateLimit(key, limit, seconds) {
  const [r] = await query(
    `insert into duoshop.rate_limits as r (key, count, reset_at) values ($1, 1, now() + make_interval(secs => $2))
     on conflict (key) do update set
       count = case when r.reset_at < now() then 1 else r.count + 1 end,
       reset_at = case when r.reset_at < now() then excluded.reset_at else r.reset_at end
     returning count`, [key, seconds]);
  if (Math.random() < 0.02) {
    await query('delete from duoshop.rate_limits where reset_at < now()');
    await query('delete from duoshop.sessions where expires_at < now()');
  }
  if (r.count > limit) fail('Too many attempts. Please try again in a few minutes.', 429);
}

function setCookie(ctx, token, maxAge) {
  const secure = ctx.https ? '; Secure' : '';
  ctx.res.setHeader('Set-Cookie', `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`);
}
async function startSession(ctx, userId) {
  const token = randomBytes(32).toString('base64url');
  await query('insert into duoshop.sessions(token_hash, user_id, expires_at) values ($1, $2, now() + make_interval(days => $3))',
    [sha256(token), userId, DAYS]);
  setCookie(ctx, token, DAYS * 86400);
}
const tokenOf = (req) => /(?:^|;\s*)duoshop_session=([\w-]+)/.exec(req.headers.cookie || '')?.[1];

export async function loadUser(req) {
  const token = tokenOf(req);
  if (!token) return null;
  return (await one(
    `select u.id, u.username, u.email, u.role, u.balance, u.total_deposited, u.xp, u.gem, u.created_at
     from duoshop.sessions s join duoshop.users u on u.id = s.user_id
     where s.token_hash = $1 and s.expires_at > now() and not u.banned`, [sha256(token)])) || null;
}

export const checkPassword = (v, label = 'Password') => {
  const s = typeof v === 'string' ? v : '';
  if (s.length < 8) fail(`${label} must be at least 8 characters`);
  if (s.length > 100) fail(`${label} must be at most 100 characters`);
  return s;
};

route('POST', '/auth/register', async (ctx) => {
  const username = str(ctx.body.username, 'Username', { min: 4, max: 20 });
  if (!/^[A-Za-z0-9_]+$/.test(username)) fail('Username can only use letters, numbers and underscores');
  const email = str(ctx.body.email, 'Email', { max: 150 }).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail('Email is not valid');
  const pw = checkPassword(ctx.body.password);
  await rateLimit(`register:${ctx.ip}`, 10, 3600);
  const user = await one(
    'insert into duoshop.users(username, email, password, ip_address) values ($1,$2,$3,$4) on conflict do nothing returning id',
    [username, email, await hashPassword(pw), ctx.ip]);
  if (!user) fail('That username or email is already taken');
  await startSession(ctx, user.id);
  return { ok: true };
});

route('POST', '/auth/login', async (ctx) => {
  const login = str(ctx.body.username, 'Username', { max: 150 }).toLowerCase();
  const pw = String(ctx.body.password ?? '').slice(0, 200);
  await rateLimit(`login-ip:${ctx.ip}`, 30, 900);
  await rateLimit(`login:${sha256(login)}:${ctx.ip}`, 8, 900);
  // usernames cannot contain '@', so the two conditions can never match two different people
  const user = await one('select id, password, banned from duoshop.users where lower(username) = $1 or lower(email) = $1', [login]);
  const ok = await verifyPassword(pw, user ? user.password : await dummyHash);
  if (!user || !ok) fail('Wrong username or password');
  if (user.banned) fail('Your account has been suspended', 403);
  await query('update duoshop.users set ip_address = $2 where id = $1', [user.id, ctx.ip]);
  await startSession(ctx, user.id);
  return { ok: true };
});

route('POST', '/auth/logout', async (ctx) => {
  const token = tokenOf(ctx.req);
  if (token) await query('delete from duoshop.sessions where token_hash = $1', [sha256(token)]);
  setCookie(ctx, '', 0);
  return { ok: true };
});

route('POST', '/auth/change-password', async (ctx) => {
  await rateLimit(`pw:${ctx.user.id}`, 10, 900);
  const { password: stored } = await one('select password from duoshop.users where id = $1', [ctx.user.id]);
  if (!(await verifyPassword(String(ctx.body.current_password ?? '').slice(0, 200), stored))) fail('Current password is wrong');
  const hash = await hashPassword(checkPassword(ctx.body.new_password, 'New password'));
  await tx(async (q) => {
    await q('update duoshop.users set password = $2, updated_at = now() where id = $1', [ctx.user.id, hash]);
    // sign out other devices
    await q('delete from duoshop.sessions where user_id = $1 and token_hash <> $2', [ctx.user.id, sha256(tokenOf(ctx.req))]);
  });
  return { ok: true };
}, { auth: 'user' });
