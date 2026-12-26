import { lazy, StrictMode, Suspense, useCallback, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import '@fontsource-variable/nunito';
import '@fortawesome/fontawesome-free/css/all.min.css';
import './theme/index.css';
import { api, AppContext, NotFound, PageState, useApp } from './lib.jsx';
import Layout from './Layout.jsx';
import { AccountDetail, Category, Home, KINDS, Lists, RandomCategory, RandomDetail, Service } from './pages/shop.jsx';
import Wheel from './pages/Wheel.jsx';
import { Login, Register } from './pages/auth.jsx';
import * as P from './pages/profile.jsx';

const Admin = lazy(() => import('./admin/Admin.jsx'));

function ScrollTop() {
  const { pathname } = useLocation();
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  return null;
}
function Private({ children, admin }) {
  const { user } = useApp();
  const loc = useLocation();
  if (!user) return <Navigate to="/login" replace state={{ from: loc.pathname }} />;
  if (admin && user.role !== 'admin') return <Navigate to="/" replace />;
  return children;
}

function App() {
  const [boot, setBoot] = useState(null);
  const [error, setError] = useState(null);
  const [toasts, setToasts] = useState([]);
  const refresh = useCallback(() => api('/bootstrap').then(setBoot), []);
  const toast = useCallback((text, type = 'success') => {
    const id = Math.random();
    setToasts((t) => [...t, { id, text, type }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 5000);
  }, []);
  useEffect(() => { refresh().catch(setError); }, [refresh]);
  if (!boot) return <PageState error={error} />;
  const priv = (el) => <Private>{el}</Private>;
  return (
    <AppContext.Provider value={{ ...boot, refresh, toast }}>
      <ScrollTop />
      <Suspense fallback={<PageState />}>
        <Routes>
          <Route path="/admin/*" element={<Private admin><Admin /></Private>} />
          <Route element={<Layout />}>
            <Route path="/services/:slug" element={<Service />} />
            <Route path="/" element={<Home />} />
            {Object.entries(KINDS).map(([k, v]) => <Route key={k} path={v.path} element={<Lists key={k} kind={k} />} />)}
            <Route path="/accounts/:slug" element={<Category />} />
            <Route path="/account/:id" element={<AccountDetail />} />
            <Route path="/mystery/:slug" element={<RandomCategory />} />
            <Route path="/mystery/account/:id" element={<RandomDetail />} />
            <Route path="/wheel/:slug" element={<Wheel />} />
            <Route path="/login" element={<Login />} />
            <Route path="/register" element={<Register />} />
            <Route path="/profile" element={priv(<P.Profile />)} />
            <Route path="/profile/password" element={priv(<P.ChangePassword />)} />
            <Route path="/profile/deposit-card" element={priv(<P.DepositCard />)} />
            <Route path="/profile/deposit-bank" element={priv(<P.DepositBank />)} />
            <Route path="/profile/withdraw" element={priv(<P.WithdrawMoney />)} />
            <Route path="/profile/redeem-xp" element={priv(<P.WithdrawResource key="xp" type="xp" />)} />
            <Route path="/profile/redeem-gem" element={priv(<P.WithdrawResource key="gem" type="gem" />)} />
            <Route path="/profile/:kind" element={priv(<P.History />)} />
            <Route path="*" element={<NotFound />} />
          </Route>
        </Routes>
      </Suspense>
      <div className="toasts" role="status">{toasts.map((t) => <div key={t.id} className={`toast toast--${t.type}`}>{t.text}</div>)}</div>
    </AppContext.Provider>
  );
}
createRoot(document.getElementById('root')).render(<StrictMode><BrowserRouter><App /></BrowserRouter></StrictMode>);
