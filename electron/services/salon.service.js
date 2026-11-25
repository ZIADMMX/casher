const salonRepo = require('../repositories/salon.repository');
const { getCurrentSession } = require('./auth.service');
const dailyMessages = require('./dailyMessages.service');

/**
 * Salon & Beauty Center Service
 * إدارة منطق الكراسي، المصففين، المواعيد، تذكيرات الواتساب، والعمولات
 */

// 1. الكراسي
function getAllChairs() {
  return salonRepo.getAllChairs();
}

function createChair(data) {
  if (!data.name || !data.name.trim()) throw new Error('اسم الكرسي أو المحطة مطلوب');
  return salonRepo.createChair(data);
}

function updateChair(id, data) {
  if (!id) throw new Error('معرف الكرسي مطلوب');
  return salonRepo.updateChair(id, data);
}

function setChairStatus(id, status) {
  const allowed = ['available', 'occupied', 'cleaning', 'maintenance'];
  if (!allowed.includes(status)) throw new Error('حالة الكرسي غير صحيحة');
  return salonRepo.setChairStatus(id, status);
}

function deleteChair(id) {
  return salonRepo.deleteChair(id);
}

// 2. الخدمات
function getAllServices(category) {
  return salonRepo.getAllServices(category);
}

function createService(data) {
  if (!data.name || !data.name.trim()) throw new Error('اسم الخدمة مطلوب');
  if (data.price === undefined || Number(data.price) < 0) throw new Error('سعر الخدمة غير صحيح');
  return salonRepo.createService({
    name: data.name.trim(),
    category: data.category || 'عام',
    duration_minutes: Number(data.duration_minutes) || 30,
    price: Number(data.price),
    cost_price: Number(data.cost_price) || 0,
    commission_type: data.commission_type || 'percentage',
    commission_value: Number(data.commission_value) || 0,
    required_station_type: data.required_station_type || null,
    description: data.description || '',
  });
}

function updateService(id, data) {
  if (!id) throw new Error('معرف الخدمة مطلوب');
  return salonRepo.updateService(id, data);
}

function deleteService(id) {
  return salonRepo.deleteService(id);
}

// 3. الباقات وكروت الزيارات
function getAllPackages() {
  return salonRepo.getAllPackages();
}

function createPackage(data) {
  if (!data.name || !data.name.trim()) throw new Error('اسم الباقة مطلوب');
  if (!data.price || Number(data.price) <= 0) throw new Error('سعر الباقة مطلوب');
  if (!data.total_visits || Number(data.total_visits) <= 0) throw new Error('عدد الزيارات مطلوب');
  return salonRepo.createPackage(data);
}

function subscribeCustomerToPackage(data) {
  if (!data.package_id || !data.customer_id) throw new Error('الباقة والعميل مطلوبان');
  const session = getCurrentSession();
  return salonRepo.subscribeCustomerToPackage({ ...data, userId: session?.id || null });
}

function setPackageActive(id, active) {
  if (!id) throw new Error('معرف الباقة مطلوب');
  return salonRepo.setPackageActive(id, active);
}

// رقم العميل (id) أو { phone } لو العميل على الكرسي غير مسجل.
function getCustomerActiveSubscriptions(customer) {
  if (!customer) return [];
  if (typeof customer === 'object' && !String(customer.phone || '').trim()) return [];
  return salonRepo.getCustomerActiveSubscriptions(customer);
}

// 4. الحجوزات وجدول المواعيد مع فحص التعارض وتذكير واتساب
function getAppointments(filters) {
  return salonRepo.getAppointments(filters);
}

function createAppointment(data) {
  if (!data.service_id) throw new Error('الخدمة مطلوبة');
  if (!data.customer_name || !data.customer_name.trim()) throw new Error('اسم العميل مطلوب');
  if (!data.appointment_date || !data.start_time) throw new Error('تاريخ ووقت الموعد مطلوبان');

  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(data.start_time)) throw new Error('الساعة غير صحيحة');

  // الفحص على كل مدة الخدمة، مش على وقت البداية بس.
  const service = salonRepo.getServiceById(data.service_id);
  if (!service) throw new Error('الخدمة المطلوبة غير موجودة');
  const endMin = Number(data.start_time.slice(0, 2)) * 60 + Number(data.start_time.slice(3)) + (service.duration_minutes || 30);
  if (endMin > 24 * 60) throw new Error('الميعاد لازم يخلص قبل نهاية اليوم');
  const endTime = `${String(Math.floor(endMin / 60)).padStart(2, '0')}:${String(endMin % 60).padStart(2, '0')}`;

  if (data.chair_id) {
    const conflict = salonRepo.findChairConflict(data.chair_id, data.appointment_date, data.start_time, endTime);

    if (conflict) {
      throw new Error(`الكرسي محجوز بالفعل في هذا التوقيت للعميل (${conflict.customer_name})`);
    }
  }

  if (data.stylist_id) {
    const conflictStylist = salonRepo.findStylistConflict(data.stylist_id, data.appointment_date, data.start_time, endTime);

    if (conflictStylist) {
      throw new Error(`المصفف مرتبط بحجز آخر في هذا الوقت للعميل (${conflictStylist.customer_name})`);
    }
  }

  return salonRepo.createAppointment(data);
}

function updateAppointmentStatus(id, status, saleId = null) {
  if (!id) throw new Error('معرف الحجز مطلوب');
  return salonRepo.updateAppointmentStatus(id, status, saleId);
}

/**
 * إنشاء رابط واتساب تذكيري فوري مباشر بالرسالة
 */
function generateWhatsAppReminderLink(appointmentId) {
  const appt = salonRepo.getAppointmentById(appointmentId);
  if (!appt) throw new Error('الحجز غير موجود');
  if (!appt.customer_phone) throw new Error('رقم هاتف العميل غير مسجل');

  const digits = appt.customer_phone.replace(/\D/g, '');
  // أرقام مصر المحلية (01xxxxxxxxx) بتاخد مفتاح الدولة.
  const phone = digits.startsWith('0') ? `20${digits.slice(1)}` : digits;
  if (phone.length < 8) throw new Error('رقم هاتف العميل غير صحيح');

  // الرسالة من قالب "تذكير بموعد" المحفوظ (بيتعدّل من رسائل اليوم)؛ الكاشير يراجعها ويبعت بنفسه.
  const day = new Date(`${appt.appointment_date}T00:00:00`).toLocaleDateString('ar-EG', { weekday: 'long', day: 'numeric', month: 'long' });
  const message = dailyMessages.fill(dailyMessages.getTemplates().appointment, {
    name: appt.customer_name,
    service: appt.service_name || '',
    time: appt.start_time,
    date: day,
  });

  return { phone, message, url: `https://wa.me/${phone}?text=${encodeURIComponent(message)}` };
}

// 5. تسجيل الخدمات والمبيعات وحساب العمولات
function logSalonServiceSale(data) {
  return salonRepo.logSalonServiceSale(data);
}

function getStylistCommissionsSummary(filters = {}) {
  return salonRepo.getStylistCommissionsSummary(
    filters.stylist_id,
    filters.startDate,
    filters.endDate
  );
}

// 6. تهيئة بيانات افتراضية لقطاع الصالونات إن لم تكن موجودة
function seedSalonDefaultsIfEmpty() {
  const chairCount = salonRepo.countChairs();
  if (chairCount.count === 0) {
    salonRepo.createChair({ name: 'كرسي 1 (حلاقة كلاسيك)', station_type: 'barber_chair' });
    salonRepo.createChair({ name: 'كرسي 2 (حلاقة وذقن VIP)', station_type: 'barber_chair' });
    salonRepo.createChair({ name: 'كرسي 3 (استشوار وتصفيف)', station_type: 'hair_styling' });
    salonRepo.createChair({ name: 'ركن تنظيف البشرة والسبا', station_type: 'skincare' });
  }

  const serviceCount = salonRepo.countServices();
  if (serviceCount.count === 0) {
    salonRepo.createService({
      name: 'قص شعر وتصفيف استشوار',
      category: 'شعر',
      duration_minutes: 30,
      price: 150,
      commission_type: 'percentage',
      commission_value: 20,
    });
    salonRepo.createService({
      name: 'حلاقة ذقن وتحديد بالبخار',
      category: 'ذقن',
      duration_minutes: 20,
      price: 80,
      commission_type: 'percentage',
      commission_value: 20,
    });
    salonRepo.createService({
      name: 'جلسة تنظيف بشرة ماسك وماكينة بخار',
      category: 'عناية وبشرة',
      duration_minutes: 45,
      price: 250,
      commission_type: 'fixed',
      commission_value: 50,
    });
    salonRepo.createService({
      name: 'بروتين علاجي للشعر وتنعيم',
      category: 'علاجات الشعر',
      duration_minutes: 90,
      price: 800,
      commission_type: 'percentage',
      commission_value: 25,
    });
    salonRepo.createService({
      name: 'باكج عريس كامل (شعر + ذقن + حمام بخار + ماسكات)',
      category: 'باكجات عرسان',
      duration_minutes: 120,
      price: 1200,
      commission_type: 'fixed',
      commission_value: 300,
    });
  }

  const pkgCount = salonRepo.countPackages();
  if (pkgCount.count === 0) {
    salonRepo.createPackage({
      name: 'كارت باقة 5 قصات شعر + 1 هدية',
      price: 600,
      total_visits: 6,
      validity_days: 120,
      description: 'كارت زيارات توفيري يمنحك 6 قصات شعر بسعر 4',
    });
    salonRepo.createPackage({
      name: 'باقة العناية الشهرية الشاملة',
      price: 900,
      total_visits: 4,
      validity_days: 30,
      description: 'جلسة أسبوعية تتضمن حلاقة كاملة وتنظيف بشرة ومساج',
    });
  }
}

function seatCustomerOnChair(data) {
  return salonRepo.seatCustomerOnChair(data);
}

function vacateChair(chairId) {
  return salonRepo.vacateChair(chairId);
}

function completeChairService(data) {
  const session = getCurrentSession();
  return salonRepo.completeChairService({
    ...data,
    userId: session?.id || null,
  });
}

function getBarbersWithStats(filters = {}) {
  return salonRepo.getBarbersWithStats(filters);
}

function getStylistDetailedLedger(stylistId, filters = {}) {
  return salonRepo.getStylistDetailedLedger(stylistId, filters.startDate, filters.endDate);
}

function getAllCoupons() {
  return salonRepo.getAllCoupons();
}

function createCoupon(data = {}) {
  if (!String(data.code || '').trim()) throw new Error('كود الكوبون مطلوب');
  if (!String(data.title || '').trim()) throw new Error('اسم العرض مطلوب');
  const value = Number(data.discount_value);
  if (!Number.isFinite(value) || value <= 0) throw new Error('قيمة الخصم لازم تكون أكبر من صفر');
  if (data.discount_type !== 'fixed' && value > 100) throw new Error('نسبة الخصم لا تتجاوز 100%');
  return salonRepo.createCoupon(data);
}

function setCouponActive(id, active) {
  if (!id) throw new Error('معرف الكوبون مطلوب');
  return salonRepo.setCouponActive(id, active);
}

function deleteCoupon(id) {
  return salonRepo.deleteCoupon(id);
}

function applyCoupon(code, amount) {
  return salonRepo.applyCoupon(code, amount);
}

function getTipPoolSummary(filters = {}) {
  return salonRepo.getTipPoolSummary(filters.startDate, filters.endDate);
}

module.exports = {
  getAllChairs,
  createChair,
  updateChair,
  setChairStatus,
  deleteChair,
  seatCustomerOnChair,
  vacateChair,
  completeChairService,
  getAllServices,
  createService,
  updateService,
  deleteService,
  getAllPackages,
  createPackage,
  subscribeCustomerToPackage,
  getCustomerActiveSubscriptions,
  getAppointments,
  createAppointment,
  updateAppointmentStatus,
  generateWhatsAppReminderLink,
  logSalonServiceSale,
  getStylistCommissionsSummary,
  getBarbersWithStats,
  getStylistDetailedLedger,
  getAllCoupons,
  createCoupon,
  deleteCoupon,
  setCouponActive,
  setPackageActive,
  applyCoupon,
  getTipPoolSummary,
  seedSalonDefaultsIfEmpty,
};

