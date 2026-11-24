const Database = require('better-sqlite3');
const { TelemetryStore } = require('../../../electron/services/intelligence/infrastructure/TelemetryStore');
const { migrateIntelligenceTables } = require('../../../electron/database/migrations/intelligence');

describe('TelemetryStore Infrastructure', () => {
  let db;
  let store;

  beforeEach(() => {
    db = new Database(':memory:');
    migrateIntelligenceTables(db);
    store = new TelemetryStore({ db });
  });

  afterEach(() => {
    db.close();
  });

  test('successfully records a valid event', () => {
    const success = store.recordEvent({
      userId: 1,
      actionType: 'screen:reports_sales',
      entityType: 'report',
      entityId: 'daily',
      metadata: { filter: 'today', export: 'pdf' },
    });

    expect(success).toBe(true);

    const events = store.getRecentEvents({ userId: 1 });
    expect(events).toHaveLength(1);
    expect(events[0].actionType).toBe('screen:reports_sales');
    expect(events[0].entityType).toBe('report');
    expect(events[0].metadata).toEqual({ filter: 'today', export: 'pdf' });
  });

  test('safely rejects invalid events without throwing an exception', () => {
    expect(store.recordEvent(null)).toBe(false);
    expect(store.recordEvent({})).toBe(false);
    expect(store.recordEvent({ actionType: '' })).toBe(false);
  });

  test('records multiple events in a fast batch transaction', () => {
    const batch = [
      { userId: 1, actionType: 'product:create', metadata: { price: 50 } },
      { userId: 1, actionType: 'barcode:print', metadata: { copies: 2 } },
      { userId: 2, actionType: 'sale:create', metadata: { total: 100 } },
    ];

    const inserted = store.recordEventsBatch(batch);
    expect(inserted).toBe(3);

    const user1Events = store.getRecentEvents({ userId: 1 });
    expect(user1Events).toHaveLength(2);
  });

  test('retrieves sequential action pairs within time window', () => {
    // Insert event 1 at T0
    store.recordEvent({
      userId: 1,
      actionType: 'invoice:create',
      timestamp: '2026-11-22 10:00:00',
    });

    // Insert event 2 at T0 + 10s
    store.recordEvent({
      userId: 1,
      actionType: 'invoice:pay',
      timestamp: '2026-11-22 10:00:10',
    });

    const pairs = store.getSequentialPairs({ userId: 1, maxIntervalSeconds: 60 });
    expect(pairs).toHaveLength(1);
    expect(pairs[0].from_action).toBe('invoice:create');
    expect(pairs[0].to_action).toBe('invoice:pay');
    expect(pairs[0].duration_seconds).toBe(10);
  });

  test('retrieves historical numeric values for anomaly testing', () => {
    store.recordEvent({
      userId: 1,
      actionType: 'purchase:invoice',
      entityType: 'supplier_bill',
      metadata: { amount: 1500 },
    });
    store.recordEvent({
      userId: 1,
      actionType: 'purchase:invoice',
      entityType: 'supplier_bill',
      metadata: { amount: 2200 },
    });

    const amounts = store.getNumericHistory({
      actionType: 'purchase:invoice',
      entityType: 'supplier_bill',
      metricField: 'amount',
    });

    expect(amounts).toEqual([2200, 1500]);
  });

  test('prunes excess records to keep DB lean', () => {
    for (let i = 1; i <= 10; i++) {
      store.recordEvent({
        userId: 1,
        actionType: `action_${i}`,
      });
    }

    // Cap total records to 5
    store.prune({ retentionDays: 365, maxRecords: 5 });

    const remaining = store.getRecentEvents({ limit: 20 });
    expect(remaining.length).toBeLessThanOrEqual(5);
  });
});
