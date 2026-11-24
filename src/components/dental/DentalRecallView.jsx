import { useEffect, useMemo, useState } from 'react';
import { listDentalRecall } from '../../api/dental.js';
import { useSettings } from '../../contexts/SettingsContext.jsx';
import Ico from './DentalIcons.jsx';

/** الاستدعاء: مرضى فاتهم ميعاد المراجعة أو ميعادهم قرب، مع معاينة رسالة الواتساب وإرسالها لمن وافق. */

const TABS = [['overdue', 'فاتهم الميعاد'], ['week', 'الأسبوع ده'], ['month', 'الشهر ده']];
const fmtDate = (s) => new Date(`${s}T00:00:00`).toLocaleDateString('ar-EG', { day: 'numeric', month: 'long', year: 'numeric' });

function fill(template, p, clinic) {
  return template.replaceAll('{الاسم}', p.name).replaceAll('{العيادة}', clinic).replaceAll('{السبب}', p.reason);
}
function waUrl(phone, text) {
  const digits = String(phone).replace(/\D/g, '').replace(/^0/, '');
  return `https://wa.me/20${digits}?text=${encodeURIComponent(text)}`;
}
const inQuietHours = (from) => {
  const now = new Date();
  const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  return hhmm >= from || hhmm < '08:00';
};

export default function DentalRecallView() {
  const { settings } = useSettings();
  const clinic = settings?.store_name || 'العيادة';
  const [data, setData] = useState(null);
  const [tab, setTab] = useState('overdue');
  const [preview, setPreview] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    Promise.resolve(listDentalRecall())
      .then((r) => alive && setData(r || { overdue: [], week: [], month: [], settings: {} }))
      .catch((e) => alive && setError(e?.message || 'تعذر تحميل قايمة الاستدعاء'));
    return () => { alive = false; };
  }, []);

  const rows = data?.[tab] || [];
  const template = data?.settings?.tpl_recall || '';
  const quietFrom = data?.settings?.quiet_from || '21:00';
  const quiet = inQuietHours(quietFrom);
  const sendable = useMemo(() => rows.filter((r) => r.consent && r.phone), [rows]);
  const quietLabel = useMemo(() => {
    const [h, m] = quietFrom.split(':').map(Number);
    return `${h % 12 || 12}${m ? `:${String(m).padStart(2, '0')}` : ''} ${h < 12 ? 'صباحًا' : 'مساء'}`;
  }, [quietFrom]);

  const sendAll = () => {
    if (quiet || sendable.length === 0) return;
    if (!window.confirm(`هتفتح واتساب لـ ${sendable.length} مريض. تكمّل؟`)) return;
    sendable.forEach((p) => window.open(waUrl(p.phone, fill(template, p, clinic)), '_blank'));
  };

  return (
    <div className="dental-container" dir="rtl">
      <header className="dental-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <button type="button" className="dental-btn-primary" onClick={sendAll} disabled={quiet || sendable.length === 0}>ابعت للكل <Ico n="send" size={16} /></button>
          <span className="dental-pt-muted"><Ico n="moon" size={16} /> مفيش إرسال بعد {quietLabel}{quiet ? ' — دلوقتي وقت هدوء' : ''}</span>
        </div>
        <h1 className="dental-header-title">الاستدعاء</h1>
      </header>

      <div className="dental-segmented-control" role="tablist" style={{ alignSelf: 'flex-start' }}>
        {TABS.map(([key, label]) => (
          <button key={key} type="button" role="tab" aria-selected={tab === key} className={`dental-segment-btn ${tab === key ? 'is-active' : ''}`} onClick={() => setTab(key)}>
            {label} <span className="dental-badge dental-badge-upcoming">{data?.[key]?.length ?? 0}</span>
          </button>
        ))}
      </div>

      {error && <div className="dental-card" role="alert" style={{ padding: 14, color: '#B91C1C' }}>{error}</div>}

      <section className="dental-card dental-pt-card">
        <div style={{ overflowX: 'auto' }}>
          <table className="dental-pt-table">
            <thead><tr><th>المريض</th><th>آخر زيارة</th><th>سبب الاستدعاء</th><th>التليفون</th><th>موافقة واتساب</th><th /></tr></thead>
            <tbody>
              {rows.map((p) => (
                <tr key={p.id} style={{ cursor: 'default' }}>
                  <td><span className="dental-pt-avatar">{p.name.trim()[0]}</span><b>{p.name}</b></td>
                  <td>{fmtDate(p.lastVisit)}</td>
                  <td><span className="dental-badge dental-badge-in">{p.reason}</span></td>
                  <td className="dental-pt-mono">{p.phone || '—'}</td>
                  <td>{p.consent ? <span className="dental-badge dental-badge-done"><Ico n="check" size={16} /> موافق</span> : <span className="dental-badge dental-badge-upcoming">مفيش موافقة</span>}</td>
                  <td><button type="button" className="dental-btn-secondary" onClick={() => setPreview(p)}>معاينة الرسالة <Ico n="eye" size={16} /></button></td>
                </tr>
              ))}
              {data && rows.length === 0 && <tr><td colSpan={6} className="dental-pt-muted" style={{ textAlign: 'center', padding: 28 }}>مفيش حد في القايمة دي <Ico n="party" size={16} /></td></tr>}
              {!data && !error && <tr><td colSpan={6} className="dental-pt-muted" style={{ textAlign: 'center', padding: 28 }}>جاري التحميل…</td></tr>}
            </tbody>
          </table>
        </div>
        <footer className="dental-pt-pager">
          <span>{rows.length} مريض في القايمة · {sendable.length} عندهم موافقة</span>
          <span><Ico n="lock" size={16} /> مفيش أي تشخيص بيظهر هنا</span>
        </footer>
      </section>

      {preview && (
        <div className="dental-modal-overlay" onClick={() => setPreview(null)}>
          <div className="dental-mac-window" style={{ maxWidth: 480 }} onClick={(e) => e.stopPropagation()}>
            <div className="dental-mac-window-head">
              <h3 className="dental-mac-window-title">معاينة الرسالة — {preview.name}</h3>
              <button type="button" className="dental-mac-close-btn" onClick={() => setPreview(null)} aria-label="إغلاق"><Ico n="close" size={18} /></button>
            </div>
            <div className="dental-mac-window-body">
              <p className="dental-cs-bubble">{fill(template, preview, clinic)}</p>
              {!preview.consent && <span className="dental-pt-muted">المريض ده ما وافقش على رسايل الواتساب، متبعتلوش غير بعد موافقته.</span>}
            </div>
            <div className="dental-mac-window-foot">
              <button type="button" className="dental-btn-secondary" onClick={() => setPreview(null)}>إغلاق</button>
              <button type="button" className="dental-btn-primary" disabled={!preview.consent || !preview.phone || quiet}
                onClick={() => window.open(waUrl(preview.phone, fill(template, preview, clinic)), '_blank')}>ابعت واتساب</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
