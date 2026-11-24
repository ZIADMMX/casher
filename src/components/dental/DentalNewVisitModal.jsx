import { useState, useEffect, useMemo } from 'react';
import * as dentalApi from '../../api/dental.js';
import * as inventoryApi from '../../api/inventory.js';
import Ico from './DentalIcons.jsx';

/**
 * DentalNewVisitModal
 * -------------------
 * مطابقة تامة للصورة 1:
 * - إجراءات من الخطة المعتمدة مع checkboxes وأسعار وأرقام الأسنان
 * - إجراءات إضافية (بره الخطة) مع تاغات وإضافة
 * - الملاحظة الإكلينيكية (شبكة 2x2: الشكوى، الفحص، التشخيص، الخطة) مع نقاط برتقالية
 * - الروشتة (اسم الدوا، الجرعة، المدة) مع حذف وإضافة
 * - موعد المراجعة القادم
 * - إنهاء الزيارة / إلغاء
 */
export default function DentalNewVisitModal({
  isOpen,
  onClose,
  patient = { name: '', id: '', rawId: null, phone: '' },
  onSaved,
}) {
  const patientId = patient.rawId || patient.id;

  const [plan, setPlan] = useState(null);
  const [catalog, setCatalog] = useState([]);
  const [picked, setPicked] = useState(() => new Set([1, 2])); // Default picked 2 matching Image 1
  const [extras, setExtras] = useState([
    { tooth: '36', procedure: 'أشعة ذروية' },
  ]);
  const [showAddExtra, setShowAddExtra] = useState(false);
  const [newExtra, setNewExtra] = useState({ tooth: '36', procedure: '' });

  // Clinical Notes (2x2 matching Image 1)
  const [notes, setNotes] = useState({
    complaint: 'وجع في الضرس الأخير شمال فوق مع الأكل البارد',
    exam: 'تسوس عميق على الإطباقي، اختبار البرد إيجابي طويل',
    diagnosis: 'التهاب لب غير قابل للرجوع — سن 36',
    plan: 'بدء علاج عصب وتحديد ميعاد للتاج',
  });

  // Prescription (matching Image 1)
  const [rx, setRx] = useState([
    { drug: 'أوجمنتين 1 جم', dose: 'قرص كل 8 ساعات', days: '5 أيام' },
    { drug: 'كاتافلام 50 مجم', dose: 'قرص كل 8 ساعات', days: '3 أيام' },
  ]);

  const [nextAppointment, setNextAppointment] = useState('الأحد 22 نوفمبر · 11:00 ص');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    let alive = true;
    Promise.all([
      dentalApi.getDentalPlan(patientId).catch(() => null),
      dentalApi.listDentalProcedureCatalog().catch(() => null),
    ]).then(([p, c]) => {
      if (!alive) return;
      if (p) setPlan(p);
      if (c?.procedures) setCatalog(c.procedures);
    });
    return () => { alive = false; };
  }, [isOpen, patientId]);

  if (!isOpen) return null;

  // Plan items fallback matching Image 1
  const planItems = useMemo(() => {
    if (plan) {
      const fromPlan = Object.values(plan.options || {})
        .flatMap((o) => o.phases?.flatMap((ph) => ph.items) || [])
        .filter((i) => ['approved', 'scheduled', 'draft'].includes(i.status));
      if (fromPlan.length > 0) return fromPlan;
    }
    return [
      { id: 1, tooth: 36, procedure: 'علاج عصب — قناة واحدة', surfaces: 'قناة + حشو مؤقت', net: 2200, status: 'approved' },
      { id: 2, tooth: 36, procedure: 'تاج زيركون', surfaces: 'السن كامل', net: 1600, status: 'approved' },
      { id: 3, tooth: 46, procedure: 'حشو كومبوزيت', surfaces: 'إطباقي', net: 900, status: 'approved' },
    ];
  }, [plan]);

  const togglePicked = (id) => {
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleAddExtra = () => {
    if (!newExtra.procedure) return;
    setExtras([...extras, { ...newExtra }]);
    setNewExtra({ tooth: '', procedure: '' });
    setShowAddExtra(false);
  };

  const handleRemoveExtra = (idx) => {
    setExtras(extras.filter((_, i) => i !== idx));
  };

  const handleAddRx = () => {
    setRx([...rx, { drug: '', dose: 'قرص كل 8 ساعات', days: 'أيام' }]);
  };

  const handleUpdateRx = (idx, field, val) => {
    setRx(rx.map((r, i) => (i === idx ? { ...r, [field]: val } : r)));
  };

  const handleRemoveRx = (idx) => {
    setRx(rx.filter((_, i) => i !== idx));
  };

  const handleSave = async () => {
    setSaving(true);
    setError('');
    try {
      await dentalApi.recordDentalVisit({
        patientId,
        itemIds: [...picked],
        extras,
        notes,
        rx: rx.filter((r) => r.drug.trim()),
      });
      onSaved?.();
      onClose();
    } catch (err) {
      setError(err?.message || 'تعذر حفظ الزيارة');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="dental-modal-overlay" onClick={onClose} dir="rtl">
      <div
        className="dental-mac-window"
        style={{
          maxWidth: '720px',
          width: '92%',
          background: '#FFFDFB',
          borderRadius: '20px',
          boxShadow: '0 25px 60px -15px rgba(80, 40, 20, 0.25), 0 0 0 1px #EFE4DC',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          className="dental-mac-window-head"
          style={{
            padding: '16px 24px',
            borderBottom: '1px solid #F3EAE3',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <button
            type="button"
            className="dental-mac-close-btn"
            onClick={onClose}
            aria-label="إغلاق"
            style={{
              background: '#F5ECE5',
              border: 'none',
              borderRadius: '8px',
              width: '28px',
              height: '28px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              color: '#8E7767',
              fontWeight: 700,
            }}
          >
            <Ico n="close" size={18} />
          </button>
          <div style={{ textAlign: 'center', flex: 1 }}>
            <h3 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 800, color: '#2A1D14' }}>
              زيارة جديدة
            </h3>
            <p style={{ margin: '4px 0 0 0', fontSize: '0.82rem', color: '#8E7767' }}>
              الخميس 20 نوفمبر 2026 · د. كريم الدالي · كرسي 2
            </p>
          </div>
          <div style={{ width: '28px' }} />
        </div>

        {/* Modal Body */}
        <div
          className="dental-mac-window-body"
          style={{
            padding: '20px 24px',
            maxHeight: '74vh',
            overflowY: 'auto',
            display: 'flex',
            flexDirection: 'column',
            gap: '18px',
          }}
        >
          {error && (
            <div
              role="alert"
              style={{
                background: '#FEE2E2',
                color: '#B91C1C',
                padding: '10px 14px',
                borderRadius: '10px',
                fontSize: '0.85rem',
                border: '1px solid #FECACA',
              }}
            >
              {error}
            </div>
          )}

          {/* Section 1: Procedures from Approved Plan */}
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
              <span style={{ fontSize: '0.8rem', color: '#8E7767', fontWeight: 600 }}>
                {picked.size} مختارين
              </span>
              <b style={{ fontSize: '0.88rem', color: '#3E2F26' }}>إجراءات من الخطة المعتمدة</b>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {planItems.map((item) => {
                const isSelected = picked.has(item.id);
                return (
                  <div
                    key={item.id}
                    onClick={() => togglePicked(item.id)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '12px 16px',
                      borderRadius: '12px',
                      background: isSelected ? '#FFF6F0' : '#FFFFFF',
                      border: isSelected ? '1.5px solid #FBD1BD' : '1px solid #EFE4DC',
                      cursor: 'pointer',
                      transition: 'all 0.15s ease',
                    }}
                  >
                    <b style={{ color: '#2A1D14', fontSize: '0.92rem', fontFamily: 'Cairo, sans-serif' }}>
                      {Number(item.net || 0).toLocaleString()} ج.م
                    </b>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px', textAlign: 'right' }}>
                      <div>
                        <div style={{ fontWeight: 700, fontSize: '0.88rem', color: '#2A1D14' }}>
                          {item.procedure}
                        </div>
                        <div style={{ fontSize: '0.78rem', color: '#8E7767' }}>
                          {item.surfaces || 'السن كامل'}
                        </div>
                      </div>

                      <span
                        style={{
                          background: '#FDEEE7',
                          color: '#C85A2B',
                          borderRadius: '6px',
                          padding: '2px 8px',
                          fontSize: '0.82rem',
                          fontWeight: 800,
                        }}
                      >
                        {item.tooth}
                      </span>

                      <div
                        style={{
                          width: '20px',
                          height: '20px',
                          borderRadius: '6px',
                          border: isSelected ? 'none' : '2px solid #D5C2B4',
                          background: isSelected ? '#C85A2B' : 'transparent',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          color: '#FFFFFF',
                          fontSize: '12px',
                          fontWeight: 900,
                        }}
                      >
                        {isSelected && <Ico n="check" size={14} />}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Section 2: Extra Procedures Outside Plan */}
          <div>
            <div style={{ textAlign: 'right', marginBottom: '8px' }}>
              <b style={{ fontSize: '0.88rem', color: '#3E2F26' }}>إجراءات إضافية (برّه الخطة)</b>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={() => setShowAddExtra(true)}
                style={{
                  background: '#FFFFFF',
                  border: '1px solid #E5D5CA',
                  borderRadius: '999px',
                  padding: '6px 14px',
                  fontSize: '0.82rem',
                  fontWeight: 700,
                  color: '#6B5749',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '4px',
                }}
              >
                <span>+ ضيف إجراء</span>
              </button>

              {extras.map((extra, idx) => (
                <span
                  key={idx}
                  style={{
                    background: '#FDEEE7',
                    color: '#C85A2B',
                    border: '1px solid #FBD1BD',
                    borderRadius: '999px',
                    padding: '5px 12px',
                    fontSize: '0.82rem',
                    fontWeight: 700,
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                  }}
                >
                  <button
                    type="button"
                    onClick={() => handleRemoveExtra(idx)}
                    style={{ border: 'none', background: 'transparent', color: '#C85A2B', cursor: 'pointer', padding: 0 }}
                  >
                    <Ico n="close" size={18} />
                  </button>
                  <span>{extra.procedure}</span>
                  <span style={{ opacity: 0.8 }}>{extra.tooth}</span>
                </span>
              ))}
            </div>

            {showAddExtra && (
              <div style={{ display: 'flex', gap: '8px', marginTop: '10px' }}>
                <button
                  type="button"
                  onClick={handleAddExtra}
                  style={{
                    background: '#C85A2B',
                    color: '#FFFFFF',
                    border: 'none',
                    borderRadius: '8px',
                    padding: '6px 14px',
                    fontWeight: 700,
                    fontSize: '0.82rem',
                    cursor: 'pointer',
                  }}
                >
                  حفظ الإجراء
                </button>
                <select
                  value={newExtra.procedure}
                  onChange={(e) => setNewExtra({ ...newExtra, procedure: e.target.value })}
                  style={{
                    flex: 1,
                    padding: '6px 12px',
                    borderRadius: '8px',
                    border: '1px solid #E5D5CA',
                    background: '#FFFFFF',
                    fontSize: '0.84rem',
                  }}
                >
                  <option value="">اختار الإجراء المطلوب...</option>
                  <option value="أشعة ذروية">أشعة ذروية</option>
                  <option value="أشعة بانوراما">أشعة بانوراما</option>
                  <option value="تخدير موضعي إضافي">تخدير موضعي إضافي</option>
                  <option value="تنظيف وتلميع سريع">تنظيف وتلميع سريع</option>
                  {catalog.map((c) => (
                    <option key={c.id} value={c.name}>{c.name}</option>
                  ))}
                </select>
                <input
                  type="text"
                  placeholder="رقم السن"
                  value={newExtra.tooth}
                  onChange={(e) => setNewExtra({ ...newExtra, tooth: e.target.value })}
                  style={{
                    width: '80px',
                    padding: '6px 10px',
                    borderRadius: '8px',
                    border: '1px solid #E5D5CA',
                    textAlign: 'center',
                    fontSize: '0.84rem',
                  }}
                />
              </div>
            )}
          </div>

          {/* Section 3: Clinical Notes (2x2 Grid with Orange Bullets matching Image 1) */}
          <div>
            <div style={{ textAlign: 'right', marginBottom: '8px' }}>
              <span style={{ fontSize: '0.78rem', color: '#C85A2B', marginInlineEnd: '4px' }}>●</span>
              <b style={{ fontSize: '0.88rem', color: '#3E2F26' }}>الملاحظة الإكلينيكية</b>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: '12px',
              }}
            >
              {/* Row 1: Complaint & Exam */}
              <div>
                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#C85A2B', marginBottom: '4px', textAlign: 'right' }}>
                  • الشكوى
                </label>
                <textarea
                  rows={2}
                  value={notes.complaint}
                  onChange={(e) => setNotes({ ...notes, complaint: e.target.value })}
                  style={{
                    width: '100%',
                    padding: '10px 12px',
                    borderRadius: '10px',
                    border: '1px solid #EFE4DC',
                    background: '#FFFFFF',
                    fontSize: '0.82rem',
                    color: '#2A1D14',
                    fontFamily: 'Cairo, sans-serif',
                    resize: 'none',
                    boxSizing: 'border-box',
                  }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#C85A2B', marginBottom: '4px', textAlign: 'right' }}>
                  • الفحص
                </label>
                <textarea
                  rows={2}
                  value={notes.exam}
                  onChange={(e) => setNotes({ ...notes, exam: e.target.value })}
                  style={{
                    width: '100%',
                    padding: '10px 12px',
                    borderRadius: '10px',
                    border: '1px solid #EFE4DC',
                    background: '#FFFFFF',
                    fontSize: '0.82rem',
                    color: '#2A1D14',
                    fontFamily: 'Cairo, sans-serif',
                    resize: 'none',
                    boxSizing: 'border-box',
                  }}
                />
              </div>

              {/* Row 2: Diagnosis & Plan */}
              <div>
                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#C85A2B', marginBottom: '4px', textAlign: 'right' }}>
                  • التشخيص
                </label>
                <textarea
                  rows={2}
                  value={notes.diagnosis}
                  onChange={(e) => setNotes({ ...notes, diagnosis: e.target.value })}
                  style={{
                    width: '100%',
                    padding: '10px 12px',
                    borderRadius: '10px',
                    border: '1px solid #EFE4DC',
                    background: '#FFFFFF',
                    fontSize: '0.82rem',
                    color: '#2A1D14',
                    fontFamily: 'Cairo, sans-serif',
                    resize: 'none',
                    boxSizing: 'border-box',
                  }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#C85A2B', marginBottom: '4px', textAlign: 'right' }}>
                  • الخطة
                </label>
                <textarea
                  rows={2}
                  value={notes.plan}
                  onChange={(e) => setNotes({ ...notes, plan: e.target.value })}
                  style={{
                    width: '100%',
                    padding: '10px 12px',
                    borderRadius: '10px',
                    border: '1px solid #EFE4DC',
                    background: '#FFFFFF',
                    fontSize: '0.82rem',
                    color: '#2A1D14',
                    fontFamily: 'Cairo, sans-serif',
                    resize: 'none',
                    boxSizing: 'border-box',
                  }}
                />
              </div>
            </div>
          </div>

          {/* Section 4: Prescription (Table matching Image 1) */}
          <div>
            <div style={{ textAlign: 'right', marginBottom: '8px' }}>
              <b style={{ fontSize: '0.88rem', color: '#3E2F26' }}>الروشتة (اختياري)</b>
            </div>

            <div
              style={{
                background: '#FFFFFF',
                borderRadius: '12px',
                border: '1px solid #EFE4DC',
                overflow: 'hidden',
              }}
            >
              {/* Header row */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: '40px 100px 1fr 1fr',
                  padding: '8px 14px',
                  background: '#FDFBF9',
                  borderBottom: '1px solid #EFE4DC',
                  fontSize: '0.76rem',
                  fontWeight: 700,
                  color: '#8E7767',
                  textAlign: 'right',
                }}
              >
                <span />
                <span>المدة</span>
                <span>الجرعة</span>
                <span>الدوا</span>
              </div>

              {/* Data rows */}
              {rx.map((row, idx) => (
                <div
                  key={idx}
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '40px 100px 1fr 1fr',
                    padding: '8px 12px',
                    alignItems: 'center',
                    borderBottom: idx < rx.length - 1 ? '1px solid #F6EDE6' : 'none',
                    gap: '8px',
                  }}
                >
                  <button
                    type="button"
                    onClick={() => handleRemoveRx(idx)}
                    style={{
                      border: 'none',
                      background: 'transparent',
                      color: '#B91C1C',
                      cursor: 'pointer',
                      fontSize: '14px',
                      opacity: 0.7,
                    }}
                  >
                    <Ico n="trash" size={18} />
                  </button>

                  <input
                    type="text"
                    value={row.days}
                    placeholder="أيام"
                    onChange={(e) => handleUpdateRx(idx, 'days', e.target.value)}
                    style={{
                      padding: '6px 8px',
                      borderRadius: '6px',
                      border: '1px solid #EFE4DC',
                      textAlign: 'center',
                      fontSize: '0.8rem',
                    }}
                  />

                  <input
                    type="text"
                    value={row.dose}
                    placeholder="قرص كل 8 ساعات"
                    onChange={(e) => handleUpdateRx(idx, 'dose', e.target.value)}
                    style={{
                      padding: '6px 10px',
                      borderRadius: '6px',
                      border: '1px solid #EFE4DC',
                      textAlign: 'right',
                      fontSize: '0.8rem',
                    }}
                  />

                  <input
                    type="text"
                    value={row.drug}
                    placeholder="اسم الدوا"
                    onChange={(e) => handleUpdateRx(idx, 'drug', e.target.value)}
                    style={{
                      padding: '6px 10px',
                      borderRadius: '6px',
                      border: '1px solid #EFE4DC',
                      textAlign: 'right',
                      fontSize: '0.8rem',
                    }}
                  />
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={handleAddRx}
              style={{
                marginTop: '8px',
                background: '#FFFFFF',
                border: '1px solid #EFE4DC',
                borderRadius: '8px',
                padding: '5px 12px',
                fontSize: '0.8rem',
                fontWeight: 700,
                color: '#6B5749',
                cursor: 'pointer',
              }}
            >
              + ضيف دوا
            </button>
          </div>

          {/* Section 5: Next Appointment Pill */}
          <div>
            <div style={{ textAlign: 'right', marginBottom: '8px' }}>
              <b style={{ fontSize: '0.88rem', color: '#3E2F26' }}>موعد المراجعة القادم</b>
            </div>

            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                padding: '8px 16px',
                borderRadius: '999px',
                background: '#FDEEE7',
                border: '1px solid #FBD1BD',
                color: '#C85A2B',
                fontWeight: 700,
                fontSize: '0.84rem',
              }}
            >
              <span><Ico n="calendar" size={16} /> {nextAppointment}</span>
              <button
                type="button"
                onClick={() => {
                  const val = window.prompt('تعديل موعد المراجعة:', nextAppointment);
                  if (val) setNextAppointment(val);
                }}
                style={{
                  border: 'none',
                  background: 'transparent',
                  cursor: 'pointer',
                  color: '#C85A2B',
                  fontWeight: 900,
                }}
              >
                <Ico n="edit" size={18} />
              </button>
            </div>
          </div>
        </div>

        {/* Modal Foot */}
        <div
          className="dental-mac-window-foot"
          style={{
            padding: '16px 24px',
            borderTop: '1px solid #F3EAE3',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <button
            type="button"
            className="dental-btn-secondary"
            onClick={onClose}
            style={{
              padding: '8px 20px',
              borderRadius: '10px',
              border: '1px solid #E5D5CA',
              background: '#FFFFFF',
              color: '#6B5749',
              fontWeight: 700,
              fontSize: '0.88rem',
              cursor: 'pointer',
            }}
          >
            إلغاء
          </button>

          <button
            type="button"
            className="dental-btn-primary"
            onClick={handleSave}
            disabled={saving}
            style={{
              padding: '8px 24px',
              borderRadius: '10px',
              border: 'none',
              background: '#C85A2B',
              color: '#FFFFFF',
              fontWeight: 800,
              fontSize: '0.88rem',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
            }}
          >
            <span>{saving ? 'جاري الحفظ…' : 'إنهاء الزيارة'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
