import { useCallback, useEffect, useState } from 'react';
import { listDentalNotifications, markDentalNotificationsRead } from '../../api/dental.js';
import Ico from './DentalIcons.jsx';

/** جرس الإشعارات في صفحة اليوم: تنبيهات النهارده (معمل متأخر، قسط مستحق، موعد قريب) + أحداث الأيام اللي فاتت. */

const ICONS = { lab_late: 'flask', due: 'wallet', appt: 'calendar', lab_ok: 'check', patient: 'user', cancel: 'close' };
const PREVIEW = 6;

function ago(ts) {
  const mins = Math.round((Date.now() - new Date(ts)) / 60000);
  if (mins < 60) return `من ${Math.max(mins, 1)} د`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `من ${hours} ساعة`;
  return new Date(ts).toLocaleDateString('ar-EG', { weekday: 'long' });
}

export default function DentalNotificationsBell({ onNavigate }) {
  const [data, setData] = useState({ items: [], unread: 0 });
  const [open, setOpen] = useState(false);
  const [all, setAll] = useState(false);

  const load = useCallback(async () => {
    try { setData((await listDentalNotifications()) || { items: [], unread: 0 }); } catch { /* the bell must never break the page */ }
  }, []);
  useEffect(() => {
    load();
    const t = setInterval(load, 60_000);
    return () => clearInterval(t);
  }, [load]);
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const markRead = async () => {
    try { await markDentalNotificationsRead(); } catch { /* ignore */ }
    load();
  };
  const go = (item) => { setOpen(false); if (item.page && onNavigate) onNavigate(item.page); };

  const items = all ? data.items : data.items.slice(0, PREVIEW);
  const groups = [['النهارده', items.filter((i) => i.today)], ['قبل كده', items.filter((i) => !i.today)]];

  return (
    <div className="dental-bell">
      <button type="button" className="dental-bell-btn" onClick={() => setOpen((v) => !v)} aria-label={`الإشعارات${data.unread ? ` (${data.unread} جديد)` : ''}`} aria-expanded={open}>
        <Ico n="bell" size={20} />
        {data.unread > 0 && <span className="dental-bell-count">{data.unread}</span>}
      </button>
      {open && (
        <>
          <div className="dental-leak-backdrop" onClick={() => setOpen(false)} />
          <div className="dental-bell-pop" role="dialog" aria-label="الإشعارات">
            <div className="dental-bell-head">
              <h3>الإشعارات</h3>
              {data.unread > 0 && <span className="dental-bell-new"><Ico n="bell" size={13} /> {data.unread} جديد</span>}
              <button type="button" className="dental-mac-close-btn" onClick={() => setOpen(false)} aria-label="إغلاق"><Ico n="close" size={18} /></button>
            </div>
            <div className="dental-bell-body">
              {groups.map(([title, list]) => list.length > 0 && (
                <div key={title}>
                  <h4 className="dental-cp-section">{title}</h4>
                  {list.map((i) => (
                    <button key={i.id} type="button" className={`dental-bell-item ${i.unread ? 'is-unread' : ''}`} onClick={() => go(i)}>
                      <span className={`dental-bell-ico kind-${i.kind}`}><Ico n={ICONS[i.kind] || 'bell'} size={18} /></span>
                      <span className="dental-cashier-who"><b>{i.title}</b><span className="dental-pt-muted">{i.sub}</span></span>
                      <span className="dental-bell-when">{i.unread && <i className="dental-bell-dot" />}{i.today ? i.when : ago(i.ts)}</span>
                    </button>
                  ))}
                </div>
              ))}
              {data.items.length === 0 && <p className="dental-empty-note">مفيش إشعارات</p>}
            </div>
            <div className="dental-bell-foot">
              <button type="button" className="dental-btn-primary" onClick={markRead} disabled={data.unread === 0}><Ico n="check" size={16} strokeWidth={2.4} /> علّم الكل كمقروء</button>
              <button type="button" className="dental-btn-secondary" onClick={() => setAll((v) => !v)} disabled={data.items.length <= PREVIEW}><Ico n="bell" size={16} /> {all ? 'عرض أقل' : 'فتح كل الإشعارات'}</button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
