import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as dentalApi from '../../api/dental.js';
import { DentalErrorState, DentalSkeletonLoading } from './DentalSystemStates.jsx';
import { OPEN_PATIENT_KEY } from './DentalCommandPalette.jsx';
import Ico from './DentalIcons.jsx';
import { cleanPhoneInput, normalizeEgyptPhone } from '../../utils/egyptPhone.js';

/** قائمة مرضى العيادة + مودال «مريض جديد» (كشف تكرار التليفون، السن من تاريخ الميلاد، ولي الأمر للأقل من 18). */

const PAGE_SIZE = 10;
const FILTERS = [
  ['all', 'الكل'],
  ['dues', 'عليهم مستحقات'],
  ['review', 'محتاجين مراجعة'],
  ['children', 'أطفال'],
];

const fmtDate = (iso) => (iso
  ? new Date(iso).toLocaleDateString('ar-EG', { day: 'numeric', month: 'long', year: 'numeric' })
  : null);
const fmtNext = (iso) => {
  if (!iso) return null;
  const d = new Date(iso);
  return `${d.toLocaleDateString('ar-EG', { weekday: 'long', day: 'numeric', month: 'long' })} · ${d
    .toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).replace('AM', 'ص').replace('PM', 'م')}`;
};
const money = (n) => `${Math.round(n).toLocaleString('en-US')} ج.م`;

function ageFromInput(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const b = new Date(`${value}T00:00:00`);
  const t = new Date();
  if (Number.isNaN(b.getTime()) || b > t) return null;
  let a = t.getFullYear() - b.getFullYear();
  if (t.getMonth() < b.getMonth() || (t.getMonth() === b.getMonth() && t.getDate() < b.getDate())) a -= 1;
  return a;
}

const EMPTY_FORM = { name: '', phone: '', birthDate: '', guardianName: '', guardianPhone: '' };

export default function DentalPatientsView({ onOpenPatient }) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [data, setData] = useState({ patients: [], total: 0, counts: {} });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showNew, setShowNew] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [dupes, setDupes] = useState([]);
  const [dupeDismissed, setDupeDismissed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const searchRef = useRef(null);

  const load = useCallback(async () => {
    try {
      setData(await dentalApi.listDentalPatients({ search, filter, page, pageSize: PAGE_SIZE }));
      setError('');
    } catch (e) {
      setError(e?.message || 'تعذر تحميل المرضى');
    } finally {
      setLoading(false);
    }
  }, [search, filter, page]);

  useEffect(() => {
    const t = setTimeout(load, 200);
    return () => clearTimeout(t);
  }, [load]);

  // opened from the global Ctrl K palette: jump straight to that patient's file
  useEffect(() => {
    let fileNo = null;
    try { fileNo = sessionStorage.getItem(OPEN_PATIENT_KEY); sessionStorage.removeItem(OPEN_PATIENT_KEY); } catch { /* ignore */ }
    if (!fileNo) return;
    Promise.resolve(dentalApi.listDentalPatients({ search: fileNo, pageSize: 5 }))
      .then((r) => { const hit = (r?.patients || []).find((x) => x.fileNo === fileNo); if (hit) onOpenPatient(hit); })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // duplicate-phone lookup while typing
  useEffect(() => {
    if (!showNew) return undefined;
    setDupeDismissed(false);
    if (form.phone.replace(/\D/g, '').length < 7) { setDupes([]); return undefined; }
    let alive = true;
    const t = setTimeout(() => {
      dentalApi.findDentalPatientsByPhone(form.phone).then((r) => alive && setDupes(r)).catch(() => alive && setDupes([]));
    }, 300);
    return () => { alive = false; clearTimeout(t); };
  }, [form.phone, showNew]);

  const age = useMemo(() => ageFromInput(form.birthDate), [form.birthDate]);
  const isMinor = age !== null && age < 18;
  const totalPages = Math.max(Math.ceil((data.total || 0) / PAGE_SIZE), 1);

  const closeNew = () => { setShowNew(false); setForm(EMPTY_FORM); setFormError(''); setDupes([]); };

  const openExisting = (p) => { closeNew(); onOpenPatient(p); };

  const handleSave = async (e) => {
    e.preventDefault();
    setFormError('');
    const phone = normalizeEgyptPhone(form.phone);
    if (!phone) { setFormError('رقم التليفون غير صالح، اكتب رقم موبايل مصري صحيح (مثال 01012345678)'); return; }
    const guardianRaw = form.guardianPhone || form.phone;
    const guardianPhone = isMinor ? normalizeEgyptPhone(guardianRaw) : '';
    if (isMinor && !guardianPhone) { setFormError('تليفون ولي الأمر غير صالح'); return; }
    setSaving(true);
    try {
      const created = await dentalApi.createDentalPatient({ ...form, phone, guardianPhone });
      closeNew();
      load();
      onOpenPatient({ ...created, lastVisit: null, nextAppt: null });
    } catch (err) {
      setFormError(err?.message || 'تعذر حفظ الملف');
    } finally {
      setSaving(false);
    }
  };

  const setF = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const setPhone = (k) => (e) => setForm((f) => ({ ...f, [k]: cleanPhoneInput(e.target.value) }));
  const phoneBad = form.phone.length >= 11 && !normalizeEgyptPhone(form.phone);
  const showDupe = dupes.length > 0 && !dupeDismissed;
  const sharedPhone = dupes.length > 0 && dupeDismissed;

  return (
    <div className="dental-container" dir="rtl">
      <header className="dental-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <button type="button" className="dental-btn-primary" onClick={() => setShowNew(true)}>مريض جديد +</button>
          <div className="dental-search-wrapper" style={{ minWidth: 320 }}>
            <input
              ref={searchRef}
              type="text"
              className="dental-search-input"
              placeholder="ابحث بالاسم أو التليفون أو رقم الملف"
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            />
            <span className="dental-search-icon">⌘K</span>
          </div>
        </div>
        <div className="dental-header-title-group" style={{ textAlign: 'left' }}>
          <h1 className="dental-header-title">المرضى</h1>
          <p className="dental-header-subtitle">{(data.counts?.all || 0).toLocaleString('en-US')} ملف</p>
        </div>
      </header>

      <div className="dental-segmented-control" role="group" aria-label="تصفية المرضى" style={{ alignSelf: 'flex-start' }}>
        {FILTERS.map(([key, label]) => (
          <button key={key} type="button" className={`dental-segment-btn ${filter === key ? 'is-active' : ''}`} onClick={() => { setFilter(key); setPage(1); }}>
            {label} {(data.counts?.[key] ?? 0).toLocaleString('en-US')}
          </button>
        ))}
      </div>

      {error && <DentalErrorState title="مقدرناش نحمّل المرضى" onRetry={() => { setLoading(true); load(); }} details={error} />}
      {loading && !error && <DentalSkeletonLoading />}

      <section className="dental-card dental-pt-card">
        <div style={{ overflowX: 'auto' }}>
          <table className="dental-pt-table">
            <thead>
              <tr>
                <th>رقم الملف</th><th>المريض</th><th>التليفون</th><th>آخر زيارة</th><th>الميعاد الجاي</th><th>الرصيد</th><th>تنبيهات</th>
              </tr>
            </thead>
            <tbody>
              {data.patients.map((p) => (
                <tr key={p.id} onClick={() => onOpenPatient(p)} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && onOpenPatient(p)}>
                  <td className="dental-pt-mono">{p.fileNo}</td>
                  <td>
                    <span className="dental-pt-avatar">{p.name.trim()[0]}</span>
                    <b>{p.name}</b>
                  </td>
                  <td className="dental-pt-mono">{p.phone || '—'}</td>
                  <td>{fmtDate(p.lastVisit) || <span className="dental-pt-muted">مفيش زيارات</span>}</td>
                  <td>{fmtNext(p.nextAppt) || <span className="dental-pt-muted">مفيش ميعاد</span>}</td>
                  <td>{p.balance > 0.5 ? <span className="dental-badge dental-badge-noshow">{money(p.balance)}</span> : <span className="dental-pt-muted">—</span>}</td>
                  <td>
                    {p.alerts.length === 0 ? <span className="dental-pt-muted">—</span>
                      : p.alerts.map((a) => <span key={a.label} className={`dental-badge ${a.kind === 'allergy' ? 'dental-badge-noshow' : 'dental-badge-waiting'}`} style={{ marginInlineEnd: 4 }}>{a.label}</span>)}
                  </td>
                </tr>
              ))}
              {!loading && data.patients.length === 0 && (
                <tr><td colSpan={7} className="dental-pt-muted" style={{ textAlign: 'center', padding: 28 }}>
                  {search || filter !== 'all' ? 'مفيش مرضى مطابقين' : 'لسه مفيش مرضى، ضيف أول مريض'}
                </td></tr>
              )}
            </tbody>
          </table>
        </div>

        <footer className="dental-pt-pager">
          <span>عرض {data.total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, data.total)} من {data.total.toLocaleString('en-US')}</span>
          <div>
            <button type="button" className="dental-btn-secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>‹ السابق</button>
            <span className="dental-pt-page">{page} / {totalPages}</span>
            <button type="button" className="dental-btn-secondary" disabled={page >= totalPages} onClick={() => setPage(page + 1)}>التالي <Ico n="chevron" size={16} /></button>
          </div>
        </footer>
      </section>

      {showNew && (
        <div className="dental-modal-overlay" onClick={closeNew}>
          <div className="dental-mac-window" style={{ maxWidth: 640, overflow: 'visible' }} onClick={(e) => e.stopPropagation()}>
            <div className="dental-mac-window-head">
              <div>
                <h3 className="dental-mac-window-title">مريض جديد</h3>
                <p className="dental-mac-window-subtitle">البيانات الأساسية بس، والباقي تكمّله من الملف بعدين.</p>
              </div>
              <button type="button" className="dental-mac-close-btn" onClick={closeNew} aria-label="إغلاق"><Ico n="close" size={18} /></button>
            </div>

            <form onSubmit={handleSave}>
              <div className="dental-mac-window-body" style={{ overflow: 'visible' }}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                  <label className="dental-pt-label">
                    الاسم *
                    <input required autoFocus className="dental-search-input" value={form.name} onChange={setF('name')} />
                  </label>
                  <label className="dental-pt-label" style={{ position: 'relative' }}>
                    التليفون *
                    <input required inputMode="numeric" dir="ltr" maxLength={14} autoComplete="off" className="dental-search-input" aria-invalid={phoneBad} value={form.phone} onChange={setPhone('phone')} placeholder="01012345678" />
                    {phoneBad && <span className="dental-field-error" role="alert">رقم موبايل مصري غير صالح (يبدأ بـ 010 أو 011 أو 012 أو 015)</span>}
                    {showDupe && (
                      <div className="dental-pt-dupe" role="alert">
                        <b>فيه مريض بنفس الرقم: {dupes[0].name}{dupes.length > 1 ? ` (و${dupes.length - 1} كمان)` : ''}؟</b>
                        <span>{dupes[0].fileNo} · {dupes[0].visits} زيارة{dupes[0].lastVisit ? ` · آخر زيارة ${fmtDate(dupes[0].lastVisit)}` : ''}</span>
                        <div>
                          <button type="button" className="dental-btn-primary" onClick={() => openExisting(dupes[0])}>افتح الملف</button>
                          <button type="button" className="dental-btn-secondary" onClick={() => setDupeDismissed(true)}>ده شخص تاني</button>
                        </div>
                      </div>
                    )}
                  </label>
                </div>

                <label className="dental-pt-label">
                  تاريخ الميلاد
                  <input type="date" max={new Date().toISOString().slice(0, 10)} className="dental-search-input" value={form.birthDate} onChange={setF('birthDate')} />
                  {age !== null && <span className="dental-pt-muted">السن: {age} سنة</span>}
                </label>

                {isMinor && (
                  <div className="dental-pt-guardian">
                    <b>ولي الأمر</b>
                    <span className="dental-pt-muted">ظهرت علشان السن أقل من 18 سنة</span>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginTop: 8 }}>
                      <label className="dental-pt-label">
                        اسم ولي الأمر *
                        <input required className="dental-search-input" value={form.guardianName} onChange={setF('guardianName')} />
                      </label>
                      <label className="dental-pt-label">
                        تليفون ولي الأمر
                        <input inputMode="numeric" dir="ltr" maxLength={14} autoComplete="off" className="dental-search-input" value={form.guardianPhone || form.phone} onChange={setPhone('guardianPhone')} />
                      </label>
                    </div>
                  </div>
                )}

                {sharedPhone && <span className="dental-pt-muted"><Ico n="alert" size={15} /> تليفون مشترك بين أكتر من مريض مسموح</span>}
                {formError && <span role="alert" style={{ color: '#B91C1C', fontSize: '0.84rem' }}>{formError}</span>}
              </div>

              <div className="dental-mac-window-foot">
                <button type="button" className="dental-btn-secondary" onClick={closeNew}>إلغاء</button>
                <button type="submit" className="dental-btn-primary" disabled={saving}>حفظ وفتح الملف <Ico n="check" size={16} /></button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
