const { InsightEngine } = require('../../electron/services/intelligence/insights/InsightEngine');
const { dayKey, addDays } = require('../../electron/services/intelligence/insights/demandModel');

const NOW = new Date(2026, 10, 25, 12); // Wednesday noon, fixed
const HOUR = 3600000;
const pad = (n) => String(n).padStart(2, '0');
const sqlUtc = (d) => d.toISOString().slice(0, 19).replace('T', ' ');
const ago = (hours) => sqlUtc(new Date(NOW.getTime() - hours * HOUR));
const at = (daysAgo, hour) => sqlUtc(new Date(NOW.getFullYear(), NOW.getMonth(), NOW.getDate() - daysAgo, hour, 0));

// First matching token wins, so list the most specific query first.
function run(sector, routes) {
  const db = { prepare: (sql) => ({ all: () => (routes.find(([t]) => sql.includes(t)) || [null, []])[1] }) };
  const r = new InsightEngine({ db, now: () => NOW }).run(sector);
  expect(r.summary.failedDetectors).toBe(0); // a detector that throws or emits a malformed insight is dropped silently otherwise
  return r;
}
const ids = (r) => r.insights.map((i) => i.id);

describe('gym pack', () => {
  const visit = (daysAgo, hour = 18) => ({ created_at: at(daysAgo, hour) });
  const subs = [
    { id: 1, customer_id: 1, start_date: '2026-09-01', end_date: dayKey(addDays(NOW, 8)), customer_name: 'علي', phone: '010', price: 600 },
    { id: 2, customer_id: 2, start_date: '2026-09-01', end_date: dayKey(addDays(NOW, 40)), customer_name: 'منى', phone: '011', price: 600 },
  ];
  // علي: 3 visits a week until 3 weeks ago, then nothing. منى: steady to yesterday.
  const checkins = [];
  for (let w = 0; w < 4; w += 1) for (const d of [0, 2, 4]) checkins.push({ customer_id: 1, ...visit(21 + w * 7 + d) });
  for (let w = 0; w < 8; w += 1) for (const d of [1, 3, 5]) checkins.push({ customer_id: 2, ...visit(w * 7 + d) });
  const renewals = [{ customer_id: 1, start_date: '2026-09-01', end_date: dayKey(addDays(NOW, 8)) }];
  for (let c = 11; c <= 16; c += 1) renewals.push({ customer_id: c, start_date: '2026-01-01', end_date: '2026-01-31' }, { customer_id: c, start_date: '2026-02-04', end_date: '2026-03-06' });
  const hourly = [];
  for (let d = 1; d <= 56; d += 1) for (let h = 10; h <= 22; h += 1) hourly.push({ h: `${dayKey(addDays(NOW, -d))} ${pad(h)}`, orders: h === 18 ? 20 : 6 });
  const routes = [
    ['strftime', hourly],
    ['ORDER BY customer_id, start_date', renewals],
    ['FROM customer_subscriptions cs', subs],
    ['SELECT customer_id, created_at FROM gym_checkins', checkins],
  ];

  test('churn: a member whose visits stopped is flagged, a steady one is not', () => {
    const r = run('subscriptions_gym', routes);
    const c = r.insights.find((i) => i.id === 'churn:1');
    expect(c.data.probability).toBeGreaterThan(0.8);
    expect(c.data.weeklyNow).toBe(0);
    expect(ids(r)).not.toContain('churn:2');
  });

  test('peak hour: the 6 pm crowd is forecast', () => {
    const p = run('subscriptions_gym', routes).insights.find((i) => i.kind === 'peak_hour');
    expect(p.data.hour).toBe(18);
    expect(p.data.expectedEntries).toBeGreaterThan(15);
  });

  test('renewal: uses the gym\'s own renewal habit and the member\'s usual visit slot, and mentions the churn risk', () => {
    const n = run('subscriptions_gym', routes).insights.find((i) => i.id === 'renew:1');
    expect(n.data.habitDays).toBe(4);
    expect(n.data.usualSlot).toMatch(/م$/);
    expect(n.why).toContain('خصم');
  });
});

describe('salon pack', () => {
  let n = 0;
  const appt = (date, over = {}) => ({
    id: ++n, customer_id: null, customer_name: `زبون ${n}`, customer_phone: `p${n}`, stylist_id: null, chair_id: null,
    appointment_date: date, start_time: '14:00', end_time: '18:00', status: 'completed', price: 100, ...over,
  });
  const appts = [];
  // a regular who comes every 30 days; last visit 29 days ago, nothing booked
  for (const d of [89, 59, 29]) appts.push(appt(dayKey(addDays(NOW, -d)), { customer_id: 7, customer_name: 'سعاد', customer_phone: '0100', chair_id: null }));
  // the diary is normally full 2-6 pm on Wednesdays and Thursdays
  for (let k = 1; k <= 8; k += 1) for (const off of [0, 1]) for (const chair of [1, 2]) appts.push(appt(dayKey(addDays(NOW, off - 7 * k)), { chair_id: chair }));
  for (const chair of [1, 2]) appts.push(appt(dayKey(NOW), { chair_id: chair, status: 'booked' })); // today is full, tomorrow is empty
  // stylist 2: 3 of 10 no-shows
  for (let i = 0; i < 10; i += 1) appts.push(appt(dayKey(addDays(NOW, -(2 + i))), { stylist_id: 2, status: i < 3 ? 'no_show' : 'completed' }));

  const sale = (stylist, name, daysAgo, minutes, price) => ({ stylist_id: stylist, name, d: dayKey(addDays(NOW, -daysAgo)), price, minutes });
  const kpi = [];
  for (let d = 1; d <= 5; d += 1) {
    for (let s = 0; s < 3; s += 1) kpi.push(sale(2, 'هدى', d, 60, 100), sale(3, 'ريم', d, 60, 100), sale(1, 'سالم', d, 60, 50));
    for (let s = 0; s < 3; s += 1) kpi.push(sale(2, 'هدى', d + 30, 60, 100), sale(3, 'ريم', d + 30, 60, 100), sale(1, 'سالم', d + 30, 60, 150));
    kpi.push(sale(4, 'نور', d, 30, 80));
  }
  const routes = [
    ['salon_service_sales ss', kpi],
    ['salon_chairs', [{ n: 2 }]],
    ['FROM salon_appointments a', appts],
  ];

  test('rebooking: a regular about to be due with nothing booked', () => {
    const r = run('salon_barbershop', routes).insights.find((i) => i.id === 'rebook:c7');
    expect(r.title).toContain('متوقع يحجز');
    expect(r.data.intervalDays).toBe(30);
  });

  test('chair gaps: tomorrow afternoon is empty although it is usually full, today is not flagged', () => {
    const gaps = run('salon_barbershop', routes).insights.filter((i) => i.kind === 'chair_gap');
    expect(gaps).toHaveLength(1);
    expect(gaps[0].data).toMatchObject({ date: dayKey(addDays(NOW, 1)), fromHour: 14, toHour: 18, bookedPct: 0 });
    expect(gaps[0].why).toContain('سعاد'); // offered to the customer who is due back
  });

  test('stylist scorecard: revenue drop, spare capacity and no-shows', () => {
    const r = run('salon_barbershop', routes);
    expect(ids(r)).toEqual(expect.arrayContaining(['stylist-decline:1', 'stylist-capacity:4', 'stylist-noshow:2']));
    expect(ids(r)).not.toContain('stylist-decline:2');
  });
});
