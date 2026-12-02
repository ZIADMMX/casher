import { useCallback, useEffect, useMemo, useState } from 'react';
import * as legalApi from '../../api/legal.js';
import { legalConfirm, legalError, legalToast } from './legalFeedback.jsx';
import '../../styles/legalCourtCalendar.css';

const DAY_NAMES = ['السبت', 'الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة'];

const pad = (v) => String(v).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
// الأسبوع المصري بيبدأ السبت (getDay: السبت = 6)
const weekStart = (d) => addDays(d, -((d.getDay() + 1) % 7));

// لون ثابت لكل محكمة من اسمها
function courtHue(name) {
  let h = 0;
  for (const ch of String(name || '')) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return h;
}

const clock = (value) => String(value).replace(' ', 'T').slice(11, 16);

export default function LegalCourtCalendar({ onOpenCase, onChanged }) {
  const [mode, setMode] = useState('month');
  const [anchor, setAnchor] = useState(() => new Date());
  const [sessions, setSessions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [dragId, setDragId] = useState(null);

  const days = useMemo(() => {
    if (mode === 'week') {
      const start = weekStart(anchor);
      return Array.from({ length: 7 }, (_, i) => addDays(start, i));
    }
    const first = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
    const start = weekStart(first);
    const last = new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0);
    const count = Math.ceil(((last - start) / 86400000 + 1) / 7) * 7;
    return Array.from({ length: count }, (_, i) => addDays(start, i));
  }, [mode, anchor]);

  const from = ymd(days[0]);
  const to = ymd(days[days.length - 1]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const rows = await legalApi.getAllUpcomingCourtSessions({ startDate: from, endDate: to, status: 'all' });
      setSessions(Array.isArray(rows) ? rows : []);
    } catch (error) {
      legalError(error instanceof Error ? error.message : 'تعذر تحميل التقويم');
    } finally {
      setLoading(false);
    }
  }, [from, to]);

  useEffect(() => { load(); }, [load]);

  const byDay = useMemo(() => {
    const map = {};
    for (const s of sessions) (map[String(s.session_date).slice(0, 10)] ||= []).push(s);
    return map;
  }, [sessions]);

  // تعارض = نفس المحامي في نفس اليوم والوقت (جلستين أو أكتر)
  const conflictKey = (s) => (s.assigned_lawyer_id ? `${s.assigned_lawyer_id}|${String(s.session_date).replace(' ', 'T').slice(0, 16)}` : null);
  const conflictCounts = useMemo(() => {
    const counts = {};
    for (const s of sessions) {
      if (s.status === 'cancelled') continue;
      const key = conflictKey(s);
      if (key) counts[key] = (counts[key] || 0) + 1;
    }
    return counts;
  }, [sessions]);

  const step = (dir) => setAnchor((d) => (mode === 'week' ? addDays(d, 7 * dir) : new Date(d.getFullYear(), d.getMonth() + dir, 1)));

  async function drop(day) {
    const session = sessions.find((s) => s.id === dragId);
    setDragId(null);
    if (!session || String(session.session_date).slice(0, 10) === day) return;
    const next = `${day}${String(session.session_date).slice(10)}`;
    const clash = session.assigned_lawyer_id && sessions.some((s) => s.id !== session.id && s.status !== 'cancelled'
      && s.assigned_lawyer_id === session.assigned_lawyer_id
      && String(s.session_date).replace(' ', 'T').slice(0, 16) === next.replace(' ', 'T').slice(0, 16));
    if (clash && !(await legalConfirm({
      title: 'تعارض في المواعيد',
      message: `${session.assigned_lawyer_name || 'المحامي'} عنده جلسة تانية في نفس الوقت. تنقل الجلسة برضه؟`,
      confirmLabel: 'نقل رغم التعارض',
      danger: true,
    }))) return;
    try {
      await legalApi.updateCourtSession(session.id, { session_date: next });
      legalToast('تم نقل الجلسة', 'success');
      onChanged?.();
      load();
    } catch (error) {
      legalError(error instanceof Error ? error.message : 'تعذر نقل الجلسة');
    }
  }

  const todayKey = ymd(new Date());
  const title = mode === 'week'
    ? `${days[0].toLocaleDateString('ar-EG', { day: 'numeric', month: 'long' })} – ${days[6].toLocaleDateString('ar-EG', { day: 'numeric', month: 'long', year: 'numeric' })}`
    : anchor.toLocaleDateString('ar-EG', { month: 'long', year: 'numeric' });

  const courts = [...new Set(sessions.map((s) => s.court_name).filter(Boolean))];

  return (
    <section className="lcc" aria-busy={loading}>
      <header className="lcc-head">
        <div className="lcc-nav">
          <button type="button" onClick={() => step(-1)} aria-label="السابق">›</button>
          <button type="button" onClick={() => setAnchor(new Date())}>اليوم</button>
          <button type="button" onClick={() => step(1)} aria-label="التالي">‹</button>
          <strong>{title}</strong>
        </div>
        <div className="lcc-modes" role="tablist" aria-label="نوع العرض">
          {[['week', 'أسبوعي'], ['month', 'شهري']].map(([value, label]) => (
            <button key={value} type="button" role="tab" aria-selected={mode === value}
              className={mode === value ? 'is-active' : ''} onClick={() => setMode(value)}>{label}</button>
          ))}
        </div>
      </header>

      {courts.length > 0 && (
        <div className="lcc-legend">
          {courts.map((court) => (
            <span key={court}><i style={{ background: `hsl(${courtHue(court)} 65% 45%)` }} />{court}</span>
          ))}
        </div>
      )}

      <div className={`lcc-grid lcc-grid--${mode}`}>
        {DAY_NAMES.map((name) => <div key={name} className="lcc-dow">{name}</div>)}
        {days.map((day) => {
          const key = ymd(day);
          const items = byDay[key] || [];
          const outside = mode === 'month' && day.getMonth() !== anchor.getMonth();
          return (
            <div
              key={key}
              className={`lcc-day${key === todayKey ? ' is-today' : ''}${outside ? ' is-outside' : ''}${dragId ? ' is-target' : ''}`}
              onDragOver={(e) => { if (dragId) e.preventDefault(); }}
              onDrop={(e) => { e.preventDefault(); drop(key); }}
            >
              <span className="lcc-num">{day.getDate().toLocaleString('ar-EG')}</span>
              {items.map((s) => {
                const key2 = conflictKey(s);
                const clash = key2 && s.status !== 'cancelled' && conflictCounts[key2] > 1;
                const movable = s.status === 'scheduled';
                return (
                  <button
                    key={s.id}
                    type="button"
                    draggable={movable}
                    className={`lcc-chip${clash ? ' is-clash' : ''}${movable ? '' : ' is-fixed'}`}
                    style={{ '--court': `hsl(${courtHue(s.court_name)} 65% 45%)` }}
                    title={`${s.court_name || ''} · ${s.client_name || ''}${clash ? ' — تعارض: نفس المحامي في نفس الوقت' : ''}`}
                    onDragStart={() => setDragId(s.id)}
                    onDragEnd={() => setDragId(null)}
                    onClick={() => onOpenCase?.(s.case_id)}
                  >
                    {clash && <b aria-label="تعارض">⚠</b>}
                    <span>{clock(s.session_date)}</span> {s.case_number}
                  </button>
                );
              })}
            </div>
          );
        })}
      </div>
      <p className="lcc-hint">اسحب أي جلسة «مجدولة» لليوم الجديد لتغيير موعدها. ⚠ يعني المحامي عنده جلستين في نفس الوقت.</p>
    </section>
  );
}
