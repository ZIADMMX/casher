/**
 * SectorIntelligenceProfiles
 * 
 * Tailored intelligence rules, workflow chains, and anomaly thresholds per industry sector.
 * Clean Domain Model: A barber/salon is fundamentally different from a law firm, which is different from a grocery store.
 */

const SECTOR_PROFILES = {
  // 1. الصالونات والحلاقة والتجميل
  salon_barbershop: {
    key: 'salon_barbershop',
    name: 'صالونات وحلاقة وتجميل',
    primaryUnit: 'خدمة',
    hasPhysicalStock: false, // Core is services/chairs, stock is consumable backbar
    hasAppointments: true,
    workflowChains: [
      { from: 'chair:start', next: 'chair:service_complete', label: 'إنهاء الخدمة وتفريغ الكرسي', probability: 0.92 },
      { from: 'chair:service_complete', next: 'pos:checkout', label: 'إصدار فاتورة الحلاقة والدفع', probability: 0.95 },
      { from: 'pos:checkout', next: 'reports:commissions', label: 'مراجعة عمولات المصففين اليومية', probability: 0.65 },
    ],
    anomalyRules: {
      maxTipRatio: 0.50, // الإكرامية لا تتجاوز 50% من سعر الخدمة
      maxCommissionRatio: 0.85, // العمولة لا تتجاوز 85% من سعر الخدمة
      maxServiceMinutes: 120, // تنبيه إذا استغرقت الحلاقة على الكرسي أكثر من ساعتين
    },
    quickSuggestions: [
      { id: 'chair-status', title: 'حالة الكراسي الحالية', action: 'salon', icon: '💈' },
      { id: 'stylist-commissions', title: 'عمولات المصففين اليوم', action: 'commissions', icon: '✂️' },
      { id: 'appointments-today', title: 'مواعيد الحجز اليوم', action: 'appointments', icon: '📅' },
    ],
  },

  // 2. مكاتب المحاماة والاستشارات القانونية
  law_firm: {
    key: 'law_firm',
    name: 'مكاتب محاماة واستشارات قانونية',
    primaryUnit: 'قضية / جلسة',
    hasPhysicalStock: false, // Absolutely zero physical stock/barcodes
    hasAppointments: true,
    workflowChains: [
      { from: 'case:create', next: 'poa:link', label: 'ربط رقم التوكيل الرسمي للموكل', probability: 0.88 },
      { from: 'hearing:record_outcome', next: 'hearing:schedule_next', label: 'تحديد ميعاد الجلسة القادمة', probability: 0.94 },
      { from: 'hearing:schedule_next', next: 'case:finance_update', label: 'تسجيل مصاريف وأتعاب الجلسة', probability: 0.78 },
    ],
    anomalyRules: {
      maxExpenseRatio: 0.60, // مصاريف القضية لا تتجاوز 60% من إجمالي الأتعاب المتفق عليها
      appealDeadlineDaysNotice: 10, // تنبيه قبل انتهاء مدة الاستئناف بـ 10 أيام
      detectCourtOverlap: true, // منع تسجيل جلستين لنفس المحامي في محكمتين مختلفتين بنفس اليوم
    },
    quickSuggestions: [
      { id: 'today-hearings', title: 'جلسات اليوم بالمحاكم', action: 'today', icon: '⚖️' },
      { id: 'urgent-deadlines', title: 'مواعيد الطعون والمدد القانونية', action: 'cases', icon: '⏳' },
      { id: 'legal-clients', title: 'حسابات وتوكيلات الموكلين', action: 'customers', icon: '👥' },
    ],
  },

  // 3. سوبر ماركت وبقالة
  grocery: {
    key: 'grocery',
    name: 'سوبر ماركت وبقالة',
    primaryUnit: 'قطعة / كيلو',
    hasPhysicalStock: true,
    hasFastCheckout: true,
    leadTimeDays: 1, // Fast replenishment (1-2 days)
    workflowChains: [
      { from: 'barcode:scan', next: 'scale:read_weight', label: 'قراءة وزن الميزان', probability: 0.80 },
      { from: 'pos:quick_cash', next: 'pos:new_cart', label: 'فاتورة سريعة جديدة', probability: 0.96 },
      { from: 'stock:receive', next: 'batch:expiry_check', label: 'مراجعة تواريخ الصلاحية', probability: 0.85 },
    ],
    anomalyRules: {
      maxWeightKgPerItem: 30, // تنبيه لو وزن قطعة ميزان زاد عن 30 كجم للتجزئة
      maxSingleItemQuantity: 100, // منع الأصفار الزائدة في عدد علب السوبرماركت
      expiryWarningDays: 14, // تنبيه للأصناف التي تنتهي بعد 14 يوم
    },
    quickSuggestions: [
      { id: 'fast-pos', title: 'كاشير البقالة السريع (F9)', action: 'pos', icon: '⚡' },
      { id: 'near-expiry', title: 'السلع قريبة انتهاء الصلاحية', action: 'inventory', icon: '🥛' },
      { id: 'fast-restock', title: 'نواقص السلع سريعة السحب', action: 'suppliers', icon: '📦' },
    ],
  },

  // 4. عيادة أسنان وطب الأسنان
  maintenance: {
    key: 'maintenance',
    name: 'عيادة أسنان وطب الأسنان',
    primaryUnit: 'كشف / جلسة علاج',
    hasPhysicalStock: false,
    hasAppointments: true,
    workflowChains: [
      { from: 'dental:visit_complete', next: 'dental:lab_order', label: 'طلب تركيبة من المعمل', probability: 0.75 },
      { from: 'dental:visit_complete', next: 'dental:installment_pay', label: 'تحصيل دفعة خطة العلاج', probability: 0.90 },
      { from: 'dental:lab_receive', next: 'dental:schedule_fitting', label: 'حجز جلسة تركيب للمريض', probability: 0.88 },
    ],
    anomalyRules: {
      labArrivalLeadHours: 24, // التركيبة لازم توصل قبل جلسة المريض بـ 24 ساعة على الأقل
      maxDiscountPercent: 25, // أقصى خصم على الخدمات العلاجية 25%
    },
    quickSuggestions: [
      { id: 'dental-today', title: 'كشف ومواعيد كراسي الأسنان اليوم', action: 'today', icon: '🦷' },
      { id: 'dental-lab', title: 'متابعة تركيبات المعمل', action: 'maintenance-workshop', icon: '🔬' },
      { id: 'treatment-plans', title: 'خطط العلاج والأقساط المستحقة', action: 'customers', icon: '📋' },
    ],
  },

  // 5. ورش صيانة وإصلاح السيارات
  auto_workshop: {
    key: 'auto_workshop',
    name: 'ورش إصلاح السيارات',
    primaryUnit: 'أمر إصلاح',
    hasPhysicalStock: true,
    workflowChains: [
      { from: 'vehicle:intake', next: 'work_order:create', label: 'فتح أمر شغل وفحص العطل', probability: 0.95 },
      { from: 'parts:issue', next: 'work_order:update_labor', label: 'تسجيل مصنعية الفنيين', probability: 0.85 },
      { from: 'work_order:complete', next: 'pos:invoice_delivery', label: 'فاتورة تسليم السيارة واستلام الحساب', probability: 0.98 },
    ],
    anomalyRules: {
      requireLaborIfPartsIssued: true, // تنبيه لو تم صرف قطع غيار دون كتابة مصنعية
      maxDiscrepancyLaborPartsRatio: 5.0,
    },
    quickSuggestions: [
      { id: 'active-jobs', title: 'السيارات قيد الإصلاح بالورشة', action: 'work-orders', icon: '🚗' },
      { id: 'parts-stock', title: 'أرصدة قطع الغيار والزيوت', action: 'inventory', icon: '🔧' },
      { id: 'technician-commissions', title: 'إنتاجية ومصنعيات الفنيين', action: 'commissions', icon: '⏱️' },
    ],
  },

  // 6. تجزئة وملابس (الوضع الافتراضي القياسي)
  retail: {
    key: 'retail',
    name: 'تجزئة وملابس',
    primaryUnit: 'قطعة / صنف',
    hasPhysicalStock: true,
    leadTimeDays: 3,
    workflowChains: [
      { from: 'product:create', next: 'barcode:print', label: 'طباعة ملصقات الباركود للموديل', probability: 0.86 },
      { from: 'product:create', next: 'inventory:stock_in', label: 'إدخال رصيد المخزن للكميات المستلمة', probability: 0.82 },
      { from: 'pos:complete_sale', next: 'pos:new_sale', label: 'فاتورة بيع جديدة', probability: 0.90 },
    ],
    anomalyRules: {
      maxDiscountPercent: 40, // تنبيه لو الخصم زاد عن 40%
      requireBarcode: true,
    },
    quickSuggestions: [
      { id: 'retail-pos', title: 'نقطة البيع (الكاشير)', action: 'pos', icon: '🛒' },
      { id: 'retail-products', title: 'الأصناف والمقاسات والألوان', action: 'products', icon: '👕' },
      { id: 'retail-reorder', title: 'نواقص المخزن وقائمة الطلب', action: 'suppliers', icon: '📦' },
    ],
  },
};

/**
 * Get tailored intelligence profile for a given sector key
 * @param {string} [sectorKey]
 * @returns {typeof SECTOR_PROFILES.retail}
 */
function getSectorIntelligenceProfile(sectorKey) {
  if (!sectorKey || typeof sectorKey !== 'string') return SECTOR_PROFILES.retail;
  const key = sectorKey.trim().toLowerCase();
  return SECTOR_PROFILES[key] || SECTOR_PROFILES.retail;
}

module.exports = {
  SECTOR_PROFILES,
  getSectorIntelligenceProfile,
};
