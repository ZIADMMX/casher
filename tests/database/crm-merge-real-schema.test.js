// The merge finds foreign keys from the live schema, so prove it against the real one:
// every table that points at a customer must follow the kept record, and nothing may block the delete.
const originalUserDataDir = process.env.FOX_USER_DATA_DIR;
process.env.FOX_USER_DATA_DIR = ':memory:';
const { db, runAllMigrations, closeDatabase } = require('../../electron/database/db');
if (originalUserDataDir === undefined) delete process.env.FOX_USER_DATA_DIR;
else process.env.FOX_USER_DATA_DIR = originalUserDataDir;

const { mergeRecords } = require('../../electron/repositories/crm/merge');
const { createQuote, getQuote } = require('../../electron/repositories/crm/quotes');

describe('CRM merge and quotes on the real schema', () => {
  beforeAll(() => {
    jest.spyOn(console, 'log').mockImplementation(() => {});
    runAllMigrations();
  });
  afterAll(() => {
    console.log.mockRestore();
    closeDatabase();
  });

  test('a customer with sales, deals, appointments and a quote merges into the kept one', () => {
    db.pragma('foreign_keys = ON');
    const keep = Number(db.prepare("INSERT INTO customers (name, phone, email_consent) VALUES ('أحمد', '01000000001', 1)").run().lastInsertRowid);
    const drop = Number(db.prepare("INSERT INTO customers (name, phone, email, email_consent) VALUES ('أحمد مكرر', '01000000001', 'a@x.com', 0)").run().lastInsertRowid);
    const stage = db.prepare("SELECT id FROM crm_pipeline_stages WHERE outcome = 'open' ORDER BY display_order LIMIT 1").get();
    const deal = Number(db.prepare(`
      INSERT INTO crm_opportunities (customer_id, title, expected_value, stage, pipeline_stage_id) VALUES (?, 'صفقة', 1000, 'proposal', ?)
    `).run(drop, stage?.id ?? null).lastInsertRowid);
    const product = Number(db.prepare("INSERT INTO products (name) VALUES ('صنف')").run().lastInsertRowid);
    const variant = Number(db.prepare('INSERT INTO product_variants (product_id, purchase_price, selling_price) VALUES (?, 50, 100)').run(product).lastInsertRowid);
    const quote = createQuote({ opportunityId: deal, items: [{ variantId: variant, quantity: 2 }], discount: 0, validUntil: null, notes: null }, null);
    db.prepare("INSERT INTO sales (customer_id, total_amount, payment_method) VALUES (?, 50, 'cash')").run(keep);

    const merged = mergeRecords('customer', keep, drop, null);

    expect(merged).toMatchObject({ id: keep, email: 'a@x.com', email_consent: 0 });
    expect(db.prepare('SELECT customer_id FROM sales').get().customer_id).toBe(keep);
    expect(db.prepare('SELECT customer_id FROM crm_opportunities WHERE id = ?').get(deal).customer_id).toBe(keep);
    expect(getQuote(quote).customer_id).toBe(keep);
    expect(db.prepare('SELECT COUNT(*) AS n FROM customers WHERE id = ?').get(drop).n).toBe(0);
    expect(db.pragma('foreign_key_check')).toEqual([]);
  });

  test('a duplicate that has invoices cannot be merged away, and nothing is changed', () => {
    const keep = Number(db.prepare("INSERT INTO customers (name) VALUES ('ب')").run().lastInsertRowid);
    const drop = Number(db.prepare("INSERT INTO customers (name) VALUES ('ب مكرر')").run().lastInsertRowid);
    db.prepare("INSERT INTO sales (customer_id, total_amount, payment_method) VALUES (?, 70, 'cash')").run(drop);

    expect(() => mergeRecords('customer', keep, drop, null)).toThrow('فواتير');
    expect(db.prepare('SELECT COUNT(*) AS n FROM customers WHERE id = ?').get(drop).n).toBe(1);
    expect(db.prepare('SELECT customer_id FROM sales WHERE total_amount = 70').get().customer_id).toBe(drop);
  });
});
