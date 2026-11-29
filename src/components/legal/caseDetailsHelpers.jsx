export const LEGAL_ICON_PATHS = {
  scale: <><path d="M12 3v18M5 7h14M5 7l-3 6h6L5 7Zm14 0-3 6h6l-3-6ZM8 21h8" /></>,
  details: <><rect x="4" y="4" width="16" height="17" rx="2" /><path d="M8 9h8M8 13h8M8 17h5" /></>,
  court: <><path d="m3 9 9-6 9 6M5 10v8M9 10v8M15 10v8M19 10v8M3 21h18M2 18h20" /></>,
  file: <><path d="M4 6a2 2 0 0 1 2-2h5l2 2h5a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6Z" /><path d="M4 10h16" /></>,
  wallet: <><path d="M4 6.5A2.5 2.5 0 0 1 6.5 4H20v16H6.5A2.5 2.5 0 0 1 4 17.5v-11Z" /><path d="M4 7h13a3 3 0 0 1 3 3v1h-5a2 2 0 0 0 0 4h5v2" /></>,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  bell: <><path d="M18 9a6 6 0 1 0-12 0c0 5-2 6-2 6h16s-2-1-2-6" /><path d="M13.7 19a2 2 0 0 1-3.4 0" /></>,
};

export function LegalIcon({ name, size = 17 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {LEGAL_ICON_PATHS[name]}
    </svg>
  );
}

export const STATUS_LABELS = {
  active: 'متداولة بالجلسات',
  adjourned: 'مؤجلة',
  judged: 'محكوم بها',
  appealed: 'مستأنفة',
  closed: 'منتهية ومحفوظة',
};

export const SESSION_STATUS_LABELS = {
  scheduled: 'مجدولة',
  attended: 'تم الحضور',
  postponed: 'مؤجلة',
  judged: 'صدر الحكم',
};

export const TASK_STATUS_LABELS = {
  pending: 'مفتوحة',
  in_progress: 'قيد التنفيذ',
  completed: 'منجزة',
  cancelled: 'ملغاة',
};

export const TASK_PRIORITY_LABELS = {
  low: 'منخفضة',
  normal: 'عادية',
  high: 'عاجلة',
};

// المدد القانونية الشائعة في القانون المصري. المحامي يقدر يعدّل عدد الأيام يدويًا لأي حالة خاصة.
export const LEGAL_DEADLINE_TYPES = [
  { label: 'استئناف حكم مدني (ابتدائي)', days: 40 },
  { label: 'استئناف حكم مستعجل', days: 15 },
  { label: 'استئناف حكم جنائي', days: 10 },
  { label: 'معارضة في حكم غيابي', days: 10 },
  { label: 'الطعن بالنقض', days: 60 },
  { label: 'التماس إعادة النظر', days: 40 },
  { label: 'دعوى إلغاء قرار إداري', days: 60 },
  { label: 'تظلم إداري', days: 60 },
];

export const FINANCIAL_TYPE_LABELS = {
  retainer_deposit: 'إيداع أمانة',
  court_fee: 'رسوم محكمة',
  expert_fee: 'أمانة خبير',
  announcement_fee: 'رسوم إعلان',
  fee_payment: 'سداد أتعاب',
  other_expense: 'مصروفات أخرى',
};

export function csvCell(value) {
  return `"${String(value ?? '').replaceAll('"', '""')}"`;
}

export function toLocalDateTimeInput(value) {
  return value ? String(value).replace(' ', 'T').slice(0, 16) : '';
}

export function formatLocalDateTimeInput(date) {
  const pad = (value) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export const EMPTY_TASK_FORM = {
  session_id: '',
  title: '',
  description: '',
  due_at: '',
  reminder_at: '',
  assigned_lawyer_id: '',
  priority: 'normal',
  kind: 'task',
  deadline_start_date: '',
  deadline_days: '',
};

// آخر يوم يوافق جمعة أو سبت: القانون ممكن يمده لأول يوم عمل، والتنبيه بيفضل على الأبكر احتياطًا.
export function weekendNote(dueAt) {
  const day = dueAt ? new Date(dueAt).getDay() : -1;
  if (day !== 5 && day !== 6) return '';
  return ` (يوافق ${day === 5 ? 'الجمعة' : 'السبت'}، وقد يمتد قانونًا لأول يوم عمل. التنبيه على هذا اليوم احتياطًا)`;
}

// نفس حساب الخادم: الميعاد يبدأ من اليوم التالي، فآخر يوم = تاريخ البداية + المدة.
export function deadlineDueAt(startDate, days) {
  const period = Number(days);
  if (!startDate || !Number.isFinite(period) || period <= 0) return '';
  const [year, month, day] = String(startDate).slice(0, 10).split('-').map(Number);
  const due = new Date(year, month - 1, day + period, 23, 59, 0);
  if (Number.isNaN(due.getTime())) return '';
  return formatLocalDateTimeInput(due);
}

export function defaultTaskReminder(dueAt) {
  if (!dueAt) return '';
  const reminder = new Date(dueAt);
  if (Number.isNaN(reminder.getTime())) return '';
  reminder.setDate(reminder.getDate() - 1);
  return formatLocalDateTimeInput(reminder);
}

// الميعاد القانوني بينبّه قبله بأسبوع عشان يبقى في وقت لتجهيز الصحيفة.
export function deadlineDefaultReminder(dueAt) {
  if (!dueAt) return '';
  const reminder = new Date(dueAt);
  if (Number.isNaN(reminder.getTime())) return '';
  reminder.setDate(reminder.getDate() - 7);
  reminder.setHours(9, 0, 0, 0);
  return formatLocalDateTimeInput(reminder);
}
