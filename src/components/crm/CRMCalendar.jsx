import { useCallback, useEffect, useState } from 'react';
import * as crmApi from '../../api/crm.js';
import CRMHeader from './CRMHeader.jsx';
import CRMActivityModal from './CRMActivityModal.jsx';
import { CalendarIcon, CallIcon, CheckIcon, ChevronSideIcon, MailIcon, PencilIcon, PlusIcon, UsersIcon } from '../icons/PosIcons.jsx';
import { num } from './crmFormat.js';
import '../../styles/crm-overview.css';
import '../../styles/crm-calendar.css';

const pad = (n) => String(n).padStart(2, '0');
const key = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const addDays = (date, days) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
// Weeks start on Saturday, as the business week does here.
const weekStart = (date) => addDays(date, -((date.getDay() + 1) % 7));
const dayOf = (value) => new Date(`${value}T00:00:00`);

/** The first and last day the backend should lay out for the chosen view. */
export function rangeFor(view, anchor) {
  if (view === 'week') {
    const from = weekStart(anchor);
    return { from: key(from), to: key(addDays(from, 6)) };
  }
  const from = weekStart(new Date(anchor.getFullYear(), anchor.getMonth(), 1));
  return { from: key(from), to: key(addDays(from, 41)) };
}

const KINDS = {
  call: { label: 'مكالمة', Icon: CallIcon },
  meeting: { label: 'اجتماع', Icon: UsersIcon },
  task: { label: 'مهمة', Icon: PencilIcon },
  email: { label: 'بريد', Icon: MailIcon },
};
const kindOf = (item) => KINDS[item.activity_type] ? item.activity_type : 'task';
const timeText = (item) => new Date(item.due_at).toLocaleTimeString('ar-EG', { hour: 'numeric', minute: '2-digit' });

function CompleteButton({ item, onComplete }) {
  const done = item.status === 'completed';
  return (
    <button
      type="button"
      className={`crm-cal-check ${done ? 'is-on' : ''}`}
      aria-label={done ? `${item.title} تم` : `إكمال ${item.title}`}
      disabled={done}
      onClick={() => onComplete(item.id)}
    >
      {done && <CheckIcon size={14} />}
    </button>
  );
}

function WeekColumn({ day, today, onComplete, onAdd }) {
  const date = dayOf(day.date);
  const isToday = day.date === today;
  return (
    <section
      className={`crm-ov-card crm-cal-col ${isToday ? 'is-today' : ''}`}
      data-testid={`day-${day.date}`}
      aria-label={date.toLocaleDateString('ar-EG', { weekday: 'long', day: 'numeric', month: 'long' })}
    >
      <header className="crm-cal-colhead">
        <span className="crm-cal-colday">
          <span className="crm-cal-num">{num(date.getDate())}</span>
          {date.toLocaleDateString('ar-EG', { weekday: 'long' })}
        </span>
        {day.overdue > 0 && <span className="crm-cal-late" title="أنشطة متأخرة">{num(day.overdue)} متأخرة</span>}
      </header>
      <div className="crm-cal-items">
        {day.items.map((item) => {
          const kind = kindOf(item);
          return (
            <article key={item.id} className={`crm-cal-event crm-cal-kind--${kind} ${item.status === 'completed' ? 'is-done' : ''}`}>
              <div className="crm-cal-event-top">
                <span className="crm-cal-time">{timeText(item)}</span>
                <span>{KINDS[kind].label}</span>
              </div>
              <strong className="crm-cal-event-title">{item.title}</strong>
              {item.record_name && <span className="crm-cal-event-record">{item.record_name}</span>}
              {item.status === 'open' && <CompleteButton item={item} onComplete={onComplete} />}
            </article>
          );
        })}
        {day.items.length === 0 && (
          <button type="button" className="crm-cal-empty-day" aria-label={`إضافة نشاط ${day.date}`} onClick={() => onAdd(day.date)}>
            <PlusIcon size={16} />
            لا يوجد نشاط
          </button>
        )}
      </div>
    </section>
  );
}

function MonthView({ calendar, anchor, selected, onSelect, onComplete, onAdd }) {
  const month = anchor.getMonth();
  const chosen = calendar.days.find((day) => day.date === selected) || calendar.days.find((day) => day.date === calendar.today) || calendar.days[0];
  const chosenDate = dayOf(chosen.date);
  const done = chosen.items.filter((item) => item.status === 'completed').length;
  return (
    <div className="crm-cal-monthwrap">
      <div className="crm-ov-card crm-cal-month">
        <div className="crm-cal-weekdays">
          {calendar.days.slice(0, 7).map((day) => (
            <span key={day.date}>{dayOf(day.date).toLocaleDateString('ar-EG', { weekday: 'long' })}</span>
          ))}
        </div>
        <div className="crm-cal-grid">
          {calendar.days.map((day) => {
            const date = dayOf(day.date);
            const shown = day.items.slice(0, 2);
            const more = day.items.length - shown.length;
            return (
              <button
                key={day.date}
                type="button"
                data-testid={`day-${day.date}`}
                aria-label={date.toLocaleDateString('ar-EG', { weekday: 'long', day: 'numeric', month: 'long' })}
                className={`crm-cal-cell ${date.getMonth() !== month ? 'is-outside' : ''} ${day.date === calendar.today ? 'is-today' : ''} ${day.date === chosen.date ? 'is-selected' : ''}`}
                onClick={() => onSelect(day.date)}
              >
                <span className="crm-cal-cell-head">
                  <span className="crm-cal-num">{num(date.getDate())}</span>
                  {day.overdue > 0 && <span className="crm-cal-late" title="أنشطة متأخرة">{num(day.overdue)}</span>}
                </span>
                {shown.map((item) => (
                  <span key={item.id} className={`crm-cal-chip crm-cal-kind--${kindOf(item)}`}><i />{item.title}</span>
                ))}
                {more > 0 && <span className="crm-cal-more">+{num(more)} أخرى</span>}
              </button>
            );
          })}
        </div>
      </div>

      <aside className="crm-ov-card crm-cal-side" aria-label="تفاصيل اليوم المحدد">
        <header className="crm-cal-side-head">
          {chosen.date === calendar.today && <small>النهاردة</small>}
          <strong>{chosenDate.toLocaleDateString('ar-EG', { weekday: 'long', day: 'numeric', month: 'long' })}</strong>
          <span>{num(chosen.items.length)} أنشطة · {num(done)} تم</span>
        </header>
        <div className="crm-cal-side-body">
          {chosen.items.map((item) => {
            const kind = kindOf(item);
            return (
              <article key={item.id} className={`crm-cal-agenda crm-cal-kind--${kind} ${item.status === 'completed' ? 'is-done' : ''}`}>
                <CompleteButton item={item} onComplete={onComplete} />
                <div className="crm-cal-agenda-body">
                  <span className="crm-cal-event-top"><span className="crm-cal-time">{timeText(item)}</span><span>{KINDS[kind].label}</span></span>
                  <strong className="crm-cal-event-title">{item.title}</strong>
                  {item.record_name && <span className="crm-cal-event-record">{item.record_name}</span>}
                </div>
              </article>
            );
          })}
          <button type="button" className="crm-cal-empty-day" onClick={() => onAdd(chosen.date)}>
            <PlusIcon size={16} />
            إضافة نشاط لليوم ده
          </button>
        </div>
      </aside>
    </div>
  );
}

function CRMCalendar({ crmTabs = null }) {
  const [view, setView] = useState('week');
  const [anchor, setAnchor] = useState(() => new Date());
  const [selected, setSelected] = useState(null);
  const [calendar, setCalendar] = useState(null);
  const [error, setError] = useState('');
  const [adding, setAdding] = useState(null); // 'YYYY-MM-DD' while the new-activity dialog is open

  const load = useCallback(async () => {
    setError('');
    try {
      const { from, to } = rangeFor(view, anchor);
      setCalendar(await crmApi.getCRMCalendar(from, to));
    } catch (err) {
      setError(err.message || 'تعذر تحميل التقويم');
    }
  }, [view, anchor]);

  useEffect(() => { load(); }, [load]);

  const step = (direction) => setAnchor(view === 'week'
    ? addDays(anchor, 7 * direction)
    : new Date(anchor.getFullYear(), anchor.getMonth() + direction, 1));

  const complete = async (id) => {
    try {
      await crmApi.completeCRMActivity(id);
      await load();
    } catch (err) {
      setError(err.message || 'تعذر إكمال النشاط');
    }
  };

  const title = view === 'week' && calendar
    ? `${dayOf(calendar.days[0].date).toLocaleDateString('ar-EG', { day: 'numeric', month: 'long' })} – ${dayOf(calendar.days[6].date).toLocaleDateString('ar-EG', { day: 'numeric', month: 'long', year: 'numeric' })}`
    : anchor.toLocaleDateString('ar-EG', { month: 'long', year: 'numeric' });
  const summary = calendar?.summary;

  return (
    <div className="crm-ds crm-cal">
      <CRMHeader icon={CalendarIcon} title="تقويم المتابعات" subtitle="مكالماتك ومواعيدك على أسبوع أو شهر كامل — اضغط على يوم عشان تشوف أو تضيف نشاط.">
        <button type="button" className="crm-ov-btn crm-ov-btn--primary" onClick={() => setAdding(calendar?.today || key(new Date()))}>
          <PlusIcon size={18} />
          نشاط جديد
        </button>
      </CRMHeader>
      {crmTabs}

      <div className="crm-ov-card crm-cal-bar">
        <div className="crm-cal-nav">
          <button type="button" className="crm-cal-iconbtn crm-cal-iconbtn--prev" onClick={() => step(-1)} aria-label={view === 'week' ? 'الأسبوع السابق' : 'الشهر السابق'}><ChevronSideIcon size={18} /></button>
          <button type="button" className="crm-cal-iconbtn" onClick={() => step(1)} aria-label={view === 'week' ? 'الأسبوع التالي' : 'الشهر التالي'}><ChevronSideIcon size={18} /></button>
          <strong className="crm-cal-title">{title}</strong>
          <button type="button" className="crm-ov-btn crm-ov-btn--sm" onClick={() => { setAnchor(new Date()); setSelected(null); }}>النهاردة</button>
        </div>

        {summary && (
          <div className="crm-cal-stats" aria-label="ملخص الفترة">
            <span className="crm-cal-stat crm-cal-stat--overdue">{num(summary.overdue)} متأخرة</span>
            <span className="crm-cal-stat crm-cal-stat--today">{num(summary.today)} النهاردة</span>
            <span className="crm-cal-stat crm-cal-stat--done">{num(summary.completed)} تمت</span>
          </div>
        )}

        <div className="crm-cal-seg" role="group" aria-label="طريقة العرض">
          <button type="button" aria-pressed={view === 'week'} onClick={() => setView('week')}>أسبوعي</button>
          <button type="button" aria-pressed={view === 'month'} onClick={() => setView('month')}>شهري</button>
        </div>
      </div>

      <div className="crm-cal-legend" aria-label="أنواع الأنشطة">
        {Object.entries(KINDS).map(([id, { label }]) => (
          <span key={id} className={`crm-cal-kind--${id}`}><i />{label}</span>
        ))}
      </div>

      {error && <div className="crm-error-banner crm-cal-error" role="alert">{error}</div>}
      {!calendar && !error && <p className="crm-cal-loading">جارٍ تحميل التقويم...</p>}

      {calendar && view === 'week' && (
        <div className="crm-cal-week">
          {calendar.days.map((day) => (
            <WeekColumn key={day.date} day={day} today={calendar.today} onComplete={complete} onAdd={setAdding} />
          ))}
        </div>
      )}
      {calendar && view === 'month' && (
        <MonthView calendar={calendar} anchor={anchor} selected={selected} onSelect={setSelected} onComplete={complete} onAdd={setAdding} />
      )}
      {adding && <CRMActivityModal date={adding} onClose={() => setAdding(null)} onSaved={() => { setAdding(null); load(); }} />}
    </div>
  );
}

export default CRMCalendar;
