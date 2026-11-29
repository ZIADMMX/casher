import { useEffect, useState, useCallback, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import * as systemApi from '../api/system.js';

/**
 * useRealtimeSync Hook
 * -------------------
 * Real-time LAN/Wi-Fi synchronizer for Kashiear multi-cashier setups.
 * Listens for WebSocket push events (< 10ms) emitted from the Master LAN Server:
 * - INVENTORY_MUTATED: stock changes, transfers, deductions
 * - SALE_COMPLETED: new sales completed on any terminal
 * - SHIFT_MUTATED: shift opened, closed, or cash expense taken
 * - RETURN_COMPLETED: returns or refunds processed
 *
 * Automatically invalidates relevant React Query caches and notifies local views
 * without requiring manual screen refreshes.
 */
export function useRealtimeSync() {
  const queryClient = useQueryClient();
  const [realtimeState, setRealtimeState] = useState({
    isConnected: false,
    mode: 'idle', // 'master' | 'client' | 'idle'
    clientCount: 0,
    lastEvent: null,
    lastEventAt: null,
  });

  const queryClientRef = useRef(queryClient);
  useEffect(() => { queryClientRef.current = queryClient; });

  // Handler for all incoming typed events
  const handleIncomingEvent = useCallback((event) => {
    if (!event || !event.type) return;

    setRealtimeState((prev) => ({
      ...prev,
      isConnected: true,
      lastEvent: event,
      lastEventAt: Date.now(),
    }));

    const { type, data } = event;
    const qc = queryClientRef.current;

    switch (type) {
      case 'INVENTORY_MUTATED':
        // Invalidate product queries across all POS screens & stock lists
        qc.invalidateQueries({ queryKey: ['products'] });
        qc.invalidateQueries({ queryKey: ['pos-products'] });
        qc.invalidateQueries({ queryKey: ['inventory'] });
        break;

      case 'SALE_COMPLETED':
        // Invalidate products, sales totals, reports, and shifts
        qc.invalidateQueries({ queryKey: ['products'] });
        qc.invalidateQueries({ queryKey: ['sales'] });
        qc.invalidateQueries({ queryKey: ['todaySales'] });
        qc.invalidateQueries({ queryKey: ['shifts'] });
        qc.invalidateQueries({ queryKey: ['currentShift'] });
        break;

      case 'SHIFT_MUTATED':
        // Invalidate live shift totals & current active shift
        qc.invalidateQueries({ queryKey: ['shifts'] });
        qc.invalidateQueries({ queryKey: ['currentShift'] });
        break;

      case 'RETURN_COMPLETED':
        // Invalidate products, returns, and sales
        qc.invalidateQueries({ queryKey: ['products'] });
        qc.invalidateQueries({ queryKey: ['returns'] });
        qc.invalidateQueries({ queryKey: ['sales'] });
        break;

      case 'KITCHEN_ORDER_DISPATCHED':
        // Instant update for restaurant kitchen display systems
        qc.invalidateQueries({ queryKey: ['kitchenOrders'] });
        qc.invalidateQueries({ queryKey: ['kitchen'] });
        qc.invalidateQueries({ queryKey: ['tables'] });
        break;

      case 'FRAUD_ALERT_DISPATCHED':
        // Instant silent notification for store owner / admin
        qc.invalidateQueries({ queryKey: ['fraudAlerts'] });
        qc.invalidateQueries({ queryKey: ['audit'] });
        break;

      case 'SUBSCRIBER_CONNECTED':
      case 'CONNECTION_ESTABLISHED':
        setRealtimeState((prev) => ({ ...prev, isConnected: true }));
        break;

      default:
        break;
    }

    // Dispatch DOM CustomEvent for non-ReactQuery components
    try {
      if (typeof window !== 'undefined' && window.dispatchEvent) {
        window.dispatchEvent(new CustomEvent('lan:realtime-event', { detail: event }));
      }
    } catch { /* a listener failing must not break the sync */ }
  }, []);

  // Poll connection status periodically (every 10s)
  const refreshStatus = useCallback(async () => {
    try {
      if (systemApi.getLanRealtimeStatus.isAvailable()) {
        const status = await systemApi.getLanRealtimeStatus();
        const isMaster = Boolean(status?.broadcaster?.isActive);
        const isSubscriber = Boolean(status?.subscriber?.isConnected);
        const isConnected = isMaster || isSubscriber;
        const mode = isMaster ? 'master' : isSubscriber ? 'client' : 'idle';
        const clientCount = status?.broadcaster?.clientCount || 0;

        setRealtimeState((prev) => ({
          ...prev,
          isConnected,
          mode,
          clientCount,
        }));
      }
    } catch {
      // In standalone or test DOM environments
    }
  }, []);

  useEffect(() => {
    refreshStatus();
    const interval = setInterval(refreshStatus, 10000);
    return () => clearInterval(interval);
  }, [refreshStatus]);

  // Subscribe to real-time events from Electron preload bridge
  useEffect(() => {
    let unsubscribe = () => {};
    try {
      if (systemApi.onLanRealtimeEvent.isAvailable()) {
        unsubscribe = systemApi.onLanRealtimeEvent(handleIncomingEvent);
      }
    } catch {
      // Bridge unavailable
    }

    return () => {
      if (typeof unsubscribe === 'function') {
        unsubscribe();
      }
    };
  }, [handleIncomingEvent]);

  return realtimeState;
}

export default useRealtimeSync;
