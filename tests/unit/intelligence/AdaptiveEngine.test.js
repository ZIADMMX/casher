const Database = require('better-sqlite3');
const { AdaptiveEngine } = require('../../../electron/services/intelligence/AdaptiveEngine');
const { TelemetryStore } = require('../../../electron/services/intelligence/infrastructure/TelemetryStore');
const { migrateIntelligenceTables } = require('../../../electron/database/migrations/intelligence');

describe('AdaptiveEngine Orchestrator', () => {
  let db;
  let engine;

  beforeEach(() => {
    db = new Database(':memory:');
    migrateIntelligenceTables(db);
    const telemetryStore = new TelemetryStore({ db });
    engine = new AdaptiveEngine({ telemetryStore });
  });

  afterEach(() => {
    db.close();
  });

  test('records events safely without throwing', () => {
    expect(() => {
      engine.trackEvent({
        userId: 1,
        actionType: 'pos:open',
        metadata: { terminal: 'station-1' },
      });
    }).not.toThrow();
  });

  test('trains workflow model from telemetry pairs and predicts next action', async () => {
    // Simulate routine: stock:adjustment -> inventory:audit (repeated 4 times)
    for (let i = 0; i < 4; i++) {
      engine.trackEvent({
        userId: 1,
        actionType: 'stock:adjustment',
        timestamp: `2026-11-22 10:0${i}:00`,
      });
      engine.trackEvent({
        userId: 1,
        actionType: 'inventory:audit',
        timestamp: `2026-11-22 10:0${i}:15`,
      });
    }

    await engine.refreshModels({ userId: 1 });

    const recommendations = await engine.getSmartRecommendations({
      userId: 1,
      currentAction: 'stock:adjustment',
      limit: 3,
    });

    expect(recommendations.length).toBeGreaterThan(0);
    const predicted = recommendations.find((r) => r.type === 'predicted_next');
    expect(predicted).toBeDefined();
    expect(predicted.action).toBe('inventory:audit');
    expect(predicted.confidence).toBeGreaterThanOrEqual(80);
  });

  test('evaluates financial metric anomalies through the engine', async () => {
    // Populate historic purchase amounts ~1,000
    for (const amt of [950, 1020, 980, 1050, 990, 1010, 1000, 970, 1030]) {
      engine.trackEvent({
        userId: 1,
        actionType: 'purchase:bill',
        entityType: 'supplier',
        metadata: { amount: amt },
      });
    }

    // Normal amount
    const normalCheck = await engine.checkMetricAnomaly({
      actionType: 'purchase:bill',
      entityType: 'supplier',
      value: 1050,
      metricField: 'amount',
    });
    expect(normalCheck.isAnomaly).toBe(false);

    // Typo outlier (e.g. 15,000 instead of 1,500)
    const anomalyCheck = await engine.checkMetricAnomaly({
      actionType: 'purchase:bill',
      entityType: 'supplier',
      value: 15000,
      metricField: 'amount',
    });
    expect(anomalyCheck.isAnomaly).toBe(true);
    expect(anomalyCheck.severity).toBe('high');
    expect(anomalyCheck.message).toContain('أعلى بكثير');
  });

  test('gracefully recovers when underlying operations fail (Circuit Breaker safety)', async () => {
    // Force a broken telemetry store
    const brokenEngine = new AdaptiveEngine({
      telemetryStore: {
        getRecentEvents: () => {
          throw new Error('Database disk I/O error');
        },
        getSequentialPairs: () => {
          throw new Error('Database disk I/O error');
        },
      },
    });

    // Should NOT throw an error, should return safe fallback empty array
    const recs = await brokenEngine.getSmartRecommendations({ userId: 1 });
    expect(recs).toEqual([]);
  });
});
