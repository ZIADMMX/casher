// A clothing shop: one garment in many sizes and colors, labels per piece, and a maker's barcode that survives edits.
const Database = require('better-sqlite3');
const fs = require('node:fs');
const path = require('node:path');

const mockDb = new Database(':memory:');
mockDb.pragma('foreign_keys = ON');
jest.mock('../../electron/database/db', () => ({ db: mockDb, dbPath: ':memory:' }));

const bcrypt = require('bcryptjs');
const authService = require('../../electron/services/auth.service');
const productsService = require('../../electron/services/products.service');
const usersRepo = require('../../electron/repositories/users.repository');
const inventoryRepo = require('../../electron/repositories/inventory.repository');
const { DEFAULT_ROLES } = require('../../electron/services/enterprise/defaults');

describe('clothing variants', () => {
  let shirt;
  const variantsOf = (productId) => mockDb.prepare('SELECT * FROM product_variants WHERE product_id = ? ORDER BY id').all(productId);

  beforeAll(() => {
    mockDb.exec(fs.readFileSync(path.join(__dirname, '../../electron/database/schema.sql'), 'utf-8'));
    inventoryRepo.createBranch({ name: 'الفرع الرئيسي' });
    usersRepo.create({ username: 'owner', passwordHash: bcrypt.hashSync('owner-pass', 4), role: 'admin', forcePasswordChange: false });
    usersRepo.create({ username: 'cashier1', passwordHash: bcrypt.hashSync('cashier-pass', 4), role: 'cashier', forcePasswordChange: false });
    const enterpriseRepo = require('../../electron/repositories/enterprise.repository');
    for (const role of DEFAULT_ROLES) {
      enterpriseRepo.createRole(role.role_key, role.role_name, role.description, role.is_system);
      enterpriseRepo.setRolePermissions(role.role_key, role.permissions);
    }
    authService.login('owner', 'owner-pass');
    shirt = productsService.addProductWithVariant({ name: 'تيشيرت قطن', sellingPrice: 300, stockQuantity: 0, size: 'M', color: 'أسود' });
  });
  afterAll(() => mockDb.close());

  test('makes every size x color, skips what exists, and gives each its own code and stock row', () => {
    const result = productsService.addVariantsBulk(shirt.productId, { sizes: 'S, M, L', colors: 'أسود، أبيض', sellingPrice: 300, stockQuantity: 5 });
    expect(result.created).toBe(5); // 6 combinations, M/أسود already exists
    expect(result.skipped).toBe(1);

    const all = variantsOf(shirt.productId);
    expect(all).toHaveLength(6);
    expect(new Set(all.map((v) => v.barcode)).size).toBe(6);
    expect(new Set(all.map((v) => v.sku)).size).toBe(6);
    const fresh = all.find((v) => v.size === 'L' && v.color === 'أبيض');
    expect(fresh).toMatchObject({ selling_price: 300, stock_quantity: 5 });
    expect(inventoryRepo.getStockQuantity(inventoryRepo.getDefaultWarehouseId(), fresh.id)).toBe(5);

    expect(productsService.addVariantsBulk(shirt.productId, { sizes: ['s', 'm'], colors: ['أسود'], sellingPrice: 300 }).created).toBe(0);
  });

  test('sizes only, colors only, and bad input', () => {
    const jeans = productsService.addProductWithVariant({ name: 'بنطلون', sellingPrice: 500, stockQuantity: 0 });
    expect(productsService.addVariantsBulk(jeans.productId, { sizes: ['30', '32', '34'], sellingPrice: 500 }).created).toBe(3);
    expect(productsService.addVariantsBulk(jeans.productId, { colors: 'كحلي', sellingPrice: 500 }).created).toBe(1);
    expect(() => productsService.addVariantsBulk(jeans.productId, { sellingPrice: 500 })).toThrow('مقاس أو لون');
    expect(() => productsService.addVariantsBulk(jeans.productId, { sizes: 'XL', sellingPrice: 0 })).toThrow('سعر');
    expect(() => productsService.addVariantsBulk(jeans.productId, { sizes: 'XL', sellingPrice: 10, stockQuantity: -1 })).toThrow('الكمية');
    expect(() => productsService.addVariantsBulk(99999, { sizes: 'XL', sellingPrice: 10 })).toThrow('غير موجود');
    const many = Array.from({ length: 21 }, (_, i) => `ل${i}`).join(',');
    expect(() => productsService.addVariantsBulk(jeans.productId, { sizes: Array.from({ length: 11 }, (_, i) => `${i}`).join(','), colors: many, sellingPrice: 10 })).toThrow('أقصى');
  });

  test('a cashier cannot create variants', () => {
    authService.logout();
    authService.login('cashier1', 'cashier-pass');
    expect(() => productsService.addVariantsBulk(shirt.productId, { sizes: 'XXL', sellingPrice: 300 })).toThrow();
    authService.logout();
    authService.login('owner', 'owner-pass');
  });

  test('changing a size renames the auto code but keeps a maker barcode', () => {
    const auto = variantsOf(shirt.productId).find((v) => v.size === 'S' && v.color === 'أبيض');
    const maker = variantsOf(shirt.productId).find((v) => v.size === 'L' && v.color === 'أسود');
    productsService.updateVariant(maker.id, { size: 'L', color: 'أسود', sellingPrice: 300, barcode: '6221234567890', stockQuantity: maker.stock_quantity });

    productsService.updateVariant(maker.id, { size: 'XL', color: 'أسود', sellingPrice: 300, stockQuantity: maker.stock_quantity });
    const afterMaker = mockDb.prepare('SELECT sku, barcode FROM product_variants WHERE id = ?').get(maker.id);
    expect(afterMaker.barcode).toBe('6221234567890');
    expect(afterMaker.sku).toMatch(/-XL$/);

    productsService.updateVariant(auto.id, { size: 'XS', color: 'أبيض', sellingPrice: 300, stockQuantity: auto.stock_quantity });
    const afterAuto = mockDb.prepare('SELECT sku, barcode FROM product_variants WHERE id = ?').get(auto.id);
    expect(afterAuto.sku).toMatch(/-XS$/);
    expect(afterAuto.barcode).toBe(afterAuto.sku);
  });
});
