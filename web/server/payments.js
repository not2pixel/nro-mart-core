import { createHash, randomInt, timingSafeEqual } from 'node:crypto';
import { query, one, tx } from './db.js';
import { route, fail, str, int, oneOf } from './http.js';
import { moveMoney } from './money.js';
import { getConfig } from './shop.js';
import { rateLimit, sha256 } from './auth.js';

const md5 = (s) => createHash('md5').update(s).digest('hex');
/** Constant-time comparison; an empty key never matches. */
export const safeEqual = (a, b) => !!a && !!b && timingSafeEqual(Buffer.from(sha256(String(a))), Buffer.from(sha256(String(b))));

// ---- Prepaid phone cards ----
const PARTNERS = ['thesieure.com', 'cardvip.vn', 'doithe1s.vn'];
const AMOUNTS = [10000, 20000, 50000, 100000, 200000, 500000];

route('POST', '/deposit/card', async ({ body, user }) => {
  const c = await getConfig();
  if (c['payment.card.active'] !== '1') fail('Card top-up is currently closed');
  if (!c['payment.card.partner_id'] || !c['payment.card.partner_key']) fail('Card top-up has not been set up yet');
  const partner = oneOf(c['payment.card.partner_website'], 'Partner website', PARTNERS);
  const telco = oneOf(body.telco, 'Carrier', ['VIETTEL', 'MOBIFONE', 'VINAPHONE', 'VIETNAMOBILE']);
  const amount = oneOf(int(body.amount, 'Card value'), 'Card value', AMOUNTS);
  const serial = str(body.serial, 'Serial number', { min: 5, max: 20 });
  const pin = str(body.pin, 'Card code', { min: 5, max: 20 });
  if (!/^\w+$/.test(serial + pin)) fail('Serial number or card code is not valid');
  await rateLimit(`card:${user.id}`, 10, 600);
  const { n } = await one("select count(*) n from duoshop.card_deposits where user_id = $1 and status = 'processing'", [user.id]);
  if (n >= 5) fail('You have too many cards being processed. Please wait.');

  // Save before calling the partner so an early callback still finds the card.
  const requestId = String(randomInt(1e11, 1e12));
  const { id } = await one(`insert into duoshop.card_deposits(user_id, telco, amount, serial, pin, request_id)
    values ($1,$2,$3,$4,$5,$6) returning id`, [user.id, telco, amount, serial, pin, requestId]);
  let r;
  try {
    const resp = await fetch(`https://${partner}/chargingws/v2`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(20000),
      body: JSON.stringify({ telco, code: pin, serial, amount, request_id: requestId, partner_id: c['payment.card.partner_id'],
        sign: md5(c['payment.card.partner_key'] + pin + serial), command: 'charging' }),
    });
    r = await resp.json();
  } catch (e) {
    // We cannot tell whether the partner got it: keep "processing" and let the callback decide.
    console.error('card partner', e.message);
    return { message: 'Card received. Waiting for the partner to confirm.' };
  }
  if ([3, 4, 100].includes(Number(r.status))) {
    await query("update duoshop.card_deposits set status = 'error', response = $2, updated_at = now() where id = $1 and status = 'processing'",
      [id, JSON.stringify(r).slice(0, 2000)]);
    fail(`Card top-up failed: ${String(r.message || 'invalid card').slice(0, 200)}`);
  }
  return { message: 'Your card is being processed. Please wait a moment.' };
}, { auth: 'user' });

async function cardCallback({ body, query: qs }) {
  const p = Object.keys(body).length ? body : qs;
  const c = await getConfig();
  const key = c['payment.card.partner_key'];
  // The signature must match, otherwise anyone could credit themselves.
  if (!key || !safeEqual(md5(`${key}${p.code}${p.serial}`), p.callback_sign)) fail('Bad signature', 403);
  return tx(async (q) => {
    const [d] = await q('select * from duoshop.card_deposits where request_id = $1 for update', [String(p.request_id)]);
    if (!d || d.pin !== String(p.code) || d.serial !== String(p.serial)) return { message: 'Invalid data' };
    if (d.status !== 'processing') return { message: 'This card was already processed.' };
    const st = Number(p.status);
    if (st === 99) return { message: 'Pending' };
    let received = 0;
    if (st === 1 || st === 2) {
      const value = Number(p.card_value ?? p.value ?? 0);
      if (!AMOUNTS.includes(value) && ![30000, 300000, 1000000].includes(value)) fail('Actual card value is not valid');
      const percent = Math.min(100, Math.max(0, Number(c['payment.card.discount_percent']) || 0));
      received = Math.floor(st === 2 ? value * 0.5 : (value * (100 - percent)) / 100);
    }
    await q('update duoshop.card_deposits set status = $2, received_amount = $3, response = $4, updated_at = now() where id = $1',
      [d.id, received ? 'success' : 'error', received, JSON.stringify({ status: p.status, message: p.message, trans_id: p.trans_id }).slice(0, 2000)]);
    if (received) {
      await moveMoney(q, d.user_id, { type: 'deposit', amount: received, reference: `CARD-${d.id}`,
        description: `${d.telco} card top-up, received ${received.toLocaleString('en-US')}₫${st === 2 ? ' (wrong value selected, 50%)' : ''}` });
    }
    return { message: 'Processed' };
  });
}
route('POST', '/callback/card', cardCallback, { external: true });
route('GET', '/callback/card', cardCallback, { external: true });

// ---- Bank transfer (SePay) ----
route('GET', '/bank-accounts', async ({ user }) => {
  const c = await getConfig();
  if (c['payment.bank.active'] !== '1') return [];
  return (await query(`select id, bank_name, account_name, account_number, branch, note, auto_confirm, prefix
    from duoshop.bank_accounts where is_active order by id`)).map((b) => ({ ...b, content: `${b.prefix}${user.id}` }));
}, { auth: 'user' });

export function userIdFrom(prefix, content) {
  // The id must follow the prefix directly, so other numbers in the transfer note are never matched.
  const m = new RegExp(`${prefix}\\s*(\\d{1,12})(?!\\d)`, 'i').exec(content);
  return m ? Number(m[1]) : 0;
}

/** Credits each bank transaction exactly once. */
async function creditBank(bank, { ref, amount, content }) {
  const userId = userIdFrom(bank.prefix, content);
  if (!ref || !userId || !Number.isSafeInteger(amount) || amount <= 0) return false;
  return tx(async (q) => {
    const [row] = await q(`insert into duoshop.bank_deposits(transaction_id, user_id, account_number, amount, content, bank)
      select $1, u.id, $3, $4, $5, $6 from duoshop.users u where u.id = $2
      on conflict (transaction_id) do nothing returning transaction_id`,
      [ref, userId, bank.account_number, amount, content.slice(0, 500), bank.bank_name]);
    if (!row) return false;
    await moveMoney(q, userId, { type: 'deposit', amount, reference: ref, description: `${bank.bank_name} top-up, transaction ${ref}` });
    return true;
  });
}

// SePay webhook: instant, no cron needed. Header "Authorization: Apikey <webhook_key>".
route('POST', '/callback/sepay', async ({ req, body }) => {
  const c = await getConfig();
  const given = /^Apikey\s+(.+)$/i.exec(req.headers.authorization || '')?.[1]?.trim();
  if (!safeEqual(given, c['payment.bank.webhook_key'])) fail('Bad webhook key', 401);
  if (body.transferType === 'in') {
    const bank = await one('select * from duoshop.bank_accounts where account_number = $1 and is_active and auto_confirm', [String(body.accountNumber)]);
    if (bank) await creditBank(bank, { ref: String(body.referenceCode || ''), amount: Number(body.transferAmount), content: String(body.content || '') });
  }
  return { success: true };
}, { external: true });

// Fallback: poll the SePay API. Call it with "Authorization: Bearer <CRON_SECRET>".
route('GET', '/cron/bank', async ({ req }) => {
  if (!safeEqual((req.headers.authorization || '').replace(/^Bearer\s+/i, ''), process.env.CRON_SECRET)) fail('Not allowed', 401);
  let credited = 0; const errors = [];
  for (const bank of await query("select * from duoshop.bank_accounts where is_active and auto_confirm and access_token <> ''")) {
    try {
      const url = new URL('https://my.sepay.vn/userapi/transactions/list');
      url.search = new URLSearchParams({ account_number: bank.account_number, limit: '20' });
      const r = await fetch(url, { headers: { Authorization: `Bearer ${bank.access_token}` }, signal: AbortSignal.timeout(10000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      for (const t of (await r.json()).transactions || []) {
        if (await creditBank(bank, { ref: String(t.reference_number || ''), amount: Number(t.amount_in), content: String(t.transaction_content || '') })) credited++;
      }
    } catch (e) { errors.push(`${bank.bank_name}: ${e.message}`); }
  }
  return { credited, errors };
}, { external: true });
