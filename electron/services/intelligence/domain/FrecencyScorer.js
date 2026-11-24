/**
 * FrecencyScorer
 * 
 * Computes frequency and recency scores with contextual time-of-day / day-of-week affinity.
 * Based on exponential half-life decay (similar to Mozilla/Chrome URL bar and smart OS launchers).
 * 
 * Clean Domain Model: Pure calculations, zero external dependencies, 100% deterministic & testable.
 */
class FrecencyScorer {
  /**
   * @param {Object} [options]
   * @param {number} [options.halfLifeDays=7] Days after which an action's weight is halved
   * @param {number} [options.timeAffinityBoost=1.35] Multiplier if action matches current time period
   * @param {number} [options.dayAffinityBoost=1.20] Multiplier if action matches current day of week
   */
  constructor({
    halfLifeDays = 7,
    timeAffinityBoost = 1.35,
    dayAffinityBoost = 1.20,
  } = {}) {
    this.halfLifeDays = Math.max(0.1, halfLifeDays);
    this.timeAffinityBoost = Math.max(1.0, timeAffinityBoost);
    this.dayAffinityBoost = Math.max(1.0, dayAffinityBoost);
    this.decayConstant = Math.LN2 / (this.halfLifeDays * 24 * 3600 * 1000);
  }

  /**
   * Classify timestamp into a time-of-day bucket
   * @param {Date} date
   * @returns {'morning'|'afternoon'|'evening'|'night'}
   */
  getTimeBucket(date) {
    const hours = date.getHours();
    if (hours >= 6 && hours < 12) return 'morning';
    if (hours >= 12 && hours < 17) return 'afternoon';
    if (hours >= 17 && hours < 23) return 'evening';
    return 'night';
  }

  /**
   * Compute single event decay weight relative to a reference time
   * @param {Date|number|string} eventTime
   * @param {Date} referenceTime
   * @returns {number} decayed weight (0 < weight <= 1)
   */
  calculateWeight(eventTime, referenceTime = new Date()) {
    const evDate = new Date(eventTime);
    if (Number.isNaN(evDate.getTime())) return 0;

    const deltaMs = referenceTime.getTime() - evDate.getTime();
    if (deltaMs < 0) {
      // Event timestamp in future (clock skew); treat as current
      return 1.0;
    }

    return Math.exp(-this.decayConstant * deltaMs);
  }

  /**
   * Score an action given its occurrence history and current context
   *
   * @param {Array<Date|string|number>} occurrences Timestamps of when this action occurred
   * @param {Object} [context]
   * @param {Date} [context.now=new Date()] Current reference time
   * @returns {number} Calculated raw score
   */
  scoreAction(occurrences, context = {}) {
    if (!Array.isArray(occurrences) || occurrences.length === 0) return 0;

    const now = context.now instanceof Date ? context.now : new Date();
    const currentBucket = this.getTimeBucket(now);
    const currentDay = now.getDay();

    let totalScore = 0;

    for (const ts of occurrences) {
      const evDate = new Date(ts);
      if (Number.isNaN(evDate.getTime())) continue;

      let weight = this.calculateWeight(evDate, now);

      // Contextual time-of-day boost
      if (this.getTimeBucket(evDate) === currentBucket) {
        weight *= this.timeAffinityBoost;
      }

      // Contextual day-of-week boost
      if (evDate.getDay() === currentDay) {
        weight *= this.dayAffinityBoost;
      }

      totalScore += weight;
    }

    return Number(totalScore.toFixed(4));
  }

  /**
   * Rank a dictionary or list of actions by frecency
   *
   * @param {Record<string, Array<Date|string|number>>} actionsMap Key: actionName, Value: array of timestamps
   * @param {Object} [options]
   * @param {Date} [options.now]
   * @param {number} [options.topK=5]
   * @returns {Array<{ action: string, score: number, relativeConfidence: number }>}
   */
  rankActions(actionsMap, { now = new Date(), topK = 5 } = {}) {
    if (!actionsMap || typeof actionsMap !== 'object') return [];

    const scores = [];
    let maxScore = 0;

    for (const [action, occurrences] of Object.entries(actionsMap)) {
      if (!action || !Array.isArray(occurrences) || occurrences.length === 0) continue;
      const score = this.scoreAction(occurrences, { now });
      if (score > 0) {
        if (score > maxScore) maxScore = score;
        scores.push({ action, score });
      }
    }

    scores.sort((a, b) => b.score - a.score);

    const results = scores.slice(0, Math.max(1, topK)).map((item) => ({
      action: item.action,
      score: item.score,
      relativeConfidence: maxScore > 0 ? Number(((item.score / maxScore) * 100).toFixed(1)) : 0,
    }));

    return results;
  }
}

module.exports = { FrecencyScorer };
