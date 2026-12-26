import { useEffect, useState } from 'react';
import { Link, NavLink, Route, Routes, useLocation, useParams } from 'react-router-dom';
import { RESOURCES, SETTINGS } from '../../shared/resources.js';
import { api, NotFound, num, PageState, Pager, Status, time, useAction, useApi, useApp, useEscape, useTitle, vnd } from '../lib.jsx';
import { Icon } from '../ui.jsx';

const QUEUES = { services: 'Service orders', withdrawals: 'Withdrawals', resources: 'XP & gem requests' };
const LOGS = { transactions: 'Balance changes', cards: 'Card top-ups', banks: 'Bank top-ups', spins: 'Wheel spins', discounts: 'Discount uses' };

export default function Admin() {
  const { pathname } = useLocation();
  const { data, reload } = useApi('/admin/dashboard');
  useEffect(() => { reload(); }, [pathname, reload]);
  const s = data?.stats;
  const count = { services: s?.pending_services, withdrawals: s?.pending_withdrawals, resources: s?.pending_resources };
  const links = (base, items) => Object.entries(items).map(([k, t]) => <NavLink key={k} to={`/admin/${base}/${k}`}>{t}{base === 'queue' && count[k] > 0 && <span className="adm-count">{count[k]}</span>}</NavLink>);
  return (
    <div className="adm">
      <aside className="adm-side">
        <Link to="/"><Icon name="fa-arrow-left" /> Back to shop</Link><NavLink to="/admin" end>Dashboard</NavLink>
        <h4>To do</h4>{links('queue', QUEUES)}
        <h4>Shop</h4>{links('r', Object.fromEntries(Object.entries(RESOURCES).map(([k, r]) => [k, r.title])))}
        <h4>Customers</h4><NavLink to="/admin/users">Users</NavLink>{links('log', LOGS)}
        <h4>System</h4><NavLink to="/admin/settings">Settings</NavLink>
      </aside>
      <main className="adm-main"><Routes>
        <Route index element={<Dashboard data={data} />} />
        <Route path="r/:res" element={<ByParam C={Resource} p="res" ok={RESOURCES} />} />
        <Route path="queue/:kind" element={<ByParam C={Queue} p="kind" ok={QUEUES} />} />
        <Route path="log/:kind" element={<ByParam C={Log} p="kind" ok={LOGS} />} />
        <Route path="users" element={<Users />} />
        <Route path="settings" element={<Settings />} />
        <Route path="*" element={<NotFound />} />
      </Routes></main>
    </div>
  );
}
// keyed by param so search and page number start over when switching pages
function ByParam({ C, p, ok }) {
  const v = useParams()[p];
  return Object.hasOwn(ok, v) ? <C key={v} id={v} /> : <NotFound />;
}

function Dashboard({ data }) {
  useTitle('Admin');
  if (!data) return <PageState />;
  const { stats: s, days } = data;
  const max = Math.max(1, ...days.flatMap((d) => [d.deposits, d.purchases]));
  return <><div className="adm-bar"><h1>Dashboard</h1></div>
    <div className="adm-stats">
      <Link to="/admin/queue/services"><b>{num(s.pending_services)}</b>Orders to do</Link><Link to="/admin/queue/withdrawals"><b>{num(s.pending_withdrawals)}</b>Withdrawal requests</Link><Link to="/admin/queue/resources"><b>{num(s.pending_resources)}</b>XP & gem requests</Link>
      <Link to="/admin/users"><b>{num(s.users)}</b>Users</Link><Link to="/admin/r/accounts"><b>{num(s.accounts)}</b>Accounts in stock</Link><Link to="/admin/r/random-accounts"><b>{num(s.randoms)}</b>Mystery accounts in stock</Link>
      <div><b>{vnd(s.held)}</b>Total customer balances</div><div><b>{(s.image_bytes / 1e6).toFixed(1)} MB</b>Image storage (150 MB max)</div>
    </div>
    <div className="adm-card"><h2>Last 7 days</h2><table><thead><tr><th>Day</th><th>Top-ups</th><th>Sales</th></tr></thead><tbody>{days.map((d) => <tr key={d.day}><td>{d.day}</td>{[['deposits', 'var(--green)'], ['purchases', 'var(--blue)']].map(([k, c]) => <td key={k} style={{ width: '45%' }}><div style={{ height: 6, borderRadius: 3, background: c, width: `${(d[k] / max) * 100}%` }} />{vnd(d[k])}</td>)}</tr>)}</tbody></table></div></>;
}

function useList(path) {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const { data, error, reload } = useApi(`${path}${path.includes('?') ? '&' : '?'}${new URLSearchParams({ page, search })}`);
  return { data, error, reload, page, setPage, search: <form onSubmit={(e) => { e.preventDefault(); setSearch(e.target.q.value.trim()); setPage(1); }}><input name="q" type="search" placeholder="Search name or ID" aria-label="Search" /></form> };
}
function Dialog({ title, onClose, children }) {
  useEscape(onClose);
  return <div className="adm-dialog"><div role="dialog" aria-label={title}><div className="adm-bar"><h1>{title}</h1><button className="abtn" onClick={onClose}>Close</button></div>{children}</div></div>;
}

async function uploadImage(file) {
  let blob = file;
  if (file.type !== 'image/gif') { // shrink and convert to WebP before sending
    const bmp = await createImageBitmap(file).catch(() => { throw new Error('This image could not be read'); });
    const k = Math.min(1, 1280 / Math.max(bmp.width, bmp.height));
    const cv = document.createElement('canvas');
    cv.width = Math.round(bmp.width * k); cv.height = Math.round(bmp.height * k);
    cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height);
    blob = await new Promise((r) => cv.toBlob(r, 'image/webp', 0.8));
  }
  if (blob.size > 600000) throw new Error('Image is still too large after compression (600 KB max)');
  const data = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result.split(',')[1]); r.onerror = no; r.readAsDataURL(blob); });
  return (await api('/admin/images', { data })).url;
}
function ImageInput({ value, onChange }) {
  const [busy, run] = useAction();
  return <div className="adm-img">{value && <img src={value} alt="" referrerPolicy="no-referrer" />}<input value={value || ''} placeholder="Paste an https link or upload" onChange={(e) => onChange(e.target.value)} />
    <input type="file" accept="image/*" aria-label="Upload image" disabled={busy} style={{ width: 110 }} onChange={(e) => { const f = e.target.files[0]; e.target.value = ''; if (f) run(async () => onChange(await uploadImage(f))); }} /></div>;
}
function ImagesInput({ value = [], onChange }) {
  const [busy, run] = useAction();
  return <div><textarea rows={3} value={value.join('\n')} placeholder="One image link per line" onChange={(e) => onChange(e.target.value.split('\n'))} />
    <input type="file" accept="image/*" multiple disabled={busy} aria-label="Upload images" onChange={(e) => { const fs = [...e.target.files]; e.target.value = ''; run(async () => { let list = value.filter(Boolean); for (const f of fs) { list = [...list, await uploadImage(f)]; onChange(list); } }); }} />{busy && ' Uploading...'}</div>;
}
function WheelInput({ value, onChange }) {
  const cells = value?.length === 8 ? value : Array.from({ length: 8 }, () => ({ type: 'xp', content: '', amount: '', probability: '' }));
  const set = (i, k, v) => onChange(cells.map((c, j) => (j === i ? { ...c, [k]: v } : c)));
  return <div className="adm-wheel">{cells.map((c, i) => <div key={i}><b>{i + 1}</b><select aria-label="Type" value={c.type} onChange={(e) => set(i, 'type', e.target.value)}><option value="xp">XP</option><option value="gem">Gems</option></select>
    <input aria-label="Label" placeholder="Label shown to customers" value={c.content} onChange={(e) => set(i, 'content', e.target.value)} /><input aria-label="Amount" type="number" placeholder="Amount" value={c.amount} onChange={(e) => set(i, 'amount', e.target.value)} /><input aria-label="Weight" type="number" placeholder="Weight" value={c.probability} onChange={(e) => set(i, 'probability', e.target.value)} /></div>)}</div>;
}
function RefSelect({ f, value, onChange }) {
  const { data = [] } = useApi(`/admin/options/${f.ref}`);
  return <select value={value ?? ''} required onChange={(e) => onChange(e.target.value)}><option value="">Please choose</option>{data.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select>;
}
const localDate = (v) => { if (!v) return ''; const d = new Date(v); return Number.isNaN(+d) ? v : new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16); };
function Field({ f, row, set }) {
  const v = row[f.key];
  const on = (x) => set({ ...row, [f.key]: x });
  if (f.type === 'readonly') return null;
  if (f.type === 'bool') return <label className="check"><input type="checkbox" checked={!!v} onChange={(e) => on(e.target.checked)} />{f.label}</label>;
  const el = {
    textarea: () => <textarea rows={3} value={v ?? ''} onChange={(e) => on(e.target.value)} />,
    int: () => <input type="number" min={f.min} max={f.max} value={v ?? ''} onChange={(e) => on(e.target.value)} />,
    select: () => <select value={v ?? ''} onChange={(e) => on(e.target.value)}><option value="">{f.required ? 'Please choose' : 'None'}</option>{f.options.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>,
    ref: () => <RefSelect f={f} value={v} onChange={on} />, image: () => <ImageInput value={v} onChange={on} />, images: () => <ImagesInput value={v} onChange={on} />, wheel: () => <WheelInput value={v} onChange={on} />,
    secret: () => <input type="password" autoComplete="new-password" value={v ?? ''} placeholder={row[`${f.key}_set`] ? 'Saved. Leave empty to keep it' : 'Not set'} onChange={(e) => on(e.target.value)} />,
    date: () => <input type="datetime-local" value={localDate(v)} onChange={(e) => on(e.target.value ? new Date(e.target.value).toISOString() : '')} />,
  }[f.type] || (() => <input value={v ?? ''} onChange={(e) => on(e.target.value)} />);
  const Wrap = ['image', 'images', 'wheel'].includes(f.type) ? 'div' : 'label';
  return <Wrap className={Wrap === 'div' ? 'adm-field' : undefined}><span style={{ fontWeight: 600 }}>{f.label}{f.required && ' *'}</span>{el()}{f.hint && <small>{f.hint}</small>}</Wrap>;
}

function Cell({ f, row, names }) {
  const v = row[f.key];
  if (f.type === 'image') return v ? <img src={v} alt="" loading="lazy" referrerPolicy="no-referrer" /> : null;
  if (f.type === 'bool') return v ? 'Yes' : 'No';
  if (f.type === 'int') return num(v);
  if (f.type === 'ref') return names[v] || v;
  if (f.type === 'select') return f.options.find((o) => o[0] === String(v))?.[1] || '';
  if (f.key === 'status') return <Status value={v} />;
  return v;
}
function Resource({ id }) {
  const r = RESOURCES[id];
  useTitle(r.title);
  const { toast } = useApp();
  const l = useList(`/admin/r/${id}`);
  const [edit, setEdit] = useState(null);
  const [bulk, setBulk] = useState(false);
  const [busy, run] = useAction();
  const ref = r.fields.find((f) => f.type === 'ref');
  const { data: opts = [] } = useApi(ref ? `/admin/options/${ref.ref}` : null);
  const names = Object.fromEntries(opts.map((o) => [o.id, o.name]));
  const cols = r.fields.filter((f) => f.list);
  const blank = () => Object.fromEntries(r.fields.filter((f) => 'default' in f).map((f) => [f.key, f.default]));
  const save = (e) => { e.preventDefault(); run(async () => {
    if (bulk) { const { count } = await api('/admin/bulk/random-accounts', edit); toast(`Added ${count} accounts`); }
    else { await api(`/admin/r/${id}${edit.id ? `/${edit.id}` : ''}`, edit); toast('Saved'); }
    setEdit(null); l.reload();
  }); };
  const del = (row) => confirm(`Delete #${row.id} permanently? This cannot be undone.`) && run(async () => { await api(`/admin/r/${id}/${row.id}`, undefined, 'DELETE'); toast('Deleted'); l.reload(); });
  return <><div className="adm-bar"><h1>{r.title}</h1>{l.search}{r.bulk && <button className="abtn" onClick={() => { setBulk(true); setEdit(blank()); }}>Add many</button>}<button className="abtn abtn--main" onClick={() => { setBulk(false); setEdit(blank()); }}>Add new</button></div>
    {!l.data ? <PageState error={l.error} /> : <div className="adm-card adm-scroll"><table><thead><tr><th>ID</th>{cols.map((f) => <th key={f.key}>{f.label}</th>)}<th /></tr></thead>
      <tbody>{l.data.rows.map((row) => <tr key={row.id}><td>{row.id}</td>{cols.map((f) => <td key={f.key} className={f.type === 'int' ? 'num' : ''}><Cell f={f} row={row} names={names} /></td>)}
        <td><div className="adm-row"><button className="abtn" onClick={() => { setBulk(false); setEdit(row); }}>Edit</button>{row.status !== 'sold' && <button className="abtn abtn--bad" disabled={busy} onClick={() => del(row)}>Delete</button>}</div></td></tr>)}
        {!l.data.rows.length && <tr><td colSpan={cols.length + 2}>Nothing here yet</td></tr>}</tbody></table></div>}
    {l.data && <Pager page={l.page} total={l.data.total} pageSize={l.data.pageSize} onPage={l.setPage} />}
    {edit && <Dialog title={bulk ? 'Add many mystery accounts' : edit.id ? `Edit #${edit.id}` : 'Add new'} onClose={() => setEdit(null)}><form className="adm-form" onSubmit={save}>
      {bulk && <label>Accounts, one per line *<textarea rows={8} required value={edit.accounts || ''} placeholder={'login1|password1\nlogin2|password2'} onChange={(e) => setEdit({ ...edit, accounts: e.target.value })} /></label>}
      {r.fields.filter((f) => !bulk || !['account_name', 'password'].includes(f.key)).map((f) => <Field key={f.key} f={f} row={edit} set={setEdit} />)}
      <button className="abtn abtn--main" disabled={busy}>{busy ? 'Saving...' : 'Save'}</button></form></Dialog>}</>;
}

const LABELS = { id: 'ID', username: 'Customer', service: 'Service', package: 'Package', duo_username: 'Duolingo account', duo_password: 'Duolingo password', note: 'Customer note', price: 'Price', status: 'Status', admin_note: 'Shop note', created_at: 'Date', amount: 'Amount', user_note: 'Customer note', type: 'Type', balance_after: 'Balance after', description: 'Details', telco: 'Carrier', received_amount: 'Received', serial: 'Serial', transaction_id: 'Transaction', bank: 'Bank', content: 'Transfer note', wheel: 'Wheel', spin_count: 'Spins', total_cost: 'Cost', reward_type: 'Prize', reward_amount: 'Prize amount', code: 'Code', context: 'Order type', item_id: 'Item', original_price: 'Original price', discount_amount: 'Discount' };
const NUMS = ['price', 'amount', 'balance_after', 'received_amount', 'total_cost', 'reward_amount', 'original_price', 'discount_amount'];
const WORDS = { xp: 'XP', gem: 'Gems', account: 'Account', random_account: 'Mystery account', service: 'Service' };
const show = (k, v) => k === 'created_at' ? time(v) : NUMS.includes(k) ? num(v) : k === 'status' || (k === 'type' && !WORDS[v]) ? <Status value={v} /> : ['type', 'reward_type', 'context'].includes(k) ? WORDS[v] : v;
function Table({ l, actions }) {
  if (!l.data) return <PageState error={l.error} />;
  const { rows } = l.data;
  const keys = Object.keys(rows[0] || {});
  return <><div className="adm-card adm-scroll"><table><thead><tr>{keys.map((k) => <th key={k}>{LABELS[k] || k}</th>)}{actions && <th />}</tr></thead><tbody>
    {rows.map((r) => <tr key={r.id ?? r.transaction_id}>{keys.map((k) => <td key={k} className={NUMS.includes(k) ? 'num' : ''}>{show(k, r[k])}</td>)}{actions && <td>{actions(r)}</td>}</tr>)}
    {!rows.length && <tr><td>All clear, nothing here</td></tr>}</tbody></table></div><Pager page={l.page} total={l.data.total} pageSize={l.data.pageSize} onPage={l.setPage} /></>;
}
function Log({ id }) { useTitle(LOGS[id]); const l = useList(`/admin/log/${id}`); return <><div className="adm-bar"><h1>{LOGS[id]}</h1></div><Table l={l} /></>; }

function Queue({ id }) {
  useTitle(QUEUES[id]);
  const { toast } = useApp();
  const [all, setAll] = useState(false);
  const l = useList(`/admin/queue/${id}?all=${all ? 1 : 0}`);
  const [act, setAct] = useState(null);
  const [busy, run] = useAction();
  const send = (e) => { e.preventDefault(); const admin_note = e.target.note.value; run(async () => { await api(`/admin/queue/${id}/${act.row.id}`, { action: act.action, admin_note }); toast('Done'); setAct(null); l.reload(); }); };
  const no = act?.action === 'reject';
  return <><div className="adm-bar"><h1>{QUEUES[id]}</h1><select aria-label="Filter" value={all ? '1' : ''} onChange={(e) => { setAll(!!e.target.value); l.setPage(1); }}><option value="">To do</option><option value="1">All</option></select></div>
    <Table l={l} actions={(row) => ['pending', 'processing'].includes(row.status) && <div className="adm-row"><button className="abtn abtn--main" onClick={() => setAct({ row, action: 'approve' })}>Complete</button><button className="abtn abtn--bad" onClick={() => setAct({ row, action: 'reject' })}>Reject</button></div>} />
    {act && <Dialog title={`${no ? 'Reject' : 'Complete'} #${act.row.id}`} onClose={() => setAct(null)}><form className="adm-form" onSubmit={send}>
      <p>{no ? 'The customer gets a full refund.' : 'Only confirm once everything has been delivered.'}</p><label>Note for the customer{no && ' *'}<input name="note" required={no} maxLength={255} /></label><button className="abtn abtn--main" disabled={busy}>{no ? 'Reject and refund' : 'Mark as completed'}</button></form></Dialog>}</>;
}

function Users() {
  useTitle('Users');
  const { toast, refresh } = useApp();
  const l = useList('/admin/users');
  const [u, setU] = useState(null);
  const [busy, run] = useAction();
  const save = (e) => { e.preventDefault(); run(async () => { await api(`/admin/users/${u.id}`, u); toast('Saved'); setU(null); l.reload(); refresh(); }); };
  const on = (k) => (e) => setU({ ...u, [k]: e.target.value });
  return <><div className="adm-bar"><h1>Users</h1>{l.search}</div>
    {!l.data ? <PageState error={l.error} /> : <div className="adm-card adm-scroll"><table><thead><tr>{['ID', 'Username', 'Email', 'Balance', 'Total top-up', 'XP', 'Gems', 'Role', 'Joined', ''].map((h) => <th key={h}>{h}</th>)}</tr></thead><tbody>{l.data.rows.map((r) => <tr key={r.id}><td>{r.id}</td><td>{r.username} {r.banned && <span className="tag tag--bad">Suspended</span>}</td><td>{r.email}</td><td className="num">{num(r.balance)}</td><td className="num">{num(r.total_deposited)}</td><td className="num">{num(r.xp)}</td><td className="num">{num(r.gem)}</td><td>{r.role === 'admin' ? 'Admin' : 'Customer'}</td><td>{time(r.created_at)}</td><td><button className="abtn" onClick={() => setU(r)}>Edit</button></td></tr>)}</tbody></table></div>}
    {l.data && <Pager page={l.page} total={l.data.total} pageSize={l.data.pageSize} onPage={l.setPage} />}
    {u && <Dialog title={`${u.username} (#${u.id})`} onClose={() => setU(null)}><form className="adm-form" onSubmit={save}>
      <p>Current balance: <b>{vnd(u.balance)}</b></p>
      <label>Add or remove balance (₫)<input type="number" value={u.balance_change || ''} placeholder="For example 50000 or -50000" onChange={on('balance_change')} /></label>
      {u.balance_change && <label>Reason *<input required maxLength={200} value={u.reason || ''} onChange={on('reason')} /></label>}
      <label>Role<select value={u.role} onChange={on('role')}><option value="member">Customer</option><option value="admin">Admin</option></select></label>
      <label>Set a new password<input type="password" autoComplete="new-password" minLength={8} value={u.new_password || ''} placeholder="Leave empty to keep it" onChange={on('new_password')} /></label>
      <label className="check"><input type="checkbox" checked={u.banned} onChange={(e) => setU({ ...u, banned: e.target.checked })} />Suspend this account</label>
      <button className="abtn abtn--main" disabled={busy}>Save</button></form></Dialog>}</>;
}

function Settings() {
  useTitle('Settings');
  const { toast, refresh } = useApp();
  const { data, error, reload } = useApi('/admin/settings');
  const [row, setRow] = useState(null);
  const [busy, run] = useAction();
  useEffect(() => { if (data) setRow(data); }, [data]);
  if (!row) return <PageState error={error} />;
  const save = (e) => { e.preventDefault(); run(async () => { await api('/admin/settings', row); await refresh(); reload(); toast('Settings saved'); }); };
  return <form onSubmit={save}><div className="adm-bar"><h1>Settings</h1><button className="abtn abtn--main" disabled={busy}>Save</button></div>
    {SETTINGS.map((g) => <div key={g.id} className="adm-card"><h2>{g.title}</h2><div className="adm-form">{g.fields.map((f) => <Field key={f.key} f={f} row={row} set={setRow} />)}
      {g.id === 'card' && <small>Callback URL for the partner: {location.origin}/api/callback/card</small>}{g.id === 'bank' && <small>Webhook URL for SePay: {location.origin}/api/callback/sepay</small>}</div></div>)}</form>;
}
