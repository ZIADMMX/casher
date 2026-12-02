import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { vi } from 'vitest';
import PrinterSettingsCard from '../../src/components/settings/PrinterSettingsCard.jsx';
import * as printingApi from '../../src/api/printing.js';

const saveSettings = vi.fn();
let settings = {};

vi.mock('../../src/contexts/SettingsContext.jsx', () => ({
  useSettings: () => ({ settings, saveSettings }),
}));
vi.mock('../../src/api/printing.js', () => ({
  getPrinters: Object.assign(vi.fn(), { ifAvailable: vi.fn() }),
  printReceipt: vi.fn(),
  openCashDrawer: vi.fn(),
}));

beforeEach(() => {
  settings = { thermal_printer_name: 'XP-80C', receipt_paper_size: '58mm', cash_drawer_pin: '5', receipt_auto_cut: '0' };
  saveSettings.mockReset().mockResolvedValue({ success: true });
  printingApi.getPrinters.ifAvailable.mockReset().mockResolvedValue([{ name: 'XP-80C' }, { name: 'Kitchen' }]);
  printingApi.printReceipt.mockReset().mockResolvedValue(true);
  printingApi.openCashDrawer.mockReset().mockResolvedValue(true);
});

test('shows the saved printer settings and saves a change', async () => {
  render(<PrinterSettingsCard />);
  expect(screen.getByLabelText('عرض الورق').value).toBe('58mm');
  expect(screen.getByLabelText('دبوس درج الكاش').value).toBe('5');
  expect(screen.getByRole('checkbox').checked).toBe(false);

  fireEvent.change(screen.getByLabelText('عرض الورق'), { target: { value: '80mm' } });
  fireEvent.click(screen.getByRole('checkbox'));
  fireEvent.click(screen.getByText('حفظ إعدادات الطباعة'));

  await waitFor(() => expect(saveSettings).toHaveBeenCalledWith({
    thermal_printer_name: 'XP-80C',
    receipt_paper_size: '80mm',
    cash_drawer_pin: '5',
    receipt_auto_cut: '1',
  }));
});

test('test print uses the values on screen, not the saved ones', async () => {
  render(<PrinterSettingsCard />);
  await screen.findByRole('option', { name: 'Kitchen' });
  fireEvent.change(screen.getByLabelText('طابعة الفاتورة'), { target: { value: 'Kitchen' } });
  fireEvent.click(screen.getByText('طباعة فاتورة تجريبية'));

  await waitFor(() => expect(printingApi.printReceipt).toHaveBeenCalled());
  expect(printingApi.printReceipt.mock.calls[0][1]).toMatchObject({
    printerName: 'Kitchen', paperSize: '58mm', cashDrawerPin: 5, cutPaper: false, openCashDrawer: false,
  });
});

test('a failed test print shows the reason', async () => {
  printingApi.printReceipt.mockRejectedValue(new Error('الطابعة مش متصلة'));
  render(<PrinterSettingsCard />);
  fireEvent.click(screen.getByText('طباعة فاتورة تجريبية'));
  expect((await screen.findByRole('alert')).textContent).toContain('الطابعة مش متصلة');
});

test('drawer test needs a chosen printer', () => {
  settings = {};
  render(<PrinterSettingsCard />);
  expect(screen.getByText('تجربة فتح الدرج').disabled).toBe(true);
});
