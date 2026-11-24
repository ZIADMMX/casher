import { useEffect, useMemo, useState } from 'react';
import { getDentalPatientExport } from '../../api/dental.js';
import { useSettings } from '../../contexts/SettingsContext.jsx';
import { DentalErrorState, DentalSkeletonLoading } from './DentalSystemStates.jsx';
import Ico from './DentalIcons.jsx';

/** تصدير ملف المريض: نسخة للمريض أو للعيادة، فترة، وأقسام اختيارية، بمعاينة A4 وطباعة / حفظ PDF. */

const UPPER = [18, 17, 16, 15, 14, 13, 12, 11, 21, 22, 23, 24, 25, 26, 27, 28];
const LOWER = [48, 47, 46, 45, 44, 43, 42, 41, 31, 32, 33, 34, 35, 36, 37, 38];
const PRIM_UPPER = [55, 54, 53, 52, 51, 61, 62, 63, 64, 65];
const PRIM_LOWER = [85, 84, 83, 82, 81, 71, 72, 73, 74, 75];
const SECTIONS = [
  ['history', 'التاريخ المرضي'], ['chart', 'رسم الأسنان'], ['plan', 'الخطة المتبقية'],
  ['done', 'الإجراءات المنفّذة'], ['billing', 'الحساب والمدفوعات'], ['files', 'الأشعة والملفات (أسماء بس)'],
];
const LEGEND = [['—', 'سليم', ''], ['س', 'تسوّس', 'is-decay'], ['ح', 'حشو', 'is-fill'], ['ع', 'علاج عصب', 'is-rct'], ['ت', 'تاج', 'is-crown'], ['ز', 'زرعة', 'is-implant'], ['×', 'مفقود', 'is-missing']];
const money = (n) => `${Math.round(n || 0).toLocaleString('en-US')} ج.م`;
const fmt = (d) => (d ? new Date(`${String(d).slice(0, 10)}T00:00:00`).toLocaleDateString('ar-EG', { day: 'numeric', month: 'long', year: 'numeric' }) : '—');
const METHOD = { cash: 'كاش', card: 'فيزا', bank_transfer: 'تحويل' };
const PLAN_LABEL = { draft: 'مخطط', approved: 'معتمد', scheduled: 'متجدول' };

const ToothLogoSvg = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#C85A2B" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M12 2C8.5 2 6 4 6 7c0 3 1.5 7 2 11 .5 3 2 4 4 4s3.5-1 4-4c.5-4 2-8 2-11 0-3-2.5-5-6-5Z" />
  </svg>
);

const PrintSvg = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <polyline points="6 9 6 2 18 2 18 9" />
    <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
    <rect x="6" y="14" width="12" height="8" />
  </svg>
);

function toothMark(n, chart, procs) {
  const info = chart[n] || {};
  if (info.status === 'extracted') return { code: '×', cls: 'is-missing' };
  const done = procs.filter((p) => p.tooth === n).map((p) => p.procedure).join(' ');
  if (/زرعة/.test(done)) return { code: 'ز', cls: 'is-implant' };
  if (/تاج/.test(done)) return { code: 'ت', cls: 'is-crown' };
  if (/عصب/.test(done)) return { code: 'ع', cls: 'is-rct' };
  if (/حشو/.test(done) || info.diagnosis === 'حشو قديم') return { code: 'ح', cls: 'is-fill' };
  if (info.diagnosis === 'تسوّس') return { code: 'س', cls: 'is-decay' };
  return { code: '', cls: '' };
}

function ChartRow({ teeth, chart, procs }) {
  return (
    <div className="dental-exp-row">
      {teeth.map((n) => {
        const m = toothMark(n, chart, procs);
        return <span key={n} className="dental-exp-tooth"><small>{n}</small><i className={m.cls}>{m.code}</i></span>;
      })}
    </div>
  );
}

export default function DentalPatientExport({ patientId, onClose }) {
  const { settings } = useSettings();
  const clinic = { name: settings?.store_name || 'العيادة', line: [settings?.store_address, settings?.store_phone].filter(Boolean).join(' | ') };
  const [copy, setCopy] = useState('patient');
  const [period, setPeriod] = useState('all');
  const [on, setOn] = useState(() => Object.fromEntries(SECTIONS.map(([k]) => [k, true])));
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const printedAt = useMemo(() => new Date().toLocaleString('ar-EG', { day: 'numeric', month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit' }), []);

  useEffect(() => {
    let alive = true;
    setData(null);
    Promise.resolve(getDentalPatientExport({ patientId, sinceDays: period === 'year' ? 365 : undefined }))
      .then((r) => alive && setData(r)).catch((e) => alive && setError(e?.message || 'تعذر تجهيز الملف'));
    return () => { alive = false; };
  }, [patientId, period]);
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const print = () => {
    const style = document.createElement('style');
    style.textContent = '@page { size: A4; margin: 0; }';
    document.head.appendChild(style);
    document.body.classList.add('dental-printing');
    window.print();
    document.body.classList.remove('dental-printing');
    style.remove();
  };
  const toggle = (k) => setOn((s) => ({ ...s, [k]: !s[k] }));
  const isClinic = copy === 'clinic';
  const d = data;
  const alerts = d ? [
    ...(d.medical?.allergies || []).map((a) => ({ label: `حساسية ${a}`, bad: true })),
    ...Object.entries({ diabetes: 'سكر', bloodPressure: 'ضغط', heart: 'قلب', bloodThinning: 'مسيّل للدم', liver: 'كبد', kidney: 'كلى' }).filter(([k]) => d.medical?.chronicDiseases?.[k]).map(([, l]) => ({ label: l, bad: false })),
  ] : [];

  const head = (
    <div className="dental-paper-head">
      <ToothLogoSvg />
      <div><b>{clinic.name}</b><small>{clinic.line}</small></div>
      <small style={{ marginInlineStart: 'auto' }}>الطبع في<br /><b>{printedAt}</b></small>
    </div>
  );
  const footer = (page) => (
    <div className="dental-exp-foot"><span>ملف سري — {isClinic ? 'للعيادة' : 'للمريض'} فقط</span><span>{d?.patient.fileNo}</span><span>صفحة {page} من 2</span></div>
  );

  return (
    <div className="dental-xr dental-exp" dir="rtl" role="dialog" aria-label="تصدير ملف المريض">
      <div className="dental-exp-body">
        <aside className="dental-card dental-exp-side">
          <header className="dental-pt-tab-head"><button type="button" className="dental-mac-close-btn" onClick={onClose} aria-label="إغلاق"><Ico n="close" size={18} /></button><div><h3>تصدير ملف المريض</h3><span className="dental-pt-muted">A4 · PDF جاهز للطباعة</span></div></header>
          {d && <div className="dental-card" style={{ padding: 10 }}><b>{d.patient.name}</b><div className="dental-pt-muted">{d.patient.fileNo}</div></div>}
          <b>نسخة</b>
          <div className="dental-segmented-control" role="group"><button type="button" className={`dental-segment-btn ${copy === 'patient' ? 'is-active' : ''}`} onClick={() => setCopy('patient')}>للمريض</button><button type="button" className={`dental-segment-btn ${copy === 'clinic' ? 'is-active' : ''}`} onClick={() => setCopy('clinic')}>للعيادة</button></div>
          <small className="dental-pt-muted">{isClinic ? 'نسخة العيادة فيها الملاحظات الداخلية.' : 'نسخة نضيفة تتسلّم للمريض من غير ملاحظات داخلية.'}</small>
          <b>الفترة</b>
          <div className="dental-segmented-control" role="group"><button type="button" className={`dental-segment-btn ${period === 'all' ? 'is-active' : ''}`} onClick={() => setPeriod('all')}>كل الزيارات</button><button type="button" className={`dental-segment-btn ${period === 'year' ? 'is-active' : ''}`} onClick={() => setPeriod('year')}>آخر سنة</button></div>
          <b>الأقسام اللي تتطبع</b>
          {SECTIONS.map(([k, label]) => (
            <label key={k} className="dental-cs-switch" style={{ justifyContent: 'space-between' }}><span>{label}</span><input type="checkbox" checked={on[k]} onChange={() => toggle(k)} /></label>
          ))}
          {on.billing && <div className="dental-pl-banner" role="note"><small><Ico n="alert" size={16} /> الملف هيتطبع فيه مبالغ فاتورة. اقفل «الحساب والمدفوعات» لو هتسلّمه لمرافق.</small></div>}
          <button type="button" className="dental-btn-primary" disabled={!d} onClick={print} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}>
            <span>طباعة / حفظ PDF</span>
            <PrintSvg />
          </button>
          <small className="dental-pt-muted">في نافذة الطباعة اختار «Save as PDF» عشان تحفظه. الحجم A4 والهوامش صفر.</small>
        </aside>

        <div className="dental-exp-preview dental-print-sheet">
          {error && <DentalErrorState title="مقدرناش نجهّز الملف" details={error} onRetry={() => setPeriod(period)} />}
          {!d && !error && <DentalSkeletonLoading />}
          {d && (
            <>
              <section className="dental-paper dental-paper-a4 dental-exp-page">
                {head}
                <h2 className="dental-exp-title">ملف المريض — ملخص العلاج</h2>
                <div className="dental-paper-strip">
                  <span>الاسم<b>{d.patient.name}</b></span><span>رقم الملف<b>{d.patient.fileNo}</b></span><span>السن<b>{d.patient.age ?? '—'} سنة</b></span><span>الطبيب المعالج<b>{d.patient.doctor || '—'}</b></span>
                </div>
                <div className="dental-exp-stats">
                  <div><small>عدد الزيارات</small><b>{d.stats.visits}</b></div><div><small>إجراءات منفّذة</small><b>{d.stats.procedures}</b></div>
                  <div><small>أول زيارة</small><b>{fmt(d.stats.first)}</b></div><div><small>آخر زيارة</small><b>{fmt(d.stats.last)}</b></div>
                </div>
                {on.history && (
                  <>
                    <h4>التاريخ المرضي</h4>
                    <div className="dental-exp-chips">{alerts.length ? alerts.map((a) => <span key={a.label} className={`dental-pt-chip is-${a.bad ? 'bad' : 'warn'}`}>{a.label}</span>) : <span>لا يوجد</span>}</div>
                    {(d.medical?.medications || []).length > 0 && <p>أدوية: {d.medical.medications.join('، ')}</p>}
                  </>
                )}
                {on.chart && (
                  <>
                    <h4>رسم الأسنان — الحالة الحالية</h4>
                    <div className="dental-exp-chart"><small>يمين المريض</small><ChartRow teeth={UPPER} chart={d.chart} procs={d.procedures} /><ChartRow teeth={LOWER} chart={d.chart} procs={d.procedures} /></div>
                    {(Object.keys(d.chart).some((k) => Number(k) >= 51) || d.procedures.some((p) => p.tooth >= 51)) && (
                      <div className="dental-exp-chart"><small>أسنان لبنية</small><ChartRow teeth={PRIM_UPPER} chart={d.chart} procs={d.procedures} /><ChartRow teeth={PRIM_LOWER} chart={d.chart} procs={d.procedures} /></div>
                    )}
                    <div className="dental-exp-legend">{LEGEND.map(([c, l, cls]) => <span key={l}><i className={cls}>{c}</i>{l}</span>)}</div>
                  </>
                )}
                {on.plan && (
                  <>
                    <h4>الخطة المتبقية</h4>
                    {d.plan.length === 0 ? <p>مفيش بنود متبقية.</p> : d.plan.map((p, i) => <div key={i} className="dental-exp-plan"><span className="dental-badge dental-badge-in">{p.tooth || '—'}</span><b>{p.procedure}</b><small>{PLAN_LABEL[p.status]}</small></div>)}
                  </>
                )}
                {isClinic && (d.internal.notes || d.internal.visitNotes.length > 0) && (
                  <>
                    <h4>ملاحظات داخلية</h4>
                    {d.internal.notes && <p>{d.internal.notes}</p>}
                    {d.internal.visitNotes.map((n, i) => <p key={i}><b>{fmt(n.date)}:</b> {n.diagnosis}</p>)}
                  </>
                )}
                {footer(1)}
              </section>

              <section className="dental-paper dental-paper-a4 dental-exp-page">
                <div className="dental-paper-head"><ToothLogoSvg /><b>{clinic.name}</b><small style={{ marginInlineStart: 'auto' }}>{d.patient.name} · {d.patient.fileNo}</small></div>
                {on.done && (
                  <>
                    <h4>الإجراءات اللي اتنفّذت <small>({d.procedures.length} إجراء)</small></h4>
                    <table><thead><tr><th>التاريخ</th><th>السن</th><th>الإجراء</th><th>الطبيب</th></tr></thead>
                      <tbody>{d.procedures.map((p, i) => <tr key={i}><td>{fmt(p.date)}</td><td>{p.tooth || '—'}</td><td>{p.procedure}</td><td>{p.doctor}</td></tr>)}</tbody></table>
                  </>
                )}
                {on.billing && (
                  <>
                    <h4>الحساب والمدفوعات</h4>
                    <div className="dental-exp-bill">
                      <div><span>إجمالي العلاج</span><b>{money(d.billing.totals.invoiced)}</b></div>
                      <div><span>المدفوع</span><b>{money(d.billing.totals.paid)}</b></div>
                      <div><span>المتبقي</span><b style={{ color: '#B91C1C' }}>{money(d.billing.totals.balance)}</b></div>
                    </div>
                    {d.billing.payments.length > 0 && <><small>آخر الدفعات</small>{d.billing.payments.map((p, i) => <div key={i} className="dental-exp-pay"><span>{fmt(p.at)}</span><span>{METHOD[p.method] || p.method}</span><b>{money(p.amount)}</b></div>)}</>}
                  </>
                )}
                {on.files && (
                  <>
                    <h4>الأشعة والملفات (أسماء بس)</h4>
                    {d.files.length === 0 ? <p>لا يوجد.</p> : d.files.map((f, i) => <div key={i} className="dental-exp-pay"><span>{f.title}{f.tooth ? ` — سن ${f.tooth}` : ''}</span><span>{fmt(f.takenAt)}</span></div>)}
                  </>
                )}
                <div className="dental-paper-a4-foot"><div className="dental-paper-sign"><span>ختم العيادة</span></div><div className="dental-paper-sign"><span>توقيع الطبيب</span></div></div>
                {footer(2)}
              </section>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
