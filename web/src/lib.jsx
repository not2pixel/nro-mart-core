import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';

export async function api(path, body, method) {
  let r;
  try {
    r = await fetch(`/api${path}`, body === undefined && !method ? undefined : {
      method: method || 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body ?? {}),
    });
  } catch { throw new Error('No connection. Please try again.'); }
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(data.error || 'Something went wrong. Please try again.'), { status: r.status });
  return data;
}

export const AppContext = createContext(null);
export const useApp = () => useContext(AppContext);

/** Loads data by path and ignores stale results when the path changes. */
export function useApi(path) {
  const [state, setState] = useState({ path: null });
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!path) return;
    let live = true;
    api(path).then((data) => live && setState({ path, data }), (error) => live && setState({ path, error }));
    return () => { live = false; };
  }, [path, tick]);
  const reload = useCallback(() => setTick((t) => t + 1), []);
  const fresh = state.path === path;
  return { data: fresh ? state.data : undefined, error: fresh ? state.error : undefined, loading: !fresh, reload };
}

/** Runs a submit action, blocks double clicks and reports errors. */
export function useAction() {
  const { toast } = useApp();
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const run = async (fn) => {
    if (lock.current) return;
    lock.current = true; setBusy(true);
    try { return await fn(); } catch (e) { toast(e.message, 'error'); } finally { lock.current = false; setBusy(false); }
  };
  return [busy, run];
}

export const num = (n) => Number(n ?? 0).toLocaleString('en-US');
export const vnd = (n) => `${num(n)}₫`;
export const time = (d) => (d ? new Date(d).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');
export const plural = (n, one, many = `${one}s`) => `${num(n)} ${Number(n) === 1 ? one : many}`;
export const eta = (m) => (m < 60 ? `${m} min` : m < 1440 ? `${Math.round(m / 60)} h` : plural(Math.round(m / 1440), 'day'));
export function ago(d) {
  const m = Math.max(0, (Date.now() - new Date(d)) / 60000);
  return m < 1 ? 'just now' : m < 60 ? `${Math.floor(m)}m ago` : m < 1440 ? `${Math.floor(m / 60)}h ago` : `${Math.floor(m / 1440)}d ago`;
}
const STATUS = {
  processing: ['Processing', 'wait'], pending: ['Pending', 'wait'], success: ['Done', 'ok'], completed: ['Completed', 'ok'],
  error: ['Failed', 'bad'], cancelled: ['Cancelled', 'bad'], available: ['Available', 'ok'], sold: ['Sold', ''],
  deposit: ['Top-up', 'ok'], withdraw: ['Withdrawal', 'wait'], purchase: ['Purchase', ''], refund: ['Refund', 'ok'],
};
export const Status = ({ value }) => { const [t, c] = STATUS[value] || [value, '']; return <span className={`tag tag--${c}`}>{t}</span>; };

export function Pager({ page, total, pageSize, onPage }) {
  const pages = Math.ceil(total / pageSize);
  if (!(pages > 1)) return null;
  return (
    <div className="pager">
      <button className="btn btn--line" disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</button>
      <span>{page} / {pages}</span>
      <button className="btn btn--line" disabled={page >= pages} onClick={() => onPage(page + 1)}>Next</button>
    </div>
  );
}
export const PageState = ({ error }) => <div className="page-state" role={error ? 'alert' : undefined}>{error ? error.message : 'Loading...'}</div>;
export const NotFound = () => <div className="page-state">We could not find that page</div>;
export function useTitle(title) {
  const { config } = useApp();
  useEffect(() => { document.title = title ? `${title} | ${config.site_name}` : config.site_name; }, [title, config.site_name]);
}
export function useEscape(fn) {
  useEffect(() => {
    const h = (e) => e.key === 'Escape' && fn();
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  });
}
