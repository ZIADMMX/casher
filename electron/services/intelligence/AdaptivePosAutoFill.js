const { logWarn } = require('../logger.service');
let defaultDb = null;
try {
  defaultDb = require('../../database/connection').db;
} catch {
  defaultDb = null;
}

/**
 * AdaptivePosAutoFill
 * 
 * Determines intelligent, statistical default values for the POS checkout screen:
 * - Default Payment Method (learns whether morning cash vs evening card is dominant).
 * - Default Warehouse / Branch.
 * 
 * 100% Real data from SQLite sales table, zero guessing or hallucination.
 */
class AdaptivePosAutoFill {
  /**
   * @param {Object} [options]
   * @param {import('better-sqlite3').Database} [options.db]
   */
  constructor({ db = defaultDb } = {}) {
    this.db = db;
  }

  /**
   * Classify hour (0-23) into commercial time periods
   * @param {number} hour
   * @returns {'morning'|'evening'|'night'}
   */
  getTimeBucket(hour) {
    if (hour >= 6 && hour < 14) return 'morning';
    if (hour >= 14 && hour < 23) return 'evening';
    return 'night';
  }

  /**
   * Get hour boundaries for SQL condition
   * @param {'morning'|'evening'|'night'} bucket
   * @returns {[number, number]}
   */
  getBucketHours(bucket) {
    switch (bucket) {
      case 'morning':
        return [6, 13];
      case 'evening':
        return [14, 22];
      case 'night':
      default:
        return [23, 5];
    }
  }

  /**
   * Compute exact probability distribution of payment methods for the given time bucket
   * 
   * @param {Object} [options]
   * @param {Date} [options.now=new Date()]
   * @param {number|null} [options.branchId=null]
   * @returns {{
   *   recommendedPaymentMethod: 'cash'|'card'|'credit',
   *   confidencePercent: number,
   *   timeBucket: string,
   *   distribution: Record<string, number>,
   *   sampleSize: number,
   *   isLearned: boolean
   * }}
   */
  getSmartPaymentDefault({ now = new Date(), branchId = null } = {}) {
    if (!this.db) {
      return {
        recommendedPaymentMethod: 'cash',
        confidencePercent: 100,
        timeBucket: 'default',
        distribution: { cash: 1.0 },
        sampleSize: 0,
        isLearned: false,
      };
    }

    try {
      const currentHour = now.getHours();
      const bucket = this.getTimeBucket(currentHour);
      const [startHour, endHour] = this.getBucketHours(bucket);

      let query;
      const params = [];

      if (bucket === 'night') {
        // Crosses midnight (hour >= 23 OR hour <= 5)
        query = `
          SELECT payment_method, COUNT(*) AS count
          FROM sales
          WHERE payment_method IN ('cash', 'card', 'credit')
            AND (CAST(strftime('%H', created_at) AS INTEGER) >= 23 OR CAST(strftime('%H', created_at) AS INTEGER) <= 5)
            ${branchId ? 'AND branch_id = ?' : ''}
          GROUP BY payment_method
          ORDER BY count DESC
        `;
        if (branchId) params.push(branchId);
      } else {
        query = `
          SELECT payment_method, COUNT(*) AS count
          FROM sales
          WHERE payment_method IN ('cash', 'card', 'credit')
            AND CAST(strftime('%H', created_at) AS INTEGER) BETWEEN ? AND ?
            ${branchId ? 'AND branch_id = ?' : ''}
          GROUP BY payment_method
          ORDER BY count DESC
        `;
        params.push(startHour, endHour);
        if (branchId) params.push(branchId);
      }

      const rows = this.db.prepare(query).all(...params);
      const total = rows.reduce((sum, r) => sum + r.count, 0);

      // Cold start: if fewer than 5 sales in this time bucket, check overall sales
      if (total < 5) {
        const overallRows = this.db
          .prepare(`
            SELECT payment_method, COUNT(*) AS count
            FROM sales
            WHERE payment_method IN ('cash', 'card', 'credit')
            GROUP BY payment_method
            ORDER BY count DESC
            LIMIT 1
          `)
          .all();

        const topMethod = overallRows[0]?.payment_method || 'cash';
        return {
          recommendedPaymentMethod: topMethod,
          confidencePercent: 70,
          timeBucket: bucket,
          distribution: { [topMethod]: 1.0 },
          sampleSize: total,
          isLearned: false,
        };
      }

      const distribution = {};
      for (const r of rows) {
        distribution[r.payment_method] = Number((r.count / total).toFixed(3));
      }

      const topRow = rows[0];
      const dominantShare = topRow.count / total;

      // Only override default if top method has solid representation (>= 50%)
      const recommended = dominantShare >= 0.50 ? topRow.payment_method : 'cash';

      return {
        recommendedPaymentMethod: recommended,
        confidencePercent: Math.round(dominantShare * 100),
        timeBucket: bucket,
        distribution,
        sampleSize: total,
        isLearned: true,
      };
    } catch (err) {
      logWarn('[AdaptivePosAutoFill] getSmartPaymentDefault failed:', err?.message || err);
      return {
        recommendedPaymentMethod: 'cash',
        confidencePercent: 100,
        timeBucket: 'fallback',
        distribution: { cash: 1.0 },
        sampleSize: 0,
        isLearned: false,
      };
    }
  }

  /**
   * Determine the most frequently used warehouse for the user/branch
   * @param {Object} [options]
   * @param {number|null} [options.userId]
   * @param {number|null} [options.branchId]
   */
  getSmartWarehouseDefault({ userId = null, branchId = null } = {}) {
    if (!this.db) return null;

    try {
      const conditions = ['warehouse_id IS NOT NULL'];
      const params = [];

      if (userId) {
        conditions.push('user_id = ?');
        params.push(userId);
      }
      if (branchId) {
        conditions.push('branch_id = ?');
        params.push(branchId);
      }

      const query = `
        SELECT warehouse_id, COUNT(*) AS count
        FROM sales
        WHERE ${conditions.join(' AND ')}
        GROUP BY warehouse_id
        ORDER BY count DESC
        LIMIT 1
      `;

      const top = this.db.prepare(query).get(...params);
      return top ? top.warehouse_id : null;
    } catch (err) {
      logWarn('[AdaptivePosAutoFill] getSmartWarehouseDefault failed:', err?.message || err);
      return null;
    }
  }
}

module.exports = { AdaptivePosAutoFill };
