// Appeal deadline opened by a judgment: period by case type, reminder lead time, and never opened twice.
const originalUserDataDir = process.env.FOX_USER_DATA_DIR;
process.env.FOX_USER_DATA_DIR = ':memory:';
jest.mock('../../electron/services/notifications.service', () => ({ notify: jest.fn(() => ({ id: 1 })) }));
const { db, runAllMigrations, closeDatabase } = require('../../electron/database/db');
if (originalUserDataDir === undefined) delete process.env.FOX_USER_DATA_DIR;
else process.env.FOX_USER_DATA_DIR = originalUserDataDir;

const casesService = require('../../electron/services/cases.service');

describe('appeal deadline from a judgment', () => {
  let userId; let client; let n = 0;

  const newCase = (caseType) => casesService.createCase({
    case_number: `${++n} لسنة 2026`, court_name: 'محكمة شمال القاهرة', client_id: client, opponent_name: `خصم ${n}`,
    subject: 'موضوع', case_type: caseType, conflict_acknowledged: true, assigned_lawyer_id: userId,
  }).id;
  const judge = (caseId, date, kind = 'ordinary') => {
    const session = db.prepare("INSERT INTO court_sessions (case_id, session_date, status, assigned_lawyer_id) VALUES (?, ?, 'scheduled', ?)").run(caseId, `${date}T10:00`, userId).lastInsertRowid;
    casesService.recordSessionOutcome(session, { outcome: 'judged', verdict_result: 'favorable', judgment_kind: kind }, { id: userId });
  };
  const deadlines = (caseId) => db.prepare("SELECT * FROM legal_case_tasks WHERE case_id = ? AND kind = 'deadline'").all(caseId);

  beforeAll(() => {
    jest.spyOn(console, 'log').mockImplementation(() => {});
    runAllMigrations();
    userId = Number(db.prepare("INSERT INTO users (username, password_hash, role, full_name, is_active) VALUES ('a1', 'x', 'admin', 'محامي', 1)").run().lastInsertRowid);
    client = Number(db.prepare('INSERT INTO customers (name, phone) VALUES (?, ?)').run('موكل الطعن', '0100').lastInsertRowid);
  });
  afterAll(() => {
    console.log.mockRestore();
    closeDatabase();
  });

  test('a criminal judgment is the short 10-day period, not the civil 40', () => {
    const id = newCase('criminal');
    judge(id, '2030-03-01');
    const [task] = deadlines(id);
    expect(task.deadline_days).toBe(10);
    expect(task.due_at).toBe('2030-03-11T23:59:00');
  });

  test('the reminder comes 7 days before a 40-day deadline and 3 days before a short one', () => {
    const civil = newCase('civil');
    judge(civil, '2030-03-01'); // last day 2030-04-10
    expect(deadlines(civil)[0].reminder_at).toMatch(/^2030-04-03T09:00/);
    const urgent = newCase('civil');
    judge(urgent, '2030-03-01', 'summary'); // 15 days -> 2030-03-16
    expect(deadlines(urgent)[0].reminder_at).toMatch(/^2030-03-13T09:00/);
  });

  test('the deadline is high priority, tied to the lawyer, and the case becomes judged', () => {
    const id = newCase('civil');
    judge(id, '2030-03-01');
    const [task] = deadlines(id);
    expect(task.priority).toBe('high');
    expect(task.assigned_lawyer_id).toBe(userId);
    expect(db.prepare('SELECT status, verdict_date FROM legal_cases WHERE id = ?').get(id)).toEqual({ status: 'judged', verdict_date: '2030-03-01' });
  });

  test('recording a second judgment for the same date does not open a second deadline', () => {
    const id = newCase('civil');
    judge(id, '2030-03-01');
    judge(id, '2030-03-01');
    expect(deadlines(id)).toHaveLength(1);
  });

  test('a judgment on another date opens its own deadline', () => {
    const id = newCase('civil');
    judge(id, '2030-03-01');
    judge(id, '2030-05-01');
    expect(deadlines(id).map((t) => t.deadline_start_date).sort()).toEqual(['2030-03-01', '2030-05-01']);
  });

  test('an unknown judgment kind falls back to the ordinary period', () => {
    const id = newCase('civil');
    judge(id, '2030-03-01', 'made-up');
    expect(deadlines(id)[0].deadline_days).toBe(40);
  });

  test('a session that is not a judgment opens no deadline', () => {
    const id = newCase('civil');
    const session = db.prepare("INSERT INTO court_sessions (case_id, session_date, status) VALUES (?, '2030-03-01T10:00', 'scheduled')").run(id).lastInsertRowid;
    casesService.recordSessionOutcome(session, { outcome: 'postponed', next_session_date: '2030-04-01T10:00' }, { id: userId });
    expect(deadlines(id)).toHaveLength(0);
  });
});
