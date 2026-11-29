const { InsightEngine } = require('../../electron/services/intelligence/insights/InsightEngine');
const { dayKey, addDays } = require('../../electron/services/intelligence/insights/demandModel');

const NOW = new Date(2026, 10, 25, 12); // Wednesday noon, fixed

// Routes each query to canned rows by a token that only that query contains.
function routerDb(routes) {
  return {
    prepare: (sql) => ({
      all: () => {
        const hit = routes.find(([token]) => sql.includes(token));
        return hit ? hit[1] : [];
      },
    }),
  };
}
const run = (sector, routes, opts = {}) => new InsightEngine({ db: routerDb(routes), now: () => NOW, ...opts }).run(sector);
const pad = (n) => String(n).padStart(2, '0');
const sqlUtc = (d) => d.toISOString().slice(0, 19).replace('T', ' ');
const variant = (id, over = {}) => ({ variant_id: id, product_id: id, product_name: `صنف ${id}`, size: null, color: null, purchase_price: 0, selling_price: 100, stock: 50, ...over });
const sales = (id, perDay) => Array.from({ length: 56 }, (_, i) => ({ variant_id: id, d: dayKey(addDays(NOW, -i)), qty: perDay, revenue: perDay * 100 }));

describe('restaurant pack', () => {
  const hours = [];
  const prep = [];
  for (let i = 1; i <= 56; i += 1) {
    const day = addDays(NOW, -i);
    for (let h = 10; h <= 23; h += 1) hours.push({ h: `${dayKey(day)} ${pad(h)}`, orders: h === 20 ? 14 : 4, revenue: h === 20 ? 2800 : 800 });
    if (i <= 30) {
      for (const [h, min] of [[20, 25], [13, 8], [13, 8]]) {
        const ready = new Date(day.getFullYear(), day.getMonth(), day.getDate(), h, 30);
        prep.push({ sale_id: prep.length, started: sqlUtc(new Date(ready.getTime() - min * 60000)), ready: sqlUtc(ready) });
      }
    }
  }

  test('forecasts the 8 pm rush and the longer prep time it causes', () => {
    const r = run('cafe_restaurant', [['kitchen_status_events', prep], ['strftime', hours]]);
    const rush = r.insights.find((i) => i.kind === 'rush_forecast');
    expect(rush.data.hour).toBe(20);
    expect(rush.data.expectedOrders).toBeGreaterThan(12);
    const p = r.insights.find((i) => i.kind === 'prep_time');
    expect(p.data.predictedMin).toBeGreaterThan(p.data.typicalMin * 1.3);
  });

  test('menu engineering classifies plowhorse, puzzle and dog; stars stay silent', () => {
    const menu = [[1, 5, 40], [2, 5, 50], [3, 0.2, 30], [4, 0.2, 55], [5, 0.2, 55], [6, 0.2, 55]];
    const catalog = menu.map(([id, , cost]) => variant(id, { purchase_price: cost, selling_price: id === 2 ? 60 : id >= 4 ? 60 : 100 }));
    const r = run('cafe_restaurant', [['sale_items', menu.flatMap(([id, d]) => sales(id, d))], ['product_variants pv', catalog]]);
    const classes = Object.fromEntries(r.insights.filter((i) => i.kind === 'menu_engineering').map((i) => [i.data.variantId, i.data.class]));
    expect(classes[2]).toBe('plowhorse');
    expect(classes[3]).toBe('puzzle');
    expect(classes[4]).toBe('dog');
    expect(classes[1]).toBeUndefined();
  });

  test('flags a recipe whose food cost is too high, and a recipe with an unpriced ingredient', () => {
    const catalog = [variant(7), variant(8)];
    const r = run('cafe_restaurant', [
      ['recipe_items', [{ variant_id: 7, quantity: 2, price: 20 }, { variant_id: 8, quantity: 1, price: 0 }]],
      ['sale_items', sales(7, 3)], ['product_variants pv', catalog],
    ]);
    const f = r.insights.find((i) => i.id === 'foodcost:7');
    expect(f.data.foodCostPct).toBe(40);
    expect(f.data.suggestedPrice).toBeGreaterThan(100);
    expect(f.data.suggestedPrice).toBeLessThanOrEqual(115);
    expect(r.insights.some((i) => i.id === 'foodcost:missing')).toBe(true);
  });
});

describe('auto workshop pack', () => {
  const rules = [{ kind: 'تغيير زيت', interval_km: 5000, interval_months: 6, active: true }];

  test('projects the odometer at the car\'s own rate and finds a service due before the logged km says so', () => {
    // a clean 40 km/day line ending at 89600 km ten days ago
    const line = [30, 20, 10].map((ago) => ({ vehicle_id: 1, km: 90000 - ago * 40, read_at: dayKey(addDays(NOW, -ago)) }));
    const r = run('auto_workshop', [
      ['FROM vehicles', [{ id: 1, plate: 'أ ب ج 123', make: 'تويوتا', model: 'كورولا', odometer: 89600, created_at: '2025-01-01', customer_name: 'أحمد' }]],
      ['odometer_readings', line],
      ['service_reminders', [{ vehicle_id: 1, kind: 'تغيير زيت', done_at: '2026-10-01', due_odometer: 85500 }]],
      ['AVG(t)', [{ avg: 800 }]],
    ], { rules });
    const s = r.insights.find((i) => i.kind === 'service_due');
    expect(s.data.basis).toBe('km');
    expect(s.data.estimatedOdometer).toBeGreaterThan(89600); // projected past the stale logged reading
    expect(s.data.daysUntilDue).toBeLessThanOrEqual(14);
    expect(s.impactEGP).toBe(800);
  });

  test('suggests a part that usually travels with one already on an open order, only when lift is real', () => {
    const line = (oid, variant_id, status) => ({ oid, variant_id, description: `قطعة ${variant_id}`, unit_price: 50, status });
    const rows = [];
    for (let o = 1; o <= 8; o += 1) rows.push(line(o, 10, 'delivered'), line(o, 11, 'delivered'));
    for (let o = 9; o <= 12; o += 1) rows.push(line(o, 10, 'delivered'));
    for (let o = 13; o <= 20; o += 1) rows.push(line(o, 12, 'delivered'));
    rows.push(line(100, 10, 'in_progress'));
    const r = run('auto_workshop', [['work_order_lines l', rows]], { rules: [] });
    const s = r.insights.find((i) => i.kind === 'related_part');
    expect(s.data).toMatchObject({ workOrderId: 100, variantId: 11 });
    expect(s.data.lift).toBeGreaterThan(1.5);
    expect(r.insights.filter((i) => i.kind === 'related_part')).toHaveLength(1);
  });

  test('flags an overloaded mechanic and a clearly slower one', () => {
    const done = (m, hours, n) => Array.from({ length: n }, (_, i) => ({ id: `${m}${i}`, mechanic: m, status: 'delivered', opened_at: '2026-11-20 08:00:00', closed_at: `2026-11-20 ${pad(8 + hours)}:00:00`, labor: 200 }));
    const open = Array.from({ length: 6 }, (_, i) => ({ id: `o${i}`, mechanic: 'سمير', status: 'in_progress', opened_at: '2026-11-24 08:00:00', closed_at: null, labor: 0 }));
    const r = run('auto_workshop', [['o.mechanic', [...done('سمير', 4, 5), ...done('مصطفى', 4, 5), ...done('هشام', 12, 5), ...open]]], { rules: [] });
    expect(r.insights.some((i) => i.id === 'tech-load:سمير')).toBe(true);
    expect(r.insights.some((i) => i.id === 'tech-slow:هشام')).toBe(true);
    expect(r.insights.some((i) => i.id === 'tech-slow:مصطفى')).toBe(false);
  });
});
