import { useState } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { api, useAction, useApp, useTitle } from '../lib.jsx';
import { Ask } from '../ui.jsx';

function AuthForm({ title, subtitle, fields, submit, path, footer }) {
  useTitle(title);
  const { user, refresh, toast } = useApp();
  const [busy, run] = useAction();
  const [v, setV] = useState({});
  const from = useLocation().state?.from;
  if (user) return <Navigate to={from || '/'} replace />;
  const onSubmit = (e) => {
    e.preventDefault();
    if ('confirm' in v && v.confirm !== v.password) return toast('The two passwords do not match', 'error');
    run(async () => { await api(path, v); await refresh(); });
  };
  return (
    <form className="auth" onSubmit={onSubmit}>
      <Ask size={84}>{subtitle}</Ask>
      <h1>{title}</h1>
      {fields.map(([k, label, type, auto, hint]) => <div className="field" key={k}><label htmlFor={k}>{label}</label>
        <input id={k} type={type} autoComplete={auto} autoCapitalize="none" required value={v[k] || ''} onChange={(e) => setV({ ...v, [k]: e.target.value })} />{hint && <p className="hint">{hint}</p>}</div>)}
      <button className="btn btn--full" disabled={busy}>{busy ? 'One moment...' : submit}</button>
      <p className="auth__alt">{footer(from)}</p>
    </form>
  );
}
export const Login = () => (
  <AuthForm title="Log in" subtitle="Good to see you again!" submit="Log in" path="/auth/login"
    fields={[['username', 'Username or email', 'text', 'username'], ['password', 'Password', 'password', 'current-password']]}
    footer={(from) => <>New here? <Link to="/register" state={{ from }}>Create an account</Link><br /><small>Forgot your password? Contact us and we will reset it.</small></>} />
);
export const Register = () => (
  <AuthForm title="Create your account" subtitle="Hi, I'm Baggy! Let's get you set up." submit="Create account" path="/auth/register"
    fields={[['username', 'Username', 'text', 'username', 'This is your DuoShop name, not your Duolingo one.'], ['email', 'Email', 'email', 'email'], ['password', 'Password', 'password', 'new-password', 'At least 8 characters. Do not reuse your Duolingo password.'], ['confirm', 'Repeat password', 'password', 'new-password']]}
    footer={(from) => <>Already have an account? <Link to="/login" state={{ from }}>Log in</Link></>} />
);
