const { db } = require('../database/db');
const { transactionOf } = require('../database/transaction');

// Local calendar day (Egypt is UTC+2): toISOString() gives yesterday's date after midnight.
function localToday(d = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/**
 * Salon & Barber Repository
 * مستودع بيانات الصالونات: الكراسي، الخدمات، المصففين، الباكجات، والحجوزات
 */

// ==========================================
// 1. الكراسي ومحطات العمل (Chairs & Stations)
// ==========================================

function getAllChairs() {
  return db.prepare(`
    SELECT 
      c.*,
      u.full_name as default_stylist_name,
      u.username as default_stylist_username
    FROM salon_chairs c
    LEFT JOIN users u ON c.default_stylist_id = u.id
    WHERE c.is_active = 1
    ORDER BY c.id ASC
  `).all();
}

function getChairById(id) {
  return db.prepare(`
    SELECT c.*, u.full_name as default_stylist_name
    FROM salon_chairs c
    LEFT JOIN users u ON c.default_stylist_id = u.id
    WHERE c.id = ?
  `).get(id);
}

function createChair({ name, station_type = 'barber_chair', default_stylist_id = null, notes = '' }) {
  const stmt = db.prepare(`
    INSERT INTO salon_chairs (name, station_type, default_stylist_id, notes)
    VALUES (?, ?, ?, ?)
  `);
  const res = stmt.run(name, station_type, default_stylist_id, notes);
  return getChairById(res.lastInsertRowid);
}

function updateChair(id, { name, station_type, status, default_stylist_id, notes }) {
  db.prepare(`
    UPDATE salon_chairs
    SET name = COALESCE(?, name),
        station_type = COALESCE(?, station_type),
        status = COALESCE(?, status),
        default_stylist_id = ?,
        notes = COALESCE(?, notes)
    WHERE id = ?
  `).run(name, station_type, status, default_stylist_id, notes, id);
  return getChairById(id);
}

function setChairStatus(id, status) {
  db.prepare(`UPDATE salon_chairs SET status = ? WHERE id = ?`).run(status, id);
  return getChairById(id);
}

function deleteChair(id) {
  return db.prepare(`UPDATE salon_chairs SET is_active = 0 WHERE id = ?`).run(id);
}

// ==========================================
// 2. الخدمات والمدد والأسعار (Services & Durations)
// ==========================================

function getAllServices(category = null) {
  if (category && category !== 'all' && category !== 'الكل') {
    return db.prepare(`
      SELECT * FROM salon_services
      WHERE is_active = 1 AND category = ?
      ORDER BY name ASC
    `).all(category);
  }
  return db.prepare(`
    SELECT * FROM salon_services
    WHERE is_active = 1
    ORDER BY category ASC, name ASC
  `).all();
}

function getServiceById(id) {
  return db.prepare(`SELECT * FROM salon_services WHERE id = ?`).get(id);
}

function createService({
  name,
  category = 'عام',
  duration_minutes = 30,
  price = 0,
  cost_price = 0,
  commission_type = 'percentage',
  commission_value = 0,
  required_station_type = null,
  description = '',
}) {
  const stmt = db.prepare(`
    INSERT INTO salon_services (
      name, category, duration_minutes, price, cost_price,
      commission_type, commission_value, required_station_type, description
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const res = stmt.run(
    name,
    category,
    duration_minutes,
    price,
    cost_price,
    commission_type,
    commission_value,
    required_station_type,
    description
  );
  return getServiceById(res.lastInsertRowid);
}

function updateService(id, fields) {
  const current = getServiceById(id);
  if (!current) throw new Error('الخدمة غير موجودة');

  db.prepare(`
    UPDATE salon_services
    SET name = ?, category = ?, duration_minutes = ?, price = ?, cost_price = ?,
        commission_type = ?, commission_value = ?, required_station_type = ?, description = ?
    WHERE id = ?
  `).run(
    fields.name ?? current.name,
    fields.category ?? current.category,
    fields.duration_minutes ?? current.duration_minutes,
    fields.price ?? current.price,
    fields.cost_price ?? current.cost_price,
    fields.commission_type ?? current.commission_type,
    fields.commission_value ?? current.commission_value,
    fields.required_station_type ?? current.required_station_type,
    fields.description ?? current.description,
    id
  );
  return getServiceById(id);
}

function deleteService(id) {
  return db.prepare(`UPDATE salon_services SET is_active = 0 WHERE id = ?`).run(id);
}

// ==========================================
// 3. باقات وكروت الزيارات (Salon Packages)
// ==========================================

function getAllPackages() {
  return db.prepare(`
    SELECT * FROM salon_packages
    WHERE is_active = 1
    ORDER BY price ASC
  `).all();
}

function getPackageById(id) {
  return db.prepare(`SELECT * FROM salon_packages WHERE id = ?`).get(id);
}

function createPackage({ name, price, total_visits, validity_days = 90, included_services_json = '[]', description = '' }) {
  const stmt = db.prepare(`
    INSERT INTO salon_packages (name, price, total_visits, validity_days, included_services_json, description)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  const res = stmt.run(name, price, total_visits, validity_days, included_services_json, description);
  return getPackageById(res.lastInsertRowid);
}

// بيع كارت زيارات: الفاتورة والاشتراك في عملية واحدة، والفلوس تدخل الوردية.
function subscribeCustomerToPackage({ package_id, customer_id, paymentMethod = 'cash', userId = null, notes = '' }) {
  const pkg = getPackageById(package_id);
  if (!pkg || !pkg.is_active) throw new Error('الباقة غير موجودة أو موقوفة');
  const customer = db.prepare('SELECT id, name, phone FROM customers WHERE id = ?').get(customer_id);
  if (!customer) throw new Error('العميل غير موجود');
  if (!['cash', 'card'].includes(paymentMethod)) throw new Error('طريقة الدفع غير صحيحة');

  const today = new Date();
  const startDate = localToday(today);
  const endDateObj = new Date(today);
  endDateObj.setDate(today.getDate() + (pkg.validity_days || 90));
  const endDate = localToday(endDateObj);

  return transactionOf(db).wrap(() => {
    const shift = db.prepare("SELECT id FROM shifts WHERE status = 'open' ORDER BY id DESC LIMIT 1").get();
    const sale = db.prepare(`
      INSERT INTO sales (invoice_number, customer_id, customer_name, customer_phone, total_amount, discount, payment_method, shift_id, user_id, notes)
      VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?, ?)
    `).run(
      'INV-PKG-' + Date.now().toString().slice(-6),
      customer.id,
      customer.name,
      customer.phone || null,
      pkg.price,
      paymentMethod,
      shift ? shift.id : null,
      userId,
      `بيع كارت زيارات: ${pkg.name}`
    );
    const res = db.prepare(`
      INSERT INTO salon_package_subscriptions (
        package_id, customer_id, customer_name, customer_phone,
        total_visits, remaining_visits, start_date, end_date, status, sale_id, notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)
    `).run(pkg.id, customer.id, customer.name, customer.phone || null, pkg.total_visits, pkg.total_visits, startDate, endDate, sale.lastInsertRowid, notes);
    return db.prepare('SELECT * FROM salon_package_subscriptions WHERE id = ?').get(res.lastInsertRowid);
  })();
}

function setPackageActive(id, active) {
  db.prepare('UPDATE salon_packages SET is_active = ? WHERE id = ?').run(active ? 1 : 0, id);
  return getPackageById(id);
}

// الكروت الشغالة بس: فيها رصيد وفي صلاحيتها. بالموبايل لو الكاشير ما اختارش عميل مسجل.
function getCustomerActiveSubscriptions(customer) {
  const byPhone = customer && typeof customer === 'object';
  return db.prepare(`
    SELECT s.*, p.name as package_name, p.included_services_json
    FROM salon_package_subscriptions s
    JOIN salon_packages p ON s.package_id = p.id
    WHERE ${byPhone ? 's.customer_phone = ?' : 's.customer_id = ?'}
      AND s.status = 'active' AND s.remaining_visits > 0 AND s.end_date >= ?
    ORDER BY s.end_date ASC
  `).all(byPhone ? customer.phone : customer, localToday());
}

function deductSubscriptionVisit(subscriptionId) {
  const sub = db.prepare(`SELECT * FROM salon_package_subscriptions WHERE id = ?`).get(subscriptionId);
  if (!sub || sub.remaining_visits <= 0) {
    throw new Error('لا يوجد رصيد زيارات متبقي في هذا الكارت');
  }

  const remaining = sub.remaining_visits - 1;
  const status = remaining === 0 ? 'completed' : 'active';

  db.prepare(`
    UPDATE salon_package_subscriptions
    SET remaining_visits = ?, status = ?
    WHERE id = ?
  `).run(remaining, status, subscriptionId);

  return db.prepare(`SELECT * FROM salon_package_subscriptions WHERE id = ?`).get(subscriptionId);
}

// ==========================================
// 4. الحجوزات والمواعيد (Salon Appointments)
// ==========================================

function getAppointments(filters = {}) {
  let sql = `
    SELECT 
      a.*,
      s.name as service_name,
      s.duration_minutes as service_duration,
      s.price as service_price,
      c.name as chair_name,
      u.full_name as stylist_name,
      u.username as stylist_username
    FROM salon_appointments a
    JOIN salon_services s ON a.service_id = s.id
    LEFT JOIN salon_chairs c ON a.chair_id = c.id
    LEFT JOIN users u ON a.stylist_id = u.id
    WHERE 1=1
  `;
  const params = [];

  if (filters.date) {
    sql += ` AND a.appointment_date = ?`;
    params.push(filters.date);
  }
  if (filters.stylist_id) {
    sql += ` AND a.stylist_id = ?`;
    params.push(filters.stylist_id);
  }
  if (filters.chair_id) {
    sql += ` AND a.chair_id = ?`;
    params.push(filters.chair_id);
  }
  if (filters.status) {
    sql += ` AND a.status = ?`;
    params.push(filters.status);
  }

  sql += ` ORDER BY a.appointment_date ASC, a.start_time ASC`;
  return db.prepare(sql).all(...params);
}

function getAppointmentById(id) {
  return db.prepare(`
    SELECT 
      a.*,
      s.name as service_name,
      s.price as service_price,
      s.duration_minutes,
      c.name as chair_name,
      u.full_name as stylist_name
    FROM salon_appointments a
    JOIN salon_services s ON a.service_id = s.id
    LEFT JOIN salon_chairs c ON a.chair_id = c.id
    LEFT JOIN users u ON a.stylist_id = u.id
    WHERE a.id = ?
  `).get(id);
}

function createAppointment({
  service_id,
  chair_id = null,
  stylist_id = null,
  customer_id = null,
  customer_name,
  customer_phone,
  appointment_date,
  start_time,
  deposit_amount = 0,
  notes = '',
  created_by_user_id = null,
}) {
  const service = getServiceById(service_id);
  if (!service) throw new Error('الخدمة المطلوبة غير موجودة');

  // احتساب end_time تلقائياً بناء على مدة الخدمة
  const [h, m] = start_time.split(':').map(Number);
  const totalMinutes = h * 60 + m + (service.duration_minutes || 30);
  if (totalMinutes > 24 * 60) throw new Error('الميعاد لازم يخلص قبل نهاية اليوم');
  const endH = String(Math.floor(totalMinutes / 60) % 24).padStart(2, '0');
  const endM = String(totalMinutes % 60).padStart(2, '0');
  const endTime = `${endH}:${endM}`;

  // صياغة رسالة واتساب التذكيرية التلقائية
  const whatsappMsg = `مرحباً أستاذ ${customer_name}، نؤكد حجز موعدك لخدمة (${service.name}) في صالوننا يوم ${appointment_date} الساعة ${start_time}. نسعد بزيارتك! ✂️💈`;

  const stmt = db.prepare(`
    INSERT INTO salon_appointments (
      service_id, chair_id, stylist_id, customer_id, customer_name, customer_phone,
      appointment_date, start_time, end_time, status, deposit_amount, whatsapp_message, notes, created_by_user_id
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'booked', ?, ?, ?, ?)
  `);

  const res = stmt.run(
    service_id,
    chair_id,
    stylist_id,
    customer_id,
    customer_name,
    customer_phone,
    appointment_date,
    start_time,
    endTime,
    deposit_amount,
    whatsappMsg,
    notes,
    created_by_user_id
  );

  return getAppointmentById(res.lastInsertRowid);
}

const APPOINTMENT_MOVES = {
  booked: ['confirmed', 'in_service', 'cancelled', 'no_show'],
  confirmed: ['in_service', 'cancelled', 'no_show'],
  in_service: ['completed'],
  completed: [],
  cancelled: [],
  no_show: [],
};

function updateAppointmentStatus(id, status, saleId = null) {
  const current = db.prepare('SELECT status FROM salon_appointments WHERE id = ?').get(id);
  if (!current) throw new Error('الحجز غير موجود');
  if (!(status in APPOINTMENT_MOVES)) throw new Error('حالة الحجز غير صحيحة');
  if (current.status !== status && !APPOINTMENT_MOVES[current.status].includes(status)) {
    throw new Error('مينفعش تغيّر الحجز من الحالة دي للحالة المطلوبة');
  }

  db.prepare(`
    UPDATE salon_appointments
    SET status = ?, sale_id = COALESCE(?, sale_id), updated_at = CURRENT_TIMESTAMP
    WHERE id = ?
  `).run(status, saleId, id);

  return getAppointmentById(id);
}

// ==========================================
// 5. تسجيل الخدمات والعمولات في الفاتورة (Service Logs & Commissions)
// ==========================================

function logSalonServiceSale({
  sale_id = null,
  appointment_id = null,
  service_id,
  stylist_id,
  chair_id = null,
  package_subscription_id = null,
  notes = '',
}) {
  const service = getServiceById(service_id);
  if (!service) throw new Error('الخدمة غير موجودة');

  // حساب عمولة المصفف بدقة (نسبة أو مبلغ ثابت)
  let earnedCommission = 0;
  if (service.commission_type === 'percentage') {
    earnedCommission = Math.round(service.price * (service.commission_value / 100) * 100) / 100;
  } else {
    earnedCommission = service.commission_value || 0;
  }

  const stmt = db.prepare(`
    INSERT INTO salon_service_sales (
      sale_id, appointment_id, service_id, stylist_id, chair_id,
      service_price, commission_type, commission_value, earned_commission,
      package_subscription_id, notes
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const res = stmt.run(
    sale_id,
    appointment_id,
    service_id,
    stylist_id,
    chair_id,
    service.price,
    service.commission_type,
    service.commission_value,
    earnedCommission,
    package_subscription_id,
    notes
  );

  // خصم الزيارة لو من باقة
  if (package_subscription_id) {
    deductSubscriptionVisit(package_subscription_id);
  }

  // تحديث حالة الحجز لو مرتبط
  if (appointment_id) {
    updateAppointmentStatus(appointment_id, 'completed', sale_id);
  }

  return db.prepare(`SELECT * FROM salon_service_sales WHERE id = ?`).get(res.lastInsertRowid);
}

function getStylistCommissionsSummary(stylistId = null, startDate = null, endDate = null) {
  let sql = `
    SELECT 
      u.id as stylist_id,
      u.full_name as stylist_name,
      COUNT(ss.id) as services_count,
      COALESCE(SUM(ss.service_price), 0) as total_services_value,
      COALESCE(SUM(ss.earned_commission), 0) as total_commission
    FROM users u
    LEFT JOIN salon_service_sales ss ON u.id = ss.stylist_id
  `;
  const params = [];
  const conditions = [];

  if (stylistId) {
    conditions.push(`u.id = ?`);
    params.push(stylistId);
  }
  if (startDate) {
    conditions.push(`DATE(ss.created_at) >= ?`);
    params.push(startDate);
  }
  if (endDate) {
    conditions.push(`DATE(ss.created_at) <= ?`);
    params.push(endDate);
  }

  if (conditions.length > 0) {
    sql += ` WHERE ` + conditions.join(' AND ');
  }

  sql += ` GROUP BY u.id ORDER BY total_commission DESC`;
  return db.prepare(sql).all(...params);
}

// ==========================================
// 6. ربط الكرسي بالحلاق والعميل حياً (Live Chair Operations)
// ==========================================

// الخدمة والسعر بيتقروا من القائمة هنا، مش من الشاشة: سعر جاي من الواجهة ممكن يتلعب فيه.
function seatCustomerOnChair({
  chairId,
  customerName,
  customerPhone = '',
  stylistId = null,
  serviceId,
  appointmentId = null,
}) {
  const chair = getChairById(chairId);
  if (!chair || !chair.is_active) throw new Error('الكرسي غير موجود');
  if (chair.status !== 'available') throw new Error('الكرسي مش فاضي دلوقتي');
  const service = getServiceById(serviceId);
  if (!service) throw new Error('اختار الخدمة');
  const stylist = stylistId ? db.prepare('SELECT id, full_name, username FROM users WHERE id = ? AND is_active = 1').get(stylistId) : null;
  if (stylistId && !stylist) throw new Error('الحلاق غير موجود');

  return transactionOf(db).wrap(() => {
    db.prepare(`
      UPDATE salon_chairs
      SET status = 'occupied',
          current_customer_name = ?,
          current_customer_phone = ?,
          current_stylist_id = ?,
          current_stylist_name = ?,
          current_service_id = ?,
          current_service_name = ?,
          current_service_price = ?,
          service_started_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(
      String(customerName || '').trim() || 'عميل نقدي',
      customerPhone || '',
      stylist ? stylist.id : null,
      stylist ? (stylist.full_name || stylist.username) : '',
      service.id,
      service.name,
      service.price,
      chairId
    );

    if (appointmentId) {
      // الحجز بيتربط بالكرسي علشان لما الخدمة تخلص يتقفل لوحده.
      db.prepare('UPDATE salon_appointments SET chair_id = ? WHERE id = ?').run(chairId, appointmentId);
      updateAppointmentStatus(appointmentId, 'in_service');
    }
    return getChairById(chairId);
  })();
}

function vacateChair(chairId) {
  db.prepare(`
    UPDATE salon_chairs
    SET status = 'available',
        current_customer_name = NULL,
        current_customer_phone = NULL,
        current_stylist_id = NULL,
        current_stylist_name = NULL,
        current_service_id = NULL,
        current_service_name = NULL,
        current_service_price = 0,
        service_started_at = NULL
    WHERE id = ?
  `).run(chairId);
  return getChairById(chairId);
}

function completeChairService({
  chairId,
  paymentMethod = 'cash',
  discountAmount = 0,
  tipAmount = 0,
  tipRecipient = 'stylist',
  notes = '',
  userId = null,
  couponCode = null,
  packageSubscriptionId = null,
}) {
  const chair = getChairById(chairId);
  if (!chair) throw new Error('الكرسي غير موجود');
  if (chair.status !== 'occupied' || !chair.current_service_id) throw new Error('مفيش عميل على الكرسي ده');
  if (!['cash', 'card'].includes(paymentMethod)) throw new Error('طريقة الدفع غير صحيحة');
  if (!['stylist', 'pool'].includes(tipRecipient)) throw new Error('جهة البقشيش غير صحيحة');

  const basePrice = Number(chair.current_service_price) || 0;
  const tip = Math.max(0, Number(tipAmount) || 0);

  const currentShift = db.prepare("SELECT id FROM shifts WHERE status = 'open' ORDER BY id DESC LIMIT 1").get();
  const shiftId = currentShift ? currentShift.id : null;

  return transactionOf(db).wrap(() => {
    // الخصم: الكوبون بيتحسب هنا من قاعدة البيانات، والخصم اليدوي بحد أقصى سعر الخدمة.
    let discount = Math.max(0, Number(discountAmount) || 0);
    let code = null;
    if (couponCode && String(couponCode).trim()) {
      const applied = applyCoupon(couponCode, basePrice);
      code = applied.code;
      discount += applied.discountAmount;
    }
    discount = Math.min(basePrice, discount);

    // كارت الزيارات: الخدمة مدفوعة مقدمًا، فالعميل مش بيدفع ثمنها تاني.
    let subscriptionId = null;
    if (packageSubscriptionId) {
      const sub = db.prepare(`
        SELECT s.*, p.included_services_json FROM salon_package_subscriptions s
        JOIN salon_packages p ON p.id = s.package_id WHERE s.id = ?
      `).get(packageSubscriptionId);
      if (!sub || sub.status !== 'active' || sub.remaining_visits <= 0) throw new Error('الكارت مفيهوش رصيد زيارات');
      if (sub.end_date < localToday()) throw new Error('الكارت منتهي الصلاحية');
      if (chair.current_customer_phone && sub.customer_phone && sub.customer_phone !== chair.current_customer_phone) {
        throw new Error('الكارت ده مش بتاع العميل اللي على الكرسي');
      }
      const included = JSON.parse(sub.included_services_json || '[]');
      if (included.length && !included.includes(chair.current_service_id)) throw new Error('الخدمة دي مش مشمولة في الكارت');
      subscriptionId = sub.id;
      discount = basePrice;
    }

    const finalPrice = Math.max(0, basePrice - discount);
    const totalReceived = finalPrice + tip;

    // عمولة الحلاق على سعر الخدمة بعد الخصم، وعلى السعر كامل لو من كارت (الكارت اتدفع قبل كده).
    const srv = getServiceById(chair.current_service_id);
    const commType = srv?.commission_type || 'percentage';
    const commVal = Number(srv?.commission_value) || 0;
    const commissionBase = subscriptionId ? basePrice : finalPrice;
    const earnedCommission = commType === 'percentage'
      ? Math.round(commissionBase * (commVal / 100) * 100) / 100
      : commVal;

    let saleId = null;
    let invoiceNum = null;
    if (totalReceived > 0) {
      invoiceNum = 'INV-SALON-' + Date.now().toString().slice(-6);
      saleId = db.prepare(`
        INSERT INTO sales (
          invoice_number, customer_name, customer_phone, total_amount, discount,
          payment_method, shift_id, user_id, notes
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        invoiceNum,
        chair.current_customer_name || 'عميل نقدي',
        chair.current_customer_phone || null,
        totalReceived,
        subscriptionId ? 0 : discount,
        paymentMethod,
        shiftId,
        userId || chair.current_stylist_id || null,
        notes || `خدمة صالون: ${chair.current_service_name || ''} على ${chair.name}`
      ).lastInsertRowid;
    }

    const stylistId = chair.current_stylist_id || userId;
    if (!stylistId) throw new Error('اختار الحلاق قبل ما تخلّص الخدمة');
    db.prepare(`
      INSERT INTO salon_service_sales (
        sale_id, service_id, stylist_id, chair_id, service_price,
        commission_type, commission_value, earned_commission,
        tip_amount, tip_recipient, discount_amount, customer_name,
        package_subscription_id, notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      saleId,
      chair.current_service_id,
      stylistId,
      chairId,
      basePrice,
      commType,
      commVal,
      earnedCommission,
      tip,
      tipRecipient,
      subscriptionId ? 0 : discount,
      chair.current_customer_name || 'عميل نقدي',
      subscriptionId,
      notes || null
    );

    if (subscriptionId) deductSubscriptionVisit(subscriptionId);
    if (code) db.prepare('UPDATE salon_coupons SET usage_count = usage_count + 1 WHERE code = ?').run(code);

    const booking = db.prepare("SELECT id FROM salon_appointments WHERE chair_id = ? AND status = 'in_service' ORDER BY id DESC LIMIT 1").get(chairId);
    if (booking) updateAppointmentStatus(booking.id, 'completed', saleId);

    vacateChair(chairId);

    return {
      saleId,
      invoiceNumber: invoiceNum,
      finalPrice,
      discount,
      tip,
      earnedCommission,
      totalReceived,
      usedPackage: Boolean(subscriptionId),
    };
  })();
}

// ==========================================
// 7. إدارة الحلاقين، العمولات، الحضور، والبقشيش (Barbers & Staff)
// ==========================================

function getBarbersWithStats(filters = {}) {
  const todayStr = localToday();
  const startDate = filters.startDate || null;
  const endDate = filters.endDate || null;

  const users = db.prepare(`
    SELECT id, username, full_name, role, job_title, specialty, pay_type, pay_amount, commission_rate, phone, is_active
    FROM users
    WHERE is_active = 1
    ORDER BY full_name ASC
  `).all();

  return users.map((u) => {
    let query = `
      SELECT 
        COUNT(id) as services_count,
        COALESCE(SUM(service_price), 0) as total_sales,
        COALESCE(SUM(earned_commission), 0) as total_commission,
        COALESCE(SUM(CASE WHEN tip_recipient = 'stylist' THEN tip_amount ELSE 0 END), 0) as total_tips
      FROM salon_service_sales
      WHERE stylist_id = ?
    `;
    const params = [u.id];
    if (startDate) {
      query += ` AND DATE(created_at) >= ?`;
      params.push(startDate);
    }
    if (endDate) {
      query += ` AND DATE(created_at) <= ?`;
      params.push(endDate);
    }
    const stats = db.prepare(query).get(...params);

    const attendance = db.prepare(`
      SELECT check_in, check_out 
      FROM attendance_records 
      WHERE user_id = ? AND attendance_date = ?
    `).get(u.id, todayStr);

    return {
      ...u,
      servicesCount: Number(stats?.services_count || 0),
      totalSales: Number(stats?.total_sales || 0),
      totalCommission: Number(stats?.total_commission || 0),
      totalTips: Number(stats?.total_tips || 0),
      isCheckedIn: Boolean(attendance && attendance.check_in && !attendance.check_out),
      checkInTime: attendance?.check_in || null,
      checkOutTime: attendance?.check_out || null,
    };
  });
}

function getStylistDetailedLedger(stylistId, startDate = null, endDate = null) {
  let query = `
    SELECT 
      ss.*,
      s.name as service_name,
      c.name as chair_name,
      sa.invoice_number
    FROM salon_service_sales ss
    LEFT JOIN salon_services s ON ss.service_id = s.id
    LEFT JOIN salon_chairs c ON ss.chair_id = c.id
    LEFT JOIN sales sa ON ss.sale_id = sa.id
    WHERE ss.stylist_id = ?
  `;
  const params = [stylistId];
  if (startDate) {
    query += ` AND DATE(ss.created_at) >= ?`;
    params.push(startDate);
  }
  if (endDate) {
    query += ` AND DATE(ss.created_at) <= ?`;
    params.push(endDate);
  }
  query += ` ORDER BY ss.created_at DESC`;
  return db.prepare(query).all(...params);
}

// ==========================================
// 8. الكوبونات والعروض الموسمية (Coupons & Offers)
// ==========================================

function getAllCoupons() {
  return db.prepare('SELECT * FROM salon_coupons ORDER BY is_active DESC, created_at DESC').all();
}

function createCoupon(data) {
  const stmt = db.prepare(`
    INSERT INTO salon_coupons (code, title, discount_type, discount_value, min_spend, is_active, start_date, end_date)
    VALUES (?, ?, ?, ?, ?, 1, ?, ?)
  `);
  const res = stmt.run(
    data.code.trim().toUpperCase(),
    data.title.trim(),
    data.discount_type || 'percentage',
    Number(data.discount_value) || 0,
    Number(data.min_spend) || 0,
    data.start_date || null,
    data.end_date || null
  );
  return db.prepare('SELECT * FROM salon_coupons WHERE id = ?').get(res.lastInsertRowid);
}

function setCouponActive(id, active) {
  db.prepare('UPDATE salon_coupons SET is_active = ? WHERE id = ?').run(active ? 1 : 0, id);
  return db.prepare('SELECT * FROM salon_coupons WHERE id = ?').get(id);
}

function deleteCoupon(id) {
  return db.prepare('DELETE FROM salon_coupons WHERE id = ?').run(id);
}

function applyCoupon(code, amount) {
  const coupon = db.prepare('SELECT * FROM salon_coupons WHERE code = ? AND is_active = 1').get(code.trim().toUpperCase());
  if (!coupon) throw new Error('الكوبون غير صحيح أو غير مفعل');

  const nowStr = localToday();
  if (coupon.start_date && nowStr < coupon.start_date) throw new Error('هذا العرض لم يبدأ بعد');
  if (coupon.end_date && nowStr > coupon.end_date) throw new Error('هذا العرض منتهي الصلاحية');

  const base = Number(amount) || 0;
  if (base < (coupon.min_spend || 0)) {
    throw new Error(`الحد الأدنى لتطبيق الكوبون هو ${coupon.min_spend} ج.م`);
  }

  let discountVal = 0;
  if (coupon.discount_type === 'percentage') {
    discountVal = Math.round(base * (coupon.discount_value / 100) * 100) / 100;
  } else {
    discountVal = Math.min(base, coupon.discount_value);
  }

  return {
    valid: true,
    code: coupon.code,
    title: coupon.title,
    discountAmount: discountVal,
    netAmount: Math.max(0, base - discountVal),
  };
}

function getTipPoolSummary(startDate = null, endDate = null) {
  let query = `
    SELECT 
      COALESCE(SUM(tip_amount), 0) as total_tip_pool,
      COALESCE(SUM(tip_amount), 0) as total_pool_tips,
      COUNT(id) as service_count,
      COUNT(id) as tip_count
    FROM salon_service_sales
    WHERE tip_recipient = 'pool'
  `;
  const params = [];
  if (startDate) {
    query += ` AND DATE(created_at) >= ?`;
    params.push(startDate);
  }
  if (endDate) {
    query += ` AND DATE(created_at) <= ?`;
    params.push(endDate);
  }
  return db.prepare(query).get(...params);
}

// Active appointment that overlaps [startTime, endTime) on the same day. Optional column = chair_id | stylist_id.
function findConflict(column, id, date, startTime, endTime) {
  return db.prepare(`
    SELECT id, customer_name, start_time, end_time
    FROM salon_appointments
    WHERE ${column} = ?
      AND appointment_date = ?
      AND status IN ('booked', 'confirmed', 'in_service')
      AND start_time < ? AND end_time > ?
  `).get(id, date, endTime, startTime);
}

const findChairConflict = (chairId, date, startTime, endTime) => findConflict('chair_id', chairId, date, startTime, endTime);
const findStylistConflict = (stylistId, date, startTime, endTime) => findConflict('stylist_id', stylistId, date, startTime, endTime);

function countChairs() {
  return db.prepare('SELECT COUNT(*) as count FROM salon_chairs').get();
}

function countServices() {
  return db.prepare('SELECT COUNT(*) as count FROM salon_services').get();
}

function countPackages() {
  return db.prepare('SELECT COUNT(*) as count FROM salon_packages').get();
}

module.exports = {
  findChairConflict,
  setPackageActive,
  setCouponActive,
  findStylistConflict,
  countChairs,
  countServices,
  countPackages,
  getAllChairs,
  getChairById,
  createChair,
  updateChair,
  setChairStatus,
  deleteChair,
  seatCustomerOnChair,
  vacateChair,
  completeChairService,
  getAllServices,
  getServiceById,
  createService,
  updateService,
  deleteService,
  getAllPackages,
  getPackageById,
  createPackage,
  subscribeCustomerToPackage,
  getCustomerActiveSubscriptions,
  deductSubscriptionVisit,
  getAppointments,
  getAppointmentById,
  createAppointment,
  updateAppointmentStatus,
  logSalonServiceSale,
  getStylistCommissionsSummary,
  getBarbersWithStats,
  getStylistDetailedLedger,
  getAllCoupons,
  createCoupon,
  deleteCoupon,
  applyCoupon,
  getTipPoolSummary,
};

