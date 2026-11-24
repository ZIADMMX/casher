const Database = require('better-sqlite3');
const { DynamicSafetyStockEngine } = require('../../../electron/services/intelligence/DynamicSafetyStockEngine');

describe('DynamicSafetyStockEngine (Dynamic Reorder Point & Safety Stock)', () => {
  let db;
  let engine;

  beforeEach(() => {
    db = new Database(':memory:');
    db.exec(`
      CREATE TABLE sales (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        created_at DATETIME
      );

      CREATE TABLE sale_items (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        sale_id INTEGER,
        variant_id INTEGER,
        quantity REAL
      );

      CREATE TABLE products (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT,
        category_id INTEGER
      );

      CREATE TABLE categories (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT
      );

      CREATE TABLE product_variants (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        product_id INTEGER,
        sku TEXT,
        barcode TEXT,
        size TEXT,
        color TEXT,
        purchase_price REAL,
        selling_price REAL,
        stock_quantity REAL DEFAULT 0
      );

      CREATE TABLE warehouse_stock (
        warehouse_id INTEGER,
        variant_id INTEGER,
        quantity REAL,
        PRIMARY KEY (warehouse_id, variant_id)
      );
    `);

    engine = new DynamicSafetyStockEngine({
      db,
      lookbackDays: 14,
      leadTimeDays: 3,
      serviceLevelZ: 1.65,
    });
  });

  afterEach(() => {
    db.close();
  });

  test('calculates correct daily velocity d, zero safety stock when sales are uniform', () => {
    // Insert 14 sales of exactly 2 units every day for the last 14 days
    // Total sold = 28 units. d = 28 / 14 = 2.0. Standard deviation = 0.
    const insertSale = db.prepare('INSERT INTO sales (created_at) VALUES (datetime(\'now\', \'-\' || ? || \' days\'))');
    const insertItem = db.prepare('INSERT INTO sale_items (sale_id, variant_id, quantity) VALUES (?, 1, 2)');

    for (let day = 0; day < 14; day++) {
      const res = insertSale.run(day);
      insertItem.run(res.lastInsertRowid);
    }

    const metrics = engine.calculateMetricsForVariant(1, 20);

    expect(metrics.dailyVelocity).toBe(2.0);
    expect(metrics.demandStdDev).toBe(0);
    // SS = ⌈1.65 * 0 * √3⌉ = 0
    expect(metrics.safetyStock).toBe(0);
    // ROP = (d * L) + SS = (2 * 3) + 0 = 6
    expect(metrics.reorderPoint).toBe(6);
    // Current stock = 20 -> days remaining = 20 / 2 = 10 days
    expect(metrics.daysRemaining).toBe(10);
    expect(metrics.isLowStock).toBe(false);
    expect(metrics.riskLevel).toBe('HEALTHY');
  });

  test('increases Safety Stock dynamically when sales are volatile', () => {
    // 28 units sold, but all concentrated on only 2 spike days (14 on day 1, 14 on day 7, 0 on other 12 days)
    // Mean = 2.0, but high variance/volatility!
    const insertSale = db.prepare('INSERT INTO sales (created_at) VALUES (datetime(\'now\', \'-\' || ? || \' days\'))');
    const insertItem = db.prepare('INSERT INTO sale_items (sale_id, variant_id, quantity) VALUES (?, 1, ?)');

    const s1 = insertSale.run(1);
    insertItem.run(s1.lastInsertRowid, 14);

    const s2 = insertSale.run(7);
    insertItem.run(s2.lastInsertRowid, 14);

    const metrics = engine.calculateMetricsForVariant(1, 10);

    expect(metrics.dailyVelocity).toBe(2.0);
    expect(metrics.demandStdDev).toBeGreaterThan(4.0);
    // With volatile demand, safety stock is > 10 to cushion sudden spikes
    expect(metrics.safetyStock).toBeGreaterThan(10);
    // ROP = (2 * 3) + SS >= 16
    expect(metrics.reorderPoint).toBeGreaterThanOrEqual(16);
    // Current stock = 10 <= ROP (16), so it is flagged as WARNING/Low Stock
    expect(metrics.isLowStock).toBe(true);
  });

  test('flags CRITICAL when days remaining is less than lead time L (3 days)', () => {
    // Daily velocity = 5 units/day. Current stock = 8 units.
    // Days remaining = 8 / 5 = 1.6 days < 3 days lead time.
    const insertSale = db.prepare('INSERT INTO sales (created_at) VALUES (datetime(\'now\', \'-\' || ? || \' days\'))');
    const insertItem = db.prepare('INSERT INTO sale_items (sale_id, variant_id, quantity) VALUES (?, 1, 5)');

    for (let day = 0; day < 14; day++) {
      const res = insertSale.run(day);
      insertItem.run(res.lastInsertRowid);
    }

    const metrics = engine.calculateMetricsForVariant(1, 8); // 8 units in stock

    expect(metrics.daysRemaining).toBe(1.6);
    expect(metrics.riskLevel).toBe('CRITICAL');
    expect(metrics.isLowStock).toBe(true);
    expect(metrics.suggestedOrderQty).toBeGreaterThan(10);
  });

  test('flags OUT_OF_STOCK immediately when current stock is 0', () => {
    const metrics = engine.calculateMetricsForVariant(1, 0);
    expect(metrics.currentStock).toBe(0);
    expect(metrics.daysRemaining).toBe(0);
    expect(metrics.riskLevel).toBe('OUT_OF_STOCK');
    expect(metrics.isLowStock).toBe(true);
  });

  test('evaluates entire catalog inventory and sorts by highest urgency', () => {
    // Product 1: healthy (stock = 100)
    db.prepare('INSERT INTO products (name) VALUES (\'قميص أبيض\')').run();
    db.prepare('INSERT INTO product_variants (product_id, stock_quantity) VALUES (1, 100)').run();

    // Product 2: out of stock (stock = 0)
    db.prepare('INSERT INTO products (name) VALUES (\'بنطلون جينز\')').run();
    db.prepare('INSERT INTO product_variants (product_id, stock_quantity) VALUES (2, 0)').run();

    const lowStockList = engine.evaluateInventoryStock({ onlyLowStock: true });

    expect(lowStockList).toHaveLength(1);
    expect(lowStockList[0].product_name).toBe('بنطلون جينز');
    expect(lowStockList[0].riskLevel).toBe('OUT_OF_STOCK');
  });
});
