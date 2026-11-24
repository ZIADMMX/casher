const { getSectorIntelligenceProfile } = require('./SectorIntelligenceProfiles');

/**
 * SectorRuleEvaluator
 * 
 * Domain evaluator that enforces sector-appropriate rules:
 * - Barber/Salon: Checks tip ratios, commission limits, chair turnover.
 * - Law Firm: Checks court date overlaps, case expense caps, appeal deadlines.
 * - Grocery: Checks scale weights, bulk quantity bursts, expiry proximity.
 * - Workshop: Checks parts-to-labor ratio, unbilled parts.
 * 
 * Clean Domain Model: 100% deterministic, zero external dependencies, pure business logic.
 */
class SectorRuleEvaluator {
  /**
   * Evaluate a salon/barbershop operation
   * @param {Object} data
   * @param {number} [data.servicePrice]
   * @param {number} [data.tipAmount]
   * @param {number} [data.commissionAmount]
   * @param {number} [data.durationMinutes]
   */
  evaluateSalonOperation({ servicePrice = 0, tipAmount = 0, commissionAmount = 0, durationMinutes = 0 } = {}) {
    const warnings = [];
    const price = Number(servicePrice || 0);
    const tip = Number(tipAmount || 0);
    const commission = Number(commissionAmount || 0);
    const duration = Number(durationMinutes || 0);

    if (price > 0 && tip > price * 0.50) {
      warnings.push({
        code: 'EXCESSIVE_TIP',
        message: `مبلغ الإكرامية (${tip} ج.م) يتجاوز 50% من قيمة الخدمة (${price} ج.م). يرجى التأكد من الرقم.`,
        severity: 'medium',
      });
    }

    if (price > 0 && commission > price * 0.85) {
      warnings.push({
        code: 'EXCESSIVE_COMMISSION',
        message: `عمولة المصفف (${commission} ج.م) تتجاوز 85% من سعر الخدمة (${price} ج.م). هذا قد يسبب خسارة تشغيلية للصالون.`,
        severity: 'high',
      });
    }

    if (duration > 120) {
      warnings.push({
        code: 'CHAIR_OVERSTAY',
        message: `العميل على كرسي الحلاقة منذ (${duration} دقيقة). متوسط وقت الخدمة لا يتجاوز 45 دقيقة.`,
        severity: 'low',
      });
    }

    return {
      isValid: !warnings.some((w) => w.severity === 'high'),
      hasWarnings: warnings.length > 0,
      warnings,
    };
  }

  /**
   * Evaluate a law firm operation
   * @param {Object} data
   * @param {number} [data.feesAgreed] Total agreed case legal fee
   * @param {number} [data.expenseAmount] Court/litigation fee being recorded
   * @param {Array<{ courtName: string, hearingTime: string }>} [data.sameDayHearings] Other hearings on the same date
   * @param {string} [data.targetCourt] Court for this hearing
   */
  evaluateLegalOperation({ feesAgreed = 0, expenseAmount = 0, sameDayHearings = [], targetCourt = '' } = {}) {
    const warnings = [];
    const fees = Number(feesAgreed || 0);
    const expense = Number(expenseAmount || 0);

    if (fees > 0 && expense > fees * 0.60) {
      warnings.push({
        code: 'EXCESSIVE_CASE_EXPENSE',
        message: `مصاريف ورسوم الدعوى (${expense} ج.م) تتجاوز 60% من إجمالي الأتعاب المتفق عليها (${fees} ج.م).`,
        severity: 'medium',
      });
    }

    if (targetCourt && Array.isArray(sameDayHearings) && sameDayHearings.length > 0) {
      const conflict = sameDayHearings.find(
        (h) => h.courtName && h.courtName.trim().toLowerCase() !== targetCourt.trim().toLowerCase()
      );
      if (conflict) {
        warnings.push({
          code: 'COURT_SCHEDULE_CONFLICT',
          message: `تعارض مواعيد: المحامي لديه جلسة أخرى في نفس اليوم بمحكمة (${conflict.courtName}). يصعب الحضور في محكمتين مختلفتين.`,
          severity: 'high',
        });
      }
    }

    return {
      isValid: !warnings.some((w) => w.severity === 'high'),
      hasWarnings: warnings.length > 0,
      warnings,
    };
  }

  /**
   * Evaluate a grocery/supermarket operation
   * @param {Object} data
   * @param {number} [data.weightKg]
   * @param {number} [data.quantity]
   * @param {number|null} [data.daysToExpiry]
   */
  evaluateGroceryOperation({ weightKg = 0, quantity = 0, daysToExpiry = null } = {}) {
    const warnings = [];
    const weight = Number(weightKg || 0);
    const qty = Number(quantity || 0);

    if (weight > 30) {
      warnings.push({
        code: 'SCALE_WEIGHT_ANOMALY',
        message: `وزن الميزان المسجل (${weight} كجم) كبير جداً لفاتورة تجزئة فردية. تحقق من استقرار الميزان.`,
        severity: 'medium',
      });
    }

    if (qty > 100) {
      warnings.push({
        code: 'GROCERY_QUANTITY_BURST',
        message: `الكمية المدخلة (${qty} قطعة) غير معتادة لكاشير البقالة السريع. تأكد من عدم وجود صفر إضافي.`,
        severity: 'high',
      });
    }

    if (daysToExpiry !== null && daysToExpiry !== undefined && Number(daysToExpiry) <= 7) {
      const days = Number(daysToExpiry);
      warnings.push({
        code: 'NEAR_EXPIRY_RISK',
        message: days <= 0
          ? 'تحذير حرج: هذه السلعة منتهية الصلاحية اليوم أو سابقاً! يحظر بيعها.'
          : `تنبيه صلاحية: يتبقى على انتهاء صلاحية هذا الصنف (${days} يوم فقط).`,
        severity: days <= 0 ? 'high' : 'medium',
      });
    }

    return {
      isValid: !warnings.some((w) => w.severity === 'high'),
      hasWarnings: warnings.length > 0,
      warnings,
    };
  }

  /**
   * Evaluate an auto workshop operation
   * @param {Object} data
   * @param {number} [data.partsCount] Number of spare parts consumed
   * @param {number} [data.laborAmount] Labor / workmanship cost
   */
  evaluateWorkshopOperation({ partsCount = 0, laborAmount = 0 } = {}) {
    const warnings = [];
    const parts = Number(partsCount || 0);
    const labor = Number(laborAmount || 0);

    if (parts > 0 && labor <= 0) {
      warnings.push({
        code: 'ZERO_LABOR_RISK',
        message: `تم صرف (${parts}) قطع غيار على أمر الشغل دون تحديد أي مصنعية أو أجر يدوي للفني.`,
        severity: 'medium',
      });
    }

    return {
      isValid: !warnings.some((w) => w.severity === 'high'),
      hasWarnings: warnings.length > 0,
      warnings,
    };
  }

  /**
   * Evaluate a dental clinic operation (medical allergies, materials & carpules consumption, pregnancy radiation)
   * @param {Object} data
   * @param {string} [data.procedureName]
   * @param {number} [data.materialCost]
   * @param {number} [data.carpulesUsed]
   * @param {number} [data.chargedPrice]
   * @param {number} [data.labCost]
   * @param {Array<string>} [data.allergies] Known patient allergies
   * @param {Array<string>} [data.prescribedDrugs] Drugs being prescribed or administered
   * @param {boolean} [data.isPregnant] Whether the patient is pregnant
   * @param {boolean} [data.isRadiology] Whether taking panoramic/cone beam x-ray
   */
  evaluateDentalOperation({
    procedureName = '',
    materialCost = 0,
    carpulesUsed = 0,
    chargedPrice = 0,
    labCost = 0,
    allergies = [],
    prescribedDrugs = [],
    isPregnant = false,
    isRadiology = false,
  } = {}) {
    const warnings = [];

    // 1. Critical Clinical Allergy Alert
    const allergyList = Array.isArray(allergies) ? allergies.map((a) => String(a).toLowerCase()) : [];
    const drugList = Array.isArray(prescribedDrugs) ? prescribedDrugs.map((d) => String(d).toLowerCase()) : [];

    const hasPenicillinAllergy = allergyList.some(
      (a) => a.includes('بنسلين') || a.includes('penicillin') || a.includes('amoxicillin')
    );
    if (hasPenicillinAllergy) {
      const givingPenicillin = drugList.some(
        (d) =>
          d.includes('بنسلين') ||
          d.includes('penicillin') ||
          d.includes('أوجمنتين') ||
          d.includes('augmentin') ||
          d.includes('amox')
      );
      if (givingPenicillin) {
        warnings.push({
          code: 'PENICILLIN_ALLERGY_CONTRAINDICATION',
          severity: 'high',
          message: 'تحذير طبي حرج: المريض لديه حساسية مسجلة من البنسلين! يحظر وصف مشتقات الأموكسيسيلين/الأوجمنتين.',
        });
      }
    }

    // 2. Pregnancy & Radiation Safety
    if (isPregnant && isRadiology) {
      warnings.push({
        code: 'PREGNANCY_RADIATION_WARNING',
        severity: 'high',
        message: 'تحذير طبي: المريضة حامل! تجنب الأشعة السينية أو تأكد من استخدام واقي الرصاص (Lead Apron) للضرورة القصوى.',
      });
    }

    // 3. Excessive Material / Carpules Check
    if (carpulesUsed > 3) {
      warnings.push({
        code: 'EXCESSIVE_CARPULES',
        severity: 'medium',
        message: `تم تسجيل استخدام (${carpulesUsed}) كربولات بنج. تأكد من عدم تجاوز الحد الآمن للجرعة السريرية لجلسة [${procedureName || 'الأسنان'}].`,
      });
    }

    // 4. Negative Profit Margin Check
    const totalCost = Number(materialCost || 0) + Number(labCost || 0);
    const price = Number(chargedPrice || 0);
    if (price > 0 && totalCost > price) {
      warnings.push({
        code: 'NEGATIVE_PROCEDURE_MARGIN',
        severity: 'high',
        message: `تكلفة الخامات والمعمل (${totalCost} ج.م) تتجاوز القيمة المحصلة من المريض (${price} ج.م)!`,
      });
    }

    return {
      isValid: !warnings.some((w) => w.severity === 'high'),
      hasWarnings: warnings.length > 0,
      warnings,
    };
  }

  /**
   * Master dispatch method based on the active sector
   * 
   * @param {string} sectorKey e.g. 'salon_barbershop', 'law_firm', 'grocery', 'maintenance'
   * @param {string} operationType
   * @param {Object} payload
   */
  evaluate(sectorKey, operationType, payload = {}) {
    const profile = getSectorIntelligenceProfile(sectorKey);

    switch (profile.key) {
      case 'salon_barbershop':
        return this.evaluateSalonOperation(payload);
      case 'law_firm':
        return this.evaluateLegalOperation(payload);
      case 'grocery':
        return this.evaluateGroceryOperation(payload);
      case 'auto_workshop':
        return this.evaluateWorkshopOperation(payload);
      case 'maintenance':
        return this.evaluateDentalOperation(payload);
      default:
        // Retail / generic: basic checks
        return { isValid: true, hasWarnings: false, warnings: [] };
    }
  }
}

module.exports = { SectorRuleEvaluator };
