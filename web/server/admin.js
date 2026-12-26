import { query, one, tx } from './db.js';
import { route as baseRoute, fail, str, int, oneOf, idParam, pageOf, PAGE_SIZE } from './http.js';
import { RESOURCES, SETTINGS, slugify } from '../shared/resources.js';
import { moveMoney } from './money.js';
import { hashPassword, checkPassword } from './auth.js';
import { getConfig } from './shop.js';

const route = (m, p, h) => baseRoute(m, `/admin${p}`, h, { auth: 'admin' });
const imageUrl = (v, label) => {
  const s = str(v, label, { min: 0, max: 500 });
  if (s && !/^https:\/\/|^\/(?!\/)/.test(s)) fail(`${label} must be an https link`);
  return s;
};
const like = (s) => `%${String(s).replace(/[\\%_]/g, '\\$&')}%`;

/** Validates one value against shared/resources.js. Returning undefined means: leave it unchanged. */
function parseField(f, body) {
  const v = body[f.key];
  const empty = v === undefined || v === null || v === '';
  if (f.required && empty) fail(`${f.label} is required`);
  switch (f.type) {
    case 'readonly': return undefined;
    case 'secret': return empty ? undefined : str(v, f.label, { max: 500 });
    case 'bool': return v === true || v === '1' || v === 'true';
    case 'int': return empty ? (f.default ?? null) : int(v, f.label, { min: f.min, max: f.max });
    case 'ref': return int(v, f.label, { min: 1 });
    case 'select': {
      if (empty) return null;
      oneOf(String(v), f.label, f.options.map((o) => o[0]));
      return f.number ? Number(v) : v;
    }
    case 'slug': return slugify(v || body[f.from]) || fail(`${f.label} is not valid`);
    case 'code': {
      const s = str(v, f.label, { min: 3, max: 50 }).toUpperCase();
      return /^[A-Z0-9_-]+$/.test(s) ? s : fail(`${f.label} can only use letters, numbers and dashes`);
    }
    case 'image': return imageUrl(v, f.label);
    case 'url': {
      const s = str(v, f.label, { min: 0, max: 500 });
      return !s || /^https?:\/\//.test(s) ? s : fail(`${f.label} must start with https://`);
    }
    case 'images': {
      const list = Array.isArray(v) ? v : [];
      if (list.length > 30) fail('30 images at most');
      return JSON.stringify(list.map((x) => imageUrl(x, f.label)).filter(Boolean));
    }
    case 'ids': {
      const list = (Array.isArray(v) ? v : String(v ?? '').split(',')).map((x) => String(x).trim()).filter(Boolean);
      return list.length ? JSON.stringify(list.map((x) => int(x, f.label, { min: 1 }))) : null;
    }
    case 'date': {
      if (empty) return null;
      const d = new Date(v);
      return Number.isNaN(d.getTime()) ? fail(`${f.label} is not valid`) : d;
    }
    case 'wheel': {
      if (!Array.isArray(v) || v.length !== 8) fail('The wheel needs exactly 8 prizes');
      const cells = v.map((r, i) => ({
        type: oneOf(r?.type, `Prize ${i + 1}: type`, ['xp', 'gem']),
        content: str(r.content, `Prize ${i + 1}: label`, { max: 100 }),
        amount: int(r.amount, `Prize ${i + 1}: amount`, { min: 0, max: 1e11 }),
        probability: int(r.probability, `Prize ${i + 1}: weight`, { min: 0, max: 1e6 }),
      }));
      if (!cells.some((c) => c.probability > 0)) fail('At least one prize needs a weight above 0');
      return JSON.stringify(cells);
    }
    default: {
      const s = str(v, f.label, { min: f.required ? 1 : 0, max: f.type === 'textarea' ? 5000 : 255 });
      if (f.pattern && !new RegExp(f.pattern).test(s)) fail(`${f.label} has the wrong format`);
      return s;
    }
  }
}
function parseRow(res, body) {
  const out = {};
  for (const f of res.fields) {
    const v = parseField(f, body);
    if (v !== undefined) out[f.key] = v;
  }
  if (res.table === 'discount_codes' && out.discount_type === 'percentage' && out.discount_value > 100) fail('A percentage discount cannot exceed 100');
  return out;
}
const resource = (key) => (Object.hasOwn(RESOURCES, key) ? RESOURCES[key] : fail('Not found', 404));
const hideSecrets = (res, row) => {
  for (const f of res.fields) if (f.type === 'secret') { row[`${f.key}_set`] = !!row[f.key]; delete row[f.key]; }
  return row;
};

route('GET', '/r/:res', async ({ params, query: f }) => {
  const r = resource(params.res);
  const args = []; let where = 'true';
  if (f.search) { args.push(like(f.search)); where = `(t.${r.search} ilike $1 or t.id::text = $2)`; args.push(String(f.search)); }
  const buyer = r.sellable ? ', (select username from duoshop.users u where u.id = t.buyer_id) buyer' : '';
  const rows = await query(`select t.*${buyer} from duoshop.${r.table} t where ${where} order by t.id desc
    limit ${PAGE_SIZE} offset ${(pageOf(f) - 1) * PAGE_SIZE}`, args);
  const { n } = await one(`select count(*) n from duoshop.${r.table} t where ${where}`, args);
  return { rows: rows.map((x) => hideSecrets(r, x)), total: n, pageSize: PAGE_SIZE };
});
route('GET', '/options/:res', async ({ params }) => {
  const r = resource(params.res);
  if (r.fields[0].key !== 'name') fail('Not found', 404);
  return query(`select id, name from duoshop.${r.table} order by name`);
});
route('POST', '/r/:res', async ({ params, body }) => {
  const r = resource(params.res);
  const row = parseRow(r, body);
  const keys = Object.keys(row);
  return one(`insert into duoshop.${r.table}(${keys.join(', ')}) values (${keys.map((_, i) => `$${i + 1}`).join(', ')}) returning id`, Object.values(row));
});
route('POST', '/r/:res/:id', async ({ params, body }) => {
  const r = resource(params.res);
  const row = parseRow(r, body);
  const done = await one(`update duoshop.${r.table} set ${Object.keys(row).map((k, i) => `${k} = $${i + 2}`).join(', ')}, updated_at = now()
    where id = $1 returning id`, [idParam(params.id), ...Object.values(row)]);
  return done || fail('Not found', 404);
});
route('DELETE', '/r/:res/:id', async ({ params }) => {
  const r = resource(params.res);
  const done = await one(`delete from duoshop.${r.table} where id = $1 ${r.sellable ? "and status = 'available'" : ''} returning id`, [idParam(params.id)]);
  return done || fail(r.sellable ? 'Sold accounts cannot be deleted' : 'Not found');
});

// Add many mystery accounts at once, one "login|password" per line
route('POST', '/bulk/random-accounts', async ({ body }) => {
  const r = RESOURCES['random-accounts'];
  const lines = String(body.accounts ?? '').split('\n').map((x) => x.trim()).filter(Boolean);
  if (!lines.length) fail('No accounts entered');
  if (lines.length > 500) fail('500 accounts at most per batch');
  const rows = lines.map((line, i) => {
    const at = line.indexOf('|');
    if (at < 1 || at === line.length - 1) fail(`Line ${i + 1} is wrong, expected: login|password`);
    return parseRow(r, { ...body, account_name: line.slice(0, at), password: line.slice(at + 1) });
  });
  await tx(async (q) => {
    for (const row of rows) {
      const keys = Object.keys(row);
      await q(`insert into duoshop.random_accounts(${keys.join(', ')}) values (${keys.map((_, i) => `$${i + 1}`).join(', ')})`, Object.values(row));
    }
  });
  return { count: rows.length };
});

// ---- Users ----
route('GET', '/users', async ({ query: f }) => {
  const args = f.search ? [like(f.search), String(f.search)] : [];
  const where = f.search ? '(username ilike $1 or email ilike $1 or id::text = $2)' : 'true';
  const rows = await query(`select id, username, email, role, balance, total_deposited, xp, gem, banned, ip_address, created_at
    from duoshop.users where ${where} order by id desc limit ${PAGE_SIZE} offset ${(pageOf(f) - 1) * PAGE_SIZE}`, args);
  const { n } = await one(`select count(*) n from duoshop.users where ${where}`, args);
  return { rows, total: n, pageSize: PAGE_SIZE };
});
route('POST', '/users/:id', async ({ params, body, user }) => {
  const id = idParam(params.id);
  const role = oneOf(body.role, 'Role', ['member', 'admin']);
  const banned = body.banned === true;
  if (id === user.id && (banned || role !== 'admin')) fail('You cannot suspend or demote yourself');
  // Apply a difference instead of overwriting the balance, so a transaction happening right now is not lost.
  const delta = body.balance_change ? int(body.balance_change, 'Adjustment', { min: -1e11, max: 1e11 }) : 0;
  const reason = delta ? str(body.reason, 'Reason', { max: 200 }) : '';
  const hash = body.new_password ? await hashPassword(checkPassword(body.new_password)) : null;
  await tx(async (q) => {
    const [u] = await q('update duoshop.users set role = $2, banned = $3, password = coalesce($4, password), updated_at = now() where id = $1 returning id', [id, role, banned, hash]);
    if (!u) fail('User not found', 404);
    if (banned || (hash && id !== user.id)) await q('delete from duoshop.sessions where user_id = $1', [id]);
    if (delta) await moveMoney(q, id, { type: delta > 0 ? 'deposit' : 'withdraw', amount: delta, description: `Admin adjustment: ${reason}`, reference: `ADMIN-${user.id}` });
  });
  return { ok: true };
});

// ---- Work queues ----
const QUEUES = {
  services: { table: 'service_orders', open: 'pending', done: 'completed', cancel: 'cancelled',
    cols: `t.id, u.username, (select name from duoshop.services s where s.id = t.service_id) service,
      (select name from duoshop.service_packages p where p.id = t.service_package_id) package,
      t.duo_username, t.duo_password, t.note, t.price, t.status, t.admin_note, t.created_at`,
    refund: (q, o) => moveMoney(q, o.user_id, { type: 'refund', amount: o.price, description: `Refund for order #${o.id}`, reference: `SV-${o.id}` }) },
  withdrawals: { table: 'money_withdrawals', open: 'processing', done: 'success', cancel: 'error',
    cols: 't.id, u.username, t.amount, t.user_note, t.status, t.admin_note, t.created_at',
    refund: (q, o) => moveMoney(q, o.user_id, { type: 'refund', amount: o.amount, description: `Refund for withdrawal #${o.id}`, reference: `WD-${o.id}` }) },
  resources: { table: 'resource_withdrawals', open: 'processing', done: 'success', cancel: 'error',
    cols: 't.id, u.username, t.type, t.amount, t.duo_username, t.user_note, t.status, t.admin_note, t.created_at',
    refund: (q, o) => { const col = o.type === 'xp' ? 'xp' : 'gem'; return q(`update duoshop.users set ${col} = ${col} + $2 where id = $1`, [o.user_id, o.amount]); } },
};
const queue = (k) => (Object.hasOwn(QUEUES, k) ? QUEUES[k] : fail('Not found', 404));
route('GET', '/queue/:kind', async ({ params, query: f }) => {
  const k = queue(params.kind);
  const from = `duoshop.${k.table} t join duoshop.users u on u.id = t.user_id ${f.all === '1' ? '' : `where t.status = '${k.open}'`}`;
  const rows = await query(`select ${k.cols} from ${from} order by t.id desc limit ${PAGE_SIZE} offset ${(pageOf(f) - 1) * PAGE_SIZE}`);
  const { n } = await one(`select count(*) n from ${from}`);
  return { rows, total: n, pageSize: PAGE_SIZE };
});
route('POST', '/queue/:kind/:id', async ({ params, body }) => {
  const k = queue(params.kind);
  const action = oneOf(body.action, 'Action', ['approve', 'reject']);
  const note = str(body.admin_note, 'Reason', { min: action === 'reject' ? 1 : 0, max: 255 });
  await tx(async (q) => {
    const [o] = await q(`select * from duoshop.${k.table} where id = $1 for update`, [idParam(params.id)]);
    if (!o) fail('Not found', 404);
    if (o.status !== k.open) fail('This request was already handled');
    const stamp = k.table === 'service_orders' ? 'completed_at' : 'updated_at';
    await q(`update duoshop.${k.table} set status = $2, admin_note = $3, ${stamp} = now() where id = $1`, [o.id, action === 'approve' ? k.done : k.cancel, note]);
    // The customer's Duolingo password is not needed once the order is closed.
    if (k.table === 'service_orders') await q("update duoshop.service_orders set duo_password = '' where id = $1", [o.id]);
    if (action === 'reject') await k.refund(q, o);
  });
  return { ok: true };
});

// ---- Logs (read only) ----
const LOGS = {
  transactions: 'select t.id, u.username, t.type, t.amount, t.balance_after, t.description, t.created_at from duoshop.money_transactions t join duoshop.users u on u.id = t.user_id order by t.id desc',
  cards: 'select t.id, u.username, t.telco, t.amount, t.received_amount, t.serial, t.status, t.created_at from duoshop.card_deposits t join duoshop.users u on u.id = t.user_id order by t.id desc',
  banks: 'select t.transaction_id, u.username, t.bank, t.amount, t.content, t.created_at from duoshop.bank_deposits t join duoshop.users u on u.id = t.user_id order by t.created_at desc',
  spins: 'select t.id, u.username, w.name wheel, t.spin_count, t.total_cost, t.reward_type, t.reward_amount, t.created_at from duoshop.wheel_spins t join duoshop.users u on u.id = t.user_id join duoshop.lucky_wheels w on w.id = t.lucky_wheel_id order by t.id desc',
  discounts: 'select t.id, u.username, d.code, t.context, t.item_id, t.original_price, t.discount_amount, t.created_at from duoshop.discount_usages t join duoshop.users u on u.id = t.user_id join duoshop.discount_codes d on d.id = t.discount_code_id order by t.id desc',
};
route('GET', '/log/:kind', async ({ params, query: f }) => {
  if (!Object.hasOwn(LOGS, params.kind)) fail('Not found', 404);
  const sql = LOGS[params.kind];
  const rows = await query(`${sql} limit ${PAGE_SIZE} offset ${(pageOf(f) - 1) * PAGE_SIZE}`);
  const { n } = await one(`select count(*) n from (${sql}) x`);
  return { rows, total: n, pageSize: PAGE_SIZE };
});

route('GET', '/dashboard', async () => {
  const stats = await one(`select
    (select count(*) from duoshop.users) users,
    (select count(*) from duoshop.duo_accounts where status = 'available') accounts,
    (select count(*) from duoshop.random_accounts where status = 'available') randoms,
    (select count(*) from duoshop.service_orders where status = 'pending') pending_services,
    (select count(*) from duoshop.money_withdrawals where status = 'processing') pending_withdrawals,
    (select count(*) from duoshop.resource_withdrawals where status = 'processing') pending_resources,
    (select coalesce(sum(balance), 0)::bigint from duoshop.users) held,
    (select coalesce(sum(size), 0)::bigint from duoshop.images) image_bytes`);
  const days = await query(`with d as (select generate_series((now() at time zone 'Asia/Ho_Chi_Minh')::date - 6, (now() at time zone 'Asia/Ho_Chi_Minh')::date, '1 day')::date as d)
    select to_char(d.d, 'DD/MM') as day,
      coalesce(sum(t.amount) filter (where t.type = 'deposit'), 0)::bigint deposits,
      coalesce(-sum(t.amount) filter (where t.type = 'purchase'), 0)::bigint purchases
    from d left join duoshop.money_transactions t on (t.created_at at time zone 'Asia/Ho_Chi_Minh')::date = d.d
    group by d.d order by d.d`);
  return { stats, days };
});

// ---- Settings ----
const SETTING_FIELDS = SETTINGS.flatMap((g) => g.fields);
route('GET', '/settings', async () => {
  const c = await getConfig();
  const out = {};
  for (const f of SETTING_FIELDS) {
    if (f.type === 'secret') out[`${f.key}_set`] = !!c[f.key];
    else out[f.key] = f.type === 'bool' ? c[f.key] === '1' : c[f.key] ?? '';
  }
  return out;
});
route('POST', '/settings', async ({ body }) => {
  const values = [];
  for (const f of SETTING_FIELDS) {
    if (!(f.key in body)) continue;
    const v = parseField(f, body);
    if (v !== undefined) values.push([f.key, f.type === 'bool' ? (v ? '1' : '0') : String(v ?? '')]);
  }
  await tx(async (q) => {
    for (const kv of values) await q('insert into duoshop.configs(key, value) values ($1, $2) on conflict (key) do update set value = excluded.value', kv);
  });
  return { ok: true };
});

// ---- Images ---- kept in duoshop.images; the shared Supabase Storage is not touched.
const MAX_IMAGE = 600_000;
const MAX_TOTAL = 150_000_000; // leave room for Ruined Waves (the free plan allows 500 MB for the whole project)
const sniff = (b) => {
  if (b.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return 'image/jpeg';
  if (b.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]))) return 'image/png';
  if (b.subarray(0, 4).toString('latin1') === 'GIF8') return 'image/gif';
  if (b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP') return 'image/webp';
  return null;
};
route('POST', '/images', async ({ body }) => {
  const data = Buffer.from(String(body.data || ''), 'base64');
  if (!data.length) fail('No image selected');
  if (data.length > MAX_IMAGE) fail('Image is too large (600 KB at most after compression)');
  const mime = sniff(data) || fail('Only JPG, PNG, GIF and WebP images are accepted');
  const { used } = await one('select coalesce(sum(size), 0)::bigint used from duoshop.images');
  if (used + data.length > MAX_TOTAL) fail('Image storage is full (150 MB). Use an external image link instead.');
  const { id } = await one('insert into duoshop.images(mime, size, data) values ($1, $2, $3) returning id', [mime, data.length, data]);
  return { url: `/api/img/${id}` };
});
