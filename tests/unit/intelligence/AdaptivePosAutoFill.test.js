const Database = require('better-sqlite3');
const { AdaptivePosAutoFill } = require('../../../electron/services/intelligence/AdaptivePosAutoFill');

describe('AdaptivePosAutoFill (Adaptive Smart Auto-Fill)', () => {
  let db;
  let autoFill;

  beforeEach(() => {
    db = new Database(':memory:');
    db.exec(`
      CREATE TABLE sales (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        payment_method TEXT,
        warehouse_id INTEGER,
        created_at DATETIME
      );
    `);
    autoFill = new AdaptivePosAutoFill({ db });
  });

  afterEach(() => {
    db.close();
  });

  test('falls back gracefully to cash if no sales history exists', () => {
    const res = autoFill.getSmartPaymentDefault({ now: new Date('2026-11-22T09:00:00Z') });
    expect(res.recommendedPaymentMethod).toBe('cash');
    expect(res.isLearned).toBe(false);
  });

  test('recommends card in evening when card sales constitute dominant share (80%)', () => {
    const insert = db.prepare('INSERT INTO sales (payment_method, created_at) VALUES (?, ?)');
    
    // Insert evening sales (18:00): 8 Card, 2 Cash
    for (let i = 0; i < 8; i++) {
      insert.run('card', '2026-11-22 18:30:00');
    }
    for (let i = 0; i < 2; i++) {
      insert.run('cash', '2026-11-22 18:45:00');
    }

    const eveningTime = new Date('2026-11-22T19:00:00');
    const res = autoFill.getSmartPaymentDefault({ now: eveningTime });

    expect(res.isLearned).toBe(true);
    expect(res.recommendedPaymentMethod).toBe('card');
    expect(res.confidencePercent).toBe(80);
    expect(res.timeBucket).toBe('evening');
  });

  test('recommends cash in morning when cash sales constitute dominant share (90%)', () => {
    const insert = db.prepare('INSERT INTO sales (payment_method, created_at) VALUES (?, ?)');
    
    // Insert morning sales (10:00): 9 Cash, 1 Card
    for (let i = 0; i < 9; i++) {
      insert.run('cash', '2026-11-22 10:15:00');
    }
    for (let i = 0; i < 1; i++) {
      insert.run('card', '2026-11-22 10:45:00');
    }

    const morningTime = new Date('2026-11-22T10:00:00');
    const res = autoFill.getSmartPaymentDefault({ now: morningTime });

    expect(res.isLearned).toBe(true);
    expect(res.recommendedPaymentMethod).toBe('cash');
    expect(res.confidencePercent).toBe(90);
    expect(res.timeBucket).toBe('morning');
  });

  test('selects the most frequent warehouse as smart default', () => {
    const insert = db.prepare('INSERT INTO sales (warehouse_id, created_at) VALUES (?, ?)');
    insert.run(1, '2026-11-22 10:00:00');
    insert.run(2, '2026-11-22 10:05:00');
    insert.run(2, '2026-11-22 10:10:00');
    insert.run(2, '2026-11-22 10:15:00');

    const defaultWarehouse = autoFill.getSmartWarehouseDefault({});
    expect(defaultWarehouse).toBe(2);
  });
});
