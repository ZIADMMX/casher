'use strict';

/**
 * FraudAndTheftSensor
 * -------------------
 * Real-time forensic and internal fraud detection engine.
 *
 * Implements:
 * 1. Benford's Law (Chi-Square Goodness-of-Fit) for forensic audit of financial ledger
 *    entries (detects synthetic or fabricated numbers).
 * 2. Shift Cashier Theft & Anomaly Sensor (No-Sale Drawer Opens, abnormal void ratios,
 *    and unrecorded cash risk).
 *
 * Guaranteed Safe Execution: Zero uncaught exceptions, pure deterministic math.
 */

const CircuitBreaker = require('./domain/CircuitBreaker');

const MIN_BENFORD_ORDERS = 2; // amounts must span at least 100x (p5 to p95) for the test to mean anything

// Theoretical Benford's Law distribution for leading digits 1..9
const BENFORD_THEORETICAL = {
  1: Math.log10(1 + 1 / 1), // ~0.3010 (30.1%)
  2: Math.log10(1 + 1 / 2), // ~0.1761 (17.6%)
  3: Math.log10(1 + 1 / 3), // ~0.1249 (12.5%)
  4: Math.log10(1 + 1 / 4), // ~0.0969 (9.7%)
  5: Math.log10(1 + 1 / 5), // ~0.0792 (7.9%)
  6: Math.log10(1 + 1 / 6), // ~0.0669 (6.7%)
  7: Math.log10(1 + 1 / 7), // ~0.0580 (5.8%)
  8: Math.log10(1 + 1 / 8), // ~0.0512 (5.1%)
  9: Math.log10(1 + 1 / 9), // ~0.0458 (4.6%)
};

// Chi-Square Critical Values for df = 8 (9 digits - 1 constraint)
const CHI_SQUARE_CRITICAL_P05 = 15.51; // 95% Confidence threshold
const CHI_SQUARE_CRITICAL_P01 = 20.09; // 99% Confidence threshold

class FraudAndTheftSensor {
  /**
   * @param {Object} [options]
   * @param {Object} [options.db] SQLite database instance (defaults to connection pool)
   */
  constructor({ db = null } = {}) {
    this._injectedDb = db;
    this.breaker = new CircuitBreaker({ failureThreshold: 3, resetTimeoutMs: 15000 });
  }

  _getDb() {
    if (this._injectedDb) return this._injectedDb;
    try {
      const { db } = require('../../database/db');
      return db;
    } catch {
      return null;
    }
  }

  /**
   * Extract the first non-zero leading digit from a positive number.
   * e.g., 2500 -> 2, 0.05 -> 5, 94.1 -> 9.
   *
   * @param {number|string} val
   * @returns {number|null} 1..9 or null if invalid/zero
   */
  extractLeadingDigit(val) {
    if (val === null || val === undefined) return null;
    const str = String(val).trim().replace(/^[+-]/, '');
    for (let i = 0; i < str.length; i++) {
      const ch = str[i];
      if (ch >= '1' && ch <= '9') {
        return Number(ch);
      }
    }
    return null;
  }

  /**
   * Evaluates a dataset of numbers against Benford's Law distribution using Chi-Square test.
   *
   * @param {Object} params
   * @param {Array<number>} [params.numbers] Explicit list of financial numbers
   * @param {string} [params.sourceTable] Table to query ('sales' or 'purchases'), defaults to 'sales'
   * @param {number} [params.sampleLimit] Maximum records to audit (defaults to 500)
   * @returns {Object} Forensic audit report
   */
  evaluateBenfordDistribution({ numbers = null, sourceTable = 'sales', sampleLimit = 500 } = {}) {
    return this.breaker.executeSync(
      () => {
        let values = [];

        if (Array.isArray(numbers) && numbers.length > 0) {
          values = numbers;
        } else {
          const db = this._getDb();
          if (db) {
            const safeTable = sourceTable === 'purchases' ? 'purchases' : 'sales';
            const rows = db
              .prepare(
                `SELECT total_amount FROM ${safeTable} WHERE total_amount > 0 ORDER BY id DESC LIMIT ?`
              )
              .all(sampleLimit);
            values = rows.map((r) => r.total_amount);
          }
        }

        // Tally observed digits 1..9
        const observedCounts = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, 7: 0, 8: 0, 9: 0 };
        let validSampleCount = 0;

        for (const num of values) {
          const digit = this.extractLeadingDigit(num);
          if (digit !== null) {
            observedCounts[digit]++;
            validSampleCount++;
          }
        }

        // Cold-start guard: Chi-square needs at least 30 observations to be statistically sound
        if (validSampleCount < 30) {
          return {
            isReliable: false,
            sampleSize: validSampleCount,
            verdict: 'INSUFFICIENT_DATA',
            message: 'البيانات غير كافية للتحليل الجنائي (يلزم 30 عملية مالية على الأقل).',
            chiSquare: 0,
            digitDistribution: null,
          };
        }

        // Benford only holds when the amounts span several orders of magnitude. A shop where everything costs 10-60
        // starts nearly every invoice with 1-6 and would be accused of fraud, so check the spread first (5th-95th percentile, in powers of 10).
        const logs = values.filter((v) => Number(v) > 0).map((v) => Math.log10(Number(v))).sort((a, b) => a - b);
        const spreadOrders = logs[Math.floor(logs.length * 0.95)] - logs[Math.floor(logs.length * 0.05)];
        if (spreadOrders < MIN_BENFORD_ORDERS) {
          return {
            isReliable: false,
            sampleSize: validSampleCount,
            verdict: 'NOT_APPLICABLE',
            spreadOrders: Number(spreadOrders.toFixed(2)),
            message: 'مبالغ فواتيرك متقاربة (أسعار ثابتة تقريبًا)، فاختبار بنفورد مش مناسب لها ومش هيدّي نتيجة موثوقة.',
            chiSquare: 0,
            digitDistribution: null,
          };
        }

        // Calculate Chi-Square: sum((O_d - E_d)^2 / E_d)
        let chiSquare = 0;
        const digitDistribution = {};

        for (let d = 1; d <= 9; d++) {
          const observed = observedCounts[d];
          const expected = validSampleCount * BENFORD_THEORETICAL[d];
          const diff = observed - expected;
          const component = (diff * diff) / expected;
          chiSquare += component;

          digitDistribution[d] = {
            observedCount: observed,
            observedPercent: Number(((observed / validSampleCount) * 100).toFixed(1)),
            expectedPercent: Number((BENFORD_THEORETICAL[d] * 100).toFixed(1)),
          };
        }

        chiSquare = Number(chiSquare.toFixed(2));

        let isSuspicious = false;
        let severity = 'NORMAL';
        let confidenceLevel = 0;
        let message = 'القيود المالية تتطابق مع التوزيع الطبيعي وفق قانون بنفورد (لا توجد مؤشرات تلاعب).';

        if (chiSquare > CHI_SQUARE_CRITICAL_P01) {
          isSuspicious = true;
          severity = 'HIGH';
          confidenceLevel = 99;
          message = `شبهة تلاعب مالي أو فواتير مصطنعة (قيمة كاي تربيع ${chiSquare} تتجاوز الحد الحرج 20.09 بموثوقية 99%).`;
        } else if (chiSquare > CHI_SQUARE_CRITICAL_P05) {
          isSuspicious = true;
          severity = 'MEDIUM';
          confidenceLevel = 95;
          message = `انحراف إحصائي غير مألوف في المبالغ المالية (قيمة كاي تربيع ${chiSquare} تتجاوز 15.51).`;
        }

        return {
          isReliable: true,
          sampleSize: validSampleCount,
          chiSquare,
          criticalThreshold95: CHI_SQUARE_CRITICAL_P05,
          criticalThreshold99: CHI_SQUARE_CRITICAL_P01,
          isSuspicious,
          severity,
          confidenceLevel,
          verdict: isSuspicious ? 'BENFORD_ANOMALY_DETECTED' : 'BENFORD_COMPLIANT',
          message,
          digitDistribution,
        };
      },
      // Safe fallback on error
      {
        isReliable: false,
        sampleSize: 0,
        verdict: 'EVALUATION_ERROR',
        message: 'تعذر إجراء الفحص الإحصائي في الوقت الحالي.',
      }
    );
  }

  /**
   * Analyzes operational shift metrics to detect potential cashier theft patterns:
   * - No-sale cash drawer openings.
   * - High void/cancellation frequency.
   * - Excessive discounts.
   * - Cash variances.
   *
   * @param {Object} params
   * @param {number} [params.shiftId] Specific shift ID to inspect (or null for latest open shift)
   * @returns {Object} Cashier theft risk report
   */
  evaluateShiftTheftRisk({ shiftId = null } = {}) {
    return this.breaker.executeSync(
      () => {
        const db = this._getDb();
        if (!db) {
          return { isReliable: false, riskScore: 0, alerts: [] };
        }

        let targetShift = null;
        if (shiftId) {
          targetShift = db.prepare('SELECT * FROM shifts WHERE id = ?').get(shiftId);
        } else {
          targetShift = db
            .prepare("SELECT * FROM shifts WHERE status = 'open' ORDER BY id DESC LIMIT 1")
            .get();
          if (!targetShift) {
            targetShift = db.prepare('SELECT * FROM shifts ORDER BY id DESC LIMIT 1').get();
          }
        }

        if (!targetShift) {
          return {
            isReliable: false,
            riskScore: 0,
            status: 'NO_SHIFT_FOUND',
            message: 'لا توجد وردية مسجلة للتحليل.',
            alerts: [],
          };
        }

        const sid = targetShift.id;

        // 1. Count completed sales for the shift
        const salesCountRow = db
          .prepare('SELECT COUNT(*) as cnt FROM sales WHERE shift_id = ?')
          .get(sid);
        const totalSales = salesCountRow?.cnt || 0;

        // 2. Count manual no-sale drawer openings from audit logs or telemetry
        let manualDrawerOpens = 0;
        try {
          const auditOpens = db
            .prepare(
              "SELECT COUNT(*) as cnt FROM cashier_audit_logs WHERE shift_id = ? AND action_type IN ('drawer_open', 'drawer:open_manual', 'no_sale')"
            )
            .get(sid);
          manualDrawerOpens += auditOpens?.cnt || 0;
        } catch {}

        try {
          const telemetryOpens = db
            .prepare(
              "SELECT COUNT(*) as cnt FROM admin_telemetry_events WHERE action_type IN ('drawer:open_manual', 'drawer:no_sale') AND timestamp >= ?"
            )
            .get(targetShift.start_time || 0);
          manualDrawerOpens = Math.max(manualDrawerOpens, telemetryOpens?.cnt || 0);
        } catch {}

        // 3. Count returns / voids associated with the shift
        let voidOrReturnCount = 0;
        try {
          const returnsRow = db
            .prepare('SELECT COUNT(*) as cnt FROM returns WHERE shift_id = ?')
            .get(sid);
          voidOrReturnCount = returnsRow?.cnt || 0;
        } catch {}

        // 4. Excessive discounts (> 25% of sale)
        let highDiscountCount = 0;
        try {
          const discRow = db
            .prepare(
              'SELECT COUNT(*) as cnt FROM sales WHERE shift_id = ? AND discount > 0 AND (discount / (total_amount + discount)) > 0.25'
            )
            .get(sid);
          highDiscountCount = discRow?.cnt || 0;
        } catch {}

        // 5. Cash difference (if shift closed)
        const cashDiff = Math.abs(Number(targetShift.cash_difference || 0));

        // Evaluate risk signals
        const alerts = [];
        let riskScore = 0;

        // Metric A: No-Sale Drawer Ratio
        const drawerRatio = totalSales > 0 ? manualDrawerOpens / totalSales : 0;
        const drawerRatioPercent = Number((drawerRatio * 100).toFixed(1));

        if (manualDrawerOpens >= 3 && drawerRatio > 0.15) {
          // Critical: > 15% manual drawer opens
          riskScore += 45;
          alerts.push({
            type: 'DRAWER_NO_SALE_EXCESSIVE',
            severity: 'CRITICAL',
            title: 'فتح متكرر لدرج النقدية بدون تسجيل بيع',
            description: `تم فتح الدرج يدوياً ${manualDrawerOpens} مرة مقارنة بـ ${totalSales} عملية بيع (نسبة ${drawerRatioPercent}%، الحد الآمن 5%).`,
          });
        } else if (manualDrawerOpens >= 2 && drawerRatio > 0.05) {
          // Warning: 5% - 15%
          riskScore += 20;
          alerts.push({
            type: 'DRAWER_NO_SALE_WARNING',
            severity: 'WARNING',
            title: 'ملاحظة فتح الدرج اليدوي',
            description: `نسبة فتح الدرج اليدوي بلغت ${drawerRatioPercent}% من إجمالي المبيعات.`,
          });
        }

        // Metric B: Void / Returns Ratio
        const returnRatio = totalSales > 0 ? voidOrReturnCount / totalSales : 0;
        if (voidOrReturnCount >= 2 && returnRatio > 0.10) {
          riskScore += 30;
          alerts.push({
            type: 'HIGH_RETURN_RATIO',
            severity: 'WARNING',
            title: 'ارتفاع نسبة المرتجعات أو الفواتير الملغاة',
            description: `تم تسجيل ${voidOrReturnCount} مرتجع بنسبة ${Number((returnRatio * 100).toFixed(1))}% من مبيعات الوردية.`,
          });
        }

        // Metric C: Suspicious Discount Volume
        if (highDiscountCount >= 3) {
          riskScore += 25;
          alerts.push({
            type: 'EXCESSIVE_DISCOUNTS',
            severity: 'WARNING',
            title: 'تطبيق خصومات استثنائية متعددة',
            description: `تم تطبيق خصومات تفوق 25% على ${highDiscountCount} فواتير بيع خلال الوردية.`,
          });
        }

        // Metric D: Cash Shortage
        if (cashDiff > 100) {
          riskScore += 30;
          alerts.push({
            type: 'CASH_SHORTAGE',
            severity: 'CRITICAL',
            title: 'عجز نقدي في الدرج',
            description: `يوجد فارق نقدي غير مطابق بمقدار ${cashDiff.toLocaleString()} ج.م عند تسوية الدرج.`,
          });
        }

        riskScore = Math.min(100, Math.max(0, riskScore));

        return {
          isReliable: totalSales >= 5 || manualDrawerOpens > 0,
          shiftId: sid,
          openedByName: targetShift.opened_by_name || 'غير معروف',
          totalSales,
          manualDrawerOpens,
          drawerRatioPercent,
          voidOrReturnCount,
          highDiscountCount,
          cashDiff,
          riskScore,
          riskLevel: riskScore >= 60 ? 'HIGH' : riskScore >= 30 ? 'MEDIUM' : 'LOW',
          alerts,
        };
      },
      // Safe fallback
      {
        isReliable: false,
        shiftId: null,
        riskScore: 0,
        riskLevel: 'LOW',
        alerts: [],
      }
    );
  }
}

module.exports = FraudAndTheftSensor;
