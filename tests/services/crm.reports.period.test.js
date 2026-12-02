jest.mock('../../electron/database/db', () => {
  const Database = require('better-sqlite3');
  const db = new Database(':memory:');
  db.exec(`
    CREATE TABLE users (id INTEGER PRIMARY KEY, username TEXT);
    CREATE TABLE customers (id INTEGER PRIMARY KEY, name TEXT, lead_source TEXT);
    CREATE TABLE crm_leads (id INTEGER PRIMARY KEY, source TEXT, status TEXT, customer_id INTEGER, created_at TEXT);
    CREATE TABLE crm_pipeline_stages (id INTEGER PRIMARY KEY, label TEXT, outcome TEXT, display_order INTEGER);
    CREATE TABLE crm_opportunities (
      id INTEGER PRIMARY KEY, customer_id INTEGER, user_id INTEGER, lead_id INTEGER, expected_value REAL, stage TEXT,
      pipeline_stage_id INTEGER, lost_reason TEXT, probability INTEGER DEFAULT 10, expected_close_date TEXT, created_at TEXT, closed_at TEXT
    );
  `);
  return { db };
});
jest.mock('../../electron/services/print.service', () => ({ printHtml: jest.fn(() => Promise.resolve({ ok: true })) }));

const { db } = require('../../electron/database/db');
const reports = require('../../electron/services/crmReports.service');

const december = { from: '2026-12-01', to: '2026-12-31' };

beforeAll(() => {
  db.exec(`
    INSERT INTO users VALUES (1, 'منى');
    INSERT INTO customers VALUES (1, 'أ', 'معرض');
    INSERT INTO crm_pipeline_stages VALUES (1, 'تفاوض', 'open', 1), (2, 'رابحة', 'won', 2), (3, 'خاسرة', 'lost', 3);
    INSERT INTO crm_leads VALUES
      (1, 'واتساب', 'new', NULL, '2026-12-02 09:00:00'), (2, 'واتساب', 'contacted', NULL, '2026-12-03 09:00:00'),
      (3, 'فيسبوك', 'qualified', NULL, '2026-12-10 09:00:00'), (4, 'واتساب', 'converted', 1, '2026-12-15 09:00:00'),
      (5, 'واتساب', 'converted', 1, '2026-11-05 09:00:00'), (6, 'فيسبوك', 'new', NULL, '2026-11-20 09:00:00');
    INSERT INTO crm_opportunities (id, customer_id, user_id, lead_id, expected_value, stage, pipeline_stage_id, lost_reason, probability, created_at, closed_at) VALUES
      (1, 1, 1, 4, 10000, 'won', 2, NULL, 100, '2026-12-05 10:00:00', '2026-12-20 10:00:00'),
      (2, 1, 1, NULL, 4000, 'lost', 3, 'السعر', 0, '2026-12-06 10:00:00', '2026-12-22 10:00:00'),
      (3, 1, 1, NULL, 20000, 'proposal', 1, NULL, 50, '2026-12-07 10:00:00', NULL),
      (4, 1, 1, NULL, 6000, 'won', 2, NULL, 100, '2026-10-01 10:00:00', '2026-11-10 10:00:00'),
      (5, 1, 1, NULL, 2000, 'lost', 3, 'منافس', 0, '2026-10-01 10:00:00', '2026-11-12 10:00:00'),
      (6, 1, 1, NULL, 3000, 'lost', 3, 'منافس', 0, '2026-10-02 10:00:00', '2026-11-13 10:00:00');
    UPDATE crm_opportunities SET expected_close_date = '2026-12-25' WHERE id = 3;
  `);
});

describe('report for a period', () => {
  test('counts only what happened in the period and compares with the one before it', () => {
    const report = reports.getReport(december);
    expect(report.previousPeriod).toEqual({ from: '2026-10-31', to: '2026-11-30' });
    expect(report.kpis.leadsNew).toEqual({ value: 4, change: 100 }); // 2 -> 4
    expect(report.kpis.leadConversion).toEqual({ value: 25, change: -25 }); // 1/4 vs 1/2, in points
    expect(report.kpis.winRate).toEqual({ value: 50, change: 17 }); // 1 won of 2 closed vs 1 of 3
  });

  test('the funnel steps down from leads to won deals with the step rate', () => {
    expect(reports.getReport(december).funnel).toEqual([
      { key: 'leads', count: 4, rate: null },
      { key: 'contacted', count: 3, rate: 75 },
      { key: 'qualified', count: 2, rate: 67 },
      { key: 'deals', count: 3, rate: 150 },
      { key: 'won', count: 1, rate: 33 },
    ]);
  });

  test('sources, losses and owners are limited to the period', () => {
    const report = reports.getReport(december);
    // the won deal came from lead 4, whose source (واتساب) wins over the customer's recorded source
    expect(report.sources[0]).toMatchObject({ source: 'واتساب', wonValue: 10000, leads: 3, converted: 1 });
    expect(report.sources.some((s) => s.source === 'معرض')).toBe(false);
    expect(report.lossReasons).toEqual([{ reason: 'السعر', count: 1, value: 4000 }]);
    expect(report.lostValue).toBe(4000);
    expect(report.owners[0]).toMatchObject({ name: 'منى', won: 1, lost: 1, wonValue: 10000 });
  });

  test('the monthly series covers six months ending at the period and lines up with last year', () => {
    const { monthly } = reports.getReport(december);
    expect(monthly.map((m) => m.month)).toEqual(['2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12']);
    expect(monthly.find((m) => m.month === '2026-12').current).toBe(10000);
    expect(monthly.find((m) => m.month === '2026-11').current).toBe(6000);
    expect(monthly.every((m) => m.previous === 0)).toBe(true);
  });

  test('the forecast describes the pipeline now, whatever the period', () => {
    expect(reports.getReport({ from: '2026-01-01', to: '2026-01-31' }).forecast).toEqual({ openValue: 20000, weightedValue: 10000, openDeals: 1, closing: { deals: 0, value: 0, weightedValue: 0 } });
  });

  test('the forecast also says what is expected to close inside the period', () => {
    expect(reports.getReport(december).forecast.closing).toEqual({ deals: 1, value: 20000, weightedValue: 10000 });
    expect(reports.getReport({ from: '2027-02-01', to: '2027-02-28' }).forecast.closing.deals).toBe(0);
  });

  test('without a period the report covers all time and has nothing to compare with', () => {
    const report = reports.getReport();
    expect(report.period).toBeNull();
    expect(report.kpis.leadsNew).toEqual({ value: 6, change: null });
  });

  test('a period with no activity shows zeros, not errors', () => {
    const report = reports.getReport({ from: '2025-01-01', to: '2025-01-31' });
    expect(report.kpis.leadsNew.value).toBe(0);
    expect(report.funnel.every((step) => step.count === 0)).toBe(true);
    expect(report.sources).toEqual([]);
  });

  test('rejects half a period, impossible dates, reversed or oversized ranges and injected text', () => {
    expect(() => reports.getReport({ from: '2026-12-01' })).toThrow('غير صحيح');
    expect(() => reports.getReport({ from: '2026-02-30', to: '2026-03-02' })).toThrow('غير صحيح');
    expect(() => reports.getReport({ from: '2026-12-31', to: '2026-12-01' })).toThrow('فترة');
    expect(() => reports.getReport({ from: '2020-01-01', to: '2026-12-31' })).toThrow('فترة');
    expect(() => reports.getReport({ from: "2026-12-01' OR '1'='1", to: '2026-12-31' })).toThrow('غير صحيح');
    expect(() => reports.getReport('december')).toThrow();
  });
});

describe('report output', () => {
  test('the Excel rows hold the sections of the report', () => {
    const rows = reports.reportRows(reports.getReport(december));
    expect(rows.find((r) => r['القسم'] === 'مؤشرات' && r['البند'] === 'عملاء محتملون جدد')['القيمة']).toBe(4);
    expect(rows.some((r) => r['القسم'] === 'أسباب الخسارة' && r['البند'] === 'السعر')).toBe(true);
  });

  test('the printed page shows the figures and escapes text from the data', async () => {
    db.exec("INSERT INTO crm_opportunities (id, customer_id, user_id, expected_value, stage, pipeline_stage_id, lost_reason, created_at, closed_at) VALUES (9, 1, 1, 1, 'lost', 3, '<script>x</script>', '2026-12-08 10:00:00', '2026-12-09 10:00:00')");
    const html = reports.buildReportHtml(reports.getReport(december));
    expect(html).toContain('قمع المبيعات');
    expect(html).not.toContain('<script>x</script>');
    expect(html).toContain('&lt;script&gt;');
    await reports.printReport(december);
    expect(require('../../electron/services/print.service').printHtml).toHaveBeenCalledWith(expect.stringContaining('تقرير CRM'), { silent: false });
  });
});
