// A finished work order is billed through the real till: parts leave the stock, the order is handed over once,
// and a short stock stops the whole sale without touching the order.
const Database = require('better-sqlite3');
const fs = require('node:fs');
const path = require('node:path');
const bcrypt = require('bcryptjs');
const { CASHIER_PERMISSIONS } = require('../../electron/services/enterprise/defaults');

const mockDb = new Database(':memory:');
mockDb.pragma('foreign_keys = ON');
jest.mock('../../electron/database/db', () => ({ db: mockDb, dbPath: ':memory:' }));
jest.mock('electron', () => ({ BrowserWindow: { getAllWindows: () => [] }, Notification: null }));
jest.mock('../../electron/services/notifications.service', () => ({ notify: jest.fn() }));

const authService = require('../../electron/services/auth.service');
const attendanceService = require('../../electron/services/attendance.service');
const shiftsService = require('../../electron/services/shifts.service');
const salesService = require('../../electron/services/sales.service');
const workshop = require('../../electron/services/autoWorkshop.service');
const usersRepo = require('../../electron/repositories/users.repository');
const productsRepo = require('../../electron/repositories/products.repository');
const variantsRepo = require('../../electron/repositories/productVariants.repository');
const inventoryRepo = require('../../electron/repositories/inventory.repository');

describe('workshop billing through the till', () => {
  let variantId;
  let vehicle;

  const stockOf = () => mockDb.prepare('SELECT stock_quantity AS s FROM product_variants WHERE id = ?').get(variantId).s;
  const readyOrder = (partQty) => {
    const order = workshop.openOrder({ vehicle_id: vehicle.id, odometer_in: 50500, complaint: 'صيانة', warranty_days: 30 });
    workshop.addLine(order.id, { kind: 'part', variant_id: variantId, quantity: partQty });
    workshop.addLine(order.id, { kind: 'labor', description: 'تغيير زيت', quantity: 1, unit_price: 80 });
    workshop.setStatus(order.id, 'in_progress');
    workshop.setStatus(order.id, 'ready');
    return order;
  };

  beforeAll(() => {
    mockDb.exec(fs.readFileSync(path.join(__dirname, '../../electron/database/schema.sql'), 'utf-8'));
    require('../../electron/database/migrations/autoWorkshop').ensureAutoWorkshop(mockDb);
    inventoryRepo.createBranch({ name: 'الفرع الرئيسي' });

    usersRepo.create({ username: 'cashier_w', passwordHash: bcrypt.hashSync('pass123', 4), role: 'cashier', forcePasswordChange: false });
    mockDb.prepare("INSERT OR IGNORE INTO system_roles (role_key, role_name, is_system) VALUES ('cashier', 'كاشير', 1)").run();
    const grant = mockDb.prepare('INSERT OR IGNORE INTO role_permissions (role_key, permission_key) VALUES (?, ?)');
    for (const permission of CASHIER_PERMISSIONS) grant.run('cashier', permission);

    const productId = productsRepo.create({ name: 'فلتر زيت', categoryId: null, description: '' });
    variantId = variantsRepo.create({ productId, purchasePrice: 60, sellingPrice: 100, stockQuantity: 10, lowStockThreshold: 2, barcode: '6221119999', sku: 'OIL-F' });
    inventoryRepo.initializeVariantStock(inventoryRepo.getDefaultWarehouseId(), variantId, 10);

    const customerId = Number(mockDb.prepare("INSERT INTO customers (name, phone) VALUES ('عميل ورشة', '01011112222')").run().lastInsertRowid);
    vehicle = workshop.createVehicle({ customer_id: customerId, plate: 'أ ب ج 123', make: 'تويوتا', model: 'كورولا', year: 2018, odometer: 50000 });

    authService.login('cashier_w', 'pass123');
    attendanceService.checkIn({ date: attendanceService.getTodayDate() });
    shiftsService.openShift({ openingCash: 0 });
  });

  afterAll(() => mockDb.close());

  test('a short stock stops the sale and leaves the order ready and unbilled', () => {
    const order = readyOrder(50); // only 10 in stock
    expect(() => salesService.createSale({ workOrderId: order.id, paymentMethod: 'cash' })).toThrow();
    expect(stockOf()).toBe(10);
    expect(workshop.getOrder(order.id)).toMatchObject({ status: 'ready', sale_id: null });
  });

  test('billing takes the parts out of stock, bills the order total once and hands the car over', () => {
    const order = readyOrder(2);
    const before = stockOf();
    salesService.createSale({ workOrderId: order.id, paymentMethod: 'cash' });

    expect(stockOf()).toBe(before - 2);
    const done = workshop.getOrder(order.id);
    expect(done.status).toBe('delivered');
    const sale = mockDb.prepare('SELECT total_amount, payment_method FROM sales WHERE id = ?').get(done.sale_id);
    expect(sale).toEqual({ total_amount: 280, payment_method: 'cash' }); // 2 x 100 + 80 labor
    expect(() => salesService.createSale({ workOrderId: order.id, paymentMethod: 'cash' })).toThrow();
    expect(stockOf()).toBe(before - 2);
  });
});
