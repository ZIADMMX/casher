import { useState, useEffect } from 'react';
import { getCloudSyncStatus, syncCloudNow } from '../../api/settings.js';
import Ico from './DentalIcons.jsx';

/**
 * Image 3: Dental System States
 * حالات النظام: التحميل (Skeleton)، الخطأ، انقطاع النت، والمزامنة
 */

// 1. Loading Skeleton (شاشة التحميل الهيكلي بدون سبينر)
export function DentalSkeletonLoading({ message = 'جاري التحميل...' }) {
  const [showSlowNotice, setShowSlowNotice] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      setShowSlowNotice(true);
    }, 3000);
    return () => clearTimeout(timer);
  }, []);

  return (
    <div className="dental-skeleton-wrapper" dir="rtl" style={{ padding: '24px' }}>
      {/* Skeleton Top Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
        <div style={{ display: 'flex', gap: '12px' }}>
          <div className="dental-skeleton" style={{ width: '120px', height: '38px', borderRadius: '12px' }} />
          <div className="dental-skeleton" style={{ width: '180px', height: '38px', borderRadius: '12px' }} />
        </div>
        <div style={{ display: 'flex', gap: '8px' }}>
          <div className="dental-skeleton" style={{ width: '140px', height: '38px', borderRadius: '12px' }} />
          <div className="dental-skeleton" style={{ width: '110px', height: '38px', borderRadius: '12px' }} />
        </div>
      </div>

      {/* Skeleton Grid Lines */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr) 70px', gap: '16px' }}>
        {[1, 2, 3].map((chair) => (
          <div key={chair} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <div className="dental-skeleton" style={{ height: '36px', borderRadius: '12px' }} />
            <div className="dental-skeleton" style={{ height: '76px', borderRadius: '14px' }} />
            <div className="dental-skeleton" style={{ height: '76px', borderRadius: '14px' }} />
            <div className="dental-skeleton" style={{ height: '90px', borderRadius: '14px' }} />
            <div className="dental-skeleton" style={{ height: '64px', borderRadius: '14px' }} />
          </div>
        ))}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '30px', alignItems: 'center' }}>
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="dental-skeleton" style={{ width: '45px', height: '18px', borderRadius: '6px' }} />
          ))}
        </div>
      </div>

      {showSlowNotice && (
        <div style={{ textAlign: 'center', marginTop: '16px', color: '#8E7767', fontSize: '0.85rem' }}>
          لسه بنحمّل البيانات... الاتصال قد يستغرق بضع ثوانٍ إضافية
        </div>
      )}
    </div>
  );
}

// 2. Error State Card (حصل خطأ)
export function DentalErrorState({ onRetry, onDetails, title = 'مقدرناش نحمّل المواعيد', details = '' }) {
  const [showDetails, setShowDetails] = useState(false);

  return (
    <div className="dental-error-card" dir="rtl">
      <div className="dental-error-icon-circle">
        <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z" />
          <line x1="12" y1="9" x2="12" y2="13" />
          <line x1="12" y1="17" x2="12.01" y2="17" />
        </svg>
      </div>

      <h3 className="dental-error-title">{title}</h3>
      <p className="dental-error-desc">
        حصلت مشكلة مؤقتة وإحنا بنقرا البيانات. اللي اتسجل قبل كده محفوظ ومفيش حاجة ضاعت.
      </p>

      <div className="dental-error-actions">
        <button
          type="button"
          className="dental-btn-primary"
          onClick={onRetry || (() => window.location.reload())}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="23 4 23 10 17 10" />
            <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" />
          </svg>
          حاول تاني
        </button>

        <button
          type="button"
          className="dental-btn-secondary"
          onClick={() => {
            setShowDetails(!showDetails);
            if (onDetails) onDetails();
          }}
        >
          تفاصيل الخطأ
        </button>
      </div>

      {showDetails && (
        <div style={{
          marginTop: '12px',
          padding: '10px 14px',
          background: '#FFF5F5',
          border: '1px solid #FED7D7',
          borderRadius: '10px',
          fontSize: '0.78rem',
          color: '#9B2C2C',
          textAlign: 'left',
          direction: 'ltr',
          fontFamily: 'monospace',
          width: '100%',
          boxSizing: 'border-box'
        }}>
          {details || 'مفيش تفاصيل إضافية'}
        </div>
      )}
    </div>
  );
}

// 3. Offline Banner (مفيش اتصال بالإنترنت)
export function DentalOfflineBanner({ pendingCount = null, onWhatsApp }) {
  return (
    <div className="dental-offline-banner" dir="rtl">
      <div className="dental-offline-info">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <line x1="1" y1="1" x2="23" y2="23" />
          <path d="M16.72 11.06A10.94 10.94 0 0 1 19 12.55" />
          <path d="M5 12.55a10.94 10.94 0 0 1 5.17-2.39" />
          <path d="M10.71 5.05A16 16 0 0 1 22.58 9" />
          <path d="M1.42 9a15.91 15.91 0 0 1 4.7-2.88" />
          <path d="M8.53 16.11a6 6 0 0 1 6.95 0" />
          <line x1="12" y1="20" x2="12.01" y2="20" />
        </svg>
        <div>
          <b>مفيش اتصال بالإنترنت</b>
          <span style={{ marginRight: '6px', fontSize: '0.8rem', color: '#78350F' }}>
            شغال على النسخة المحلية، التغييرات هتتزامن لما النت يرجع
          </span>
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
        {pendingCount != null && <span className="dental-offline-badge">
          {pendingCount} تغييرات مستنية
        </span>}
        {onWhatsApp && (
          <button
            type="button"
            className="dental-btn-whatsapp"
            onClick={onWhatsApp}
            title="إرسال عبر واتساب من الموبايل"
          >
            ابعت واتساب
          </button>
        )}
      </div>
    </div>
  );
}

// 4. Sync indicator (real state): browser connectivity + the cloud sync service status.
export function useOnlineStatus() {
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine));
  useEffect(() => {
    const up = () => setOnline(true);
    const down = () => setOnline(false);
    window.addEventListener('online', up);
    window.addEventListener('offline', down);
    return () => { window.removeEventListener('online', up); window.removeEventListener('offline', down); };
  }, []);
  return online;
}

const ago = (iso) => {
  if (!iso) return 'لسه';
  const mins = Math.max(Math.round((Date.now() - new Date(iso)) / 60000), 0);
  if (mins < 1) return 'من أقل من دقيقة';
  if (mins < 60) return mins === 2 ? 'من دقيقتين' : `من ${mins} د`;
  const h = Math.round(mins / 60);
  return h < 24 ? `من ${h} ساعة` : `من ${Math.round(h / 24)} يوم`;
};

export function DentalSyncDropdown() {
  const online = useOnlineStatus();
  const [isOpen, setIsOpen] = useState(false);
  const [info, setInfo] = useState(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');

  const refresh = async () => {
    try { setInfo(await getCloudSyncStatus()); } catch { setInfo(null); }
  };
  useEffect(() => {
    refresh();
    const t = setInterval(refresh, 30_000);
    return () => clearInterval(t);
  }, []);

  const configured = info?.configured;
  let state = 'synced';
  if (!online) state = 'offline';
  else if (busy || info?.running) state = 'syncing';
  else if (info?.lastError) state = 'error';
  else if (configured === false) state = 'unconfigured';

  const syncNow = async () => {
    setBusy(true);
    setActionError('');
    try { await syncCloudNow(); } catch (e) { setActionError(e?.message || 'فشلت المزامنة'); }
    setBusy(false);
    refresh();
  };

  const dot = { synced: '#16A34A', syncing: '#D97706', offline: '#DC2626', error: '#DC2626', unconfigured: '#9CA3AF' }[state];
  const label = { synced: 'متزامن', syncing: 'بيتزامن…', offline: 'غير متصل', error: 'فشل المزامنة', unconfigured: 'المزامنة مش مفعّلة' }[state];

  return (
    <div style={{ position: 'relative' }} dir="rtl">
      <button type="button" className="dental-btn-secondary" onClick={() => setIsOpen(!isOpen)} aria-expanded={isOpen}
        style={{ padding: '6px 12px', fontSize: '0.82rem', gap: '6px' }}>
        <span style={{ width: 8, height: 8, borderRadius: '50%', backgroundColor: dot }} />
        <span>{label}</span>
      </button>

      {isOpen && (
        <div className="dental-sync-dropdown">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingBottom: 8, borderBottom: '1px solid #F4ECE4' }}>
            <span style={{ fontWeight: 800, fontSize: '0.88rem', color: 'var(--dental-text-title)' }}>حالة المزامنة السحابية</span>
            <button type="button" onClick={() => setIsOpen(false)} aria-label="إغلاق" style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: '#8E7767' }}><Ico n="close" size={18} /></button>
          </div>

          {state === 'synced' && <div className="dental-sync-status-item" style={{ background: '#F0FDF4', color: '#166534', border: '1px solid #DCFCE7' }}><span><Ico n="check" size={16} /> اتزامن {ago(info?.lastSuccessAt)}</span></div>}
          {state === 'syncing' && <div className="dental-sync-status-item" style={{ background: '#FEF3C7', color: '#92400E', border: '1px solid #FDE68A' }}><span>↻ بيتزامن…</span></div>}
          {state === 'offline' && <div className="dental-sync-status-item" style={{ background: '#FEF3C7', color: '#92400E', border: '1px solid #FDE68A' }}><span>غير متصل — التغييرات محفوظة على الجهاز</span></div>}
          {state === 'error' && <div className="dental-sync-status-item" style={{ background: '#FEE2E2', color: '#991B1B', border: '1px solid #FECACA' }}><span>فشلت المزامنة — هنحاول تاني كمان دقيقة</span></div>}
          {state === 'unconfigured' && <div className="dental-sync-status-item" style={{ background: '#F3F4F6', color: '#4B5563', border: '1px solid #E5E7EB' }}><span>ما فيش سيرفر سحابي متوصّل بالعيادة</span></div>}

          {info?.lastRunAt && <div style={{ fontSize: '0.78rem', color: 'var(--dental-text-muted)' }}>آخر محاولة {ago(info.lastRunAt)}{info.lastPushed ? ` · اترفع ${info.lastPushed} سجل` : ''}</div>}
          {info?.lastError && <div style={{ fontSize: '0.76rem', color: '#9B2C2C' }} dir="ltr">{info.lastError}</div>}
          {actionError && <div role="alert" style={{ fontSize: '0.78rem', color: '#B91C1C' }}>{actionError}</div>}

          <button type="button" className="dental-btn-primary" onClick={syncNow} disabled={busy || !online || configured === false}
            style={{ width: '100%', justifyContent: 'center', marginTop: 4, padding: 8 }}>
            ↻ زامن دلوقتي
          </button>
        </div>
      )}
    </div>
  );
}
