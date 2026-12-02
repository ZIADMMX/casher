// v47 removes the maintenance-ticket / workflow engine. An install at v46 still has its tables
// (and its tickets); upgrading must drop them and leave everything else, auto workshop included, alone.
const originalUserDataDir = process.env.FOX_USER_DATA_DIR;
process.env.FOX_USER_DATA_DIR = ':memory:';
const { db, runAllMigrations, closeDatabase } = require('../../electron/database/db');
if (originalUserDataDir === undefined) delete process.env.FOX_USER_DATA_DIR;
else process.env.FOX_USER_DATA_DIR = originalUserDataDir;

const tables = () => db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((t) => t.name);
const WORKFLOW_TABLES = ['workflow_definitions', 'workflow_statuses', 'workflow_transitions', 'workflow_tickets'];

describe('v47 workflow engine removal', () => {
  beforeAll(() => {
    jest.spyOn(console, 'log').mockImplementation(() => {});
    runAllMigrations();
  });

  afterAll(() => {
    console.log.mockRestore();
    closeDatabase();
  });

  it('a fresh install never creates the workflow tables', () => {
    for (const name of WORKFLOW_TABLES) expect(tables()).not.toContain(name);
  });

  it('an install at v46 with workflow tickets loses them and keeps its other data', () => {
    db.exec(`
      CREATE TABLE workflow_definitions (id INTEGER PRIMARY KEY, name TEXT);
      CREATE TABLE workflow_statuses (id INTEGER PRIMARY KEY, workflow_id INTEGER REFERENCES workflow_definitions(id) ON DELETE CASCADE);
      CREATE TABLE workflow_transitions (id INTEGER PRIMARY KEY, workflow_id INTEGER REFERENCES workflow_definitions(id) ON DELETE CASCADE);
      CREATE TABLE workflow_tickets (id INTEGER PRIMARY KEY, workflow_id INTEGER REFERENCES workflow_definitions(id) ON DELETE CASCADE, title TEXT);
      INSERT INTO workflow_definitions (id, name) VALUES (1, 'صيانة');
      INSERT INTO workflow_statuses (workflow_id) VALUES (1);
      INSERT INTO workflow_tickets (workflow_id, title) VALUES (1, 'شاشة مكسورة');
    `);
    const customersBefore = db.prepare('SELECT COUNT(*) AS n FROM customers').get().n;
    db.pragma('user_version = 46');

    runAllMigrations();

    for (const name of WORKFLOW_TABLES) expect(tables()).not.toContain(name);
    expect(db.prepare('SELECT COUNT(*) AS n FROM customers').get().n).toBe(customersBefore);
    // Auto workshop keeps its own tables.
    expect(tables()).toEqual(expect.arrayContaining(['work_orders']));
    expect(db.pragma('user_version', { simple: true })).toBe(require('../../electron/database/connection').DATABASE_SCHEMA_VERSION);
  });
});
