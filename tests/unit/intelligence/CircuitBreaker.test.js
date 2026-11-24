const { CircuitBreaker } = require('../../../electron/services/intelligence/domain/CircuitBreaker');

describe('CircuitBreaker Domain Model', () => {
  let breaker;

  beforeEach(() => {
    breaker = new CircuitBreaker({
      failureThreshold: 2,
      resetTimeoutMs: 1000,
      executionTimeoutMs: 100,
    });
  });

  test('successfully executes normal operations in CLOSED state', async () => {
    const result = await breaker.execute(
      () => 'success',
      () => 'fallback'
    );
    expect(result).toBe('success');
    expect(breaker.state).toBe('CLOSED');
  });

  test('trips to OPEN state after consecutive failures and returns fallback', async () => {
    const failingAction = () => {
      throw new Error('Database connection failed');
    };

    // First failure: remains CLOSED
    const res1 = await breaker.execute(failingAction, () => 'fallback-1');
    expect(res1).toBe('fallback-1');
    expect(breaker.state).toBe('CLOSED');

    // Second failure: trips to OPEN
    const res2 = await breaker.execute(failingAction, () => 'fallback-2');
    expect(res2).toBe('fallback-2');
    expect(breaker.state).toBe('OPEN');

    // Third call: fast-fails immediately without running action
    let actionRun = false;
    const res3 = await breaker.execute(
      () => {
        actionRun = true;
        return 'should-not-run';
      },
      () => 'circuit-open-fallback'
    );

    expect(actionRun).toBe(false);
    expect(res3).toBe('circuit-open-fallback');
  });

  test('recovers through HALF_OPEN state after reset timeout expires', async () => {
    // Force OPEN state
    breaker.state = 'OPEN';
    breaker.lastFailureTime = Date.now() - 2000; // 2 seconds ago (timeout is 1000ms)

    // Next call should enter HALF_OPEN and succeed -> transitions back to CLOSED
    const result = await breaker.execute(
      () => 'recovered',
      () => 'fallback'
    );

    expect(result).toBe('recovered');
    expect(breaker.state).toBe('CLOSED');
    expect(breaker.failureCount).toBe(0);
  });

  test('times out long-running tasks and returns fallback', async () => {
    const slowTask = () => new Promise((resolve) => setTimeout(resolve, 300)); // > 100ms timeout
    const result = await breaker.execute(slowTask, (err) => `timeout-caught: ${err.message}`);

    expect(result).toContain('Operation timed out');
  });
});
