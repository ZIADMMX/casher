'use strict';

const Database = require('better-sqlite3');
const FraudAndTheftSensor = require('../../../electron/services/intelligence/FraudAndTheftSensor');

describe('FraudAndTheftSensor', () => {
  let db;
  let sensor;

  beforeEach(() => {
    db = new Database(':memory:');
    db.exec(`
      CREATE TABLE sales (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        shift_id INTEGER,
        total_amount REAL,
        discount REAL DEFAULT 0,
        notes TEXT,
        created_at TEXT
      );
      CREATE TABLE shifts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        status TEXT,
        opened_by_name TEXT,
        start_time INTEGER,
        cash_difference REAL DEFAULT 0
      );
      CREATE TABLE cashier_audit_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        shift_id INTEGER,
        action_type TEXT,
        amount REAL,
        created_at TEXT
      );
      CREATE TABLE returns (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        shift_id INTEGER,
        amount REAL
      );
      CREATE TABLE admin_telemetry_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        action_type TEXT,
        timestamp INTEGER
      );
    `);

    sensor = new FraudAndTheftSensor({ db });
  });

  afterEach(() => {
    db.close();
  });

  describe('extractLeadingDigit', () => {
    it('correctly extracts leading digit 1..9 from numbers and strings', () => {
      expect(sensor.extractLeadingDigit(2500)).toBe(2);
      expect(sensor.extractLeadingDigit('950.40')).toBe(9);
      expect(sensor.extractLeadingDigit('0.05')).toBe(5);
      expect(sensor.extractLeadingDigit(-150)).toBe(1);
      expect(sensor.extractLeadingDigit(0)).toBeNull();
      expect(sensor.extractLeadingDigit(null)).toBeNull();
    });
  });

  describe('evaluateBenfordDistribution', () => {
    it('flags insufficient data when fewer than 30 samples are provided', () => {
      const res = sensor.evaluateBenfordDistribution({ numbers: [100, 200, 300] });
      expect(res.isReliable).toBe(false);
      expect(res.verdict).toBe('INSUFFICIENT_DATA');
    });

    it('passes compliant dataset that closely matches Benford distribution', () => {
      // Natural dataset heavily weighted towards 1, 2, 3, spread over three orders of magnitude (Benford needs that)
      const base = [];
      for (let i = 0; i < 30; i++) base.push(100 + i);
      for (let i = 0; i < 18; i++) base.push(200 + i);
      for (let i = 0; i < 13; i++) base.push(300 + i);
      for (let i = 0; i < 10; i++) base.push(400 + i);
      for (let i = 0; i < 8; i++) base.push(500 + i);
      for (let i = 0; i < 7; i++) base.push(600 + i);
      for (let i = 0; i < 6; i++) base.push(700 + i);
      for (let i = 0; i < 5; i++) base.push(800 + i);
      for (let i = 0; i < 5; i++) base.push(900 + i);

      const sample = base.map((v, i) => v * 10 ** (i % 3));
      const res = sensor.evaluateBenfordDistribution({ numbers: sample });
      expect(res.isReliable).toBe(true);
      expect(res.isSuspicious).toBe(false);
      expect(res.severity).toBe('NORMAL');
      expect(res.verdict).toBe('BENFORD_COMPLIANT');
    });

    it('detects fabricated distribution (e.g. uniform digits 9)', () => {
      // Synthetic numbers where 90% start with digit 9
      const fabricated = [];
      for (let i = 0; i < 90; i++) fabricated.push((9500 + i) * 10 ** (i % 3));
      for (let i = 0; i < 10; i++) fabricated.push(100 + i);

      const res = sensor.evaluateBenfordDistribution({ numbers: fabricated });
      expect(res.isReliable).toBe(true);
      expect(res.isSuspicious).toBe(true);
      expect(res.severity).toBe('HIGH');
      expect(res.chiSquare).toBeGreaterThan(20.09);
      expect(res.verdict).toBe('BENFORD_ANOMALY_DETECTED');
    });
  });

  describe('evaluateShiftTheftRisk', () => {
    it('flags excessive no-sale drawer openings', () => {
      db.prepare("INSERT INTO shifts (id, status, opened_by_name) VALUES (1, 'open', 'أحمد')").run();

      // 20 sales
      for (let i = 0; i < 20; i++) {
        db.prepare('INSERT INTO sales (shift_id, total_amount) VALUES (1, 150)').run();
      }

      // 6 manual drawer opens without sale (6 / 20 = 30% >> 5%)
      for (let i = 0; i < 6; i++) {
        db.prepare("INSERT INTO cashier_audit_logs (shift_id, action_type) VALUES (1, 'drawer_open')").run();
      }

      const res = sensor.evaluateShiftTheftRisk({ shiftId: 1 });
      expect(res.isReliable).toBe(true);
      expect(res.totalSales).toBe(20);
      expect(res.manualDrawerOpens).toBe(6);
      expect(res.drawerRatioPercent).toBe(30);
      expect(res.riskScore).toBeGreaterThanOrEqual(40);
      expect(res.alerts.some((a) => a.type === 'DRAWER_NO_SALE_EXCESSIVE')).toBe(true);
    });

    it('returns low risk when shift operations are normal', () => {
      db.prepare("INSERT INTO shifts (id, status, opened_by_name) VALUES (2, 'open', 'سارة')").run();
      for (let i = 0; i < 50; i++) {
        db.prepare('INSERT INTO sales (shift_id, total_amount) VALUES (2, 200)').run();
      }
      // only 1 manual open (1/50 = 2% < 5%)
      db.prepare("INSERT INTO cashier_audit_logs (shift_id, action_type) VALUES (2, 'drawer_open')").run();

      const res = sensor.evaluateShiftTheftRisk({ shiftId: 2 });
      expect(res.isReliable).toBe(true);
      expect(res.riskScore).toBe(0);
      expect(res.riskLevel).toBe('LOW');
      expect(res.alerts.length).toBe(0);
    });
  });
});
