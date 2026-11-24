const { AnomalyDetector } = require('../../../electron/services/intelligence/domain/AnomalyDetector');

describe('AnomalyDetector Domain Model', () => {
  let detector;

  beforeEach(() => {
    detector = new AnomalyDetector({
      thresholdZ: 2.5,
      iqrMultiplier: 1.5,
      minSampleSize: 8,
    });
  });

  test('safely handles insufficient data or cold start without throwing', () => {
    const smallHistory = [100, 110, 105]; // Only 3 samples, min is 8
    const result = detector.checkZScore(500, smallHistory);

    expect(result.isReliable).toBe(false);
    expect(result.isAnomaly).toBe(false);
    expect(result.reason).toBe('INSUFFICIENT_DATA');
  });

  test('safely handles invalid inputs without crashing', () => {
    expect(detector.checkZScore('invalid', [1, 2, 3, 4, 5, 6, 7, 8])).toEqual(
      expect.objectContaining({ isAnomaly: false, reason: 'INVALID_INPUT' })
    );
    expect(detector.checkIQR(NaN, [1, 2, 3, 4, 5, 6, 7, 8])).toEqual(
      expect.objectContaining({ isAnomaly: false, reason: 'INVALID_INPUT' })
    );
  });

  test('detects extreme outliers with high Z-score', () => {
    // History with mean ~100, stdDev ~10
    const history = [95, 100, 105, 98, 102, 101, 99, 104, 96, 100];
    
    // Normal value (within 2.5 standard deviations)
    const normalCheck = detector.checkZScore(105, history);
    expect(normalCheck.isAnomaly).toBe(false);

    // Extreme value (e.g., extra zero typo: 1000 instead of 100)
    const outlierCheck = detector.checkZScore(1000, history);
    expect(outlierCheck.isAnomaly).toBe(true);
    expect(outlierCheck.zScore).toBeGreaterThan(10);
  });

  test('detects IQR outliers on skewed data distributions', () => {
    // Skewed retail ticket sizes
    const history = [20, 25, 22, 28, 30, 24, 26, 35, 29, 21];
    const normal = detector.checkIQR(32, history);
    expect(normal.isAnomaly).toBe(false);

    const extreme = detector.checkIQR(150, history);
    expect(extreme.isAnomaly).toBe(true);
    expect(extreme.bounds.upper).toBeLessThan(150);
  });

  test('evaluates overall metric with Arabic localized warnings and severity', () => {
    const history = [100, 105, 95, 102, 98, 101, 99, 104, 97, 103];

    // High severity anomaly (both Z-Score and IQR flag it)
    const evalResult = detector.evaluateMetric(5000, history);
    expect(evalResult.isAnomaly).toBe(true);
    expect(evalResult.severity).toBe('high');
    expect(evalResult.direction).toBe('ABOVE_NORMAL');
    expect(evalResult.message).toContain('أعلى بكثير من النطاق المعتاد');
  });

  test('handles zero standard deviation (identical historical values) cleanly', () => {
    const identicalHistory = [50, 50, 50, 50, 50, 50, 50, 50];
    const sameVal = detector.checkZScore(50, identicalHistory);
    expect(sameVal.isAnomaly).toBe(false);

    const diffVal = detector.checkZScore(75, identicalHistory);
    expect(diffVal.isAnomaly).toBe(true);
    expect(diffVal.reason).toBe('ZERO_DEVIATION_MISMATCH');
  });
});
