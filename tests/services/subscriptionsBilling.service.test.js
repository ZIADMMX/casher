const originalUserDataDir = process.env.FOX_USER_DATA_DIR;
process.env.FOX_USER_DATA_DIR = ':memory:';
const { db, runAllMigrations, closeDatabase } = require('../../electron/database/db');
if (originalUserDataDir === undefined) delete process.env.FOX_USER_DATA_DIR;
else process.env.FOX_USER_DATA_DIR = originalUserDataDir;

const subscriptions = require('../../electron/services/subscriptions.service');

describe('subscription billing and freeze cap', () => {
  let customerId;
  let pkgId;
  let cappedPkgId;

  beforeAll(() => {
    jest.spyOn(console, 'log').mockImplementation(() => {});
    runAllMigrations();
    customerId = db.prepare("INSERT INTO customers (name, phone) VALUES ('سمير', '01000000001')").run().lastInsertRowid;
    pkgId = db.prepare("INSERT INTO packages (name, type, price, duration_days) VALUES ('شهري', 'time_based', 600, 30)").run().lastInsertRowid;
    cappedPkgId = db.prepare("INSERT INTO packages (name, type, price, duration_days, max_freeze_days) VALUES ('شهري محدود', 'time_based', 600, 30, 7)").run().lastInsertRowid;
  });
  afterAll(() => {
    console.log.mockRestore();
    closeDatabase();
  });

  // One running subscription per member: each test starts with the earlier ones closed.
  beforeEach(() => { db.prepare("UPDATE customer_subscriptions SET status = 'cancelled'").run(); });

  const openShift = () => {
    const userId = db.prepare("INSERT INTO users (username, password_hash, role) VALUES ('reception', 'x', 'cashier')").run().lastInsertRowid;
    return db.prepare("INSERT INTO shifts (user_id, opening_cash, status) VALUES (?, 0, 'open')").run(userId).lastInsertRowid;
  };

  test('refuses to sell a subscription with no open shift', () => {
    expect(() => subscriptions.subscribeCustomer({ customer_id: customerId, package_id: pkgId }))
      .toThrow(/وردية مفتوحة/);
    expect(db.prepare('SELECT COUNT(*) AS n FROM customer_subscriptions').get().n).toBe(0);
  });

  test('records the package price as a sale on the open shift', () => {
    const shiftId = openShift();
    const sub = subscriptions.subscribeCustomer({ customer_id: customerId, package_id: pkgId, payment_method: 'cash' });
    expect(sub.status).toBe('active');

    const sale = db.prepare('SELECT * FROM sales WHERE shift_id = ? ORDER BY id DESC LIMIT 1').get(shiftId);
    expect(sale).toMatchObject({ total_amount: 600, payment_method: 'cash', customer_id: customerId });

    subscriptions.renewSubscription(sub.id, {}, { payment_method: 'card' });
    expect(db.prepare("SELECT COUNT(*) AS n FROM sales WHERE shift_id = ? AND payment_method = 'card'").get(shiftId).n).toBe(1);
  });

  test('split and installment payments become one sale per payment, adding up to the price', () => {
    const shiftId = db.prepare('SELECT id FROM shifts ORDER BY id DESC LIMIT 1').get().id;
    const salesBefore = db.prepare('SELECT COUNT(*) AS n FROM sales WHERE shift_id = ?').get(shiftId).n;

    subscriptions.subscribeCustomer({
      customer_id: customerId,
      package_id: pkgId,
      payments: [
        { method: 'cash', amount: 250 },
        { method: 'card', amount: 150 },
        { method: 'credit', amount: 200, due_date: '2030-01-01' },
      ],
    });

    const rows = db.prepare('SELECT payment_method, total_amount, due_date FROM sales WHERE shift_id = ? ORDER BY id DESC LIMIT 3').all(shiftId).reverse();
    expect(rows.map((r) => [r.payment_method, r.total_amount])).toEqual([['cash', 250], ['card', 150], ['credit', 200]]);
    expect(rows[2].due_date).toBeTruthy();
    expect(rows[0].due_date).toBeNull();
    expect(db.prepare('SELECT COUNT(*) AS n FROM sales WHERE shift_id = ?').get(shiftId).n).toBe(salesBefore + 3);
  });

  test('rejects payments that do not add up to the package price, and rolls the subscription back', () => {
    const subsBefore = db.prepare('SELECT COUNT(*) AS n FROM customer_subscriptions').get().n;
    expect(() => subscriptions.subscribeCustomer({
      customer_id: customerId,
      package_id: pkgId,
      payments: [{ method: 'cash', amount: 100 }, { method: 'card', amount: 100 }],
    })).toThrow(/مجموع الدفعات/);
    expect(() => subscriptions.subscribeCustomer({
      customer_id: customerId,
      package_id: pkgId,
      payments: [{ method: 'wallet', amount: 600 }],
    })).toThrow(/طريقة الدفع/);
    expect(() => subscriptions.subscribeCustomer({
      customer_id: customerId,
      package_id: pkgId,
      payments: [{ method: 'cash', amount: 0 }, { method: 'card', amount: 600 }],
    })).toThrow(/أكبر من صفر/);
    expect(db.prepare('SELECT COUNT(*) AS n FROM customer_subscriptions').get().n).toBe(subsBefore);
  });

  test('a member with a running subscription cannot be sold a second one', () => {
    subscriptions.subscribeCustomer({ customer_id: customerId, package_id: pkgId });
    expect(() => subscriptions.subscribeCustomer({ customer_id: customerId, package_id: pkgId })).toThrow(/اشتراك شغال/);
  });

  test('a stopped package is not sold', () => {
    const stopped = db.prepare("INSERT INTO packages (name, type, price, duration_days, is_active) VALUES ('موقوف', 'time_based', 100, 30, 0)").run().lastInsertRowid;
    expect(() => subscriptions.subscribeCustomer({ customer_id: customerId, package_id: stopped })).toThrow(/موقوفة/);
  });

  test('a cancelled subscription cannot be renewed', () => {
    const sub = subscriptions.subscribeCustomer({ customer_id: customerId, package_id: pkgId });
    db.prepare("UPDATE customer_subscriptions SET status = 'cancelled' WHERE id = ?").run(sub.id);
    expect(() => subscriptions.renewSubscription(sub.id, {}, { payment_method: 'cash' })).toThrow(/ملغي/);
  });

  test('a package with history is switched off, not deleted; one never sold is deleted', () => {
    expect(subscriptions.deletePackage(pkgId)).toEqual({ deactivated: true });
    expect(db.prepare('SELECT is_active FROM packages WHERE id = ?').get(pkgId).is_active).toBe(0);
    db.prepare('UPDATE packages SET is_active = 1 WHERE id = ?').run(pkgId);
    const fresh = db.prepare("INSERT INTO packages (name, type, price, duration_days) VALUES ('جديد', 'time_based', 50, 30)").run().lastInsertRowid;
    expect(subscriptions.deletePackage(fresh)).toBe(true);
  });

  test('using a session takes one credit from a session package and ends it at zero', () => {
    const sessions = db.prepare("INSERT INTO packages (name, type, price, duration_days, total_credits) VALUES ('حصص', 'session_based', 300, 30, 2)").run().lastInsertRowid;
    const sub = subscriptions.subscribeCustomer({ customer_id: customerId, package_id: sessions });
    expect(subscriptions.consumeCredit(sub.id).remaining_credits).toBe(1);
    expect(subscriptions.consumeCredit(sub.id)).toMatchObject({ remaining_credits: 0, status: 'depleted' });
    expect(() => subscriptions.consumeCredit(sub.id)).toThrow();
  });

  test('renewing extends by the package length, not a fixed 30 days', () => {
    const annual = db.prepare("INSERT INTO packages (name, type, price, duration_days) VALUES ('سنوي', 'time_based', 5000, 365)").run().lastInsertRowid;
    const sub = subscriptions.subscribeCustomer({ customer_id: customerId, package_id: annual });
    const renewed = subscriptions.renewSubscription(sub.id, {}, { payment_method: 'cash' });
    const days = (Date.parse(renewed.end_date) - Date.parse(sub.end_date)) / 86400000;
    expect(Math.round(days)).toBe(365);
  });

  test('a plan runs to the end of its last day, new and renewed', () => {
    const monthly = db.prepare("INSERT INTO packages (name, type, price, duration_days) VALUES ('شهري كامل', 'time_based', 400, 30)").run().lastInsertRowid;
    const sub = subscriptions.subscribeCustomer({ customer_id: customerId, package_id: monthly });
    const end = new Date(sub.end_date);
    expect([end.getHours(), end.getMinutes()]).toEqual([23, 59]);
    const renewed = new Date(subscriptions.renewSubscription(sub.id, {}, { payment_method: 'cash' }).end_date);
    expect([renewed.getHours(), renewed.getMinutes()]).toEqual([23, 59]);
  });

  test('credit needs a due date', () => {
    expect(() => subscriptions.subscribeCustomer({ customer_id: customerId, package_id: pkgId, payment_method: 'credit' }))
      .toThrow(/تاريخ الاستحقاق/);
  });

  test('freezing stops at the days the package allows', () => {
    const sub = subscriptions.subscribeCustomer({ customer_id: customerId, package_id: cappedPkgId });
    subscriptions.freezeSubscription(sub.id);
    // Pretend the member stayed frozen for 20 days, past the 7 the package allows.
    const twentyDaysAgo = new Date(Date.now() - 20 * 86400000).toISOString();
    db.prepare('UPDATE subscription_freeze_logs SET freeze_date = ? WHERE subscription_id = ?').run(twentyDaysAgo, sub.id);

    const unfrozen = subscriptions.unfreezeSubscription(sub.id);
    expect(unfrozen.frozen_days_used).toBe(7);
    expect(() => subscriptions.freezeSubscription(sub.id)).toThrow(/أيام التجميد/);
  });
});
