const activitiesRepo = require('../repositories/crm/activities');

const MAX_DAYS = 62; // a month view with its leading and trailing weeks is 42 days
const DAY = 24 * 60 * 60 * 1000;

const pad = (n) => String(n).padStart(2, '0');
const localKey = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

function parseDay(value, label) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value ?? ''));
  if (!match) throw new Error(`${label} غير صحيح`);
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  if (localKey(date) !== value) throw new Error(`${label} غير صحيح`);
  return date;
}

/**
 * Follow-ups laid out day by day for a week or month view. Every day in the range is returned
 * (empty ones too) with its own counts, so the screen only draws what it is given.
 */
function getCalendar(filters, now = new Date()) {
  if (!filters || typeof filters !== 'object') throw new Error('نطاق التقويم غير صحيح');
  const from = parseDay(filters.from, 'بداية التقويم');
  const to = parseDay(filters.to, 'نهاية التقويم');
  const span = Math.round((to - from) / DAY) + 1;
  if (span < 1 || span > MAX_DAYS) throw new Error('نطاق التقويم غير صحيح');

  const today = localKey(now);
  const days = new Map();
  for (let i = 0; i < span; i += 1) {
    const key = localKey(new Date(from.getFullYear(), from.getMonth(), from.getDate() + i));
    days.set(key, { date: key, items: [], open: 0, completed: 0, overdue: 0 });
  }

  // Stored times are UTC; widen the query by a day each side and place each item on its local day.
  const lower = new Date(from.getTime() - DAY).toISOString();
  const upper = new Date(to.getTime() + 2 * DAY).toISOString();
  for (const activity of activitiesRepo.getActivities({ from: lower, to: upper })) {
    if (!activity.due_at || activity.status === 'cancelled') continue;
    const due = new Date(activity.due_at);
    if (Number.isNaN(due.getTime())) continue;
    const day = days.get(localKey(due));
    if (!day) continue;
    day.items.push(activity);
    if (activity.status === 'completed') day.completed += 1;
    else {
      day.open += 1;
      if (day.date < today) day.overdue += 1;
    }
  }
  const all = [...days.values()];
  const summary = {
    overdue: all.reduce((sum, day) => sum + day.overdue, 0),
    today: days.get(today)?.open ?? 0,
    completed: all.reduce((sum, day) => sum + day.completed, 0),
  };
  return { from: filters.from, to: filters.to, today, summary, days: all };
}

module.exports = { getCalendar };
