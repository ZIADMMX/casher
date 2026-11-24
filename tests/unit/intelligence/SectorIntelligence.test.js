const { getSectorIntelligenceProfile } = require('../../../electron/services/intelligence/domain/SectorIntelligenceProfiles');
const { SectorRuleEvaluator } = require('../../../electron/services/intelligence/domain/SectorRuleEvaluator');

describe('Sector-Tailored Intelligence (Barber vs Law Firm vs Grocery)', () => {
  let evaluator;

  beforeEach(() => {
    evaluator = new SectorRuleEvaluator();
  });

  describe('Sector Profiles Distinction', () => {
    test('Law firm profile has ZERO physical stock and focuses on cases/hearings', () => {
      const profile = getSectorIntelligenceProfile('law_firm');
      expect(profile.hasPhysicalStock).toBe(false);
      expect(profile.primaryUnit).toBe('قضية / جلسة');
      expect(profile.anomalyRules.detectCourtOverlap).toBe(true);
      expect(profile.workflowChains[0].from).toBe('case:create');
    });

    test('Salon/Barber profile focuses on chairs, stylists, and commission rules', () => {
      const profile = getSectorIntelligenceProfile('salon_barbershop');
      expect(profile.hasPhysicalStock).toBe(false);
      expect(profile.primaryUnit).toBe('خدمة');
      expect(profile.anomalyRules.maxTipRatio).toBe(0.50);
      expect(profile.workflowChains[0].from).toBe('chair:start');
      expect(profile.workflowChains[0].next).toBe('chair:service_complete');
    });

    test('Grocery profile has physical stock, ultra-fast lead time, and scale barcode', () => {
      const profile = getSectorIntelligenceProfile('grocery');
      expect(profile.hasPhysicalStock).toBe(true);
      expect(profile.hasFastCheckout).toBe(true);
      expect(profile.leadTimeDays).toBe(1);
    });
  });

  describe('Barber / Salon Domain Rules', () => {
    test('allows normal haircut tip and commission', () => {
      // Haircut = 100, Tip = 20 (20%), Commission = 40 (40%)
      const res = evaluator.evaluate('salon_barbershop', 'salon', {
        servicePrice: 100,
        tipAmount: 20,
        commissionAmount: 40,
        durationMinutes: 30,
      });

      expect(res.isValid).toBe(true);
      expect(res.hasWarnings).toBe(false);
      expect(res.warnings).toHaveLength(0);
    });

    test('flags anomaly when tip exceeds 50% of haircut price', () => {
      // Service = 80, Tip = 60 (75%)
      const res = evaluator.evaluate('salon_barbershop', 'salon', {
        servicePrice: 80,
        tipAmount: 60,
      });

      expect(res.hasWarnings).toBe(true);
      const tipWarn = res.warnings.find((w) => w.code === 'EXCESSIVE_TIP');
      expect(tipWarn).toBeDefined();
      expect(tipWarn.message).toContain('الإكرامية');
    });

    test('blocks or flags high severity when stylist commission exceeds 85%', () => {
      // Service = 100, Commission = 95
      const res = evaluator.evaluate('salon_barbershop', 'salon', {
        servicePrice: 100,
        commissionAmount: 95,
      });

      expect(res.isValid).toBe(false); // High severity
      const commWarn = res.warnings.find((w) => w.code === 'EXCESSIVE_COMMISSION');
      expect(commWarn).toBeDefined();
      expect(commWarn.severity).toBe('high');
    });

    test('detects chair overstay when service exceeds 120 minutes', () => {
      const res = evaluator.evaluate('salon_barbershop', 'salon', {
        servicePrice: 150,
        durationMinutes: 135,
      });

      expect(res.hasWarnings).toBe(true);
      expect(res.warnings.some((w) => w.code === 'CHAIR_OVERSTAY')).toBe(true);
    });
  });

  describe('Law Firm Domain Rules', () => {
    test('detects court scheduling conflict when lawyer has hearing in another court same day', () => {
      const res = evaluator.evaluate('law_firm', 'legal', {
        targetCourt: 'محكمة استئناف القاهرة',
        sameDayHearings: [
          { courtName: 'محكمة الإسكندرية الابتدائية', hearingTime: '10:00' },
        ],
      });

      expect(res.isValid).toBe(false);
      const conflictWarn = res.warnings.find((w) => w.code === 'COURT_SCHEDULE_CONFLICT');
      expect(conflictWarn).toBeDefined();
      expect(conflictWarn.message).toContain('يصعب الحضور في محكمتين مختلفتين');
    });

    test('flags warning when case litigation expenses exceed 60% of agreed retainer', () => {
      // Retainer = 10,000, Expense = 7,500 (75%)
      const res = evaluator.evaluate('law_firm', 'legal', {
        feesAgreed: 10000,
        expenseAmount: 7500,
      });

      expect(res.hasWarnings).toBe(true);
      expect(res.warnings.some((w) => w.code === 'EXCESSIVE_CASE_EXPENSE')).toBe(true);
    });
  });

  describe('Grocery / Supermarket Domain Rules', () => {
    test('detects erratic scale reading (> 30kg for single retail item)', () => {
      const res = evaluator.evaluate('grocery', 'grocery', {
        weightKg: 45.5,
      });

      expect(res.hasWarnings).toBe(true);
      expect(res.warnings.some((w) => w.code === 'SCALE_WEIGHT_ANOMALY')).toBe(true);
    });

    test('warns when grocery product is nearing expiration date (within 7 days)', () => {
      const res = evaluator.evaluate('grocery', 'grocery', {
        daysToExpiry: 3,
      });

      expect(res.hasWarnings).toBe(true);
      const expWarn = res.warnings.find((w) => w.code === 'NEAR_EXPIRY_RISK');
      expect(expWarn).toBeDefined();
      expect(expWarn.message).toContain('3 يوم فقط');
    });
  });
});
