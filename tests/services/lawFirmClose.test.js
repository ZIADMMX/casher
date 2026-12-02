// Law firm rules that had no test: preparation tasks stay editable, money adds up to the cent, bad dates are refused.
const originalUserDataDir = process.env.FOX_USER_DATA_DIR;
process.env.FOX_USER_DATA_DIR = ':memory:';
jest.mock('../../electron/services/notifications.service', () => ({ notify: jest.fn(() => ({ id: 1 })) }));
const { db, runAllMigrations, closeDatabase } = require('../../electron/database/db');
if (originalUserDataDir === undefined) delete process.env.FOX_USER_DATA_DIR;
else process.env.FOX_USER_DATA_DIR = originalUserDataDir;

const cases = require('../../electron/services/cases.service');
const { localIso, addDaysIso } = require('../../electron/utils/localDate');

describe('law firm', () => {
  let caseId;

  beforeAll(() => {
    jest.spyOn(console, 'log').mockImplementation(() => {});
    runAllMigrations();
    const clientId = Number(db.prepare("INSERT INTO customers (name, phone) VALUES ('موكل', '01012345678')").run().lastInsertRowid);
    caseId = cases.createCase({ case_number: '10 لسنة 2026', court_name: 'محكمة القاهرة', client_id: clientId, opponent_name: 'خصم', subject: 'نزاع', contract_amount: 1000 }).id;
  });
  afterAll(() => {
    console.log.mockRestore();
    closeDatabase();
  });

  it('a task made from a session outcome can be completed (its due time has no "Z")', () => {
    const next = addDaysIso(localIso(), 10);
    const session = cases.createSession({ case_id: caseId, session_date: `${localIso()} 10:00` });
    cases.recordSessionOutcome(session.id, { outcome: 'postponed', next_session_date: `${next} 10:00`, next_session_reason: 'مذكرات', preparation: 'تجهيز مذكرة' });

    const task = cases.getTasksByCaseId(caseId).find((t) => t.title === 'تجهيز مذكرة');
    expect(task.due_at).toBe(`${addDaysIso(next, -2)}T09:00:00`);
    expect(cases.updateCaseTask(task.id, { status: 'completed' }).status).toBe('completed');
  });

  it('an old task saved with a UTC "Z" time can still be completed', () => {
    db.prepare("INSERT INTO legal_case_tasks (case_id, title, due_at, status) VALUES (?, 'قديمة', '2026-12-01T07:00:00.000Z', 'pending')").run(caseId);
    const old = cases.getTasksByCaseId(caseId).find((t) => t.title === 'قديمة');
    expect(cases.updateCaseTask(old.id, { status: 'completed' }).status).toBe('completed');
  });

  it('fee payments add up without floating-point drift and a bad type is refused', () => {
    cases.createFinancial({ case_id: caseId, type: 'fee_payment', amount: 0.1 });
    cases.createFinancial({ case_id: caseId, type: 'fee_payment', amount: 0.2 });
    expect(cases.getCaseById(caseId).paid_amount).toBe(0.3);
    expect(() => cases.createFinancial({ case_id: caseId, type: 'bogus', amount: 5 })).toThrow('نوع الحركة');
    expect(() => cases.createFinancial({ case_id: caseId, type: 'court_fee', amount: 0 })).toThrow('أكبر من الصفر');
  });

  it('a financial entry made now carries today\'s local day', () => {
    // paid by the client: client money must be held first
    cases.createFinancial({ case_id: caseId, type: 'retainer_deposit', amount: 100 });
    const row = cases.createFinancial({ case_id: caseId, type: 'court_fee', amount: 50 });
    expect(String(row.date).slice(0, 10)).toBe(localIso());
  });

  it('refuses a session on an impossible date or on a missing case', () => {
    expect(() => cases.createSession({ case_id: caseId, session_date: '2026-02-30' })).toThrow('غير صالح');
    expect(() => cases.createSession({ case_id: caseId, session_date: 'غدا' })).toThrow('غير صالح');
    expect(() => cases.createSession({ case_id: 99999, session_date: '2026-12-01' })).toThrow('غير موجود');
    expect(() => cases.createSession({ case_id: caseId, session_date: '2026-12-01', next_session_date: '2026-13-01' })).toThrow('القادمة');
    expect(cases.createSession({ case_id: caseId, session_date: '2026-12-01 09:30' }).id).toBeTruthy();
  });

  it('the daily docket without a date is today\'s local docket', () => {
    const today = localIso();
    cases.createSession({ case_id: caseId, session_date: `${today} 11:00` });
    expect(cases.getDailyDocket().some((s) => String(s.session_date).startsWith(today))).toBe(true);
  });
});
