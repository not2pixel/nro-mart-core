import { useEffect, useRef } from 'react';
import { ICONS } from './icons.jsx';
import { useApp, useEscape } from './lib.jsx';

/** Baggy, the DuoShop mascot: an original character, drawn here so no outside artwork is needed. */
export const Baggy = ({ size = 120, className = '' }) => (
  <svg className={`baggy ${className}`} width={size} height={size * 1.1} viewBox="0 0 120 132" aria-hidden="true">
    <ellipse cx="60" cy="125" rx="40" ry="6" fill="currentColor" opacity=".12" />
    <path d="M42 34V26a18 18 0 0 1 36 0v8" fill="none" stroke="#1899d6" strokeWidth="9" strokeLinecap="round" />
    <path d="M44 112v8m32-8v8" stroke="#ff9600" strokeWidth="10" strokeLinecap="round" />
    <path d="M16 66q-12 8-8 22" fill="none" stroke="#1899d6" strokeWidth="10" strokeLinecap="round" />
    <path className="baggy__arm" d="M104 66q12-8 9-24" fill="none" stroke="#1899d6" strokeWidth="10" strokeLinecap="round" />
    <path d="M25 32h70a9 9 0 0 1 9 8l5 63a12 12 0 0 1-12 13H23a12 12 0 0 1-12-13l5-63a9 9 0 0 1 9-8z" fill="#1cb0f6" />
    <path d="M25 32h70a9 9 0 0 1 9 8l.6 8H15.400l.6-8a9 9 0 0 1 9-8z" fill="#49c0f8" />
    <g className="baggy__eyes"><circle cx="43" cy="66" r="15" fill="#fff" /><circle cx="77" cy="66" r="15" fill="#fff" />
      <circle cx="46" cy="68" r="7.500" fill="#3c3c3c" /><circle cx="74" cy="68" r="7.500" fill="#3c3c3c" /><circle cx="48.500" cy="65" r="2.500" fill="#fff" /><circle cx="76.500" cy="65" r="2.500" fill="#fff" /></g>
    <path d="M48 88q12 14 24 0z" fill="#0b5c85" stroke="#0b5c85" strokeWidth="3" strokeLinejoin="round" /><path d="M54 93q6 5 12 0z" fill="#ff7b7b" />
  </svg>
);
export function Logo() {
  const { config: c } = useApp();
  if (c.site_logo) return <img className="logo__img" src={c.site_logo} alt={c.site_name} referrerPolicy="no-referrer" />;
  return <span className="logo"><img src="/favicon.svg" alt="" width="34" height="34" />{c.site_name}</span>;
}
/** Mascot asking a question in a speech bubble, as in a lesson. */
export const Ask = ({ children, size = 92 }) => <div className="ask"><Baggy size={size} /><div className="bubble">{children}</div></div>;

export const Icon = ({ name, className = '' }) => ICONS[name]
  ? <i className={`ico ${className}`} aria-hidden="true"><svg viewBox="0 0 48 48">{ICONS[name]}</svg></i>
  : <i className={`fa-solid ${name} ${className}`} aria-hidden="true" />;
/** Uploaded image if there is one, otherwise a colored tile with an icon. */
export const Art = ({ src, icon, color = 'blue', className = '' }) => src
  ? <img className={`art ${className}`} src={src} alt="" loading="lazy" referrerPolicy="no-referrer" />
  : <div className={`art art--icon c-${color} ${className}`}><Icon name={icon} /></div>;

export function Modal({ title, onClose, children, footer }) {
  const box = useRef(null);
  useEscape(onClose);
  useEffect(() => {
    const before = document.activeElement;
    box.current.focus();
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = ''; before?.focus?.(); };
  }, []);
  return (
    <div className="modal" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal__box" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={box}>
        <button className="modal__x" aria-label="Close" onClick={onClose}><Icon name="fa-xmark" /></button>
        <h2>{title}</h2>
        {children}
        {footer && <div className="modal__foot">{footer}</div>}
      </div>
    </div>
  );
}
