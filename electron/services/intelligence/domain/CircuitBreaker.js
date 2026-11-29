const { logWarn } = require('../../logger.service');
/**
 * CircuitBreaker
 * 
 * Protects host application threads from algorithm crashes, timeouts, or high latency.
 * Implements 3 states: CLOSED, OPEN, HALF_OPEN.
 * 
 * Clean Domain Model: Thread-safe, non-blocking fallback guarantee.
 */
class CircuitBreaker {
  /**
   * @param {Object} [options]
   * @param {number} [options.failureThreshold=3] Consecutive failures before opening circuit
   * @param {number} [options.resetTimeoutMs=15000] Time in milliseconds before attempting recovery (HALF_OPEN)
   * @param {number} [options.executionTimeoutMs=500] Maximum allowed execution time per run before timing out
   */
  constructor({
    failureThreshold = 3,
    resetTimeoutMs = 15000,
    executionTimeoutMs = 500,
  } = {}) {
    this.failureThreshold = Math.max(1, failureThreshold);
    this.resetTimeoutMs = Math.max(1000, resetTimeoutMs);
    this.executionTimeoutMs = Math.max(50, executionTimeoutMs);

    this.state = 'CLOSED';
    this.failureCount = 0;
    this.lastFailureTime = 0;
  }

  /**
   * Execute a synchronous operation wrapped in the circuit breaker
   *
   * @template T
   * @param {() => T} action Primary synchronous operation
   * @param {(() => T)|T} fallback Safe default returned if circuit is OPEN or action fails
   * @returns {T}
   */
  executeSync(action, fallback) {
    const now = Date.now();

    if (this.state === 'OPEN') {
      if (now - this.lastFailureTime > this.resetTimeoutMs) {
        this.state = 'HALF_OPEN';
      } else {
        return typeof fallback === 'function' ? fallback() : fallback;
      }
    }

    try {
      const result = action();
      this._onSuccess();
      return result;
    } catch (err) {
      this._onFailure(err);
      return typeof fallback === 'function' ? fallback(err) : fallback;
    }
  }

  /**
   * Execute an operation wrapped in the circuit breaker
   *
   * @template T
   * @param {() => Promise<T>|T} action Primary operation
   * @param {() => T} fallback Safe default returned if circuit is OPEN or action fails
   * @returns {Promise<T>}
   */
  async execute(action, fallback) {
    const now = Date.now();

    if (this.state === 'OPEN') {
      if (now - this.lastFailureTime > this.resetTimeoutMs) {
        this.state = 'HALF_OPEN';
      } else {
        // Fast-fail: Circuit open, return fallback immediately
        return typeof fallback === 'function' ? fallback() : fallback;
      }
    }

    try {
      const result = await this._runWithTimeout(action, this.executionTimeoutMs);
      this._onSuccess();
      return result;
    } catch (err) {
      this._onFailure(err);
      return typeof fallback === 'function' ? fallback(err) : fallback;
    }
  }

  _runWithTimeout(action, timeoutMs) {
    return new Promise((resolve, reject) => {
      let timer = null;
      let settled = false;

      timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          reject(new Error(`Operation timed out after ${timeoutMs}ms`));
        }
      }, timeoutMs);

      Promise.resolve()
        .then(() => action())
        .then((res) => {
          if (!settled) {
            settled = true;
            clearTimeout(timer);
            resolve(res);
          }
        })
        .catch((err) => {
          if (!settled) {
            settled = true;
            clearTimeout(timer);
            reject(err);
          }
        });
    });
  }

  _onSuccess() {
    this.failureCount = 0;
    this.state = 'CLOSED';
  }

  _onFailure(err) {
    this.failureCount++;
    this.lastFailureTime = Date.now();

    if (this.state === 'HALF_OPEN' || this.failureCount >= this.failureThreshold) {
      this.state = 'OPEN';
      logWarn(`[CircuitBreaker] Circuit TRIPPED to OPEN state. Error: ${err?.message || err}`);
    }
  }

  reset() {
    this.state = 'CLOSED';
    this.failureCount = 0;
    this.lastFailureTime = 0;
  }
}

module.exports = CircuitBreaker;
module.exports.CircuitBreaker = CircuitBreaker;
