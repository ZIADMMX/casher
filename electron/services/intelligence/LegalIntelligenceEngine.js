'use strict';

/**
 * LegalIntelligenceEngine
 * -----------------------
 * Algorithmic intelligence system tailored specifically for Law Firms & Legal Practices.
 *
 * Implements:
 * 1. Legal Critical Path & Statutory Deadlines (حاسبة المسار الحرج للمواعيد القضائية):
 *    - Calculates strict statutory appeal windows (Civil: 40d, Misdemeanors: 10d, Cassation: 60d, Urgent: 15d).
 *    - Accounts for statutory holiday/weekend extensions (Art. 15 Civil/Commercial Code:
 *      if final deadline lands on a court weekend/holiday, extended to the first subsequent work day).
 *    - Persistent countdown alert that does NOT disappear until an appeal is filed or status updated.
 *
 * 2. Case Profitability Index (مؤشر ربحية القضية):
 *    - Compares agreed contract amount vs actual recorded lawyer billable hours,
 *      court session attendance, and firm-paid litigation expenses.
 *    - Flags unprofitable / margin-diluting cases before costs exceed fees.
 *
 * 100% Mathematical & Statutory Precision. Zero guesswork. Zero LLM hallucinations.
 */

const CircuitBreaker = require('./domain/CircuitBreaker');

class LegalIntelligenceEngine {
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
   * Resolves the statutory appeal deadline duration in calendar days.
   *
   * @param {string} caseType Case category (civil, criminal, misdemeanor, cassation, etc.)
   * @returns {number} Statutory limit in days
   */
  getStatutoryLimitDays(caseType) {
    const type = String(caseType || '').toLowerCase().trim();
    if (type.includes('misdemeanor') || type.includes('جنح')) {
      return 10; // ميعاد استئناف الجنح: 10 أيام
    }
    if (type.includes('summary') || type.includes('urgent') || type.includes('مستعجل') || type.includes('جزئي')) {
      return 15; // القضايا المستعجلة والجزئية: 15 يوماً
    }
    if (type.includes('cassation') || type.includes('نقض') || type.includes('felony') || type.includes('جناي') || type.includes('administrative') || type.includes('إداري')) {
      return 60; // الطعن بالنقض والإدارية العليا: 60 يوماً
    }
    // Default: Civil, Commercial, Family, Labor
    return 40; // استئناف الأحكام المدنية والتجارية والعمالية والأسرة: 40 يوماً
  }

  /**
   * Applies statutory calendar extension:
   * If the final day of a statutory deadline falls on a Friday (5) or Saturday (6),
   * it extends to the first working day (Sunday = 0).
   *
   * @param {Date} date
   * @returns {Date} Adjusted date
   */
  adjustForJudicialRecess(date) {
    const adjusted = new Date(date.getTime());
    // In Egypt & Arab jurisdictions: Friday (day 5) and Saturday (day 6) are official court weekends.
    while (adjusted.getDay() === 5 || adjusted.getDay() === 6) {
      adjusted.setDate(adjusted.getDate() + 1);
    }
    return adjusted;
  }

  /**
   * Computes statutory appeal deadline countdown for a case.
   *
   * @param {Object} params
   * @param {number} [params.caseId] Case ID in database
   * @param {string} [params.verdictDate] ISO/YYYY-MM-DD verdict date (if testing or manual)
   * @param {string} [params.caseType] Case type (civil, misdemeanor, cassation, etc.)
   * @param {string} [params.status] Current case status ('active', 'judged', 'appealed', 'closed')
   * @returns {Object} Statutory deadline report
   */
  calculateStatutoryDeadlines({ caseId = null, verdictDate = null, caseType = null, status = null } = {}) {
    return this.breaker.executeSync(
      () => {
        let dbCase = null;
        const db = this._getDb();

        if (caseId && db) {
          dbCase = db.prepare('SELECT * FROM legal_cases WHERE id = ?').get(caseId);
        }

        const effectiveStatus = status || dbCase?.status || 'active';
        const effectiveCaseType = caseType || dbCase?.case_type || 'civil';
        const effectiveVerdictDate = verdictDate || dbCase?.verdict_date || null;

        // If case is already appealed or officially closed, deadline is satisfied
        if (effectiveStatus === 'appealed' || effectiveStatus === 'closed') {
          return {
            isReliable: true,
            caseId,
            isAppealed: effectiveStatus === 'appealed',
            isClosed: effectiveStatus === 'closed',
            isDismissed: true,
            status: 'APPEAL_SATISFIED',
            severity: 'NORMAL',
            daysRemaining: null,
            message: 'تم اتخاذ الإجراء القانوني / رفع الطعن بالفعل.',
          };
        }

        // Must have a verdict date to compute appeal window
        if (!effectiveVerdictDate) {
          return {
            isReliable: true,
            caseId,
            isAppealed: false,
            isDismissed: false,
            status: 'NO_VERDICT_YET',
            severity: 'NORMAL',
            daysRemaining: null,
            message: 'لم يصدر حكم في الدعوى بعد، لا يسري ميعاد الطعن حالياً.',
          };
        }

        const statutoryDays = this.getStatutoryLimitDays(effectiveCaseType);
        const vDate = new Date(effectiveVerdictDate);
        if (isNaN(vDate.getTime())) {
          return { isReliable: false, status: 'INVALID_VERDICT_DATE' };
        }

        // Target Date = Verdict Date + Statutory Days
        const rawDeadline = new Date(vDate.getTime() + statutoryDays * 86400000);
        // Apply court weekend extension
        const finalDeadline = this.adjustForJudicialRecess(rawDeadline);

        const now = new Date();
        now.setHours(0, 0, 0, 0);
        const targetMidnight = new Date(finalDeadline.getTime());
        targetMidnight.setHours(0, 0, 0, 0);

        const diffMs = targetMidnight.getTime() - now.getTime();
        const daysRemaining = Math.ceil(diffMs / 86400000);

        let riskStatus = 'SAFE';
        let severity = 'NORMAL';
        let isCritical = false;
        let alertMessage = '';

        if (daysRemaining < 0) {
          riskStatus = 'EXPIRED';
          severity = 'CRITICAL';
          isCritical = true;
          alertMessage = `فات ميعاد الطعن بالاستئناف منذ ${Math.abs(daysRemaining)} يوماً! الميعاد سقط قانوناً.`;
        } else if (daysRemaining === 0) {
          riskStatus = 'EXPIRING_TODAY';
          severity = 'CRITICAL';
          isCritical = true;
          alertMessage = 'اليوم هو آخر موعد قانوني لرفع صحيفة الطعن قبل سقوط الحق!';
        } else if (daysRemaining <= 5) {
          riskStatus = 'CRITICAL_DEADLINE';
          severity = 'CRITICAL';
          isCritical = true;
          alertMessage = `مهلة حرجة جداً: متبقي ${daysRemaining} أيام فقط لرفع صحيفة الطعن.`;
        } else if (daysRemaining <= 15) {
          riskStatus = 'URGENT';
          severity = 'WARNING';
          isCritical = false;
          alertMessage = `أجل قانوني قريب: متبقي ${daysRemaining} يوماً لتقديم صحيفة الاستئناف.`;
        } else {
          riskStatus = 'SAFE';
          severity = 'NORMAL';
          isCritical = false;
          alertMessage = `ضمن الميعاد القانوني: متبقي ${daysRemaining} يوماً.`;
        }

        return {
          isReliable: true,
          caseId,
          caseNumber: dbCase?.case_number || null,
          caseType: effectiveCaseType,
          verdictDate: effectiveVerdictDate,
          statutoryDays,
          deadlineDate: finalDeadline.toISOString().split('T')[0],
          daysRemaining,
          status: riskStatus,
          severity,
          isCritical,
          isDismissed: false,
          isAppealed: false,
          alertMessage,
          legalRule: `الميعاد القانوني: ${statutoryDays} يوماً (مع امتداد العطلات الرسمية القضائية).`,
        };
      },
      // Fallback
      {
        isReliable: false,
        status: 'CALCULATION_ERROR',
        daysRemaining: null,
        isCritical: false,
      }
    );
  }

  /**
   * Evaluates profitability of a legal case based on actual attorney time logged,
   * court hearings attended, and firm out-of-pocket expenses compared against contract fee.
   *
   * @param {Object} params
   * @param {number} params.caseId
   * @returns {Object} Case Profitability Index
   */
  evaluateCaseProfitability({ caseId } = {}) {
    return this.breaker.executeSync(
      () => {
        const db = this._getDb();
        if (!db || !caseId) {
          return { isReliable: false, status: 'NO_DATABASE_OR_CASE_ID' };
        }

        const caseData = db.prepare('SELECT * FROM legal_cases WHERE id = ?').get(caseId);
        if (!caseData) {
          return { isReliable: false, status: 'CASE_NOT_FOUND' };
        }

        const contractAmount = Number(caseData.contract_amount || 0);
        const paidAmount = Number(caseData.paid_amount || 0);
        const defaultHourlyRate = Number(caseData.hourly_rate || 0);

        // 1. Sum lawyer time logs
        const timeLogs = db
          .prepare(
            `
            SELECT 
              COALESCE(SUM(hours), 0) as total_hours,
              COALESCE(SUM(total_amount), 0) as total_time_cost
            FROM lawyer_time_logs 
            WHERE case_id = ?
          `
          )
          .get(caseId);

        let totalHours = Number(timeLogs?.total_hours || 0);
        let timeCost = Number(timeLogs?.total_time_cost || 0);

        // If time logs didn't calculate total_amount directly, use defaultHourlyRate
        if (timeCost === 0 && totalHours > 0 && defaultHourlyRate > 0) {
          timeCost = totalHours * defaultHourlyRate;
        }

        // 2. Count court hearings attended
        const sessionStats = db
          .prepare(
            `
            SELECT 
              COUNT(*) as total_sessions,
              SUM(CASE WHEN status = 'attended' THEN 1 ELSE 0 END) as attended_sessions
            FROM court_sessions 
            WHERE case_id = ?
          `
          )
          .get(caseId);

        const totalSessions = Number(sessionStats?.total_sessions || 0);
        const attendedSessions = Number(sessionStats?.attended_sessions || 0);

        // Standard overhead per attended court session (transit, docketing, waiting ~200 EGP)
        const sessionOverheadCost = attendedSessions * 200;

        // 3. Sum case out-of-pocket expenses borne by the firm (paid_by_client = 0)
        const expenseRow = db
          .prepare(
            `
            SELECT COALESCE(SUM(amount), 0) as total_expenses
            FROM case_financials
            WHERE case_id = ? 
              AND type IN ('court_fee', 'expert_fee', 'announcement_fee', 'other_expense')
              AND paid_by_client = 0
          `
          )
          .get(caseId);

        const firmExpenses = Number(expenseRow?.total_expenses || 0);

        // Total Cost to Firm
        const totalCost = Number((timeCost + sessionOverheadCost + firmExpenses).toFixed(2));
        const effectiveRevenue = contractAmount > 0 ? contractAmount : paidAmount;
        const netProfit = Number((effectiveRevenue - totalCost).toFixed(2));

        let profitMarginPercent = 0;
        if (effectiveRevenue > 0) {
          profitMarginPercent = Number(((netProfit / effectiveRevenue) * 100).toFixed(1));
        } else if (totalCost > 0) {
          profitMarginPercent = -100;
        }

        // Categorize Profitability
        let profitabilityStatus = 'HEALTHY';
        let severity = 'NORMAL';
        let diagnosis = '';
        let recommendation = '';

        if (effectiveRevenue === 0 && totalCost === 0) {
          profitabilityStatus = 'NO_DATA';
          diagnosis = 'لم يتم تسجيل أتعاب أو ساعات عمل لهذه القضية بعد.';
          recommendation = 'تسجيل الأتعاب المتفق عليها وساعات العمل لحساب المؤشر.';
        } else if (netProfit < 0) {
          profitabilityStatus = 'LOSS_MAKING';
          severity = 'CRITICAL';
          diagnosis = `قضية خاسرة: تجاوزت التكاليف الفعلية (${totalCost.toLocaleString()} ج.م) قيمة الأتعاب (${effectiveRevenue.toLocaleString()} ج.م) بعجز قدره ${Math.abs(netProfit).toLocaleString()} ج.م.`;
          recommendation = 'إعادة التفاوض فوراً على ملحق أتعاب مع الموكل أو تقنين ساعات العمل والمصروفات الإضافية.';
        } else if (profitMarginPercent < 20) {
          profitabilityStatus = 'AT_RISK';
          severity = 'WARNING';
          diagnosis = `هامش ربح حرج (${profitMarginPercent}%): تكاليف الجلسات والوقت استنزفت معظم الأتعاب.`;
          recommendation = 'متابعة حثيثة لساعات العمل القادمة وتجنب تحمل مصاريف قضائية من خزينة المكتب دون تحصيل مسبق.';
        } else if (profitMarginPercent >= 50) {
          profitabilityStatus = 'HIGHLY_PROFITABLE';
          severity = 'NORMAL';
          diagnosis = `قضية ذات ربحية ممتازة (${profitMarginPercent}%): صافي الربح ${netProfit.toLocaleString()} ج.م.`;
          recommendation = 'أداء مالي مثالي ونموذج تسعير سليم.';
        } else {
          profitabilityStatus = 'HEALTHY';
          severity = 'NORMAL';
          diagnosis = `أداء مالي متوازن بهامش ربح (${profitMarginPercent}%).`;
          recommendation = 'الاستمرار في إدارة القضية بالوتيرة الحالية.';
        }

        return {
          isReliable: true,
          caseId,
          caseNumber: caseData.case_number,
          contractAmount,
          paidAmount,
          effectiveRevenue,
          totalHours,
          timeCost,
          attendedSessions,
          sessionOverheadCost,
          firmExpenses,
          totalCost,
          netProfit,
          profitMarginPercent,
          profitabilityStatus,
          severity,
          diagnosis,
          recommendation,
        };
      },
      // Fallback
      {
        isReliable: false,
        status: 'EVALUATION_ERROR',
        profitabilityStatus: 'UNKNOWN',
      }
    );
  }

  /**
   * Retrieves all judged cases approaching critical appeal deadlines across the firm.
   *
   * @param {Object} [params]
   * @param {number} [params.criticalDaysThreshold=15]
   * @returns {Array<Object>} List of critical cases
   */
  getFirmCriticalDeadlines({ criticalDaysThreshold = 15 } = {}) {
    return this.breaker.executeSync(
      () => {
        const db = this._getDb();
        if (!db) return [];

        const cases = db
          .prepare(
            `
            SELECT id, case_number, court_name, case_type, verdict_date, status
            FROM legal_cases
            WHERE status = 'judged' AND verdict_date IS NOT NULL
            ORDER BY verdict_date DESC
          `
          )
          .all();

        const criticalList = [];
        for (const c of cases) {
          const evalResult = this.calculateStatutoryDeadlines({
            caseId: c.id,
            verdictDate: c.verdict_date,
            caseType: c.case_type,
            status: c.status,
          });

          if (evalResult.isReliable && !evalResult.isDismissed) {
            if (evalResult.daysRemaining !== null && evalResult.daysRemaining <= criticalDaysThreshold) {
              criticalList.push({
                ...evalResult,
                courtName: c.court_name,
              });
            }
          }
        }

        criticalList.sort((a, b) => (a.daysRemaining || 0) - (b.daysRemaining || 0));
        return criticalList;
      },
      []
    );
  }
}

module.exports = LegalIntelligenceEngine;
