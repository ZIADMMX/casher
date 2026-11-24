import { useEffect, useRef, useState } from 'react';
import { DentalAlertChips } from './DentalPatientTabs.jsx';
import Ico from './DentalIcons.jsx';

/** رأس ملف المريض: الاسم ورقم الملف والسن والتليفون، شارات التنبيه الطبي، قايمة «…» والتبويبات. */

const TABS = [['chart', 'رسم الأسنان', 'tooth'], ['plan', 'الخطة', 'doc'], ['visits', 'الزيارات', 'clock'], ['files', 'الملفات', 'doc'], ['billing', 'الحساب', 'wallet']];

export default function DentalProfileHeader({
  patient, patientId, alertsKey, activeTab, onTab, onBack, onBook, onExport, onNewVisit,
  onHistory, onConsents, onTreatmentConsent, onChairVisit,
}) {
  const [menu, setMenu] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!menu) return undefined;
    const close = (e) => { if (!ref.current?.contains(e.target)) setMenu(false); };
    const esc = (e) => e.key === 'Escape' && setMenu(false);
    document.addEventListener('mousedown', close);
    window.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', close); window.removeEventListener('keydown', esc); };
  }, [menu]);

  const run = (fn) => () => { setMenu(false); fn?.(); };
  const phone = patient.phone && patient.phone !== '—' ? patient.phone : '';

  return (
    <>
      <div className="dental-card dental-ph">
        <div className="dental-ph-main">
          <span className="dental-ph-avatar">{String(patient.name || '؟').trim()[0]}</span>
          <div className="dental-ph-info">
            <div className="dental-ph-title">
              {onBack && <button type="button" className="dental-ph-back" onClick={onBack} aria-label="رجوع للمرضى"><Ico n="chevron" size={18} /></button>}
              <h2>{patient.name}</h2>
            </div>
            <div className="dental-ph-meta">
              <span>ملف رقم {patient.id}</span>
              {typeof patient.age === 'number' && <span>{patient.age} سنة</span>}
              {phone && <span dir="ltr"><Ico n="phone" size={16} /> {phone}</span>}
            </div>
            <div className="dental-ph-chips">
              <DentalAlertChips key={alertsKey} patientId={patientId} />
              <button type="button" className="dental-ph-info-btn" onClick={onHistory} title="عرض وتعديل التاريخ المرضي" aria-label="التاريخ المرضي">ⓘ</button>
            </div>
          </div>
        </div>

        <div className="dental-ph-actions">
          <button type="button" className="dental-btn-primary" onClick={onBook}><Ico n="calendar" size={16} /> حجز موعد</button>
          <button type="button" className="dental-btn-secondary" onClick={onExport}><Ico n="print" size={16} /> طباعة</button>
          <button type="button" className="dental-btn-secondary" onClick={onNewVisit}>+ زيارة جديدة</button>
          <div className="dental-ph-menu" ref={ref}>
            <button type="button" className="dental-btn-secondary" aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu((v) => !v)} aria-label="المزيد">⋯</button>
            {menu && (
              <div className="dental-lab-menu dental-ph-menu-list" role="menu">
                <button type="button" role="menuitem" onClick={run(onChairVisit)}>▶ شاشة الزيارة (على الكرسي)</button>
                <button type="button" role="menuitem" onClick={run(onHistory)}>التاريخ المرضي</button>
                <button type="button" role="menuitem" onClick={run(onConsents)}>الموافقات والتوقيع</button>
                <button type="button" role="menuitem" onClick={run(onTreatmentConsent)}><Ico n="pen" size={16} /> موافقة العلاج</button>
                <button type="button" role="menuitem" onClick={run(onExport)}>تصدير الملف PDF</button>
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="dental-ph-tabs" role="tablist">
        {TABS.map(([key, label, icon]) => (
          <button key={key} type="button" role="tab" aria-selected={activeTab === key} className={`dental-segment-btn ${activeTab === key ? 'is-active' : ''}`} onClick={() => onTab(key)}>
            <Ico n={icon} size={16} /> {label}
          </button>
        ))}
      </div>
    </>
  );
}
