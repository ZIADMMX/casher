import { useEffect, useMemo, useRef, useState } from 'react';
import { listDentalPatients } from '../../api/dental.js';
import Ico from './DentalIcons.jsx';

/** البحث السريع (Ctrl K): مرضى + إجراءات سريعة + صفحات، بالأسهم و Enter. */

export const OPEN_PATIENT_KEY = 'dental:openPatientFileNo';

const ACTIONS = [
  { id: 'new-appt', title: 'موعد جديد', sub: 'احجز ميعاد لمريض', page: 'appointments', icon: 'calendar' },
  { id: 'new-patient', title: 'مريض جديد', sub: 'افتح ملف لمريض جديد', page: 'customers', icon: 'userPlus' },
  { id: 'receive', title: 'استلم دفعة', sub: 'سجّل سداد مريض في الكاشير', page: 'pos', icon: 'cash' },
];
const PAGES = [
  ['today', 'اليوم', 'sun'], ['customers', 'المرضى', 'users'], ['appointments', 'المواعيد', 'calendar'], ['maintenance-workshop', 'المعمل', 'flask'],
  ['service-reminders', 'الاستدعاء', 'history'], ['reports', 'التقارير', 'chart'], ['pos', 'الكاشير', 'cash'], ['products', 'المنتجات', 'box'], ['suppliers', 'الموردين', 'truck'],
  ['commissions', 'العمولات', 'percent'], ['shifts', 'الورديات', 'clock'], ['settings', 'الإعدادات', 'sliders'],
];

function Highlight({ text, query }) {
  const i = query ? text.toLowerCase().indexOf(query.toLowerCase()) : -1;
  if (i < 0) return text;
  return (<>{text.slice(0, i)}<mark className="dental-cp-mark">{text.slice(i, i + query.length)}</mark>{text.slice(i + query.length)}</>);
}

export default function DentalCommandPalette({ open, onClose, onNavigate }) {
  const [query, setQuery] = useState('');
  const [patients, setPatients] = useState([]);
  const [index, setIndex] = useState(0);
  const inputRef = useRef(null);
  const listRef = useRef(null);
  const q = query.trim();

  useEffect(() => {
    if (open) { setQuery(''); setPatients([]); setIndex(0); setTimeout(() => inputRef.current?.focus(), 0); }
  }, [open]);

  useEffect(() => {
    if (!open || q.length < 1) { setPatients([]); return undefined; }
    let alive = true;
    const t = setTimeout(() => {
      Promise.resolve(listDentalPatients({ search: q, pageSize: 5 }))
        .then((r) => alive && setPatients(r?.patients || []))
        .catch(() => alive && setPatients([]));
    }, 150);
    return () => { alive = false; clearTimeout(t); };
  }, [q, open]);

  const sections = useMemo(() => {
    const match = (s) => !q || s.toLowerCase().includes(q.toLowerCase());
    const out = [];
    if (patients.length) out.push({ title: 'مرضى', items: patients.map((p) => ({ kind: 'patient', key: `p${p.id}`, title: p.name, sub: `ملف رقم ${p.fileNo}`, side: p.phone, avatar: p.name.trim()[0], patient: p })) });
    const actions = ACTIONS.filter((a) => match(a.title) || match(a.sub));
    if (actions.length) out.push({ title: 'إجراءات سريعة', items: actions.map((a) => ({ kind: 'page', key: a.id, title: a.title, sub: a.sub, page: a.page, icon: a.icon })) });
    const pages = PAGES.filter(([, label]) => match(label));
    if (pages.length) out.push({ title: 'صفحات', items: pages.map(([page, label, icon]) => ({ kind: 'page', key: `pg${page}`, title: label, sub: 'صفحة', page, icon })) });
    return out;
  }, [q, patients]);

  const flat = sections.flatMap((s) => s.items);
  useEffect(() => { setIndex(0); }, [q, patients.length]);
  useEffect(() => { listRef.current?.querySelector('[data-active="true"]')?.scrollIntoView({ block: 'nearest' }); }, [index]);

  const choose = (item) => {
    if (!item) return;
    onClose();
    if (item.kind === 'patient') {
      try { sessionStorage.setItem(OPEN_PATIENT_KEY, item.patient.fileNo); } catch { /* handoff is best-effort */ }
      onNavigate('customers');
    } else {
      onNavigate(item.page);
    }
  };

  const onKeyDown = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); onClose(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); setIndex((i) => Math.min(i + 1, flat.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setIndex((i) => Math.max(i - 1, 0)); }
    else if (e.key === 'Enter') { e.preventDefault(); choose(flat[index]); }
  };

  if (!open) return null;
  let n = -1;
  return (
    <div className="dental-cp-overlay" onMouseDown={onClose} dir="rtl">
      <div className="dental-cp" role="dialog" aria-label="بحث سريع" onMouseDown={(e) => e.stopPropagation()} onKeyDown={onKeyDown}>
        <div className="dental-cp-head">
          <Ico n="search" size={20} className="dental-cp-search" />
          <input ref={inputRef} className="dental-cp-input" placeholder="دور على مريض أو صفحة أو إجراء" value={query} onChange={(e) => setQuery(e.target.value)} />
          <button type="button" className="dental-mac-close-btn" onClick={onClose} aria-label="إغلاق"><Ico n="close" size={18} /></button>
          <kbd>Esc</kbd>
        </div>
        <div className="dental-cp-body" ref={listRef}>
          {sections.map((s) => (
            <div key={s.title}>
              <h4 className="dental-cp-section">{s.title}</h4>
              {s.items.map((item) => {
                n += 1;
                const mine = n;
                return (
                  <div key={item.key} role="option" aria-selected={mine === index} data-active={mine === index}
                    className={`dental-cp-item ${mine === index ? 'is-active' : ''}`}
                    onMouseEnter={() => setIndex(mine)} onClick={() => choose(item)}>
                    <span className={`dental-pt-avatar ${item.icon ? "is-icon" : ""}`}>{item.icon ? <Ico n={item.icon} size={20} /> : item.avatar}</span>
                    <div className="dental-cashier-who">
                      <b><Highlight text={item.title} query={q} /></b>
                      <span className="dental-pt-muted">{item.sub}</span>
                    </div>
                    {item.side && <span className="dental-pt-mono dental-pt-muted">{item.side}</span>}
                    {mine === index && <kbd className="dental-cp-enter"><Ico n="enter" size={14} /></kbd>}
                  </div>
                );
              })}
            </div>
          ))}
          {flat.length === 0 && <div className="dental-pt-muted" style={{ padding: 28, textAlign: 'center' }}>مفيش نتايج لـ «{q}»</div>}
        </div>
        <div className="dental-cp-foot">
          <span>{flat.length} نتيجة</span>
          <span><kbd>Esc</kbd> إغلاق</span>
          <span><kbd><Ico n="arrowUp" size={13} /></kbd><kbd><Ico n="arrowDown" size={13} /></kbd> تنقّل</span>
          <span><kbd><Ico n="enter" size={13} /></kbd> فتح</span>
        </div>
      </div>
    </div>
  );
}
