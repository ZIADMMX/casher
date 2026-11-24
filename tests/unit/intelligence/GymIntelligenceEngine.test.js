'use strict';

const Database = require('better-sqlite3');
const GymIntelligenceEngine = require('../../../electron/services/intelligence/GymIntelligenceEngine');

describe('GymIntelligenceEngine', () => {
  let db;
  let engine;

  beforeEach(() => {
    db = new Database(':memory:');
    db.exec(`
      CREATE TABLE customer_subscriptions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        customer_id INTEGER NOT NULL,
        start_date TEXT,
        end_date TEXT,
        status TEXT DEFAULT 'active',
        created_at TEXT DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE gym_checkins (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        customer_id INTEGER NOT NULL,
        result TEXT DEFAULT 'granted',
        created_at TEXT DEFAULT CURRENT_TIMESTAMP
      );
    `);

    engine = new GymIntelligenceEngine({ db });
  });

  afterEach(() => {
    db.close();
  });

  describe('Gym Churn Predictor', () => {
    it('returns cold-start safety when subscription is under 10 days old', () => {
      const now = new Date();
      const startDate = new Date(now.getTime() - 4 * 86400000).toISOString(); // 4 days old
      const endDate = new Date(now.getTime() + 26 * 86400000).toISOString();

      db.prepare(`
        INSERT INTO customer_subscriptions (customer_id, start_date, end_date, status)
        VALUES (1, ?, ?, 'active')
      `).run(startDate, endDate);

      const result = engine.evaluateMemberChurnRisk({ customerId: 1 });
      expect(result.isReliable).toBe(false);
      expect(result.status).toBe('NEW_SUBSCRIPTION');
    });

    it('flags member as COMMITTED when check-ins remain steady', () => {
      const now = new Date();
      // Subscription started 40 days ago, ends in 50 days
      const startDate = new Date(now.getTime() - 40 * 86400000).toISOString();
      const endDate = new Date(now.getTime() + 50 * 86400000).toISOString();

      db.prepare(`
        INSERT INTO customer_subscriptions (customer_id, start_date, end_date, status)
        VALUES (2, ?, ?, 'active')
      `).run(startDate, endDate);

      // Add baseline checkins (days 40 to 15 ago)
      for (let d = 38; d >= 15; d -= 2) {
        const checkinDate = new Date(now.getTime() - d * 86400000).toISOString();
        db.prepare("INSERT INTO gym_checkins (customer_id, result, created_at) VALUES (2, 'granted', ?)").run(checkinDate);
      }
      // Add recent checkins (last 14 days)
      for (let d = 12; d >= 1; d -= 2) {
        const checkinDate = new Date(now.getTime() - d * 86400000).toISOString();
        db.prepare("INSERT INTO gym_checkins (customer_id, result, created_at) VALUES (2, 'granted', ?)").run(checkinDate);
      }

      const result = engine.evaluateMemberChurnRisk({ customerId: 2 });
      expect(result.isReliable).toBe(true);
      expect(result.riskStatus).toBe('COMMITTED');
      expect(result.severity).toBe('NORMAL');
      expect(result.churnRiskPercent).toBeLessThanOrEqual(20);
    });

    it('flags sharp cooling when attendance drops from 4/week to 1/week over last 14 days', () => {
      const now = new Date();
      const startDate = new Date(now.getTime() - 40 * 86400000).toISOString();
      const endDate = new Date(now.getTime() + 50 * 86400000).toISOString();

      db.prepare(`
        INSERT INTO customer_subscriptions (customer_id, start_date, end_date, status)
        VALUES (3, ?, ?, 'active')
      `).run(startDate, endDate);

      // Baseline: 16 visits in first 4 weeks (4 visits / week)
      for (let i = 0; i < 16; i++) {
        const checkinDate = new Date(now.getTime() - (38 - i * 1.5) * 86400000).toISOString();
        db.prepare("INSERT INTO gym_checkins (customer_id, result, created_at) VALUES (3, 'granted', ?)").run(checkinDate);
      }

      // Recent: only 1 visit in last 14 days
      const recentDate = new Date(now.getTime() - 5 * 86400000).toISOString();
      db.prepare("INSERT INTO gym_checkins (customer_id, result, created_at) VALUES (3, 'granted', ?)").run(recentDate);

      const result = engine.evaluateMemberChurnRisk({ customerId: 3 });
      expect(result.isReliable).toBe(true);
      expect(result.riskStatus).toBe('AT_RISK');
      expect(result.severity).toBe('WARNING');
      expect(result.churnRiskPercent).toBe(75);
    });

    it('flags CRITICAL_DROP when member has not visited in 14+ days', () => {
      const now = new Date();
      const startDate = new Date(now.getTime() - 45 * 86400000).toISOString();
      const endDate = new Date(now.getTime() + 45 * 86400000).toISOString();

      db.prepare(`
        INSERT INTO customer_subscriptions (customer_id, start_date, end_date, status)
        VALUES (4, ?, ?, 'active')
      `).run(startDate, endDate);

      // Check-ins occurred only in the first 2 weeks, last visit was 20 days ago
      for (let d = 40; d >= 20; d -= 3) {
        const checkinDate = new Date(now.getTime() - d * 86400000).toISOString();
        db.prepare("INSERT INTO gym_checkins (customer_id, result, created_at) VALUES (4, 'granted', ?)").run(checkinDate);
      }

      const result = engine.evaluateMemberChurnRisk({ customerId: 4 });
      expect(result.isReliable).toBe(true);
      expect(result.riskStatus).toBe('CRITICAL_DROP');
      expect(result.severity).toBe('CRITICAL');
      expect(result.churnRiskPercent).toBe(90);
    });

    it('returns safe fallback when database query fails or customer has no subscription', () => {
      const result = engine.evaluateMemberChurnRisk({ customerId: 9999 });
      expect(result.isReliable).toBe(false);
      expect(result.status).toBe('NO_ACTIVE_SUBSCRIPTION');
    });
  });

  describe('Peak-Hour Density Forecaster', () => {
    it('statistically identifies peak hours and quiet hours', () => {
      const insertHour = (hour, count) => {
        const hourStr = String(hour).padStart(2, '0');
        for (let i = 0; i < count; i++) {
          db.prepare(`
            INSERT INTO gym_checkins (customer_id, result, created_at)
            VALUES (1, 'granted', '2026-11-20 ' || ? || ':15:00')
          `).run(hourStr);
        }
      };

      // 18:00 (6 PM) and 19:00 (7 PM) have 20 checkins (Peak)
      insertHour(18, 20);
      insertHour(19, 20);
      // 14:00 (2 PM) has 8 checkins (Normal)
      insertHour(14, 8);
      // 06:00 (6 AM) has 2 checkins (Quiet)
      insertHour(6, 2);

      const result = engine.evaluatePeakHours({ lookbackDays: 30 });
      expect(result.isReliable).toBe(true);
      expect(result.peakHours).toContain(18);
      expect(result.peakHours).toContain(19);
      expect(result.quietHours).toContain(6);
      expect(result.hourlyDistribution[18].category).toBe('PEAK');
      expect(result.hourlyDistribution[6].category).toBe('QUIET');
    });

    it('handles empty database gracefully without throwing', () => {
      const emptyEngine = new GymIntelligenceEngine({ db });
      db.prepare('DELETE FROM gym_checkins').run();
      const result = emptyEngine.evaluatePeakHours();
      expect(result.isReliable).toBe(false);
      expect(result.hourlyDistribution).toEqual({});
    });
  });
});
