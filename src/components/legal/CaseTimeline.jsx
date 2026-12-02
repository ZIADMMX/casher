import { useMemo, useState } from 'react';
import { SESSION_STATUS_LABELS, FINANCIAL_TYPE_LABELS } from './caseDetailsHelpers.jsx';
import '../../styles/legalTimeline.css';

const KINDS = [
  ['all', 'الكل'],
  ['session', 'جلسات'],
  ['document', 'مستندات'],
  ['financial', 'مالية'],
  ['task', 'مهام'],
];
const KIND_LABELS = { session: 'جلسة', document: 'مستند', financial: 'مالية', task: 'مهمة' };

const toTime = (value) => {
  const time = new Date(String(value || '').replace(' ', 'T')).getTime();
  return Number.isNaN(time) ? 0 : time;
};
const formatDate = (value) => (toTime(value)
  ? new Date(toTime(value)).toLocaleDateString('ar-EG', { day: 'numeric', month: 'long', year: 'numeric' })
  : '');

/** Sessions already past that still have no recorded outcome (the lawyer forgot to close them). */
export function pendingOutcomeSessions(caseData, now = Date.now()) {
  return (caseData?.sessions || [])
    .filter((session) => session.status === 'scheduled' && toTime(session.session_date) && toTime(session.session_date) < now)
    .sort((a, b) => toTime(b.session_date) - toTime(a.session_date));
}

export function buildCaseEvents(caseData) {
  const events = [];
  for (const session of caseData?.sessions || []) {
    events.push({
      key: `s-${session.id}`, kind: 'session', at: toTime(session.session_date), date: session.session_date,
      title: session.session_reason || 'جلسة',
      note: [SESSION_STATUS_LABELS[session.status] || session.status, session.court_room && `القاعة ${session.court_room}`, session.decision].filter(Boolean).join(' · '),
    });
  }
  for (const doc of caseData?.documents || []) {
    events.push({
      key: `d-${doc.id}`, kind: 'document', at: toTime(doc.created_at), date: doc.created_at,
      title: doc.title, note: doc.version > 1 ? `الإصدار ${doc.version}` : '',
    });
  }
  for (const entry of caseData?.financials || []) {
    events.push({
      key: `f-${entry.id}`, kind: 'financial', at: toTime(entry.date), date: entry.date,
      title: `${FINANCIAL_TYPE_LABELS[entry.type] || entry.type}: ${Number(entry.amount || 0).toLocaleString('ar-EG')} ج.م`,
      note: [entry.description, entry.receipt_number && `إيصال ${entry.receipt_number}`].filter(Boolean).join(' · '),
    });
  }
  for (const task of caseData?.tasks || []) {
    events.push({
      key: `t-${task.id}`, kind: 'task', at: toTime(task.due_at), date: task.due_at,
      title: task.title, note: task.status === 'completed' ? 'منفّذة' : 'مفتوحة',
    });
  }
  return events.filter((event) => event.at).sort((a, b) => b.at - a.at);
}

export default function CaseTimeline({ caseData, onRecordOutcome }) {
  const [filter, setFilter] = useState('all');
  const events = useMemo(() => buildCaseEvents(caseData), [caseData]);
  const shown = filter === 'all' ? events : events.filter((event) => event.kind === filter);

  return (
    <div className="ctl">
      <div className="ctl-filters" role="group" aria-label="تصفية الخط الزمني">
        {KINDS.map(([key, label]) => (
          <button key={key} type="button" className={`ctl-filter${filter === key ? ' is-active' : ''}`} aria-pressed={filter === key} onClick={() => setFilter(key)}>
            {label}
          </button>
        ))}
      </div>
      {shown.length === 0 ? (
        <div className="ctl-empty">مفيش حركة في القضية دي لسه.</div>
      ) : (
        <ol className="ctl-list">
          {shown.map((event) => (
            <li key={event.key} className={`ctl-item ctl-item--${event.kind}`}>
              <span className="ctl-dot" aria-hidden="true" />
              <div className="ctl-meta">
                <time>{formatDate(event.date)}</time>
                <span className="ctl-kind">{KIND_LABELS[event.kind]}</span>
              </div>
              <div className="ctl-title">{event.title}</div>
              {event.note && <div className="ctl-note">{event.note}</div>}
              {event.kind === 'session' && pendingOutcomeSessions(caseData).some((s) => `s-${s.id}` === event.key) && onRecordOutcome && (
                <button type="button" className="ctl-action" onClick={() => onRecordOutcome(caseData.sessions.find((s) => `s-${s.id}` === event.key))}>
                  سجّل النتيجة
                </button>
              )}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
