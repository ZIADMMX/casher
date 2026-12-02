jest.mock('../../electron/database/db', () => {
  const Database = require('better-sqlite3');
  const db = new Database(':memory:');
  db.exec(`
    CREATE TABLE users (id INTEGER PRIMARY KEY, username TEXT);
    CREATE TABLE customers (id INTEGER PRIMARY KEY, name TEXT, phone TEXT);
    CREATE TABLE products (id INTEGER PRIMARY KEY, name TEXT, is_active INTEGER DEFAULT 1, is_service INTEGER DEFAULT 0);
    CREATE TABLE product_variants (id INTEGER PRIMARY KEY, product_id INTEGER, size TEXT, color TEXT, sku TEXT, barcode TEXT, selling_price REAL, purchase_price REAL DEFAULT 7, stock_quantity REAL DEFAULT 5);
    CREATE TABLE sales (id INTEGER PRIMARY KEY);
    CREATE TABLE crm_pipeline_stages (id INTEGER PRIMARY KEY, label TEXT, outcome TEXT, probability INTEGER, display_order INTEGER, is_active INTEGER DEFAULT 1);
    CREATE TABLE crm_opportunities (
      id INTEGER PRIMARY KEY, customer_id INTEGER, user_id INTEGER, title TEXT, expected_value REAL, stage TEXT,
      pipeline_stage_id INTEGER, probability INTEGER DEFAULT 10, lost_reason TEXT, closed_at TEXT, updated_at TEXT,
      updated_by INTEGER, last_stage_changed_at TEXT, stage_stale_reminded_at TEXT
    );
  `);
  require('../../electron/database/migrations/crm').ensureCrmQuotes(db);
  db.exec(`
    INSERT INTO users VALUES (1, 'admin');
    INSERT INTO customers VALUES (1, 'شركة النور', '0100');
    INSERT INTO products (id, name) VALUES (1, 'مكتب');
    INSERT INTO product_variants (id, product_id, size, color, sku, selling_price) VALUES (1, 1, NULL, NULL, 'DESK-1', 1000), (2, 1, 'كبير', NULL, 'DESK_L', 2500);
    INSERT INTO products VALUES (2, '50% خصم', 1, 0), (3, 'خدمة تركيب', 1, 1), (4, 'مكتب قديم', 0, 0);
    INSERT INTO product_variants (id, product_id, selling_price) VALUES (3, 2, 10), (4, 3, 300), (5, 4, 1);
    INSERT INTO crm_pipeline_stages VALUES (1, 'تفاوض', 'open', 50, 1, 1), (2, 'رابحة', 'won', 100, 2, 1);
    INSERT INTO crm_opportunities (id, customer_id, title, expected_value, stage, pipeline_stage_id, probability)
      VALUES (1, 1, 'تجهيز مكتب', 5000, 'proposal', 1, 50), (2, 1, 'صفقة تانية', 1000, 'proposal', 1, 10);
  `);
  return { db };
});
jest.mock('../../electron/services/crm.cache', () => ({ invalidate: jest.fn() }));
const mockAuth = { requireAuth: jest.fn(), hasGrantedPermission: jest.fn(() => true) };
jest.mock('../../electron/services/auth.service', () => mockAuth);
const mockCreateSale = jest.fn();
jest.mock('../../electron/services/sales.service', () => ({ createSale: (...a) => mockCreateSale(...a) }));

const { db } = require('../../electron/database/db');
const quotes = require('../../electron/services/crmQuotes.service');
const pipeline = require('../../electron/repositories/crm/pipeline');

describe('pipeline forecast', () => {
  test('each stage reports its value and its value weighted by deal probability', () => {
    const open = pipeline.getPipelineStages().find((stage) => stage.label === 'تفاوض');
    expect(open.total_value).toBe(6000);
    expect(open.forecast_value).toBe(2600); // 5000 x 50% + 1000 x 10%
  });
});

describe('CRM quotes', () => {
  beforeEach(() => {
    mockCreateSale.mockReset();
    mockAuth.requireAuth.mockReset();
    mockAuth.hasGrantedPermission.mockReturnValue(true);
  });

  test('a user without the discount right cannot set a custom price, and a logged-out caller cannot do anything', () => {
    mockAuth.hasGrantedPermission.mockReturnValue(false);
    expect(() => quotes.createQuote({ opportunity_id: 1, items: [{ variant_id: 1, quantity: 1, unit_price: 1 }] })).toThrow('الخصم');
    expect(quotes.createQuote({ opportunity_id: 1, items: [{ variant_id: 1, quantity: 1, unit_price: 1000 }] }).subtotal).toBe(1000); // the catalog price itself is fine
    mockAuth.requireAuth.mockImplementation(() => { throw new Error('يجب تسجيل الدخول أولاً'); });
    expect(() => quotes.createQuote({ opportunity_id: 1, items: [{ variant_id: 1, quantity: 1 }] })).toThrow('تسجيل الدخول');
    expect(() => quotes.convertToSale({ quote_id: 1, payment_method: 'cash' })).toThrow('تسجيل الدخول');
    expect(() => quotes.setStatus(1, 'sent')).toThrow('تسجيل الدخول');
  });

  test('prices default to the catalog and the total comes from the server', () => {
    const quote = quotes.createQuote({
      opportunity_id: 1, discount: 200,
      items: [{ variant_id: 1, quantity: 2 }, { variant_id: 2, quantity: 1, unit_price: 2000 }],
    }, 1);
    expect(quote).toMatchObject({ status: 'draft', subtotal: 4000, total: 3800 });
    expect(quote.quote_number).toMatch(/^Q-[0-9]{5}$/);
    expect(quote.items.map((item) => item.unit_price)).toEqual([1000, 2000]);
    expect(quote.customer_name).toBe('شركة النور');
  });

  test('rejects an empty quote, an unknown variant and a discount above the subtotal', () => {
    expect(() => quotes.createQuote({ opportunity_id: 1, items: [] })).toThrow();
    expect(() => quotes.createQuote({ opportunity_id: 1, items: [{ variant_id: 99, quantity: 1 }] })).toThrow('غير موجود');
    expect(() => quotes.createQuote({ opportunity_id: 1, discount: 5000, items: [{ variant_id: 1, quantity: 1 }] })).toThrow('الخصم');
  });

  test('status only moves forward and never to invoiced by hand', () => {
    const { id } = quotes.createQuote({ opportunity_id: 1, items: [{ variant_id: 1, quantity: 1 }] });
    expect(() => quotes.setStatus(id, 'invoiced')).toThrow();
    expect(quotes.setStatus(id, 'sent').status).toBe('sent');
    expect(quotes.setStatus(id, 'accepted').status).toBe('accepted');
    expect(() => quotes.setStatus(id, 'sent')).toThrow('لا يمكن');
  });

  test('converting bills the quote through the sale path, marks it invoiced and the deal won', () => {
    const { id } = quotes.createQuote({ opportunity_id: 1, discount: 100, items: [{ variant_id: 1, quantity: 3, unit_price: 900 }] });
    db.exec('INSERT INTO sales (id) VALUES (77)');
    mockCreateSale.mockReturnValue({ saleId: 77, totalAmount: 2600 });

    const result = quotes.convertToSale({ quote_id: id, payment_method: 'cash' }, 1);

    expect(mockCreateSale).toHaveBeenCalledWith(expect.objectContaining({
      quoteId: id, paymentMethod: 'cash', customerId: 1, idempotencyKey: `crm-quote-${id}`,
    }));
    expect(result.quote).toMatchObject({ status: 'invoiced', sale_id: 77 });
    expect(db.prepare('SELECT stage, pipeline_stage_id FROM crm_opportunities WHERE id = 1').get()).toEqual({ stage: 'won', pipeline_stage_id: 2 });
    expect(() => quotes.convertToSale({ quote_id: id, payment_method: 'cash' }, 1)).toThrow('اتحوّل');
  });

  test('an expired or rejected quote cannot be billed', () => {
    const expired = quotes.createQuote({ opportunity_id: 2, valid_until: '2020-01-01', items: [{ variant_id: 1, quantity: 1 }] });
    expect(() => quotes.getBilling(expired.id)).toThrow('منتهي');
    const rejected = quotes.createQuote({ opportunity_id: 2, items: [{ variant_id: 1, quantity: 1 }] });
    quotes.setStatus(rejected.id, 'rejected');
    expect(() => quotes.getBilling(rejected.id)).toThrow('مرفوض');
  });
});

describe('pipeline card summary', () => {
  test('adds the weighted value and the newest quote without touching the cached list', () => {
    const deals = [{ id: 1, expected_value: 5000, probability: 50 }, { id: 2, expected_value: 1000, probability: 10 }, { id: 999, expected_value: 100, probability: 100 }];
    const result = quotes.withQuoteSummary(deals);
    expect(result.map((d) => d.weighted_value)).toEqual([2500, 100, 100]);
    expect(result[0].latest_quote).toMatchObject({ status: expect.any(String) });
    expect(result[2].latest_quote).toBeNull();
    expect(deals[0]).not.toHaveProperty('weighted_value');
  });
});

describe('quote builder helpers', () => {
  beforeEach(() => {
    mockAuth.requireAuth.mockReset();
    mockAuth.hasGrantedPermission.mockReturnValue(true);
  });

  test('the preview prices lines with the same rules as saving, and saves nothing', () => {
    const before = db.prepare('SELECT COUNT(*) AS n FROM crm_quotes').get().n;
    const result = quotes.previewQuote({ discount: 100, items: [{ variant_id: 1, quantity: 2 }, { variant_id: 2, quantity: 1, unit_price: 2000 }] });
    expect(result).toMatchObject({ subtotal: 4000, discount: 100, total: 3900 });
    expect(result.lines.map((line) => [line.name, line.unit_price, line.line_total])).toEqual([['مكتب', 1000, 2000], ['مكتب - كبير', 2000, 2000]]);
    expect(db.prepare('SELECT COUNT(*) AS n FROM crm_quotes').get().n).toBe(before);
  });

  test('the preview refuses a custom price without the discount right, a bad discount and a logged-out caller', () => {
    mockAuth.hasGrantedPermission.mockReturnValue(false);
    expect(() => quotes.previewQuote({ items: [{ variant_id: 1, quantity: 1, unit_price: 1 }] })).toThrow('الخصم');
    mockAuth.hasGrantedPermission.mockReturnValue(true);
    expect(() => quotes.previewQuote({ discount: 99999, items: [{ variant_id: 1, quantity: 1 }] })).toThrow('الخصم');
    mockAuth.requireAuth.mockImplementation(() => { throw new Error('يجب تسجيل الدخول أولاً'); });
    expect(() => quotes.previewQuote({ items: [{ variant_id: 1, quantity: 1 }] })).toThrow('تسجيل الدخول');
  });

  test('item search matches name or SKU, hides inactive products and cost, and treats % and _ as text', () => {
    const byName = quotes.searchItems('مكتب');
    expect(byName.map((r) => r.variant_id)).toEqual([1, 2]); // the inactive "مكتب قديم" is not offered
    expect(byName[0]).toEqual({ variant_id: 1, name: 'مكتب', price: 1000, stock: 5 }); // no purchase_price
    expect(quotes.searchItems('DESK_L').map((r) => r.variant_id)).toEqual([2]);
    expect(quotes.searchItems('%').map((r) => r.variant_id)).toEqual([3]); // only the product that really has a % in its name
    expect(quotes.searchItems('خدمة')[0].stock).toBeNull(); // a service has no stock
    expect(quotes.searchItems('  ')).toEqual([]);
    expect(quotes.searchItems("'; DROP TABLE crm_quotes; --")).toEqual([]);
    expect(db.prepare('SELECT COUNT(*) AS n FROM crm_quotes').get().n).toBeGreaterThan(0);
  });

  test('the printed page shows the quote and escapes what the user typed', () => {
    const { buildQuoteHtml } = require('../../electron/services/crmQuotePrint.service');
    const html = buildQuoteHtml({
      quote_number: 'Q-00001', customer_name: '<b>عميل</b>', customer_phone: '010', opportunity_title: 'صفقة', valid_until: null,
      items: [{ product_name: 'مكتب', quantity: 2, unit_price: 1000 }], subtotal: 2000, discount: 100, total: 1900, notes: '<script>x</script>',
    });
    expect(html).toContain('Q-00001');
    expect(html).toContain('1,900.00');
    expect(html).not.toContain('<script>x</script>');
    expect(html).toContain('&lt;b&gt;عميل&lt;/b&gt;');
    expect(html).not.toMatch(/purchase|cost|تكلفة/);
  });
});
