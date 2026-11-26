import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { vi } from 'vitest';
import TabToolsModal from '../../src/components/pos/TabToolsModal.jsx';
import * as tablesApi from '../../src/api/tables.js';

vi.mock('../../src/api/tables.js', () => ({
  getTables: vi.fn(),
  moveTableTab: vi.fn(),
  voidTableItem: vi.fn(),
}));

const tab = {
  id: 4, table_name: 'طاولة 1',
  items: [
    { id: 10, product_name: 'برجر', quantity: 1, unit_price: 80, paid_sale_id: null },
    { id: 11, product_name: 'شاي', quantity: 2, unit_price: 15, paid_sale_id: 99 },
  ],
};

describe('table check tools', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    tablesApi.getTables.mockResolvedValue([{ id: 1, name: 'طاولة 1', tab_id: 4 }, { id: 2, name: 'طاولة 2', tab_id: null }, { id: 3, name: 'طاولة 3', tab_id: 8 }]);
  });

  it('moves the check to a free table only', async () => {
    const onChanged = vi.fn();
    tablesApi.moveTableTab.mockResolvedValue({ ...tab, table_name: 'طاولة 2' });
    render(<TabToolsModal tab={tab} canVoid onChanged={onChanged} onClose={vi.fn()} />);
    const select = await screen.findByLabelText('الطاولة الجديدة');
    expect(Array.from(select.options).map((o) => o.textContent)).toEqual(['اختار طاولة فاضية', 'طاولة 2']);
    expect(screen.getByRole('button', { name: 'نقل' })).toBeDisabled();
    fireEvent.change(select, { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: 'نقل' }));
    await waitFor(() => expect(tablesApi.moveTableTab).toHaveBeenCalledWith(4, 2));
    expect(onChanged).toHaveBeenCalledWith(expect.objectContaining({ table_name: 'طاولة 2' }));
  });

  it('voids an unpaid item only with a reason, and shows paid items nowhere', async () => {
    tablesApi.voidTableItem.mockResolvedValue({ ...tab, items: [] });
    render(<TabToolsModal tab={tab} canVoid onChanged={vi.fn()} onClose={vi.fn()} />);
    expect(await screen.findByText(/برجر/)).toBeInTheDocument();
    expect(screen.queryByText(/شاي/)).not.toBeInTheDocument();
    const cancel = screen.getByRole('button', { name: 'إلغاء' });
    expect(cancel).toBeDisabled();
    fireEvent.change(screen.getByLabelText('سبب إلغاء برجر'), { target: { value: 'غلط في الطلب' } });
    fireEvent.click(cancel);
    await waitFor(() => expect(tablesApi.voidTableItem).toHaveBeenCalledWith(10, 'غلط في الطلب'));
  });

  it('a cashier without the right sees no void controls, and a server refusal is shown', async () => {
    const { rerender } = render(<TabToolsModal tab={tab} canVoid={false} onChanged={vi.fn()} onClose={vi.fn()} />);
    expect(await screen.findByText(/من صلاحية المدير/)).toBeInTheDocument();
    expect(screen.queryByLabelText('سبب إلغاء برجر')).not.toBeInTheDocument();

    tablesApi.voidTableItem.mockRejectedValue(new Error('الصنف ده اتدفع بالفعل'));
    rerender(<TabToolsModal tab={tab} canVoid onChanged={vi.fn()} onClose={vi.fn()} />);
    fireEvent.change(await screen.findByLabelText('سبب إلغاء برجر'), { target: { value: 'سبب كافي' } });
    fireEvent.click(screen.getByRole('button', { name: 'إلغاء' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('اتدفع بالفعل');
  });
});
