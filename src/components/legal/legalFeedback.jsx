import { useEffect, useRef, useState } from 'react';
import '../../styles/legalFeedback.css';
import '../../styles/legalA11y.css';

// One in-app replacement for alert() / window.confirm() across the law-firm sector, plus its keyboard shortcuts.
// legalToast(message, type?) and legalConfirm({...}) can be called from anywhere; <LegalFeedbackHost /> (mounted once in App) renders them.
const bus = new EventTarget();
let toastId = 0;

export function legalToast(message, type = 'info', { action, duration } = {}) {
  bus.dispatchEvent(new CustomEvent('toast', { detail: { id: ++toastId, message: String(message || ''), type, action, duration } }));
}

export const legalError = (error, prefix = '') => legalToast(`${prefix}${error?.message || error || 'حدث خطأ غير متوقع'}`, 'danger');

// Resolves true when the user confirms. With no host mounted it resolves false, so a destructive action never runs by accident.
export function legalConfirm({ title = 'تأكيد', message = '', confirmLabel = 'تأكيد', danger = false } = {}) {
  return new Promise((resolve) => {
    let handled = false;
    bus.dispatchEvent(new CustomEvent('confirm', { detail: { title, message, confirmLabel, danger, resolve: (value) => { handled = true; resolve(value); } } }));
    if (!handled && !bus.__hosted) resolve(false);
  });
}

const SHORTCUTS = [
  ['Ctrl + K', 'بحث سريع عن قضية أو موكّل'],
  ['N', 'قضية جديدة'],
  ['J', 'جلسة جديدة (جدول الجلسات)'],
  ['/', 'الانتقال إلى خانة البحث'],
  ['?', 'عرض قائمة الاختصارات'],
  ['Esc', 'إغلاق النافذة المفتوحة'],
];

function isTyping(target) {
  return target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));
}

export default function LegalFeedbackHost({ onNavigate }) {
  const [toasts, setToasts] = useState([]);
  const [dialog, setDialog] = useState(null);
  const [help, setHelp] = useState(false);
  const confirmRef = useRef(null);

  useEffect(() => {
    bus.__hosted = true;
    const onToast = (event) => {
      const item = event.detail;
      setToasts((list) => [...list.slice(-3), item]);
      const ms = item.duration || (item.action ? 7000 : item.type === 'danger' ? 6000 : 3500);
      setTimeout(() => setToasts((list) => list.filter((entry) => entry.id !== item.id)), ms);
    };
    const onConfirm = (event) => setDialog(event.detail);
    bus.addEventListener('toast', onToast);
    bus.addEventListener('confirm', onConfirm);
    return () => {
      bus.__hosted = false;
      bus.removeEventListener('toast', onToast);
      bus.removeEventListener('confirm', onConfirm);
    };
  }, []);

  useEffect(() => {
    function onKey(event) {
      if (event.ctrlKey || event.metaKey || event.altKey || isTyping(event.target) || dialog) return;
      // Another dialog (case file, form) is open: single-letter shortcuts would act behind it.
      if (document.querySelector('[role="dialog"]')) return;
      if (event.key === '?') { event.preventDefault(); setHelp((value) => !value); return; }
      if (event.key === '/') {
        const search = document.querySelector('.legal-ds input[type="search"], .legal-cases-search input, input[type="search"]');
        if (search) { event.preventDefault(); search.focus(); }
        return;
      }
      const key = event.key.toLowerCase();
      if (key === 'n') { event.preventDefault(); onNavigate?.('cases', { createCase: true }); }
      if (key === 'j') { event.preventDefault(); onNavigate?.('appointments'); }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [dialog, onNavigate]);

  useEffect(() => {
    if (!dialog && !help) return undefined;
    const onKey = (event) => {
      if (event.key === 'Escape') { event.stopPropagation(); closeDialog(false); setHelp(false); }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  });

  useEffect(() => { if (dialog) confirmRef.current?.focus(); }, [dialog]);

  function closeDialog(value) {
    if (!dialog) return;
    dialog.resolve(value);
    setDialog(null);
  }

  // The same actions the keys trigger, as buttons: a client who never touches the keyboard finds them too.
  const DOCK = [
    ['N', 'قضية جديدة', () => onNavigate?.('cases', { createCase: true })],
    ['J', 'جلسة جديدة', () => onNavigate?.('appointments')],
    ['/', 'بحث سريع', () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true }))],
    ['?', 'كل الاختصارات', () => setHelp(true)],
  ];

  return (
    <div className="legal-ds">
      <nav className="lfb-dock" aria-label="اختصارات سريعة">
        {DOCK.map(([key, label, run]) => (
          <button key={key} type="button" onClick={run} title={`${label} (${key})`} aria-label={label}>
            <kbd>{key}</kbd><span>{label}</span>
          </button>
        ))}
      </nav>
      <div className="lfb-toasts" role="status" aria-live="polite">
        {toasts.map((item) => (
          <div key={item.id} className={`lfb-toast ${item.type}`}>
            <span>{item.message}</span>
            {item.action && (
              <button type="button" onClick={() => { item.action.run(); setToasts((list) => list.filter((entry) => entry.id !== item.id)); }}>
                {item.action.label}
              </button>
            )}
          </div>
        ))}
      </div>

      {dialog && (
        <div className="lfb-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) closeDialog(false); }}>
          <section className="lfb-dialog" role="alertdialog" aria-modal="true" aria-labelledby="lfb-title" dir="rtl">
            <h2 id="lfb-title">{dialog.title}</h2>
            {dialog.message && <p>{dialog.message}</p>}
            <div className="lfb-actions">
              <button type="button" className="ghost" onClick={() => closeDialog(false)}>إلغاء</button>
              <button type="button" ref={confirmRef} className={dialog.danger ? 'danger' : 'primary'} onClick={() => closeDialog(true)}>
                {dialog.confirmLabel}
              </button>
            </div>
          </section>
        </div>
      )}

      {help && (
        <div className="lfb-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) setHelp(false); }}>
          <section className="lfb-dialog" role="dialog" aria-modal="true" aria-labelledby="lfb-help" dir="rtl">
            <h2 id="lfb-help">اختصارات لوحة المفاتيح</h2>
            <dl className="lfb-keys">
              {SHORTCUTS.map(([keys, label]) => (
                <div key={keys}><dt><kbd>{keys}</kbd></dt><dd>{label}</dd></div>
              ))}
            </dl>
            <div className="lfb-actions"><button type="button" className="primary" onClick={() => setHelp(false)}>تمام</button></div>
          </section>
        </div>
      )}
    </div>
  );
}

// Keeps a half-typed form (a memo, a session note) across a freeze, a refresh or an accidental close.
// Restores once when `active` turns true, saves while it is open and the form differs from its starting point; clearDraft(key) after a successful save.
export function useFormDraft(key, form, setForm, active) {
  const baseline = useRef(null);
  useEffect(() => {
    if (!active) { baseline.current = null; return; }
    baseline.current = JSON.stringify(form);
    try {
      const saved = JSON.parse(localStorage.getItem(key));
      if (saved) { setForm((current) => ({ ...current, ...saved })); legalToast('تم استرجاع مسودة لم تُحفظ', 'info'); }
    } catch { /* corrupt draft: ignore */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, key]);

  useEffect(() => {
    if (!active || baseline.current === null) return undefined;
    const timer = setTimeout(() => {
      const json = JSON.stringify(form);
      if (json === baseline.current) localStorage.removeItem(key);
      else localStorage.setItem(key, json);
    }, 400);
    return () => clearTimeout(timer);
  }, [active, form, key]);
}

export const clearDraft = (key) => localStorage.removeItem(key);
