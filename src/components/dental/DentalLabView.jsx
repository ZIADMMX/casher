import { useCallback, useEffect, useState } from 'react';
import { createDentalLabOrder, listDentalLabOrders, listDentalPatients, listDentalTeam, setDentalLabOrderStatus } from '../../api/dental.js';
import Ico from './DentalIcons.jsx';

/** المعمل: لوحة كانبان لطلبات شغل معمل الأسنان (اتبعت ← وصل ← اترّكب / إعادة). */

const COLUMNS = [
  ['sent', 'اتبعت', '#C2410C'],
  ['arrived', 'وصل', '#E0A21B'],
  ['fitted', 'اترّكب', '#2F8F5B'],
  ['redo', 'إعادة', '#C0453A'],
];
const WORK_TYPES = ['تاج زيركون', 'فينير إيماكس', 'طقم جزئي', 'جسر 3 وحدات', 'تاج معدن خزف', 'طقم كامل', 'جهاز تقويم متحرك'];
const SHADE_TINT = { A1: '#EFE2C4', A2: '#E8D5A8', A3: '#E0C98F', 'A3.5': '#D8BE7E', B2: '#EBDDB5', C1: '#DAD2C0' };

const dateLabel = (s) => (s ? new Date(`${s}T00:00:00`).toLocaleDateString('ar-EG', { day: 'numeric', month: 'long' }) : 'من غير تاريخ');

export default function DentalLabView() {
  const [data, setData] = useState({ orders: [], summary: { late: 0, dueSoon: 0 } });
  const [error, setError] = useState('');
  const [menuId, setMenuId] = useState(null);
  const [showNew, setShowNew] = useState(false);

  const load = useCallback(async () => {
    try {
      setData((await listDentalLabOrders()) || { orders: [], summary: { late: 0, dueSoon: 0 } });
      setError('');
    } catch (e) {
      setError(e?.message || 'تعذر تحميل طلبات المعمل');
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const changeStatus = async (id, status) => {
    setMenuId(null);
    try {
      await setDentalLabOrderStatus(id, status);
      await load();
    } catch (e) {
      setError(e?.message || 'تعذر تغيير الحالة');
    }
  };

  return (
    <div className="dental-container" dir="rtl" onClick={() => setMenuId(null)}>
      <header className="dental-header">
        <button type="button" className="dental-btn-primary" onClick={(e) => { e.stopPropagation(); setShowNew(true); }}><Ico n="plus" size={16} strokeWidth={2.4} /> طلب جديد</button>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <span className="dental-badge dental-badge-upcoming">{data.summary.dueSoon} هيوصل خلال 3 أيام</span>
          <span className={`dental-badge ${data.summary.late ? 'dental-badge-noshow' : 'dental-badge-upcoming'}`}>{data.summary.late} متأخر</span>
          <h1 className="dental-header-title">المعمل</h1>
        </div>
      </header>

      {error && <div className="dental-card" role="alert" style={{ padding: 14, color: '#B91C1C' }}>{error}</div>}

      <div className="dental-lab-board">
        {COLUMNS.map(([status, label, color]) => {
          const items = data.orders.filter((o) => o.status === status);
          return (
            <section key={status} className="dental-card dental-lab-col">
              <div className="dental-lab-col-head">
                <span className="dental-badge dental-badge-upcoming">{items.length}</span>
                <b>{label}</b>
                <i style={{ background: color }} />
              </div>
              {items.map((o) => (
                <article key={o.id} className={`dental-lab-card ${o.daysLate ? 'is-late' : ''}`}>
                  <div className="dental-lab-card-top">
                    {o.age != null && <span className="dental-badge dental-badge-in">{o.age}</span>}
                    <b>{o.patientName}</b>
                  </div>
                  <div>{o.workType}</div>
                  <div className="dental-pt-muted dental-lab-shade">
                    {o.shade && <i style={{ background: SHADE_TINT[o.shade] || '#E8D5A8' }} />}
                    {[o.shade && `درجة ${o.shade}`, o.labName].filter(Boolean).join(' · ')}
                  </div>
                  <div className="dental-lab-card-foot">
                    <div style={{ position: 'relative' }}>
                      <button type="button" className="dental-btn-secondary" onClick={(e) => { e.stopPropagation(); setMenuId(menuId === o.id ? null : o.id); }}><Ico n="swap" size={15} /> تغيير الحالة</button>
                      {menuId === o.id && (
                        <div className="dental-lab-menu" role="menu">
                          {COLUMNS.filter(([s]) => s !== o.status).map(([s, l]) => (
                            <button key={s} type="button" role="menuitem" onClick={(e) => { e.stopPropagation(); changeStatus(o.id, s); }}>{l}</button>
                          ))}
                        </div>
                      )}
                    </div>
                    {o.daysLate > 0
                      ? <b className="dental-lab-late"><Ico n="alert" size={16} /> متأخر {o.daysLate} يوم</b>
                      : <span className="dental-pt-muted"><Ico n="calendar" size={16} /> {dateLabel(o.dueDate)}</span>}
                  </div>
                </article>
              ))}
            </section>
          );
        })}
      </div>

      {showNew && <NewOrderModal onClose={() => setShowNew(false)} onSaved={() => { setShowNew(false); load(); }} />}
    </div>
  );
}

function NewOrderModal({ onClose, onSaved }) {
  const [search, setSearch] = useState('');
  const [matches, setMatches] = useState([]);
  const [patient, setPatient] = useState(null);
  const [form, setForm] = useState({ workType: '', shade: '', labName: '', dueDate: '', notes: '', cost: '', doctor: '' });
  const [doctors, setDoctors] = useState([]);
  useEffect(() => { Promise.resolve(listDentalTeam()).then((t) => setDoctors((t?.doctors || []).filter((d) => d.isActive))).catch(() => {}); }, []);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (patient || search.trim().length < 1) { setMatches([]); return undefined; }
    let alive = true;
    const t = setTimeout(() => {
      Promise.resolve(listDentalPatients({ search: search.trim(), pageSize: 5 }))
        .then((r) => alive && setMatches(r?.patients || []))
        .catch(() => alive && setMatches([]));
    }, 200);
    return () => { alive = false; clearTimeout(t); };
  }, [search, patient]);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      await createDentalLabOrder({ patientId: patient?.id, ...form });
      onSaved();
    } catch (err) {
      setError(err?.message || 'تعذر حفظ الطلب');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="dental-modal-overlay" onClick={onClose}>
      <div className="dental-mac-window" style={{ maxWidth: 560, overflow: 'visible' }} onClick={(e) => e.stopPropagation()}>
        <div className="dental-mac-window-head">
          <h3 className="dental-mac-window-title">طلب معمل جديد</h3>
          <button type="button" className="dental-mac-close-btn" onClick={onClose} aria-label="إغلاق"><Ico n="close" size={18} /></button>
        </div>
        <form onSubmit={save}>
          <div className="dental-mac-window-body" style={{ overflow: 'visible' }}>
            <label className="dental-pt-label" style={{ position: 'relative' }}>
              المريض *
              {patient ? (
                <span className="dental-search-input" style={{ display: 'flex', justifyContent: 'space-between', background: '#FFFDFB' }}>
                  {patient.name} · {patient.fileNo}
                  <button type="button" className="dental-btn-open-file" onClick={() => { setPatient(null); setSearch(''); }}>تغيير</button>
                </span>
              ) : (
                <input className="dental-search-input" placeholder="ابحث بالاسم أو التليفون" value={search} onChange={(e) => setSearch(e.target.value)} />
              )}
              {matches.length > 0 && (
                <div className="dental-pt-dupe" style={{ padding: 6 }}>
                  {matches.map((m) => (
                    <button key={m.id} type="button" className="dental-lab-pick" onClick={() => { setPatient(m); setMatches([]); }}>{m.name} · {m.fileNo}</button>
                  ))}
                </div>
              )}
            </label>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <label className="dental-pt-label">
                نوع الشغلانة *
                <input required list="dental-work-types" className="dental-search-input" value={form.workType} onChange={set('workType')} />
                <datalist id="dental-work-types">{WORK_TYPES.map((w) => <option key={w} value={w} />)}</datalist>
              </label>
              <label className="dental-pt-label">
                درجة اللون
                <input className="dental-search-input" placeholder="A2" value={form.shade} onChange={set('shade')} />
              </label>
              <label className="dental-pt-label">
                المعمل
                <input className="dental-search-input" value={form.labName} onChange={set('labName')} />
              </label>
              <label className="dental-pt-label">
                تاريخ التسليم
                <input type="date" className="dental-search-input" value={form.dueDate} onChange={set('dueDate')} />
              </label>
              <label className="dental-pt-label">
                تكلفة المعمل (ج.م)
                <input type="number" min="0" className="dental-search-input" value={form.cost} onChange={set('cost')} />
              </label>
              <label className="dental-pt-label">
                الطبيب
                <select className="dental-search-input" value={form.doctor} onChange={set('doctor')}>
                  <option value="">—</option>
                  {doctors.map((d) => <option key={d.id}>{d.name}</option>)}
                </select>
              </label>
            </div>
            {error && <span role="alert" style={{ color: '#B91C1C', fontSize: '0.84rem' }}>{error}</span>}
          </div>
          <div className="dental-mac-window-foot">
            <button type="button" className="dental-btn-secondary" onClick={onClose}>إلغاء</button>
            <button type="submit" className="dental-btn-primary" disabled={saving || !patient}>حفظ الطلب</button>
          </div>
        </form>
      </div>
    </div>
  );
}
