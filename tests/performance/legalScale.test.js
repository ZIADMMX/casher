// A firm's lifetime of files: thousands of cases must still search, list and clash-check quickly.
const originalUserDataDir = process.env.FOX_USER_DATA_DIR;
process.env.FOX_USER_DATA_DIR = ':memory:';
jest.mock('../../electron/services/notifications.service', () => ({ notify: jest.fn(() => ({ id: 1 })) }));
const { db, runAllMigrations, closeDatabase } = require('../../electron/database/db');
if (originalUserDataDir === undefined) delete process.env.FOX_USER_DATA_DIR;
else process.env.FOX_USER_DATA_DIR = originalUserDataDir;
const casesService = require('../../electron/services/cases.service');
const casesRepo = require('../../electron/repositories/cases.repository');

const CASES = 5000;
const timed = (fn) => { const start = process.hrtime.bigint(); const result = fn(); return { result, ms: Number(process.hrtime.bigint() - start) / 1e6 }; };

describe('law firm at scale', () => {
  beforeAll(() => {
    jest.spyOn(console, 'log').mockImplementation(() => {});
    runAllMigrations();
    db.transaction(() => {
      const user = db.prepare("INSERT INTO users (username, password_hash, role, full_name, is_active) VALUES ('l', 'x', 'admin', 'محامي', 1)").run().lastInsertRowid;
      for (let c = 1; c <= 1000; c += 1) db.prepare('INSERT INTO customers (name, phone) VALUES (?, ?)').run(`موكل رقم ${c}`, `010${String(c).padStart(8, '0')}`);
      const addCase = db.prepare("INSERT INTO legal_cases (case_number, court_name, client_id, opponent_name, subject, assigned_lawyer_id) VALUES (?, 'محكمة شمال القاهرة', ?, ?, ?, ?)");
      const addSession = db.prepare("INSERT INTO court_sessions (case_id, session_date, session_reason, status) VALUES (?, ?, ?, 'attended')");
      const addTask = db.prepare("INSERT INTO legal_case_tasks (case_id, title, due_at) VALUES (?, ?, '2031-01-01T09:00:00')");
      for (let i = 1; i <= CASES; i += 1) {
        const id = addCase.run(`${i} لسنة 2026`, (i % 1000) + 1, `خصم ${i}`, `نزاع رقم ${i}`, user).lastInsertRowid;
        for (let s = 0; s < 4; s += 1) addSession.run(id, `2026-0${(s % 9) + 1}-10T10:00`, `سبب تأجيل ${s}`);
        addTask.run(id, `مهمة ${i}`);
      }
    })();
  });
  afterAll(() => { console.log.mockRestore(); closeDatabase(); });

  test('full search over thousands of files stays interactive', () => {
    const { result, ms } = timed(() => casesService.searchLegal('نزاع رقم 4321'));
    expect(result.map((row) => row.case_number)).toContain('4321 لسنة 2026');
    expect(ms).toBeLessThan(2000);
  });

  test('the case list search and its status counts stay fast', () => {
    const list = timed(() => casesRepo.getAllCases({ search: 'خصم 777', limit: 20 }));
    expect(list.result.length).toBeGreaterThan(0);
    expect(list.ms).toBeLessThan(2000);
    expect(timed(() => casesRepo.getCaseStatusCounts({ search: 'خصم 777' })).ms).toBeLessThan(2000);
  });

  test('the unfiltered page and the summary are not slowed by the new rules', () => {
    expect(timed(() => casesRepo.getAllCases({ limit: 100 })).ms).toBeLessThan(1500);
    expect(timed(() => casesRepo.getCasesSummaryStats()).ms).toBeLessThan(1500);
  });

  test('the cases screen loads a whole firm at once and sorts it in the browser', () => {
    const all = timed(() => casesRepo.getAllCases({ limit: 5000 }));
    console.info('getAllCases(5000) ms:', all.ms);
    expect(all.result).toHaveLength(CASES);
    expect(all.ms).toBeLessThan(4000);
  });

  test('the conflict check scans every client and opponent quickly', () => {
    const { result, ms } = timed(() => casesService.checkConflicts({ client_id: 1, opponent_name: 'موكل رقم 500' }));
    expect(result.map((row) => row.kind)).toContain('opponent_is_client');
    expect(ms).toBeLessThan(1500);
  });
});
