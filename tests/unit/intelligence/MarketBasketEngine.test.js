'use strict';

const Database = require('better-sqlite3');
const MarketBasketEngine = require('../../../electron/services/intelligence/MarketBasketEngine');

describe('MarketBasketEngine', () => {
  let db;
  let engine;

  beforeEach(() => {
    db = new Database(':memory:');
    db.exec(`
      CREATE TABLE sales (
        id INTEGER PRIMARY KEY AUTOINCREMENT
      );
      CREATE TABLE sale_items (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        sale_id INTEGER,
        variant_id INTEGER,
        unit_price REAL
      );
      CREATE TABLE product_variants (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        product_id INTEGER,
        barcode TEXT,
        sku TEXT
      );
      CREATE TABLE products (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT,
        barcode TEXT
      );
    `);

    // Insert Products:
    // 10: شاي العروسة
    // 20: سكر أبيض
    // 30: بسكويت شاي
    // 40: زيت قلي
    db.prepare("INSERT INTO products (id, name, barcode) VALUES (10, 'شاي العروسة', '6221001')").run();
    db.prepare("INSERT INTO products (id, name, barcode) VALUES (20, 'سكر أبيض 1ك', '6221002')").run();
    db.prepare("INSERT INTO products (id, name, barcode) VALUES (30, 'بسكويت شاي', '6221003')").run();
    db.prepare("INSERT INTO products (id, name, barcode) VALUES (40, 'زيت قلي', '6221004')").run();

    db.prepare("INSERT INTO product_variants (id, product_id, barcode) VALUES (10, 10, '6221001')").run();
    db.prepare("INSERT INTO product_variants (id, product_id, barcode) VALUES (20, 20, '6221002')").run();
    db.prepare("INSERT INTO product_variants (id, product_id, barcode) VALUES (30, 30, '6221003')").run();
    db.prepare("INSERT INTO product_variants (id, product_id, barcode) VALUES (40, 40, '6221004')").run();

    engine = new MarketBasketEngine({ db, cacheTtlMs: 1000 });
  });

  afterEach(() => {
    db.close();
  });

  it('computes association rules when items frequently appear together', () => {
    // 10 transactions where Tea (10) and Sugar (20) appear together 8 times
    for (let s = 1; s <= 10; s++) {
      db.prepare('INSERT INTO sales (id) VALUES (?)').run(s);
      if (s <= 8) {
        db.prepare('INSERT INTO sale_items (sale_id, variant_id, unit_price) VALUES (?, 10, 25)').run(s);
        db.prepare('INSERT INTO sale_items (sale_id, variant_id, unit_price) VALUES (?, 20, 35)').run(s);
      }
      if (s <= 4) {
        db.prepare('INSERT INTO sale_items (sale_id, variant_id, unit_price) VALUES (?, 30, 10)').run(s);
      }
      if (s > 8) {
        db.prepare('INSERT INTO sale_items (sale_id, variant_id, unit_price) VALUES (?, 40, 50)').run(s);
      }
    }

    const rules = engine.computeRules();
    expect(rules.isReliable).toBe(true);
    expect(rules.totalTransactions).toBe(10);
    expect(rules.rulesCount).toBeGreaterThanOrEqual(1);

    // Rule 10 (Tea) -> 20 (Sugar): appears in all 8 out of 8 transactions of Tea => Confidence 100%
    const teaRules = rules.rulesByItem[10];
    expect(teaRules).toBeDefined();
    expect(teaRules[0].targetVariantId).toBe(20);
    expect(teaRules[0].confidencePercent).toBe(100);
    expect(teaRules[0].rationale).toContain('سكر أبيض');
  });

  it('returns cross-sell recommendations for items in the active cart', () => {
    // Populate transactions: 10 with 20 together 5 times
    for (let s = 1; s <= 10; s++) {
      db.prepare('INSERT INTO sales (id) VALUES (?)').run(s);
      db.prepare('INSERT INTO sale_items (sale_id, variant_id, unit_price) VALUES (?, 10, 25)').run(s);
      if (s <= 6) {
        db.prepare('INSERT INTO sale_items (sale_id, variant_id, unit_price) VALUES (?, 20, 35)').run(s);
      }
    }

    // Cashier has Tea (10) in cart
    const recs = engine.getRecommendations({ cartVariantIds: [10], limit: 2 });
    expect(recs.length).toBeGreaterThan(0);
    expect(recs[0].targetVariantId).toBe(20);
    expect(recs[0].name).toBe('سكر أبيض 1ك');

    // If cashier already added Sugar (20) to cart, it should not recommend Sugar again
    const recsWithBoth = engine.getRecommendations({ cartVariantIds: [10, 20], limit: 2 });
    expect(recsWithBoth.some((r) => r.targetVariantId === 20)).toBe(false);
  });
});
