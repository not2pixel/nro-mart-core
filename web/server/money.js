import { fail } from './http.js';

/** Locks the user row, changes the balance and writes the ledger. Every balance change goes through here. */
export async function moveMoney(q, userId, { type, amount, description, reference = null }) {
  const [u] = await q('select balance from duoshop.users where id = $1 for update', [userId]);
  if (!u) fail('User not found', 404);
  const after = u.balance + amount;
  if (after < 0) fail('Not enough balance. Please top up first.');
  await q('update duoshop.users set balance = $2, total_deposited = total_deposited + $3, updated_at = now() where id = $1',
    [userId, after, type === 'deposit' ? amount : 0]);
  await q(`insert into duoshop.money_transactions(user_id, type, amount, balance_before, balance_after, description, reference_id)
           values ($1,$2,$3,$4,$5,$6,$7)`, [userId, type, amount, u.balance, after, description, reference]);
  return after;
}

/** Checks every rule of a discount code. Used by both the "Apply" button and the real purchase. */
export async function resolveDiscount(q, { code, context, itemId, price, userId, lock = false }) {
  const clean = String(code ?? '').trim().toUpperCase();
  if (!clean) return { final: price, discount: 0, row: null };
  const [d] = await q(`select * from duoshop.discount_codes where code = $1 and is_active ${lock ? 'for update' : ''}`, [clean]);
  if (!d) fail('This discount code is not valid');
  if (d.expire_date && d.expire_date < new Date()) fail('This discount code has expired');
  if (d.usage_limit && d.usage_count >= d.usage_limit) fail('This discount code has been fully used');
  if (d.applicable_to && d.applicable_to !== context) fail('This discount code does not apply to this kind of order');
  if (d.item_ids?.length && !d.item_ids.map(Number).includes(itemId)) fail('This discount code does not apply to this item');
  if (price < d.min_purchase_amount) fail(`This code needs an order of at least ${d.min_purchase_amount.toLocaleString('en-US')}₫`);
  if (d.per_user_limit) {
    const [{ n }] = await q('select count(*) n from duoshop.discount_usages where discount_code_id = $1 and user_id = $2', [d.id, userId]);
    if (n >= d.per_user_limit) fail('You have already used this discount code');
  }
  let discount = d.discount_value;
  if (d.discount_type === 'percentage') {
    discount = Math.floor((price * d.discount_value) / 100);
    if (d.max_discount_value) discount = Math.min(discount, d.max_discount_value);
  }
  discount = Math.min(discount, price);
  return { final: price - discount, discount, row: d };
}

export async function recordDiscount(q, { row, final, discount }, { context, itemId, price, userId }) {
  if (!row) return;
  await q('update duoshop.discount_codes set usage_count = usage_count + 1 where id = $1', [row.id]);
  await q(`insert into duoshop.discount_usages(discount_code_id, user_id, context, item_id, original_price, discounted_price, discount_amount)
           values ($1,$2,$3,$4,$5,$6,$7)`, [row.id, userId, context, itemId, price, final, discount]);
}
export const discountNote = (d) => (d.discount ? ` (discount: ${d.discount.toLocaleString('en-US')}₫)` : '');
