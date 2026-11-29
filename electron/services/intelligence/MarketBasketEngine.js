'use strict';

/**
 * MarketBasketEngine
 * ------------------
 * Unsupervised association rules mining engine for POS cross-selling (Market Basket Analysis).
 *
 * Implements:
 * 1. Frequent Itemset Support, Confidence, and Lift calculations:
 *    - Support(A) = Count(A) / TotalTransactions
 *    - Confidence(A -> B) = Count(A and B) / Count(A)
 *    - Lift(A -> B) = Confidence(A -> B) / Support(B)
 * 2. In-memory matrix caching (< 1ms lookup) for instant cashier recommendations.
 * 3. Zero-Crash Guarantee & Cold-Start handling.
 */

const CircuitBreaker = require('./domain/CircuitBreaker');

const MAX_BASKET_ITEMS = 25;

class MarketBasketEngine {
  /**
   * @param {Object} [options]
   * @param {Object} [options.db] SQLite database instance
   * @param {number} [options.cacheTtlMs] In-memory cache duration in ms (defaults to 10 minutes)
   */
  constructor({ db = null, cacheTtlMs = 10 * 60 * 1000 } = {}) {
    this._injectedDb = db;
    this.cacheTtlMs = cacheTtlMs;
    this._rulesCache = null;
    this._lastComputedAt = 0;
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
   * Recomputes association rules from recent historical sales transactions.
   *
   * @param {Object} [params]
   * @param {number} [params.maxTransactions] Maximum transactions to analyze (defaults to 1500)
   * @param {number} [params.minSupportCount] Minimum times a pair must appear together (defaults to 2)
   * @param {number} [params.minConfidence] Minimum confidence threshold (defaults to 0.15 = 15%)
   * @returns {Object} Computed association rules map
   */
  computeRules({ maxTransactions = 1500, minSupportCount = 2, minConfidence = 0.15 } = {}) {
    return this.breaker.executeSync(
      () => {
        const db = this._getDb();
        if (!db) {
          return { isReliable: false, rulesCount: 0, rulesByItem: {} };
        }

        // 1. Fetch recent sale items grouped by sale_id
        // We join products and product_variants to have names and barcodes ready
        const rows = db
          .prepare(
            `
            SELECT 
              si.sale_id,
              si.variant_id,
              si.unit_price,
              COALESCE(pv.barcode, p.barcode, '') as barcode,
              COALESCE(pv.sku, '') as sku,
              p.name as product_name
            FROM sale_items si
            JOIN sales s ON si.sale_id = s.id
            LEFT JOIN product_variants pv ON si.variant_id = pv.id
            LEFT JOIN products p ON pv.product_id = p.id OR si.variant_id = p.id
            WHERE s.id IN (
              SELECT id FROM sales ORDER BY id DESC LIMIT ?
            )
            ORDER BY si.sale_id ASC
          `
          )
          .all(maxTransactions);

        if (!rows || rows.length === 0) {
          return { isReliable: false, rulesCount: 0, rulesByItem: {} };
        }

        // 2. Group items into transactions & collect item metadata
        const transactions = new Map();
        const itemMeta = new Map();
        const singleItemCounts = new Map();

        for (const row of rows) {
          const tid = row.sale_id;
          const vid = row.variant_id;
          if (!vid) continue;

          if (!transactions.has(tid)) {
            transactions.set(tid, new Set());
          }
          transactions.get(tid).add(vid);

          if (!itemMeta.has(vid)) {
            itemMeta.set(vid, {
              variantId: vid,
              name: row.product_name || `الصنف #${vid}`,
              price: row.unit_price || 0,
              barcode: row.barcode || '',
            });
          }
        }

        const totalTransactions = transactions.size;
        if (totalTransactions < 5) {
          return {
            isReliable: false,
            totalTransactions,
            rulesCount: 0,
            rulesByItem: {},
            message: 'عدد العمليات السابقة غير كافٍ لاستخراج قواعد السلة (يلزم 5 عمليات على الأقل).',
          };
        }

        // Count single occurrences across distinct transactions
        for (const [, itemSet] of transactions) {
          for (const item of itemSet) {
            singleItemCounts.set(item, (singleItemCounts.get(item) || 0) + 1);
          }
        }

        // 3. Count co-occurrences of pairs (A, B)
        const pairCounts = new Map(); // Key: "A:B"

        for (const [, itemSet] of transactions) {
          // Pairs grow with the square of the basket: a 80-item invoice would add ~6,300 ordered pairs. Keep the best sellers only.
          const items = Array.from(itemSet)
            .sort((x, y) => (singleItemCounts.get(y) || 0) - (singleItemCounts.get(x) || 0))
            .slice(0, MAX_BASKET_ITEMS);
          if (items.length < 2) continue;

          for (let i = 0; i < items.length; i++) {
            for (let j = 0; j < items.length; j++) {
              if (i === j) continue;
              const a = items[i];
              const b = items[j];
              const key = `${a}:${b}`;
              pairCounts.set(key, (pairCounts.get(key) || 0) + 1);
            }
          }
        }

        // 4. Generate Association Rules: A -> B
        const rulesByItem = {};
        let rulesCount = 0;

        for (const [key, bothCount] of pairCounts) {
          if (bothCount < minSupportCount) continue;

          const [aStr, bStr] = key.split(':');
          const a = Number(aStr);
          const b = Number(bStr);

          const countA = singleItemCounts.get(a) || 0;
          const countB = singleItemCounts.get(b) || 0;
          if (countA === 0 || countB === 0) continue;

          const confidence = bothCount / countA;
          const supportB = countB / totalTransactions;
          const lift = supportB > 0 ? Number((confidence / supportB).toFixed(2)) : 1;

          // Valid rule if confidence exceeds minimum and items show positive or neutral correlation
          if (confidence >= minConfidence && (lift >= 1.0 || confidence >= 0.25)) {
            if (!rulesByItem[a]) {
              rulesByItem[a] = [];
            }

            const targetMeta = itemMeta.get(b) || { variantId: b, name: `الصنف #${b}`, price: 0 };
            const confidencePercent = Math.round(confidence * 100);

            rulesByItem[a].push({
              targetVariantId: b,
              name: targetMeta.name,
              price: targetMeta.price,
              barcode: targetMeta.barcode,
              bothCount,
              confidence,
              confidencePercent,
              lift,
              rationale: `${confidencePercent}% من العملاء يشترون "${targetMeta.name}" مع هذا الصنف`,
            });
            rulesCount++;
          }
        }

        // Sort rules for each item descending by confidence & lift
        for (const a of Object.keys(rulesByItem)) {
          rulesByItem[a].sort((x, y) => y.confidence - x.confidence || y.lift - x.lift);
        }

        const result = {
          isReliable: true,
          totalTransactions,
          rulesCount,
          rulesByItem,
          computedAt: Date.now(),
        };

        this._rulesCache = result;
        this._lastComputedAt = Date.now();
        return result;
      },
      // Fallback
      {
        isReliable: false,
        totalTransactions: 0,
        rulesCount: 0,
        rulesByItem: {},
      }
    );
  }

  /**
   * Get fast in-memory cross-sell suggestions for items in the current POS cart.
   *
   * @param {Object} params
   * @param {Array<number>} params.cartVariantIds Array of variant IDs currently in the cart
   * @param {number} [params.limit] Max recommendations to return (defaults to 3)
   * @returns {Array<Object>} Recommended companion items
   */
  getRecommendations({ cartVariantIds = [], limit = 3 } = {}) {
    // If cache expired or not yet loaded, compute rules
    if (!this._rulesCache || Date.now() - this._lastComputedAt > this.cacheTtlMs) {
      this.computeRules();
    }

    const rules = this._rulesCache?.rulesByItem || {};
    const cartSet = new Set(cartVariantIds.map(Number));
    const candidateMap = new Map();

    for (const vid of cartSet) {
      const itemRules = rules[vid] || [];
      for (const rule of itemRules) {
        // Don't recommend items already present in the cart
        if (cartSet.has(rule.targetVariantId)) continue;

        const targetId = rule.targetVariantId;
        if (!candidateMap.has(targetId) || candidateMap.get(targetId).confidence < rule.confidence) {
          candidateMap.set(targetId, rule);
        }
      }
    }

    const sortedRecommendations = Array.from(candidateMap.values())
      .sort((a, b) => b.confidence - a.confidence || b.lift - a.lift)
      .slice(0, limit);

    return sortedRecommendations;
  }
}

module.exports = MarketBasketEngine;
