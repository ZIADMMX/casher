// Values sealed by the vault itself (the first format) are moved under the legal key, so a recovery key covers them.
const originalUserDataDir = process.env.FOX_USER_DATA_DIR;
process.env.FOX_USER_DATA_DIR = ':memory:';
const { db, runAllMigrations, closeDatabase } = require('../../electron/database/db');
if (originalUserDataDir === undefined) delete process.env.FOX_USER_DATA_DIR;
else process.env.FOX_USER_DATA_DIR = originalUserDataDir;

const { encryptSecret } = require('../../electron/security/vault');
const { isCurrent, isSealed, openField, sealField } = require('../../electron/security/fieldCrypto');
const { sealExistingLegalFields } = require('../../electron/repositories/cases/sealExisting');
const customersRepo = require('../../electron/repositories/customers.repository');

describe('legacy sealed fields', () => {
  beforeAll(() => {
    jest.spyOn(console, 'log').mockImplementation(() => {});
    runAllMigrations();
  });
  afterAll(() => {
    console.log.mockRestore();
    closeDatabase();
  });

  it('a vault-sealed value still opens, and sealing it again moves it under the legal key', () => {
    const legacy = encryptSecret('POA-77');
    expect(isSealed(legacy)).toBe(true);
    expect(isCurrent(legacy)).toBe(false);
    expect(openField(legacy)).toBe('POA-77');
    const moved = sealField(legacy);
    expect(isCurrent(moved)).toBe(true);
    expect(openField(moved)).toBe('POA-77');
    expect(sealField(moved)).toBe(moved);
  });

  it('the start-up pass moves legacy rows and leaves them readable', () => {
    const clientId = Number(db.prepare("INSERT INTO customers (name, phone) VALUES ('c', '01000000000')").run().lastInsertRowid);
    db.prepare("INSERT INTO customer_power_of_attorneys (customer_id, number, issued_at, scope) VALUES (?, ?, '2026-01-01', 'all')")
      .run(clientId, encryptSecret('OLD-9'));
    expect(sealExistingLegalFields()).toBeGreaterThanOrEqual(1);
    const raw = db.prepare('SELECT number FROM customer_power_of_attorneys').get().number;
    expect(isCurrent(raw)).toBe(true);
    expect(customersRepo.getPowerOfAttorneys(clientId)[0].number).toBe('OLD-9');
    expect(sealExistingLegalFields()).toBe(0);
  });
});
