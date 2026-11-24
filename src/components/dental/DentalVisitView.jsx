import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  endDentalVisit, getDentalMedicalHistory, getDentalTeethChart, listDentalVisitPlan, logDentalAccess,
  saveDentalToothStatus, saveDentalVisitNotes, setDentalPlanItemDone, startDentalVisit,
} from '../../api/dental.js';
import Ico from './DentalIcons.jsx';

/** شاشة الزيارة: ملاحظات (شكوى/فحص/تشخيص/خطة) بحفظ تلقائي، رسم الأسنان بتشخيص كل سن، وخطة النهارده. */

const UPPER = [18, 17, 16, 15, 14, 13, 12, 11, 21, 22, 23, 24, 25, 26, 27, 28];
const LOWER = [48, 47, 46, 45, 44, 43, 42, 41, 31, 32, 33, 34, 35, 36, 37, 38];
const PRIM_UPPER = [55, 54, 53, 52, 51, 61, 62, 63, 64, 65];
const PRIM_LOWER = [85, 84, 83, 82, 81, 71, 72, 73, 74, 75];
const VIEWS = [['front', 'أمامي'], ['upper', 'علوي'], ['lower', 'سفلي'], ['right', 'يمين'], ['left', 'شمال']];
const DIAGNOSES = ['تسوّس', 'حشو قديم', 'كسر', 'تآكل', 'حساسية', 'خرّاج'];
const SURFACES = [['mesial', 'M', 'إنسي'], ['distal', 'D', 'وحشي'], ['occlusal', 'O', 'إطباقي'], ['buccal', 'B', 'شدقي'], ['lingual', 'L', 'حنكي/لساني']];
const FIELDS = [['complaint', 'الشكوى'], ['exam', 'الفحص'], ['diagnosis', 'التشخيص'], ['plan', 'الخطة']];
const PHRASES = {
  complaint: ['ألم عند الأكل', 'ألم بيزيد بالليل', 'حساسية للبرد والسخن', 'نزيف في اللثة', 'تورم في الوجه', 'كشف دوري'],
  exam: ['تسوس عميق', 'ألم عند الجس', 'ألم عند الإطباق', 'لثة ملتهبة', 'جير متراكم', 'حشو قديم متآكل'],
  diagnosis: ['التهاب لب غير رجعي', 'التهاب لب رجعي', 'خراج حول الذروة', 'التهاب لثة', 'تسوس سطحي'],
  plan: ['علاج عصب النهارده', 'حشو كومبوزيت', 'تنظيف وتلميع', 'تركيب تاج بعد العصب', 'متابعة بعد أسبوع'],
};
const NAMES = ['', 'ثنية مركزية', 'ثنية جانبية', 'ناب', 'ضاحك أول', 'ضاحك ثاني', 'ضرس أول', 'ضرس ثاني', 'ضرس عقل'];

function toothName(n) {
  const q = Math.floor(n / 10);
  const idx = n % 10;
  const name = q >= 5 && idx >= 4 ? `ضرس لبني ${idx === 4 ? "أول" : "ثاني"}` : NAMES[idx];
  return `${name} ${[1, 2, 5, 6].includes(q) ? "علوي" : "سفلي"} ${[1, 4, 5, 8].includes(q) ? "أيمن" : "أيسر"}`;
}
const minutesSince = (ts) => Math.max(Math.round((Date.now() - new Date(`${String(ts).replace(' ', 'T')}Z`)) / 60000), 0);

function Arch({ teeth, lower, gap, chart, plan, selected, onPick, scale }) {
  return teeth.map((n, i) => {
    const t = teeth.length === 1 ? 0.5 : i / (teeth.length - 1);
    const curve = 1 - (2 * t - 1) ** 2;
    const info = chart[n] || {};
    const doneToday = plan.some((p) => p.tooth === n && p.status === 'done');
    const pending = plan.some((p) => p.tooth === n && p.status !== 'done');
    const cls = [
      'dental-vs-tooth',
      lower ? 'is-lower' : 'is-upper',
      info.status === 'extracted' ? 'is-extracted' : '',
      info.diagnosis || info.status === 'affected' ? 'is-affected' : '',
      pending ? 'is-plan' : '',
      doneToday ? 'is-done' : '',
      selected === n ? 'is-selected' : '',
    ].join(' ');
    return (
      <button key={n} type="button" className={cls} aria-label={`سن ${n}`}
        style={{ left: `${3 + t * 94}%`, top: lower ? `calc(52% + ${gap}px - ${curve * 26 * scale}px)` : `calc(18% + ${curve * 26 * scale}px)`, width: `${4.4 * scale}%` }}
        onClick={() => onPick(n)}>
        {n}
      </button>
    );
  });
}

export default function DentalVisitView({ patientId, patientName, age, onClose }) {
  const [visit, setVisit] = useState(null);
  const [notes, setNotes] = useState({ complaint: '', exam: '', diagnosis: '', plan: '' });
  const [saveState, setSaveState] = useState('saved');
  const [focusField, setFocusField] = useState('complaint');
  const [showPhrases, setShowPhrases] = useState(false);
  const [chart, setChart] = useState({});
  const [plan, setPlan] = useState([]);
  const [alerts, setAlerts] = useState([]);
  const [selected, setSelected] = useState(null);
  const [draft, setDraft] = useState(null);
  const [view, setView] = useState('front');
  const [gap, setGap] = useState(36);
  const [primary, setPrimary] = useState(false);
  const [minutes, setMinutes] = useState(0);
  const [error, setError] = useState('');
  const dirty = useRef(false);

  const loadChart = useCallback(async () => {
    const [c, p] = await Promise.all([getDentalTeethChart(patientId), listDentalVisitPlan(patientId)]);
    setChart(c || {});
    setPlan(p || []);
  }, [patientId]);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const v = await startDentalVisit(patientId);
        if (!alive) return;
        setVisit(v);
        setNotes({ complaint: v.complaint, exam: v.exam, diagnosis: v.diagnosis, plan: v.plan });
        setMinutes(minutesSince(v.startedAt));
        await loadChart();
        const h = await getDentalMedicalHistory(patientId);
        const list = (h?.allergies || []).map((a) => ({ label: `حساسية ${a}`, bad: true }));
        const chronic = { diabetes: 'سكر', bloodPressure: 'ضغط', heart: 'قلب', bloodThinning: 'سيولة' };
        for (const [k, label] of Object.entries(chronic)) if (h?.chronicDiseases?.[k]) list.push({ label, bad: false });
        if (alive) setAlerts(list);
      } catch (e) { if (alive) setError(e?.message || 'تعذر فتح الزيارة'); }
    })();
    return () => { alive = false; };
  }, [patientId, loadChart]);

  useEffect(() => {
    if (!visit) return undefined;
    const t = setInterval(() => setMinutes(minutesSince(visit.startedAt)), 30_000);
    return () => clearInterval(t);
  }, [visit]);

  // debounced autosave
  useEffect(() => {
    if (!visit || !dirty.current) return undefined;
    setSaveState('saving');
    const t = setTimeout(async () => {
      try { await saveDentalVisitNotes(visit.id, notes); dirty.current = false; setSaveState('saved'); } catch (e) { setError(e?.message || 'تعذر الحفظ'); setSaveState('error'); }
    }, 700);
    return () => clearTimeout(t);
  }, [notes, visit]);

  const setNote = (field, value) => { dirty.current = true; setNotes((n) => ({ ...n, [field]: value })); };
  const addPhrase = (p) => setNote(focusField, notes[focusField] ? `${notes[focusField]}، ${p}` : p);

  const pick = (n) => {
    const info = chart[n] || {};
    setSelected(n);
    setDraft({
      status: info.status || 'sound', diagnosis: info.diagnosis || '', notes: info.notes || '',
      surfaces: info.surfaces || {},
    });
  };
  const applyTooth = async () => {
    try {
      const info = chart[selected] || {};
      const payload = {
        ...info, status: draft.status, diagnosis: draft.diagnosis || null, notes: draft.notes, surfaces: draft.surfaces,
        plan: info.plan || undefined, isInPlan: info.isInPlan,
      };
      await saveDentalToothStatus(patientId, selected, payload);
      Promise.resolve(logDentalAccess({ patientId, action: `تعديل سن ${selected}` })).catch(() => {});
      setSelected(null);
      await loadChart();
    } catch (e) { setError(e?.message || 'تعذر حفظ السن'); }
  };
  const togglePlan = async (item) => {
    try { await setDentalPlanItemDone({ itemId: item.id, done: item.status !== 'done' }); await loadChart(); } catch (e) { setError(e?.message || 'تعذر تحديث الخطة'); }
  };
  const finish = async () => {
    try {
      if (dirty.current) await saveDentalVisitNotes(visit.id, notes);
      await endDentalVisit(visit.id);
      onClose(true);
    } catch (e) { setError(e?.message || 'تعذر إنهاء الزيارة'); }
  };

  const showUpper = view !== 'lower';
  const showLower = view !== 'upper';
  const filterSide = (arr) => (view === 'right' ? arr.filter((n) => [1, 4, 5, 8].includes(Math.floor(n / 10))) : view === 'left' ? arr.filter((n) => [2, 3, 6, 7].includes(Math.floor(n / 10))) : arr);
  const scale = view === 'upper' || view === 'lower' ? 1.25 : 1;
  const done = plan.filter((p) => p.status === 'done').length;
  const labelWithSaved = useMemo(() => ({ saved: 'بيتحفظ تلقائي', saving: 'بيتحفظ…', error: 'فشل الحفظ' }[saveState]), [saveState]);

  return (
    <div className="dental-vs" dir="rtl" role="dialog" aria-label="الزيارة">
      <header className="dental-vs-head">
        <span className="dental-pt-avatar">{patientName.trim()[0]}</span>
        <h2>{patientName}</h2>
        {age != null && <span className="dental-pt-muted">{age} سنة</span>}
        {alerts.map((a) => <span key={a.label} className={`dental-badge ${a.bad ? 'dental-badge-noshow' : 'dental-badge-waiting'}`}><Ico n="alert" size={16} /> {a.label}</span>)}
        <span className="dental-vs-grow" />
        <span className="dental-vs-timer"><Ico n="clock" size={18} /> مدة الزيارة {minutes} دقيقة</span>
        <button type="button" className="dental-btn-secondary" onClick={() => onClose(false)}>رجوع</button>
        <button type="button" className="dental-btn-primary" onClick={finish} disabled={!visit}><Ico n="door" size={17} /> إنهاء الزيارة</button>
      </header>
      {error && <div role="alert" className="dental-card" style={{ padding: 10, color: '#B91C1C' }}>{error}</div>}

      <div className="dental-vs-body">
        <aside className="dental-card dental-vs-notes">
          <header>
            <h3>ملاحظات الزيارة</h3>
            <button type="button" className="dental-btn-secondary" aria-expanded={showPhrases} onClick={() => setShowPhrases((v) => !v)}><Ico n="sparkle" size={16} /> عبارات سريعة</button>
          </header>
          {showPhrases && (
            <div className="dental-vs-chips">
              {PHRASES[focusField].map((p) => <button key={p} type="button" className="dental-segment-btn" onClick={() => addPhrase(p)}>{p}</button>)}
            </div>
          )}
          {FIELDS.map(([key, label]) => (
            <label key={key} className="dental-pt-label">
              <span className="dental-vs-field-label"><i className={focusField === key ? 'is-on' : ''} />{label}</span>
              <textarea className="dental-search-input" rows={3} value={notes[key]} onFocus={() => setFocusField(key)} onChange={(e) => setNote(key, e.target.value)} />
            </label>
          ))}
          <small className="dental-vs-saved" aria-live="polite">{saveState === 'saved' && <Ico n="check" size={14} strokeWidth={2.4} />} {labelWithSaved}</small>
        </aside>
        <section className="dental-card dental-vs-chart">
          <div className="dental-vs-toolbar">
            <div className="dental-segmented-control" role="tablist">
              {VIEWS.map(([k, label]) => <button key={k} type="button" role="tab" aria-selected={view === k} className={`dental-segment-btn ${view === k ? 'is-active' : ''}`} onClick={() => setView(k)}>{label}</button>)}
            </div>
            <div className="dental-segmented-control" role="group" aria-label="نوع الأسنان">
              <button type="button" className={`dental-segment-btn ${!primary ? 'is-active' : ''}`} onClick={() => { setPrimary(false); setSelected(null); }}>دايمة</button>
              <button type="button" className={`dental-segment-btn ${primary ? 'is-active' : ''}`} onClick={() => { setPrimary(true); setSelected(null); }}>لبنية</button>
            </div>
            <label className="dental-vs-gap"><Ico n="sliders" size={17} /> فتح الفك<input type="range" min="0" max="80" value={gap} onChange={(e) => setGap(Number(e.target.value))} /></label>
            <button type="button" className="dental-btn-secondary" onClick={() => { setView('front'); setGap(36); setSelected(null); }}><Ico n="reset" size={16} /> إعادة الضبط</button>
          </div>

          <div className="dental-vs-stage">
            {showUpper && <Arch teeth={filterSide(primary ? PRIM_UPPER : UPPER)} gap={gap} chart={chart} plan={plan} selected={selected} onPick={pick} scale={scale} />}
            {showLower && <Arch teeth={filterSide(primary ? PRIM_LOWER : LOWER)} lower gap={gap} chart={chart} plan={plan} selected={selected} onPick={pick} scale={scale} />}
          </div>

          {selected && draft && (
            <div className="dental-card dental-vs-pop" role="dialog" aria-label={`سن ${selected}`}>
              <div className="dental-vs-pop-head">
                <button type="button" className="dental-mac-close-btn" onClick={() => setSelected(null)} aria-label="إغلاق"><Ico n="close" size={18} /></button>
                <div><b>سن {selected}</b><span className="dental-pt-muted">{toothName(selected)}</span></div>
                <span className="dental-badge dental-badge-in">{selected}</span>
              </div>
              <div className="dental-segmented-control" role="group" aria-label="حالة السن">
                {[['sound', 'سليم'], ['affected', 'مصاب'], ['extracted', 'مخلوع']].map(([k, label]) => (
                  <button key={k} type="button" className={`dental-segment-btn ${draft.status === k ? 'is-active' : ''}`} onClick={() => setDraft({ ...draft, status: k })}>{label}</button>
                ))}
              </div>
              <b>التشخيص الدقيق</b>
              <div className="dental-vs-chips">
                {DIAGNOSES.map((d) => <button key={d} type="button" className={`dental-segment-btn ${draft.diagnosis === d ? 'is-active' : ''}`} onClick={() => setDraft({ ...draft, diagnosis: draft.diagnosis === d ? '' : d, status: draft.status === 'sound' ? 'affected' : draft.status })}>{d}</button>)}
              </div>
              <b>الأسطح المصابة</b>
              <div className="dental-vs-chips">
                {SURFACES.map(([k, letter, label]) => (
                  <button key={k} type="button" aria-pressed={draft.surfaces[k] === 'affected'} className={`dental-segment-btn ${draft.surfaces[k] === 'affected' ? 'is-active' : ''}`}
                    onClick={() => setDraft({ ...draft, surfaces: { ...draft.surfaces, [k]: draft.surfaces[k] === 'affected' ? 'sound' : 'affected' } })}>{letter} {label}</button>
                ))}
              </div>
              <textarea className="dental-search-input" rows={2} placeholder="ملاحظة على السن…" value={draft.notes} onChange={(e) => setDraft({ ...draft, notes: e.target.value })} />
              <div className="dental-vs-pop-actions">
                <button type="button" className="dental-btn-secondary" onClick={() => setSelected(null)}>إلغاء</button>
                <button type="button" className="dental-btn-primary" onClick={applyTooth}>تطبيق</button>
              </div>
              <small className="dental-pt-muted"><Ico n="lock" size={16} /> كل تعديل بيتسجّل في سجل الاطلاع ولا يتمسح.</small>
            </div>
          )}

          <div className="dental-vs-plan">
            <div><b>خطة النهارده</b><small className="dental-pt-muted">{done} من {plan.length}</small></div>
            {plan.length === 0 && <span className="dental-pt-muted">مفيش بنود في الخطة. ضيف من ملف المريض.</span>}
            {plan.map((p) => (
              <button key={p.id} type="button" className={`dental-vs-plan-item ${p.status === 'done' ? 'is-done' : ''}`} onClick={() => togglePlan(p)} aria-pressed={p.status === 'done'}>
                <span className="dental-vs-check">{p.status === 'done' ? <Ico n="check" size={14} /> : null}</span>
                <span><b>{p.procedure}</b><small>{p.status === 'done' ? 'اتنفّذ' : 'مستني'}</small></span>
                <span className="dental-badge dental-badge-in">{p.tooth}</span>
              </button>
            ))}
          </div>
        </section>

      </div>
    </div>
  );
}
