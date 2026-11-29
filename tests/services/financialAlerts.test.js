jest.mock('electron', () => ({ BrowserWindow: { getAllWindows: () => [] }, Notification: null, app: undefined }));
const { db, initDatabase, runAllMigrations } = require('../../electron/database/db');
initDatabase();
runAllMigrations();

const { checkFinancialAlerts } = require('../../electron/services/financialAlerts.service');
const CashFlowRunwayPredictor = require('../../electron/services/intelligence/CashFlowRunwayPredictor');

const iso = (offset) => { const d = new Date(); d.setDate(d.getDate() + offset); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const run = (sql, ...p) => Number(db.prepare(sql).run(...p).lastInsertRowid);
let adminId; let cashierId;
const alertsFor = (userId) => db.prepare('SELECT type, title, message FROM notifications WHERE user_id = ?').all(userId);

beforeAll(() => {
  adminId = run("INSERT INTO users (username, password_hash, role) VALUES ('fa_admin', 'x', 'admin')");
  cashierId = run("INSERT INTO users (username, password_hash, role) VALUES ('fa_cashier', 'x', 'cashier')");

  // an item that sells 10 a day with 5 left: critical
  const product = run("INSERT INTO products (name) VALUES ('لبن إنذار')");
  const variant = run('INSERT INTO product_variants (product_id, sku, purchase_price, selling_price, stock_quantity) VALUES (?, ?, 10, 15, 5)', product, 'FA-1');
  const sale = run("INSERT INTO sales (total_amount, payment_method, created_at) VALUES (150, 'cash', datetime('now', '-1 days'))"); // sales are append-only, so the date is set on insert
  run('INSERT INTO sale_items (sale_id, variant_id, quantity, unit_price) VALUES (?, ?, 130, 15)', sale, variant);

  // a supplier invoice due tomorrow
  const supplier = run("INSERT INTO suppliers (name) VALUES ('مورد إنذار')");
  run("INSERT INTO purchases (supplier_id, total_amount, paid_amount, remaining_amount, payment_status, due_date) VALUES (?, 5000, 0, 5000, 'unpaid', ?)", supplier, iso(1));

  // a customer whose credit sale was due yesterday, partly paid
  const customer = run("INSERT INTO customers (name) VALUES ('عميل إنذار')");
  run("INSERT INTO sales (customer_id, total_amount, payment_method, due_date) VALUES (?, 1000, 'credit', ?)", customer, iso(-1));
  run("INSERT INTO customer_payments (customer_id, amount, payment_method) VALUES (?, 400, 'cash')", customer);
});

test('admins get stock, payable and receivable alerts; cashiers get none', () => {
  checkFinancialAlerts();
  const types = alertsFor(adminId).map((n) => n.type);
  expect(types).toEqual(expect.arrayContaining(['stock_runout', 'payables_due', 'receivables_due']));
  expect(alertsFor(adminId).find((n) => n.type === 'receivables_due').message).toContain('600'); // 1000 - 400 paid
  expect(alertsFor(cashierId)).toHaveLength(0);
});

test('the same alert is not raised twice', () => {
  const before = alertsFor(adminId).length;
  checkFinancialAlerts();
  expect(alertsFor(adminId)).toHaveLength(before);
});

test('overdue customer debt becomes a collection recommendation', () => {
  const runway = new CashFlowRunwayPredictor().predictRunway();
  const due = new CashFlowRunwayPredictor().dueSoon({ days: 3 });
  expect(due.receivables[0]).toMatchObject({ name: 'عميل إنذار', amount: 600, daysLeft: -1 });
  expect(due.payables[0]).toMatchObject({ name: 'مورد إنذار', amount: 5000, daysLeft: 1 });
  if (runway.isReliable) expect(runway.recommendations.join(' ')).toContain('عميل إنذار');
});
