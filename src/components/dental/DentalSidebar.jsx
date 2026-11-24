import { useEffect, useState } from 'react';
import { useSettings } from '../../contexts/SettingsContext.jsx';
import { useBusinessProfile } from '../../contexts/BusinessProfileContext.jsx';
import { isBusinessProfilePageEnabled } from '../../utils/businessProfilePages.js';
import { hasPermission } from '../../utils/accessControl.js';
import { PAGE_PERMISSIONS } from '../Sidebar.jsx';
import { getDentalToday } from '../../api/dental.js';
import Ico from './DentalIcons.jsx';

/** سايدبار العيادة: اسم العيادة من الإعدادات، الأرقام (المعمل/الاستدعاء) من الداتا بيز، والمستخدم من الجلسة. */

const GROUPS = [
  [
    { key: 'today', label: 'اليوم', icon: 'sun' },
    { key: 'customers', label: 'المرضى', icon: 'users' },
    { key: 'appointments', label: 'المواعيد', icon: 'calendar' },
    { key: 'maintenance-workshop', label: 'المعمل', icon: 'flask', badge: 'lab' },
    { key: 'service-reminders', label: 'الاستدعاء', icon: 'history', badge: 'recall' },
    { key: 'reports', label: 'التقارير', icon: 'chart' },
  ],
  [
    { key: 'pos', label: 'الكاشير', icon: 'cash' },
    { key: 'products', label: 'المنتجات', icon: 'box' },
    { key: 'suppliers', label: 'الموردين', icon: 'truck' },
    { key: 'commissions', label: 'العمولات', icon: 'percent' },
    { key: 'shifts', label: 'الورديات', icon: 'clock' },
    { key: 'settings', label: 'الإعدادات', icon: 'sliders' },
  ],
];

export default function DentalSidebar({ activePage, onNavigate, currentUser, onLogout, onOpenProfile }) {
  const { settings } = useSettings();
  const { isModuleEnabled } = useBusinessProfile();
  const [badges, setBadges] = useState({ lab: 0, recall: 0 });

  useEffect(() => {
    let alive = true;
    const load = () => Promise.resolve(getDentalToday())
      .then((d) => alive && d?.badges && setBadges(d.badges))
      .catch(() => {});
    load();
    const t = setInterval(load, 60_000);
    return () => { alive = false; clearInterval(t); };
  }, [activePage]);

  const canOpen = (key) => {
    if (!isBusinessProfilePageEnabled(key, 'maintenance', isModuleEnabled)) return false;
    if (currentUser.role === 'admin' && !currentUser.systemRoleKey) return true;
    const perm = PAGE_PERMISSIONS[key];
    return perm ? hasPermission(currentUser, perm) : false;
  };

  const name = currentUser.fullName || [currentUser.firstName, currentUser.lastName].filter(Boolean).join(' ') || currentUser.username;
  const isOwner = currentUser.role === 'admin' && !currentUser.systemRoleKey;

  return (
    <aside className="dsb" dir="rtl" aria-label="القائمة الرئيسية">
      <div className="dsb-brand">
        <span className="dsb-brand-mark"><Ico n="tooth" size={22} /></span>
        <div className="dsb-brand-text">
          <b>{settings?.store_name || 'العيادة'}</b>
          <span>قطاع الأسنان · Fox</span>
        </div>
      </div>

      <nav className="dsb-nav">
        {GROUPS.map((group, gi) => {
          const items = group.filter((i) => canOpen(i.key));
          if (!items.length) return null;
          return (
            <div className="dsb-group" key={gi}>
              {items.map((i) => {
                const count = i.badge ? badges[i.badge] : 0;
                return (
                  <button key={i.key} type="button" className={`dsb-link ${activePage === i.key ? 'is-active' : ''}`}
                    aria-current={activePage === i.key ? 'page' : undefined} onClick={() => onNavigate(i.key)}>
                    <Ico n={i.icon} size={19} />
                    <span>{i.label}</span>
                    {count > 0 && <em className="dsb-badge">{count}</em>}
                  </button>
                );
              })}
            </div>
          );
        })}
      </nav>

      <div className="dsb-user">
        <button type="button" className="dsb-user-main" onClick={onOpenProfile} title="الملف الشخصي">
          <span className="dsb-avatar">{(name || 'U').charAt(0).toUpperCase()}</span>
          <span className="dsb-user-text"><b>{name}</b><span>{isOwner ? 'مالك العيادة' : 'فريق العيادة'}</span></span>
        </button>
        <button type="button" className="dsb-logout" onClick={onLogout} aria-label="تسجيل الخروج" title="تسجيل الخروج"><Ico n="logout" size={18} /></button>
      </div>
    </aside>
  );
}
