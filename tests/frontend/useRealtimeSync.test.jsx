import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import React from 'react';
import { useRealtimeSync } from '../../src/hooks/useRealtimeSync.js';

describe('useRealtimeSync Hook (Frontend Real-Time Synchronizer)', () => {
  let queryClient;
  let listenerCallback;

  beforeEach(() => {
    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
      },
    });
    listenerCallback = null;

    window.electronAPI = {
      getLanRealtimeStatus: vi.fn().mockResolvedValue({
        broadcaster: { isActive: true, clientCount: 2 },
        subscriber: { isConnected: false },
      }),
      onLanRealtimeEvent: vi.fn().mockImplementation((cb) => {
        listenerCallback = cb;
        return vi.fn();
      }),
    };
  });

  const wrapper = ({ children }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );

  it('subscribes to onLanRealtimeEvent and sets master state', async () => {
    const { result } = renderHook(() => useRealtimeSync(), { wrapper });

    expect(window.electronAPI.onLanRealtimeEvent).toHaveBeenCalled();

    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });

    expect(result.current.isConnected).toBe(true);
    expect(result.current.mode).toBe('master');
    expect(result.current.clientCount).toBe(2);
  });

  it('invalidates products queries on INVENTORY_MUTATED event', async () => {
    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries');

    renderHook(() => useRealtimeSync(), { wrapper });

    expect(listenerCallback).toBeTypeOf('function');

    await act(async () => {
      listenerCallback({
        type: 'INVENTORY_MUTATED',
        data: { variantId: 10, delta: -1 },
      });
    });

    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['products'] });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['pos-products'] });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['inventory'] });
  });

  it('invalidates sales and products queries on SALE_COMPLETED event', async () => {
    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries');

    renderHook(() => useRealtimeSync(), { wrapper });

    await act(async () => {
      listenerCallback({
        type: 'SALE_COMPLETED',
        data: { saleId: 123, totalAmount: 500 },
      });
    });

    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['products'] });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['sales'] });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['todaySales'] });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['shifts'] });
  });

  it('invalidates shifts query on SHIFT_MUTATED event', async () => {
    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries');

    renderHook(() => useRealtimeSync(), { wrapper });

    await act(async () => {
      listenerCallback({
        type: 'SHIFT_MUTATED',
        data: { shiftId: 4, type: 'expense' },
      });
    });

    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['shifts'] });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['currentShift'] });
  });

  it('invalidates kitchenOrders query on KITCHEN_ORDER_DISPATCHED event', async () => {
    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries');

    renderHook(() => useRealtimeSync(), { wrapper });

    await act(async () => {
      listenerCallback({
        type: 'KITCHEN_ORDER_DISPATCHED',
        data: { saleId: 50, orderMode: 'dine_in' },
      });
    });

    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['kitchenOrders'] });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['kitchen'] });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['tables'] });
  });

  it('invalidates fraudAlerts query on FRAUD_ALERT_DISPATCHED event', async () => {
    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries');

    renderHook(() => useRealtimeSync(), { wrapper });

    await act(async () => {
      listenerCallback({
        type: 'FRAUD_ALERT_DISPATCHED',
        data: { actionType: 'manual_drawer_open' },
      });
    });

    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['fraudAlerts'] });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['audit'] });
  });
});
