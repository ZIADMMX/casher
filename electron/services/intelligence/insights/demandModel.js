// Demand model shared by every sector pack: EWMA level + weekday seasonality, built from ONE query.
const DAY_MS = 86400000;

const pad = (n) => String(n).padStart(2, '0');
const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const daysBetween = (from, to) => Math.round((new Date(to.getFullYear(), to.getMonth(), to.getDate()) - new Date(from.getFullYear(), from.getMonth(), from.getDate())) / DAY_MS);

function ewma(series, alpha = 0.2) {
  if (!series.length) return 0;
  let level = series[0];
  for (let i = 1; i < series.length; i += 1) level = alpha * series[i] + (1 - alpha) * level;
  return level;
}

// Weekday factors, shrunk toward 1 until there are ~4 weeks of data so a quiet Tuesday doesn't look like a trend.
function weekdayFactors(series, endDate) {
  const sums = new Array(7).fill(0);
  const counts = new Array(7).fill(0);
  series.forEach((v, i) => {
    const dow = addDays(endDate, i - (series.length - 1)).getDay();
    sums[dow] += v;
    counts[dow] += 1;
  });
  const mean = series.reduce((a, b) => a + b, 0) / (series.length || 1);
  if (mean <= 0) return new Array(7).fill(1);
  return sums.map((s, dow) => {
    if (!counts[dow]) return 1;
    const weight = Math.min(1, counts[dow] / 4);
    const raw = s / counts[dow] / mean;
    return Math.min(1.8, Math.max(0.5, 1 + weight * (raw - 1)));
  });
}

const sd = (xs, mean) => (xs.length > 1 ? Math.sqrt(xs.reduce((s, v) => s + (v - mean) ** 2, 0) / (xs.length - 1)) : 0);

function buildModel(series, endDate) {
  const n = series.length;
  const total = series.reduce((a, b) => a + b, 0);
  const mean = total / (n || 1);
  const half = Math.floor(n / 2);
  const recent = series.slice(half).reduce((a, b) => a + b, 0) / Math.max(1, n - half);
  const prior = series.slice(0, half).reduce((a, b) => a + b, 0) / Math.max(1, half);
  return {
    base: ewma(series),
    factors: weekdayFactors(series, endDate),
    total,
    cv: mean > 0 ? sd(series, mean) / mean : 0,
    trend: prior > 0 ? recent / prior : (recent > 0 ? 2 : 1),
    activeDays: series.filter((v) => v > 0).length,
    // Few selling days means the forecast is a guess; every insight carries this.
    confidence: Math.min(1, series.filter((v) => v > 0).length / 8),
  };
}

function forecastUnits(model, fromDate, days) {
  let sum = 0;
  for (let k = 0; k < days; k += 1) sum += model.base * model.factors[addDays(fromDate, k).getDay()];
  return sum;
}

// Walks forward day by day so a weekend spike or lull is respected. Infinity = no demand.
function daysOfCover(model, stock, fromDate, horizon = 120) {
  if (model.base < 0.01) return Infinity;
  let left = stock;
  for (let k = 0; k < horizon; k += 1) {
    const need = model.base * model.factors[addDays(fromDate, k).getDay()];
    if (left <= need) return k + (need > 0 ? left / need : 0);
    left -= need;
  }
  return Infinity;
}

/**
 * @returns {Map<number, ReturnType<buildModel> & {revenue:number, units:number, abc:'A'|'B'|'C'}>}
 */
function buildModels(db, now, windowDays = 56) {
  const since = dayKey(addDays(now, -(windowDays - 1)));
  const rows = db.prepare(`
    SELECT si.variant_id AS variant_id, date(s.created_at, 'localtime') AS d,
           SUM(si.quantity) AS qty, SUM(si.quantity * si.unit_price) AS revenue
    FROM sale_items si JOIN sales s ON s.id = si.sale_id
    WHERE si.variant_id IS NOT NULL AND date(s.created_at, 'localtime') >= ?
    GROUP BY si.variant_id, date(s.created_at, 'localtime')
  `).all(since);

  const byVariant = new Map();
  for (const r of rows) {
    const idx = windowDays - 1 - daysBetween(new Date(`${r.d}T00:00:00`), now);
    if (idx < 0 || idx >= windowDays) continue;
    let e = byVariant.get(r.variant_id);
    if (!e) { e = { series: new Array(windowDays).fill(0), revenue: 0 }; byVariant.set(r.variant_id, e); }
    e.series[idx] += Number(r.qty || 0);
    e.revenue += Number(r.revenue || 0);
  }

  const models = new Map();
  for (const [id, e] of byVariant) models.set(id, { ...buildModel(e.series, now), revenue: e.revenue, units: e.series.reduce((a, b) => a + b, 0) });

  // Pareto: the few items behind 80% of revenue are class A, and their stockouts cost the most.
  const ranked = [...models.entries()].sort((a, b) => b[1].revenue - a[1].revenue);
  const totalRev = ranked.reduce((s, [, m]) => s + m.revenue, 0) || 1;
  let run = 0;
  for (const [, m] of ranked) {
    m.abc = run / totalRev < 0.8 ? 'A' : run / totalRev < 0.95 ? 'B' : 'C';
    run += m.revenue;
  }
  return models;
}

module.exports = { buildModels, buildModel, forecastUnits, daysOfCover, dayKey, addDays, daysBetween };
