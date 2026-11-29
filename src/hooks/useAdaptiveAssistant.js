import { useCallback, useEffect, useState } from 'react';
import * as aiApi from '../api/ai.js';

/**
 * Custom React hook to interact with the Adaptive Intelligence system.
 * Works seamlessly in both Electron desktop and web/preview modes.
 *
 * @param {Object} [options]
 * @param {string} [options.currentScreen] Current screen or route name to track pageviews automatically
 * @param {number} [options.userId] Current admin user ID
 */
export function useAdaptiveAssistant({ currentScreen = null, userId = null } = {}) {
  const [recommendations, setRecommendations] = useState([]);
  const [isLoadingRecs, setIsLoadingRecs] = useState(false);

  /**
   * Safely track an interaction
   */
  const track = useCallback(
    (actionType, entityType = null, entityId = null, metadata = {}) => {
      try {
        if (aiApi.trackAdaptiveEvent.isAvailable()) {
          aiApi.trackAdaptiveEvent({
            userId,
            actionType,
            entityType,
            entityId,
            metadata,
          });
        }
      } catch (err) {
        // Telemetry must never crash the UI
        console.debug('[AdaptiveHook] Telemetry suppressed:', err);
      }
    },
    [userId]
  );

  /**
   * Fetch recommendations tailored to admin habits
   */
  const fetchRecommendations = useCallback(
    async (limit = 5) => {
      if (!aiApi.getAdaptiveRecommendations.isAvailable()) return [];

      setIsLoadingRecs(true);
      try {
        const res = await aiApi.getAdaptiveRecommendations({
          userId,
          currentAction: currentScreen,
          limit,
        });
        const items = Array.isArray(res) ? res : [];
        setRecommendations(items);
        return items;
      } catch (err) {
        console.warn('[AdaptiveHook] Failed to load recommendations:', err);
        return [];
      } finally {
        setIsLoadingRecs(false);
      }
    },
    [userId, currentScreen]
  );

  /**
   * Check if a financial/operational metric is an anomaly
   */
  const checkAnomaly = useCallback(
    async ({ actionType, entityType = null, value, metricField = 'amount' }) => {
      if (!aiApi.checkAdaptiveAnomaly.isAvailable()) {
        return { isAnomaly: false, severity: 'none' };
      }

      try {
        return await aiApi.checkAdaptiveAnomaly({
          actionType,
          entityType,
          value: Number(value),
          metricField,
        });
      } catch (err) {
        console.warn('[AdaptiveHook] Anomaly check suppressed:', err);
        return { isAnomaly: false, severity: 'none' };
      }
    },
    []
  );

  // Automatically track screen transition if provided
  useEffect(() => {
    if (currentScreen) {
      track(`nav:${currentScreen}`, 'page', currentScreen);
      fetchRecommendations();
    }
  }, [currentScreen, track, fetchRecommendations]);

  return {
    track,
    recommendations,
    isLoadingRecs,
    fetchRecommendations,
    checkAnomaly,
  };
}

export default useAdaptiveAssistant;
