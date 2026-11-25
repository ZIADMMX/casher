// Provisioning writes each sector's own data: gym packages land in the real
// packages table with the prices the owner edited, services carry no stock.
const originalUserDataDir = process.env.FOX_USER_DATA_DIR;
process.env.FOX_USER_DATA_DIR = ':memory:';
const { db, runAllMigrations, closeDatabase } = require('../../electron/database/db');
const onboardingRepo = require('../../electron/repositories/onboarding.repository');
const { validateProvisionPayload } = require('../../electron/validators/onboarding.validator');
if (originalUserDataDir === undefined) delete process.env.FOX_USER_DATA_DIR;
else process.env.FOX_USER_DATA_DIR = originalUserDataDir;

describe('onboarding provisioning', () => {
  beforeAll(() => {
    jest.spyOn(console, 'log').mockImplementation(() => {});
    runAllMigrations();
  });

  afterAll(() => {
    console.log.mockRestore();
    closeDatabase();
  });

  it('ships no sample products or add-ons: the owner types everything', () => {
    for (const preset of onboardingRepo.getPresets()) {
      expect(preset.starter_products).toEqual([]);
      expect(preset.starter_addons).toEqual([]);
    }
  });

  it('creates gym packages from the plan items the owner entered, and stock only for goods', () => {
    const preset = onboardingRepo.getPresetByKey('subscriptions_gym');
    const category = preset.starter_categories[0].name;
    const products = [
      { name: 'عضوية شهرية', category_name: category, selling_price: 500, is_service: true, package: { type: 'time_based', duration_days: 30 } },
      { name: 'باقة 12 حصة', category_name: category, selling_price: 900, is_service: true, package: { type: 'session_based', duration_days: 60, total_credits: 12 } },
      { name: 'بروتين', category_name: category, selling_price: 100, purchase_price: 70, stock_quantity: 40 },
      // a hand-added item without terms stays a plain service, not a package
      { name: 'جلسة InBody', category_name: category, selling_price: 100, is_service: true },
    ];

    const payload = validateProvisionPayload({ sectorKey: 'subscriptions_gym', storeName: 'جيم', categories: preset.starter_categories, products });
    const summary = onboardingRepo.provisionSectorData(payload);

    const packages = db.prepare('SELECT name, type, price, duration_days, total_credits FROM packages ORDER BY id').all();
    expect(summary.packages_count).toBe(2);
    expect(packages.find((p) => p.name.includes('شهرية'))).toMatchObject({ price: 500, duration_days: 30, type: 'time_based' });
    expect(packages.find((p) => p.name.includes('12'))).toMatchObject({ total_credits: 12, type: 'session_based' });

    const rows = db.prepare(`
      SELECT p.name, p.is_service, v.stock_quantity, v.barcode
      FROM products p JOIN product_variants v ON v.product_id = p.id
    `).all();
    for (const row of rows.filter((r) => r.is_service)) {
      expect(row).toMatchObject({ stock_quantity: 0, barcode: null });
    }
    expect(rows.find((r) => r.name.includes('بروتين'))).toMatchObject({ is_service: 0, stock_quantity: 40 });
  });
});
