const { logWarn } = require('../logger.service');
const { TelemetryStore } = require('./infrastructure/TelemetryStore');
const { FrecencyScorer } = require('./domain/FrecencyScorer');
const { MarkovWorkflowPredictor } = require('./domain/MarkovWorkflowPredictor');
const { AnomalyDetector } = require('./domain/AnomalyDetector');
const { CircuitBreaker } = require('./domain/CircuitBreaker');

/**
 * AdaptiveEngine
 * 
 * Orchestrator and Facade for the intelligent adaptive assistant system.
 * Unifies telemetry tracking, routine learning, next-best-action prediction,
 * and statistical anomaly detection behind a resilient, clean API.
 */
class AdaptiveEngine {
  /**
   * @param {Object} [dependencies]
   * @param {TelemetryStore} [dependencies.telemetryStore]
   * @param {FrecencyScorer} [dependencies.frecencyScorer]
   * @param {MarkovWorkflowPredictor} [dependencies.markovPredictor]
   * @param {AnomalyDetector} [dependencies.anomalyDetector]
   * @param {CircuitBreaker} [dependencies.circuitBreaker]
   */
  constructor({
    telemetryStore = new TelemetryStore(),
    frecencyScorer = new FrecencyScorer(),
    markovPredictor = new MarkovWorkflowPredictor(),
    anomalyDetector = new AnomalyDetector(),
    circuitBreaker = new CircuitBreaker(),
  } = {}) {
    this.telemetryStore = telemetryStore;
    this.frecencyScorer = frecencyScorer;
    this.markovPredictor = markovPredictor;
    this.anomalyDetector = anomalyDetector;
    this.circuitBreaker = circuitBreaker;

    this.isTrained = false;
  }

  /**
   * Track an admin interaction.
   * Completely safe and non-blocking: guaranteed never to throw or disrupt UI/POS.
   *
   * @param {Object} event
   * @param {number|null} [event.userId]
   * @param {string} event.actionType
   * @param {string} [event.entityType]
   * @param {string|number} [event.entityId]
   * @param {Object} [event.metadata]
   */
  trackEvent(event) {
    try {
      this.telemetryStore.recordEvent(event);
    } catch (err) {
      logWarn('[AdaptiveEngine] Error tracking event:', err?.message || err);
    }
  }

  /**
   * Train or refresh workflow models from historical telemetry
   * @param {Object} [options]
   * @param {number|null} [options.userId]
   */
  refreshModels({ userId = null } = {}) {
    return this.circuitBreaker.execute(
      () => {
        const pairs = this.telemetryStore.getSequentialPairs({
          userId,
          maxIntervalSeconds: 600,
          limit: 1500,
        });

        this.markovPredictor.train(pairs);
        this.isTrained = true;
        return { success: true, pairsLearned: pairs.length };
      },
      () => ({ success: false, fallback: true })
    );
  }

  /**
   * Get intelligent recommendations for the admin.
   * Merges:
   * 1. Next predicted steps (Markov transition)
   * 2. Frequent & recent actions contextual to the current time/day (Frecency)
   *
   * @param {Object} options
   * @param {number|null} [options.userId]
   * @param {string|null} [options.currentAction] Currently active screen/action
   * @param {number} [options.limit=5]
   * @returns {Promise<Array<{ action: string, type: 'predicted_next'|'frecency_routine', confidence: number }>>}
   */
  async getSmartRecommendations({ userId = null, currentAction = null, limit = 5 } = {}) {
    return this.circuitBreaker.execute(
      async () => {
        const recommendations = [];
        const seenActions = new Set();

        // 1. Next best action from Markov prediction
        if (currentAction) {
          const predicted = this.markovPredictor.predictNext(currentAction, 3);
          for (const item of predicted) {
            seenActions.add(item.nextAction);
            recommendations.push({
              action: item.nextAction,
              type: 'predicted_next',
              confidence: Math.round(item.probability * 100),
            });
          }
        }

        // 2. Frecency-based routine actions (contextual to now)
        const recentEvents = this.telemetryStore.getRecentEvents({
          userId,
          limit: 300,
        });

        const actionsMap = {};
        for (const ev of recentEvents) {
          if (!actionsMap[ev.actionType]) {
            actionsMap[ev.actionType] = [];
          }
          actionsMap[ev.actionType].push(ev.createdAt);
        }

        const rankedFrecency = this.frecencyScorer.rankActions(actionsMap, {
          now: new Date(),
          topK: limit,
        });

        for (const item of rankedFrecency) {
          if (!seenActions.has(item.action) && recommendations.length < limit) {
            seenActions.add(item.action);
            recommendations.push({
              action: item.action,
              type: 'frecency_routine',
              confidence: item.relativeConfidence,
            });
          }
        }

        return recommendations.slice(0, limit);
      },
      () => [] // Safe fallback: empty list
    );
  }

  /**
   * Verify if a proposed transaction amount/metric is an anomaly before committing.
   *
   * @param {Object} options
   * @param {string} options.actionType
   * @param {string} [options.entityType]
   * @param {number} options.value
   * @param {string} [options.metricField='amount']
   * @returns {Promise<{ isAnomaly: boolean, severity: string, message?: string }>}
   */
  async checkMetricAnomaly({ actionType, entityType = null, value, metricField = 'amount' }) {
    return this.circuitBreaker.execute(
      async () => {
        const history = this.telemetryStore.getNumericHistory({
          actionType,
          entityType,
          metricField,
          limit: 100,
        });

        return this.anomalyDetector.evaluateMetric(value, history);
      },
      () => ({ isAnomaly: false, severity: 'none', fallback: true }) // Safe fallback
    );
  }

  /**
   * Maintenance prune
   */
  pruneHistory(options) {
    return this.telemetryStore.prune(options);
  }
}

// Singleton instance for runtime convenience
const adaptiveEngine = new AdaptiveEngine();

module.exports = {
  AdaptiveEngine,
  adaptiveEngine,
};
