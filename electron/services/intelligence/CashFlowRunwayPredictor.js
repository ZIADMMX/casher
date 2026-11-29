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
const { localIso, parseLocalIso } = require('../../utils/localDate');

const DAY_MS = 86400000;
const egp = (n) => Math.round(n).toLocaleString('en-US');
// Whole days from today to a "YYYY-MM-DD..." date (negative = overdue); null when there is no usable date.
function daysUntil(dateText) {
  if (!dateText) return null;
  const d = parseLocalIso(String(dateText).slice(0, 10));
  if (Number.isNaN(d.getTime())) return null;
  return Math.round((d.getTime() - parseLocalIso(localIso()).getTime()) / DAY_MS);
}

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

  // Unpaid supplier invoices with the supplier's name and days left to the due date.
  _payables(db) {
    let names = new Map();
    try { names = new Map(db.prepare('SELECT id, name FROM suppliers').all().map((r) => [r.id, r.name])); } catch {}
    try {
      return db.prepare(
        `SELECT id, supplier_id, invoice_number, remaining_amount, due_date FROM purchases
         WHERE remaining_amount > 0 AND payment_status != 'paid'`
      ).all().map((p) => ({
        id: p.id,
        name: names.get(p.supplier_id) || 'مورد',
        invoice: p.invoice_number || null,
        amount: Number(p.remaining_amount || 0),
        dueDate: p.due_date ? String(p.due_date).slice(0, 10) : null,
        daysLeft: daysUntil(p.due_date),
      }));
    } catch {
      return [];
    }
  }

  // Customers who owe the shop (credit sales - payments - returns), with the due date of the oldest unpaid credit sale (FIFO).
  _receivables(db) {
    try {
      const owing = db.prepare(
        `SELECT c.id, c.name,
           ROUND(COALESCE((SELECT SUM(total_amount) FROM sales WHERE customer_id = c.id AND payment_method = 'credit'), 0)
           - COALESCE((SELECT SUM(amount) FROM customer_payments WHERE customer_id = c.id), 0)
           - COALESCE((SELECT SUM(r.refund_amount) FROM returns r JOIN sales s ON s.id = r.sale_id
                       WHERE s.customer_id = c.id AND s.payment_method = 'credit' AND r.exchange_variant_id IS NULL), 0), 2) AS balance
         FROM customers c WHERE c.is_active = 1`
      ).all().filter((c) => c.balance > 0);
      const salesOf = db.prepare("SELECT total_amount, due_date FROM sales WHERE customer_id = ? AND payment_method = 'credit' ORDER BY id");
      return owing.map((c) => {
        const sales = salesOf.all(c.id);
        let paid = sales.reduce((a, x) => a + x.total_amount, 0) - c.balance; // payments are taken against the oldest sales first
        let dueDate = null;
        for (const sale of sales) {
          if (paid >= sale.total_amount) { paid -= sale.total_amount; continue; }
          paid = 0;
          if (sale.due_date && (!dueDate || String(sale.due_date) < dueDate)) dueDate = String(sale.due_date).slice(0, 10);
        }
        return { id: c.id, name: c.name, amount: c.balance, dueDate, daysLeft: daysUntil(dueDate) };
      });
    } catch {
      return [];
    }
  }

  /**
   * What falls due within the next N days (overdue included), on both sides of the till:
   * supplier invoices the shop must pay, and customer debts it should collect.
   */
  dueSoon({ days = 3 } = {}) {
    return this.breaker.executeSync(
      () => {
        const db = this._getDb();
        if (!db) return { payables: [], receivables: [] };
        const soon = (x) => x.daysLeft !== null && x.daysLeft <= days;
        const byDate = (a, b) => a.daysLeft - b.daysLeft;
        return {
          payables: this._payables(db).filter(soon).sort(byDate),
          receivables: this._receivables(db).filter(soon).sort(byDate),
        };
      },
      { payables: [], receivables: [] }
    );
  }

  // Concrete steps to improve the till, from the forecast numbers. Most urgent first.
  _recommendations({ status, deficitAmount, deficitDate, netDailyFlow, dailyRevenue, dailyExpenses, payables, receivables }) {
    const out = [];
    const atRisk = status === 'DEFICIT_NOW' || status === 'CRITICAL' || status === 'WARNING';
    const overdueIn = receivables.filter((r) => r.daysLeft !== null && r.daysLeft < 0).sort((a, b) => b.amount - a.amount);
    const owedTotal = receivables.reduce((a, r) => a + r.amount, 0);

    if (overdueIn.length > 0) {
      const total = overdueIn.reduce((a, r) => a + r.amount, 0);
      out.push(`حصّل المديونيات المتأخرة: ${overdueIn.length} عميل بإجمالي ${egp(total)} ج.م، وأكبرهم ${overdueIn[0].name} (${egp(overdueIn[0].amount)} ج.م).`);
    } else if (atRisk && owedTotal > 0) {
      out.push(`عندك ${egp(owedTotal)} ج.م ديون عملاء: ابدأ بتحصيلها قبل موعد العجز.`);
    }

    if (atRisk && deficitAmount > 0) {
      // The invoices due before the shortfall date, biggest first: renegotiating the first few can close the gap.
      const before = payables.filter((p) => p.daysLeft !== null && (!deficitDate || p.dueDate <= deficitDate)).sort((a, b) => b.amount - a.amount);
      let covered = 0;
      const picks = [];
      for (const p of before) { if (covered >= deficitAmount) break; picks.push(p); covered += p.amount; }
      if (picks.length > 0) {
        out.push(`اتفق مع ${picks.map((p) => p.name).join(' و')} على تأجيل أو تقسيط ${egp(covered)} ج.م لتغطية العجز المتوقع (${egp(deficitAmount)} ج.م).`);
      } else {
        out.push(`العجز المتوقع ${egp(deficitAmount)} ج.م: جهّز تمويلًا أو أجّل مشتريات غير ضرورية قبل ${deficitDate}.`);
      }
    }

    if (dailyRevenue > 0 && dailyExpenses / dailyRevenue > 0.3) {
      out.push(`المصروفات اليومية تمثل ${Math.round((dailyExpenses / dailyRevenue) * 100)}% من الإيراد: راجع بنود مصروفات الدرج.`);
    }
    if (netDailyFlow <= 0) out.push('التدفق اليومي الصافي صفر أو سالب: الصرف أكبر من المبيعات، ولن تتحسن الخزنة بدون رفع الإيراد أو خفض المصروفات.');
    return out;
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

        const recommendations = this._recommendations({
          status, deficitAmount, deficitDate, netDailyFlow, dailyRevenue, dailyExpenses,
          payables: this._payables(db),
          receivables: this._receivables(db),
        });

        return {
          isReliable: true,
          status,
          severity,
          recommendations,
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
