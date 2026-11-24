export function hasPermission(user, permission) {
  if (user?.role === 'admin' || user?.permissions?.includes('*')) return true;
  const permissions = user?.permissions || [];
  if (permissions.includes(permission)) return true;
  if (!permission?.endsWith('.view')) return false;
  const permissionPrefix = `${permission.slice(0, -'.view'.length)}.`;
  return permissions.some((granted) => granted.startsWith(permissionPrefix));
}

/**
 * Access Control Intrusion & Tamper Detection Guard
 * يتحقق من الصلاحية، وفي حال محاولة مستخدم بدون صلاحية الوصول يتم إطلاق إجراء الحظر الأمني والتراجع فوراً
 */
export function assertPermissionOrBreach(user, permission, onBreach, context = {}) {
  const allowed = hasPermission(user, permission);
  if (!allowed && typeof onBreach === 'function') {
    onBreach({
      reason: 'permission_tamper_attempt',
      permission,
      user: user?.username,
      role: user?.role,
      ...context,
    });
  }
  return allowed;
}
