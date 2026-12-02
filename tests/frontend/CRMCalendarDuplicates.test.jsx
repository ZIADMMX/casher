import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import CRMCalendar, { rangeFor } from '../../src/components/crm/CRMCalendar.jsx';
import CRMDuplicates from '../../src/components/crm/CRMDuplicates.jsx';

const api = vi.hoisted(() => ({
  getCRMCalendar: vi.fn(),
  completeCRMActivity: vi.fn(),
  findCRMDuplicates: vi.fn(),
  mergeCRMRecords: vi.fn(),
  previewCRMMerge: vi.fn(),
  createCRMActivity: vi.fn(),
  getCRMAssignees: vi.fn(),
  getAllCustomersWithStats: vi.fn(),
}));
vi.mock('../../src/api/crm.js', () => ({
  getCRMCalendar: (...a) => api.getCRMCalendar(...a),
  completeCRMActivity: (...a) => api.completeCRMActivity(...a),
  findCRMDuplicates: (...a) => api.findCRMDuplicates(...a),
  mergeCRMRecords: (...a) => api.mergeCRMRecords(...a),
  previewCRMMerge: (...a) => api.previewCRMMerge(...a),
  createCRMActivity: (...a) => api.createCRMActivity(...a),
  getCRMAssignees: (...a) => api.getCRMAssignees(...a),
}));
vi.mock('../../src/api/customers.js', () => ({ getAllCustomersWithStats: (...a) => api.getAllCustomersWithStats(...a) }));

beforeEach(() => Object.values(api).forEach((fn) => fn.mockReset()));

describe('calendar ranges', () => {
  test('a week starts on Saturday and a month is six full weeks', () => {
    expect(rangeFor('week', new Date(2026, 11, 10))).toEqual({ from: '2026-12-05', to: '2026-12-11' }); // Thu 10 Dec
    const month = rangeFor('month', new Date(2026, 11, 10));
    expect(month.from).toBe('2026-11-28');
    expect(month.to).toBe('2027-01-08');
  });
});

// What the backend returns: every day of the range, with counts, plus a summary.
const pad = (n) => String(n).padStart(2, '0');
const makeCalendar = (from, count, items = {}) => {
  const start = new Date(from + 'T00:00:00');
  const days = Array.from({ length: count }, (_, i) => {
    const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
    const date = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    const list = items[date] || [];
    return { date, items: list, open: list.filter((x) => x.status === 'open').length, completed: 0, overdue: date < '2026-12-10' ? list.length : 0 };
  });
  return { today: '2026-12-10', summary: { overdue: 3, today: 2, completed: 5 }, days };
};
const call = { id: 4, title: 'اتصال متابعة', status: 'open', activity_type: 'call', due_at: '2026-12-09T08:00:00.000Z', record_name: 'شركة النور' };
const meeting = { id: 5, title: 'اجتماع العقد', status: 'completed', activity_type: 'meeting', due_at: '2026-12-10T08:00:00.000Z', record_name: 'مؤسسة الأمل' };

describe('CRM calendar', () => {
  test('draws the days the backend returned, shows its summary and completes an activity', async () => {
    api.getCRMCalendar.mockResolvedValue(makeCalendar('2026-12-05', 7, { '2026-12-09': [call] }));
    api.completeCRMActivity.mockResolvedValue({});
    render(<CRMCalendar />);

    const day = await screen.findByTestId('day-2026-12-09');
    expect(within(day).getByText('اتصال متابعة')).toBeInTheDocument();
    expect(within(day).getByText('مكالمة')).toBeInTheDocument();
    expect(within(day).getByText(/متأخرة/)).toBeInTheDocument();
    expect(screen.getByLabelText('ملخص الفترة')).toHaveTextContent(/٣ متأخرة.*٢ النهاردة.*٥ تمت/);
    fireEvent.click(within(day).getByLabelText('إكمال اتصال متابعة'));
    await waitFor(() => expect(api.completeCRMActivity).toHaveBeenCalledWith(4));
  });

  test('an empty day opens the new-activity dialog with that day filled in, and saving adds it and reloads the calendar', async () => {
    api.getCRMCalendar.mockResolvedValue(makeCalendar('2026-12-05', 7));
    api.getAllCustomersWithStats.mockResolvedValue([{ id: 3, name: 'شركة النور' }]);
    api.getCRMAssignees.mockResolvedValue([{ id: 7, username: 'sales' }]);
    api.createCRMActivity.mockResolvedValue(31);
    render(<CRMCalendar />);
    fireEvent.click(await screen.findByLabelText('إضافة نشاط 2026-12-06'));

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByLabelText('الموعد')).toHaveValue('2026-12-06T09:00');
    await within(dialog).findByRole('option', { name: 'شركة النور' });
    fireEvent.change(within(dialog).getByLabelText(/العميل المعني/), { target: { value: '3' } });
    fireEvent.change(within(dialog).getByLabelText(/عنوان النشاط/), { target: { value: 'متابعة العرض' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'حفظ النشاط' }));

    await waitFor(() => expect(api.createCRMActivity).toHaveBeenCalledWith({
      record_type: 'customer', record_id: 3, activity_type: 'call', title: 'متابعة العرض', details: '', due_at: '2026-12-06T09:00', owner_user_id: null,
    }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(api.getCRMCalendar).toHaveBeenCalledTimes(2);
  });

  test('the header button opens the same dialog for today, and a server refusal shows inside it', async () => {
    api.getCRMCalendar.mockResolvedValue(makeCalendar('2026-12-05', 7));
    api.getAllCustomersWithStats.mockResolvedValue([{ id: 3, name: 'شركة النور' }]);
    api.getCRMAssignees.mockResolvedValue([]);
    api.createCRMActivity.mockRejectedValue(new Error('السجل المرتبط بالنشاط غير موجود'));
    render(<CRMCalendar />);
    fireEvent.click(await screen.findByRole('button', { name: 'نشاط جديد' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByLabelText('الموعد')).toHaveValue('2026-12-10T09:00');
    await within(dialog).findByRole('option', { name: 'شركة النور' });
    fireEvent.change(within(dialog).getByLabelText(/العميل المعني/), { target: { value: '3' } });
    fireEvent.change(within(dialog).getByLabelText(/عنوان النشاط/), { target: { value: 'x' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'حفظ النشاط' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('غير موجود');
    fireEvent.click(within(dialog).getByRole('button', { name: 'إلغاء' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  test('a completed activity is shown as done and cannot be completed again', async () => {
    api.getCRMCalendar.mockResolvedValue(makeCalendar('2026-12-05', 7, { '2026-12-10': [meeting] }));
    render(<CRMCalendar />);
    const day = await screen.findByTestId('day-2026-12-10');
    expect(within(day).queryByLabelText('إكمال اجتماع العقد')).not.toBeInTheDocument();
  });

  test('shows the server error instead of an empty grid', async () => {
    api.getCRMCalendar.mockRejectedValue(new Error('نطاق التقويم غير صحيح'));
    render(<CRMCalendar />);
    expect(await screen.findByRole('alert')).toHaveTextContent('نطاق التقويم');
  });

  test('the month view asks for six weeks, selects a day to list its activities and keeps a side panel', async () => {
    api.getCRMCalendar.mockImplementation((from, to) => Promise.resolve(makeCalendar(from, Math.round((new Date(to) - new Date(from)) / 86400000) + 1, { '2026-12-10': [meeting, { ...call, id: 6, due_at: '2026-12-10T11:00:00.000Z' }] })));
    render(<CRMCalendar />);
    await waitFor(() => expect(api.getCRMCalendar).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole('button', { name: 'شهري' }));
    await waitFor(() => expect(api.getCRMCalendar).toHaveBeenCalledTimes(2));
    const [from, to] = api.getCRMCalendar.mock.calls[1];
    expect((new Date(to) - new Date(from)) / 86400000).toBe(41);

    const aside = await screen.findByLabelText('تفاصيل اليوم المحدد');
    expect(within(aside).getByText('اجتماع العقد')).toBeInTheDocument(); // today is selected by default
    fireEvent.click(screen.getByTestId('day-2026-12-09'));
    expect(within(screen.getByLabelText('تفاصيل اليوم المحدد')).queryByText('اجتماع العقد')).not.toBeInTheDocument();
  });
});

describe('CRM duplicates', () => {
  const group = {
    reason: 'phone', key: '0100',
    records: [{ id: 1, name: 'أحمد', phone: '0100', sales_count: 0 }, { id: 2, name: 'أحمد مكرر', phone: '0100', sales_count: 3 }],
  };
  const preview = (extra = {}) => ({
    keep: { id: 2, name: 'أحمد مكرر', phone: '0100', sales_count: 3 },
    drops: [{ id: 1, name: 'أحمد', phone: '0100', sales_count: 0 }],
    moves: { sales: 0, deals: 2, notes: 3, activities: 1 }, blocked: null, ...extra,
  });
  beforeEach(() => {
    api.findCRMDuplicates.mockImplementation((kind) => Promise.resolve(kind === 'customer' ? [group] : []));
    api.previewCRMMerge = api.previewCRMMerge || vi.fn();
  });

  test('shows why the group matched, keeps the record with invoices by default and counts both kinds', async () => {
    render(<CRMDuplicates />);
    expect(await screen.findByText('نفس رقم الهاتف')).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'أحمد مكرر' })).toBeChecked();
    expect(screen.getByText('السجل الأساسي — هيفضل')).toBeInTheDocument();
    expect(screen.getByText('هيتدمج ويتحذف')).toBeInTheDocument();
  });

  test('the dialog shows what the backend counted, and merging needs the acknowledgement', async () => {
    api.previewCRMMerge.mockResolvedValue(preview());
    api.mergeCRMRecords.mockResolvedValue({});
    render(<CRMDuplicates />);
    fireEvent.click(await screen.findByRole('button', { name: 'دمج سجل واحد' }));

    const dialog = await screen.findByRole('dialog');
    expect(api.previewCRMMerge).toHaveBeenCalledWith('customer', 2, [1]);
    expect(within(dialog).getByLabelText('اللي هيتنقل')).toHaveTextContent(/٢.*صفقات.*٣.*ملاحظات.*١.*أنشطة/);
    const confirm = within(dialog).getByRole('button', { name: 'ادمج ١ سجل' });
    expect(confirm).toBeDisabled();
    fireEvent.click(within(dialog).getByLabelText('فاهم إن الدمج نهائي'));
    expect(confirm).toBeEnabled();
    fireEvent.click(confirm);
    await waitFor(() => expect(api.mergeCRMRecords).toHaveBeenCalledWith('customer', 2, 1));
  });

  test('a duplicate with invoices blocks the merge in the dialog', async () => {
    api.previewCRMMerge.mockResolvedValue(preview({ blocked: 'invoices', moves: { sales: 3, deals: 0, notes: 0, activities: 0 } }));
    render(<CRMDuplicates />);
    fireEvent.click(await screen.findByRole('button', { name: 'دمج سجل واحد' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('alert')).toHaveTextContent('فواتير');
    fireEvent.click(within(dialog).getByLabelText('فاهم إن الدمج نهائي'));
    expect(within(dialog).getByRole('button', { name: 'ادمج ١ سجل' })).toBeDisabled();
  });

  test('cancelling the dialog merges nothing', async () => {
    api.previewCRMMerge.mockResolvedValue(preview());
    render(<CRMDuplicates />);
    fireEvent.click(await screen.findByRole('button', { name: 'دمج سجل واحد' }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'إلغاء' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(api.mergeCRMRecords).not.toHaveBeenCalled();
  });

  test('a server refusal during the merge shows in the dialog', async () => {
    api.previewCRMMerge.mockResolvedValue(preview());
    api.mergeCRMRecords.mockRejectedValue(new Error('السجل المكرر عليه فواتير'));
    render(<CRMDuplicates />);
    fireEvent.click(await screen.findByRole('button', { name: 'دمج سجل واحد' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByLabelText('فاهم إن الدمج نهائي'));
    fireEvent.click(within(dialog).getByRole('button', { name: 'ادمج ١ سجل' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('فواتير');
  });

  test('search filters the groups', async () => {
    render(<CRMDuplicates />);
    await screen.findByText('نفس رقم الهاتف');
    fireEvent.change(screen.getByLabelText('بحث في المكررات'), { target: { value: 'مفيش حد بالاسم ده' } });
    expect(screen.getByText('مفيش نتيجة للبحث ده.')).toBeInTheDocument();
  });
});
