const Database = require('better-sqlite3');
const fs = require('node:fs');
const path = require('node:path');

const mockDb = new Database(':memory:');
mockDb.pragma('foreign_keys = ON');

jest.mock('../../electron/database/db', () => ({ db: mockDb }));

const salonService = require('../../electron/services/salon.service');
const salonRepo = require('../../electron/repositories/salon.repository');

describe('Salon Service and Repository Unit Tests', () => {
  let chairId;
  let serviceId;
  let barberUserId;

  beforeAll(() => {
    const schemaPath = path.join(__dirname, '../../electron/database/schema.sql');
    mockDb.exec(fs.readFileSync(schemaPath, 'utf8'));

    // Create a user as barber
    const userRes = mockDb.prepare(`
      INSERT INTO users (username, password_hash, full_name, role, job_title, pay_type, commission_rate, is_active)
      VALUES ('barber1', 'hash', 'كابتن أحمد حامد', 'cashier', 'حلاق محترف', 'commission_only', 20, 1)
    `).run();
    barberUserId = userRes.lastInsertRowid;

    // Create a chair
    const chair = salonService.createChair({
      name: 'كرسي 1 - حلاقة رجالي',
      station_type: 'barber_chair',
      default_stylist_id: barberUserId,
      notes: 'كرسي رئيسي',
    });
    chairId = chair.id;

    // Create a service
    const srv = salonService.createService({
      name: 'قص وتصفيف شعر',
      category: 'قص وتصفيف',
      duration_minutes: 30,
      price: 200,
      commission_type: 'percentage',
      commission_value: 20,
    });
    serviceId = srv.id;
  });

  afterAll(() => {
    mockDb.close();
  });

  test('1. Seat customer on chair and verify live occupied state', () => {
    const seated = salonService.seatCustomerOnChair({
      chairId,
      customerName: 'محمد أحمد',
      customerPhone: '01012345678',
      stylistId: barberUserId,
      stylistName: 'كابتن أحمد حامد',
      serviceId,
      serviceName: 'قص وتصفيف شعر',
      servicePrice: 200,
    });

    expect(seated.status).toBe('occupied');
    expect(seated.current_customer_name).toBe('محمد أحمد');
    expect(seated.current_stylist_name).toBe('كابتن أحمد حامد');
    expect(seated.current_service_name).toBe('قص وتصفيف شعر');
    expect(seated.current_service_price).toBe(200);
    expect(seated.service_started_at).toBeDefined();
  });

  test('2. Coupons engine: create, validate, and apply coupon', () => {
    const coupon = salonService.createCoupon({
      code: 'EID2026',
      title: 'خصم العيد',
      discount_type: 'percentage',
      discount_value: 10,
      min_spend: 100,
    });

    expect(coupon.code).toBe('EID2026');
    expect(coupon.discount_value).toBe(10);

    const applied = salonService.applyCoupon('EID2026', 200);
    expect(applied.discountAmount).toBe(20);
    expect(applied.netAmount).toBe(180);
  });

  test('2b. Coupons reject a missing code or title and an impossible discount', () => {
    expect(() => salonService.createCoupon({ title: 'عرض', discount_value: 10 })).toThrow('كود الكوبون مطلوب');
    expect(() => salonService.createCoupon({ code: 'X1', discount_value: 10 })).toThrow('اسم العرض مطلوب');
    expect(() => salonService.createCoupon({ code: 'X1', title: 'عرض', discount_value: 0 })).toThrow('أكبر من صفر');
    expect(() => salonService.createCoupon({ code: 'X1', title: 'عرض', discount_type: 'percentage', discount_value: 150 })).toThrow('100%');
  });

  test('3. Complete chair service with discount and tip to stylist', () => {
    const result = salonService.completeChairService({
      chairId,
      paymentMethod: 'cash',
      tipAmount: 30,
      tipRecipient: 'stylist',
      couponCode: 'EID2026',
      notes: 'عميل مميز',
      userId: barberUserId,
    });

    expect(result.finalPrice).toBe(180);
    expect(result.discount).toBe(20);
    expect(result.tip).toBe(30);
    expect(result.totalReceived).toBe(210);
    // 20% commission on 180 = 36
    expect(result.earnedCommission).toBe(36);

    // Chair must now be vacated & available
    const chair = salonRepo.getChairById(chairId);
    expect(chair.status).toBe('available');
    expect(chair.current_customer_name).toBeNull();
  });

  test('4. Barbers with stats reflects completed service, commission, and tips', () => {
    const barbers = salonService.getBarbersWithStats();
    const barber = barbers.find((b) => b.id === barberUserId);

    expect(barber).toBeDefined();
    expect(barber.servicesCount).toBe(1);
    expect(barber.totalCommission).toBe(36);
    expect(barber.totalTips).toBe(30);
  });

  test('5. Tip pool summary tracks shared team tips', () => {
    // Seat again and complete with pooled tip
    salonService.seatCustomerOnChair({
      chairId,
      customerName: 'محمود حسن',
      serviceId,
      serviceName: 'قص وتصفيف شعر',
      servicePrice: 150,
      stylistId: barberUserId,
    });

    salonService.completeChairService({
      chairId,
      paymentMethod: 'cash',
      tipAmount: 50,
      tipRecipient: 'pool',
      userId: barberUserId,
    });

    const pool = salonService.getTipPoolSummary();
    expect(pool.total_tip_pool).toBe(50);
    expect(pool.service_count).toBe(1);
  });

  test('6. Stylist detailed ledger records history of services', () => {
    const ledger = salonService.getStylistDetailedLedger(barberUserId);
    expect(ledger.length).toBe(2);
    expect(ledger[0].service_name).toBe('قص وتصفيف شعر');
  });
  describe('booking, packages and checkout rules', () => {
    const book = (over) => ({ service_id: serviceId, customer_name: 'ع', customer_phone: '010', appointment_date: '2030-01-01', start_time: '10:00', ...over });

    test('7. a booking that runs into the next one on the same chair is refused', () => {
      const long = salonService.createService({ name: 'بروتين', price: 800, duration_minutes: 90, commission_value: 10 });
      salonService.createAppointment(book({ chair_id: chairId, start_time: '10:30' })); // 10:30-11:00
      expect(() => salonService.createAppointment(book({ service_id: long.id, chair_id: chairId, start_time: '10:00' }))).toThrow('محجوز');
      expect(() => salonService.createAppointment(book({ chair_id: chairId, start_time: '10:45' }))).toThrow('محجوز');
      // right after it is fine
      expect(salonService.createAppointment(book({ chair_id: chairId, start_time: '11:00' })).end_time).toBe('11:30');
    });

    test('8. a booking cannot run past midnight, and a bad hour is refused', () => {
      expect(() => salonService.createAppointment(book({ start_time: '23:45' }))).toThrow('قبل نهاية اليوم');
      expect(() => salonService.createAppointment(book({ start_time: '25:00' }))).toThrow('الساعة');
    });

    test('9. appointment status only moves forward', () => {
      const a = salonService.createAppointment(book({ appointment_date: '2030-01-02' }));
      expect(() => salonService.updateAppointmentStatus(a.id, 'bogus')).toThrow('غير صحيحة');
      expect(() => salonService.updateAppointmentStatus(a.id, 'completed')).toThrow('مينفعش');
      salonService.updateAppointmentStatus(a.id, 'cancelled');
      expect(() => salonService.updateAppointmentStatus(a.id, 'confirmed')).toThrow('مينفعش');
    });

    test('10. selling a package records the sale, and a card visit pays the service', () => {
      const customer = mockDb.prepare("INSERT INTO customers (name, phone) VALUES ('سارة', '01155555555')").run().lastInsertRowid;
      const pkg = salonService.createPackage({ name: 'كارت 4', price: 400, total_visits: 4, validity_days: 30 });
      const sub = salonService.subscribeCustomerToPackage({ package_id: pkg.id, customer_id: customer, paymentMethod: 'cash' });
      const sale = mockDb.prepare('SELECT * FROM sales WHERE id = ?').get(sub.sale_id);
      expect(sale.total_amount).toBe(400);
      expect(salonService.getCustomerActiveSubscriptions({ phone: '01155555555' })).toHaveLength(1);

      salonService.seatCustomerOnChair({ chairId, customerName: 'سارة', customerPhone: '01155555555', stylistId: barberUserId, serviceId });
      const done = salonService.completeChairService({ chairId, paymentMethod: 'cash', packageSubscriptionId: sub.id, userId: barberUserId });
      expect(done.totalReceived).toBe(0);
      expect(done.saleId).toBeNull();
      expect(done.earnedCommission).toBe(40); // 20% of the full 200, the card was paid up front
      expect(mockDb.prepare('SELECT remaining_visits FROM salon_package_subscriptions WHERE id = ?').get(sub.id).remaining_visits).toBe(3);
    });

    test('11. a card of another customer, or an expired one, is refused', () => {
      const other = mockDb.prepare("INSERT INTO customers (name, phone) VALUES ('منى', '01166666666')").run().lastInsertRowid;
      const pkg = salonService.createPackage({ name: 'كارت 2', price: 200, total_visits: 2, validity_days: 30 });
      const sub = salonService.subscribeCustomerToPackage({ package_id: pkg.id, customer_id: other });
      salonService.seatCustomerOnChair({ chairId, customerName: 'غريب', customerPhone: '01100000000', stylistId: barberUserId, serviceId });
      expect(() => salonService.completeChairService({ chairId, packageSubscriptionId: sub.id })).toThrow('مش بتاع العميل');

      mockDb.prepare("UPDATE salon_package_subscriptions SET end_date = '2000-01-01', customer_phone = '01100000000' WHERE id = ?").run(sub.id);
      expect(() => salonService.completeChairService({ chairId, packageSubscriptionId: sub.id })).toThrow('منتهي');
      expect(salonService.getCustomerActiveSubscriptions(other)).toHaveLength(0);
      salonService.vacateChair(chairId);
    });

    test('12. the coupon discount is computed on the server, not taken from the screen', () => {
      salonService.seatCustomerOnChair({ chairId, customerName: 'كريم', stylistId: barberUserId, serviceId });
      expect(() => salonService.completeChairService({ chairId, couponCode: 'NOPE', userId: barberUserId })).toThrow('غير صحيح');
      const done = salonService.completeChairService({ chairId, couponCode: 'EID2026', userId: barberUserId });
      expect(done.discount).toBe(20);
      expect(done.finalPrice).toBe(180);
    });

    test('13. an empty chair cannot be checked out, and a taken chair cannot be seated', () => {
      expect(() => salonService.completeChairService({ chairId })).toThrow('مفيش عميل');
      salonService.seatCustomerOnChair({ chairId, customerName: 'أ', stylistId: barberUserId, serviceId });
      expect(() => salonService.seatCustomerOnChair({ chairId, customerName: 'ب', stylistId: barberUserId, serviceId })).toThrow('مش فاضي');
      salonService.vacateChair(chairId);
    });

    test('14. a seated booking is closed with the sale when the service ends', () => {
      const a = salonService.createAppointment(book({ appointment_date: '2030-02-02' }));
      salonService.updateAppointmentStatus(a.id, 'confirmed');
      salonService.seatCustomerOnChair({ chairId, customerName: 'ع', stylistId: barberUserId, serviceId, appointmentId: a.id });
      const done = salonService.completeChairService({ chairId, userId: barberUserId });
      const row = mockDb.prepare('SELECT status, sale_id FROM salon_appointments WHERE id = ?').get(a.id);
      expect(row).toEqual({ status: 'completed', sale_id: done.saleId });
    });
    test('15. the WhatsApp button opens the customer chat with the saved template filled in', () => {
      const a = salonService.createAppointment(book({ customer_name: 'هدى', customer_phone: '01012345678', appointment_date: '2030-03-03', start_time: '16:00' }));
      const link = salonService.generateWhatsAppReminderLink(a.id);
      expect(link.phone).toBe('201012345678');
      expect(link.url.startsWith('https://wa.me/201012345678?text=')).toBe(true);
      expect(link.message).toContain('هدى');
      expect(link.message).toContain('16:00');
      expect(link.message).not.toMatch(/[{}]/);

      mockDb.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('daily_message_templates', ?)").run(JSON.stringify({ appointment: 'يا {name} موعدك {time}' }));
      expect(salonService.generateWhatsAppReminderLink(a.id).message).toBe('يا هدى موعدك 16:00');

      mockDb.prepare('UPDATE salon_appointments SET customer_phone = ? WHERE id = ?').run('', a.id);
      expect(() => salonService.generateWhatsAppReminderLink(a.id)).toThrow('رقم هاتف');
    });
  });
});
