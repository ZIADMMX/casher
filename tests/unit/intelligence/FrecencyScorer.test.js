const { FrecencyScorer } = require('../../../electron/services/intelligence/domain/FrecencyScorer');

describe('FrecencyScorer Domain Model', () => {
  let scorer;

  beforeEach(() => {
    scorer = new FrecencyScorer({
      halfLifeDays: 7,
      timeAffinityBoost: 1.5,
      dayAffinityBoost: 1.2,
    });
  });

  test('returns 0 score for empty or invalid occurrences', () => {
    expect(scorer.scoreAction([])).toBe(0);
    expect(scorer.scoreAction(null)).toBe(0);
    expect(scorer.scoreAction(['invalid-date-string'])).toBe(0);
  });

  test('scores recent events higher than older events (exponential decay)', () => {
    const now = new Date('2026-11-22T10:00:00Z');
    const oneDayAgo = new Date('2026-11-21T10:00:00Z');
    const eightDaysAgo = new Date('2026-11-14T10:00:00Z');

    const scoreRecent = scorer.scoreAction([oneDayAgo], { now });
    const scoreOld = scorer.scoreAction([eightDaysAgo], { now });

    expect(scoreRecent).toBeGreaterThan(scoreOld);
  });

  test('applies contextual time-of-day boost when time bucket matches', () => {
    const now = new Date('2026-11-22T09:00:00Z'); // Morning in UTC
    const sameTime = new Date('2026-11-21T09:00:00Z'); // Morning
    const eveningTime = new Date('2026-11-21T20:00:00Z'); // Evening

    const morningScore = scorer.scoreAction([sameTime], { now });
    const eveningScore = scorer.scoreAction([eveningTime], { now });

    expect(morningScore).toBeGreaterThan(eveningScore);
  });

  test('ranks multiple actions by frecency with normalized relative confidence', () => {
    const now = new Date('2026-11-22T12:00:00Z');
    const actionsMap = {
      'reports:daily_sales': [
        new Date('2026-11-22T11:30:00Z'),
        new Date('2026-11-21T11:45:00Z'),
        new Date('2026-11-20T12:00:00Z'),
      ],
      'inventory:stock_audit': [new Date('2026-11-10T12:00:00Z')],
      'settings:printers': [new Date('2026-10-01T12:00:00Z')],
    };

    const ranked = scorer.rankActions(actionsMap, { now, topK: 2 });

    expect(ranked).toHaveLength(2);
    expect(ranked[0].action).toBe('reports:daily_sales');
    expect(ranked[0].relativeConfidence).toBe(100);
    expect(ranked[1].action).toBe('inventory:stock_audit');
    expect(ranked[1].relativeConfidence).toBeLessThan(100);
  });

  test('handles future dates gracefully without negative decay or crash', () => {
    const now = new Date('2026-11-22T12:00:00Z');
    const futureDate = new Date('2026-11-25T12:00:00Z');

    const score = scorer.scoreAction([futureDate], { now });
    expect(score).toBeGreaterThan(0);
    expect(Number.isFinite(score)).toBe(true);
  });
});
