jest.mock('../../electron/database/db', () => {
  const Database = require('better-sqlite3');
  const db = new Database(':memory:');
  db.exec(`
    CREATE TABLE users (id INTEGER PRIMARY KEY, username TEXT);
    CREATE TABLE customers (id INTEGER PRIMARY KEY, name TEXT, lead_source TEXT);
    CREATE TABLE crm_leads (id INTEGER PRIMARY KEY, source TEXT, status TEXT, customer_id INTEGER, created_at TEXT DEFAULT '2026-12-05 10:00:00');
    CREATE TABLE crm_pipeline_stages (id INTEGER PRIMARY KEY, label TEXT, outcome TEXT, display_order INTEGER);
    CREATE TABLE crm_opportunities (
      id INTEGER PRIMARY KEY, customer_id INTEGER, user_id INTEGER, lead_id INTEGER,
      expected_value REAL, stage TEXT, pipeline_stage_id INTEGER, lost_reason TEXT, probability INTEGER DEFAULT 10, expected_close_date TEXT,
      created_at TEXT DEFAULT '2026-12-05 10:00:00', closed_at TEXT
    );
  `);
  return { db };
});

const { db } = require('../../electron/database/db');
const { getCrmReport } = require('../../electron/repositories/crm/reports');

describe('getCrmReport', () => {
  beforeAll(() => {
    db.exec(`
      INSERT INTO users VALUES (1, 'منى'), (2, 'كريم');
      INSERT INTO customers VALUES (1, 'أ', NULL), (2, 'ب', 'معرض');
      INSERT INTO crm_leads (id, source, status, customer_id) VALUES (1, 'واتساب', 'converted', 1), (2, 'واتساب', 'new', NULL), (3, 'فيسبوك', 'new', NULL);
      INSERT INTO crm_pipeline_stages VALUES (1, 'تفاوض', 'open', 1), (2, 'رابحة', 'won', 2), (3, 'خاسرة', 'lost', 3);
      INSERT INTO crm_opportunities (id, customer_id, user_id, lead_id, expected_value, stage, pipeline_stage_id, lost_reason) VALUES
        (1, 1, 1, 1, 10000, 'won', 2, NULL),
        (2, 2, 2, NULL, 5000, 'won', 2, NULL),
        (3, 1, 1, NULL, 8000, 'lost', 3, 'السعر'),
        (4, 1, 2, NULL, 20000, 'proposal', 1, NULL),
        (5, 2, NULL, NULL, 1000, 'lost', 3, '  ');
    `);
  });

  test('lead conversion is converted over all leads', () => {
    expect(getCrmReport().leads).toEqual({ total: 3, converted: 1, conversionRate: 33 });
  });

  test('stage value sums every deal in the stage', () => {
    const stages = getCrmReport().stages;
    expect(stages.find((s) => s.label === 'تفاوض')).toMatchObject({ count: 1, value: 20000 });
    expect(stages.find((s) => s.label === 'خاسرة')).toMatchObject({ count: 2, value: 9000 });
  });

  test('forecast weighs open deals by probability', () => {
    // the only open deal is 20,000 at the default 10%
    expect(getCrmReport().forecast).toEqual({ openValue: 20000, weightedValue: 2000, openDeals: 1, closing: { deals: 0, value: 0, weightedValue: 0 } });
  });

  test('owners are ranked by won value with win rate over closed deals', () => {
    const [first, second] = getCrmReport().owners;
    expect(first).toMatchObject({ name: 'منى', won: 1, lost: 1, wonValue: 10000, winRate: 50 });
    expect(second).toMatchObject({ name: 'كريم', wonValue: 5000, winRate: 100 });
  });

  test('best source is by won revenue, falling back to the customer source', () => {
    const report = getCrmReport();
    expect(report.sources[0]).toMatchObject({ source: 'واتساب', wonValue: 10000, conversionRate: 50 });
    expect(report.sources.find((s) => s.source === 'معرض').wonValue).toBe(5000);
    expect(report.bestSource).toBe('واتساب');
  });

  test('loss reasons group blanks as "بدون سبب"', () => {
    expect(getCrmReport().lossReasons).toEqual([
      { reason: 'السعر', count: 1, value: 8000 },
      { reason: 'بدون سبب', count: 1, value: 1000 },
    ]);
  });
});
