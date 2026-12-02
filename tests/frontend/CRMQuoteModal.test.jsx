import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import CRMQuoteModal from '../../src/components/crm/CRMQuoteModal.jsx';

const api = vi.hoisted(() => ({
  getCRMQuotes: vi.fn(),
  createCRMQuote: vi.fn(),
  setCRMQuoteStatus: vi.fn(),
  convertCRMQuoteToSale: vi.fn(),
  searchCRMQuoteItems: vi.fn(),
  previewCRMQuote: vi.fn(),
  printCRMQuote: vi.fn(),
}));
vi.mock('../../src/api/crm.js', () => ({
  getCRMQuotes: (...a) => api.getCRMQuotes(...a),
  createCRMQuote: (...a) => api.createCRMQuote(...a),
  setCRMQuoteStatus: (...a) => api.setCRMQuoteStatus(...a),
  convertCRMQuoteToSale: (...a) => api.convertCRMQuoteToSale(...a),
  searchCRMQuoteItems: (...a) => api.searchCRMQuoteItems(...a),
  previewCRMQuote: (...a) => api.previewCRMQuote(...a),
  printCRMQuote: (...a) => api.printCRMQuote(...a),
}));

const deal = { id: 5, title: 'تجهيز مكتب', customer_name: 'شركة النور' };
const desk = { variant_id: 1, name: 'مكتب مدير', price: 8500, stock: 6 };
const priced = (quantity, discount = 0) => ({
  lines: [{ variant_id: 1, name: 'مكتب مدير', quantity, unit_price: 8500, line_total: 8500 * quantity }],
  subtotal: 8500 * quantity, discount, total: 8500 * quantity - discount,
});

beforeEach(() => {
  Object.values(api).forEach((fn) => fn.mockReset());
  api.getCRMQuotes.mockResolvedValue([]);
  api.searchCRMQuoteItems.mockResolvedValue([desk]);
  api.previewCRMQuote.mockImplementation(({ items, discount }) => Promise.resolve(priced(items[0].quantity, discount)));
});

const addDesk = async () => {
  fireEvent.change(screen.getByLabelText('ابحث عن صنف'), { target: { value: 'مكتب' } });
  fireEvent.click(await within(await screen.findByLabelText('نتائج البحث')).findByRole('button', { name: /مكتب مدير/ }));
};

describe('CRM quote modal', () => {
  test('searches the catalog in the backend and shows its price and stock', async () => {
    render(<CRMQuoteModal opportunity={deal} onClose={() => {}} />);
    fireEvent.change(screen.getByLabelText('ابحث عن صنف'), { target: { value: 'مكتب' } });
    const result = await screen.findByRole('button', { name: /مكتب مدير/ });
    expect(api.searchCRMQuoteItems).toHaveBeenCalledWith('مكتب');
    expect(within(result).getByText(/٦/)).toHaveTextContent('متاح');
  });

  test('every price and total on screen is what the backend previewed, and the quantity stepper asks again', async () => {
    render(<CRMQuoteModal opportunity={deal} onClose={() => {}} />);
    await addDesk();
    const totals = await screen.findByLabelText('إجمالي عرض السعر');
    await waitFor(() => expect(within(totals).getByText('الإجمالي').parentElement).toHaveTextContent(/٨[٬,]?٥٠٠/));
    expect(api.previewCRMQuote).toHaveBeenLastCalledWith({ items: [{ variant_id: 1, quantity: 1 }], discount: 0 });

    fireEvent.click(screen.getByLabelText('زيادة كمية مكتب مدير'));
    await waitFor(() => expect(api.previewCRMQuote).toHaveBeenLastCalledWith({ items: [{ variant_id: 1, quantity: 2 }], discount: 0 }));
    await waitFor(() => expect(within(totals).getByText('الإجمالي').parentElement).toHaveTextContent(/١٧[٬,]?٠٠٠/));
  });

  test('adding the same item twice raises its quantity, and the minus button removes it at zero', async () => {
    render(<CRMQuoteModal opportunity={deal} onClose={() => {}} />);
    await addDesk();
    await addDesk();
    expect(await screen.findByLabelText('كمية مكتب مدير')).toHaveTextContent('٢');
    fireEvent.click(screen.getByLabelText('تقليل كمية مكتب مدير'));
    fireEvent.click(screen.getByLabelText('تقليل كمية مكتب مدير'));
    expect(screen.queryByLabelText('كمية مكتب مدير')).not.toBeInTheDocument();
  });

  test('creates the quote from the picked items without sending any price', async () => {
    api.createCRMQuote.mockResolvedValue({ id: 1 });
    render(<CRMQuoteModal opportunity={deal} onClose={() => {}} />);
    await addDesk();
    const create = screen.getByRole('button', { name: /إنشاء عرض السعر/ });
    await waitFor(() => expect(create).toBeEnabled());
    fireEvent.change(screen.getByLabelText('ملاحظات للعميل'), { target: { value: ' التسليم خلال أسبوع ' } });
    fireEvent.click(create);
    await waitFor(() => expect(api.createCRMQuote).toHaveBeenCalledWith({
      opportunity_id: 5, items: [{ variant_id: 1, quantity: 1 }], discount: 0, valid_until: undefined, notes: 'التسليم خلال أسبوع',
    }));
    expect(api.printCRMQuote).not.toHaveBeenCalled();
  });

  test('create and print saves first, then prints the new quote', async () => {
    api.createCRMQuote.mockResolvedValue({ id: 12 });
    render(<CRMQuoteModal opportunity={deal} onClose={() => {}} />);
    await addDesk();
    const button = screen.getByRole('button', { name: /إنشاء وطباعة/ });
    await waitFor(() => expect(button).toBeEnabled());
    fireEvent.click(button);
    await waitFor(() => expect(api.printCRMQuote).toHaveBeenCalledWith(12));
  });

  test('a backend refusal while previewing shows in the dialog and keeps saving disabled', async () => {
    api.previewCRMQuote.mockRejectedValue(new Error('الخصم أكبر من إجمالي عرض السعر'));
    render(<CRMQuoteModal opportunity={deal} onClose={() => {}} />);
    await addDesk();
    expect(await screen.findByRole('alert')).toHaveTextContent('الخصم');
    expect(screen.getByRole('button', { name: /إنشاء عرض السعر/ })).toBeDisabled();
  });

  test('lists earlier quotes with their status and backend total, and prints one', async () => {
    api.getCRMQuotes.mockResolvedValue([
      { id: 9, quote_number: 'Q-00009', status: 'accepted', total: 42300, valid_until: '2026-12-25' },
      { id: 8, quote_number: 'Q-00008', status: 'invoiced', total: 100, sale_id: 184 },
    ]);
    render(<CRMQuoteModal opportunity={deal} onClose={() => {}} />);
    const accepted = await screen.findByTestId('quote-9');
    expect(within(accepted).getByText('اتقبل')).toBeInTheDocument();
    expect(within(accepted).getByText(/٤٢[٬,]?٣٠٠/)).toBeInTheDocument();
    expect(within(screen.getByTestId('quote-8')).getByText(/فاتورة رقم/)).toBeInTheDocument();
    expect(within(screen.getByTestId('quote-8')).queryByRole('button', { name: 'تحويل لفاتورة' })).not.toBeInTheDocument();
    fireEvent.click(within(accepted).getByLabelText('طباعة Q-00009'));
    await waitFor(() => expect(api.printCRMQuote).toHaveBeenCalledWith(9));
  });

  test('converts to an invoice with the chosen payment method', async () => {
    api.getCRMQuotes.mockResolvedValue([{ id: 9, quote_number: 'Q-00009', status: 'accepted', total: 42300 }]);
    api.convertCRMQuoteToSale.mockResolvedValue({ saleId: 3 });
    render(<CRMQuoteModal opportunity={deal} onClose={() => {}} />);
    fireEvent.click(await within(await screen.findByTestId('quote-9')).findByRole('button', { name: 'تحويل لفاتورة' }));
    fireEvent.click(screen.getByRole('button', { name: 'بطاقة' }));
    fireEvent.click(screen.getByRole('button', { name: /تحويل لفاتورة ٤٢/ }));
    await waitFor(() => expect(api.convertCRMQuoteToSale).toHaveBeenCalledWith({ quote_id: 9, payment_method: 'card', due_date: undefined }));
  });

  test('shows the server error when converting fails', async () => {
    api.getCRMQuotes.mockResolvedValue([{ id: 9, quote_number: 'Q-00009', status: 'sent', total: 100 }]);
    api.convertCRMQuoteToSale.mockRejectedValue(new Error('لا يمكن إتمام عملية البيع لعدم وجود وردية مفتوحة'));
    render(<CRMQuoteModal opportunity={deal} onClose={() => {}} />);
    fireEvent.click(await within(await screen.findByTestId('quote-9')).findByRole('button', { name: 'تحويل لفاتورة' }));
    fireEvent.click(screen.getByRole('button', { name: /تحويل لفاتورة ١٠٠/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent('وردية');
  });
});
