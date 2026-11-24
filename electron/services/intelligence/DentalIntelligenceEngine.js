'use strict';

/**
 * DentalIntelligenceEngine
 * ------------------------
 * Algorithmic intelligence system tailored specifically for Dental & Medical Clinics.
 *
 * Implements:
 * 1. No-Show Probability Engine:
 *    Calculates mathematical attendance probability based on:
 *    - Patient's past historical no-show/attendance ratio
 *    - Booking lead time (time between appointment creation and scheduled time)
 *    - Financial skin-in-the-game (deposit vs zero-deposit bookings)
 *    - Time of day and day-of-week attendance decay factors
 *    Automatically flags high-risk appointments and triggers receptionist mitigation directives
 *    (e.g., telephone confirmation 4 hours prior or enabling overbooking buffers).
 *
 * 2. Per-Procedure Material & Cost Margin Engine:
 *    Monitors clinical material consumption (anesthetic carpules, composite syringes, lab costs)
 *    against statistical procedure benchmarks to detect waste, abnormal usage, and margin erosion.
 *
 * Clean Code: Zero external AI dependencies, pure deterministic statistics.
 */

const CircuitBreaker = require('./domain/CircuitBreaker');

// Benchmarks for standard dental clinical procedures in Egypt / Middle East
const DENTAL_BENCHMARKS = {
  // علاج عصب وجذور (Root Canal Treatment)
  root_canal: {
    canonicalName: 'علاج عصب',
    aliases: ['علاج عصب', 'علاج جذور', 'حشو عصب', 'root canal', 'endo'],
    expectedMaterialCost: 220,
    stdDevCost: 60,
    maxCarpulesNormal: 2,
    expectedMarginMinPercent: 50,
  },
  // حشو كومبوزيت تجميلي (Composite Filling)
  composite_filling: {
    canonicalName: 'حشو كومبوزيت',
    aliases: ['حشو كومبوزيت', 'حشو تجميلي', 'حشو ضوئي', 'composite'],
    expectedMaterialCost: 110,
    stdDevCost: 35,
    maxCarpulesNormal: 1,
    expectedMarginMinPercent: 60,
  },
  // خلع جراحي أو عادي (Extraction)
  extraction: {
    canonicalName: 'خلع أسنان',
    aliases: ['خلع عادي', 'خلع جراحي', 'خلع ضرس العقل', 'extraction'],
    expectedMaterialCost: 130,
    stdDevCost: 40,
    maxCarpulesNormal: 2,
    expectedMarginMinPercent: 65,
  },
  // تركيبات وتيجان زيركون أو بورسلين (Crowns & Bridges)
  crown: {
    canonicalName: 'تركيب تاج / كراون',
    aliases: ['تاج زيركون', 'تاج بورسلين', 'تركيبات', 'crown', 'bridge'],
    expectedMaterialCost: 180,
    stdDevCost: 50,
    maxCarpulesNormal: 2,
    expectedLabCostMin: 700,
    expectedLabCostMax: 1500,
    expectedMarginMinPercent: 45,
  },
  // تنظيف وتلميع وجير (Scaling & Polishing)
  scaling: {
    canonicalName: 'تنظيف جير وتلميع',
    aliases: ['تنظيف جير', 'تلميع', 'تنظيف وتلميع', 'scaling'],
    expectedMaterialCost: 50,
    stdDevCost: 15,
    maxCarpulesNormal: 0,
    expectedMarginMinPercent: 80,
  },
};

class DentalIntelligenceEngine {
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
   * Identifies the closest benchmark procedure profile.
   *
   * @param {string} procedureName
   * @returns {Object|null}
   */
  findBenchmark(procedureName) {
    if (!procedureName) return null;
    const norm = String(procedureName).trim().toLowerCase();

    for (const key of Object.keys(DENTAL_BENCHMARKS)) {
      const b = DENTAL_BENCHMARKS[key];
      if (b.aliases.some((alias) => norm.includes(alias.toLowerCase()))) {
        return b;
      }
    }
    return null;
  }

  /**
   * Calculates the attendance and no-show probability for a patient's appointment.
   *
   * Probability Formula:
   * P(Attendance) = Sigmoid(Logit(P_base) + w_history + w_lead + w_deposit + w_timing)
   * P(No-Show) = 1 - P(Attendance)
   *
   * @param {Object} params
   * @param {number} [params.patientId] Patient / customer ID
   * @param {string|number|Date} params.appointmentDate Scheduled appointment datetime
   * @param {string|number|Date} [params.bookingDate] When the booking was created (defaults to now)
   * @param {number} [params.depositAmount] Advance payment / deposit amount in EGP
   * @returns {Object} No-show risk assessment
   */
  calculateNoShowProbability({
    patientId = null,
    appointmentDate,
    bookingDate = null,
    depositAmount = 0,
  } = {}) {
    return this.breaker.executeSync(
      () => {
        const apptMs = new Date(appointmentDate).getTime();
        const bookMs = bookingDate ? new Date(bookingDate).getTime() : Date.now();

        if (!apptMs || isNaN(apptMs)) {
          return { isReliable: false, message: 'تاريخ الموعد غير صالح' };
        }

        // Base prior attendance probability in dental clinics (~80%)
        let logitScore = 1.38; // ln(0.80 / (1 - 0.80)) ≈ 1.386

        const factors = [];
        let historicalAppointmentsCount = 0;
        let pastNoShowCount = 0;

        // 1. Past Patient History Factor
        const db = this._getDb();
        if (db && patientId) {
          try {
            const histRow = db
              .prepare(
                `
                SELECT 
                  COUNT(*) as total_appts,
                  SUM(CASE WHEN status IN ('no_show', 'cancelled') THEN 1 ELSE 0 END) as missed_count,
                  SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) as completed_count
                FROM appointments 
                WHERE customer_id = ?
              `
              )
              .get(patientId);

            historicalAppointmentsCount = Number(histRow?.total_appts || 0);
            pastNoShowCount = Number(histRow?.missed_count || 0);

            if (historicalAppointmentsCount >= 2) {
              const noShowRate = pastNoShowCount / historicalAppointmentsCount;
              if (noShowRate >= 0.5) {
                // High historical cancellation/no-show habit
                logitScore -= 1.4;
                factors.push({
                  name: 'PAST_NO_SHOW_HISTORY',
                  impact: 'negative',
                  weight: -35,
                  description: `سجل المريض السابق يتضمن تخلف عن الموعد (${pastNoShowCount} من أصل ${historicalAppointmentsCount} مواعيد).`,
                });
              } else if (noShowRate === 0 && historicalAppointmentsCount >= 3) {
                // Highly committed loyal patient
                logitScore += 0.8;
                factors.push({
                  name: 'LOYAL_ATTENDANCE_HISTORY',
                  impact: 'positive',
                  weight: +15,
                  description: `المريض ملتزم بمواعيده السابقة بنسبة 100% (${historicalAppointmentsCount} زيارات ناجحة).`,
                });
              }
            }
          } catch {}
        }

        // 2. Booking Lead Time Factor (Days between booking and appointment)
        const leadDays = Math.max(0, Math.round((apptMs - bookMs) / 86400000));
        if (leadDays > 14) {
          logitScore -= 1.1; // Significant memory decay
          factors.push({
            name: 'LONG_LEAD_TIME',
            impact: 'negative',
            weight: -25,
            description: `فارق الحجز طويل (${leadDays} يوم) مما يرفع احتمالية النسيان أو انشغال المريض.`,
          });
        } else if (leadDays <= 2) {
          logitScore += 0.5; // Immediate short-term commitment
          factors.push({
            name: 'IMMEDIATE_BOOKING',
            impact: 'positive',
            weight: +10,
            description: `الحجز قريب جداً (${leadDays} يوم) وتذكره مؤكد لدى المريض.`,
          });
        }

        // 3. Financial Skin-in-the-Game (Deposit Factor)
        const deposit = Number(depositAmount || 0);
        if (deposit >= 100) {
          logitScore += 1.2;
          factors.push({
            name: 'DEPOSIT_COMMITTED',
            impact: 'positive',
            weight: +30,
            description: `قام المريض بسداد دفعة مقدمة/عربون (${deposit} ج.م) مما يضمن جديته بنسبة عالية.`,
          });
        } else {
          logitScore -= 0.4;
          factors.push({
            name: 'NO_DEPOSIT',
            impact: 'negative',
            weight: -10,
            description: 'حجز بدون أي دفعة مقدمة (يزيد من مخاطر التخلف بدون إشعار).',
          });
        }

        // 4. Timing & Day of Week
        const apptDateObj = new Date(apptMs);
        const dayOfWeek = apptDateObj.getDay(); // 0: Sun, 4: Thu, 5: Fri, 6: Sat
        const hourOfDay = apptDateObj.getHours();

        if (dayOfWeek === 4 || dayOfWeek === 5) {
          // Thursday evening / Friday in Egypt
          logitScore -= 0.3;
          factors.push({
            name: 'WEEKEND_PROXIMITY',
            impact: 'negative',
            weight: -8,
            description: 'موعد قريب من عطلة نهاية الأسبوع.',
          });
        }

        if (hourOfDay < 9 || hourOfDay >= 21) {
          logitScore -= 0.3;
          factors.push({
            name: 'EXTREME_HOURS',
            impact: 'negative',
            weight: -8,
            description: 'توقيت حجز مبكر جداً أو متأخر عن ساعات الذروة المعتادة.',
          });
        }

        // Calculate Sigmoid: P = 1 / (1 + exp(-logit))
        const attendanceProbability = 1 / (1 + Math.exp(-logitScore));
        const attendancePercent = Math.round(attendanceProbability * 100);
        const noShowRiskPercent = 100 - attendancePercent;

        let riskCategory = 'LOW';
        let severity = 'NORMAL';
        let suggestedAction = 'الموعد مؤكد بنسبة طبيعية.';

        if (attendancePercent < 40) {
          riskCategory = 'CRITICAL';
          severity = 'CRITICAL';
          suggestedAction =
            'احتمالية الحضور ضعيفة (< 40%): يوصى الاستقبال بالاتصال الهاتفي قبل الموعد بـ 4 ساعات لتأكيد الحضور، أو تفعيل الحجز الاحتياطي (Overbooking Buffer).';
        } else if (attendancePercent < 60) {
          riskCategory = 'HIGH';
          severity = 'WARNING';
          suggestedAction =
            'تنبيه حضور: ينصح بإرسال تذكير عبر رسالة واتساب/SMS صبيحة يوم الموعد وطلب تأكيد فوري.';
        }

        return {
          isReliable: true,
          appointmentDate: new Date(apptMs).toISOString(),
          leadDays,
          historicalAppointmentsCount,
          pastNoShowCount,
          attendancePercent,
          noShowRiskPercent,
          riskCategory,
          severity,
          suggestedAction,
          factors,
        };
      },
      // Safe fallback
      {
        isReliable: false,
        attendancePercent: 75,
        noShowRiskPercent: 25,
        riskCategory: 'LOW',
        suggestedAction: 'لا تتوفر بيانات كافية.',
        factors: [],
      }
    );
  }

  /**
   * Evaluates material consumption and cost margins for a completed clinical dental procedure.
   *
   * @param {Object} params
   * @param {string} params.procedureName Name of the procedure (e.g. 'علاج عصب', 'حشو كومبوزيت')
   * @param {number} [params.materialCost=0] Total clinic consumable cost in EGP
   * @param {number} [params.carpulesUsed=0] Number of local anesthetic carpules injected
   * @param {number} [params.labCost=0] External dental laboratory manufacturing cost in EGP
   * @param {number} [params.chargedPrice=0] Price charged to the patient in EGP
   * @returns {Object} Procedure audit & margin analysis
   */
  evaluateProcedureMaterialUsage({
    procedureName,
    materialCost = 0,
    carpulesUsed = 0,
    labCost = 0,
    chargedPrice = 0,
  } = {}) {
    return this.breaker.executeSync(
      () => {
        const benchmark = this.findBenchmark(procedureName);
        const matCost = Number(materialCost || 0);
        const carpules = Number(carpulesUsed || 0);
        const lab = Number(labCost || 0);
        const price = Number(chargedPrice || 0);

        const warnings = [];

        // 1. Material Consumption & Anesthetic Overdose / Waste Check
        if (benchmark) {
          const upperNormalCost = benchmark.expectedMaterialCost + 2 * benchmark.stdDevCost;

          if (matCost > upperNormalCost) {
            const percentOver = Math.round(
              ((matCost - benchmark.expectedMaterialCost) / benchmark.expectedMaterialCost) * 100
            );
            warnings.push({
              code: 'EXCESSIVE_MATERIAL_COST',
              severity: 'WARNING',
              title: 'استهلاك مواد أعلى من المعدل الطبيعي',
              description: `تكلفة الخامات المسجلة (${matCost} ج.م) أعلى بـ ${percentOver}% من المتوسط المعتاد لإجراء [${benchmark.canonicalName}].`,
            });
          }

          if (carpules > benchmark.maxCarpulesNormal + 1) {
            warnings.push({
              code: 'EXCESSIVE_ANESTHETIC_CARPULES',
              severity: 'CRITICAL',
              title: 'عدد كربولات البنج مرتفع طبياً',
              description: `تم تسجيل استخدام (${carpules}) كربولات بنج، بينما الحد الأقصى المعتاد لجلسة [${benchmark.canonicalName}] هو (${benchmark.maxCarpulesNormal}) كربولة. يرجى التأكد من الجرعة السريرية.`,
            });
          }
        }

        // 2. Net Margin Calculation & Erosion Analysis
        const totalDirectCost = matCost + lab;
        const netProfit = price > 0 ? price - totalDirectCost : 0;
        const marginPercent = price > 0 ? Number(((netProfit / price) * 100).toFixed(1)) : 0;

        if (price > 0 && marginPercent < 40) {
          warnings.push({
            code: 'MARGIN_EROSION',
            severity: 'WARNING',
            title: 'تآكل هامش ربحية الجلسة',
            description: `هامش ربح الجلسة الصافي منخفض (${marginPercent}%) مقارنة بالقيمة المحصلة (${price} ج.م) بسبب ارتفاع تكلفة الخامات والمعمل (${totalDirectCost} ج.م).`,
          });
        }

        if (price > 0 && totalDirectCost > price) {
          warnings.push({
            code: 'NEGATIVE_PROCEDURE_MARGIN',
            severity: 'CRITICAL',
            title: 'خسارة مالية في الجلسة',
            description: `إجمالي تكلفة الخامات والمعمل (${totalDirectCost} ج.م) يتجاوز ما سدده المريض (${price} ج.م)!`,
          });
        }

        return {
          isReliable: true,
          procedureName: benchmark ? benchmark.canonicalName : procedureName,
          benchmarkFound: Boolean(benchmark),
          materialCost: matCost,
          carpulesUsed: carpules,
          labCost: lab,
          chargedPrice: price,
          totalDirectCost,
          netProfit,
          marginPercent,
          hasAnomalies: warnings.length > 0,
          warnings,
        };
      },
      // Safe fallback
      {
        isReliable: false,
        procedureName,
        hasAnomalies: false,
        warnings: [],
      }
    );
  }

  /**
   * Live clinic reception dashboard: Retrieves upcoming appointments and ranks them by no-show risk.
   *
   * @param {Object} [params]
   * @param {string} [params.targetDate] Date string YYYY-MM-DD (defaults to today)
   * @returns {Array<Object>} Ranked upcoming appointments
   */
  getUpcomingAppointmentsWithRisk({ targetDate = null } = {}) {
    return this.breaker.executeSync(
      () => {
        const db = this._getDb();
        if (!db) return [];

        const dateFilter = targetDate || new Date().toISOString().split('T')[0];

        const rows = db
          .prepare(
            `
            SELECT 
              a.id,
              a.customer_id,
              COALESCE(a.customer_name, c.name, 'مريض') as patient_name,
              COALESCE(a.customer_phone, c.phone, '') as patient_phone,
              a.start_at,
              a.deposit_amount,
              a.status,
              a.created_at as booking_date
            FROM appointments a
            LEFT JOIN customers c ON a.customer_id = c.id
            WHERE DATE(a.start_at) >= ? AND a.status IN ('confirmed', 'pending', 'scheduled')
            ORDER BY a.start_at ASC
            LIMIT 50
          `
          )
          .all(dateFilter);

        return rows.map((r) => {
          const risk = this.calculateNoShowProbability({
            patientId: r.customer_id,
            appointmentDate: r.start_at,
            bookingDate: r.booking_date,
            depositAmount: r.deposit_amount || 0,
          });

          return {
            appointmentId: r.id,
            patientId: r.customer_id,
            patientName: r.patient_name,
            patientPhone: r.patient_phone,
            startAt: r.start_at,
            status: r.status,
            attendancePercent: risk.attendancePercent,
            noShowRiskPercent: risk.noShowRiskPercent,
            riskCategory: risk.riskCategory,
            suggestedAction: risk.suggestedAction,
          };
        });
      },
      // Fallback
      []
    );
  }
}

module.exports = DentalIntelligenceEngine;
