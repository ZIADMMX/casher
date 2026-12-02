// Deals, campaigns and lead import against the real schema, through the real services.
const originalUserDataDir = process.env.FOX_USER_DATA_DIR;
process.env.FOX_USER_DATA_DIR = ':memory:';
const { db, runAllMigrations, closeDatabase } = require('../../electron/database/db');
if (originalUserDataDir === undefined) delete process.env.FOX_USER_DATA_DIR;
else process.env.FOX_USER_DATA_DIR = originalUserDataDir;

jest.mock('../../electron/services/notifications.service', () => ({ notify: jest.fn() }));

const crmService = require('../../electron/services/crm.service');
const advanced = require('../../electron/services/crmAdvanced.service');
const NotificationsService = require('../../electron/services/notifications.service');

const insert = (sql, ...params) => Number(db.prepare(sql).run(...params).lastInsertRowid);
let customerId;
let ownerId;
let openStage;
let wonStage;
let lostStage;

beforeAll(() => {
  jest.spyOn(console, 'log').mockImplementation(() => {});
  runAllMigrations();
  // initDatabase() adds these two legacy columns at app start; migrations alone do not.
  for (const [name, definition] of [['rating', 'INTEGER DEFAULT 5'], ['tier', "TEXT DEFAULT 'Regular'"]]) {
    if (!db.prepare('PRAGMA table_info(customers)').all().some((column) => column.name === name)) db.exec(`ALTER TABLE customers ADD COLUMN ${name} ${definition}`);
  }
  db.pragma('foreign_keys = ON');
  customerId = insert("INSERT INTO customers (name, phone) VALUES ('شركة النور', '01000000001')");
  ownerId = db.prepare('SELECT id FROM users WHERE is_active = 1 ORDER BY id LIMIT 1').get()?.id
    ?? insert("INSERT INTO users (username, password_hash, role) VALUES ('sales', 'x', 'cashier')");
  const stages = advanced.getPipelineStages();
  openStage = stages.find((stage) => stage.outcome === 'open');
  wonStage = stages.find((stage) => stage.outcome === 'won');
  lostStage = stages.find((stage) => stage.outcome === 'lost');
});
afterAll(() => {
  console.log.mockRestore();
  closeDatabase();
});

const newDeal = (extra = {}) => advanced.createOpportunity({
  customer_id: customerId, title: 'تجهيز مكتب', expected_value: 1000, pipeline_stage_id: openStage.id, ...extra,
}, ownerId);

describe('deals', () => {
  test('a new deal starts open with the probability of its stage and the creator as owner', () => {
    const id = newDeal();
    const deal = db.prepare('SELECT * FROM crm_opportunities WHERE id = ?').get(id);
    expect(deal).toMatchObject({ pipeline_stage_id: openStage.id, probability: openStage.probability, user_id: ownerId });
    expect(deal.closed_at).toBeNull();
  });

  test('a deal cannot start in a missing or inactive stage', () => {
    expect(() => newDeal({ pipeline_stage_id: 99999 })).toThrow();
    const id = insert("INSERT INTO crm_pipeline_stages (stage_key, label, outcome, probability, display_order, is_active) VALUES ('old', 'قديمة', 'open', 5, 99, 0)");
    expect(() => newDeal({ pipeline_stage_id: id })).toThrow('غير موجودة أو غير مفعّلة');
    expect(() => advanced.moveOpportunity({ opportunity_id: newDeal(), stage_id: id })).toThrow('غير موجودة أو غير مفعّلة');
  });

  test('moving to won sets the close date; moving to lost keeps the reason; reopening clears both', () => {
    const id = newDeal();
    expect(advanced.moveOpportunity({ opportunity_id: id, stage_id: wonStage.id }, ownerId)).toMatchObject({ stage: 'won', probability: wonStage.probability });
    expect(db.prepare('SELECT closed_at FROM crm_opportunities WHERE id = ?').get(id).closed_at).not.toBeNull();

    const lost = advanced.moveOpportunity({ opportunity_id: id, stage_id: lostStage.id, lost_reason: '  السعر  ' }, ownerId);
    expect(lost).toMatchObject({ stage: 'lost', lost_reason: 'السعر' });

    const reopened = advanced.moveOpportunity({ opportunity_id: id, stage_id: openStage.id, lost_reason: 'يتجاهل' }, ownerId);
    expect(reopened.lost_reason).toBeNull();
    expect(db.prepare('SELECT closed_at FROM crm_opportunities WHERE id = ?').get(id).closed_at).toBeNull();
  });

  test('a lost reason over 200 characters is refused and the deal does not move', () => {
    const id = newDeal();
    expect(() => advanced.moveOpportunity({ opportunity_id: id, stage_id: lostStage.id, lost_reason: 'x'.repeat(201) })).toThrow('أطول');
    expect(db.prepare('SELECT stage FROM crm_opportunities WHERE id = ?').get(id).stage).not.toBe('lost');
  });

  test('assigning needs an active user and records the change in the audit log', () => {
    const id = newDeal({ user_id: null });
    expect(() => advanced.assignOpportunity({ opportunity_id: id, owner_user_id: 99999 })).toThrow('المسؤول');
    expect(advanced.assignOpportunity({ opportunity_id: id, owner_user_id: ownerId }, ownerId).user_id).toBe(ownerId);
    expect(db.prepare("SELECT COUNT(*) AS n FROM crm_audit_log WHERE entity_type = 'opportunity' AND entity_id = ? AND action = 'owner_changed'").get(id).n).toBe(1);
  });

  test('assigning or moving a deal that does not exist fails instead of passing silently', () => {
    expect(() => advanced.assignOpportunity({ opportunity_id: 987654, owner_user_id: ownerId })).toThrow('غير موجودة');
  });

  test('the report counts what the pipeline holds', () => {
    const report = require('../../electron/repositories/crm/reports').getCrmReport();
    expect(report.stages.reduce((sum, stage) => sum + stage.count, 0))
      .toBe(db.prepare('SELECT COUNT(*) AS n FROM crm_opportunities').get().n);
  });
});

describe('campaigns', () => {
  const sell = (name, monthsAgo) => {
    const product = insert('INSERT INTO products (name) VALUES (?)', name);
    const variant = insert('INSERT INTO product_variants (product_id, purchase_price, selling_price) VALUES (?, 10, 20)', product);
    const sale = insert(
      "INSERT INTO sales (customer_id, total_amount, payment_method, created_at) VALUES (?, 20, 'cash', datetime('now', ?))",
      customerId, `-${monthsAgo} months`
    );
    insert('INSERT INTO sale_items (sale_id, variant_id, quantity, unit_price) VALUES (?, ?, 1, 20)', sale, variant);
  };
  const campaignData = (extra = {}) => ({
    name: 'حملة الفلتر', product_keyword: 'فلتر', offer_title: 'خصم الصيانة', months_since_purchase: 6, follow_up_days: 3, discount_percentage: 10, ...extra,
  });

  test('validates the campaign before saving anything', () => {
    const before = db.prepare('SELECT COUNT(*) AS n FROM crm_campaigns').get().n;
    for (const bad of [{ name: '' }, { product_keyword: ' ' }, { months_since_purchase: 0 }, { months_since_purchase: 121 }, { follow_up_days: -1 }, { discount_percentage: 101 }]) {
      expect(() => crmService.createCampaign(campaignData(bad))).toThrow();
    }
    expect(db.prepare('SELECT COUNT(*) AS n FROM crm_campaigns').get().n).toBe(before);
  });

  test('the audience is customers who bought the product long enough ago, and reminders are created once', () => {
    sell('فلتر زيت', 8);
    const campaign = crmService.createCampaign(campaignData());
    expect(crmService.getCampaignAudience(campaign.id).map((c) => c.id)).toEqual([customerId]);

    expect(crmService.createCampaignReminders(campaign.id)).toEqual({ createdCount: 1 });
    expect(NotificationsService.notify).toHaveBeenCalledTimes(1);
    expect(crmService.createCampaignReminders(campaign.id)).toEqual({ createdCount: 0 }); // running it again adds nothing
    expect(NotificationsService.notify).toHaveBeenCalledTimes(1);
    expect(crmService.getAllCampaigns().find((c) => c.id === campaign.id).reminders_created).toBe(1);
    expect(crmService.getCampaignAudience(campaign.id)[0].reminder_created).toBe(1);
  });

  test('a recent purchase or another product keeps the customer out of the audience', () => {
    sell('فلتر هواء', 1); // too recent: the latest matching purchase decides
    const campaign = crmService.createCampaign(campaignData({ name: 'حملة البطاريات', product_keyword: 'بطارية' }));
    expect(crmService.getCampaignAudience(campaign.id)).toEqual([]);
  });

  test('a keyword with SQL wildcards or quotes is treated as text', () => {
    const campaign = crmService.createCampaign(campaignData({ name: 'x', product_keyword: "'; DROP TABLE customers; --" }));
    expect(crmService.getCampaignAudience(campaign.id)).toEqual([]);
    expect(db.prepare('SELECT COUNT(*) AS n FROM customers').get().n).toBeGreaterThan(0);
  });

  test('a missing or malformed campaign id is refused', () => {
    expect(() => crmService.getCampaignAudience('abc')).toThrow('معرف الحملة');
    expect(() => crmService.createCampaignReminders(98765)).toThrow('غير موجودة');
  });
});

describe('lead import', () => {
  test('imports Arabic or English headers, reports bad rows with their sheet row number, and skips duplicates', () => {
    insert("INSERT INTO crm_leads (name, phone) VALUES ('موجود', '01222222222')");
    const result = advanced.importLeads([
      { 'الاسم': 'ليد عربي', 'رقم الهاتف': '01111111111', 'المصدر': 'فيسبوك', 'القيمة المتوقعة': '500' },
      { name: 'english lead', email: 'lead@x.com' },
      { 'الاسم': 'مكرر', 'رقم الهاتف': '+20 122 222 2222' },
      { 'الاسم': 'إيميل غلط', 'البريد الإلكتروني': 'not-an-email' },
      { 'الاسم': 'قيمة سالبة', 'القيمة المتوقعة': '-5' },
      { 'رقم الهاتف': '01333333333' },
    ], ownerId);

    expect(result.imported).toBe(2);
    expect(result.duplicates).toBe(1);
    expect(result.skipped).toBe(3);
    expect(result.errors.map((error) => error.row)).toEqual([5, 6, 7]);
    expect(db.prepare("SELECT source, expected_value FROM crm_leads WHERE name = 'ليد عربي'").get()).toEqual({ source: 'فيسبوك', expected_value: 500 });
  });

  test('importing the same file twice adds nothing the second time', () => {
    const rows = [{ 'الاسم': 'مرتين', 'رقم الهاتف': '01444444444' }];
    expect(advanced.importLeads(rows, ownerId).imported).toBe(1);
    expect(advanced.importLeads(rows, ownerId)).toMatchObject({ imported: 0, duplicates: 1 });
  });

  test('anything that is not a list of rows is refused', () => {
    expect(() => advanced.importLeads(null)).toThrow();
    expect(() => advanced.importLeads('rows')).toThrow();
  });
});
