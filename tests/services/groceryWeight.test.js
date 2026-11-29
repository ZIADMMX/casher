/** @description A product marked "sold by weight" is flagged on the scan result and the speed key, so the till asks for the weight. */
jest.mock('electron', () => ({ BrowserWindow: { getAllWindows: () => [] }, Notification: null }));

const { db, initDatabase, runAllMigrations } = require('../../electron/database/db');
initDatabase();
runAllMigrations();
const grocery = require('../../electron/services/grocery.service');

const stamp = Date.now();
let variantId;
let productId;

beforeAll(() => {
  productId = Number(db.prepare('INSERT INTO products (name) VALUES (?)').run(`طماطم ${stamp}`).lastInsertRowid);
  variantId = Number(db.prepare('INSERT INTO product_variants (product_id, sku, barcode, purchase_price, selling_price, stock_quantity) VALUES (?, ?, ?, 5, 10, 50)')
    .run(productId, `W-${stamp}`, `9${String(stamp).slice(-11)}1`).lastInsertRowid);
});

test('a plain product is not flagged, then toggling flags the scan and the speed key', () => {
  const code = db.prepare('SELECT barcode FROM product_variants WHERE id = ?').get(variantId).barcode;
  expect(grocery.resolveBarcode(code).soldByWeight).toBe(false);

  grocery.setSoldByWeight({ variantId, soldByWeight: true });
  expect(grocery.resolveBarcode(code).soldByWeight).toBe(true);
  expect(db.prepare('SELECT sold_by_weight FROM products WHERE id = ?').get(productId).sold_by_weight).toBe(1);

  const key = grocery.createSpeedKey({ variant_id: variantId, label: 'طماطم', shortcut_code: `T${stamp}` });
  expect(grocery.getAllSpeedKeys().find((k) => k.id === key.id).sold_by_weight).toBe(1);

  grocery.setSoldByWeight({ variantId, soldByWeight: false });
  expect(grocery.resolveBarcode(code).soldByWeight).toBe(false);
});

test('an unknown variant is rejected', () => {
  expect(() => grocery.setSoldByWeight({ variantId: 99999999, soldByWeight: true })).toThrow('الصنف غير موجود');
});
