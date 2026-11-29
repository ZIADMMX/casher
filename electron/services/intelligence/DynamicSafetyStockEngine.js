const { logWarn } = require('../logger.service');
let defaultDb = null;
try {
  defaultDb = require('../../database/connection').db;
} catch {
  defaultDb = null;
}

/**
 * DynamicSafetyStockEngine
 * 
 * Mathematically calculates:
 * 1. Average Daily Demand (d) over 14-day rolling window
 * 2. Daily Demand Volatility / Standard Deviation (σ_d)
 * 3. Dynamic Safety Stock: SS = ⌈Z × σ_d × √L⌉
 * 4. Dynamic Reorder Point: ROP = ⌈(d × L) + SS⌉
 * 5. Days Until Stockout & Suggested Restock Quantity
 * 
 * 100% Deterministic & Data-Driven. Zero guessing or hardcoded static limits.
 */
class DynamicSafetyStockEngine {
  /**
   * @param {Object} [options]
   * @param {import('better-sqlite3').Database} [options.db]
   * @param {number} [options.lookbackDays=14] Window for measuring sales velocity (default 14 days)
   * @param {number} [options.leadTimeDays=3] Supplier delivery lead time in days (L)
   * @param {number} [options.serviceLevelZ=1.65] Z-score for 95% service level / non-stockout probability
   */
  constructor({
    db = defaultDb,
    lookbackDays = 14,
    leadTimeDays = 3,
    serviceLevelZ = 1.65,
    leadTimeStdDays = 0, // no delivery history is stored yet: 0 keeps the old behaviour; set it per supplier once receipts are timed
  } = {}) {
    this.db = db;
    this.lookbackDays = Math.max(7, Math.min(60, Number(lookbackDays) || 14));
    this.leadTimeDays = Math.max(1, Math.min(30, Number(leadTimeDays) || 3));
    this.serviceLevelZ = Math.max(1.0, Math.min(3.0, Number(serviceLevelZ) || 1.65));
    this.leadTimeStdDays = Math.max(0, Math.min(30, Number(leadTimeStdDays) || 0));
  }

  /**
   * Calculate standard deviation for an array of numbers
   * @param {number[]} values
   * @param {number} mean
   * @returns {number}
   */
  _calculateStdDev(values, mean) {
    if (!values || values.length <= 1) return 0;
    const n = values.length;
    const variance = values.reduce((sum, v) => sum + Math.pow(v - mean, 2), 0) / (n - 1);
    return Math.sqrt(Math.max(0, variance));
  }

  /**
   * Compute dynamic inventory metrics for a single variant based on its daily sales history
   * 
   * @param {number|string} variantId
   * @param {number} currentStock
   * @param {number} [customLeadTime]
   * @returns {{
   *   variantId: number|string,
   *   currentStock: number,
   *   dailyVelocity: number,
   *   demandStdDev: number,
   *   leadTimeDays: number,
   *   safetyStock: number,
   *   reorderPoint: number,
   *   daysRemaining: number|null,
   *   isLowStock: boolean,
   *   riskLevel: 'OUT_OF_STOCK'|'CRITICAL'|'WARNING'|'HEALTHY',
   *   suggestedOrderQty: number
   * }}
   */
  // Days between ordering and receiving the last 10 purchases of this item. Needs 3+ timed receipts, else null.
  _leadTimeHistory(variantId) {
    if (!this.db || !variantId) return null;
    try {
      const days = this.db.prepare(`
        SELECT julianday(date(p.created_at, 'localtime')) - julianday(p.ordered_at) AS d
        FROM purchases p JOIN purchase_items pi ON pi.purchase_id = p.id
        WHERE pi.variant_id = ? AND p.ordered_at IS NOT NULL
        ORDER BY p.id DESC LIMIT 10`).all(variantId).map((r) => r.d).filter((d) => d >= 0);
      if (days.length < 3) return null;
      const mean = days.reduce((a, b) => a + b, 0) / days.length;
      const variance = days.reduce((a, b) => a + (b - mean) ** 2, 0) / (days.length - 1);
      return { mean: Math.min(30, Math.max(1, Number(mean.toFixed(1)))), std: Math.min(30, Number(Math.sqrt(variance).toFixed(2))) };
    } catch {
      return null;
    }
  }

  calculateMetricsForVariant(variantId, currentStock, customLeadTime = null, customLeadTimeStd = null) {
    // Real delivery history for this item (order date -> receipt date) wins over the defaults once there are enough receipts.
    const history = customLeadTime || customLeadTimeStd != null ? null : this._leadTimeHistory(variantId);
    const L = customLeadTime ? Math.max(1, Number(customLeadTime)) : (history ? history.mean : this.leadTimeDays);
    const sigmaL = customLeadTimeStd == null ? (history ? history.std : this.leadTimeStdDays) : Math.max(0, Number(customLeadTimeStd) || 0);
    const stock = Math.max(0, Number(currentStock || 0));

    // Construct 14-day history array
    const dailyQuantities = new Array(this.lookbackDays).fill(0);

    if (this.db && variantId) {
      try {
        const rows = this.db
          .prepare(`
            SELECT 
              CAST((julianday('now', 'localtime') - julianday(date(s.created_at, 'localtime'))) AS INTEGER) as day_offset,
              SUM(si.quantity) as qty
            FROM sale_items si
            JOIN sales s ON s.id = si.sale_id
            WHERE si.variant_id = ?
              AND date(s.created_at, 'localtime') >= date('now', '-' || ? || ' days')
            GROUP BY date(s.created_at, 'localtime')
          `)
          .all(variantId, this.lookbackDays);

        for (const r of rows) {
          const offset = Number(r.day_offset);
          if (offset >= 0 && offset < this.lookbackDays) {
            dailyQuantities[offset] = Number(r.qty || 0);
          }
        }
      } catch (err) {
        logWarn(`[DynamicSafetyStockEngine] Error loading history for variant ${variantId}:`, err?.message || err);
      }
    }

    const totalSold = dailyQuantities.reduce((a, b) => a + b, 0);
    const d = totalSold > 0 ? Number((totalSold / this.lookbackDays).toFixed(2)) : 0;
    const stdDev = Number(this._calculateStdDev(dailyQuantities, d).toFixed(2));

    // Mathematical formulas:
    // SS = ⌈Z × σ_d × √L⌉
    // ROP = ⌈(d × L) + SS⌉
    // Full form: demand variation over the lead time plus delivery-time variation at average demand, SS = Z * sqrt(L*sd^2 + d^2*sigmaL^2).
    const rawSS = this.serviceLevelZ * Math.sqrt(L * stdDev * stdDev + d * d * sigmaL * sigmaL);
    const safetyStock = Math.ceil(rawSS);
    const reorderPoint = Math.ceil((d * L) + safetyStock);

    // Stockout prediction
    let daysRemaining = null;
    let riskLevel = 'HEALTHY';

    if (stock === 0) {
      daysRemaining = 0;
      riskLevel = 'OUT_OF_STOCK';
    } else if (d > 0) {
      daysRemaining = Number((stock / d).toFixed(1));
      if (daysRemaining <= L) {
        riskLevel = 'CRITICAL';
      } else if (daysRemaining <= (L * 2) || stock <= reorderPoint) {
        riskLevel = 'WARNING';
      } else {
        riskLevel = 'HEALTHY';
      }
    } else {
      // No recent sales: healthy unless literally zero
      daysRemaining = 999;
      riskLevel = 'HEALTHY';
    }

    const isLowStock = stock <= reorderPoint || riskLevel === 'CRITICAL' || riskLevel === 'OUT_OF_STOCK';

    // Suggested replenishment quantity: brings stock up to 2 * ROP (or min 1)
    const suggestedOrderQty = isLowStock
      ? Math.max(1, Math.ceil(Math.max(reorderPoint * 2, safetyStock + (d * L * 2)) - stock))
      : 0;

    return {
      variantId,
      currentStock: stock,
      dailyVelocity: d,
      demandStdDev: stdDev,
      leadTimeDays: L,
      safetyStock,
      reorderPoint,
      daysRemaining: daysRemaining === 999 ? null : daysRemaining,
      isLowStock,
      riskLevel,
      suggestedOrderQty,
    };
  }

  /**
   * Run the dynamic safety stock evaluation across all active catalog products & variants
   * 
   * @param {Object} [options]
   * @param {number|null} [options.warehouseId]
   * @param {boolean} [options.onlyLowStock=true]
   * @returns {Array<Object>} List sorted by urgency (least days remaining first)
   */
  evaluateInventoryStock({ warehouseId = null, onlyLowStock = true } = {}) {
    if (!this.db) return [];

    try {
      const rows = this.db
        .prepare(`
          SELECT 
            pv.id AS variant_id,
            p.id AS product_id,
            p.name AS product_name,
            cat.name AS category_name,
            pv.size,
            pv.color,
            pv.sku,
            pv.barcode,
            pv.purchase_price,
            pv.selling_price,
            COALESCE(
              (SELECT SUM(quantity) FROM warehouse_stock ws WHERE ws.variant_id = pv.id AND (? IS NULL OR ws.warehouse_id = ?)),
              pv.stock_quantity,
              0
            ) AS current_stock
          FROM product_variants pv
          JOIN products p ON p.id = pv.product_id
          LEFT JOIN categories cat ON cat.id = p.category_id
          ORDER BY p.name ASC
        `)
        .all(warehouseId, warehouseId);

      const results = [];

      for (const row of rows) {
        const metrics = this.calculateMetricsForVariant(row.variant_id, row.current_stock);

        if (!onlyLowStock || metrics.isLowStock) {
          results.push({
            ...row,
            ...metrics,
          });
        }
      }

      // Sort: OUT_OF_STOCK first, then lowest daysRemaining, then highest velocity
      const urgencyScore = { OUT_OF_STOCK: 0, CRITICAL: 1, WARNING: 2, HEALTHY: 3 };
      results.sort((a, b) => {
        const diffUrgency = urgencyScore[a.riskLevel] - urgencyScore[b.riskLevel];
        if (diffUrgency !== 0) return diffUrgency;
        const daysA = a.daysRemaining != null ? a.daysRemaining : 999;
        const daysB = b.daysRemaining != null ? b.daysRemaining : 999;
        if (daysA !== daysB) return daysA - daysB;
        return b.dailyVelocity - a.dailyVelocity;
      });

      return results;
    } catch (err) {
      logWarn('[DynamicSafetyStockEngine] evaluateInventoryStock failed:', err?.message || err);
      return [];
    }
  }
}

module.exports = { DynamicSafetyStockEngine };
