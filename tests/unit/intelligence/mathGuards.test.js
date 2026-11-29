'use strict';

const Database = require('better-sqlite3');
const FraudAndTheftSensor = require('../../../electron/services/intelligence/FraudAndTheftSensor');
const MarketBasketEngine = require('../../../electron/services/intelligence/MarketBasketEngine');
const { DynamicSafetyStockEngine } = require('../../../electron/services/intelligence/DynamicSafetyStockEngine');

describe('Benford test only runs on amounts that can follow Benford', () => {
  const sensor = new FraudAndTheftSensor();

  test('a fixed-price shop (everything 10-60) is not accused of fraud', () => {
    const prices = [10, 20, 25, 30, 50, 60];
    const numbers = Array.from({ length: 300 }, (_, i) => prices[i % prices.length]);
    const r = sensor.evaluateBenfordDistribution({ numbers });
    expect(r.verdict).toBe('NOT_APPLICABLE');
    expect(r.isReliable).toBe(false);
  });

  test('amounts spread over four orders of magnitude are still tested, and natural ones pass', () => {
    const numbers = Array.from({ length: 900 }, (_, i) => 10 ** (0.5 + (4 * i) / 900));
    const r = sensor.evaluateBenfordDistribution({ numbers });
    expect(r.isReliable).toBe(true);
    expect(r.verdict).toBe('BENFORD_COMPLIANT');
  });

  test('invented amounts that span the range but start with 5 are still caught', () => {
    const numbers = Array.from({ length: 300 }, (_, i) => 5 * 10 ** (i % 4));
    expect(sensor.evaluateBenfordDistribution({ numbers }).verdict).toBe('BENFORD_ANOMALY_DETECTED');
  });
});

describe('MarketBasketEngine caps the pairs a huge basket can create', () => {
  test('only the 25 best-selling items of a basket take part in pair counting', () => {
    const db = new Database(':memory:');
    db.exec(`
      CREATE TABLE sales (id INTEGER PRIMARY KEY);
      CREATE TABLE sale_items (id INTEGER PRIMARY KEY AUTOINCREMENT, sale_id INTEGER, variant_id INTEGER, unit_price REAL);
      CREATE TABLE product_variants (id INTEGER PRIMARY KEY, product_id INTEGER, barcode TEXT, sku TEXT);
      CREATE TABLE products (id INTEGER PRIMARY KEY, name TEXT, barcode TEXT);
    `);
    const add = db.prepare('INSERT INTO sale_items (sale_id, variant_id, unit_price) VALUES (?, ?, 10)');
    // 8 invoices of 30 items: items 1-25 are in every invoice, items 26-30 only in 5 of them (still above the minimum support).
    for (let s = 1; s <= 8; s += 1) {
      db.prepare('INSERT INTO sales (id) VALUES (?)').run(s);
      for (let v = 1; v <= 25; v += 1) add.run(s, v);
      if (s <= 5) for (let v = 26; v <= 30; v += 1) add.run(s, v);
    }
    const rules = new MarketBasketEngine({ db }).computeRules({ minConfidence: 0.1 });
    db.close();
    const keys = Object.keys(rules.rulesByItem).map(Number);
    expect(keys.length).toBe(25);
    expect(keys.every((k) => k <= 25)).toBe(true);
    expect(Object.values(rules.rulesByItem).flat().some((r) => r.targetVariantId > 25)).toBe(false);
  });
});

describe('safety stock accounts for late deliveries', () => {
  // 14 days of steady sales: 10 a day with a small wobble.
  const rows = Array.from({ length: 14 }, (_, i) => ({ day_offset: i, qty: i % 2 ? 9 : 11 }));
  const db = { prepare: () => ({ all: () => rows }) };

  test('with no lead-time spread the result is the old formula', () => {
    const e = new DynamicSafetyStockEngine({ db });
    const m = e.calculateMetricsForVariant(1, 100);
    expect(m.safetyStock).toBe(Math.ceil(1.65 * m.demandStdDev * Math.sqrt(3)));
  });

  test('an unreliable supplier raises safety stock by the d^2*sigmaL^2 term', () => {
    const e = new DynamicSafetyStockEngine({ db });
    const steady = e.calculateMetricsForVariant(1, 100);
    const late = e.calculateMetricsForVariant(1, 100, null, 2); // delivery varies by +-2 days
    const expected = Math.ceil(1.65 * Math.sqrt(3 * steady.demandStdDev ** 2 + steady.dailyVelocity ** 2 * 4));
    expect(late.safetyStock).toBe(expected);
    expect(late.safetyStock).toBeGreaterThan(steady.safetyStock * 5);
    expect(late.reorderPoint).toBeGreaterThan(steady.reorderPoint);
  });

  test('the spread can also be set once on the engine', () => {
    const a = new DynamicSafetyStockEngine({ db, leadTimeStdDays: 2 }).calculateMetricsForVariant(1, 100);
    const b = new DynamicSafetyStockEngine({ db }).calculateMetricsForVariant(1, 100, null, 2);
    expect(a.safetyStock).toBe(b.safetyStock);
  });
});

describe('lead time comes from real receipts', () => {
  const sales = Array.from({ length: 14 }, (_, i) => ({ day_offset: i, qty: i % 2 ? 9 : 11 }));
  const dbWith = (days) => ({
    prepare: (sql) => ({ all: () => (sql.includes('ordered_at') ? days.map((d) => ({ d })) : sales) }),
  });

  test('3+ timed receipts replace the default lead time and add their spread', () => {
    const m = new DynamicSafetyStockEngine({ db: dbWith([2, 6, 10]) }).calculateMetricsForVariant(1, 100);
    const plain = new DynamicSafetyStockEngine({ db: dbWith([]) }).calculateMetricsForVariant(1, 100);
    expect(m.leadTimeDays).toBe(6); // mean of 2, 6, 10
    expect(m.safetyStock).toBeGreaterThan(plain.safetyStock);
  });

  test('fewer than 3 receipts keep the default', () => {
    expect(new DynamicSafetyStockEngine({ db: dbWith([2, 9]) }).calculateMetricsForVariant(1, 100).leadTimeDays).toBe(3);
  });
});
