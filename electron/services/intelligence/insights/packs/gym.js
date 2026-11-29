const { SectorPack } = require('../SectorPack');
const { buildHourlyIndex, upcomingRush, hourName, WEEKS } = require('../hourlyLoad');
const { fmt, median, sigmoid, utc, DAY } = require('../stats');
const { dayKey, addDays } = require('../demandModel');

const SECTOR = 'subscriptions_gym';
const ENTRY = "('allowed', 'warning')"; // gym_checkins.result: denied entries are not visits
const CHURN_ALERT = 0.6;
const DAYS_AR = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

// One pass over active subscriptions + 60 days of check-ins; churn and renewal both read it.
function members(ctx) {
  return ctx.memo('gymMembers', () => {
    const subs = ctx.db.prepare(`
      SELECT cs.id, cs.customer_id, cs.start_date, cs.end_date, c.name AS customer_name, c.phone, p.price
      FROM customer_subscriptions cs JOIN customers c ON c.id = cs.customer_id JOIN packages p ON p.id = cs.package_id
      WHERE cs.status = 'active'
    `).all();
    const visits = new Map();
    for (const r of ctx.db.prepare(`SELECT customer_id, created_at FROM gym_checkins WHERE result IN ${ENTRY} AND date(created_at, 'localtime') >= ?`)
      .all(dayKey(addDays(ctx.now, -60)))) {
      if (!visits.has(r.customer_id)) visits.set(r.customer_id, []);
      visits.get(r.customer_id).push(new Date(utc(r.created_at)));
    }
    const nowMs = ctx.now.getTime();
    return subs.map((s) => {
      const v = visits.get(s.customer_id) || [];
      const ageDays = (nowMs - new Date(s.start_date).getTime()) / DAY;
      const count = (fromDays, toDays) => v.filter((d) => { const a = (nowMs - d.getTime()) / DAY; return a >= fromDays && a < toDays; }).length;
      const baseline = count(14, 42) / 4; // visits per week before the last two weeks
      const recent = count(0, 14) / 2;
      const last = v.length ? Math.max(...v.map((d) => d.getTime())) : null;
      const sinceLast = last ? (nowMs - last) / DAY : null;
      const daysLeft = (new Date(s.end_date).getTime() - nowMs) / DAY;
      let prob = 0;
      let reliable = false;
      if (ageDays >= 14) {
        reliable = true;
        const drop = baseline > 0 ? Math.min(1, Math.max(0, 1 - recent / baseline)) : (recent === 0 ? 0.7 : 0);
        const expectedGap = baseline > 0 ? 7 / baseline : 14;
        const absence = Math.min(1, (sinceLast ?? ageDays) / Math.max(7, 2 * expectedGap));
        // Hand-set weights, not trained: a falling visit rate and a long absence both push the risk up; an expiring card adds a little.
        prob = sigmoid(-1.4 + 2.4 * drop + 1.8 * absence + (daysLeft <= 14 ? 0.6 : 0));
      }
      return { ...s, v, baseline, recent, sinceLast, daysLeft, prob, reliable, confidence: Math.min(1, (baseline * 4 + 2) / 8) };
    });
  });
}

function churnRisk(ctx) {
  return members(ctx).filter((m) => m.reliable && m.prob >= CHURN_ALERT).map((m) => ({
    id: `churn:${m.id}`, sector: SECTOR, kind: 'churn_risk',
    severity: m.prob >= 0.8 || m.daysLeft <= 14 ? 'warning' : 'info',
    title: `${m.customer_name}: احتمال ترك ${Math.round(m.prob * 100)}%`,
    why: m.baseline > 0
      ? `كان بييجي ~${fmt(m.baseline)} مرة في الأسبوع وبقى ~${fmt(m.recent)} في آخر أسبوعين${m.sinceLast != null ? `، وآخر زيارة من ${Math.round(m.sinceLast)} يوم` : ''}. كلّمه قبل ما الاشتراك يخلص${m.daysLeft > 0 ? ` (فاضل ${Math.round(m.daysLeft)} يوم)` : ''}.`
      : `الاشتراك بقاله فترة ومفيش زيارات تقريبًا${m.sinceLast != null ? ` (آخر زيارة من ${Math.round(m.sinceLast)} يوم)` : ''}. اتصل بيه وشوف إيه المانع.`,
    impactEGP: Number(m.price || 0) * m.prob,
    confidence: m.confidence,
    action: { page: 'subscriptions', label: 'افتح الاشتراكات' },
    data: { subscriptionId: m.id, customerId: m.customer_id, probability: Number(m.prob.toFixed(2)), weeklyBefore: fmt(m.baseline), weeklyNow: fmt(m.recent) },
  }));
}

function peakHours(ctx) {
  const rows = ctx.db.prepare(`
    SELECT strftime('%Y-%m-%d %H', created_at, 'localtime') AS h, COUNT(*) AS orders FROM gym_checkins
    WHERE result IN ${ENTRY} AND date(created_at, 'localtime') >= ? GROUP BY h
  `).all(dayKey(addDays(ctx.now, -WEEKS * 7)));
  const index = buildHourlyIndex(rows);
  const peaks = upcomingRush(index, ctx.now, { minOrders: 8, ratio: 1.5 });
  if (!peaks.length) return [];
  return peaks.map((h) => ({
    id: `peak:${dayKey(h.date)}:${h.hour}`, sector: SECTOR, kind: 'peak_hour',
    severity: h.ratio >= 2 ? 'warning' : 'info',
    title: `زحام متوقع ${dayKey(h.date) !== dayKey(ctx.now) ? 'بكرة' : 'النهارده'} الساعة ${hourName(h.hour)}`,
    why: `المتوقع حوالي ${Math.round(h.orders)} دخول في الساعة دي (${fmt(h.ratio)} ضعف الساعة العادية) من نفس اليوم في آخر ${h.weeks} أسابيع. وزّع حصص المدرب الخاص والكلاسات بعيد عن الساعة دي.`,
    impactEGP: 0, confidence: h.confidence,
    action: { page: 'gym-attendance', label: 'سجل الحضور' }, data: { hour: h.hour, expectedEntries: fmt(h.orders), ratio: fmt(h.ratio) },
  }));
}

// When to ask for the renewal: this gym's own habit (days between a card ending and the next one starting),
// and the weekday/hour the member usually walks in, so the offer is made face to face when they are there.
function renewalTiming(ctx) {
  const all = ctx.db.prepare('SELECT customer_id, start_date, end_date FROM customer_subscriptions ORDER BY customer_id, start_date').all();
  const gaps = [];
  const latestStart = new Map();
  for (let i = 0; i < all.length; i += 1) {
    latestStart.set(all[i].customer_id, all[i].start_date);
    const next = all[i + 1];
    if (next && next.customer_id === all[i].customer_id) gaps.push((new Date(next.start_date) - new Date(all[i].end_date)) / DAY);
  }
  const habit = gaps.length >= 5 ? Math.round(median(gaps)) : 0; // positive = they renew late, negative = early
  const out = [];
  for (const m of members(ctx)) {
    if (m.daysLeft > 10 || m.daysLeft < -3) continue;
    if (latestStart.get(m.customer_id) > m.start_date) continue; // already renewed
    const bestDay = Math.max(0, m.daysLeft + habit - 3);
    const slots = new Map();
    for (const d of m.v) { const k = `${d.getDay()}-${d.getHours()}`; slots.set(k, (slots.get(k) || 0) + 1); }
    const top = [...slots.entries()].sort((a, b) => b[1] - a[1])[0];
    const usual = top && top[1] >= 3 ? (() => { const [dow, h] = top[0].split('-').map(Number); return `${DAYS_AR[dow]} حوالي ${hourName(h)}`; })() : null;
    out.push({
      id: `renew:${m.id}`, sector: SECTOR, kind: 'renewal_timing',
      severity: m.daysLeft <= 3 ? 'warning' : 'info',
      title: `${m.customer_name}: اشتراكه ${m.daysLeft <= 0 ? 'خلص' : `بيخلص بعد ${Math.ceil(m.daysLeft)} يوم`}`,
      why: `${habit ? `أعضاء الجيم عندك بيجددوا في المتوسط ${habit > 0 ? `بعد الانتهاء بـ${habit} يوم` : `قبل الانتهاء بـ${-habit} يوم`}، فأنسب وقت للعرض ${bestDay <= 0 ? 'دلوقتي' : `بعد حوالي ${bestDay} يوم`}.` : 'اعرض التجديد قبل الانتهاء بأيام.'} ${usual ? `بييجي عادة ${usual}، اعرضه عليه وهو موجود.` : ''}${m.prob >= CHURN_ALERT ? ' احتمال تركه عالي، فجهّز عرض خصم.' : ''}`,
      impactEGP: Number(m.price || 0), confidence: m.reliable ? Math.max(0.5, m.confidence) : 0.5,
      action: { page: 'gym-checkout', label: 'جدّد الاشتراك' }, data: { subscriptionId: m.id, customerId: m.customer_id, daysLeft: Math.ceil(m.daysLeft), habitDays: habit, usualSlot: usual },
    });
  }
  return out;
}

class GymPack extends SectorPack {
  get sector() { return SECTOR; }

  detectors() { return [churnRisk, peakHours, renewalTiming]; }
}

module.exports = { GymPack };
