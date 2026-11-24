/**
 * AnomalyDetector
 * 
 * Provides robust statistical anomaly detection using both Z-Score (standard normal)
 * and Interquartile Range (IQR) for skewed retail/financial distributions.
 * 
 * Clean Domain Model: Zero external dependencies, pure mathematics, complete edge-case handling.
 */
class AnomalyDetector {
  /**
   * @param {Object} [options]
   * @param {number} [options.thresholdZ=2.5] Z-score threshold for anomaly flag
   * @param {number} [options.iqrMultiplier=1.5] IQR multiplier for outlier bounds
   * @param {number} [options.minSampleSize=8] Minimum historical samples required before flagging
   */
  constructor({
    thresholdZ = 2.5,
    iqrMultiplier = 1.5,
    minSampleSize = 8,
  } = {}) {
    this.thresholdZ = Math.max(1.0, thresholdZ);
    this.iqrMultiplier = Math.max(1.0, iqrMultiplier);
    this.minSampleSize = Math.max(3, minSampleSize);
  }

  /**
   * Calculate basic descriptive statistics
   * @param {Array<number>} values
   * @returns {{ isReliable: boolean, count: number, mean: number, stdDev: number, min: number, max: number }}
   */
  calculateDescriptiveStats(values) {
    const cleanValues = (Array.isArray(values) ? values : [])
      .map(Number)
      .filter((v) => typeof v === 'number' && !Number.isNaN(v) && Number.isFinite(v));

    if (cleanValues.length < this.minSampleSize) {
      return { isReliable: false, count: cleanValues.length, mean: 0, stdDev: 0, min: 0, max: 0 };
    }

    const n = cleanValues.length;
    const mean = cleanValues.reduce((acc, v) => acc + v, 0) / n;
    const variance = cleanValues.reduce((acc, v) => acc + Math.pow(v - mean, 2), 0) / (n - 1);
    const stdDev = Math.sqrt(Math.max(0, variance));

    return {
      isReliable: true,
      count: n,
      mean: Number(mean.toFixed(2)),
      stdDev: Number(stdDev.toFixed(2)),
      min: Math.min(...cleanValues),
      max: Math.max(...cleanValues),
    };
  }

  /**
   * Calculate quartile statistics (Q1, Median, Q3, IQR)
   * @param {Array<number>} values
   */
  calculateQuartiles(values) {
    const cleanValues = (Array.isArray(values) ? values : [])
      .map(Number)
      .filter((v) => typeof v === 'number' && !Number.isNaN(v) && Number.isFinite(v))
      .sort((a, b) => a - b);

    if (cleanValues.length < this.minSampleSize) {
      return { isReliable: false, q1: 0, median: 0, q3: 0, iqr: 0 };
    }

    const getPercentile = (p) => {
      const idx = (cleanValues.length - 1) * p;
      const lower = Math.floor(idx);
      const upper = Math.ceil(idx);
      const weight = idx - lower;
      return cleanValues[lower] * (1 - weight) + cleanValues[upper] * weight;
    };

    const q1 = getPercentile(0.25);
    const median = getPercentile(0.50);
    const q3 = getPercentile(0.75);
    const iqr = Math.max(0, q3 - q1);

    return {
      isReliable: true,
      q1: Number(q1.toFixed(2)),
      median: Number(median.toFixed(2)),
      q3: Number(q3.toFixed(2)),
      iqr: Number(iqr.toFixed(2)),
    };
  }

  /**
   * Test if a given value is an anomaly via Z-score
   *
   * @param {number} value
   * @param {Array<number>} history
   * @returns {{ isAnomaly: boolean, zScore: number, isReliable: boolean, expectedRange?: { min: number, max: number }, reason?: string }}
   */
  checkZScore(value, history) {
    const num = Number(value);
    if (typeof num !== 'number' || Number.isNaN(num) || !Number.isFinite(num)) {
      return { isAnomaly: false, zScore: 0, isReliable: false, reason: 'INVALID_INPUT' };
    }

    const stats = this.calculateDescriptiveStats(history);
    if (!stats.isReliable) {
      return { isAnomaly: false, zScore: 0, isReliable: false, reason: 'INSUFFICIENT_DATA' };
    }

    if (stats.stdDev === 0) {
      // All historical values are identical
      const isIdentical = num === stats.mean;
      return {
        isAnomaly: !isIdentical,
        zScore: isIdentical ? 0 : 999,
        isReliable: true,
        expectedRange: { min: stats.mean, max: stats.mean },
        reason: isIdentical ? 'IDENTICAL' : 'ZERO_DEVIATION_MISMATCH',
      };
    }

    const z = Math.abs((num - stats.mean) / stats.stdDev);
    const isAnomaly = z > this.thresholdZ;

    return {
      isAnomaly,
      zScore: Number(z.toFixed(2)),
      isReliable: true,
      expectedRange: {
        min: Number(Math.max(0, stats.mean - this.thresholdZ * stats.stdDev).toFixed(2)),
        max: Number((stats.mean + this.thresholdZ * stats.stdDev).toFixed(2)),
      },
      mean: stats.mean,
      stdDev: stats.stdDev,
    };
  }

  /**
   * Test if a given value is an outlier via IQR
   *
   * @param {number} value
   * @param {Array<number>} history
   * @returns {{ isAnomaly: boolean, isReliable: boolean, bounds?: { lower: number, upper: number }, reason?: string }}
   */
  checkIQR(value, history) {
    const num = Number(value);
    if (typeof num !== 'number' || Number.isNaN(num) || !Number.isFinite(num)) {
      return { isAnomaly: false, isReliable: false, reason: 'INVALID_INPUT' };
    }

    const quartiles = this.calculateQuartiles(history);
    if (!quartiles.isReliable) {
      return { isAnomaly: false, isReliable: false, reason: 'INSUFFICIENT_DATA' };
    }

    const lowerBound = Number((quartiles.q1 - this.iqrMultiplier * quartiles.iqr).toFixed(2));
    const upperBound = Number((quartiles.q3 + this.iqrMultiplier * quartiles.iqr).toFixed(2));

    const isAnomaly = num < lowerBound || num > upperBound;

    return {
      isAnomaly,
      isReliable: true,
      bounds: { lower: lowerBound, upper: upperBound },
      median: quartiles.median,
      iqr: quartiles.iqr,
    };
  }

  /**
   * Comprehensive check combining Z-Score and IQR for high-precision detection
   *
   * @param {number} value The current value (e.g. invoice total)
   * @param {Array<number>} history Historical values for comparison
   * @param {Object} [meta] Contextual metadata
   * @returns {{ isAnomaly: boolean, severity: 'none'|'low'|'medium'|'high', message?: string }}
   */
  evaluateMetric(value, history, meta = {}) {
    const zResult = this.checkZScore(value, history);
    const iqrResult = this.checkIQR(value, history);

    if (!zResult.isReliable && !iqrResult.isReliable) {
      return { isAnomaly: false, severity: 'none', reason: 'INSUFFICIENT_DATA' };
    }

    const num = Number(value);
    const isZAnomaly = zResult.isAnomaly;
    const isIQRAnomaly = iqrResult.isAnomaly;

    if (isZAnomaly && isIQRAnomaly) {
      // Both tests agree: High severity anomaly
      const isHigher = num > (zResult.mean || 0);
      return {
        isAnomaly: true,
        severity: 'high',
        zScore: zResult.zScore,
        direction: isHigher ? 'ABOVE_NORMAL' : 'BELOW_NORMAL',
        expectedRange: zResult.expectedRange,
        message: isHigher
          ? `القيمة المدخلة (${num}) أعلى بكثير من النطاق المعتاد (${zResult.expectedRange?.max})`
          : `القيمة المدخلة (${num}) أقل بكثير من النطاق المعتاد (${zResult.expectedRange?.min})`,
      };
    }

    if (isIQRAnomaly) {
      // Moderate outlier
      return {
        isAnomaly: true,
        severity: 'medium',
        bounds: iqrResult.bounds,
        message: `القيمة (${num}) تقع خارج النطاق الربيعي المعتاد [${iqrResult.bounds?.lower} - ${iqrResult.bounds?.upper}]`,
      };
    }

    return { isAnomaly: false, severity: 'none' };
  }
}

module.exports = { AnomalyDetector };
