jest.mock('../../electron/database/db', () => {
  const Database = require('better-sqlite3');
  const db = new Database(':memory:');
  db.pragma('foreign_keys = ON');
  db.exec(`
    CREATE TABLE users (id INTEGER PRIMARY KEY);
    CREATE TABLE customers (
      id INTEGER PRIMARY KEY, name TEXT NOT NULL, phone TEXT, email TEXT, lead_source TEXT,
      loyalty_points INTEGER DEFAULT 0, email_consent INTEGER NOT NULL DEFAULT 0, created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE crm_leads (
      id INTEGER PRIMARY KEY, name TEXT NOT NULL, phone TEXT, email TEXT, source TEXT, notes TEXT, company_id INTEGER, owner_user_id INTEGER,
      status TEXT DEFAULT 'new', expected_value REAL DEFAULT 0, customer_id INTEGER REFERENCES customers(id) ON DELETE SET NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE sales (id INTEGER PRIMARY KEY, customer_id INTEGER REFERENCES customers(id));
    CREATE TABLE crm_opportunities (id INTEGER PRIMARY KEY, customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE RESTRICT, lead_id INTEGER REFERENCES crm_leads(id) ON DELETE SET NULL);
    CREATE TABLE crm_relationships (
      id INTEGER PRIMARY KEY, from_customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
      to_customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
      CHECK(from_customer_id <> to_customer_id), UNIQUE(from_customer_id, to_customer_id)
    );
    CREATE TABLE crm_activities (id INTEGER PRIMARY KEY, record_type TEXT, record_id INTEGER);
    CREATE TABLE crm_notes (id INTEGER PRIMARY KEY, record_type TEXT, record_id INTEGER);
    CREATE TABLE crm_attachments (id INTEGER PRIMARY KEY, record_type TEXT, record_id INTEGER);
    CREATE TABLE crm_record_tags (tag_id INTEGER, record_type TEXT, record_id INTEGER, PRIMARY KEY(tag_id, record_type, record_id));
    CREATE TABLE crm_custom_fields (id INTEGER PRIMARY KEY, entity_type TEXT);
    CREATE TABLE crm_custom_field_values (field_id INTEGER REFERENCES crm_custom_fields(id), record_id INTEGER, value TEXT, PRIMARY KEY(field_id, record_id));
    CREATE TABLE crm_audit_log (id INTEGER PRIMARY KEY, entity_type TEXT, entity_id INTEGER, action TEXT, changes_json TEXT, user_id INTEGER);
  `);
  return { db };
});
jest.mock('../../electron/services/crm.cache', () => ({ invalidate: jest.fn() }));

const { db } = require('../../electron/database/db');
const crmMerge = require('../../electron/services/crmMerge.service');
const advanced = require('../../electron/services/crmAdvanced.service');

const reset = () => {
  db.pragma('foreign_keys = OFF');
  ['crm_audit_log', 'crm_custom_field_values', 'crm_custom_fields', 'crm_record_tags', 'crm_attachments', 'crm_notes', 'crm_activities',
    'crm_relationships', 'crm_opportunities', 'sales', 'crm_leads', 'customers'].forEach((t) => db.exec(`DELETE FROM ${t}`));
  db.pragma('foreign_keys = ON');
};

describe('finding duplicates', () => {
  beforeEach(reset);

  test('groups by phone across formats and by e-mail case, and chains records into one group', () => {
    db.exec(`
      INSERT INTO customers (id, name, phone, email) VALUES
        (1, 'أحمد', '+20 100 123 4567', NULL), (2, 'أحمد س', '01001234567', 'A@x.com'),
        (3, 'أحمد سعيد', NULL, 'a@X.com'), (4, 'منى', '0111', NULL), (5, 'منى 2', '0111', NULL), (6, 'وحيد', '01099999999', NULL);
    `);
    const groups = crmMerge.findDuplicates('customer');
    expect(groups.map((g) => g.records.map((r) => r.id))).toEqual([[1, 2, 3]]); // '0111' is too short to match
  });

  test('each group says why it matched and shows the shared value', () => {
    db.exec(`
      INSERT INTO customers (id, name, phone, email) VALUES
        (1, 'أ', '01001234567', NULL), (2, 'أ2', '+20 100 123 4567', NULL),
        (3, 'ب', NULL, 'b@x.com'), (4, 'ب2', NULL, 'B@x.com');
    `);
    const groups = crmMerge.findDuplicates('customer');
    expect(groups.map((g) => [g.reason, g.key])).toEqual([['phone', '01001234567'], ['email', 'b@x.com']]);
  });

  test('the preview counts what would move and blocks a duplicate that has invoices', () => {
    db.exec(`
      INSERT INTO customers (id, name) VALUES (1, 'أ'), (2, 'ب'), (3, 'ج');
      INSERT INTO crm_opportunities VALUES (20, 2, NULL), (21, 2, NULL);
      INSERT INTO crm_notes VALUES (30, 'customer', 2), (31, 'customer', 3);
      INSERT INTO crm_activities VALUES (40, 'customer', 2);
    `);
    const clean = crmMerge.preview({ kind: 'customer', keep_id: 1, drop_ids: [2, 3] });
    expect(clean.moves).toEqual({ sales: 0, deals: 2, notes: 2, activities: 1 });
    expect(clean.blocked).toBeNull();
    expect(clean.drops.map((r) => r.id)).toEqual([2, 3]);

    db.exec('INSERT INTO sales VALUES (10, 3)');
    expect(crmMerge.preview({ kind: 'customer', keep_id: 1, drop_ids: [2, 3] })).toMatchObject({ blocked: 'invoices', moves: { sales: 1 } });
  });

  test('the preview rejects bad input like the merge does', () => {
    expect(() => crmMerge.preview(null)).toThrow();
    expect(() => crmMerge.preview({ kind: 'customer', keep_id: 1, drop_ids: [] })).toThrow('اختار');
    expect(() => crmMerge.preview({ kind: 'customer', keep_id: 1, drop_ids: [1] })).toThrow('مختلفين');
    expect(() => crmMerge.preview({ kind: 'customer', keep_id: 1, drop_ids: ['1 OR 1=1'] })).toThrow('غير صحيح');
    expect(() => crmMerge.preview({ kind: 'customer', keep_id: 1, drop_ids: [99] })).toThrow('غير موجود');
  });

  test('rejects an unknown kind', () => {
    expect(() => crmMerge.findDuplicates('company')).toThrow('نوع السجل');
  });
});

describe('merging customers', () => {
  beforeEach(reset);

  test('moves sales, deals, notes and tags to the kept customer and deletes the other', () => {
    db.exec(`
      INSERT INTO customers (id, name, phone, email, loyalty_points, email_consent) VALUES (1, 'أ', '0100', NULL, 10, 1), (2, 'أ مكرر', '0100', 'a@x.com', 5, 0);
      INSERT INTO sales VALUES (10, 2);
      INSERT INTO crm_opportunities VALUES (20, 2, NULL);
      INSERT INTO crm_notes VALUES (30, 'customer', 2);
      INSERT INTO crm_record_tags VALUES (1, 'customer', 1), (1, 'customer', 2), (2, 'customer', 2);
      INSERT INTO crm_custom_fields VALUES (1, 'customer');
      INSERT INTO crm_custom_field_values VALUES (1, 2, 'x');
      INSERT INTO crm_relationships VALUES (1, 1, 2);
    `);
    const merged = crmMerge.merge({ kind: 'customer', keep_id: 1, drop_id: 2 }, 7);

    expect(db.prepare('SELECT customer_id FROM sales').get().customer_id).toBe(1);
    expect(db.prepare('SELECT customer_id FROM crm_opportunities').get().customer_id).toBe(1);
    expect(db.prepare('SELECT record_id FROM crm_notes').get().record_id).toBe(1);
    expect(db.prepare('SELECT tag_id, record_id FROM crm_record_tags ORDER BY tag_id').all()).toEqual([{ tag_id: 1, record_id: 1 }, { tag_id: 2, record_id: 1 }]);
    expect(db.prepare('SELECT record_id FROM crm_custom_field_values').get().record_id).toBe(1);
    expect(db.prepare('SELECT COUNT(*) AS n FROM crm_relationships').get().n).toBe(0); // would have linked 1 to itself
    expect(db.prepare('SELECT COUNT(*) AS n FROM customers WHERE id = 2').get().n).toBe(0);
    expect(merged).toMatchObject({ id: 1, email: 'a@x.com', loyalty_points: 15, email_consent: 0 }); // an opt-out is never undone
    expect(db.prepare("SELECT action FROM crm_audit_log WHERE entity_type = 'customer'").get().action).toBe('merged');
  });

  test('refuses the same record twice, a missing record and a non-numeric id', () => {
    db.exec("INSERT INTO customers (id, name) VALUES (1, 'أ')");
    expect(() => crmMerge.merge({ kind: 'customer', keep_id: 1, drop_id: 1 })).toThrow('مختلفين');
    expect(() => crmMerge.merge({ kind: 'customer', keep_id: 1, drop_id: 9 })).toThrow('غير موجود');
    expect(() => crmMerge.merge({ kind: 'customer', keep_id: '1; DROP TABLE customers', drop_id: 2 })).toThrow('غير صحيح');
    expect(() => crmMerge.merge({ kind: 'sales', keep_id: 1, drop_id: 2 })).toThrow('نوع السجل');
    expect(db.prepare('SELECT COUNT(*) AS n FROM customers').get().n).toBe(1);
  });

  test('a failure rolls everything back', () => {
    db.exec(`
      INSERT INTO customers (id, name) VALUES (1, 'أ'), (2, 'ب');
      INSERT INTO sales VALUES (10, 2);
    `);
    db.exec("CREATE TRIGGER block_delete BEFORE DELETE ON customers BEGIN SELECT RAISE(ABORT, 'blocked'); END;");
    expect(() => crmMerge.merge({ kind: 'customer', keep_id: 1, drop_id: 2 })).toThrow('blocked');
    db.exec('DROP TRIGGER block_delete');
    expect(db.prepare('SELECT customer_id FROM sales').get().customer_id).toBe(2);
  });
});

describe('merging leads and importing', () => {
  beforeEach(reset);

  test('a converted duplicate hands its customer to the kept lead and deals follow', () => {
    db.exec(`
      INSERT INTO customers (id, name) VALUES (5, 'عميل');
      INSERT INTO crm_leads (id, name, phone, expected_value) VALUES (1, 'ل', '0100', 100);
      INSERT INTO crm_leads (id, name, phone, expected_value, status, customer_id) VALUES (2, 'ل مكرر', '0100', 300, 'converted', 5);
      INSERT INTO crm_opportunities VALUES (20, 5, 2);
    `);
    const merged = crmMerge.merge({ kind: 'lead', keep_id: 1, drop_id: 2 });
    expect(merged).toMatchObject({ id: 1, status: 'converted', customer_id: 5, expected_value: 300 });
    expect(db.prepare('SELECT lead_id FROM crm_opportunities').get().lead_id).toBe(1);
  });

  test('the import skips rows already known as a lead, a customer or earlier in the file', () => {
    db.exec(`
      INSERT INTO customers (id, name, phone) VALUES (1, 'قديم', '01000000001');
      INSERT INTO crm_leads (id, name, email) VALUES (1, 'ل', 'known@x.com');
    `);
    const result = advanced.importLeads([
      { name: 'جديد', phone: '01111111111' },
      { name: 'نفس العميل', phone: '+20 100 000 0001' },
      { name: 'نفس الليد', email: 'KNOWN@x.com' },
      { name: 'مكرر في الملف', phone: '011 1111 1111' },
      { name: '' },
    ], 1);
    expect(result).toMatchObject({ imported: 1, duplicates: 3, skipped: 1 });
  });
});
