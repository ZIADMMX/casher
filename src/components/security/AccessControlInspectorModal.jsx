import { useState } from 'react';
import { MAC_LEVELS, checkUnifiedAccessControl } from '../../utils/unifiedAccessControl.js';

/**
 * Access Control Inspector & Simulator Modal
 * نافذة فحص ومحاكاة أنظمة التحكم بالوصول: DAC / MAC / ABAC / Rule-BAC
 * تدعم كافة القطاعات (عيادة أسنان، ورش سيارات، جيم، مطاعم، تجزئة، بقالة، محاماة، صالونات، CRM)
 */
export default function AccessControlInspectorModal({ isOpen, onClose, currentUser }) {
  const [activeTab, setActiveTab] = useState('overview'); // 'overview' | 'simulator'
  
  // Simulator State
  const [simSector, setSimSector] = useState('maintenance'); // 'maintenance' | 'auto_workshop' | 'subscriptions_gym' | 'cafe_restaurant' | 'law_firm' | 'grocery' | 'crm'
  const [simRole, setSimRole] = useState('cashier');
  const [simAction, setSimAction] = useState('read');
  const [simTarget, setSimTarget] = useState('patient_record');
  const [simShiftOpen, setSimShiftOpen] = useState(true);
  const [simEmergency, setSimEmergency] = useState(false);
  const [simAmount, setSimAmount] = useState(1500);

  if (!isOpen) return null;

  // Sector config for simulator
  const SECTOR_SIM_OPTIONS = {
    maintenance: {
      name: 'عيادة الأسنان',
      roles: [
        { value: 'cashier', label: 'كاشير / استقبال' },
        { value: 'doctor', label: 'طبيب أسنان' },
        { value: 'admin', label: 'مدير العيادة' },
      ],
      targets: [
        { value: 'patient_record', label: 'ملف المريض والسجل الطبي', classification: MAC_LEVELS.CONFIDENTIAL },
        { value: 'admin_settings', label: 'إعدادات العيادة والصلاحيات', classification: MAC_LEVELS.RESTRICTED },
        { value: 'chair_slot', label: 'حجز كرسي العيادة', classification: MAC_LEVELS.INTERNAL },
      ],
    },
    auto_workshop: {
      name: 'ورش إصلاح السيارات',
      roles: [
        { value: 'mechanic', label: 'فني صيانة' },
        { value: 'engineer', label: 'مهندس ورشة' },
        { value: 'cashier', label: 'كاشير ورشة' },
        { value: 'admin', label: 'مدير الورشة' },
      ],
      targets: [
        { value: 'work_order', label: 'أمر شغل وتسليم سيارة', classification: MAC_LEVELS.INTERNAL },
        { value: 'admin_settings', label: 'إعدادات وأرباح الورشة', classification: MAC_LEVELS.RESTRICTED },
      ],
    },
    subscriptions_gym: {
      name: 'صالات الجيم والاشتراكات',
      roles: [
        { value: 'receptionist', label: 'موظف استقبال' },
        { value: 'coach', label: 'مدرب صالة (Coach)' },
        { value: 'admin', label: 'مدير الجيم' },
      ],
      targets: [
        { value: 'member_gate', label: 'بوابة دخول الأعضاء', classification: MAC_LEVELS.INTERNAL },
        { value: 'admin_settings', label: 'بيانات الاشتراكات والرواتب', classification: MAC_LEVELS.RESTRICTED },
      ],
    },
    cafe_restaurant: {
      name: 'المطاعم والكافيهات',
      roles: [
        { value: 'waiter', label: 'ويتر صالة' },
        { value: 'chef', label: 'شيف مطبخ' },
        { value: 'cashier', label: 'كاشير مطعم' },
        { value: 'admin', label: 'مدير المطعم' },
      ],
      targets: [
        { value: 'kitchen_order', label: 'طلب مطبخ نشط قيد الطهي', classification: MAC_LEVELS.INTERNAL },
        { value: 'admin_settings', label: 'التقارير المالية والرواتب', classification: MAC_LEVELS.RESTRICTED },
      ],
    },
    law_firm: {
      name: 'مكاتب المحاماة',
      roles: [
        { value: 'legal_assistant', label: 'مساعد قانوني' },
        { value: 'lawyer', label: 'محامي موكل' },
        { value: 'admin', label: 'المحامي العام / الشريك' },
      ],
      targets: [
        { value: 'court_case', label: 'وثائق قضية ومبلغ صلح', classification: MAC_LEVELS.CONFIDENTIAL },
        { value: 'admin_settings', label: 'حسابات الشركاء والملفات', classification: MAC_LEVELS.RESTRICTED },
      ],
    },
    grocery: {
      name: 'سوبر ماركت وبقالة',
      roles: [
        { value: 'cashier', label: 'كاشير مبيعات' },
        { value: 'manager', label: 'مشرف فرع' },
        { value: 'admin', label: 'مدير النظام' },
      ],
      targets: [
        { value: 'expired_batch', label: 'دفعة منتجات منتهية الصلاحية', classification: MAC_LEVELS.INTERNAL },
        { value: 'refund_invoice', label: 'مرتجع فاتورة نقدي', classification: MAC_LEVELS.INTERNAL },
        { value: 'admin_settings', label: 'أرباح الأصناف وجرد المخزون', classification: MAC_LEVELS.RESTRICTED },
      ],
    },
    crm: {
      name: 'إدارة علاقات العملاء (CRM)',
      roles: [
        { value: 'cashier', label: 'مسؤول مبيعات' },
        { value: 'manager', label: 'مدير تسويق ومبيعات' },
        { value: 'admin', label: 'مدير النظام' },
      ],
      targets: [
        { value: 'client_contacts', label: 'تصدير جهات اتصال العملاء', classification: MAC_LEVELS.CONFIDENTIAL },
        { value: 'admin_settings', label: 'إعدادات الحسابات والعمولات', classification: MAC_LEVELS.RESTRICTED },
      ],
    },
  };

  const currentSectorConfig = SECTOR_SIM_OPTIONS[simSector] || SECTOR_SIM_OPTIONS.maintenance;

  // Run simulation
  const mockUser = {
    id: 101,
    username: `sim_${simRole}`,
    role: simRole,
    sector: simSector,
    clearanceLevel: simRole === 'admin'
      ? MAC_LEVELS.RESTRICTED
      : ['doctor', 'lawyer', 'engineer', 'manager'].includes(simRole)
        ? MAC_LEVELS.CONFIDENTIAL
        : MAC_LEVELS.INTERNAL,
  };

  const targetClassification = simTarget === 'admin_settings'
    ? MAC_LEVELS.RESTRICTED
    : ['patient_record', 'court_case', 'client_contacts'].includes(simTarget)
      ? MAC_LEVELS.CONFIDENTIAL
      : MAC_LEVELS.INTERNAL;

  const mockResource = {
    type: simTarget,
    sector: simSector,
    classification: targetClassification,
    amount: Number(simAmount),
    ownerId: 999, // Owned by another user to test DAC
    isCooking: true,
    isSentToKitchen: true,
    isExpired: simTarget === 'expired_batch',
    isPaid: false,
    isSlotOccupied: simTarget === 'chair_slot',
  };

  const mockEnv = {
    hasActiveShift: simShiftOpen,
    isEmergency: simEmergency,
    sector: simSector,
    hour: 14,
  };

  const simResult = checkUnifiedAccessControl({
    user: mockUser,
    resource: mockResource,
    action: simAction,
    environment: mockEnv,
  });

  return (
    <div className="dental-modal-overlay" onClick={onClose} dir="rtl">
      <div className="dental-mac-window" style={{ maxWidth: '680px' }} onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className="dental-mac-window-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span style={{ fontSize: '1.3rem' }}>🛡️</span>
            <div>
              <h3 className="dental-mac-window-title">نظام التحكم بالوصول المتقدم لكافة القطاعات</h3>
              <p className="dental-mac-window-subtitle">DAC • MAC • ABAC • Rule-BAC عبر الـ 9 قطاعات مع حماية Rollback وحذف الـ JWT</p>
            </div>
          </div>
          <button type="button" className="dental-mac-close-btn" onClick={onClose}>
            ✕
          </button>
        </div>

        {/* Tab Controls */}
        <div style={{ display: 'flex', justifyContent: 'center', padding: '12px 20px 0' }}>
          <div className="dental-segmented-control">
            <button
              type="button"
              className={`dental-segment-btn ${activeTab === 'simulator' ? 'is-active' : ''}`}
              onClick={() => setActiveTab('simulator')}
            >
              🧪 محاكي الاختراق القطاعي
            </button>
            <button
              type="button"
              className={`dental-segment-btn ${activeTab === 'overview' ? 'is-active' : ''}`}
              onClick={() => setActiveTab('overview')}
            >
              📋 القواعد والحماية في الـ 9 قطاعات
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="dental-mac-window-body" style={{ maxHeight: '540px' }}>
          {activeTab === 'overview' ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {/* DAC */}
              <div style={{ background: '#FFFDFB', border: '1px solid #EFE4DC', borderRadius: '14px', padding: '14px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
                  <span style={{ background: '#E0F2FE', color: '#0369A1', padding: '2px 8px', borderRadius: '6px', fontWeight: 800, fontSize: '0.78rem' }}>
                    1. DAC
                  </span>
                  <b style={{ fontSize: '0.92rem' }}>التحكم التقديري (Discretionary Access Control)</b>
                </div>
                <p style={{ fontSize: '0.8rem', color: '#6B5749', margin: '4px 0' }}>
                  يتحقق من <b>مالك السجل المباشر (Owner)</b> ومنشئه في كافة القطاعات: الطبيب يملك ملف المريض، المحامي يملك ملف القضية، والمهندس يملك أمر الشغل، ولا يسمح لغير المالك أو المفوض (Delegated ACL) بالتعديل.
                </p>
              </div>

              {/* MAC */}
              <div style={{ background: '#FFFDFB', border: '1px solid #EFE4DC', borderRadius: '14px', padding: '14px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
                  <span style={{ background: '#FEF3C7', color: '#B45309', padding: '2px 8px', borderRadius: '6px', fontWeight: 800, fontSize: '0.78rem' }}>
                    2. MAC
                  </span>
                  <b style={{ fontSize: '0.92rem' }}>التحكم الإجباري الصارم (Mandatory Access Control)</b>
                </div>
                <p style={{ fontSize: '0.8rem', color: '#6B5749', margin: '4px 0' }}>
                  يطبق مستويات التصنيف الأمني الإجباري (Bell-LaPadula):
                </p>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '6px', marginTop: '6px' }}>
                  <span style={{ fontSize: '0.74rem', background: '#F3F4F6', padding: '4px 8px', borderRadius: '6px' }}>🟢 Level 1: PUBLIC (الأسعار العامة، شاشة الدخول)</span>
                  <span style={{ fontSize: '0.74rem', background: '#EFF6FF', padding: '4px 8px', borderRadius: '6px' }}>🔵 Level 2: INTERNAL (الكاشير، الورديات، الفواتير)</span>
                  <span style={{ fontSize: '0.74rem', background: '#FEF2F2', padding: '4px 8px', borderRadius: '6px' }}>🟡 Level 3: CONFIDENTIAL (المرضى، القضايا، العمولات)</span>
                  <span style={{ fontSize: '0.74rem', background: '#FDF2F8', padding: '4px 8px', borderRadius: '6px' }}>🔴 Level 4: RESTRICTED (الرواتب، الإعدادات، الأدوار)</span>
                </div>
              </div>

              {/* ABAC */}
              <div style={{ background: '#FFFDFB', border: '1px solid #EFE4DC', borderRadius: '14px', padding: '14px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
                  <span style={{ background: '#DCFCE7', color: '#15803D', padding: '2px 8px', borderRadius: '6px', fontWeight: 800, fontSize: '0.78rem' }}>
                    3. ABAC
                  </span>
                  <b style={{ fontSize: '0.92rem' }}>التحكم القائم على الخصائص والسياق (Attribute-Based)</b>
                </div>
                <p style={{ fontSize: '0.8rem', color: '#6B5749', margin: '4px 0' }}>
                  يفحص سياق كل قطاع: الطوارئ الطبية للأطباء، اشتراك الجيم الساري للبوابات، حالة الوجبة في المطبخ، تسوية سداد الورش، والورديات النشطة للكاشير.
                </p>
              </div>

              {/* Rule-BAC */}
              <div style={{ background: '#FFFDFB', border: '1px solid #EFE4DC', borderRadius: '14px', padding: '14px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
                  <span style={{ background: '#FEE2E2', color: '#B91C1C', padding: '2px 8px', borderRadius: '6px', fontWeight: 800, fontSize: '0.78rem' }}>
                    4. Rule-BAC
                  </span>
                  <b style={{ fontSize: '0.92rem' }}>قواعد الأعمال الصارمة وحماية الـ Rollback</b>
                </div>
                <p style={{ fontSize: '0.8rem', color: '#6B5749', margin: '4px 0' }}>
                  إذا تم رصد محاولة عبث غير مصرح بها من كاشير أو موظف استقبال:
                </p>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', marginTop: '6px', fontSize: '0.76rem', color: '#B91C1C', fontWeight: 700 }}>
                  <span>⚡ تراجع فوري (Rollback) لكافة المعاملات في قاعدة البيانات SQLite.</span>
                  <span>⚡ إبطال ومسح رمز الـ JWT والجلسة النشطة تماماً.</span>
                  <span>⚡ طرد المتسلل فوراً وإعادته لصفحة تسجيل الدخول مع تسجيل محاولة الاختراق في Audit Log.</span>
                </div>
              </div>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              {/* Sector Selector */}
              <div style={{ background: '#FFF5EF', border: '1px solid #F6D6C4', borderRadius: '12px', padding: '12px' }}>
                <label style={{ fontSize: '0.82rem', fontWeight: 800, color: '#C85A2B', display: 'block', marginBottom: '6px' }}>
                  اختر القطاع للاختبار:
                </label>
                <select
                  value={simSector}
                  onChange={(e) => {
                    setSimSector(e.target.value);
                    const newConfig = SECTOR_SIM_OPTIONS[e.target.value];
                    if (newConfig) {
                      setSimRole(newConfig.roles[0].value);
                      setSimTarget(newConfig.targets[0].value);
                    }
                  }}
                  style={{ width: '100%', padding: '8px 12px', borderRadius: '8px', border: '1px solid #E5D5CA', background: '#FFF' }}
                >
                  <option value="maintenance">عيادة أسنان وطب الفم</option>
                  <option value="auto_workshop">ورش إصلاح السيارات</option>
                  <option value="subscriptions_gym">صالات الجيم والاشتراكات</option>
                  <option value="cafe_restaurant">المطاعم والكافيهات</option>
                  <option value="law_firm">مكاتب المحاماة والاستشارات</option>
                  <option value="grocery">سوبر ماركت وبقالة</option>
                  <option value="crm">إدارة علاقات العملاء (CRM)</option>
                </select>
              </div>

              {/* Simulation Configuration Grid */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                <div>
                  <label style={{ fontSize: '0.78rem', fontWeight: 700, color: '#6B5749' }}>دور المستخدم:</label>
                  <select
                    value={simRole}
                    onChange={(e) => setSimRole(e.target.value)}
                    style={{ width: '100%', padding: '6px 10px', borderRadius: '8px', border: '1px solid #E5D5CA', marginTop: '4px' }}
                  >
                    {currentSectorConfig.roles.map((r) => (
                      <option key={r.value} value={r.value}>{r.label}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label style={{ fontSize: '0.78rem', fontWeight: 700, color: '#6B5749' }}>الهدف المستهدف:</label>
                  <select
                    value={simTarget}
                    onChange={(e) => setSimTarget(e.target.value)}
                    style={{ width: '100%', padding: '6px 10px', borderRadius: '8px', border: '1px solid #E5D5CA', marginTop: '4px' }}
                  >
                    {currentSectorConfig.targets.map((t) => (
                      <option key={t.value} value={t.value}>{t.label}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label style={{ fontSize: '0.78rem', fontWeight: 700, color: '#6B5749' }}>نوع الإجراء:</label>
                  <select
                    value={simAction}
                    onChange={(e) => setSimAction(e.target.value)}
                    style={{ width: '100%', padding: '6px 10px', borderRadius: '8px', border: '1px solid #E5D5CA', marginTop: '4px' }}
                  >
                    <option value="read">قراءة / استعراض (Read / View)</option>
                    <option value="write">تعديل أو حذف (Write / Delete)</option>
                    <option value="refund">استرداد مالي (Refund)</option>
                    <option value="void_kitchen_order">إلغاء طلب مطبخ (Void)</option>
                    <option value="close_work_order">تسليم سيارة بدون سداد</option>
                    <option value="gate_pass">عبور بوابة باشتراك منتهي</option>
                  </select>
                </div>

                <div>
                  <label style={{ fontSize: '0.78rem', fontWeight: 700, color: '#6B5749' }}>المبلغ المالي (إن وجد):</label>
                  <input
                    type="number"
                    value={simAmount}
                    onChange={(e) => setSimAmount(e.target.value)}
                    style={{ width: '100%', padding: '6px 10px', borderRadius: '8px', border: '1px solid #E5D5CA', marginTop: '4px' }}
                  />
                </div>
              </div>

              {/* Environment Switches */}
              <div style={{ display: 'flex', gap: '14px', background: '#F8F4F0', padding: '10px 14px', borderRadius: '10px' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.78rem', cursor: 'pointer' }}>
                  <input type="checkbox" checked={simShiftOpen} onChange={(e) => setSimShiftOpen(e.target.checked)} />
                  وردية العمل مفتوحة ونشطة
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.78rem', cursor: 'pointer' }}>
                  <input type="checkbox" checked={simEmergency} onChange={(e) => setSimEmergency(e.target.checked)} />
                  حالة طوارئ نشطة
                </label>
              </div>

              {/* Simulation Result Card */}
              <div
                style={{
                  borderRadius: '12px',
                  padding: '14px',
                  border: `1px solid ${simResult.allowed ? '#86EFAC' : '#FCA5A5'}`,
                  background: simResult.allowed ? '#F0FDF4' : '#FEF2F2',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '6px' }}>
                  <span style={{ fontSize: '1.2rem' }}>{simResult.allowed ? '✅' : '🚨'}</span>
                  <b style={{ fontSize: '0.94rem', color: simResult.allowed ? '#166534' : '#991B1B' }}>
                    {simResult.allowed ? 'الوصول مصرح به (Permitted)' : 'تم حظر الوصول ورصد خرق أمني (Denied / Breach)'}
                  </b>
                  <span
                    style={{
                      marginRight: 'auto',
                      fontSize: '0.74rem',
                      fontWeight: 800,
                      padding: '2px 8px',
                      borderRadius: '6px',
                      background: simResult.allowed ? '#DCFCE7' : '#FEE2E2',
                      color: simResult.allowed ? '#15803D' : '#B91C1C',
                    }}
                  >
                    النظام الحاسم: {simResult.model || 'Unified'}
                  </span>
                </div>

                <p style={{ fontSize: '0.82rem', margin: '4px 0', color: simResult.allowed ? '#14532D' : '#7F1D1D' }}>
                  السبب الأمني: {simResult.reason}
                </p>

                {!simResult.allowed && (simResult.breach || simResult.requiresRollback) && (
                  <div style={{ marginTop: '8px', paddingTop: '8px', borderTop: '1px dashed #F87171', fontSize: '0.76rem', color: '#B91C1C' }}>
                    🛡️ <b>إجراءات الدفاع التلقائي المنفذة فوراً:</b>
                    <ul style={{ margin: '4px 0 0 16px', padding: 0 }}>
                      <li>تنفيذ استرجاع فوري لقاعدة البيانات (SQLite Transaction ROLLBACK).</li>
                      <li>إلغاء وحذف رمز الـ JWT الخاص بالمستخدم ({mockUser.username}) نهائياً.</li>
                      <li>تحويل فوري لشاشة تسجيل الدخول مع تسجيل البصمة في سجل التدقيق (Audit Log).</li>
                    </ul>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="dental-mac-window-footer">
          <button type="button" className="dental-btn dental-btn-primary" onClick={onClose}>
            إغلاق نافذة الأمان
          </button>
        </div>
      </div>
    </div>
  );
}
