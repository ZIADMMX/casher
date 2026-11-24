/**
 * MarkovWorkflowPredictor
 * 
 * First-order Markov chain model to predict the next best action in an admin's workflow.
 * Learns transition probabilities P(NextAction | CurrentAction).
 * 
 * Clean Domain Model: Deterministic, in-memory matrix, zero dependencies.
 */
class MarkovWorkflowPredictor {
  /**
   * @param {Object} [options]
   * @param {number} [options.minConfidence=0.20] Minimum probability threshold (20%) to suggest an action
   * @param {number} [options.minTransitions=3] Minimum occurrences of current action before predicting
   */
  constructor({ minConfidence = 0.2, minTransitions = 3 } = {}) {
    this.minConfidence = Math.max(0, Math.min(1, minConfidence));
    this.minTransitions = Math.max(1, minTransitions);
    /** @type {Map<string, Map<string, number>>} */
    this.transitions = new Map();
  }

  /**
   * Train model with a list of transition pairs
   * @param {Array<{ from_action: string, to_action: string }>} pairs
   */
  train(pairs) {
    if (!Array.isArray(pairs)) return;

    for (const pair of pairs) {
      if (!pair || !pair.from_action || !pair.to_action) continue;
      const from = String(pair.from_action).trim();
      const to = String(pair.to_action).trim();
      if (!from || !to) continue;

      if (!this.transitions.has(from)) {
        this.transitions.set(from, new Map());
      }
      const targetMap = this.transitions.get(from);
      targetMap.set(to, (targetMap.get(to) || 0) + 1);
    }
  }

  /**
   * Predict the most probable next actions from a given current action
   *
   * @param {string} currentAction
   * @param {number} [limit=3]
   * @returns {Array<{ nextAction: string, probability: number, occurrences: number }>}
   */
  predictNext(currentAction, limit = 3) {
    if (!currentAction || typeof currentAction !== 'string') return [];
    const from = currentAction.trim();
    const targetMap = this.transitions.get(from);

    if (!targetMap || targetMap.size === 0) return [];

    let totalFromCurrent = 0;
    for (const count of targetMap.values()) {
      totalFromCurrent += count;
    }

    // Guard: Insufficient data threshold
    if (totalFromCurrent < this.minTransitions) {
      return [];
    }

    const predictions = [];
    for (const [nextAction, count] of targetMap.entries()) {
      const probability = count / totalFromCurrent;
      if (probability >= this.minConfidence) {
        predictions.push({
          nextAction,
          probability: Number(probability.toFixed(3)),
          occurrences: count,
        });
      }
    }

    predictions.sort((a, b) => b.probability - a.probability);
    return predictions.slice(0, Math.max(1, limit));
  }

  /**
   * Serialize transition matrix for caching
   */
  toJSON() {
    const obj = {};
    for (const [from, targetMap] of this.transitions.entries()) {
      obj[from] = Object.fromEntries(targetMap.entries());
    }
    return obj;
  }

  /**
   * Restore transition matrix from cache
   */
  fromJSON(jsonObj) {
    if (!jsonObj || typeof jsonObj !== 'object') return;
    this.transitions.clear();
    for (const [from, targetMap] of Object.entries(jsonObj)) {
      if (targetMap && typeof targetMap === 'object') {
        this.transitions.set(from, new Map(Object.entries(targetMap)));
      }
    }
  }
}

module.exports = { MarkovWorkflowPredictor };
