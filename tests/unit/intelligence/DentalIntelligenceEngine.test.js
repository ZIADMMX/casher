'use strict';

const Database = require('better-sqlite3');
const DentalIntelligenceEngine = require('../../../electron/services/intelligence/DentalIntelligenceEngine');
const { SectorRuleEvaluator } = require('../../../electron/services/intelligence/domain/SectorRuleEvaluator');

describe('DentalIntelligenceEngine', () => {
  let db;
  let engine;
  let ruleEvaluator;

  beforeEach(() => {
    db = new Database(':memory:');
    db.exec(`
      CREATE TABLE appointments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        customer_id INTEGER,
        customer_name TEXT,
        customer_phone TEXT,
        start_at TEXT,
        status TEXT,
        deposit_amount REAL DEFAULT 0,
        created_at TEXT
      );
      CREATE TABLE customers (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT,
        phone TEXT
      );
    `);

    engine = new DentalIntelligenceEngine({ db });
    ruleEvaluator = new SectorRuleEvaluator();
  });

  afterEach(() => {
    db.close();
  });

  describe('No-Show Probability Engine', () => {
    it('calculates high no-show risk when patient has prior cancellations, long lead time, and no deposit', () => {
      const patientId = 101;
      // 4 past appointments: 3 were no_show / cancelled
      db.prepare("INSERT INTO appointments (customer_id, status) VALUES (101, 'no_show')").run();
      db.prepare("INSERT INTO appointments (customer_id, status) VALUES (101, 'cancelled')").run();
      db.prepare("INSERT INTO appointments (customer_id, status) VALUES (101, 'no_show')").run();
      db.prepare("INSERT INTO appointments (customer_id, status) VALUES (101, 'completed')").run();

      const bookingDate = new Date(Date.now() - 20 * 86400000); // Booked 20 days ago
      const apptDate = new Date(Date.now() + 1 * 86400000); // Due tomorrow

      const res = engine.calculateNoShowProbability({
        patientId,
        appointmentDate: apptDate,
        bookingDate,
        depositAmount: 0,
      });

      expect(res.isReliable).toBe(true);
      expect(res.attendancePercent).toBeLessThan(40);
      expect(res.noShowRiskPercent).toBeGreaterThan(60);
      expect(res.riskCategory).toBe('CRITICAL');
      expect(res.suggestedAction).toContain('Overbooking');
    });

    it('calculates high attendance probability for loyal patient with deposit and short lead time', () => {
      const patientId = 202;
      // 3 past appointments: all completed
      for (let i = 0; i < 3; i++) {
        db.prepare("INSERT INTO appointments (customer_id, status) VALUES (202, 'completed')").run();
      }

      const bookingDate = new Date(Date.now() - 1 * 86400000); // Booked yesterday
      const apptDate = new Date(Date.now() + 1 * 86400000); // Tomorrow

      const res = engine.calculateNoShowProbability({
        patientId,
        appointmentDate: apptDate,
        bookingDate,
        depositAmount: 200, // Deposit paid
      });

      expect(res.isReliable).toBe(true);
      expect(res.attendancePercent).toBeGreaterThanOrEqual(85);
      expect(res.riskCategory).toBe('LOW');
      expect(res.severity).toBe('NORMAL');
    });
  });

  describe('Per-Procedure Material & Cost Margin Engine', () => {
    it('approves procedure with standard material consumption and healthy margins', () => {
      const res = engine.evaluateProcedureMaterialUsage({
        procedureName: 'حشو كومبوزيت تجميلي',
        materialCost: 100,
        carpulesUsed: 1,
        labCost: 0,
        chargedPrice: 600,
      });

      expect(res.isReliable).toBe(true);
      expect(res.hasAnomalies).toBe(false);
      expect(res.marginPercent).toBeCloseTo(83.3, 0);
      expect(res.warnings.length).toBe(0);
    });

    it('flags anomaly when material cost and anesthetic carpules exceed normal clinical thresholds', () => {
      const res = engine.evaluateProcedureMaterialUsage({
        procedureName: 'علاج عصب وجذور',
        materialCost: 450, // Standard is 220 +- 60 => upper normal is 340
        carpulesUsed: 4, // Normal max is 2
        labCost: 0,
        chargedPrice: 1200,
      });

      expect(res.isReliable).toBe(true);
      expect(res.hasAnomalies).toBe(true);
      expect(res.warnings.some((w) => w.code === 'EXCESSIVE_MATERIAL_COST')).toBe(true);
      expect(res.warnings.some((w) => w.code === 'EXCESSIVE_ANESTHETIC_CARPULES')).toBe(true);
    });

    it('detects profit margin erosion due to high dental lab fabrication expenses', () => {
      const res = engine.evaluateProcedureMaterialUsage({
        procedureName: 'تركيب تاج زيركون',
        materialCost: 200,
        carpulesUsed: 1,
        labCost: 1400, // High lab bill
        chargedPrice: 2000, // Net profit is 2000 - 1600 = 400 (20% margin < 40%)
      });

      expect(res.isReliable).toBe(true);
      expect(res.hasAnomalies).toBe(true);
      expect(res.marginPercent).toBe(20);
      expect(res.warnings.some((w) => w.code === 'MARGIN_EROSION')).toBe(true);
    });
  });

  describe('SectorRuleEvaluator Clinical Safety Rules for Dental Clinics', () => {
    it('detects contraindication when penicillin is prescribed to an allergic patient', () => {
      const res = ruleEvaluator.evaluate('maintenance', 'dental', {
        allergies: ['حساسية بنسلين شديدة'],
        prescribedDrugs: ['أوجمنتين 1 جم (Augmentin)'],
      });

      expect(res.isValid).toBe(false);
      expect(res.hasWarnings).toBe(true);
      expect(res.warnings.some((w) => w.code === 'PENICILLIN_ALLERGY_CONTRAINDICATION')).toBe(true);
    });

    it('flags pregnancy radiation warning for dental X-ray', () => {
      const res = ruleEvaluator.evaluate('maintenance', 'dental', {
        isPregnant: true,
        isRadiology: true,
      });

      expect(res.hasWarnings).toBe(true);
      expect(res.warnings.some((w) => w.code === 'PREGNANCY_RADIATION_WARNING')).toBe(true);
    });
  });
});
