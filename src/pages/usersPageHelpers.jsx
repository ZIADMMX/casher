import * as shiftsApi from '../api/shifts.js';
export const EMPTY_CASHIER_FORM = {
  firstName: '',
  lastName: '',
  username: '',
  phone: '',
  email: '',
  specialty: '',
  workingHours: '',
  profileImage: '',
  jobTitle: 'كاشير',
  customJobTitle: '',
  systemRoleKey: 'cashier',
  payType: 'monthly',
  payAmount: '',
  commissionRate: '',
  password: '',
  isActive: true,
  notes: '',
};

export const EMPLOYEE_WIZARD_STEPS = [
  'الملف الشخصي',
  'الدور الوظيفي',
  'نظام الأجر',
  'بيانات الدخول',
];

export function formatAmount(value) {
  return `${Number(value || 0).toLocaleString('ar-EG', { maximumFractionDigits: 2 })} ج.م`;
}

export function formatDate(value) {
  if (!value) return '—';
  const dateValue = String(value);
  const date = new Date(dateValue.replace(' ', 'T'));
  return Number.isNaN(date.getTime()) ? dateValue : date.toLocaleString('ar-EG');
}

export function Metric({ label, value, note }) {
  return (
    <div className="user-detail-metric">
      <span>{label}</span>
      <strong>{value}</strong>
      {note && <small>{note}</small>}
    </div>
  );
}

export function getDisplayUsers(users) {
  return Array.isArray(users) ? users.filter((user) => user && typeof user.username === 'string') : [];
}

export function isMissingIpcHandler(error) {
  return /no handler registered|UserManagementApiUnavailable/i.test(error?.message || '');
}

export async function loadLegacyUserDetails(user) {
  if (!shiftsApi.getAllShifts.isAvailable()) {
    throw new Error('نسخة التطبيق قديمة. أغلق البرنامج وثبّت آخر تحديث لعرض سجل المستخدم.');
  }

  // استدعاء IPC واحد فقط لتجنب تجمد الواجهة وحلقة N+1
  const shifts = await shiftsApi.getAllShifts({
    userId: user.id,
    limit: 50,
    offset: 0,
  });
  if (!Array.isArray(shifts)) {
    throw new Error('نسخة التطبيق لا تدعم تحميل سجل الورديات. أغلق البرنامج وثبّت آخر تحديث.');
  }

  const totalSales = shifts.reduce((sum, s) => sum + Number(s.total_sales || 0), 0);
  const totalInvoices = shifts.reduce((sum, s) => sum + Number(s.sales_count || 0), 0);

  return {
    details: {
      user: {
        ...user,
        force_password_change: user.force_password_change || 0,
      },
      stats: {
        invoiceCount: totalInvoices,
        totalSales,
        averageInvoice: totalInvoices ? totalSales / totalInvoices : 0,
        totalDiscounts: 0,
        cashSales: 0,
        cardSales: 0,
        creditSales: 0,
        lastSaleAt: shifts[0]?.start_time || null,
        shiftCount: shifts.length,
        openShiftCount: shifts.filter((shift) => shift.status === 'open').length,
        closedShiftCount: shifts.filter((shift) => shift.status === 'closed').length,
        totalExpenses: shifts.reduce(
          (sum, shift) => sum + Number(shift.total_expenses || 0),
          0,
        ),
        totalShortage: shifts.reduce(
          (sum, shift) => sum + (Number(shift.cash_difference) < 0 ? Math.abs(Number(shift.cash_difference)) : 0),
          0,
        ),
        totalOverage: shifts.reduce(
          (sum, shift) => sum + (Number(shift.cash_difference) > 0 ? Number(shift.cash_difference) : 0),
          0,
        ),
        returnCount: 0,
        totalRefunds: 0,
      },
    },
    sales: [],
    shifts,
  };
}
