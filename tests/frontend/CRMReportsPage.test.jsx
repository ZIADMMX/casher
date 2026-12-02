import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import CRMReportsPage, { presetRange } from '../../src/pages/CRMReportsPage.jsx';
import { num } from '../../src/components/crm/crmFormat.js';

const api = vi.hoisted(() => ({
  getCRMReports: vi.fn(),
  printCRMReport: vi.fn(),
  exportCRMReport: vi.fn(),
}));
vi.mock('../../src/api/crm.js', () => ({
  getCRMReports: (...a) => api.getCRMReports(...a),
  printCRMReport: (...a) => api.printCRMReport(...a),
  exportCRMReport: (...a) => api.exportCRMReport(...a),
}));

const money = (v) => `${Number(v).toLocaleString('ar-EG')} ج.م`;
const report = (extra = {}) => ({
  period: { from: '2026-12-01', to: '2026-12-31' },
  previousPeriod: { from: '2026-10-31', to: '2026-11-30' },
  kpis: {
    leadsNew: { value: 128, change: 12 },
    leadConversion: { value: 34, change: 5 },
    winRate: { value: 67, change: -2 },
  },
  funnel: [
    { key: 'leads', count: 320, rate: null }, { key: 'contacted', count: 210, rate: 66 },
    { key: 'qualified', count: 128, rate: 61 }, { key: 'deals', count: 84, rate: 66 }, { key: 'won', count: 56, rate: 67 },
  ],
  monthly: [
    { month: '2026-07', current: 38, previous: 30 }, { month: '2026-08', current: 52, previous: 40 },
    { month: '2026-09', current: 44, previous: 48 }, { month: '2026-10', current: 70, previous: 55 },
    { month: '2026-11', current: 62, previous: 50 }, { month: '2026-12', current: 88, previous: 64 },
  ],
  forecast: { openValue: 20_000, weightedValue: 10_000, openDeals: 42, closing: { deals: 3, value: 30_000, weightedValue: 12_000 } },
  sources: [{ source: 'واتساب', wonValue: 98_000, leads: 40, conversionRate: 42, wonDeals: 22 }, { source: 'فيسبوك', wonValue: 0, leads: 10, conversionRate: 5, wonDeals: 0 }],
  bestSource: 'واتساب',
  lossReasons: [{ reason: 'السعر', count: 12, value: 18_500 }],
  lostValue: 18_500,
  owners: [{ name: 'منى', deals: 18, won: 9, lost: 5, winRate: 64, wonValue: 94_000 }, { name: 'كريم', deals: 16, won: 4, lost: 6, winRate: 40, wonValue: 55_000 }],
  ...extra,
});

beforeEach(() => {
  Object.values(api).forEach((fn) => fn.mockReset());
  api.getCRMReports.mockResolvedValue(report());
});

const card = (label) => screen.getByText(label).closest('article');

describe('preset ranges', () => {
  test('a month, a quarter ending this month, a year and the last seven days', () => {
    const today = new Date(2026, 11, 10);
    expect(presetRange('month', today)).toEqual({ from: '2026-12-01', to: '2026-12-31' });
    expect(presetRange('quarter', today)).toEqual({ from: '2026-10-01', to: '2026-12-31' });
    expect(presetRange('year', today)).toEqual({ from: '2026-01-01', to: '2026-12-31' });
    expect(presetRange('week', today)).toEqual({ from: '2026-12-04', to: '2026-12-10' });
  });
});

describe('CRM reports page', () => {
  test('asks the backend for the chosen period and shows its figures with the change against the last period', async () => {
    render(<CRMReportsPage />);
    await waitFor(() => expect(within(card('عملاء محتملون جدد')).getByText(num(128))).toBeInTheDocument());
    expect(api.getCRMReports).toHaveBeenCalledWith(expect.stringMatching(/^\d{4}-\d{2}-01$/), expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/));
    expect(within(card('عملاء محتملون جدد')).getByText(/١٢٪/)).toBeInTheDocument();
    expect(within(card('تحويل العملاء المحتملين')).getByText(`${num(34)}٪`)).toBeInTheDocument();
    expect(within(card('تحويل العملاء المحتملين')).getByText(/٥ نقطة/)).toBeInTheDocument();
    expect(within(card('معدل نجاح الإغلاق')).getByText(/٢ نقطة/).closest('span')).toHaveClass('crm-rp-delta--down');
    expect(within(card('الصفقات المفتوحة')).getByText(num(42))).toBeInTheDocument();
    expect(within(card('التوقع المرجّح')).getByText(money(10_000))).toBeInTheDocument();
    expect(within(card('التوقع المرجّح')).getByText(new RegExp(`المتوقع إغلاقه في الفترة.*${money(12_000)}`))).toBeInTheDocument();
    expect(screen.getByText(/مقارنة بـ 2026-10-31/)).toBeInTheDocument();
  });

  test('hides the change when there is nothing to compare with', async () => {
    api.getCRMReports.mockResolvedValue(report({ kpis: { leadsNew: { value: 5, change: null }, leadConversion: { value: 0, change: null }, winRate: { value: 0, change: null } } }));
    render(<CRMReportsPage />);
    await waitFor(() => expect(within(card('عملاء محتملون جدد')).getByText(num(5))).toBeInTheDocument());
    expect(screen.queryByText(/عن الفترة السابقة/)).not.toBeInTheDocument();
  });

  test('picking another period reloads from the backend', async () => {
    render(<CRMReportsPage />);
    await screen.findByText('قمع المبيعات');
    fireEvent.click(screen.getByRole('button', { name: '٣ شهور' }));
    await waitFor(() => expect(api.getCRMReports).toHaveBeenCalledTimes(2));
    const [from] = api.getCRMReports.mock.calls[1];
    expect(new Date(from).getMonth()).toBe((new Date().getMonth() + 10) % 12);
  });

  test('a custom date goes to the backend as typed', async () => {
    render(<CRMReportsPage />);
    await screen.findByText('قمع المبيعات');
    fireEvent.change(screen.getByLabelText('من تاريخ'), { target: { value: '2026-11-15' } });
    await waitFor(() => expect(api.getCRMReports).toHaveBeenLastCalledWith('2026-11-15', expect.any(String)));
    expect(screen.getByRole('button', { name: 'مخصص' })).toHaveAttribute('aria-pressed', 'true');
  });

  test('draws the funnel, the best source, the loss reasons and the team from the report', async () => {
    render(<CRMReportsPage />);
    const funnel = (await screen.findByText('قمع المبيعات')).closest('article');
    expect(within(funnel).getByText('عملاء محتملون')).toBeInTheDocument();
    expect(within(funnel).getAllByText(`${num(66)}٪`, { selector: '.crm-rp-steprate' })).toHaveLength(2); // contacted and deals
    const sources = screen.getByText('أربح مصدر للعملاء').closest('article');
    expect(within(sources).getAllByText('واتساب').length).toBeGreaterThan(0);
    expect(within(sources).queryByText('فيسبوك')).not.toBeInTheDocument(); // no won value, so not ranked
    expect(within(screen.getByText('أسباب خسارة الصفقات').closest('article')).getByText('السعر')).toBeInTheDocument();
    const team = screen.getByText('أداء فريق المبيعات').closest('article');
    expect(within(team).getByText(`${num(64)}٪`)).toHaveClass('crm-rp-rate-good');
    expect(within(team).getByText(`${num(40)}٪`)).toHaveClass('crm-rp-rate-low');
  });

  test('exports and prints the report for the shown period, and shows a failure', async () => {
    api.exportCRMReport.mockResolvedValue({ canceled: false });
    api.printCRMReport.mockRejectedValue(new Error('لا توجد طابعة'));
    render(<CRMReportsPage />);
    fireEvent.click(await screen.findByRole('button', { name: /تصدير Excel/ }));
    await waitFor(() => expect(api.exportCRMReport).toHaveBeenCalledWith(expect.any(String), expect.any(String)));
    expect(await screen.findByRole('status')).toHaveTextContent('تم تصدير التقرير');
    fireEvent.click(screen.getByRole('button', { name: /طباعة/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent('لا توجد طابعة');
  });

  test('shows the error with a retry button', async () => {
    api.getCRMReports.mockRejectedValueOnce(new Error('فترة التقرير غير صحيحة'));
    render(<CRMReportsPage />);
    expect(await screen.findByRole('alert')).toHaveTextContent('فترة التقرير');
    fireEvent.click(screen.getByRole('button', { name: 'إعادة المحاولة' }));
    expect(await screen.findByText('قمع المبيعات')).toBeInTheDocument();
  });
});
