import { useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ago, api, num, PageState, plural, useAction, useApi, useApp, useTitle, vnd } from '../lib.jsx';
import { Baggy, Icon, Modal } from '../ui.jsx';

const COLORS = ['#58cc02', '#1cb0f6', '#ffc800', '#ff4b4b', '#ce82ff', '#ff9600', '#2b70c9', '#cc348d'];
const at = (deg, r) => [Math.sin((deg * Math.PI) / 180) * r, -Math.cos((deg * Math.PI) / 180) * r].map((n) => n.toFixed(2)).join(' ');
const compact = (n) => (n >= 1000 ? `${+(n / 1000).toFixed(1)}K` : String(n));
const unit = (t) => (t === 'xp' ? 'XP' : 'gems');

export default function Wheel() {
  const { slug } = useParams();
  const { data: w, error, reload } = useApi(`/lucky/${slug}`);
  const { user, refresh } = useApp();
  const nav = useNavigate();
  const [count, setCount] = useState(1);
  const [won, setWon] = useState(null);
  const [busy, run] = useAction();
  const disc = useRef(null);
  useTitle(w?.name);
  if (!w) return <PageState error={error} />;
  const spin = () => user ? run(async () => {
    const r = await api(`/lucky/${slug}/spin`, { spin_count: count });
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    await disc.current?.animate([{ transform: 'rotate(0deg)' }, { transform: `rotate(${-(r.index * 45) - 1800}deg)` }], { duration: still ? 1 : 4500, easing: 'cubic-bezier(.2,.8,.3,1)', fill: 'forwards' }).finished.catch(() => {});
    setWon(r); refresh(); reload();
  }) : nav('/login', { state: { from: `/wheel/${slug}` } });
  return <>
    <section className="spin"><div className="spin__info"><h1>{w.name}</h1><p>{w.description}</p><p className="spin__price">Price: <b>{vnd(w.price_per_spin)}</b> / spin</p>
      <div className="wheel__ctl"><div className="step"><button aria-label="Fewer spins" disabled={busy || count <= 1} onClick={() => setCount(count - 1)}><Icon name="fa-minus" /></button><output aria-label="Number of spins">{count}</output><button aria-label="More spins" disabled={busy || count >= 10} onClick={() => setCount(count + 1)}><Icon name="fa-plus" /></button></div>
        <button className="btn" disabled={busy} onClick={spin}>{busy ? 'Spinning...' : user ? `Spin for ${vnd(w.price_per_spin * count)}` : 'Log in to spin'}</button></div></div>
      <div className="wheel__box"><Icon name="fa-caret-down" className="wheel__pin" />
        <svg ref={disc} viewBox="-104 -104 208 208" role="img" aria-label="Prize wheel"><circle r="103" className="wheel__rim" />
          {w.config.map((r, i) => <g key={i}><path d={`M0 0L${at(i * 45 - 22.5, 96)}A96 96 0 0 1 ${at(i * 45 + 22.5, 96)}Z`} fill={COLORS[i]} className="wheel__seg" />
            <g transform={`rotate(${i * 45})`}><text y="-70" className="wheel__n">{compact(r.amount)}</text><text y="-57" className="wheel__u">{unit(r.type)}</text></g></g>)}
          <circle r="20" className="wheel__hub" /></svg></div></section>
    <section className="panel"><h2><Icon name="fa-clock" /> Latest spins</h2>{w.history.length ? <ul className="feed">{w.history.map((h) => <li key={h.id}><span><b>{h.username}</b> won {h.description}{h.spin_count > 1 && ` × ${h.spin_count}`}</span><small>{ago(h.created_at)}</small></li>)}</ul> : <p className="mute">No spins yet. Be the first!</p>}</section>
    <section className="panel"><h2><Icon name="fa-clipboard-list" /> Rules and odds</h2><p className="pre">{w.rules}</p><table className="odds"><tbody>{w.config.map((r, i) => <tr key={i}><td><span className="dot" style={{ background: COLORS[i] }} />{r.content}</td><td>{r.percent}%</td></tr>)}</tbody></table></section>
    {won && <Modal title="Nice spin!" onClose={() => setWon(null)} footer={<button className="btn" onClick={() => setWon(null)}>Continue</button>}>
      <div className="center"><Baggy size={120} className="baggy--wave" /><p className={`prize t-${won.type === 'xp' ? 'yellow' : 'blue'}`}><Icon name={won.type === 'xp' ? 'fa-bolt' : 'fa-gem'} /> +{num(won.amount)} {unit(won.type)}</p>{won.count > 1 && <p className="mute">{won.content} × {plural(won.count, 'spin')}</p>}</div></Modal>}
  </>;
}
