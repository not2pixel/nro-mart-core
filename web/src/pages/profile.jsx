import { useEffect, useState } from 'react';
import { Link, NavLink, useNavigate, useParams } from 'react-router-dom';
import { api, NotFound, num, PageState, Pager, Status, time, useAction, useApi, useApp, useTitle, vnd } from '../lib.jsx';
import { Icon } from '../ui.jsx';
import { Head } from './shop.jsx';

const MENU = [['', 'fa-user', 'Overview'], ['services', 'fa-clipboard-list', 'My orders'], ['accounts', 'fa-id-badge', 'My accounts'], ['randoms', 'fa-gift', 'My mystery accounts'],
  ['deposit-bank', 'fa-building-columns', 'Bank top-up'], ['deposit-card', 'fa-sim-card', 'Phone card top-up'], ['transactions', 'fa-chart-line', 'Balance history'], ['withdraw', 'fa-money-bill-wave', 'Withdraw'],
  ['spins', 'fa-dharmachakra', 'My spins'], ['redeem-xp', 'fa-bolt', 'Redeem XP'], ['redeem-gem', 'fa-gem', 'Redeem gems'], ['password', 'fa-key', 'Password']];
function Shell({ title, children }) {
  useTitle(title);
  const { config } = useApp();
  return <><Head title={title} /><div className="profile">
    <nav className="tabs" aria-label="Profile">{MENU.filter(([k]) => k !== 'deposit-card' || config['payment.card.active'] === '1').map(([k, i, t]) => <NavLink key={k} to={`/profile${k && `/${k}`}`} end><Icon name={i} />{t}</NavLink>)}</nav>
    <div className="profile__main">{children}</div>
  </div></>;
}

export function Profile() {
  const { user, refresh, config } = useApp();
  const nav = useNavigate();
  const [, run] = useAction();
  const logout = () => run(async () => { await api('/auth/logout', {}); nav('/'); await refresh(); });
  useEffect(() => { refresh().catch(() => {}); }, [refresh]);
  const tiles = [['fa-wallet', 'green', vnd(user.balance), 'Balance', '/profile/deposit-bank', 'Top up'], ['fa-coins', 'orange', vnd(user.total_deposited), 'Total topped up', '/profile/transactions', 'History'],
    ['fa-bolt', 'yellow', num(user.xp), 'XP won', '/profile/redeem-xp', 'Redeem'], ['fa-gem', 'blue', num(user.gem), 'Gems won', '/profile/redeem-gem', 'Redeem']];
  return <Shell title="Profile">
    <div className="me"><div className="me__face">{user.username[0].toUpperCase()}</div><div><h2>{user.username}</h2><p>{user.email}</p><p className="mute">Customer #{user.id} · Joined {time(user.created_at)}</p></div></div>
    <h2>Statistics</h2>
    <div className="tiles">{tiles.map(([i, c, v, l, to, t]) => <div key={l} className="tile"><Icon name={i} className={`t-${c}`} /><div><b>{v}</b><small>{l}</small></div><Link to={to}>{t}</Link></div>)}</div>
    <h2>Latest orders</h2><Log kind="services" />
    <div className="form-row">{user.role === 'admin' && <Link to="/admin" className="btn btn--blue">Admin</Link>}<button className="btn btn--line" onClick={logout}>Log out</button></div>
    {config.email && <p className="mute">Need help? Write to {config.email}.</p>}
  </Shell>;
}

/** Simple form: fields = [key, label, input props | list of options, hint] */
function Form({ fields, submit, onSubmit }) {
  const blank = Object.fromEntries(fields.map(([k]) => [k, '']));
  const [v, setV] = useState(blank);
  const [busy, run] = useAction();
  return <form className="panel form" onSubmit={(e) => { e.preventDefault(); run(async () => { if ((await onSubmit(v)) !== false) setV(blank); }); }}>
    {fields.map(([k, label, p, hint]) => <div key={k} className="field"><label htmlFor={k}>{label}</label>
      {Array.isArray(p) ? <select id={k} required value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })}><option value="">Please choose</option>{p.map(([val, t]) => <option key={val} value={val}>{t}</option>)}</select>
        : <input id={k} required value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} {...p} />}{hint && <p className="hint">{hint}</p>}</div>)}
    <button className="btn" disabled={busy}>{busy ? 'One moment...' : submit}</button>
  </form>;
}

export function ChangePassword() {
  const { toast } = useApp();
  const pw = { type: 'password', autoComplete: 'new-password', minLength: 8 };
  return <Shell title="Password"><Form submit="Change password" fields={[['current_password', 'Current password', { type: 'password', autoComplete: 'current-password' }], ['new_password', 'New password', pw, 'At least 8 characters'], ['confirm', 'Repeat new password', pw]]}
    onSubmit={async (v) => { if (v.new_password !== v.confirm) throw new Error('The two new passwords do not match'); await api('/auth/change-password', v); toast('Password changed'); }} /></Shell>;
}

const money = (k, sign) => (r) => <span className={r[k] < 0 ? 'neg' : ''}>{sign && r[k] > 0 && '+'}{vnd(r[k])}</span>;
const when = ['Date', (r) => time(r.created_at)];
const status = ['Status', (r) => <Status value={r.status} />];
const note = ['Shop note', (r) => r.admin_note];
const creds = [['Login', (r) => <b>{r.account_name}</b>], ['Password', (r) => <b>{r.password}</b>], ['Price', money('price')]];
const redeem = (label) => ['', [when, [label, (r) => num(r.amount)], ['Duolingo username', (r) => r.duo_username], status, note]];
const LOGS = {
  transactions: ['Balance history', [when, ['Type', (r) => <Status value={r.type} />], ['Amount', money('amount', 1)], ['Balance after', money('balance_after')], ['Details', (r) => r.description]]],
  accounts: ['My accounts', [when, ...creds]],
  randoms: ['My mystery accounts', [when, ...creds, ['Note', (r) => r.note_buyer]]],
  services: ['My orders', [when, ['Order', (r) => <><b>{r.service}</b><br />{r.package}</>], ['Duolingo account', (r) => r.duo_username], ['Price', money('price')], status, note]],
  spins: ['My spins', [when, ['Wheel', (r) => r.wheel], ['Spins', (r) => r.spin_count], ['Cost', money('total_cost')], ['Prize', (r) => `${num(r.reward_amount)} ${r.reward_type === 'xp' ? 'XP' : 'gems'}`]]],
  cards: ['', [when, ['Carrier', (r) => r.telco], ['Card value', money('amount')], ['Received', money('received_amount')], ['Serial', (r) => r.serial], status]],
  banks: ['', [when, ['Bank', (r) => r.bank], ['Amount', money('amount')], ['Transaction', (r) => r.transaction_id]]],
  withdrawals: ['', [when, ['Amount', money('amount')], ['Pay to', (r) => r.user_note], status, note]],
  xp: redeem('XP'), gem: redeem('Gems'),
};
function Log({ kind, version = 0 }) {
  const [page, setPage] = useState(1);
  const { data, error } = useApi(`/me/${kind}?page=${page}&v=${version}`);
  if (!data) return <PageState error={error} />;
  const cols = LOGS[kind][1];
  if (!data.rows.length) return <div className="panel mute">Nothing here yet.</div>;
  return <><div className="table"><table><thead><tr>{cols.map(([h]) => <th key={h}>{h}</th>)}</tr></thead>
    <tbody>{data.rows.map((r) => <tr key={r.id ?? r.transaction_id}>{cols.map(([h, f]) => <td key={h}>{f(r)}</td>)}</tr>)}</tbody></table></div>
    <Pager page={page} total={data.total} pageSize={data.pageSize} onPage={setPage} /></>;
}
export function History() {
  const { kind } = useParams();
  const l = Object.hasOwn(LOGS, kind) && LOGS[kind];
  if (!l?.[0]) return <NotFound />;
  return <Shell title={l[0]}><Log key={kind} kind={kind} /></Shell>;
}
/** After a form is sent, refresh the balance and the history table below it. */
function useRefreshLog() {
  const { refresh } = useApp();
  const [version, setVersion] = useState(0);
  return [version, async () => { setVersion((v) => v + 1); await refresh(); }];
}

export function DepositCard() {
  const { toast, config } = useApp();
  const [version, bump] = useRefreshLog();
  return <Shell title="Phone card top-up">
    <div className="notice"><Icon name="fa-circle-info" /><p>The fee is {config['payment.card.discount_percent']}%. If you choose the wrong card value, you only receive 50% of its real value.</p></div>
    <Form submit="Top up" fields={[['telco', 'Carrier', [['VIETTEL', 'Viettel'], ['MOBIFONE', 'Mobifone'], ['VINAPHONE', 'Vinaphone'], ['VIETNAMOBILE', 'Vietnamobile']]],
      ['amount', 'Card value', [10000, 20000, 50000, 100000, 200000, 500000].map((a) => [a, vnd(a)])], ['serial', 'Serial number', { autoComplete: 'off', maxLength: 20 }], ['pin', 'Card code', { autoComplete: 'off', maxLength: 20 }]]}
      onSubmit={async (v) => { try { toast((await api('/deposit/card', v)).message); } finally { bump(); } }} />
    <Log kind="cards" version={version} />
  </Shell>;
}

export function DepositBank() {
  const { toast } = useApp();
  const { data, error } = useApi('/bank-accounts');
  const copy = (t) => navigator.clipboard.writeText(t).then(() => toast('Copied'), () => toast('Could not copy', 'error'));
  const line = (l, v, c) => v && <div><dt>{l}</dt><dd>{v}{c && <button className="icon-btn" aria-label={`Copy ${l.toLowerCase()}`} onClick={() => copy(v)}><Icon name="fa-copy" /></button>}</dd></div>;
  return <Shell title="Bank top-up">
    <div className="notice"><Icon name="fa-circle-info" /><p>Transfer to one of the accounts below and use the <b>exact transfer note</b>. It is your personal code. Without it, your balance cannot be credited automatically.</p></div>
    {!data ? <PageState error={error} /> : !data.length ? <div className="panel mute">Bank top-up is not available right now. Please contact us.</div> : data.map((b) => (
      <div key={b.id} className="panel bank"><div><h2>{b.bank_name}</h2><span className={`tag tag--${b.auto_confirm ? 'ok' : 'wait'}`}>{b.auto_confirm ? 'Credited automatically' : 'Credited by our team'}</span>
        <dl className="bill">{line('Account holder', b.account_name)}{line('Account number', b.account_number, 1)}{line('Transfer note', b.content, 1)}{line('Branch', b.branch)}{line('Info', b.note)}</dl></div>
        <img alt={`${b.bank_name} QR code`} width="180" height="180" loading="lazy" src={`https://qr.sepay.vn/img?${new URLSearchParams({ acc: b.account_number, bank: b.bank_name, des: b.content })}`} /></div>))}
    <h2>Your bank top-ups</h2><Log kind="banks" />
  </Shell>;
}

export function WithdrawMoney() {
  const { toast } = useApp();
  const [version, bump] = useRefreshLog();
  return <Shell title="Withdraw">
    <Form submit="Request withdrawal" fields={[['amount', 'Amount (₫)', { type: 'number', min: 100000, max: 10000000 }, 'From 100,000₫ to 10,000,000₫'], ['user_note', 'Bank, account number and account holder', { minLength: 5, maxLength: 255 }]]}
      onSubmit={async (v) => { await api('/withdraw/money', v); toast('Withdrawal requested'); await bump(); }} />
    <Log kind="withdrawals" version={version} /></Shell>;
}
export function WithdrawResource({ type }) {
  const { user, toast } = useApp();
  const [version, bump] = useRefreshLog();
  const [label, min, max] = type === 'xp' ? ['XP', 100, 1000000] : ['gems', 10, 100000];
  return <Shell title={`Redeem ${label}`}>
    <div className="notice"><Icon name={type === 'xp' ? 'fa-bolt' : 'fa-gem'} /><p>You have <b>{num(user[type])} {label}</b> from the prize wheel. Tell us which Duolingo account should get them.</p></div>
    <Form submit="Redeem" fields={[['amount', `Amount of ${label}`, { type: 'number', min, max }, `From ${num(min)} to ${num(max)}`], ['duo_username', 'Duolingo username', { maxLength: 50, autoCapitalize: 'none', autoComplete: 'off' }], ['user_note', 'Note (optional)', { required: false, maxLength: 255 }]]}
      onSubmit={async (v) => { await api(`/withdraw/${type}`, v); toast('Request sent'); await bump(); }} />
    <Log kind={type} version={version} /></Shell>;
}
