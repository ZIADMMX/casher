import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { vi } from 'vitest';
import KitchenDisplayPage from '../../src/pages/KitchenDisplayPage.jsx';
import * as salesApi from '../../src/api/sales.js';
import * as printingApi from '../../src/api/printing.js';
import { playSuccessBeep } from '../../src/utils/beep.js';

vi.mock('../../src/api/sales.js', () => ({
  getKitchenOrders: Object.assign(vi.fn(), { isAvailable: () => true }),
  updateKitchenOrderStatus: vi.fn().mockResolvedValue({}),
}));
vi.mock('../../src/api/printing.js', () => ({ printKitchenTicket: vi.fn().mockResolvedValue({ printed: ['المطبخ'], failed: [] }) }));
vi.mock('../../src/utils/beep.js', () => ({ playSuccessBeep: vi.fn(), playErrorBeep: vi.fn() }));
vi.mock('../../src/contexts/SettingsContext.jsx', () => ({ useSettings: () => ({ settings: {} }) }));

const now = () => new Date().toISOString().replace('T', ' ').slice(0, 19);
const order = (id, extra = {}) => ({
  id, key: `round-${id}`, round_id: id, round_no: 1, table_name: `طاولة ${id}`, order_mode: 'dine_in', kitchen_status: 'new', created_at: now(), items: [{ quantity: 1, product_name: 'برجر', modifiers: [] }], ...extra,
});

describe('kitchen screen', () => {
  beforeEach(() => vi.clearAllMocks());

  it('does not beep for the queue it finds on opening, beeps once for a new order, and reprints a ticket', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    salesApi.getKitchenOrders.mockResolvedValue([order(1)]);
    render(<KitchenDisplayPage />);
    await screen.findByText(/طاولة 1/);
    expect(playSuccessBeep).not.toHaveBeenCalled();

    salesApi.getKitchenOrders.mockResolvedValue([order(1), order(2)]);
    await act(async () => { await vi.advanceTimersByTimeAsync(10_500); });
    await screen.findByText(/طاولة 2/);
    expect(playSuccessBeep).toHaveBeenCalledTimes(1);

    await act(async () => { await vi.advanceTimersByTimeAsync(10_500); }); // same orders again: no more beeps
    expect(playSuccessBeep).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getAllByRole('button', { name: 'إعادة طباعة التذكرة' })[0]);
    await waitFor(() => expect(printingApi.printKitchenTicket).toHaveBeenCalledWith({ roundId: 1 }));
    vi.useRealTimers();
  });

  it('reprints a sale order by its sale id and shows a printer failure', async () => {
    salesApi.getKitchenOrders.mockResolvedValue([{ id: 7, key: 'sale-7', order_mode: 'takeaway', kitchen_status: 'new', created_at: now(), items: [{ quantity: 2, product_name: 'شاي' }] }]);
    printingApi.printKitchenTicket.mockResolvedValue({ printed: [], failed: [{ station: 'المطبخ', error: 'الطابعة مش متصلة' }] });
    render(<KitchenDisplayPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'إعادة طباعة التذكرة' }));
    await waitFor(() => expect(printingApi.printKitchenTicket).toHaveBeenCalledWith({ saleId: 7 }));
    expect(await screen.findByText(/الطابعة مش متصلة/)).toBeInTheDocument();
  });
});
