import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { api, useAction, useApp, useEscape, vnd } from './lib.jsx';
import { Icon, Logo, Modal } from './ui.jsx';

const SOCIAL = ['facebook', 'youtube', 'telegram', 'discord', 'tiktok'];
const SHOP = [['/services', 'fa-bolt', 'Services'], ['/accounts', 'fa-id-badge', 'Accounts'], ['/mystery', 'fa-gift', 'Mystery boxes'], ['/wheel', 'fa-dharmachakra', 'Prize wheel']];
const TABS = [['/', 'fa-house', 'Home'], ['/services', 'fa-bolt', 'Services'], ['/accounts', 'fa-id-badge', 'Accounts'], ['/mystery', 'fa-gift', 'Mystery'], ['/profile', 'fa-user', 'Profile']];

export default function Layout() {
  const { user, config: c, refresh } = useApp();
  const [topUp, setTopUp] = useState(false);
  const [menu, setMenu] = useState(false);
  const [, run] = useAction();
  const nav = useNavigate();
  const { pathname } = useLocation();
  useEffect(() => { setTopUp(false); setMenu(false); }, [pathname]);
  useEscape(() => setMenu(false));
  const logout = () => run(async () => { await api('/auth/logout', {}); setMenu(false); nav('/'); await refresh(); });
  const openTopUp = () => { setMenu(false); if (user) setTopUp(true); else nav('/login', { state: { from: '/profile/deposit-bank' } }); };
  const contact = [['fa-phone', c.phone], ['fa-envelope', c.email], ['fa-comment', c.zalo && `Zalo ${c.zalo}`], ['fa-location-dot', c.address], ['fa-clock', c.working_hours]].filter(([, v]) => v);
  const social = SOCIAL.filter((k) => c[k]).map((k) => <a key={k} href={c[k]} target="_blank" rel="noreferrer" aria-label={k}><i className={`fa-brands fa-${k}`} /></a>);
  const admin = user?.role === 'admin';
  return (
    <div className="app">
      <a className="skip" href="#main">Skip to content</a>
      <div className="strip"><div className="wrap"><div>{social}</div><div>{c.phone && <a href={`tel:${c.phone}`}>Hotline: {c.phone}</a>}<span>{c.working_hours}</span></div></div></div>
      <header className="nav"><div className="wrap">
        <Link to="/"><Logo /></Link>
        <nav className="nav__links" aria-label="Main">
          <NavLink to="/" end>Home</NavLink><button onClick={openTopUp}>Top up</button>
          {SHOP.map(([to, , t]) => <NavLink key={to} to={to}>{t}</NavLink>)}{admin && <Link to="/admin">Admin</Link>}
        </nav>
        <div className="nav__act">{user ? <>
          <Link to="/profile" className="stat" title={user.username}><Icon name="fa-wallet" />{vnd(user.balance)}</Link><button className="btn btn--line nav__out" onClick={logout}>Log out</button>
        </> : <><Link to="/login" className="btn btn--line">Log in</Link><Link to="/register" className="btn nav__signup">Sign up</Link></>}
          <button className="nav__toggle" aria-label="Open menu" aria-expanded={menu} onClick={() => setMenu(true)}><Icon name="fa-bars" /></button></div>
      </div></header>

      <main id="main" className="wrap"><Outlet /></main>

      <footer className="foot"><div className="wrap">
        <div><Logo /><p>{c.site_description}</p><div className="foot__social">{social}</div></div>
        <div><h3>Quick links</h3><ul className="foot__links"><li><Link to="/">Home</Link></li>{SHOP.map(([to, , t]) => <li key={to}><Link to={to}>{t}</Link></li>)}</ul></div>
        <div><h3>Contact</h3><ul>{contact.map(([i, v]) => <li key={i}><Icon name={i} /> {v}</li>)}</ul></div>
        <p className="foot__legal">{c.site_name} is an independent shop. It is not affiliated with, endorsed by or sponsored by Duolingo, Inc. Duolingo is a trademark of its owner. Based on the open source project <a href="https://github.com/hoangtuanqn/nro-mart-core" target="_blank" rel="noreferrer">nro-mart-core</a>.</p>
      </div></footer>

      <nav className="tabbar" aria-label="Tabs">{TABS.map(([to, i, t]) => <NavLink key={to} to={to} end={to === '/'}><Icon name={i} />{t}</NavLink>)}</nav>
      {menu && <div className="drawer" onClick={(e) => e.target === e.currentTarget && setMenu(false)}><nav aria-label="Menu">
        <button className="drawer__x" aria-label="Close menu" autoFocus onClick={() => setMenu(false)}><Icon name="fa-xmark" /></button>
        {user ? <Link to="/profile"><Icon name="fa-user" />{user.username}</Link> : <><Link to="/login"><Icon name="fa-key" />Log in</Link><Link to="/register"><Icon name="fa-user" />Sign up</Link></>}
        <button onClick={openTopUp}><Icon name="fa-wallet" />Top up</button>
        {SHOP.map(([to, i, t]) => <Link key={to} to={to}><Icon name={i} />{t}</Link>)}
        {admin && <Link to="/admin"><Icon name="fa-shield-halved" />Admin</Link>}{user && <button onClick={logout}><Icon name="fa-right-from-bracket" />Log out</button>}
      </nav></div>}
      {topUp && <Modal title="How would you like to top up?" onClose={() => setTopUp(false)}><div className="choices">
        <Link to="/profile/deposit-bank" className="choice" onClick={() => setTopUp(false)}><Icon name="fa-building-columns" /><span><b>Bank transfer</b><small>No fee</small></span></Link>
        {c['payment.card.active'] === '1' && <Link to="/profile/deposit-card" className="choice" onClick={() => setTopUp(false)}><Icon name="fa-sim-card" /><span><b>Phone card</b><small>{c['payment.card.discount_percent']}% fee</small></span></Link>}
      </div></Modal>}
    </div>
  );
}
