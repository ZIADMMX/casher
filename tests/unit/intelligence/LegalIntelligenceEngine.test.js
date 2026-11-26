'use strict';

const Database = require('better-sqlite3');
const LegalIntelligenceEngine = require('../../../electron/services/intelligence/LegalIntelligenceEngine');

describe('LegalIntelligenceEngine', () => {
  let db;
  let engine;

  beforeEach(() => {
    db = new Database(':memory:');
    db.exec(`
      CREATE TABLE legal_cases (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        case_number TEXT NOT NULL,
        court_name TEXT NOT NULL,
        verdict_date TEXT,
        case_type TEXT DEFAULT 'civil',
        contract_amount REAL DEFAULT 0,
        paid_amount REAL DEFAULT 0,
        hourly_rate REAL DEFAULT 0,
        status TEXT DEFAULT 'active'
      );

      CREATE TABLE court_sessions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        case_id INTEGER NOT NULL,
        session_date TEXT NOT NULL,
        status TEXT DEFAULT 'scheduled'
      );

      CREATE TABLE lawyer_time_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        case_id INTEGER NOT NULL,
        lawyer_id INTEGER NOT NULL,
        hours REAL NOT NULL,
        hourly_rate REAL DEFAULT 0,
        total_amount REAL DEFAULT 0,
        activity_description TEXT,
        date TEXT
      );

      CREATE TABLE case_financials (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        case_id INTEGER NOT NULL,
        type TEXT NOT NULL,
        amount REAL NOT NULL,
        paid_by_client INTEGER DEFAULT 1
      );
    `);

    engine = new LegalIntelligenceEngine({ db });
  });

  afterEach(() => {
    db.close();
  });

  describe('Statutory Appeal Deadlines Engine', () => {
    it('accurately resolves statutory timeframes by jurisdiction and law', () => {
      expect(engine.getStatutoryLimitDays('civil')).toBe(40);
      expect(engine.getStatutoryLimitDays('استئناف مدني')).toBe(40);
      expect(engine.getStatutoryLimitDays('misdemeanor')).toBe(10);
      expect(engine.getStatutoryLimitDays('جنح')).toBe(10);
      expect(engine.getStatutoryLimitDays('cassation')).toBe(60);
      expect(engine.getStatutoryLimitDays('نقض')).toBe(60);
      expect(engine.getStatutoryLimitDays('urgent')).toBe(15);
      expect(engine.getStatutoryLimitDays('مستعجل')).toBe(15);
    });

    it('extends deadline to Sunday if final statutory day lands on Friday or Saturday', () => {
      // Friday test date: 2026-11-27 is a Friday
      const friday = new Date(2026, 10, 27); // Month is 0-indexed, 10 = November
      expect(friday.getDay()).toBe(5); // Friday

      const adjusted = engine.adjustForJudicialRecess(friday);
      expect(adjusted.getDay()).toBe(0); // Sunday
    });

    it('uses the case type keys the app stores: criminal is the short 10-day period, a partial court is the normal 40', () => {
      expect(engine.getStatutoryLimitDays('criminal')).toBe(10);
      expect(engine.getStatutoryLimitDays('جنائي وجنح')).toBe(10);
      expect(engine.getStatutoryLimitDays('civil')).toBe(40);
      expect(engine.getStatutoryLimitDays('commercial')).toBe(40);
      expect(engine.getStatutoryLimitDays('labor')).toBe(40);
      expect(engine.getStatutoryLimitDays('family')).toBe(40);
      expect(engine.getStatutoryLimitDays('محكمة جزئية')).toBe(40);
    });

    it('counts calendar days from the day after the verdict and keeps the safe date when it lands on a weekend', () => {
      // 2026-10-18 + 40 days = Friday 2026-11-27: the alert stays on the Friday, the extension is shown next to it.
      const res = engine.calculateStatutoryDeadlines({ verdictDate: '2026-10-18', caseType: 'civil', status: 'judged' });
      expect(res.deadlineDate).toBe('2026-11-27');
      expect(res.extendedDate).toBe('2026-11-29'); // Sunday: Saturday is a court weekend too
      expect(res.extensionReason).toBe('يوم الجمعة');
      expect(res.legalRule).toContain('احتياطاً');

      const plain = engine.calculateStatutoryDeadlines({ verdictDate: '2026-10-19', caseType: 'civil', status: 'judged' });
      expect(plain.deadlineDate).toBe('2026-11-28'); // Saturday
      const weekday = engine.calculateStatutoryDeadlines({ verdictDate: '2026-10-20', caseType: 'civil', status: 'judged' });
      expect(weekday.deadlineDate).toBe('2026-11-29');
      expect(weekday.extendedDate).toBeNull();
    });

    it('also points at the next working day after an office-wide holiday, and ignores a single-resource leave', () => {
      db.exec(`CREATE TABLE appointment_holidays (id INTEGER PRIMARY KEY, resource_id INTEGER, start_date TEXT, end_date TEXT, start_time TEXT, end_time TEXT, name TEXT)`);
      db.prepare("INSERT INTO appointment_holidays (resource_id, start_date, end_date, name) VALUES (NULL, '2026-12-01', '2026-12-02', 'عطلة رسمية')").run();
      db.prepare("INSERT INTO appointment_holidays (resource_id, start_date, end_date, name) VALUES (7, '2026-12-03', '2026-12-03', 'إجازة محامي')").run();
      // 2026-10-22 + 40 = Tuesday 2026-12-01 (holiday) -> Wednesday 2026-12-02 is a holiday too -> Thursday 2026-12-03 (a lawyer's leave does not count)
      const res = engine.calculateStatutoryDeadlines({ verdictDate: '2026-10-22', caseType: 'civil', status: 'judged' });
      expect(res.deadlineDate).toBe('2026-12-01');
      expect(res.extendedDate).toBe('2026-12-03');
      expect(res.extensionReason).toContain('عطلة رسمية');
    });

    it('refuses an impossible verdict date', () => {
      expect(engine.calculateStatutoryDeadlines({ verdictDate: '2026-02-30', status: 'judged' }).status).toBe('INVALID_VERDICT_DATE');
    });

    it('returns satisfied/dismissed when case is already appealed or officially closed', () => {
      const resAppealed = engine.calculateStatutoryDeadlines({ status: 'appealed' });
      expect(resAppealed.isReliable).toBe(true);
      expect(resAppealed.isDismissed).toBe(true);
      expect(resAppealed.isAppealed).toBe(true);

      const resClosed = engine.calculateStatutoryDeadlines({ status: 'closed' });
      expect(resClosed.isDismissed).toBe(true);
    });

    it('flags CRITICAL_DEADLINE when appeal deadline is <= 5 days away', () => {
      const now = new Date();
      // Civil case: 40 days statutory limit.
      // If verdict was issued 37 days ago, approx 3 days remain.
      const verdict = new Date(now.getTime() - 37 * 86400000);
      const verdictStr = verdict.toISOString().split('T')[0];

      const res = engine.calculateStatutoryDeadlines({
        verdictDate: verdictStr,
        caseType: 'civil',
        status: 'judged',
      });

      expect(res.isReliable).toBe(true);
      expect(res.isCritical).toBe(true);
      expect(res.severity).toBe('CRITICAL');
      expect(res.daysRemaining).toBeLessThanOrEqual(5);
    });

    it('flags EXPIRED when statutory deadline has elapsed', () => {
      const now = new Date();
      // Misdemeanor: 10 days limit. Verdict 15 days ago -> expired!
      const verdict = new Date(now.getTime() - 15 * 86400000);
      const verdictStr = verdict.toISOString().split('T')[0];

      const res = engine.calculateStatutoryDeadlines({
        verdictDate: verdictStr,
        caseType: 'misdemeanor',
        status: 'judged',
      });

      expect(res.isReliable).toBe(true);
      expect(res.status).toBe('EXPIRED');
      expect(res.severity).toBe('CRITICAL');
      expect(res.isCritical).toBe(true);
      expect(res.daysRemaining).toBeLessThan(0);
    });
  });

  describe('Case Profitability Index', () => {
    it('correctly calculates HIGHLY_PROFITABLE case margin', () => {
      db.prepare(`
        INSERT INTO legal_cases (id, case_number, court_name, contract_amount, status)
        VALUES (101, '452/2026', 'شمال القاهرة', 30000, 'active')
      `).run();

      // Log 10 hours of work at 300 EGP/hr = 3000 EGP
      db.prepare(`
        INSERT INTO lawyer_time_logs (case_id, lawyer_id, hours, hourly_rate, total_amount, activity_description, date)
        VALUES (101, 1, 10, 300, 3000, 'إعداد صحيفة الدعوى', '2026-11-10')
      `).run();

      // 2 attended sessions (2 * 200 = 400 EGP)
      db.prepare("INSERT INTO court_sessions (case_id, session_date, status) VALUES (101, '2026-11-12', 'attended')").run();
      db.prepare("INSERT INTO court_sessions (case_id, session_date, status) VALUES (101, '2026-11-18', 'attended')").run();

      // Firm out-of-pocket expense: 600 EGP
      db.prepare(`
        INSERT INTO case_financials (case_id, type, amount, paid_by_client)
        VALUES (101, 'court_fee', 600, 0)
      `).run();

      // Total Cost = 3000 + 400 + 600 = 4000 EGP
      // Revenue = 30000 EGP
      // Net Profit = 26000 EGP (86.7% margin)
      const res = engine.evaluateCaseProfitability({ caseId: 101 });

      expect(res.isReliable).toBe(true);
      expect(res.totalCost).toBe(4000);
      expect(res.netProfit).toBe(26000);
      expect(res.profitMarginPercent).toBe(86.7);
      expect(res.profitabilityStatus).toBe('HIGHLY_PROFITABLE');
      expect(res.severity).toBe('NORMAL');
    });

    it('identifies LOSS_MAKING case when lawyer hours and expenses exceed contract fees', () => {
      db.prepare(`
        INSERT INTO legal_cases (id, case_number, court_name, contract_amount, status)
        VALUES (102, '99/2026', 'محكمة الجيزة', 5000, 'active')
      `).run();

      // Log 25 hours at 250 EGP = 6250 EGP (Already exceeds 5000 EGP contract!)
      db.prepare(`
        INSERT INTO lawyer_time_logs (case_id, lawyer_id, hours, hourly_rate, total_amount, activity_description, date)
        VALUES (102, 1, 25, 250, 6250, 'جلسات تحقيق مطولة ودفاع', '2026-11-05')
      `).run();

      const res = engine.evaluateCaseProfitability({ caseId: 102 });

      expect(res.isReliable).toBe(true);
      expect(res.netProfit).toBeLessThan(0);
      expect(res.profitabilityStatus).toBe('LOSS_MAKING');
      expect(res.severity).toBe('CRITICAL');
      expect(res.diagnosis).toContain('قضية خاسرة');
    });

    it('handles non-existent case safely without crashing', () => {
      const res = engine.evaluateCaseProfitability({ caseId: 999999 });
      expect(res.isReliable).toBe(false);
      expect(res.status).toBe('CASE_NOT_FOUND');
    });
  });

  describe('Firm-wide Critical Deadlines Query', () => {
    it('retrieves only judged cases approaching appeal deadlines', () => {
      const now = new Date();
      // Case A: Judged 38 days ago (Civil, 40d -> ~2 days remaining -> Critical)
      const vDateA = new Date(now.getTime() - 38 * 86400000).toISOString().split('T')[0];
      db.prepare(`
        INSERT INTO legal_cases (id, case_number, court_name, case_type, verdict_date, status)
        VALUES (1, '101/2026', 'شمال القاهرة', 'civil', ?, 'judged')
      `).run(vDateA);

      // Case B: Active (no judgment yet)
      db.prepare(`
        INSERT INTO legal_cases (id, case_number, court_name, case_type, status)
        VALUES (2, '102/2026', 'جنح مدينة نصر', 'misdemeanor', 'active')
      `).run();

      // Case C: Judged but already appealed
      db.prepare(`
        INSERT INTO legal_cases (id, case_number, court_name, case_type, verdict_date, status)
        VALUES (3, '103/2026', 'استئناف القاهرة', 'civil', ?, 'appealed')
      `).run(vDateA);

      const list = engine.getFirmCriticalDeadlines();
      expect(list.length).toBe(1);
      expect(list[0].caseNumber).toBe('101/2026');
      expect(list[0].isCritical).toBe(true);
    });
  });
});
