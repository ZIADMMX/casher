const Database = require('better-sqlite3');
const { SupplierAnomalyGuard } = require('../../../electron/services/intelligence/SupplierAnomalyGuard');

describe('SupplierAnomalyGuard (In-line Anomaly Prevention)', () => {
  let db;
  let guard;

  beforeEach(() => {
    db = new Database(':memory:');
    db.exec(`
      CREATE TABLE purchases (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        supplier_id INTEGER,
        total_amount REAL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );
    `);
    guard = new SupplierAnomalyGuard({ db });
  });

  afterEach(() => {
    db.close();
  });

  test('returns isReliable: false when supplier has fewer than 3 purchases (Cold Start)', () => {
    db.prepare('INSERT INTO purchases (supplier_id, total_amount) VALUES (1, 1000)').run();
    db.prepare('INSERT INTO purchases (supplier_id, total_amount) VALUES (1, 1200)').run();

    const stats = guard.getSupplierStats(1);
    expect(stats.isReliable).toBe(false);
    expect(stats.count).toBe(2);

    const check = guard.verifyPurchaseInvoice({ supplierId: 1, totalAmount: 50000 });
    // Should not flag total as outlier if history is insufficient
    expect(check.warnings.some((w) => w.type === 'INVOICE_TOTAL_OUTLIER')).toBe(false);
  });

  test('flags severe outlier when invoice total is 10x higher than historical median', () => {
    // Insert 10 purchases with median ~3,000
    const amounts = [2800, 3100, 2900, 3000, 3200, 2700, 3300, 3050, 2950, 3150];
    const insert = db.prepare('INSERT INTO purchases (supplier_id, total_amount) VALUES (1, ?)');
    for (const amt of amounts) insert.run(amt);

    const stats = guard.getSupplierStats(1);
    expect(stats.isReliable).toBe(true);
    expect(stats.median).toBe(3025);

    // Normal amount (e.g. 3,500)
    const normalCheck = guard.verifyPurchaseInvoice({
      supplierId: 1,
      totalAmount: 3500,
      items: [{ purchase_price: 100, selling_price: 150 }],
    });
    expect(normalCheck.isAnomaly).toBe(false);

    // Typo amount: 35,000 (10x error)
    const typoCheck = guard.verifyPurchaseInvoice({
      supplierId: 1,
      totalAmount: 35000,
      items: [{ purchase_price: 100, selling_price: 150 }],
    });
    expect(typoCheck.isAnomaly).toBe(true);
    expect(typoCheck.severity).toBe('high');
    const outlierWarning = typoCheck.warnings.find((w) => w.type === 'INVOICE_TOTAL_OUTLIER');
    expect(outlierWarning).toBeDefined();
    expect(outlierWarning.ratio).toBeGreaterThanOrEqual(10);
    expect(outlierWarning.message).toContain('أعلى بـ');
  });

  test('flags negative or zero margin line items', () => {
    const check = guard.verifyPurchaseInvoice({
      supplierId: 1,
      totalAmount: 500,
      items: [
        { purchase_price: 100, selling_price: 80, quantity: 1 }, // selling < purchase
        { purchase_price: 50, selling_price: 50, quantity: 2 },  // selling == purchase
      ],
    });

    expect(check.isAnomaly).toBe(true);
    const marginWarnings = check.warnings.filter((w) => w.type === 'NEGATIVE_OR_ZERO_MARGIN');
    expect(marginWarnings).toHaveLength(2);
    expect(marginWarnings[0].message).toContain('سيسبب خسارة مؤكدة');
  });
});
