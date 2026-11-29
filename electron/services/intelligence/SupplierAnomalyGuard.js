let defaultDb = null;
try {
  defaultDb = require('../../database/connection').db;
} catch {
  defaultDb = null;
}
const { logWarn } = require('../logger.service');
const { AnomalyDetector } = require('./domain/AnomalyDetector');

/**
 * SupplierAnomalyGuard
 * 
 * In-line Anomaly Prevention for Purchase Invoices & Supplier Payments.
 * Pure mathematical detection based on real historical transactions.
 * Zero guessing: Uses IQR (Interquartile Range) and Z-Score on actual SQLite records.
 */
class SupplierAnomalyGuard {
  /**
   * @param {Object} [options]
   * @param {import('better-sqlite3').Database} [options.db]
   * @param {AnomalyDetector} [options.detector]
   */
  constructor({ db = defaultDb, detector = new AnomalyDetector({ minSampleSize: 3, thresholdZ: 2.5, iqrMultiplier: 1.5 }) } = {}) {
    this.db = db;
    this.detector = detector;
  }

  /**
   * Query historical purchases for a specific supplier and compute statistical profile
   * @param {number|string} supplierId
   * @returns {{ count: number, isReliable: boolean, mean: number, median: number, min: number, max: number, normalRange: { min: number, max: number } }}
   */
  getSupplierStats(supplierId) {
    if (!this.db || !supplierId) {
      return { count: 0, isReliable: false, mean: 0, median: 0, min: 0, max: 0, normalRange: { min: 0, max: 0 } };
    }

    try {
      const rows = this.db
        .prepare(`
          SELECT total_amount 
          FROM purchases 
          WHERE supplier_id = ? AND total_amount > 0 
          ORDER BY created_at DESC 
          LIMIT 50
        `)
        .all(supplierId);

      const amounts = rows.map((r) => Number(r.total_amount)).filter((n) => Number.isFinite(n) && n > 0);

      if (amounts.length < 3) {
        // Cold start threshold: not enough history to reliably flag outliers
        return {
          count: amounts.length,
          isReliable: false,
          mean: amounts.length ? Number((amounts.reduce((a, b) => a + b, 0) / amounts.length).toFixed(2)) : 0,
          median: amounts.length ? amounts[Math.floor(amounts.length / 2)] : 0,
          min: amounts.length ? Math.min(...amounts) : 0,
          max: amounts.length ? Math.max(...amounts) : 0,
          normalRange: { min: 0, max: 0 },
        };
      }

      const quartiles = this.detector.calculateQuartiles(amounts);
      const descStats = this.detector.calculateDescriptiveStats(amounts);

      const lowerBound = Math.max(0, quartiles.q1 - 1.5 * quartiles.iqr);
      const upperBound = quartiles.q3 + 1.5 * quartiles.iqr;

      return {
        count: amounts.length,
        isReliable: true,
        mean: descStats.mean,
        median: quartiles.median,
        stdDev: descStats.stdDev,
        min: descStats.min,
        max: descStats.max,
        normalRange: {
          min: Number(lowerBound.toFixed(2)),
          max: Number(upperBound.toFixed(2)),
        },
      };
    } catch (err) {
      logWarn('[SupplierAnomalyGuard] getSupplierStats failed:', err?.message || err);
      return { count: 0, isReliable: false, mean: 0, median: 0, min: 0, max: 0, normalRange: { min: 0, max: 0 } };
    }
  }

  /**
   * Verify proposed invoice total against real supplier history + item pricing margins
   * 
   * @param {Object} params
   * @param {number|string} params.supplierId
   * @param {number} params.totalAmount
   * @param {Array<{ purchase_price: number, selling_price?: number, quantity?: number }>} [params.items]
   * @returns {{
   *   isAnomaly: boolean,
   *   severity: 'none'|'medium'|'high',
   *   warnings: Array<{ type: string, message: string, detail?: string }>,
   *   stats?: Object
   * }}
   */
  verifyPurchaseInvoice({ supplierId, totalAmount, items = [] }) {
    const warnings = [];
    const amount = Number(totalAmount || 0);

    // 1. Margin & Unit price integrity check (Deterministic rule)
    if (Array.isArray(items)) {
      items.forEach((item, index) => {
        const cost = Number(item.purchase_price || 0);
        const sell = Number(item.selling_price || 0);
        const lineNo = index + 1;

        if (sell > 0 && sell <= cost) {
          warnings.push({
            type: 'NEGATIVE_OR_ZERO_MARGIN',
            message: `الصنف في السطر (${lineNo}): سعر البيع (${sell} ج.م) أقل من أو يساوي تكلفة الشراء (${cost} ج.م). سيسبب خسارة مؤكدة.`,
            itemIndex: index,
          });
        }

        // Check for common typo: purchase price > 50,000 for standard retail unit
        if (cost > 100000) {
          warnings.push({
            type: 'EXTREME_UNIT_COST',
            message: `الصنف في السطر (${lineNo}): تكلفة الوحدة (${cost} ج.م) مرتفعة بشكل غير معتاد. يرجى مراجعة الصفر الزائد.`,
            itemIndex: index,
          });
        }
      });
    }

    // 2. Statistical Outlier Detection on Total Invoice Amount
    if (supplierId && amount > 0) {
      const stats = this.getSupplierStats(supplierId);

      if (stats.isReliable) {
        const isFarAbove = amount > stats.normalRange.max;
        const ratio = stats.median > 0 ? Number((amount / stats.median).toFixed(1)) : 1;

        if (isFarAbove && ratio >= 2.0) {
          const isHighSeverity = ratio >= 5.0 || (stats.stdDev > 0 && (amount - stats.mean) / stats.stdDev > 3.5);

          warnings.push({
            type: 'INVOICE_TOTAL_OUTLIER',
            message: `المبلغ الإجمالي (${amount.toLocaleString('ar-EG')} ج.م) أعلى بـ (${ratio} أضعاف) من متوسط فواتيرك السابقة لهذا المورد (${Math.round(stats.median).toLocaleString('ar-EG')} ج.م).`,
            detail: `النطاق المعتاد لفواتير هذا المورد: بين ${stats.normalRange.min.toLocaleString('ar-EG')} و ${stats.normalRange.max.toLocaleString('ar-EG')} ج.م (مبني على ${stats.count} فاتورة سابقة).`,
            ratio,
            stats,
          });
        }
      }
    }

    const hasHigh = warnings.some((w) => w.type === 'INVOICE_TOTAL_OUTLIER' && w.ratio >= 4.0) || warnings.some((w) => w.type === 'NEGATIVE_OR_ZERO_MARGIN');
    const isAnomaly = warnings.length > 0;

    return {
      isAnomaly,
      severity: hasHigh ? 'high' : (isAnomaly ? 'medium' : 'none'),
      warnings,
    };
  }
}

module.exports = { SupplierAnomalyGuard };
