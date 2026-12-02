// The summary, dashboard and clients overview must not show a limited lawyer another lawyer's money or clients.
const originalUserDataDir = process.env.FOX_USER_DATA_DIR;
process.env.FOX_USER_DATA_DIR = ':memory:';
const { db, runAllMigrations, closeDatabase } = require('../../electron/database/db');
if (originalUserDataDir === undefined) delete process.env.FOX_USER_DATA_DIR;
else process.env.FOX_USER_DATA_DIR = originalUserDataDir;

const casesRepo = require('../../electron/repositories/cases.repository');

describe('reports scoped to the lawyer', () => {
  let lawyerA; let lawyerB; let clientA; let clientB;
  const mine = () => ({ userId: lawyerA, open: false });

  beforeAll(() => {
    jest.spyOn(console, 'log').mockImplementation(() => {});
    runAllMigrations();
    const addUser = (name) => Number(db.prepare("INSERT INTO users (username, password_hash, role, full_name, is_active) VALUES (?, 'x', 'cashier', ?, 1)").run(name, name).lastInsertRowid);
    lawyerA = addUser('lawyerA');
    lawyerB = addUser('lawyerB');
    const addClient = (name) => Number(db.prepare('INSERT INTO customers (name, phone) VALUES (?, ?)').run(name, `010${Math.floor(Math.random() * 1e8)}`).lastInsertRowid);
    clientA = addClient('client A');
    clientB = addClient('client B');
    const addCase = (no, client, lawyer, contract, paid) => Number(db.prepare(
      "INSERT INTO legal_cases (case_number, court_name, opponent_name, subject, client_id, assigned_lawyer_id, status, contract_amount, paid_amount) VALUES (?, 'court', 'opp', 'subj', ?, ?, 'active', ?, ?)",
    ).run(no, client, lawyer, contract, paid).lastInsertRowid);
    addCase('A1', clientA, lawyerA, 1000, 400);
    addCase('B1', clientB, lawyerB, 9000, 8000);
  });
  afterAll(() => {
    console.log.mockRestore();
    closeDatabase();
  });

  it('summary stats count and add up only the lawyer\'s own cases', () => {
    const own = casesRepo.getCasesSummaryStats(mine());
    expect(own.total_cases).toBe(1);
    expect(own.total_contracts_value).toBe(1000);
    expect(own.total_paid_fees).toBe(400);
    expect(casesRepo.getCasesSummaryStats().total_cases).toBe(2);
  });

  it('clients overview lists no other lawyer\'s client money', () => {
    const own = casesRepo.getLegalClientsOverview('2026-12-01', mine());
    const rowB = own.clients.find((client) => client.id === clientB);
    expect(own.clients.find((client) => client.id === clientA).contract_total).toBe(1000);
    expect(rowB ? rowB.contract_total : 0).toBe(0);
    expect(rowB ? rowB.cases_count : 0).toBe(0);
  });

  it('dashboard totals leave out another lawyer\'s cases', () => {
    const own = casesRepo.getLawFirmDashboard('2026-12-01', '2026-12-08', mine());
    expect(own.caseStats.active_cases).toBe(1);
    expect(casesRepo.getLawFirmDashboard('2026-12-01', '2026-12-08').caseStats.active_cases).toBe(2);
  });
});
