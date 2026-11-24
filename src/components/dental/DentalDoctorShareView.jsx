import { useCallback, useEffect, useMemo, useState } from 'react';
import { getDentalDoctorShares, setDentalDoctorDeductLab } from '../../api/dental.js';
import { DentalErrorState, DentalSkeletonLoading } from './DentalSystemStates.jsx';
import DentalDoctorPayModal from './DentalDoctorPayModal.jsx';
import Ico from './DentalIcons.jsx';

/** حصة الطبيب: المحصّل لكل طبيب، خصم تكلفة المعمل (اختياري)، نسبة الطبيب، وتفاصيل كل زيارة. للمدير فقط. */

const PERIODS = [['today', 'النهارده'], ['week', 'الأسبوع ده'], ['month', 'الشهر ده'], ['custom', 'مخصص']];
const pad = (n) => String(n).padStart(2, '0');
const isoDay = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const money = (n) => `${Math.round(n).toLocaleString('en-US')} ج.م`;

function rangeFor(period, custom) {
  const t = new Date();
  if (period === 'today') return { from: isoDay(t), to: isoDay(addDays(t, 1)) };
  if (period === 'week') return { from: isoDay(addDays(t, -6)), to: isoDay(addDays(t, 1)) };
  if (period === 'custom' && custom.from && custom.to && custom.to >= custom.from) {
    return { from: custom.from, to: isoDay(addDays(new Date(`${custom.to}T00:00:00`), 1)) };
  }
  return { from: isoDay(new Date(t.getFullYear(), t.getMonth(), 1)), to: isoDay(addDays(t, 1)) };
}

export default function DentalDoctorShareView({ onNavigate }) {
  const [payFor, setPayFor] = useState(null);
  const [period, setPeriod] = useState('month');
  const [custom, setCustom] = useState({ from: '', to: '' });
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(null);
  const range = useMemo(() => rangeFor(period, custom), [period, custom]);

  const load = useCallback(async () => {
    try { setData(await getDentalDoctorShares(range)); setError(''); } catch (e) { setError(e?.message || 'تعذر تحميل الحصص'); }
  }, [range]);
  useEffect(() => { setData(null); load(); }, [load]);

  const toggleDeduct = async (d) => {
    try { await setDentalDoctorDeductLab(d.id, !d.deductLab); await load(); } catch (e) { setError(e?.message || 'تعذر الحفظ'); }
  };
  const print = () => {
    document.body.classList.add('dental-printing');
    window.print();
    document.body.classList.remove('dental-printing');
  };

  const monthLabel = new Date(`${range.from}T00:00:00`).toLocaleDateString('ar-EG', { month: 'long', year: 'numeric' });

  return (
    <div className="dental-container dental-print-sheet" dir="rtl">
      <header className="dental-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <button type="button" className="dental-btn-secondary" onClick={print}>طباعة كشف <Ico n="print" size={16} /></button>
          {onNavigate && <button type="button" className="dental-btn-secondary" onClick={() => onNavigate('salaries')}>مسير الرواتب <Ico n="chevron" size={16} /></button>}
          <div className="dental-segmented-control" role="tablist">
            {PERIODS.map(([k, label]) => (
              <button key={k} type="button" role="tab" aria-selected={period === k} className={`dental-segment-btn ${period === k ? 'is-active' : ''}`} onClick={() => setPeriod(k)}>{label}</button>
            ))}
          </div>
          {period === 'custom' && (
            <>
              <input type="date" className="dental-search-input" style={{ width: 150 }} value={custom.from} onChange={(e) => setCustom({ ...custom, from: e.target.value })} />
              <input type="date" className="dental-search-input" style={{ width: 150 }} value={custom.to} onChange={(e) => setCustom({ ...custom, to: e.target.value })} />
            </>
          )}
        </div>
        <div className="dental-header-title-group" style={{ textAlign: 'left' }}>
          <h1 className="dental-header-title">حصة الطبيب</h1>
          <p className="dental-header-subtitle">{monthLabel}</p>
        </div>
      </header>

      {error && <DentalErrorState title="مقدرناش نحمّل الحصص" onRetry={load} details={error} />}
      {!data && !error && <DentalSkeletonLoading />}

      {data && (
        <>
          <div className="dental-ds-totals">
            <div className="dental-card"><span>إجمالي المحصّل</span><b>{money(data.totals.collected)}</b></div>
            <div className="dental-card"><span>تكلفة المعمل المخصومة</span><b>{money(data.totals.labCost)}</b></div>
            <div className="dental-card is-accent"><span>إجمالي حصص الأطباء</span><b>{money(data.totals.shares)}</b></div>
          </div>

          {data.doctors.length === 0 && (
            <div className="dental-card dental-pt-muted" style={{ padding: 28, textAlign: 'center' }}>
              مفيش دكاترة متسجلين. ضيفهم من «إعدادات العيادة ← الفريق والكراسي» واربط كل كرسي بطبيبه.
            </div>
          )}

          <div className="dental-ds-grid">
            {data.doctors.map((d) => (
              <article key={d.id} className="dental-card dental-ds-card">
                <div className="dental-ds-who">
                  <span className="dental-pt-avatar">{d.name.replace('د.', '').trim()[0]}</span>
                  <div><b>{d.name}</b><span className="dental-pt-muted">{d.specialty}</span></div>
                </div>
                <div className="dental-ds-line"><span className="dental-pt-muted">المحصّل</span><b>{money(d.collected)}</b></div>
                <div className="dental-ds-line">
                  <span className="dental-pt-muted">تكلفة المعمل</span>
                  <b style={d.deductLab ? undefined : { textDecoration: 'line-through', fontWeight: 400 }}>
                    {d.deductLab ? `– ${money(d.labCost)}` : `${money(d.labCost)} (مش محسوبة)`}
                  </b>
                </div>
                <label className="dental-cs-switch" style={{ justifyContent: 'space-between' }}>
                  <span style={{ fontWeight: 700, color: 'var(--dental-text-title)' }}>خصم تكلفة المعمل</span>
                  <input type="checkbox" checked={d.deductLab} onChange={() => toggleDeduct(d)} aria-label={`خصم تكلفة المعمل من ${d.name}`} />
                </label>
                <div className="dental-ds-share">
                  <span className="dental-badge dental-badge-waiting">{d.percent}% ٪</span>
                  <div><span className="dental-pt-muted">حصة الطبيب</span><b>{money(d.share)}</b></div>
                </div>
                <div className="dental-ds-line"><span className="dental-pt-muted">اتصرف</span><b>{money(d.paid)} <span className="dental-pt-muted">· متبقي {money(d.remaining)}</span></b></div>
                <button type="button" className="dental-btn-primary" disabled={d.remaining <= 0} onClick={() => setPayFor(d)}>
                  {d.remaining > 0 ? 'صرف الحصة' : d.share > 0 ? 'اتصرفت بالكامل' : 'مفيش حصة'}
                </button>
                <button type="button" className="dental-btn-secondary" aria-expanded={open === d.id} onClick={() => setOpen(open === d.id ? null : d.id)}>
                  <Ico n="chevronDown" size={14} className={open === d.id ? "is-flipped" : ""} /> تفاصيل الحصة <Ico n="doc" size={16} />
                </button>
                {open === d.id && (
                  <div className="dental-ds-details">
                    <h4>كل زيارة وحصتها</h4>
                    {d.visits.length === 0 && <p className="dental-pt-muted">مفيش زيارات مكتملة في الفترة دي.</p>}
                    {d.visits.map((v) => (
                      <div key={v.id} className="dental-ds-visit">
                        <div><b>{v.patient}</b><span className="dental-pt-muted">{new Date(`${v.day}T00:00:00`).toLocaleDateString('ar-EG', { day: 'numeric', month: 'long' })} · {v.procedure}</span></div>
                        <div style={{ textAlign: 'left' }}><b>{money(v.amount)}</b><span style={{ color: '#8A5A0B' }}>حصة {money(v.share)}</span></div>
                      </div>
                    ))}
                    {d.payouts.length > 0 && (
                      <>
                        <h4>الصرف</h4>
                        {d.payouts.map((p) => (
                          <div key={p.id} className="dental-ds-visit">
                            <div><b>{money(p.amount)}</b><span className="dental-pt-muted">{p.method === 'cash' ? 'كاش من الدرج' : 'تحويل'}{p.notes ? ` · ${p.notes}` : ''}</span></div>
                            <span className="dental-pt-muted">{new Date(`${String(p.paidAt).replace(' ', 'T')}Z`).toLocaleDateString('ar-EG', { day: 'numeric', month: 'long' })}</span>
                          </div>
                        ))}
                      </>
                    )}
                    <div className="dental-ds-formula">
                      <div><span>المحصّل</span><span>{money(d.collected)}</span></div>
                      <div><span>تكلفة المعمل المخصومة</span><span>– {money(d.deductLab ? d.labCost : 0)}</span></div>
                      <div><span>الأساس × {d.percent}%</span><b>{money(d.share)}</b></div>
                    </div>
                  </div>
                )}
              </article>
            ))}
          </div>
          {payFor && <DentalDoctorPayModal doctor={payFor} from={range.from} to={range.to} onClose={() => setPayFor(null)} onPaid={() => { setPayFor(null); load(); }} />}
          <small className="dental-pt-muted">المحصّل = قيمة الزيارات المكتملة بأسعار الخدمات. تكلفة المعمل بتتحسب من طلبات المعمل المربوطة بالطبيب.</small>
        </>
      )}
    </div>
  );
}
