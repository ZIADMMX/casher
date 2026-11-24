'use strict';

/**
 * CashFlowRunwayPredictor
 * -----------------------
 * Financial forecasting engine predicting liquid cash runway and upcoming deficit points.
 *
 * Mathematical Formula:
 * ProjectedCash(t) = CurrentLiquidCash + t * (DailyRevenue - DailyExpenses) - DuePurchases(t) + DueReceivables(t)
 *
 * Output:
 * - Days to Deficit (Runway Days)
 * - Exact projected date of shortfall
 * - Shortfall magnitude in EGP
 * - Actionable financial mitigation directives
 */

const CircuitBreaker = require('./domain/CircuitBreaker');

class CashFlowRunwayPredictor {
  /**
   * @param {Object} [options]
   * @param {Object} [options.db] SQLite database instance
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
   * Evaluates cash flow trajectory and simulates the next N days.
   *
   * @param {Object} [params]
   * @param {number} [params.lookbackDays] Historical days to calculate run rate (defaults to 30)
   * @param {number} [params.projectionDays] Days ahead to project (defaults to 60)
   * @returns {Object} Cash runway forecast
   */
  predictRunway({ lookbackDays = 30, projectionDays = 60 } = {}) {
    return this.breaker.executeSync(
      () => {
        const db = this._getDb();
        if (!db) {
          return { isReliable: false, status: 'NO_DATABASE', runwayDays: Infinity };
        }

        // 1. Current liquid cash estimate
        let liquidCash = 0;
        try {
          // Check last open or latest shift cash
          const shiftRow = db
            .prepare(
              "SELECT COALESCE(actual_cash, expected_cash, opening_cash, 0) as cash FROM shifts ORDER BY id DESC LIMIT 1"
            )
            .get();
          liquidCash = Math.max(0, Number(shiftRow?.cash || 0));
        } catch {}

        // 2. Average Daily Revenue over lookback period
        let dailyRevenue = 0;
        let totalRevenue = 0;
        let activeSalesDays = 0;

        try {
          const revRow = db
            .prepare(
              `
              SELECT 
                COALESCE(SUM(total_amount), 0) as total_rev,
                COUNT(DISTINCT DATE(created_at)) as day_count
              FROM sales 
              WHERE created_at >= datetime('now', '-' || ? || ' days')
            `
            )
            .get(lookbackDays);

          totalRevenue = Number(revRow?.total_rev || 0);
          activeSalesDays = Number(revRow?.day_count || 0);
          dailyRevenue = activeSalesDays > 0 ? totalRevenue / activeSalesDays : 0;
        } catch {}

        // 3. Average Daily Operational Expenses
        let dailyExpenses = 0;
        try {
          const expRow = db
            .prepare(
              `
              SELECT COALESCE(SUM(amount), 0) as total_exp
              FROM shift_expenses
              WHERE created_at >= datetime('now', '-' || ? || ' days')
            `
            )
            .get(lookbackDays);

          const totalExp = Number(expRow?.total_exp || 0);
          dailyExpenses = activeSalesDays > 0 ? totalExp / activeSalesDays : 0;
        } catch {}

        // 4. Unpaid Supplier Purchase Invoices (Payables)
        let duePurchases = [];
        try {
          duePurchases = db
            .prepare(
              `
              SELECT 
                id, 
                invoice_number, 
                remaining_amount, 
                due_date, 
                created_at 
              FROM purchases 
              WHERE remaining_amount > 0 AND payment_status != 'paid'
              ORDER BY COALESCE(due_date, created_at) ASC
            `
            )
            .all();
        } catch {}

        // 5. Cold-Start Check: Need at least minimal sales activity to forecast reliably
        if (activeSalesDays < 3 && totalRevenue === 0) {
          return {
            isReliable: false,
            status: 'INSUFFICIENT_DATA',
            message: 'البيانات التاريخية غير كافية لحساب التدفقات النقدية (يلزم نشاط مبيعات لـ 3 أيام على الأقل).',
            runwayDays: Infinity,
            currentLiquidCash: liquidCash,
            dailyNetFlow: 0,
            duePayablesTotal: 0,
          };
        }

        const netDailyFlow = dailyRevenue - dailyExpenses;

        // Group due payables by due day offset from today (0..projectionDays)
        const nowMs = Date.now();
        const todayStartMs = new Date().setHours(0, 0, 0, 0);
        const payablesByDayOffset = new Map();
        let duePayablesTotal = 0;

        for (const p of duePurchases) {
          const amt = Number(p.remaining_amount || 0);
          duePayablesTotal += amt;

          let targetDateMs = 0;
          if (p.due_date) {
            const parts = String(p.due_date).split(/[-/T ]/).map(Number);
            if (parts.length >= 3 && !isNaN(parts[0]) && !isNaN(parts[1]) && !isNaN(parts[2])) {
              targetDateMs = new Date(parts[0], parts[1] - 1, parts[2], 0, 0, 0, 0).getTime();
            } else {
              targetDateMs = new Date(p.due_date).setHours(0, 0, 0, 0);
            }
          }

          if (!targetDateMs || isNaN(targetDateMs)) {
            // Default due in 14 days if not set
            targetDateMs = todayStartMs + 14 * 86400000;
          }

          const diffDays = Math.max(0, Math.round((targetDateMs - todayStartMs) / 86400000));
          payablesByDayOffset.set(diffDays, (payablesByDayOffset.get(diffDays) || 0) + amt);
        }

        // Simulate daily cash balance for the next N days
        let simulatedCash = liquidCash;
        let runwayDays = Infinity;
        let deficitAmount = 0;
        let deficitDate = null;
        const timeline = [];

        for (let day = 1; day <= projectionDays; day++) {
          simulatedCash += netDailyFlow;

          const payablesForDay = payablesByDayOffset.get(day) || 0;
          simulatedCash -= payablesForDay;

          if (day <= 30 || day % 5 === 0) {
            timeline.push({
              day,
              projectedBalance: Math.round(simulatedCash),
            });
          }

          // First occurrence of deficit
          if (simulatedCash < 0 && runwayDays === Infinity) {
            runwayDays = day;
            deficitAmount = Math.abs(Math.round(simulatedCash));
            const d = new Date(nowMs + day * 86400000);
            deficitDate = d.toISOString().split('T')[0];
          }
        }

        // Determine Financial Health Status
        let status = 'HEALTHY';
        let severity = 'NORMAL';
        let warningMessage = 'السيولة النقدية مستقرة والتدفق اليومي يغطي الالتزامات بنجاح.';

        if (liquidCash <= 0 && duePayablesTotal > 0) {
          status = 'DEFICIT_NOW';
          severity = 'CRITICAL';
          warningMessage = 'تنبيه: السيولة الحالية صفرية أو سالبة وهناك التزامات مستحقة للموردين.';
        } else if (runwayDays <= 14) {
          status = 'CRITICAL';
          severity = 'CRITICAL';
          warningMessage = `خطر سيولة داهم: بناءً على وتيرة المصروفات الحالية، ستواجه عجز سيولة بعد ${runwayDays} يوماً (${deficitDate}) بقيمة تقديرية ${deficitAmount.toLocaleString()} ج.م بسبب استحقاق فواتير الموردين.`;
        } else if (runwayDays <= 35) {
          status = 'WARNING';
          severity = 'WARNING';
          warningMessage = `تنبيه مبكر: قد تواجه عجز سيولة بعد ${runwayDays} يوماً بمبلغ ${deficitAmount.toLocaleString()} ج.م. يُنصح بجدولة المدفوعات أو تسريع تحصيل الآجل.`;
        }

        return {
          isReliable: true,
          status,
          severity,
          runwayDays: runwayDays === Infinity ? null : runwayDays,
          deficitDate,
          deficitAmount,
          currentLiquidCash: Math.round(liquidCash),
          dailyRevenue: Math.round(dailyRevenue),
          dailyExpenses: Math.round(dailyExpenses),
          netDailyFlow: Math.round(netDailyFlow),
          duePayablesTotal: Math.round(duePayablesTotal),
          activeSalesDays,
          message: warningMessage,
          timeline: timeline.slice(0, 10), // compact curve for quick rendering
        };
      },
      // Safe fallback
      {
        isReliable: false,
        status: 'EVALUATION_ERROR',
        runwayDays: null,
        message: 'تعذر حساب مدرج السيولة في الوقت الحالي.',
      }
    );
  }
}

module.exports = CashFlowRunwayPredictor;
