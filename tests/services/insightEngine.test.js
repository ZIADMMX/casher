const { InsightEngine } = require('../../electron/services/intelligence/insights/InsightEngine');
const { SectorPack } = require('../../electron/services/intelligence/insights/SectorPack');
const { makeInsight } = require('../../electron/services/intelligence/insights/insightContract');
const { dayKey, addDays } = require('../../electron/services/intelligence/insights/demandModel');

const NOW = new Date(2026, 10, 25, 12); // fixed so the weekday model is deterministic

const variant = (id, over = {}) => ({
  variant_id: id, product_id: over.product_id || id, product_name: `صنف ${id}`, size: null, color: null,
  purchase_price: 60, selling_price: 100, stock: 100, ...over,
});

// Constant daily sales for the whole 56-day window.
const dailySales = (id, perDay, revenue = perDay * 100) => Array.from({ length: 56 }, (_, i) => (
  { variant_id: id, d: dayKey(addDays(NOW, -i)), qty: perDay, revenue }
));

function fakeDb({ catalog = [], sales = [], batches = [] }) {
  return {
    prepare: (sql) => ({
      all: () => (sql.includes('FROM sale_items') ? sales : sql.includes('product_batches') ? batches : sql.includes('FROM product_variants') ? catalog : []),
    }),
  };
}
const engine = (data) => new InsightEngine({ db: fakeDb(data), now: () => NOW });

describe('InsightEngine', () => {
  test('flags a best-seller that will run out before the restock lands as critical', () => {
    const r = engine({ catalog: [variant(1, { stock: 15 })], sales: dailySales(1, 10) }).run('retail');
    const s = r.insights.find((i) => i.kind === 'stockout');
    expect(s.severity).toBe('critical');
    expect(s.data.abc).toBe('A');
    expect(s.data.suggestedQty).toBeGreaterThan(100);
    expect(s.confidence).toBe(1);
  });

  test('does not flag an item with plenty of cover', () => {
    const r = engine({ catalog: [variant(1, { stock: 500 })], sales: dailySales(1, 10) }).run('retail');
    expect(r.insights.filter((i) => i.kind === 'stockout')).toHaveLength(0);
  });

  test('size curve: the size that sells most and runs out first is called out', () => {
    const catalog = [
      variant(1, { product_id: 9, size: 'M', stock: 10 }),
      variant(2, { product_id: 9, size: 'S', stock: 200 }),
      variant(3, { product_id: 9, size: 'L', stock: 200 }),
    ];
    const sales = [...dailySales(1, 3), ...dailySales(2, 0.3), ...dailySales(3, 0.3)];
    const r = engine({ catalog, sales }).run('retail');
    expect(r.insights.some((i) => i.kind === 'size_curve' && i.data.variantId === 1)).toBe(true);
  });

  test('grocery FEFO: units that cannot sell before expiry are quantified, expired batches are critical', () => {
    const batches = [
      { id: 1, variant_id: 1, batch_number: 'A', expiry_date: dayKey(addDays(NOW, 10)), quantity: 100 },
      { id: 2, variant_id: 1, batch_number: 'B', expiry_date: dayKey(addDays(NOW, -2)), quantity: 5 },
    ];
    const r = engine({ catalog: [variant(1, { stock: 105 })], sales: dailySales(1, 2), batches }).run('grocery');
    const live = r.insights.find((i) => i.id === 'expiry:1');
    expect(live.data.atRiskUnits).toBeGreaterThan(70); // ~20 sellable of 100
    expect(live.data.suggestedDiscountPct).toBeGreaterThan(0);
    expect(live.data.suggestedDiscountPct).toBeLessThanOrEqual(40); // capped by the 40% margin
    expect(r.insights.find((i) => i.id === 'expiry:2').severity).toBe('critical');
  });

  test('a fast item with a near date is not flagged', () => {
    const batches = [{ id: 1, variant_id: 1, batch_number: 'A', expiry_date: dayKey(addDays(NOW, 10)), quantity: 20 }];
    const r = engine({ catalog: [variant(1, { stock: 20 })], sales: dailySales(1, 10), batches }).run('grocery');
    expect(r.insights.filter((i) => i.kind === 'expiry_loss')).toHaveLength(0);
  });

  test('a sector without its own pack still gets the common checks and does not throw', () => {
    expect(engine({}).run('law_firm')).toMatchObject({ supported: true, insights: [] });
  });

  test('one failing detector does not take the others down', () => {
    const good = () => [{ id: 'x', sector: 's', kind: 'k', severity: 'info', title: 't', why: 'w', impactEGP: 1, confidence: 1 }];
    class TestPack extends SectorPack {
      get sector() { return 's'; }

      detectors() { return [() => { throw new Error('boom'); }, good]; }
    }
    const e = new InsightEngine({ db: fakeDb({}), now: () => NOW, packs: [new TestPack()] });
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    const r = e.run('s');
    expect(r.insights).toHaveLength(1);
    expect(r.summary.failedDetectors).toBe(1);
  });

  test('contract rejects out-of-range confidence', () => {
    expect(() => makeInsight({ id: 'a', sector: 's', kind: 'k', severity: 'info', title: 't', why: 'w', impactEGP: 1, confidence: 2 })).toThrow();
  });
});
