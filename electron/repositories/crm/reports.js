const { db } = require('../../database/db');

const num = (value) => Number(value) || 0;
const rate = (part, whole) => (whole ? Math.round((part / whole) * 100) : 0);
const round2 = (value) => Math.round(value * 100) / 100;
const DAY = 24 * 60 * 60 * 1000;
const pad = (n) => String(n).padStart(2, '0');
const key = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const parseDay = (value) => { const [y, m, d] = value.split('-').map(Number); return new Date(y, m - 1, d); };

/** SQL fragment and parameters limiting a date column to a period; no period means all time. */
function within(column, period) {
  return period ? { sql: `date(${column}) BETWEEN ? AND ?`, params: [period.from, period.to] } : { sql: '1 = 1', params: [] };
}

/** The same-length period right before this one, for the "versus last period" figures. */
function previousOf(period) {
  if (!period) return null;
  const length = Math.round((parseDay(period.to) - parseDay(period.from)) / DAY) + 1;
  const to = new Date(parseDay(period.from).getTime() - DAY);
  return { from: key(new Date(to.getTime() - (length - 1) * DAY)), to: key(to) };
}

/** Counts and rates for one period: the figures that can be compared with an earlier one. */
function periodFigures(period) {
  const created = within('created_at', period);
  const leads = db.prepare(`
    SELECT COUNT(*) AS total,
      SUM(CASE WHEN status = 'converted' OR customer_id IS NOT NULL THEN 1 ELSE 0 END) AS converted
    FROM crm_leads WHERE ${created.sql}
  `).get(...created.params);
  const closed = within('closed_at', period);
  const outcome = db.prepare(`
    SELECT SUM(CASE WHEN stage = 'won' THEN 1 ELSE 0 END) AS won, SUM(CASE WHEN stage = 'lost' THEN 1 ELSE 0 END) AS lost
    FROM crm_opportunities WHERE stage IN ('won', 'lost') AND ${closed.sql}
  `).get(...closed.params);
  return {
    leadsNew: num(leads.total),
    leadConversion: rate(num(leads.converted), num(leads.total)),
    winRate: rate(num(outcome.won), num(outcome.won) + num(outcome.lost)),
  };
}

/** Change against the earlier period: a percentage for counts, points for rates; null when there is nothing to compare. */
function change(current, previous, { points = false } = {}) {
  if (previous == null) return null;
  if (points) return current - previous;
  return previous === 0 ? (current === 0 ? 0 : null) : Math.round(((current - previous) / previous) * 100);
}

/** Won value per month for the six months ending at the period's last month, beside the same months a year earlier. */
function monthlyWon(period, now) {
  const end = period ? parseDay(period.to) : now;
  const months = Array.from({ length: 6 }, (_, i) => new Date(end.getFullYear(), end.getMonth() - (5 - i), 1));
  const ym = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}`;
  const first = key(months[0]);
  const lastDay = key(new Date(end.getFullYear(), end.getMonth() + 1, 0));
  const prevFirst = key(new Date(months[0].getFullYear() - 1, months[0].getMonth(), 1));
  const prevLast = key(new Date(end.getFullYear() - 1, end.getMonth() + 1, 0));
  const sum = (from, to) => new Map(db.prepare(`
    SELECT strftime('%Y-%m', closed_at) AS month, COALESCE(SUM(expected_value), 0) AS value
    FROM crm_opportunities WHERE stage = 'won' AND date(closed_at) BETWEEN ? AND ? GROUP BY month
  `).all(from, to).map((row) => [row.month, num(row.value)]));
  const current = sum(first, lastDay);
  const previous = sum(prevFirst, prevLast);
  return months.map((date) => ({
    month: ym(date),
    current: current.get(ym(date)) || 0,
    previous: previous.get(`${date.getFullYear() - 1}-${pad(date.getMonth() + 1)}`) || 0,
  }));
}

// One place that computes every CRM report figure, so the screen, the print and the export agree.
function getCrmReport(period = null, now = new Date()) {
  const created = within('created_at', period);
  const closed = within('closed_at', period);
  const figures = periodFigures(period);
  const before = previousOf(period);
  const earlier = before ? periodFigures(before) : null;

  const leadTotals = db.prepare(`
    SELECT COUNT(*) AS total,
      SUM(CASE WHEN status = 'converted' OR customer_id IS NOT NULL THEN 1 ELSE 0 END) AS converted,
      SUM(CASE WHEN status IN ('contacted', 'qualified', 'converted') OR customer_id IS NOT NULL THEN 1 ELSE 0 END) AS contacted,
      SUM(CASE WHEN status IN ('qualified', 'converted') OR customer_id IS NOT NULL THEN 1 ELSE 0 END) AS qualified
    FROM crm_leads WHERE ${created.sql}
  `).get(...created.params);

  // Stages and the forecast describe the pipeline as it is now, not a period.
  const stages = db.prepare(`
    SELECT stage.id, stage.label, stage.outcome, stage.display_order,
      COUNT(opp.id) AS count, COALESCE(SUM(opp.expected_value), 0) AS value,
      COALESCE(SUM(opp.expected_value * opp.probability / 100.0), 0) AS weighted_value
    FROM crm_pipeline_stages stage
    LEFT JOIN crm_opportunities opp ON opp.pipeline_stage_id = stage.id
    GROUP BY stage.id
    ORDER BY stage.display_order, stage.id
  `).all().map((row) => ({
    ...row, count: num(row.count), value: num(row.value), weightedValue: num(row.weighted_value),
  }));
  const open = stages.filter((stage) => stage.outcome === 'open');
  // Of those open deals, the ones whose expected close date falls in the period.
  const closingWindow = within('opp.expected_close_date', period);
  const closing = db.prepare(`
    SELECT COUNT(*) AS n, COALESCE(SUM(opp.expected_value), 0) AS value,
      COALESCE(SUM(opp.expected_value * opp.probability / 100.0), 0) AS weighted
    FROM crm_opportunities opp
    WHERE opp.stage NOT IN ('won', 'lost') AND opp.expected_close_date IS NOT NULL AND ${closingWindow.sql}
  `).get(...closingWindow.params);
  const forecast = {
    openValue: open.reduce((sum, stage) => sum + stage.value, 0),
    weightedValue: round2(open.reduce((sum, stage) => sum + stage.weightedValue, 0)),
    openDeals: open.reduce((sum, stage) => sum + stage.count, 0),
    closing: { deals: num(closing.n), value: num(closing.value), weightedValue: round2(num(closing.weighted)) },
  };

  const dealsNew = num(db.prepare(`SELECT COUNT(*) AS n FROM crm_opportunities WHERE ${created.sql}`).get(...created.params).n);
  const dealsWon = num(db.prepare(`SELECT COUNT(*) AS n FROM crm_opportunities WHERE stage = 'won' AND ${closed.sql}`).get(...closed.params).n);

  const owners = db.prepare(`
    SELECT COALESCE(u.username, 'غير معيّن') AS name,
      COUNT(*) AS deals,
      SUM(CASE WHEN opp.stage = 'won' THEN 1 ELSE 0 END) AS won,
      SUM(CASE WHEN opp.stage = 'lost' THEN 1 ELSE 0 END) AS lost,
      COALESCE(SUM(CASE WHEN opp.stage = 'won' THEN opp.expected_value END), 0) AS won_value
    FROM crm_opportunities opp
    LEFT JOIN users u ON u.id = opp.user_id
    WHERE ${within('COALESCE(opp.closed_at, opp.created_at)', period).sql}
    GROUP BY opp.user_id
    ORDER BY won_value DESC, deals DESC
  `).all(...within('COALESCE(opp.closed_at, opp.created_at)', period).params).map((row) => ({
    name: row.name,
    deals: num(row.deals),
    won: num(row.won),
    lost: num(row.lost),
    wonValue: num(row.won_value),
    winRate: rate(num(row.won), num(row.won) + num(row.lost)),
  }));

  // A deal's source is its lead's source, else the customer's recorded source.
  const sourceKey = "COALESCE(NULLIF(TRIM(lead.source), ''), NULLIF(TRIM(c.lead_source), ''), 'غير محدد')";
  const wonWindow = within('opp.closed_at', period);
  const revenue = new Map(db.prepare(`
    SELECT ${sourceKey} AS source, COALESCE(SUM(opp.expected_value), 0) AS won_value, COUNT(*) AS won_deals
    FROM crm_opportunities opp
    JOIN customers c ON c.id = opp.customer_id
    LEFT JOIN crm_leads lead ON lead.id = opp.lead_id
    WHERE opp.stage = 'won' AND ${wonWindow.sql}
    GROUP BY source
  `).all(...wonWindow.params).map((row) => [row.source, row]));
  const leadSources = new Map(db.prepare(`
    SELECT COALESCE(NULLIF(TRIM(source), ''), 'غير محدد') AS source, COUNT(*) AS leads,
      SUM(CASE WHEN status = 'converted' OR customer_id IS NOT NULL THEN 1 ELSE 0 END) AS converted
    FROM crm_leads WHERE ${created.sql} GROUP BY 1
  `).all(...created.params).map((row) => [row.source, row]));
  const sources = [...new Set([...revenue.keys(), ...leadSources.keys()])].map((source) => {
    const lead = leadSources.get(source) || {};
    const sale = revenue.get(source) || {};
    return {
      source,
      leads: num(lead.leads),
      converted: num(lead.converted),
      conversionRate: rate(num(lead.converted), num(lead.leads)),
      wonDeals: num(sale.won_deals),
      wonValue: num(sale.won_value),
    };
  }).sort((a, b) => b.wonValue - a.wonValue || b.leads - a.leads);

  const lossReasons = db.prepare(`
    SELECT COALESCE(NULLIF(TRIM(lost_reason), ''), 'بدون سبب') AS reason,
      COUNT(*) AS count, COALESCE(SUM(expected_value), 0) AS value
    FROM crm_opportunities WHERE stage = 'lost' AND ${closed.sql}
    GROUP BY 1 ORDER BY count DESC, value DESC
  `).all(...closed.params).map((row) => ({ reason: row.reason, count: num(row.count), value: num(row.value) }));

  const total = num(leadTotals.total);
  const converted = num(leadTotals.converted);
  const contacted = num(leadTotals.contacted);
  const qualified = num(leadTotals.qualified);
  const step = (count, from) => (from ? rate(count, from) : null);
  return {
    period,
    previousPeriod: before,
    leads: { total, converted, conversionRate: rate(converted, total) },
    kpis: {
      leadsNew: { value: figures.leadsNew, change: change(figures.leadsNew, earlier?.leadsNew) },
      leadConversion: { value: figures.leadConversion, change: change(figures.leadConversion, earlier?.leadConversion, { points: true }) },
      winRate: { value: figures.winRate, change: change(figures.winRate, earlier?.winRate, { points: true }) },
    },
    funnel: [
      { key: 'leads', count: total, rate: null },
      { key: 'contacted', count: contacted, rate: step(contacted, total) },
      { key: 'qualified', count: qualified, rate: step(qualified, contacted) },
      { key: 'deals', count: dealsNew, rate: step(dealsNew, qualified) },
      { key: 'won', count: dealsWon, rate: step(dealsWon, dealsNew) },
    ],
    monthly: monthlyWon(period, now),
    stages,
    forecast,
    owners,
    sources,
    bestSource: sources.find((item) => item.wonValue > 0)?.source || null,
    lossReasons,
    lostValue: lossReasons.reduce((sum, item) => sum + item.value, 0),
  };
}

module.exports = { getCrmReport };
