// A refund goes back the way the sale was paid: cash sales from the drawer, card sales to the card,
// and a credit sale's refund lowers what the customer owes (it is not cash out of the drawer).
const originalUserDataDir = process.env.FOX_USER_DATA_DIR;
process.env.FOX_USER_DATA_DIR = ':memory:';
const { db, runAllMigrations, closeDatabase } = require('../../electron/database/db');
if (originalUserDataDir === undefined) delete process.env.FOX_USER_DATA_DIR;
else process.env.FOX_USER_DATA_DIR = originalUserDataDir;

const shiftsRepo = require('../../electron/repositories/shifts.repository');
const customersRepo = require('../../electron/repositories/customers.repository');

describe('returns accounting', () => {
  let shiftId;
  let customerId;
  const sale = (method, total, withCustomer = false) => Number(db.prepare(
    'INSERT INTO sales (shift_id, customer_id, total_amount, payment_method) VALUES (?, ?, ?, ?)',
  ).run(shiftId, withCustomer ? customerId : null, total, method).lastInsertRowid);
  const refund = (saleId, amount) => db.prepare('INSERT INTO returns (sale_id, variant_id, quantity, refund_amount, shift_id) VALUES (?, (SELECT MIN(id) FROM product_variants), 1, ?, ?)').run(saleId, amount, shiftId);

  beforeAll(() => {
    jest.spyOn(console, 'log').mockImplementation(() => {});
    runAllMigrations();
    const userId = Number(db.prepare("INSERT INTO users (username, password_hash, role) VALUES ('c', 'x', 'cashier')").run().lastInsertRowid);
    shiftId = Number(db.prepare("INSERT INTO shifts (user_id, opening_cash, status) VALUES (?, 100, 'open')").run(userId).lastInsertRowid);
    const productId = Number(db.prepare("INSERT INTO products (name) VALUES ('قميص')").run().lastInsertRowid);
    for (const size of ['M', 'L']) db.prepare('INSERT INTO product_variants (product_id, size, purchase_price, selling_price) VALUES (?, ?, 100, 200)').run(productId, size);
    customerId = Number(db.prepare("INSERT INTO customers (name, phone) VALUES ('عميل آجل', '01022223333')").run().lastInsertRowid);
  });
  afterAll(() => {
    console.log.mockRestore();
    closeDatabase();
  });

  test('only the refund of a cash sale comes out of the drawer', () => {
    refund(sale('cash', 300), 300);
    refund(sale('card', 500), 500);
    refund(sale('credit', 200, true), 200);
    const totals = shiftsRepo.getShiftLiveTotals(shiftId);
    expect(totals.cashRefunds).toBe(300);
    expect(totals.totalRefunds).toBe(1000);
    // opening 100 + cash sale 300 - cash refund 300
    expect(totals.expectedCash).toBe(100);
  });

  test('a returned credit sale lowers the customer debt, from the list and from the single balance', () => {
    expect(customersRepo.getBalance(customerId)).toBe(0); // 200 owed - 200 returned
    const second = sale('credit', 400, true);
    expect(customersRepo.getBalance(customerId)).toBe(400);
    refund(second, 150);
    expect(customersRepo.getBalance(customerId)).toBe(250);
    expect(customersRepo.getBalances().find((row) => row.id === customerId).balance).toBe(250);
  });

  test('an exchange is not counted as a debt reduction', () => {
    const third = sale('credit', 100, true);
    db.prepare('INSERT INTO returns (sale_id, variant_id, quantity, refund_amount, exchange_variant_id, shift_id) VALUES (?, (SELECT MIN(id) FROM product_variants), 1, 100, (SELECT MAX(id) FROM product_variants), ?)').run(third, shiftId);
    expect(customersRepo.getBalance(customerId)).toBe(350); // 250 + 100, the exchange leaves the debt as it was
  });
});
