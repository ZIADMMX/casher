export const ENTITIES_MAP = [
  { key: 'all', label: 'الكل' },
  { key: 'delivery_request', label: '🚚 طلب توصيل' },
  { key: 'subscription', label: '🏋️ اشتراك' },
  { key: 'purchase_order', label: '📦 أمر شراء' },
  { key: 'return_order', label: '🔄 مرتجع' },
];

export const ROLES_LIST = [
  { key: 'admin', label: 'مدير النظام' },
  { key: 'manager', label: 'مدير الفرع' },
  { key: 'cashier', label: 'الكاشير' },
  { key: 'technician', label: 'فني الصيانة' },
  { key: 'delivery_agent', label: 'مندوب التوصيل' }
];

export const AUTO_ACTIONS = [
  { key: 'none', label: 'لا يوجد إجراء تلقائي' },
  { key: 'stock_deduct', label: '⚡ خصم المخزون تلقائياً' },
  { key: 'print_receipt', label: '🖨️ طباعة إيصال / تذكرة' },
  { key: 'send_notification', label: '🔔 إرسال إشعار للنظام' }
];

export function parseAllowedRoles(value) {
  if (Array.isArray(value)) return { roles: value, error: null };
  if (typeof value !== 'string' || !value) return { roles: [], error: null };

  try {
    const roles = JSON.parse(value);
    if (Array.isArray(roles)) return { roles, error: null };
    return { roles: [], error: 'بيانات الأدوار ليست قائمة صالحة' };
  } catch {
    return { roles: [], error: 'تعذر قراءة بيانات الأدوار' };
  }
}

export function canExecuteTransition(transition, role) {
  const { roles, error } = parseAllowedRoles(transition.allowed_roles_json);
  if (error) return false;
  return role === 'admin' || roles.length === 0 || roles.includes(role);
}
