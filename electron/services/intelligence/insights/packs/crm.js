const { SectorPack } = require('../SectorPack');
const { fmt, median, utc, DAY } = require('../stats');
const { dayKey, addDays } = require('../demandModel');

const SECTOR = 'crm';
const money = (n) => Math.round(n).toLocaleString('ar-EG');
const odds = (p) => p / (1 - p);
const fromOdds = (o) => o / (1 + o);
const clamp = (p) => Math.min(0.97, Math.max(0.03, p));

function pipeline(ctx) {
  return ctx.memo('pipeline', () => {
    const stages = new Map(ctx.db.prepare('SELECT stage_key, label, outcome, probability FROM crm_pipeline_stages WHERE is_active = 1').all().map((s) => [s.stage_key, s]));
    const opps = ctx.db.prepare(`
      SELECT o.id, o.customer_id, o.title, o.expected_value, o.stage, o.expected_close_date, o.created_at, o.updated_at, c.name AS customer_name
      FROM crm_opportunities o JOIN customers c ON c.id = o.customer_id
    `).all();
    const outcomeOf = (o) => stages.get(o.stage)?.outcome || (o.stage === 'won' ? 'won' : o.stage === 'lost' ? 'lost' : 'open');
    const touches = new Map();
    for (const i of ctx.db.prepare('SELECT customer_id, created_at FROM crm_interactions WHERE created_at >= ?').all(dayKey(addDays(ctx.now, -60)))) {
      if (!touches.has(i.customer_id)) touches.set(i.customer_id, []);
      touches.get(i.customer_id).push(utc(i.created_at));
    }
    return { stages, opps: opps.map((o) => ({ ...o, outcome: outcomeOf(o) })), touches };
  });
}

// The owner's stage probabilities are the starting point; each deal's own signals move its odds:
// recent contact raises them, age beyond what won deals usually take lowers them, a passed close date lowers them again.
function deals(ctx) {
  const { stages, opps, touches } = pipeline(ctx);
  const nowMs = ctx.now.getTime();
  const won = opps.filter((o) => o.outcome === 'won');
  const cycle = won.length >= 3 ? median(won.map((o) => (utc(o.updated_at) - utc(o.created_at)) / DAY).filter((d) => d > 0)) : 0;
  const out = [];
  for (const o of opps) {
    if (o.outcome !== 'open') continue;
    const stage = stages.get(o.stage);
    const prior = clamp((stage ? stage.probability : 20) / 100);
    const age = (nowMs - utc(o.created_at)) / DAY;
    const recentTouches = (touches.get(o.customer_id) || []).filter((t) => nowMs - t <= 14 * DAY).length;
    const idle = (nowMs - utc(o.updated_at)) / DAY;
    const closeLate = o.expected_close_date && new Date(o.expected_close_date).getTime() < nowMs;
    let o2 = odds(prior) * Math.exp(0.35 * Math.min(3, recentTouches));
    if (cycle > 0 && age > cycle * 1.5) o2 *= Math.exp(-Math.min(2, age / cycle - 1.5));
    if (closeLate) o2 *= 0.6;
    const p = clamp(fromOdds(o2));
    const value = Number(o.expected_value || 0);
    const label = `${o.title} (${o.customer_name})`;
    const base = { sector: SECTOR, kind: 'deal', confidence: Math.min(1, 0.4 + won.length / 15), action: { page: 'crm', label: 'افتح الصفقات' }, data: { opportunityId: o.id, stage: o.stage, probability: Number(p.toFixed(2)), priorProbability: Number(prior.toFixed(2)), ageDays: Math.round(age), idleDays: Math.round(idle), recentContacts: recentTouches } };
    if (value > 0 && p < prior * 0.7 && (idle > 7 || closeLate)) {
      out.push({ ...base, id: `deal-stalled:${o.id}`, severity: value * prior >= 5000 ? 'warning' : 'info',
        title: `${label}: الصفقة بتبرد`,
        why: `احتمال الإغلاق نزل من ${Math.round(prior * 100)}% (مرحلة "${stage?.label || o.stage}") لـ ${Math.round(p * 100)}%: ${closeLate ? 'تاريخ الإغلاق المتوقع عدّى' : `من ${Math.round(idle)} يوم من غير تحديث`}${recentTouches === 0 ? '، ومفيش تواصل مسجل في آخر أسبوعين' : ''}${cycle ? `، والصفقات اللي كسبتها عادة بتتقفل في ~${Math.round(cycle)} يوم` : ''}. كلّم العميل النهارده.`,
        impactEGP: value * prior });
    } else if (value > 0 && p >= 0.6) {
      out.push({ ...base, id: `deal-hot:${o.id}`, severity: 'info', title: `${label}: قريبة من الإغلاق`,
        why: `احتمال الإغلاق ${Math.round(p * 100)}% (${recentTouches} تواصل في آخر أسبوعين). القيمة المتوقعة ${money(value * p)} من ${money(value)}. اقفلها بعرض نهائي.`,
        impactEGP: value * p });
    }
  }
  return out;
}

// Scores open leads by what has actually converted here: the conversion rate of the lead's source (pulled toward the overall rate
// while a source has few leads), its status, and how fresh it is.
function leads(ctx) {
  const rows = ctx.db.prepare('SELECT id, name, phone, source, status, created_at FROM crm_leads').all();
  const closed = rows.filter((l) => ['converted', 'lost'].includes(l.status));
  if (closed.length < 10) return [];
  const rate = closed.filter((l) => l.status === 'converted').length / closed.length;
  const bySource = new Map();
  for (const l of closed) {
    const e = bySource.get(l.source || '-') || { won: 0, n: 0 };
    e.n += 1; if (l.status === 'converted') e.won += 1;
    bySource.set(l.source || '-', e);
  }
  const K = 5; // pseudo-observations: a source with 2 leads is mostly judged by the overall rate
  const statusBoost = { new: 1, contacted: 1.15, qualified: 1.6 };
  const nowMs = ctx.now.getTime();
  const scored = rows.filter((l) => statusBoost[l.status]).map((l) => {
    const e = bySource.get(l.source || '-') || { won: 0, n: 0 };
    const sourceRate = (e.won + K * rate) / (e.n + K);
    const age = (nowMs - utc(l.created_at)) / DAY;
    return { ...l, age, score: clamp(sourceRate * statusBoost[l.status] * Math.exp(-age / 30)), sourceRate, sourceN: e.n };
  }).sort((a, b) => b.score - a.score);
  const avgValue = median(ctx.db.prepare("SELECT expected_value FROM crm_opportunities WHERE stage = 'won' AND expected_value > 0").all().map((r) => Number(r.expected_value)));
  return scored.filter((l) => l.score >= rate && (l.status === 'new' ? l.age >= 2 : l.status === 'qualified')).slice(0, 8).map((l) => ({
    id: `lead:${l.id}`, sector: SECTOR, kind: 'lead_score', severity: l.status === 'new' && l.age >= 5 ? 'warning' : 'info',
    title: `${l.name}: عميل محتمل بدرجة ${Math.round(l.score * 100)}`,
    why: `مصدره "${l.source || 'غير محدد'}" بيتحول ${Math.round(l.sourceRate * 100)}% عندك (متوسط ${Math.round(rate * 100)}%)، وحالته ${l.status === 'new' ? 'جديد' : 'مؤهل'} من ${Math.round(l.age)} يوم${l.status === 'new' ? ' ولسه ما اتواصلش معاه' : ''}. الفرصة بتقل مع الوقت، كلّمه${l.phone ? ` على ${l.phone}` : ''}.`,
    impactEGP: avgValue * l.score, confidence: Math.min(1, closed.length / 30),
    action: { page: 'crm', label: 'افتح العملاء المحتملين' }, data: { leadId: l.id, score: Number(l.score.toFixed(2)), source: l.source, ageDays: Math.round(l.age) },
  }));
}

// Follow-ups that were promised and are overdue, weighted by what the customer has open with you.
function overdueFollowUps(ctx) {
  const rows = ctx.db.prepare(`
    SELECT i.id, i.customer_id, i.subject, i.follow_up_date, c.name AS customer_name,
           (SELECT COALESCE(SUM(expected_value), 0) FROM crm_opportunities o WHERE o.customer_id = i.customer_id AND o.stage NOT IN ('won', 'lost')) AS open_value
    FROM crm_interactions i JOIN customers c ON c.id = i.customer_id
    WHERE i.status != 'resolved' AND i.follow_up_date IS NOT NULL AND date(i.follow_up_date) < ?
  `).all(dayKey(ctx.now));
  return rows.map((r) => {
    const late = Math.max(1, Math.round((ctx.now.getTime() - new Date(r.follow_up_date).getTime()) / DAY));
    return {
      id: `followup:${r.id}`, sector: SECTOR, kind: 'follow_up', severity: late >= 7 || Number(r.open_value) > 0 ? 'warning' : 'info',
      title: `${r.customer_name}: متابعة متأخرة ${late} يوم`,
      why: `"${r.subject}" كان مفروض يتابَع ومحدش قفله.${Number(r.open_value) > 0 ? ` العميل ده عنده صفقات مفتوحة بقيمة ${money(r.open_value)}.` : ''}`,
      impactEGP: Number(r.open_value), confidence: 0.9,
      action: { page: 'crm', label: 'افتح الأنشطة' }, data: { interactionId: r.id, customerId: r.customer_id, daysLate: late },
    };
  });
}

class CrmPack extends SectorPack {
  get sector() { return SECTOR; }

  detectors() { return [deals, leads, overdueFollowUps]; }
}

module.exports = { CrmPack };
