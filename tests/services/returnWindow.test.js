// A return window set by the owner: the till refuses an old sale, the owner can still take it back.
const originalUserDataDir = process.env.FOX_USER_DATA_DIR;
process.env.FOX_USER_DATA_DIR = ':memory:';
const { db, runAllMigrations, closeDatabase } = require('../../electron/database/db');
if (originalUserDataDir === undefined) delete process.env.FOX_USER_DATA_DIR;
else process.env.FOX_USER_DATA_DIR = originalUserDataDir;

jest.mock('../../electron/services/auth.service', () => ({
  requireAuth: jest.fn(),
  getCurrentSession: jest.fn(),
}));
jest.mock('../../electron/services/notifications.service', () => ({ notify: jest.fn() }));
const auth = require('../../electron/services/auth.service');
const SettingsRepository = require('../../electron/repositories/settings.repository');
const returns = require('../../electron/services/returns.service');

const daysAgo = (n) => new Date(Date.now() - n * 86400000).toISOString().replace('T', ' ').slice(0, 19);

describe('return window', () => {
  let saleId;
  let variantId;

  beforeAll(() => {
    jest.spyOn(console, 'log').mockImplementation(() => {});
    runAllMigrations();
    const userId = Number(db.prepare("INSERT INTO users (username, password_hash, role) VALUES ('c', 'x', 'cashier')").run().lastInsertRowid);
    db.prepare("INSERT INTO shifts (user_id, opening_cash, status) VALUES (?, 0, 'open')").run(userId);
    const productId = Number(db.prepare("INSERT INTO products (name) VALUES ('قميص')").run().lastInsertRowid);
    variantId = Number(db.prepare('INSERT INTO product_variants (product_id, size, purchase_price, selling_price, stock_quantity) VALUES (?, ?, 100, 200, 5)').run(productId, 'M').lastInsertRowid);
    saleId = Number(db.prepare("INSERT INTO sales (shift_id, total_amount, payment_method, created_at) VALUES (1, 200, 'cash', ?)").run(daysAgo(30)).lastInsertRowid);
    db.prepare('INSERT INTO sale_items (sale_id, variant_id, quantity, unit_price) VALUES (?, ?, 1, 200)').run(saleId, variantId);
    auth.getCurrentSession.mockReturnValue({ id: userId, role: 'cashier', username: 'c' });
  });
  afterAll(() => {
    console.log.mockRestore();
    closeDatabase();
  });

  test('no setting means no limit', () => {
    expect(returns.getReturnPolicy({ created_at: daysAgo(400) })).toMatchObject({ windowDays: 0, outside: false });
  });

  test('the policy knows the age of the sale and when it is outside the window', () => {
    SettingsRepository.set('return_window_days', '14');
    expect(returns.getReturnPolicy({ created_at: daysAgo(3) })).toMatchObject({ windowDays: 14, ageDays: 3, outside: false });
    expect(returns.getReturnPolicy({ created_at: daysAgo(14) })).toMatchObject({ outside: false }); // the last day still counts
    expect(returns.getReturnPolicy({ created_at: daysAgo(15) })).toMatchObject({ ageDays: 15, outside: true });
    expect(returns.findSale(saleId).returnPolicy).toMatchObject({ windowDays: 14, outside: true });
  });

  test('a cashier cannot return an old sale; the owner can', () => {
    SettingsRepository.set('return_window_days', '14');
    expect(() => returns.processReturn({ saleId, variantId, quantity: 1, reason: 'مقاس' })).toThrow('من المدير');
    expect(db.prepare('SELECT COUNT(*) AS n FROM returns').get().n).toBe(0);

    auth.getCurrentSession.mockReturnValue({ id: 1, role: 'admin', username: 'owner' });
    const done = returns.processReturn({ saleId, variantId, quantity: 1, reason: 'مقاس' });
    expect(done.refundAmount).toBe(200);
  });

  test('inside the window, or with the limit off, a cashier can return', () => {
    auth.getCurrentSession.mockReturnValue({ id: 1, role: 'cashier', username: 'c' });
    const fresh = Number(db.prepare("INSERT INTO sales (shift_id, total_amount, payment_method) VALUES (1, 200, 'cash')").run().lastInsertRowid);
    db.prepare('INSERT INTO sale_items (sale_id, variant_id, quantity, unit_price) VALUES (?, ?, 1, 200)').run(fresh, variantId);
    SettingsRepository.set('return_window_days', '14');
    expect(returns.processReturn({ saleId: fresh, variantId, quantity: 1, reason: 'عيب' }).refundAmount).toBe(200);

    const old = Number(db.prepare("INSERT INTO sales (shift_id, total_amount, payment_method, created_at) VALUES (1, 200, 'cash', ?)").run(daysAgo(90)).lastInsertRowid);
    db.prepare('INSERT INTO sale_items (sale_id, variant_id, quantity, unit_price) VALUES (?, ?, 1, 200)').run(old, variantId);
    SettingsRepository.set('return_window_days', '0');
    expect(returns.processReturn({ saleId: old, variantId, quantity: 1, reason: 'قديم' }).refundAmount).toBe(200);
  });
});
