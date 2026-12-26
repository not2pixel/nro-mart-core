import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import pg from 'pg';
import { startLocalDb } from '../scripts/local-db.js';

let db, server, base, api, dir;
const md5 = (s) => createHash('md5').update(s).digest('hex');
function client() {
  let cookie = '';
  return async (method, path, body, headers = {}) => {
    const r = await fetch(`${base}/api${path}`, { method, headers: { origin: base, cookie, 'content-type': 'application/json', ...headers }, body: body && JSON.stringify(body) });
    const set = r.headers.get('set-cookie'); if (set) cookie = set.split(';')[0];
    return { status: r.status, ...(await r.json()) };
  };
}
const sql = async (t, p) => (await db.admin.query(t, p)).rows;
const user = async (name) => (await sql('select * from duoshop.users where username = $1', [name]))[0];
async function signup(name, balance = 0) {
  const c = client();
  const r = await c('POST', '/auth/register', { username: name, email: `${name}@test.local`, password: 'mat-khau-test' });
  assert.equal(r.status, 200, r.error);
  if (balance) await sql('update duoshop.users set balance = $2 where username = $1', [name, balance]);
  await sql('delete from duoshop.rate_limits');
  return c;
}
async function newAccount(price = 50000) {
  const [{ id }] = await sql(`insert into duoshop.duo_accounts(category_id, account_name, password, price, course, streak)
    values ((select min(id) from duoshop.account_categories), 'secret_login', 'secret_pass', $1, 'Spanish', 30) returning id`, [price]);
  return Number(id);
}

before(async () => {
  dir = mkdtempSync(`${tmpdir()}/duoshop-test-`);
  db = await startLocalDb({ dir: `${dir}/db`, port: 54398, persistent: false });
  // Stand-in for the Ruined Waves side of the shared database.
  await sql(`create schema game; create schema auth;
    create table public.profiles(id int primary key, coins int); insert into public.profiles values (1, 500);
    create table public.runs(id int); create table game.players(id int); create table auth.users(id int);`);
  process.env.DATABASE_URL = db.url;
  api = (await import('../server/app.js')).default;
  server = http.createServer(api).listen(0);
  base = `http://localhost:${server.address().port}`;
});
after(async () => {
  server.closeAllConnections(); server.close();
  await (await import('../server/db.js')).getPool().end();
  await db.stop(); rmSync(dir, { recursive: true, force: true });
});

test('the shop role cannot touch Ruined Waves data', async () => {
  const c = new pg.Client({ connectionString: db.url }); await c.connect();
  for (const q of ['select * from public.profiles', 'update public.profiles set coins = 0', 'delete from public.profiles', 'drop table public.profiles',
    'alter table public.profiles add x int', 'select * from game.players', 'select * from auth.users', 'drop schema duoshop cascade',
    'delete from duoshop.money_transactions', 'create schema x', 'set role postgres']) {
    await assert.rejects(c.query(q), /permission denied|must be owner/, q);
  }
  await c.end();
  assert.deepEqual(await sql('select * from public.profiles'), [{ id: 1, coins: 500 }]);
});

test('running schema/role/seed again neither loses nor duplicates data', async () => {
  const { readFileSync } = await import('node:fs');
  const count = () => sql('select (select count(*) from duoshop.service_packages) a, (select count(*) from duoshop.lucky_wheels) b, (select count(*) from duoshop.notifications) c');
  const a = await count();
  for (const f of ['schema', 'role', 'seed']) await sql(readFileSync(new URL(`../db/${f}.sql`, import.meta.url), 'utf8').replace('__APP_PASSWORD__', 'local'));
  assert.deepEqual(await count(), a);
});

test('sign up, log in, permissions', async () => {
  const c = await signup('khach01');
  assert.equal((await c('GET', '/bootstrap')).user.username, 'khach01');
  assert.equal((await c('GET', '/admin/dashboard')).status, 403);
  assert.equal((await client()('GET', '/me/transactions')).status, 401);
  assert.equal((await client()('POST', '/auth/register', { username: 'KHACH01', email: 'khac@test.local', password: 'mat-khau-test' })).status, 400);
  assert.equal((await client()('POST', '/auth/login', { username: 'khach01', password: 'sai' })).status, 400);
  assert.equal((await client()('POST', '/auth/login', { username: 'khach01@test.local', password: 'mat-khau-test' })).status, 200);
  assert.equal((await c('POST', '/withdraw/money', {}, { origin: 'https://evil.example' })).status, 403);
});

test('public API never leaks account logins or payment keys', async () => {
  await sql(`update duoshop.configs set value = 'SECRET_KEY' where key in ('payment.card.partner_key', 'payment.bank.webhook_key')`);
  const id = await newAccount();
  const c = client();
  const text = JSON.stringify([await c('GET', '/bootstrap'), await c('GET', '/home'), await c('GET', `/account/${id}`), await c('GET', '/category/high-streak-accounts?streak=7&course=Spanish')]);
  assert.match(text, new RegExp(`"id":${id}`));
  assert.doesNotMatch(text, /secret_|SECRET_KEY/);
});

test('two buyers, one account: one wins and is charged once', async () => {
  const [a, b] = [await signup('mua_a', 60000), await signup('mua_b', 60000)];
  const id = await newAccount();
  const r = await Promise.all([a('POST', `/purchase/account/${id}`, {}), b('POST', `/purchase/account/${id}`, {})]);
  assert.deepEqual(r.map((x) => x.status).sort(), [200, 400]);
  assert.equal(Number((await user('mua_a')).balance) + Number((await user('mua_b')).balance), 70000);
  const winner = r[0].status === 200 ? a : b;
  assert.equal((await winner('GET', '/me/accounts')).rows[0].password, 'secret_pass');
});

test('buying many accounts at once can never go below zero', async () => {
  const c = await signup('nhanh_tay', 60000);
  const ids = await Promise.all([1, 2, 3, 4].map(() => newAccount()));
  const r = await Promise.all(ids.map((id) => c('POST', `/purchase/account/${id}`, {})));
  assert.equal(r.filter((x) => x.status === 200).length, 1);
  assert.equal(Number((await user('nhanh_tay')).balance), 10000);
});

test('discount limits apply to real purchases', async () => {
  await sql(`insert into duoshop.discount_codes(code, discount_value, max_discount_value, usage_limit, applicable_to) values ('GIAM50', 50, 20000, 1, 'account')`);
  const c = await signup('co_ma', 200000);
  const [x, y] = [await newAccount(), await newAccount()];
  assert.equal((await c('POST', '/discount/check', { code: 'giam50', context: 'account', item_id: x })).final, 30000);
  assert.equal((await c('POST', `/purchase/account/${x}`, { discount_code: 'GIAM50' })).balance, 170000);
  assert.equal((await c('POST', `/purchase/account/${y}`, { discount_code: 'GIAM50' })).status, 400);
  assert.equal(Number((await user('co_ma')).balance), 170000);
});

test('wheel: charges and credits match the number of spins', async () => {
  const c = await signup('may_man', 50000);
  const r = await c('POST', '/lucky/gem-wheel/spin', { spin_count: 3 });
  assert.equal(r.status, 200, r.error);
  const u = await user('may_man');
  assert.equal(Number(u.balance), 20000); assert.equal(Number(u.gem), r.amount);
  assert.equal((await c('POST', '/lucky/gem-wheel/spin', { spin_count: 3 })).status, 400);
  assert.equal(Number((await user('may_man')).gem), r.amount);
  const { pickReward } = await import('../server/shop.js');
  const cells = [{ probability: 0 }, { probability: 2 }, { probability: 1 }];
  assert.deepEqual([0, 1, 2].map((n) => pickReward(cells, () => n)), [1, 1, 2]);
});

test('service order: a rejected order is refunded once and the Duolingo password is erased', async () => {
  const c = await signup('thue_cay', 100000);
  const s = await c('GET', '/service/xp-boost');
  const p = s.packages[0];
  assert.equal((await c('POST', '/service/streak-builder/order', { package_id: p.id, duo_username: 'a', duo_password: 'b' })).status, 400);
  assert.equal((await c('POST', '/service/xp-boost/order', { package_id: p.id, duo_username: 'a', duo_password: 'b' })).balance, 100000 - p.price);
  const admin = await signup('quan_tri'); await sql(`update duoshop.users set role = 'admin' where username = 'quan_tri'`);
  const { rows } = await admin('GET', '/admin/queue/services');
  const act = () => admin('POST', `/admin/queue/services/${rows[0].id}`, { action: 'reject', admin_note: 'sold out' });
  assert.deepEqual((await Promise.all([act(), act()])).map((r) => r.status).sort(), [200, 400]);
  assert.equal(Number((await user('thue_cay')).balance), 100000);
  assert.deepEqual((await sql('select duo_password from duoshop.service_orders')).map((r) => r.duo_password), ['']);
  assert.equal((await c('POST', '/service/xp-boost/order', { package_id: p.id, duo_username: 'a' })).status, 400);
  const sup = (await c('GET', '/service/super-duolingo')).packages[0];
  assert.equal((await c('POST', '/service/super-duolingo/order', { package_id: sup.id, duo_username: 'a', duo_password: 'not-needed' })).status, 200);
  assert.equal((await sql("select count(*)::int n from duoshop.service_orders where duo_password <> ''"))[0].n, 0);
});

test('admin: create, edit and delete everything', async () => {
  const c = client(); await c('POST', '/auth/login', { username: 'quan_tri', password: 'mat-khau-test' });
  const cat = await c('POST', '/admin/r/account-categories', { name: 'Đặc Biệt', active: true });
  assert.equal((await sql('select slug from duoshop.account_categories where id = $1', [cat.id]))[0].slug, 'dac-biet');
  const acc = { category_id: cat.id, account_name: 'x', password: 'y', price: 1000, course: 'French', league: 'Diamond', streak: 5, images: ['https://a.b/c.png'] };
  const a = await c('POST', '/admin/r/accounts', acc); assert.equal(a.status, 200, a.error);
  assert.equal((await c('POST', `/admin/r/accounts/${a.id}`, { ...acc, price: 2000, status: 'sold', buyer_id: 1 })).status, 200);
  const [row] = await sql('select price, status, buyer_id from duoshop.duo_accounts where id = $1', [a.id]);
  assert.deepEqual(row, { price: 2000, status: 'available', buyer_id: null });
  assert.equal((await c('DELETE', `/admin/r/account-categories/${cat.id}`)).status, 400);
  assert.equal((await c('DELETE', `/admin/r/accounts/${a.id}`)).status, 200);
  assert.equal((await c('DELETE', `/admin/r/account-categories/${cat.id}`)).status, 200);
  const rc = (await c('GET', '/admin/r/random-categories')).rows[0];
  assert.equal((await c('POST', '/admin/bulk/random-accounts', { category_id: rc.id, price: 20000, accounts: 'a|1\nb|2|3' })).count, 2);
  const wheel = (await c('GET', '/admin/r/wheels')).rows[0];
  assert.equal((await c('POST', `/admin/r/wheels/${wheel.id}`, wheel)).status, 200);
  assert.equal((await c('POST', '/admin/r/discount-codes', { code: 'abc123', discount_type: 'percentage', discount_value: 10, item_ids: '1, 2', expire_date: '2030-01-01T00:00' })).status, 200);
  assert.equal((await c('POST', '/admin/r/notifications', { class_favicon: 'fa-bell', content: 'hi' })).status, 200);
  for (const k of ['transactions', 'cards', 'banks', 'spins', 'discounts']) assert.equal((await c('GET', `/admin/log/${k}`)).status, 200, k);
  for (const k of ['services', 'withdrawals', 'resources']) assert.equal((await c('GET', `/admin/queue/${k}?all=1`)).status, 200, k);
  for (const k of ['transactions', 'accounts', 'randoms', 'services', 'spins', 'cards', 'banks', 'withdrawals', 'xp', 'gem']) assert.equal((await c('GET', `/me/${k}`)).status, 200, k);
  assert.equal((await c('GET', '/admin/dashboard')).days.length, 7);
  const set = await c('GET', '/admin/settings');
  assert.equal(set['payment.card.partner_key_set'], true); assert.equal(set['payment.card.partner_key'], undefined);
  assert.equal((await c('POST', '/admin/settings', { site_name: 'Shop X', facebook: 'javascript:alert(1)' })).status, 400);
  const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  const img = await c('POST', '/admin/images', { data: png });
  const got = await fetch(base + img.url); assert.equal(got.headers.get('content-type'), 'image/png');
  assert.equal((await c('POST', '/admin/images', { data: Buffer.from('<svg onload=1>').toString('base64') })).status, 400);
});

test('card callback: bad signatures are refused, repeats are not credited twice', async () => {
  await signup('nap_the'); const u = await user('nap_the');
  await sql(`insert into duoshop.card_deposits(user_id, telco, amount, serial, pin, request_id) values ($1, 'VIETTEL', 100000, '11111', '22222', '999')`, [u.id]);
  const p = { status: 1, request_id: '999', declared_value: 100000, value: 100000, amount: 80000, code: '22222', serial: '11111', telco: 'VIETTEL', trans_id: '1' };
  const cb = (sign) => client()('POST', '/callback/card', { ...p, callback_sign: sign }, { origin: '' });
  assert.equal((await cb('sai')).status, 403);
  assert.equal((await cb(md5('2222211111'))).status, 403);
  const ok = md5('SECRET_KEY2222211111');
  await Promise.all([cb(ok), cb(ok)]);
  const after = await user('nap_the');
  assert.equal(Number(after.balance), 80000); assert.equal(Number(after.total_deposited), 80000);
});

test('SePay webhook: needs the key, each transaction is credited once', async () => {
  await signup('nap_bank'); const u = await user('nap_bank');
  await sql(`insert into duoshop.bank_accounts(bank_name, account_name, account_number, auto_confirm) values ('MBBank', 'SHOP', '0123456789', true)`);
  const b = { transferType: 'in', accountNumber: '0123456789', referenceCode: 'FT1', transferAmount: 50000, content: `MBVCB.123456 DUOSHOP${u.id} chuyen tien` };
  const hook = (key, x = {}) => client()('POST', '/callback/sepay', { ...b, ...x }, { origin: '', authorization: `Apikey ${key}` });
  assert.equal((await hook('sai')).status, 401);
  await Promise.all([hook('SECRET_KEY'), hook('SECRET_KEY')]);
  await hook('SECRET_KEY', { referenceCode: 'FT2', content: 'chuyen khoan 1' });
  await hook('SECRET_KEY', { referenceCode: 'FT3', transferType: 'out' });
  assert.equal(Number((await user('nap_bank')).balance), 50000);
  assert.equal((await client()('GET', '/cron/bank')).status, 401);
});

test('the ledger always matches the balances', async () => {
  const bad = await sql('select id from duoshop.money_transactions where balance_after <> balance_before + amount or balance_after < 0');
  assert.equal(bad.length, 0);
});
