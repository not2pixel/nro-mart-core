import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { COURSES, LEAGUES } from '../../shared/resources.js';
import { ago, api, eta, num, PageState, Pager, plural, useAction, useApi, useApp, useTitle, vnd } from '../lib.jsx';
import { Art, Ask, Baggy, Icon, Modal } from '../ui.jsx';

export const KINDS = {
  service: { path: '/services', title: 'Services', sub: 'Pick a boost for your account', action: 'Order now', icon: 'fa-bolt', color: 'green', stats: (x) => [x.from_price && `From ${vnd(x.from_price)}`, x.total > 0 && plural(x.total, 'order')] },
  category: { path: '/accounts', title: 'Accounts', sub: 'Skip ahead with a ready-made account', action: 'View details', icon: 'fa-id-badge', color: 'blue', stats: (x) => [`${num(x.total - x.sold)} available`, `${num(x.sold)} sold`] },
  random: { path: '/mystery', title: 'Mystery boxes', sub: 'Every box hides a surprise account', action: 'Try your luck', icon: 'fa-gift', color: 'purple', stats: (x) => [`${num(x.total - x.sold)} left`, `${num(x.sold)} sold`] },
  lucky: { path: '/wheel', title: 'Prize wheels', sub: 'Spin to win XP and gems', action: 'Spin now', icon: 'fa-dharmachakra', color: 'orange', stats: (x) => [plural(x.total, 'spin')] },
};
const Cards = ({ kind, items }) => { const k = KINDS[kind]; return (
  <div className="cards">{items.map((x) => (
    <Link key={x.id} to={`${k.path}/${x.slug}`} className="card card--center">
      <Art src={x.thumbnail} icon={x.icon || k.icon} color={x.color || k.color} />
      <h3>{x.name}</h3>
      <div className="badges">{k.stats(x).filter(Boolean).map((t) => <span key={t} className="badge">{t}</span>)}</div>
      <span className="btn btn--line btn--full">{k.action}</span>
    </Link>))}
  </div>); };
const Section = ({ title, children }) => <section className="section"><h2 className="section__title">{title}</h2>{children}</section>;
export const Head = ({ title, sub, back }) => <header className="head">{back && <Link to={back} className="head__back" aria-label="Back"><Icon name="fa-arrow-left" /></Link>}<div><h1>{title}</h1>{sub && <p>{sub}</p>}</div></header>;

export function Lists({ kind }) {
  const k = KINDS[kind];
  useTitle(k.title);
  const { data, error } = useApi(`/lists/${kind}`);
  if (!data) return <PageState error={error} />;
  return <><Head title={k.title} sub={k.sub} />{data.length ? <Cards kind={kind} items={data} /> : <Ask>Nothing here yet. Check back soon!</Ask>}</>;
}

function Welcome({ notifications }) {
  const { config: c } = useApp();
  const [open, setOpen] = useState(() => c.welcome_modal === '1' && !sessionStorage.getItem('welcomed'));
  const close = () => { sessionStorage.setItem('welcomed', '1'); setOpen(false); };
  if (!open) return null;
  return <Modal title={`Welcome to ${c.site_name}!`} onClose={close} footer={<button className="btn" onClick={close}>Continue</button>}>
    <div className="center"><Baggy size={110} /></div>
    <ul className="facts">{notifications.map((n) => <li key={n.id}><Icon name={n.class_favicon} className="t-green" />{n.content}</li>)}</ul>
  </Modal>;
}

const VERB = { deposit: 'topped up', withdraw: 'withdrew', purchase: 'spent', refund: 'was refunded' };
const QUICK = [['/profile/deposit-bank', 'fa-wallet', 'Top up'], ['/profile', 'fa-user', 'My account'], ['/services', 'fa-bolt', 'Services'], ['/wheel', 'fa-dharmachakra', 'Prize wheel']];
export function Home() {
  useTitle('');
  const { config: c } = useApp();
  const { data, error } = useApi('/home');
  const [notice, setNotice] = useState(true);
  if (!data) return <PageState error={error} />;
  const long = data.recent.length > 4;
  const recent = long ? [...data.recent, ...data.recent] : data.recent;
  return (
    <>
      <div className="intro">
        <Link to="/services" className="promo">
          <div className="promo__text"><h1>Level up your Duolingo without the grind</h1><p>XP, streaks, gems, leagues and Super</p><span className="btn">Shop now</span></div>
          <div className="promo__art" aria-hidden="true"><Icon name="fa-fire" /><Icon name="fa-gem" /><Icon name="fa-crown" /><Icon name="fa-bolt" /><Baggy size={190} className="baggy--wave" /></div>
        </Link>
        <aside className="top3"><h2><Icon name="fa-trophy" /> Top 3 this month</h2>
          {data.top.length ? <ol className="rank">{data.top.map((d, i) => <li key={i}><span className={`rank__n rank__n--${i + 1}`}>{i + 1}</span><b>{d.username}</b><span>{vnd(d.total)}</span></li>)}</ol> : <p className="mute center">No top-ups yet</p>}
          <Link to="/profile/deposit-bank" className="btn btn--blue btn--full">Top up now</Link></aside>
      </div>
      {c.home_notification && notice && <div className="notice"><Icon name="fa-bullhorn" /><p className="pre">{c.home_notification}</p><button className="icon-btn" aria-label="Dismiss" onClick={() => setNotice(false)}><Icon name="fa-xmark" /></button></div>}
      <section className="panel recent"><h2><Icon name="fa-clock" /> Recent transactions</h2>
        <div className="recent__view"><ul className={`feed ${long ? 'feed--long' : ''}`}>{recent.map((t, i) => <li key={i} aria-hidden={i >= data.recent.length || undefined}><span><b>{t.username}</b> {VERB[t.type]} <b className="t-green">{vnd(Math.abs(t.amount))}</b></span><small>{ago(t.created_at)}</small></li>)}</ul>{!recent.length && <p className="mute">No transactions yet</p>}</div></section>
      <Section title="Quick actions"><div className="quick">{QUICK.map(([to, i, t]) => <Link key={to} to={to}><Icon name={i} /><b>{t}</b></Link>)}</div></Section>
      {Object.keys(KINDS).map((k) => data[k].length > 0 && <Section key={k} title={KINDS[k].title}><Cards kind={k} items={data[k]} /></Section>)}
      <Welcome notifications={data.notifications} />
    </>
  );
}

const FILTERS = [
  ['course', 'Course', COURSES.map((x) => [x, x]), 'All courses'],
  ['streak', 'Streak', [[7, '7+ days'], [30, '30+ days'], [100, '100+ days'], [365, '365+ days']], 'Any streak'],
  ['league', 'League', LEAGUES.map((x) => [x, x]), 'Any league'],
  ['price_range', 'Price', [['0-50000', 'Under 50K'], ['50000-200000', '50K to 200K'], ['200000-500000', '200K to 500K'], ['500000-', 'Over 500K']], 'Any price'],
  ['super', 'Super', [['1', 'With Super']], 'With or without Super'],
  ['status', 'Status', [['sold', 'Sold']], 'Available'],
];
const Stats = ({ a }) => <div className="mini"><span className="t-orange" title="Streak"><Icon name="fa-fire" />{num(a.streak)}</span><span className="t-yellow" title="Total XP"><Icon name="fa-bolt" />{num(a.total_xp)}</span><span className="t-blue" title="Gems"><Icon name="fa-gem" />{num(a.gems)}</span></div>;
export function Category() {
  const { slug } = useParams();
  const [sp, setSp] = useSearchParams();
  const { data, error } = useApi(`/category/${slug}?${sp}`);
  const [cat, setCat] = useState(null);
  useEffect(() => { if (data) setCat(data.category); }, [data]);
  useTitle(cat?.name);
  const set = (k, v) => { const n = new URLSearchParams(sp); if (v) n.set(k, v); else n.delete(k); if (k !== 'page') n.delete('page'); setSp(n); };
  if (error) return <PageState error={error} />;
  return <><Head title={cat?.name || 'Loading...'} sub={cat?.description} back="/accounts" />
    <form className="panel filters" onSubmit={(e) => { e.preventDefault(); set('code', e.target.code.value.trim()); }}>
      <div className="grid3"><div className="field"><label htmlFor="code">Account ID</label><input key={sp.get('code') || ''} id="code" name="code" inputMode="numeric" placeholder="Any" defaultValue={sp.get('code') || ''} /></div>
        {FILTERS.map(([k, label, opts, all]) => <div key={k} className="field"><label htmlFor={k}>{label}</label><select id={k} value={sp.get(k) || ''} onChange={(e) => set(k, e.target.value)}><option value="">{all}</option>{opts.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></div>)}</div>
      <div className="filters__btns"><button type="button" className="btn btn--line" onClick={() => setSp({})}>Reset</button><button className="btn btn--blue">Search</button></div></form>
    {!data ? <PageState /> : <>
      {data.rows.length ? <div className="cards">{data.rows.map((a) => <Link key={a.id} to={`/account/${a.id}`} className="card">
        <Art src={a.thumb} icon={a.has_super ? 'fa-crown' : 'fa-id-badge'} color={a.has_super ? 'purple' : 'blue'} />
        <span className="card__id">#{a.id}</span>
        <div className="card__foot"><h3>{a.course}</h3><b className="price">{vnd(a.price)}</b></div><Stats a={a} /><p>{a.league} League{a.has_super && ' · Super'}</p><span className="btn btn--line btn--full">View details</span></Link>)}</div>
        : <Ask>No accounts match. Try fewer filters.</Ask>}
      <Pager page={Number(sp.get('page')) || 1} total={data.total} pageSize={data.pageSize} onPage={(p) => { set('page', String(p)); window.scrollTo(0, 0); }} /></>}
  </>;
}

/** Discount code box: result is null | { final, discount } | { error }. */
function useDiscount(context, itemId) {
  const [code, setCode] = useState('');
  const [result, setResult] = useState(null);
  const [busy, run] = useAction();
  useEffect(() => setResult(null), [itemId, code]);
  const check = () => run(async () => {
    try { setResult(await api('/discount/check', { code, context, item_id: itemId })); } catch (e) { setResult({ error: e.message }); }
  });
  return { code, setCode, result, busy, check };
}
const Discount = ({ d, disabled }) => <div className="field"><label htmlFor="discount">Discount code <small>Optional</small></label>
  <div className="inline"><input id="discount" value={d.code} autoComplete="off" onChange={(e) => d.setCode(e.target.value)} /><button type="button" className="btn btn--line" disabled={disabled || !d.code.trim() || d.busy} onClick={d.check}>Apply</button></div>
  {d.result && <p role="status" className={d.result.error ? 'msg msg--bad' : 'msg'}>{d.result.error || `You save ${vnd(d.result.discount)}. New total: ${vnd(d.result.final)}`}</p>}</div>;

function BuyModal({ item, context, onClose, onBought }) {
  const { user, refresh, toast } = useApp();
  const nav = useNavigate();
  const [busy, run] = useAction();
  const d = useDiscount(context, item.id);
  const price = d.result?.final ?? item.price;
  const missing = price - user.balance;
  const buy = () => run(async () => {
    try { await api(`/purchase/${context}/${item.id}`, { price: item.price, discount_code: d.code.trim() || undefined }); } catch (e) { onBought(); throw e; }
    await refresh();
    toast('It is yours! Your login details are below.');
    nav(context === 'account' ? '/profile/accounts' : '/profile/randoms');
  });
  const canBuy = missing <= 0 || (d.code.trim() && !d.result);
  return <Modal title={`Buy account #${item.id}?`} onClose={onClose} footer={canBuy
    ? <button className="btn" disabled={busy} onClick={buy}>{busy ? 'Buying...' : `Buy for ${vnd(price)}`}</button> : <Link className="btn btn--blue" to="/profile/deposit-bank">Top up {vnd(missing)}</Link>}>
    <dl className="bill"><div><dt>Price</dt><dd>{vnd(price)}</dd></div><div><dt>Your balance</dt><dd>{vnd(user.balance)}</dd></div></dl>
    <Discount d={d} />{!canBuy && <p className="msg msg--bad">You need {vnd(missing)} more to buy this account.</p>}</Modal>;
}
function Buy({ item, context, reload }) {
  const { user } = useApp();
  const nav = useNavigate();
  const [open, setOpen] = useState(false);
  if (item.status !== 'available') return <div className="notice"><Icon name="fa-lock" /><p>This account has already been sold.</p></div>;
  return <><button className="btn btn--full" onClick={() => (user ? setOpen(true) : nav('/login', { state: { from: location.pathname } }))}>{user ? `Buy for ${vnd(item.price)}` : 'Log in to buy'}</button>
    {open && <BuyModal item={item} context={context} onClose={() => setOpen(false)} onBought={reload} />}</>;
}
const Tile = ({ icon, color, value, label }) => <div className="tile"><Icon name={icon} className={`t-${color}`} /><div><b>{value}</b><small>{label}</small></div></div>;

export function AccountDetail() {
  const { id } = useParams();
  const { data: a, error, reload } = useApi(`/account/${id}`);
  useTitle(`Account #${id}`);
  if (!a) return <PageState error={error} />;
  const images = a.images.length ? a.images : [a.thumb].filter(Boolean);
  return <div className="narrow"><Head title={`${a.course} account`} sub={`#${a.id}`} back="/accounts" />
    <div className="tiles"><Tile icon="fa-fire" color="orange" value={num(a.streak)} label="Day streak" /><Tile icon="fa-bolt" color="yellow" value={num(a.total_xp)} label="Total XP" /><Tile icon="fa-gem" color="blue" value={num(a.gems)} label="Gems" />
      <Tile icon="fa-trophy" color="purple" value={a.league} label="League" /><Tile icon="fa-crown" color="green" value={a.has_super ? 'Active' : 'No'} label="Super" /><Tile icon="fa-tag" color="red" value={vnd(a.price)} label="Price" /></div>
    {a.note && <div className="panel"><h2>Highlights</h2><p className="pre">{a.note}</p></div>}
    <Buy item={a} context="account" reload={reload} />
    {images.length > 0 && <div className="shots">{images.map((src, i) => <a key={i} href={src} target="_blank" rel="noreferrer"><img src={src} alt={`Account #${a.id}, screenshot ${i + 1}`} loading="lazy" referrerPolicy="no-referrer" /></a>)}</div>}
  </div>;
}

export function RandomCategory() {
  const { slug } = useParams();
  const [sp, setSp] = useSearchParams();
  const page = Number(sp.get('page')) || 1;
  const { data, error } = useApi(`/random/${slug}?page=${page}`);
  useTitle(data?.category.name);
  if (!data) return <PageState error={error} />;
  return <><Head title={data.category.name} sub={data.category.description} back="/mystery" />
    {data.rows.length ? <div className="cards cards--small">{data.rows.map((a) => <Link key={a.id} to={`/mystery/account/${a.id}`} className="card card--center"><Art src={a.thumbnail} icon="fa-gift" color="purple" /><h3>Box #{a.id}</h3><b className="price">{vnd(a.price)}</b><span className="btn btn--line btn--full">Details</span></Link>)}</div> : <Ask>All boxes are gone. More are on the way!</Ask>}
    <Pager page={page} total={data.total} pageSize={data.pageSize} onPage={(p) => { setSp({ page: p }); window.scrollTo(0, 0); }} /></>;
}
export function RandomDetail() {
  const { id } = useParams();
  const { data: a, error, reload } = useApi(`/random-account/${id}`);
  useTitle(`Mystery box #${id}`);
  if (!a) return <PageState error={error} />;
  return <div className="narrow"><Head title={`Mystery box #${a.id}`} sub={a.category} back="/mystery" />
    <div className="center"><Art src={a.thumbnail} icon="fa-gift" color="purple" className="art--big" /></div>
    <Ask>There is a Duolingo account inside. You see what it is right after you buy it.</Ask>
    {a.note && <div className="panel"><p className="pre">{a.note}</p></div>}<Buy item={a} context="random_account" reload={reload} /></div>;
}

export function Service() {
  const { slug } = useParams();
  const { data: s, error } = useApi(`/service/${slug}`);
  const { user, refresh, toast } = useApp();
  const nav = useNavigate();
  const [f, setF] = useState({ package_id: '', duo_username: '', duo_password: '', note: '' });
  const [busy, run] = useAction();
  const pkg = s?.packages.find((p) => String(p.id) === f.package_id);
  const d = useDiscount('service', pkg?.id);
  useTitle(s?.name);
  if (!s) return <PageState error={error} />;
  const total = d.result?.final ?? pkg?.price;
  const missing = user && pkg ? total - user.balance : 0;
  const short = missing > 0 && !(d.code.trim() && !d.result);
  const on = (k) => ({ id: k, value: f[k], onChange: (e) => setF({ ...f, [k]: e.target.value }) });
  const order = (e) => { e.preventDefault(); run(async () => {
    await api(`/service/${slug}/order`, { ...f, price: pkg.price, discount_code: d.code.trim() || undefined });
    await refresh(); toast('Order placed! You can follow it here.'); nav('/profile/services');
  }); };
  return <><Head title={s.name} sub={s.description} back="/services" />
    <form className="order" onSubmit={order}>
      <fieldset className="panel"><legend className="sr">Choose a package</legend><h2><Icon name={s.icon} /> Price list</h2>
        <div className="choices">{s.packages.map((p) => (
          <label key={p.id} className={`choice ${pkg?.id === p.id ? 'choice--on' : ''}`}><input type="radio" name="package" className="sr" required checked={pkg?.id === p.id} onChange={() => setF({ ...f, package_id: String(p.id) })} />
            <span><b>{p.name}</b><small>{[p.description, p.estimated_time && `About ${eta(p.estimated_time)}`].filter(Boolean).join(' · ')}</small></span><b className="choice__price">{vnd(p.price)}</b></label>))}</div>
        {!s.packages.length && <p className="msg msg--bad">This service has no packages right now.</p>}</fieldset>
      <section className="panel"><h2><Icon name="fa-clipboard-list" /> Order details</h2>
        <div className="field"><label htmlFor="duo_username">Duolingo username or email</label><input {...on('duo_username')} required maxLength={150} autoComplete="off" autoCapitalize="none" /></div>
        {s.requires_password && <div className="field"><label htmlFor="duo_password">Duolingo password</label><input {...on('duo_password')} type="password" required maxLength={100} autoComplete="off" />
          <p className="hint">Used only for this order and erased when it is finished. We recommend changing it afterwards. If you sign in with Google or Facebook, set a password in Duolingo first.</p></div>}
        <div className="field"><label htmlFor="note">Note <small>Optional</small></label><input {...on('note')} maxLength={500} /></div>
        {user && <Discount d={d} disabled={!pkg} />}
        <dl className="bill"><div><dt>Total</dt><dd>{pkg ? vnd(total) : 'Pick a package'}</dd></div></dl>
        {short && <p className="msg msg--bad order__msg">You need {vnd(missing)} more for this order.</p>}
        {!user ? <Link to="/login" state={{ from: `/services/${slug}` }} className="btn btn--full">Log in to order</Link>
          : short ? <Link to="/profile/deposit-bank" className="btn btn--blue btn--full">Top up</Link>
            : <button className="btn btn--full" disabled={busy}>{busy ? 'Placing order...' : 'Place order'}</button>}
      </section>
    </form></>;
}
