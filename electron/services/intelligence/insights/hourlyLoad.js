// Shared by every sector that has a busy-hours pattern (restaurant orders, gym check-ins, ...):
// "how many events usually happen in this weekday + hour", from the last WEEKS weeks.
const { dayKey, addDays } = require('./demandModel');

const WEEKS = 8;
const pad2 = (n) => String(n).padStart(2, '0');

// rows: [{ h: 'YYYY-MM-DD HH', orders, revenue? }]
function buildHourlyIndex(rows) {
  const map = new Map(rows.map((r) => [r.h, { orders: Number(r.orders), revenue: Number(r.revenue || 0) }]));
  return { map, days: new Set(rows.map((r) => r.h.slice(0, 10))) };
}

// Same weekday + hour over the past weeks, recent weeks weighted more. A weekday the place was closed is skipped, not counted as zero.
function forecastHour({ map, days }, date, hour) {
  let w = 0; let orders = 0; let revenue = 0; let weeks = 0;
  for (let k = 1; k <= WEEKS; k += 1) {
    const day = dayKey(addDays(date, -7 * k));
    if (!days.has(day)) continue;
    const weight = 0.85 ** (k - 1);
    const e = map.get(`${day} ${pad2(hour)}`);
    w += weight; weeks += 1;
    if (e) { orders += weight * e.orders; revenue += weight * e.revenue; }
  }
  return weeks ? { orders: orders / w, revenue: revenue / w, weeks, confidence: Math.min(1, weeks / 4) } : null;
}

// Next 24 hours, keeping the hours that clearly stand out from a normal trading hour.
function upcomingRush(index, now, { minOrders = 3, ratio = 1.6, top = 3 } = {}) {
  const hours = [];
  for (let off = 0; off < 24; off += 1) {
    const t = new Date(now.getTime() + off * 3600000);
    const f = forecastHour(index, t, t.getHours());
    if (f) hours.push({ date: t, hour: t.getHours(), off, ...f });
  }
  const busy = hours.filter((h) => h.orders > 0.5);
  const baseline = busy.length ? busy.reduce((s, h) => s + h.orders, 0) / busy.length : 0;
  return hours.filter((h) => h.orders >= Math.max(minOrders, ratio * baseline)).map((h) => ({ ...h, ratio: h.orders / baseline }))
    .sort((a, b) => b.orders - a.orders).slice(0, top);
}

const hourName = (h) => `${h % 12 || 12} ${h < 12 ? 'ص' : 'م'}`;

module.exports = { buildHourlyIndex, forecastHour, upcomingRush, hourName, pad2, WEEKS };
