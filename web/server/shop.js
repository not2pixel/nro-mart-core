import { randomInt } from 'node:crypto';
import { query, one, tx } from './db.js';
import { route, fail, str, int, oneOf, idParam, pageOf, PAGE_SIZE } from './http.js';
import { moveMoney, resolveDiscount, recordDiscount, discountNote } from './money.js';
import { rateLimit } from './auth.js';
import { COURSES, LEAGUES } from '../shared/resources.js';

// Only these keys are sent to the browser; partner_key, webhook_key and so on never are.
const PUBLIC_CONFIG = ['site_name', 'site_description', 'site_logo',
  'address', 'phone', 'email', 'facebook', 'zalo', 'youtube', 'discord', 'telegram', 'tiktok', 'working_hours',
  'home_notification', 'welcome_modal', 'payment.card.active', 'payment.card.discount_percent', 'payment.bank.active'];

export async function getConfig() {
  return Object.fromEntries((await query('select key, value from duoshop.configs')).map((r) => [r.key, r.value]));
}

route('GET', '/bootstrap', async ({ user }) => {
  const all = await getConfig();
  return { user, config: Object.fromEntries(PUBLIC_CONFIG.map((k) => [k, all[k] ?? ''])) };
});

const LISTS = {
  category: `select c.id, c.name, c.slug, c.thumbnail, c.description,
      (select count(*) from duoshop.duo_accounts a where a.category_id = c.id) total,
      (select count(*) from duoshop.duo_accounts a where a.category_id = c.id and a.status = 'sold') sold
    from duoshop.account_categories c where c.active order by c.updated_at desc, c.id`,
  random: `select c.id, c.name, c.slug, c.thumbnail, c.description,
      (select count(*) from duoshop.random_accounts a where a.category_id = c.id) total,
      (select count(*) from duoshop.random_accounts a where a.category_id = c.id and a.status = 'sold') sold
    from duoshop.random_categories c where c.active order by c.updated_at desc, c.id`,
  service: `select s.id, s.name, s.slug, s.thumbnail, s.description, s.icon, s.color,
      (select min(p.price) from duoshop.service_packages p where p.service_id = s.id and p.active) from_price,
      (select count(*) from duoshop.service_orders o where o.service_id = s.id) total
    from duoshop.services s where s.active order by s.id`,
  lucky: `select w.id, w.name, w.slug, w.thumbnail, w.description,
      (select coalesce(sum(h.spin_count), 0)::bigint from duoshop.wheel_spins h where h.lucky_wheel_id = w.id) total
    from duoshop.lucky_wheels w where w.active order by w.updated_at desc, w.id`,
};

route('GET', '/home', async () => {
  const [category, service, random, lucky, recent, top, notifications] = await Promise.all([
    query(LISTS.category), query(LISTS.service), query(LISTS.random), query(LISTS.lucky),
    query(`select left(u.username, 3) || '***' username, t.type, t.amount, t.created_at
           from duoshop.money_transactions t join duoshop.users u on u.id = t.user_id order by t.id desc limit 20`),
    query(`select left(u.username, 3) || '***' username, sum(t.amount)::bigint total
           from duoshop.money_transactions t join duoshop.users u on u.id = t.user_id
           where t.type = 'deposit'
             and t.created_at >= date_trunc('month', now() at time zone 'Asia/Ho_Chi_Minh') at time zone 'Asia/Ho_Chi_Minh'
           group by u.id order by total desc limit 3`),
    query('select id, class_favicon, content from duoshop.notifications order by id desc'),
  ]);
  return { category, service, random, lucky, recent, top, notifications };
});

route('GET', '/lists/:kind', async ({ params }) => {
  if (!Object.hasOwn(LISTS, params.kind)) fail('Not found', 404);
  return query(LISTS[params.kind]);
});

// ---- Duolingo accounts ----
const ACCOUNT_COLS = 'a.id, a.price, a.status, a.course, a.league, a.total_xp, a.streak, a.gems, a.has_super, a.note, a.thumb';

route('GET', '/category/:slug', async ({ params, query: f }) => {
  const category = await one('select id, name, description from duoshop.account_categories where slug = $1 and active', [params.slug]);
  if (!category) fail('Category not found', 404);
  const where = ['a.category_id = $1']; const args = [category.id];
  const add = (sql, v) => { args.push(v); where.push(sql.replace('?', `$${args.length}`)); };
  add('a.status = ?', f.status === 'sold' ? 'sold' : 'available');
  if (/^\d{1,15}$/.test(f.code || '')) add('a.id = ?', Number(f.code));
  const range = /^(\d{1,12})-(\d{1,12})?$/.exec(f.price_range || '');
  if (range) { add('a.price >= ?', Number(range[1])); if (range[2]) add('a.price <= ?', Number(range[2])); }
  if (COURSES.includes(f.course)) add('a.course = ?', f.course);
  if (LEAGUES.includes(f.league)) add('a.league = ?', f.league);
  if (/^\d{1,5}$/.test(f.streak || '')) add('a.streak >= ?', Number(f.streak));
  if (f.super === '1') add('a.has_super = ?', true);
  const w = where.join(' and ');
  const rows = await query(`select ${ACCOUNT_COLS} from duoshop.duo_accounts a where ${w}
    order by a.id desc limit ${PAGE_SIZE} offset ${(pageOf(f) - 1) * PAGE_SIZE}`, args);
  const { n } = await one(`select count(*) n from duoshop.duo_accounts a where ${w}`, args);
  return { category, rows, total: n, pageSize: PAGE_SIZE };
});

route('GET', '/account/:id', async ({ params }) => {
  const a = await one(`select ${ACCOUNT_COLS}, a.images from duoshop.duo_accounts a
    join duoshop.account_categories c on c.id = a.category_id where a.id = $1 and c.active`, [idParam(params.id)]);
  return a || fail('Account not found', 404);
});

// ---- Mystery accounts ----
route('GET', '/random/:slug', async ({ params, query: f }) => {
  const category = await one('select id, name, description from duoshop.random_categories where slug = $1 and active', [params.slug]);
  if (!category) fail('Category not found', 404);
  const rows = await query(`select id, price, thumbnail from duoshop.random_accounts
    where category_id = $1 and status = 'available' order by id desc limit ${PAGE_SIZE} offset ${(pageOf(f) - 1) * PAGE_SIZE}`, [category.id]);
  const { n } = await one("select count(*) n from duoshop.random_accounts where category_id = $1 and status = 'available'", [category.id]);
  return { category, rows, total: n, pageSize: PAGE_SIZE };
});

route('GET', '/random-account/:id', async ({ params }) => {
  const a = await one(`select a.id, a.price, a.status, a.note, a.thumbnail, c.name category
    from duoshop.random_accounts a join duoshop.random_categories c on c.id = a.category_id
    where a.id = $1 and c.active`, [idParam(params.id)]);
  return a || fail('Account not found', 404);
});

// ---- Purchase (regular and mystery accounts) ----
const BUYABLE = {
  account: { table: 'duo_accounts', cat: 'account_categories', fk: 'category_id', label: 'Account', ref: 'A' },
  random_account: { table: 'random_accounts', cat: 'random_categories', fk: 'category_id', label: 'Mystery account', ref: 'RA' },
};
route('POST', '/purchase/:context/:id', async ({ params, body, user }) => {
  const b = Object.hasOwn(BUYABLE, params.context) ? BUYABLE[params.context] : fail('Not found', 404);
  const id = idParam(params.id);
  return tx(async (q) => {
    const [a] = await q(`select a.id, a.price from duoshop.${b.table} a join duoshop.${b.cat} c on c.id = a.${b.fk}
      where a.id = $1 and a.status = 'available' and c.active for update of a`, [id]);
    if (!a) fail('This account has been sold or no longer exists');
    // If the price changed after the page was opened, make the customer confirm again.
    if (body.price !== undefined && Number(body.price) !== a.price) fail('The price just changed. Please reload the page.');
    const info = { code: body.discount_code, context: params.context, itemId: id, price: a.price, userId: user.id };
    const d = await resolveDiscount(q, { ...info, lock: true });
    const balance = await moveMoney(q, user.id, {
      type: 'purchase', amount: -d.final, description: `${b.label} #${id}${discountNote(d)}`, reference: `${b.ref}-${id}`,
    });
    await recordDiscount(q, d, info);
    await q(`update duoshop.${b.table} set status = 'sold', buyer_id = $2, sold_price = $3, sold_at = now(), updated_at = now() where id = $1`,
      [id, user.id, d.final]);
    return { balance };
  });
}, { auth: 'user' });

// ---- Services ----
route('GET', '/service/:slug', async ({ params }) => {
  const s = await one('select id, name, slug, description, thumbnail, icon, color, requires_password from duoshop.services where slug = $1 and active', [params.slug]);
  if (!s) fail('Service not found', 404);
  s.packages = await query('select id, name, price, estimated_time, description from duoshop.service_packages where service_id = $1 and active order by price, id', [s.id]);
  return s;
});

route('POST', '/service/:slug/order', async ({ params, body, user }) => {
  const packageId = int(body.package_id, 'Package', { min: 1 });
  const account = str(body.duo_username, 'Duolingo username or email', { max: 150 });
  const note = str(body.note, 'Note', { min: 0, max: 500 });
  return tx(async (q) => {
    const [p] = await q(`select p.id, p.price, p.name, s.id service_id, s.name service, s.requires_password from duoshop.service_packages p
      join duoshop.services s on s.id = p.service_id
      where p.id = $1 and s.slug = $2 and p.active and s.active`, [packageId, params.slug]);
    if (!p) fail('This package does not exist');
    // Never store a password the service does not need.
    const pw = p.requires_password ? str(body.duo_password, 'Duolingo password', { max: 100 }) : '';
    if (body.price !== undefined && Number(body.price) !== p.price) fail('The price just changed. Please reload the page.');
    const info = { code: body.discount_code, context: 'service', itemId: p.id, price: p.price, userId: user.id };
    const d = await resolveDiscount(q, { ...info, lock: true });
    const [o] = await q(`insert into duoshop.service_orders(user_id, service_id, service_package_id, duo_username, duo_password, note, price)
      values ($1,$2,$3,$4,$5,$6,$7) returning id`, [user.id, p.service_id, p.id, account, pw, note, d.final]);
    const balance = await moveMoney(q, user.id, {
      type: 'purchase', amount: -d.final, description: `${p.service} order #${o.id}${discountNote(d)}`, reference: `SV-${o.id}`,
    });
    await recordDiscount(q, d, info);
    return { balance };
  });
}, { auth: 'user' });

route('POST', '/discount/check', async ({ body, user }) => {
  await rateLimit(`discount:${user.id}`, 30, 300);
  const context = oneOf(body.context, 'Order type', ['account', 'random_account', 'service']);
  const itemId = int(body.item_id, 'Item', { min: 1 });
  const table = { account: 'duo_accounts', random_account: 'random_accounts', service: 'service_packages' }[context];
  const item = await one(`select price from duoshop.${table} where id = $1`, [itemId]);
  if (!item) fail('Item not found', 404);
  const d = await resolveDiscount(query, { code: str(body.code, 'Discount code', { max: 50 }), context, itemId, price: item.price, userId: user.id });
  return { price: item.price, final: d.final, discount: d.discount };
}, { auth: 'user' });

// ---- Prize wheel ----
route('GET', '/lucky/:slug', async ({ params }) => {
  const w = await one('select id, name, slug, description, rules, price_per_spin, config from duoshop.lucky_wheels where slug = $1 and active', [params.slug]);
  if (!w) fail('Wheel not found', 404);
  const sum = w.config.reduce((s, r) => s + r.probability, 0);
  w.config = w.config.map((r) => ({ type: r.type, content: r.content, amount: r.amount, percent: Math.round((r.probability / sum) * 1000) / 10 }));
  w.history = await query(`select h.id, left(u.username, 3) || '***' username, h.spin_count, h.total_cost, h.description, h.created_at
    from duoshop.wheel_spins h join duoshop.users u on u.id = h.user_id where h.lucky_wheel_id = $1 order by h.id desc limit 10`, [w.id]);
  return w;
});

export function pickReward(config, roll = randomInt) {
  const total = config.reduce((s, r) => s + r.probability, 0);
  let n = roll(total); // 0 .. total-1
  return config.findIndex((r) => (n -= r.probability) < 0);
}

route('POST', '/lucky/:slug/spin', async ({ params, body, user }) => {
  const count = int(body.spin_count, 'Spins', { min: 1, max: 10 });
  return tx(async (q) => {
    const [w] = await q('select id, name, price_per_spin, config from duoshop.lucky_wheels where slug = $1 and active', [params.slug]);
    if (!w) fail('Wheel not found', 404);
    const cost = w.price_per_spin * count;
    const index = pickReward(w.config);
    const reward = w.config[index];
    const won = reward.amount * count;
    const [h] = await q(`insert into duoshop.wheel_spins(user_id, lucky_wheel_id, spin_count, total_cost, reward_type, reward_amount, description)
      values ($1,$2,$3,$4,$5,$6,$7) returning id`, [user.id, w.id, count, cost, reward.type, won, reward.content]);
    const balance = await moveMoney(q, user.id, { type: 'purchase', amount: -cost, description: `${w.name} x${count}`, reference: `LW-${h.id}` });
    const col = reward.type === 'xp' ? 'xp' : 'gem';
    await q(`update duoshop.users set ${col} = ${col} + $2 where id = $1`, [user.id, won]);
    return { index, content: reward.content, count, type: reward.type, amount: won, balance };
  });
}, { auth: 'user' });

// ---- Withdraw money, redeem XP and gems ----
route('POST', '/withdraw/money', async ({ body, user }) => {
  const amount = int(body.amount, 'Amount', { min: 100000, max: 10000000 });
  const note = str(body.user_note, 'Payout details', { min: 5, max: 255 });
  return tx(async (q) => {
    const [w] = await q('insert into duoshop.money_withdrawals(user_id, amount, user_note) values ($1,$2,$3) returning id', [user.id, amount, note]);
    return { balance: await moveMoney(q, user.id, { type: 'withdraw', amount: -amount, description: `Withdrawal request #${w.id}`, reference: `WD-${w.id}` }) };
  });
}, { auth: 'user' });

const RESOURCE_LIMITS = { xp: { min: 100, max: 1000000 }, gem: { min: 10, max: 100000 } };
route('POST', '/withdraw/:type', async ({ params, body, user }) => {
  const type = oneOf(params.type, 'Type', ['xp', 'gem']);
  const label = type === 'xp' ? 'XP amount' : 'Gem amount';
  const amount = int(body.amount, label, RESOURCE_LIMITS[type]);
  const name = str(body.duo_username, 'Duolingo username', { max: 50 });
  const note = str(body.user_note, 'Note', { min: 0, max: 255 });
  return tx(async (q) => {
    const [ok] = await q(`update duoshop.users set ${type} = ${type} - $2 where id = $1 and ${type} >= $2 returning id`, [user.id, amount]);
    if (!ok) fail(`You do not have enough ${type === 'xp' ? 'XP' : 'gems'}`);
    await q('insert into duoshop.resource_withdrawals(user_id, type, amount, duo_username, user_note) values ($1,$2,$3,$4,$5)',
      [user.id, type, amount, name, note]);
    return { ok: true };
  });
}, { auth: 'user' });

// ---- The user's own history ----
const MINE = {
  transactions: ['id, type, amount, balance_before, balance_after, description, created_at', 'money_transactions', 'user_id = $1', 'id'],
  accounts: ['id, account_name, password, sold_price price, sold_at created_at', 'duo_accounts', 'buyer_id = $1', 'sold_at'],
  randoms: ['id, account_name, password, note_buyer, sold_price price, sold_at created_at', 'random_accounts', 'buyer_id = $1', 'sold_at'],
  services: [`id, (select name from duoshop.services s where s.id = t.service_id) service,
    (select name from duoshop.service_packages p where p.id = t.service_package_id) package,
    duo_username, price, status, admin_note, created_at`, 'service_orders', 'user_id = $1', 'id'],
  spins: [`id, (select name from duoshop.lucky_wheels w where w.id = t.lucky_wheel_id) wheel, spin_count, total_cost,
    reward_type, reward_amount, description, created_at`, 'wheel_spins', 'user_id = $1', 'id'],
  cards: ['id, telco, amount, received_amount, serial, status, created_at', 'card_deposits', 'user_id = $1', 'id'],
  banks: ['transaction_id, bank, amount, content, created_at', 'bank_deposits', 'user_id = $1', 'created_at'],
  withdrawals: ['id, amount, user_note, admin_note, status, created_at', 'money_withdrawals', 'user_id = $1', 'id'],
  xp: ['id, amount, duo_username, user_note, admin_note, status, created_at', 'resource_withdrawals', "user_id = $1 and type = 'xp'", 'id'],
  gem: ['id, amount, duo_username, user_note, admin_note, status, created_at', 'resource_withdrawals', "user_id = $1 and type = 'gem'", 'id'],
};
route('GET', '/me/:kind', async ({ params, query: f, user }) => {
  if (!Object.hasOwn(MINE, params.kind)) fail('Not found', 404);
  const [cols, table, where, order] = MINE[params.kind];
  const rows = await query(`select ${cols} from duoshop.${table} t where ${where} order by ${order} desc limit ${PAGE_SIZE} offset ${(pageOf(f) - 1) * PAGE_SIZE}`, [user.id]);
  const { n } = await one(`select count(*) n from duoshop.${table} t where ${where}`, [user.id]);
  return { rows, total: n, pageSize: PAGE_SIZE };
}, { auth: 'user' });

route('GET', '/img/:id', async ({ params, res }) => {
  if (!/^[0-9a-f-]{36}$/.test(params.id)) fail('Not found', 404);
  const img = await one('select mime, data from duoshop.images where id = $1', [params.id]);
  if (!img) fail('Not found', 404);
  res.setHeader('Content-Type', img.mime);
  res.setHeader('Cache-Control', 'public, max-age=31536000, s-maxage=31536000, immutable');
  res.end(img.data);
});
