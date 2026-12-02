import { useEffect, useState } from 'react';

const STREAK_KEY = 'legal:clearDayStreak';

// Days in a row the lawyer ended with nothing overdue and every follow-up ticked: a small reason to come back tomorrow.
function useClearDayStreak(clear, day) {
  const [streak, setStreak] = useState(() => {
    try { return JSON.parse(localStorage.getItem(STREAK_KEY))?.count || 0; } catch { return 0; }
  });
  useEffect(() => {
    if (!clear) return;
    try {
      const saved = JSON.parse(localStorage.getItem(STREAK_KEY)) || {};
      if (saved.day === day) return;
      const yesterday = new Date(`${day}T00:00:00`);
      yesterday.setDate(yesterday.getDate() - 1);
      const y = `${yesterday.getFullYear()}-${String(yesterday.getMonth() + 1).padStart(2, '0')}-${String(yesterday.getDate()).padStart(2, '0')}`;
      const count = saved.day === y ? (saved.count || 0) + 1 : 1;
      localStorage.setItem(STREAK_KEY, JSON.stringify({ day, count }));
      setStreak(count);
    } catch { /* storage unavailable: no streak, nothing else lost */ }
  }, [clear, day]);
  return streak;
}

/**
 * "What do I do next?" for the law-firm day: the most urgent thing first, each step one click from the screen that does it,
 * and a progress bar over today's follow-ups so finishing the list feels like finishing something.
 */
export default function LegalNextSteps({ day, isToday, overdueSessions, deadlines, tasks, casesCount, onNavigate, onShowTasks }) {
  const done = tasks.filter((task) => task.status === 'completed').length;
  const open = tasks.length - done;
  const urgentDeadlines = deadlines.filter((deadline) => Number(deadline.days_remaining) <= 3);
  const clear = isToday && overdueSessions === 0 && open === 0 && urgentDeadlines.length === 0 && casesCount > 0;
  const streak = useClearDayStreak(clear, day);

  const steps = [];
  if (overdueSessions > 0) {
    steps.push({ key: 'overdue', tone: 'danger', text: `سجّل قرار المحكمة في ${overdueSessions} جلسات سابقة`, hint: 'من غير القرار مفيش موعد جلسة جاية ولا ميعاد طعن', label: 'افتح القضايا', run: () => onNavigate('cases') });
  }
  urgentDeadlines.slice(0, 2).forEach((deadline) => {
    const days = Number(deadline.days_remaining);
    const when = days < 0 ? `فات من ${Math.abs(days)} يوم` : days === 0 ? 'ينتهي النهارده' : `باقي ${days} يوم`;
    steps.push({ key: `deadline-${deadline.id}`, tone: 'danger', text: `${deadline.title} — قضية ${deadline.case_number}`, hint: when, label: 'افتح القضية', run: () => onNavigate('cases', { caseId: deadline.case_id }) });
  });
  if (open > 0) {
    steps.push({ key: 'tasks', tone: 'warn', text: `خلّص ${open} متابعات النهارده`, hint: 'علّم عليها لما تخلص', label: 'اعرضها', run: onShowTasks });
  }
  if (casesCount === 0) {
    steps.push({ key: 'first-case', tone: 'info', text: 'ابدأ بأول قضية في المكتب', hint: 'بعدها تظهر الجلسات والمواعيد والأتعاب هنا تلقائي', label: 'قضية جديدة', run: () => onNavigate('cases', { createCase: true }) });
  }

  if (!steps.length && !clear) return null;

  return (
    <section className="lns" aria-label="خطوتك الجاية">
      {clear ? (
        <div className="lns-clear" role="status">
          <strong>يومك نضيف — مفيش متأخرات ولا مواعيد قريبة.</strong>
          <span>{streak > 1 ? `${streak} أيام متتالية من غير تأخير. كمّل!` : 'ده أول يوم في سلسلتك، حافظ عليها.'}</span>
        </div>
      ) : (
        <>
          <div className="lns-head">
            <h2>خطوتك الجاية</h2>
            {tasks.length > 0 && (
              <span className="lns-progress" role="img" aria-label={`أنجزت ${done} من ${tasks.length}`}>
                <span style={{ inlineSize: `${Math.round((done / tasks.length) * 100)}%` }} />
                <small>{done} من {tasks.length} متابعات</small>
              </span>
            )}
          </div>
          <ul>
            {steps.map((step) => (
              <li key={step.key} className={`lns-${step.tone}`}>
                <div><strong>{step.text}</strong><small>{step.hint}</small></div>
                <button type="button" onClick={step.run}>{step.label}</button>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
