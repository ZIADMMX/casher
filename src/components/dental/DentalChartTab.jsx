import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import * as dentalApi from '../../api/dental.js';
import { DentalErrorState, DentalSkeletonLoading } from './DentalSystemStates.jsx';
import Ico from './DentalIcons.jsx';

/** رسم الأسنان: أسنان دايمة / لبنية، ترقيم FDI أو Universal، تفاصيل كل سن (أسطح، اللي اتعمل، الخطة)، وسجل السن + ملخص المريض. */

const PERM_UPPER = [18, 17, 16, 15, 14, 13, 12, 11, 21, 22, 23, 24, 25, 26, 27, 28];
const PERM_LOWER = [48, 47, 46, 45, 44, 43, 42, 41, 31, 32, 33, 34, 35, 36, 37, 38];
const PRIM_UPPER = [55, 54, 53, 52, 51, 61, 62, 63, 64, 65];
const PRIM_LOWER = [85, 84, 83, 82, 81, 71, 72, 73, 74, 75];
const VIEWS = [['front', 'أمامي'], ['upper', 'علوي'], ['lower', 'سفلي'], ['right', 'يمين'], ['left', 'شمال']];
const DIAGNOSES = ['تسوّس', 'حشو قديم', 'كسر', 'تآكل', 'حساسية', 'خرّاج'];
const SURFACES = [['mesial', 'M', 'إنسي'], ['distal', 'D', 'وحشي'], ['occlusal', 'O', 'إطباقي'], ['buccal', 'B', 'شدقي'], ['lingual', 'L', 'حنكي/لساني']];
const NAMES = ['', 'ثنية مركزية', 'ثنية جانبية', 'ناب', 'ضاحك أول', 'ضاحك ثاني', 'ضرس أول', 'ضرس ثاني', 'ضرس عقل'];
const PRIM_NAMES = ['', 'ثنية مركزية', 'ثنية جانبية', 'ناب', 'ضرس لبني أول', 'ضرس لبني ثاني'];
const LEGEND = [['sound', 'سليم'], ['decay', 'تسوّس'], ['filling', 'حشو'], ['crown', 'تاج'], ['rct', 'علاج عصب'], ['implant', 'زرعة'], ['missing', 'مخلوعة'], ['plan', 'في الخطة']];
const GLYPH = { decay: '●', filling: '▪', crown: '♛', rct: '❘', implant: '≡', missing: '×', affected: '!' };
const PLAN_STATUS = { draft: 'مخطط', approved: 'مستني ميعاد', scheduled: 'متجدول' };
const money = (n) => `${Math.round(n || 0).toLocaleString('en-US')} ج.م`;
const fmt = (d) => (d ? new Date(`${String(d).slice(0, 10)}T00:00:00`).toLocaleDateString('ar-EG', { day: 'numeric', month: 'long', year: 'numeric' }) : '—');

const PRIM_ORDER = [55, 54, 53, 52, 51, 61, 62, 63, 64, 65, 75, 74, 73, 72, 71, 81, 82, 83, 84, 85];
function label(n, notation, primary) {
  if (notation !== 'universal') return n;
  if (primary) return 'ABCDEFGHIJKLMNOPQRST'[PRIM_ORDER.indexOf(n)] || n;
  const q = Math.floor(n / 10);
  const i = n % 10;
  return q === 1 ? 9 - i : q === 2 ? 8 + i : q === 3 ? 25 - i : 24 + i;
}
function toothName(n) {
  const q = Math.floor(n / 10);
  const idx = n % 10;
  const primary = q >= 5;
  const side = [1, 5, 4, 8].includes(q) ? 'أيمن' : 'أيسر';
  const jaw = [1, 2, 5, 6].includes(q) ? 'علوي' : 'سفلي';
  return `${(primary ? PRIM_NAMES : NAMES)[idx] || ''} ${jaw} ${side}`.trim();
}

function SurfaceDiagram({ surfaces }) {
  const hot = (k) => (surfaces?.[k] === 'affected' ? '#F4B9B9' : '#fff');
  return (
    <svg viewBox="0 0 100 100" width="96" height="96" aria-hidden="true">
      <polygon points="0,0 100,0 70,30 30,30" fill={hot('buccal')} stroke="#C9B6A6" />
      <polygon points="0,100 100,100 70,70 30,70" fill={hot('lingual')} stroke="#C9B6A6" />
      <polygon points="0,0 30,30 30,70 0,100" fill={hot('mesial')} stroke="#C9B6A6" />
      <polygon points="100,0 70,30 70,70 100,100" fill={hot('distal')} stroke="#C9B6A6" />
      <rect x="30" y="30" width="40" height="40" fill={hot('occlusal')} stroke="#C9B6A6" />
    </svg>
  );
}

function Tooth({ n, upper, state, inPlan, selected, text, onPick }) {
  return (
    <button type="button" className={`dental-ct-tooth is-${state} ${inPlan ? 'is-plan' : ''} ${selected ? 'is-selected' : ''}`} onClick={() => onPick(n)} aria-label={`سن ${n}`}>
      {!upper && <small>{text}</small>}
      {upper && <i className="dental-ct-root" />}
      <span className="dental-ct-crown">{GLYPH[state] || ''}</span>
      {!upper && <i className="dental-ct-root" />}
      {upper && <small>{text}</small>}
    </button>
  );
}

const DentalChart3D = lazy(() => import('./DentalChart3D.jsx'));
const ARCHES = { permanent: [PERM_UPPER, PERM_LOWER], primary: [PRIM_UPPER, PRIM_LOWER] };

export default function DentalChartTab({ patientId, nextAppointment, onOpenTab }) {
  const [exp, setExp] = useState(null);
  const [plan, setPlan] = useState(null);
  const [error, setError] = useState('');
  const [primary, setPrimary] = useState(false);
  const [mode, setMode] = useState('flat');
  const [no3d, setNo3d] = useState(false);
  const [notation, setNotation] = useState('fdi');
  const [view, setView] = useState('front');
  const [selected, setSelected] = useState(null);
  const [historyFor, setHistoryFor] = useState(null);
  const [editing, setEditing] = useState(null);
  const [catalog, setCatalog] = useState(null);
  const [actionError, setActionError] = useState('');

  const load = useCallback(async () => {
    try {
      const [e, p] = await Promise.all([dentalApi.getDentalPatientExport({ patientId }), dentalApi.getDentalPlan(patientId)]);
      setExp(e);
      setPlan(p);
      setError('');
    } catch (err) { setError(err?.message || 'تعذر تحميل الرسم'); }
  }, [patientId]);
  useEffect(() => { load(); }, [load]);

  const planItems = useMemo(() => (plan ? Object.values(plan.options).flatMap((o) => o.phases.flatMap((p) => p.items)) : []), [plan]);
  const stateOf = useCallback((n) => {
    const info = exp?.chart?.[n] || {};
    const done = (exp?.procedures || []).filter((p) => p.tooth === n).map((p) => p.procedure).join(' ');
    if (info.status === 'extracted') return 'missing';
    if (/زرعة/.test(done)) return 'implant';
    if (/تاج/.test(done)) return 'crown';
    if (/عصب/.test(done)) return 'rct';
    if (/حشو/.test(done) || info.diagnosis === 'حشو قديم') return 'filling';
    if (info.diagnosis === 'تسوّس') return 'decay';
    if (info.status === 'affected' || info.diagnosis) return 'affected';
    return 'sound';
  }, [exp]);
  const inPlan = useCallback((n) => planItems.some((i) => i.tooth === n && ['draft', 'approved', 'scheduled'].includes(i.status)), [planItems]);
  const textOf = useCallback((n) => label(n, notation, primary), [notation, primary]);

  if (error && !exp) return <DentalErrorState title="مقدرناش نحمّل رسم الأسنان" onRetry={load} details={error} />;
  if (!exp || !plan) return <DentalSkeletonLoading />;

  const sideFilter = (arr) => (view === 'right' ? arr.filter((n) => [1, 4, 5, 8].includes(Math.floor(n / 10))) : view === 'left' ? arr.filter((n) => [2, 3, 6, 7].includes(Math.floor(n / 10))) : arr);
  const upper = sideFilter(primary ? PRIM_UPPER : PERM_UPPER);
  const lower = sideFilter(primary ? PRIM_LOWER : PERM_LOWER);
  const info = selected ? exp.chart?.[selected] || {} : null;
  const yearAgo = new Date(Date.now() - 365 * 864e5).toISOString().slice(0, 10);
  const toothProcs = selected ? exp.procedures.filter((p) => p.tooth === selected) : [];
  const readyItems = selected ? planItems.filter((i) => i.tooth === selected && ['approved', 'scheduled'].includes(i.status)) : [];
  const draftItems = selected ? planItems.filter((i) => i.tooth === selected && i.status === 'draft') : [];
  const toothPlan = selected ? planItems.find((i) => i.tooth === selected && ['draft', 'approved', 'scheduled'].includes(i.status)) : null;
  const affected = SURFACES.filter(([k]) => info?.surfaces?.[k] === 'affected');
  const live = planItems.filter((i) => i.status !== 'cancelled' && i.option === 'A');
  const doneCount = live.filter((i) => i.status === 'done').length;
  const open = live.filter((i) => i.status !== 'done');

  const pick = (n) => { setSelected(n); setEditing(null); setCatalog(null); setActionError(''); };
  const reset = () => { setView('front'); setSelected(null); setHistoryFor(null); setEditing(null); };
  const startEdit = () => setEditing({ status: info.status || 'sound', diagnosis: info.diagnosis || '', notes: info.notes || '', surfaces: { ...(info.surfaces || {}) } });
  const saveEdit = async () => {
    try {
      await dentalApi.saveDentalToothStatus(patientId, selected, {
        ...info, status: editing.status, diagnosis: editing.diagnosis || null, notes: editing.notes, surfaces: editing.surfaces, plan: info.plan || undefined, isInPlan: info.isInPlan,
      });
      Promise.resolve(dentalApi.logDentalAccess({ patientId, action: `تعديل سن ${selected}` })).catch(() => {});
      setEditing(null);
      await load();
    } catch (e) { setActionError(e?.message || 'تعذر الحفظ'); }
  };
  const openRecord = async () => {
    try { setCatalog((await dentalApi.listDentalProcedureCatalog())?.procedures || []); } catch (e) { setActionError(e?.message || 'تعذر تحميل الإجراءات'); }
  };
  const doPlanItem = async (item) => {
    try {
      await dentalApi.recordDentalVisit({ patientId, itemIds: [item.id], extras: [], notes: {}, rx: [] });
      await load();
    } catch (e) { setActionError(e?.message || 'تعذر تنفيذ البند'); }
  };
  const record = async (name) => {
    try {
      await dentalApi.recordDentalVisit({ patientId, itemIds: [], extras: [{ tooth: selected, procedure: name }], notes: {}, rx: [] });
      setCatalog(null);
      await load();
    } catch (e) { setActionError(e?.message || 'تعذر تسجيل الإجراء'); }
  };

  const row = (teeth, isUpper) => (
    <div className="dental-ct-row">
      {teeth.map((n) => <Tooth key={n} n={n} upper={isUpper} state={stateOf(n)} inPlan={inPlan(n)} selected={selected === n} text={label(n, notation, primary)} onPick={pick} />)}
    </div>
  );

  return (
    <div className="dental-ct" dir="rtl">
      {historyFor && (
        <aside className="dental-card dental-ct-history">
          <header><button type="button" className="dental-mac-close-btn" onClick={() => setHistoryFor(null)} aria-label="إغلاق">‹</button><div><b>سجل السن</b><small className="dental-pt-muted">سن {historyFor} — {toothName(historyFor)}</small></div></header>
          {exp.procedures.filter((p) => p.tooth === historyFor).length === 0 && <p className="dental-pt-muted">مفيش إجراءات متسجلة على السن ده.</p>}
          {exp.procedures.filter((p) => p.tooth === historyFor).map((p, i) => (
            <div key={i} className="dental-ct-hist-item"><span className="dental-badge dental-badge-waiting">{fmt(p.date)}</span><b>{p.procedure}</b><small className="dental-pt-muted">{p.doctor}</small></div>
          ))}
          <small className="dental-pt-muted"><Ico n="lock" size={16} /> السجل بيتخزن على جهاز العيادة.</small>
        </aside>
      )}

      <section className="dental-card dental-ct-chart">
        <header className="dental-ct-head">
          <div className="dental-ct-controls">
            <div className="dental-segmented-control" role="group" aria-label="نوع الأسنان">
              <button type="button" className={`dental-segment-btn ${!primary ? 'is-active' : ''}`} onClick={() => { setPrimary(false); setSelected(null); }}>أسنان دايمة</button>
              <button type="button" className={`dental-segment-btn ${primary ? 'is-active' : ''}`} onClick={() => { setPrimary(true); setSelected(null); }}>أسنان لبني</button>
            </div>
            <div className="dental-segmented-control" role="group" aria-label="طريقة العرض">
              <button type="button" className={`dental-segment-btn ${mode === '3d' && !no3d ? 'is-active' : ''}`} onClick={() => setMode('3d')} disabled={no3d} title={no3d ? 'الجهاز مش داعم ثلاثي الأبعاد' : ''}>ثلاثي الأبعاد</button>
              <button type="button" className={`dental-segment-btn ${mode === 'flat' || no3d ? 'is-active' : ''}`} onClick={() => setMode('flat')}>مبسّط</button>
            </div>
            <div className="dental-segmented-control" role="group" aria-label="الترقيم">
              <button type="button" className={`dental-segment-btn ${notation === 'fdi' ? 'is-active' : ''}`} onClick={() => setNotation('fdi')}>FDI</button>
              <button type="button" className={`dental-segment-btn ${notation === 'universal' ? 'is-active' : ''}`} onClick={() => setNotation('universal')}>Universal</button>
            </div>
            <div className="dental-segmented-control" role="tablist">
              {VIEWS.map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={view === k} className={`dental-segment-btn ${view === k ? 'is-active' : ''}`} onClick={() => setView(k)}>{l}</button>)}
            </div>
            <button type="button" className="dental-btn-secondary" onClick={reset}>↺ إعادة الضبط</button>
          </div>
          <div><h2>رسم الأسنان</h2><p className="dental-pt-muted">اضغط على أي سن تشوف تفاصيلها</p></div>
        </header>

        {mode === '3d' && !no3d ? (
          <Suspense fallback={<DentalSkeletonLoading />}>
            <DentalChart3D upper={ARCHES[primary ? 'primary' : 'permanent'][0]} lower={ARCHES[primary ? 'primary' : 'permanent'][1]}
              stateOf={stateOf} inPlan={inPlan} selected={selected} onPick={pick} textOf={textOf} view={view} primary={primary} onUnavailable={() => setNo3d(true)} />
          </Suspense>
        ) : (
          <>
            <div className="dental-ct-sides"><span>يسار المريض</span><b>الفك العلوي</b><span>يمين المريض</span></div>
            {view !== 'lower' && row(upper, true)}
            <hr className="dental-ct-mid" />
            {view !== 'upper' && row(lower, false)}
            <div className="dental-ct-sides"><span /><b>الفك السفلي</b><span /></div>
          </>
        )}

        <div className="dental-ct-legend">
          {LEGEND.map(([k, l]) => <span key={k}><i className={`dental-ct-key is-${k}`}>{GLYPH[k] || ''}</i>{l}</span>)}
        </div>

        {selected && info && (
          <div className="dental-card dental-ct-pop" role="dialog" aria-label={`سن ${selected}`}>
            <header>
              <button type="button" className="dental-mac-close-btn" onClick={() => setSelected(null)} aria-label="إغلاق"><Ico n="close" size={18} /></button>
              <div><b>سنة {selected}</b><small className="dental-pt-muted">{toothName(selected)}</small></div>
            </header>
            {actionError && <span role="alert" style={{ color: '#B91C1C', fontSize: '0.82rem' }}>{actionError}</span>}

            {editing ? (
              <>
                <div className="dental-segmented-control" role="group" aria-label="حالة السن">
                  {[['sound', 'سليم'], ['affected', 'مصاب'], ['extracted', 'مخلوع']].map(([k, l]) => <button key={k} type="button" className={`dental-segment-btn ${editing.status === k ? 'is-active' : ''}`} onClick={() => setEditing({ ...editing, status: k })}>{l}</button>)}
                </div>
                <b>التشخيص</b>
                <div className="dental-vs-chips">{DIAGNOSES.map((d) => <button key={d} type="button" className={`dental-segment-btn ${editing.diagnosis === d ? 'is-active' : ''}`} onClick={() => setEditing({ ...editing, diagnosis: editing.diagnosis === d ? '' : d, status: editing.status === 'sound' ? 'affected' : editing.status })}>{d}</button>)}</div>
                <b>الأسطح المصابة</b>
                <div className="dental-vs-chips">{SURFACES.map(([k, c, l]) => <button key={k} type="button" aria-pressed={editing.surfaces[k] === 'affected'} className={`dental-segment-btn ${editing.surfaces[k] === 'affected' ? 'is-active' : ''}`} onClick={() => setEditing({ ...editing, surfaces: { ...editing.surfaces, [k]: editing.surfaces[k] === 'affected' ? 'sound' : 'affected' } })}>{c} {l}</button>)}</div>
                <textarea className="dental-search-input" rows={2} placeholder="ملاحظة على السن…" value={editing.notes} onChange={(e) => setEditing({ ...editing, notes: e.target.value })} />
                <div className="dental-vs-pop-actions"><button type="button" className="dental-btn-secondary" onClick={() => setEditing(null)}>إلغاء</button><button type="button" className="dental-btn-primary" onClick={saveEdit}>تطبيق</button></div>
              </>
            ) : (
              <>
                <div className="dental-ct-chips">
                  {(info.diagnosis || info.status === 'affected') && <span className="dental-badge dental-badge-noshow">{info.diagnosis || 'مصاب'} <Ico n="alert" size={16} /></span>}
                  {info.status === 'extracted' && <span className="dental-badge dental-badge-upcoming">مخلوع</span>}
                  {toothPlan && <span className="dental-badge dental-badge-in">في الخطة <Ico n="doc" size={16} /></span>}
                </div>
                <b>الأسطح</b>
                <div className="dental-ct-surf">
                  <SurfaceDiagram surfaces={info.surfaces} />
                  <div>
                    {affected.map(([k, , l]) => <div key={k}><span className="dental-pt-muted">{l}</span> <span className="dental-badge dental-badge-noshow">{info.diagnosis || 'مصاب'}</span></div>)}
                    <div><span className="dental-pt-muted">{affected.length ? 'باقي الأسطح' : 'كل الأسطح'}</span> <span className="dental-badge dental-badge-done">سليم</span></div>
                  </div>
                </div>
                <b>اللي اتعمل في السنة</b>
                {toothProcs.filter((p) => p.date >= yearAgo).length === 0 && <small className="dental-pt-muted">{info.notes || 'مفيش إجراءات في آخر سنة.'}</small>}
                {toothProcs.filter((p) => p.date >= yearAgo).slice(0, 4).map((p, i) => <div key={i} className="dental-ct-did"><b>{p.procedure}</b><small className="dental-pt-muted">{fmt(p.date)} · {p.doctor}</small></div>)}
                {toothPlan && (
                  <div className="dental-ct-plan">
                    <div><small className="dental-pt-muted">في الخطة · {PLAN_STATUS[toothPlan.status]}</small><b>{toothPlan.procedure}</b></div>
                    <b>{money(toothPlan.net)}</b>
                  </div>
                )}
                {catalog ? (
                  <select className="dental-search-input" autoFocus defaultValue="" onChange={(e) => e.target.value && record(e.target.value)}>
                    <option value="">اختار الإجراء اللي اتعمل</option>
                    {catalog.map((c) => <option key={c.id} value={c.name}>{c.name} — {money(c.price)}</option>)}
                  </select>
                ) : (
                  <div className="dental-ct-pop-actions">
                    <button type="button" className="dental-btn-open-file" onClick={() => setHistoryFor(selected)}>كل تاريخ السنة</button>
                    <button type="button" className="dental-btn-secondary" onClick={startEdit}>عدّل الحالة</button>
                    <button type="button" className="dental-btn-secondary" onClick={openRecord}>إجراء إضافي</button>
                  </div>
                )}
                {!catalog && readyItems.map((it) => (
                  <button key={it.id} type="button" className="dental-btn-primary" onClick={() => doPlanItem(it)}><Ico n="check" size={16} /> نفّذ بند الخطة: {it.procedure} ({money(it.net)})</button>
                ))}
                {!catalog && readyItems.length === 0 && draftItems.length > 0 && (
                  <button type="button" className="dental-btn-open-file" onClick={() => onOpenTab?.('plan')}>البند لسه مخطط — اعتمد الخطة الأول</button>
                )}
                {catalog && <small className="dental-pt-muted">«إجراء إضافي» بيتسجل برّه الخطة وبيتفوتر على طول.</small>}
              </>
            )}
          </div>
        )}
      </section>

      <aside className="dental-card dental-ct-summary">
        <h3>ملخص</h3>
        <div><small className="dental-pt-muted">آخر زيارة</small><b>{fmt(exp.stats.last)}</b></div>
        <div><small className="dental-pt-muted">الميعاد الجاي</small>{nextAppointment ? <><b>{nextAppointment.date} · {nextAppointment.time}</b><small className="dental-pt-muted">{[nextAppointment.chair, nextAppointment.doctor].filter(Boolean).join(' · ')}</small></> : <b>مفيش ميعاد</b>}</div>
        <div><small className="dental-pt-muted">الرصيد المستحق</small><b className="dental-ct-balance">{money(exp.billing.totals.balance)}</b></div>
        <div>
          <small className="dental-pt-muted">خطة العلاج النشطة</small>
          <b>{plan.title || (live.length ? 'خطة العلاج' : 'مفيش خطة نشطة')}</b>
          {live.length > 0 && (
            <>
              <div className="dental-ct-bar" role="progressbar" aria-valuenow={doneCount} aria-valuemax={live.length}><i style={{ width: `${(doneCount / live.length) * 100}%` }} /></div>
              <small>{doneCount} من {live.length} بنود اتنفّذت</small>
              {open.slice(0, 3).map((i) => <div key={i.id} className="dental-ct-sum-item"><span className="dental-badge dental-badge-in">{i.tooth || '—'}</span>{i.procedure}</div>)}
            </>
          )}
          <button type="button" className="dental-btn-open-file" onClick={() => onOpenTab?.('plan')}>افتح الخطة</button>
        </div>
      </aside>
    </div>
  );
}
