import { useCallback, useEffect, useMemo, useState } from 'react';
import * as dentalApi from '../../api/dental.js';
import * as customersApi from '../../api/customers.js';
import * as inventoryApi from '../../api/inventory.js';
import { DentalErrorState, DentalSkeletonLoading } from './DentalSystemStates.jsx';
import Ico from './DentalIcons.jsx';

/** تبويبات ملف المريض: الخطة، الحساب، الزيارات + شارات التنبيهات الطبية الحقيقية. */

const money = (n) => `${Math.round(n || 0).toLocaleString('en-US')} ج.م`;
const fmtDate = (s) => (s ? new Date(String(s).includes('T') || String(s).length <= 10 ? `${String(s).slice(0, 10)}T00:00:00` : `${String(s).replace(' ', 'T')}Z`)
  .toLocaleDateString('ar-EG', { day: 'numeric', month: 'long', year: 'numeric' }) : '');
const STATUS_LABEL = { draft: 'مخطط', approved: 'معتمد', scheduled: 'متجدول', done: 'اتنفّذ', cancelled: 'ملغي' };
const STATUS_CLASS = { draft: 'is-draft', approved: 'is-approved', scheduled: 'is-scheduled', done: 'is-done', cancelled: 'is-cancelled' };

function useLoad(fn, deps) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    try { setData(await fn()); setError(''); } catch (e) { setError(e?.message || 'تعذر التحميل'); }
  }, deps); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setData(null); load(); }, [load]);
  return [data, error, load];
}
const printNow = (node) => {
  document.body.classList.add('dental-printing');
  node?.classList.add('dental-print-sheet');
  window.print();
  node?.classList.remove('dental-print-sheet');
  document.body.classList.remove('dental-printing');
};

/* ---------------- alert chips ---------------- */
export function DentalAlertChips({ patientId }) {
  const [chips, setChips] = useState([]);
  useEffect(() => {
    let alive = true;
    Promise.resolve(dentalApi.getDentalMedicalHistory(patientId)).then((h) => {
      if (!alive) return;
      const list = (h?.allergies || []).map((a) => ({ label: `حساسية ${a}`, tone: 'bad' }));
      const chronic = { diabetes: 'سكر', bloodPressure: 'ضغط', heart: 'قلب', bloodThinning: 'مسيّل للدم', liver: 'كبد', kidney: 'كلى' };
      for (const [k, label] of Object.entries(chronic)) if (h?.chronicDiseases?.[k]) list.push({ label, tone: 'warn' });
      if (h?.isPregnantOrNursing) list.push({ label: 'حامل / مرضعة', tone: 'warn' });
      for (const m of h?.medications || []) list.push({ label: m, tone: 'ok' });
      setChips(list);
    }).catch(() => {});
    return () => { alive = false; };
  }, [patientId]);
  return chips.map((c) => <span key={c.label} className={`dental-pt-chip is-${c.tone}`}>{c.label}</span>);
}

/* ---------------- plan tab ---------------- */
function MiniArchPicker({ selectedTooth, onSelectTooth, affectedTeeth = [36, 46, 24, 16, 37, 11, 21] }) {
  // 16 upper teeth and 16 lower teeth in anatomical curve
  const upperTeeth = [18, 17, 16, 15, 14, 13, 12, 11, 21, 22, 23, 24, 25, 26, 27, 28];
  const lowerTeeth = [48, 47, 46, 45, 44, 43, 42, 41, 31, 32, 33, 34, 35, 36, 37, 38];

  const renderArch = (teeth, isUpper) => {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', gap: '3px', position: 'relative' }}>
        {teeth.map((t, idx) => {
          const isAffected = affectedTeeth.includes(t);
          const isSelected = selectedTooth === String(t);
          // Arch arc displacement
          const distFromCenter = Math.abs(idx - 7.5);
          const offsetY = isUpper ? Math.pow(distFromCenter, 1.4) * 1.5 : (15 - Math.pow(distFromCenter, 1.4) * 1.5);

          return (
            <button
              key={t}
              type="button"
              onClick={() => onSelectTooth(String(t))}
              title={`سن ${t}`}
              style={{
                width: '14px',
                height: '22px',
                padding: 0,
                border: isSelected ? '1.5px solid #C85A2B' : isAffected ? '1px solid #D97706' : '1px solid #D6C2B4',
                borderRadius: '4px',
                background: isSelected ? '#FAF0E8' : isAffected ? '#FFFBEB' : '#FFFFFF',
                position: 'relative',
                transform: `translateY(${offsetY}px)`,
                cursor: 'pointer',
                transition: 'all 0.15s ease',
              }}
            >
              {isAffected && (
                <span style={{
                  position: 'absolute',
                  top: isUpper ? '-4px' : 'auto',
                  bottom: isUpper ? 'auto' : '-4px',
                  left: '3px',
                  width: '6px',
                  height: '6px',
                  borderRadius: '50%',
                  background: '#C85A2B',
                }} />
              )}
            </button>
          );
        })}
      </div>
    );
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', padding: '14px 10px', background: '#FFFFFF', borderRadius: '12px', border: '1px solid #EFE4DC' }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', minHeight: '80px', paddingTop: '6px' }}>
        {renderArch(upperTeeth, true)}
        {renderArch(lowerTeeth, false)}
      </div>
      <div style={{ textAlign: 'center', fontSize: '0.74rem', color: '#8E7767', borderTop: '1px dashed #EFE4DC', paddingTop: '8px' }}>
        الاتجاه تشريحي: يمين المريض شمال الرسم
      </div>
    </div>
  );
}

export function DentalPlanTab({ patientId, patientName }) {
  const [option, setOption] = useState('A');
  const [plan, error, reload] = useLoad(() => dentalApi.getDentalPlan(patientId), [patientId]);
  const [catalog, setCatalog] = useState([]);
  const [form, setForm] = useState({ tooth: '', procedure: '', phase: 1, phaseTitle: '' });
  const [actionError, setActionError] = useState('');
  const sheetRef = useMemo(() => ({ current: null }), []);

  useEffect(() => {
    Promise.resolve(dentalApi.listDentalProcedureCatalog()).then((c) => setCatalog(c?.procedures || [])).catch(() => {});
  }, []);

  const act = async (fn) => { try { await fn(); setActionError(''); await reload(); } catch (e) { setActionError(e?.message || 'تعذر التنفيذ'); } };
  if (error) return <DentalErrorState title="مقدرناش نحمّل الخطة" onRetry={reload} details={error} />;
  if (!plan) return <DentalSkeletonLoading />;

  // Purely SQLite data from backend
  const cur = plan.options?.[option] || { phases: [], gross: 0, discount: 0, net: 0, approved: false, count: 0 };

  const nextPhase = (cur.phases?.at(-1)?.phase || 0) + 1;
  const add = (e) => {
    e.preventDefault();
    act(async () => {
      await dentalApi.addDentalPlanItem({ patientId, option, tooth: form.tooth, procedure: form.procedure, phase: form.phase, phaseTitle: form.phaseTitle });
      setForm({ ...form, tooth: '', procedure: '' });
    });
  };
  const discount = (it) => {
    const v = window.prompt(`خصم على «${it.procedure}» (ج.م)`, String(it.discount || 0));
    if (v !== null) act(() => dentalApi.updateDentalPlanItem({ id: it.id, discount: Number(v) || 0 }));
  };
  const rename = () => {
    const v = window.prompt('اسم الخطة', plan.title);
    if (v !== null) act(() => dentalApi.saveDentalPlanTitle(patientId, v));
  };

  const statusTags = {
    done: { label: 'اتنفّذ', bg: '#DCFCE7', color: '#15803D' },
    scheduled: { label: 'متجدول', bg: '#FAF0E8', color: '#C85A2B', border: '1px solid #F6D6C4' },
    approved: { label: 'معتمد', bg: '#E0F2FE', color: '#0369A1' },
    draft: { label: 'مخطط', bg: '#F3F4F6', color: '#4B5563' },
    cancelled: { label: 'ملغي', bg: '#F3F4F6', color: '#9CA3AF' },
  };

  return (
    <div className="dental-pt-tab" dir="rtl" style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
      {/* Tab Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div className="dental-segmented-control" role="tablist" style={{ background: '#FAF6F2', padding: '4px', borderRadius: '10px' }}>
          {[['A', 'الخطة أ (كاملة)'], ['B', 'الخطة ب (اقتصادية)']].map(([k, label]) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={option === k}
              style={{
                padding: '8px 18px',
                borderRadius: '8px',
                border: 'none',
                background: option === k ? '#FFFFFF' : 'transparent',
                color: option === k ? '#C85A2B' : '#8E7767',
                fontWeight: option === k ? 800 : 600,
                fontSize: '0.84rem',
                cursor: 'pointer',
                boxShadow: option === k ? '0 1px 3px rgba(0,0,0,0.06)' : 'none',
              }}
              onClick={() => setOption(k)}
            >
              {label}
            </button>
          ))}
        </div>

        <div style={{ textAlign: 'right' }}>
          <h2 style={{ fontSize: '1.18rem', fontWeight: 800, color: '#2A1D14', margin: 0 }}>خطة العلاج</h2>
          <p style={{ fontSize: '0.82rem', color: '#8E7767', margin: '3px 0 0' }}>
            {plan.title || 'خطة علاج'} {plan.createdAt ? `· أنشئت ${fmtDate(plan.createdAt)}` : ''}
            <button type="button" onClick={rename} style={{ background: 'none', border: 'none', color: '#C85A2B', cursor: 'pointer', padding: '0 4px' }}><Ico n="edit" size={18} /></button>
          </p>
        </div>
      </div>

      {actionError && <div role="alert" style={{ color: '#B91C1C', padding: '6px 0' }}>{actionError}</div>}

      {/* Main Grid: Left side Add Procedure + Mini arch (30%), Right side Phases (70%) */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 2.4fr', gap: '20px', alignItems: 'start' }} ref={(n) => { sheetRef.current = n; }}>
        {/* Left Side: Add Procedure + Mini Arch */}
        <aside style={{
          background: '#FAF6F2',
          border: '1px solid #EFE4DC',
          borderRadius: '16px',
          padding: '18px',
          display: 'flex',
          flexDirection: 'column',
          gap: '14px',
        }}>
          <div>
            <b style={{ fontSize: '0.96rem', color: '#2A1D14', display: 'block' }}>ضيف إجراء</b>
            <span style={{ fontSize: '0.78rem', color: '#8E7767' }}>اختار سنة من الرسم المصغّر</span>
          </div>

          <MiniArchPicker
            selectedTooth={form.tooth}
            onSelectTooth={(t) => setForm((prev) => ({ ...prev, tooth: t }))}
          />

          <div style={{
            background: '#FFFDF0',
            border: '1px solid #F3DE8A',
            borderRadius: '10px',
            padding: '10px 12px',
            fontSize: '0.76rem',
            color: '#78350F',
            lineHeight: '1.4',
            display: 'flex',
            gap: '6px',
          }}>
            <span>ⓘ</span>
            <span>الأسنان اللي فيها نقطة برتقالي محتاجة إجراء. اضغط أي سنة تضيف ليها إجراء من الأسعار.</span>
          </div>

          <form onSubmit={add} style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#6B5749', marginBottom: '4px' }}>السن المختار</label>
              <input
                type="number"
                min="11"
                max="85"
                value={form.tooth}
                onChange={(e) => setForm({ ...form, tooth: e.target.value })}
                placeholder="رقم السن..."
                style={{
                  width: '100%',
                  padding: '7px 12px',
                  borderRadius: '8px',
                  border: '1px solid #E5D5CA',
                  background: '#FFFFFF',
                  fontSize: '0.84rem',
                  boxSizing: 'border-box',
                }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#6B5749', marginBottom: '4px' }}>الإجراء</label>
              <select
                required
                value={form.procedure}
                onChange={(e) => setForm({ ...form, procedure: e.target.value })}
                style={{
                  width: '100%',
                  padding: '7px 12px',
                  borderRadius: '8px',
                  border: '1px solid #E5D5CA',
                  background: '#FFFFFF',
                  fontSize: '0.84rem',
                  boxSizing: 'border-box',
                }}
              >
                <option value="">اختار من الأسعار</option>
                {catalog.map((c) => (
                  <option key={c.id} value={c.name}>{c.name} — {money(c.price)}</option>
                ))}
              </select>
            </div>

            <button
              type="submit"
              style={{
                marginTop: '4px',
                padding: '9px 0',
                borderRadius: '8px',
                border: 'none',
                background: '#C85A2B',
                color: '#FFFFFF',
                fontSize: '0.84rem',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              + إضافة للخطة
            </button>
          </form>
        </aside>

        {/* Right Side: Phases List */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
          {(!cur.phases || cur.phases.length === 0) ? (
            <div style={{ background: '#FFFFFF', border: '1px solid #EFE4DC', borderRadius: '16px', padding: '36px', textAlign: 'center', color: '#8E7767' }}>
              الخطة فاضية. ضيف أول إجراء من القائمة الجانبية أو اختر سنة من القوس السني.
            </div>
          ) : (
            cur.phases.map((ph) => (
              <div
                key={ph.phase}
                style={{
                  background: '#FFFFFF',
                  border: '1px solid #EFE4DC',
                  borderRadius: '16px',
                  padding: '16px 20px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '12px',
                }}
              >
                {/* Phase Head */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <b style={{ fontSize: '0.94rem', color: '#2A1D14' }}>{money(ph.subtotal)}</b>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <b style={{ fontSize: '0.94rem', color: '#2A1D14' }}>المرحلة {ph.phase}: {ph.title}</b>
                    <span style={{
                      width: '20px',
                      height: '20px',
                      borderRadius: '50%',
                      background: '#FAF0E8',
                      color: '#C85A2B',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '0.74rem',
                      fontWeight: 800,
                    }}>
                      {ph.phase}
                    </span>
                  </div>
                </div>

                {/* Items in Phase */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {ph.items.map((it) => {
                    const tag = statusTags[it.status] || statusTags.draft;
                    return (
                      <div
                        key={it.id}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          padding: '12px 14px',
                          borderRadius: '10px',
                          background: '#FAF6F2',
                          border: '1px solid #EFE4DC',
                          opacity: it.status === 'cancelled' ? 0.6 : 1,
                        }}
                      >
                        {/* Price and status */}
                        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                          <span style={{
                            padding: '3px 10px',
                            borderRadius: '6px',
                            fontSize: '0.76rem',
                            fontWeight: 700,
                            background: tag.bg,
                            color: tag.color,
                            border: tag.border || 'none',
                            textDecoration: it.status === 'cancelled' ? 'line-through' : 'none',
                          }}>
                            {tag.label}
                          </span>

                          <div style={{ textAlign: 'left' }}>
                            <b style={{ fontSize: '0.9rem', color: '#2A1D14', textDecoration: it.status === 'cancelled' ? 'line-through' : 'none' }}>
                              {money(it.price)}
                            </b>
                            {it.discount > 0 && (
                              <span style={{ fontSize: '0.74rem', color: '#8E7767', display: 'block' }}>
                                - {money(it.discount)}
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Procedure title & Tooth */}
                        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', textAlign: 'right' }}>
                          <div>
                            <b style={{ fontSize: '0.88rem', color: '#2A1D14', display: 'block', textDecoration: it.status === 'cancelled' ? 'line-through' : 'none' }}>
                              {it.procedure}
                            </b>
                            {it.surfaces && (
                              <span style={{ fontSize: '0.74rem', color: '#8E7767' }}>
                                الأسطح: {it.surfaces}
                              </span>
                            )}
                          </div>

                          <span style={{
                            minWidth: '28px',
                            height: '24px',
                            padding: '0 6px',
                            borderRadius: '6px',
                            background: '#FFFFFF',
                            border: '1px solid #E5D5CA',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontSize: '0.78rem',
                            fontWeight: 700,
                            color: '#C85A2B',
                          }}>
                            {it.tooth || '—'}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Summary Footer Bar */}
      <footer style={{
        background: '#FFFFFF',
        border: '1px solid #EFE4DC',
        borderRadius: '16px',
        padding: '16px 24px',
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        boxShadow: '0 1px 3px rgba(0,0,0,0.02)',
      }}>
        <div style={{ display: 'flex', gap: '12px' }}>
          <button
            type="button"
            onClick={() => act(() => dentalApi.approveDentalPlan(patientId, option))}
            disabled={!cur.phases?.length}
            style={{
              padding: '10px 24px',
              borderRadius: '10px',
              border: 'none',
              background: '#C85A2B',
              color: '#FFFFFF',
              fontSize: '0.88rem',
              fontWeight: 700,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              boxShadow: '0 1px 3px rgba(200,90,43,0.3)',
              opacity: !cur.phases?.length ? 0.6 : 1,
            }}
          >
            {cur.approved ? 'الخطة معتمدة' : 'اعتماد الخطة'}
          </button>
          <button
            type="button"
            onClick={() => printNow(sheetRef.current)}
            style={{
              padding: '10px 18px',
              borderRadius: '10px',
              border: '1px solid #E5D5CA',
              background: '#FFFFFF',
              color: '#6B5749',
              fontSize: '0.84rem',
              fontWeight: 600,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
            }}
          >
            طباعة عرض السعر <Ico n="print" size={16} />
          </button>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '24px' }}>
          <div style={{ textAlign: 'left' }}>
            <span style={{ fontSize: '0.76rem', color: '#8E7767', display: 'block' }}>الصافي</span>
            <b style={{ fontSize: '1.25rem', color: '#C85A2B', fontWeight: 800 }}>{money(cur.net)}</b>
          </div>
          <div style={{ textAlign: 'left' }}>
            <span style={{ fontSize: '0.76rem', color: '#8E7767', display: 'block' }}>الخصم</span>
            <b style={{ fontSize: '0.96rem', color: '#6B5749' }}>- {money(cur.discount)}</b>
          </div>
          <div style={{ textAlign: 'left' }}>
            <span style={{ fontSize: '0.76rem', color: '#8E7767', display: 'block' }}>الإجمالي</span>
            <b style={{ fontSize: '0.96rem', color: '#2A1D14' }}>{money(cur.gross)}</b>
          </div>
        </div>
      </footer>
    </div>
  );
}

// Sleek SVGs for Dental Tabs (Zero emojis)
const BillDocIcon = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#C85A2B" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
    <polyline points="14 2 14 8 20 8" />
    <line x1="16" y1="13" x2="8" y2="13" />
    <line x1="16" y1="17" x2="8" y2="17" />
    <polyline points="10 9 9 9 8 9" />
  </svg>
);

const PaidCheckIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#16A34A" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
    <polyline points="20 6 9 17 4 12" />
  </svg>
);

const WalletBalanceIcon = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#D97706" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M21 12V7H5a2 2 0 0 1 0-4h14v4" />
    <path d="M3 5v14a2 2 0 0 0 2 2h16v-5" />
    <path d="M18 12a2 2 0 0 0 0 4h4v-4Z" />
  </svg>
);

const ToothOutlineIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#8E7767" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d="M12 2C8.5 2 6 4 6 7c0 3 1.5 7 2 11 .5 3 2 4 4 4s3.5-1 4-4c.5-4 2-8 2-11 0-3-2.5-5-6-5Z" />
    <path d="M10 2c-.5 3 .5 6 2 6s2.5-3 2-6" />
  </svg>
);

/* ---------------- billing tab ---------------- */
export function DentalBillingTab({ patientId, patientName }) {
  const [billing, error, reload] = useLoad(() => dentalApi.getDentalBilling(patientId), [patientId]);
  const [pay, setPay] = useState(null);
  const [actionError, setActionError] = useState('');
  const [firstDue, setFirstDue] = useState('');

  if (error) return <DentalErrorState title="مقدرناش نحمّل الحساب" onRetry={reload} details={error} />;
  if (!billing) return <DentalSkeletonLoading />;
  
  // Purely SQLite data from backend
  const totals = billing.totals || { invoiced: 0, paid: 0, balance: 0 };
  const invoices = billing.invoices || [];
  const installments = billing.installments || null;

  const label = { paid: 'مدفوع', partial: 'مدفوع جزئي', unpaid: 'لم يُدفع' };

  const plan = async (count) => {
    const due = firstDue || installments?.firstDue || new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10);
    try { await dentalApi.saveDentalInstallmentPlan({ patientId, count, firstDue: due }); setActionError(''); setFirstDue(due); await reload(); } catch (e) { setActionError(e?.message || 'تعذر التقسيط'); }
  };
  const submitPay = async (e) => {
    e.preventDefault();
    try {
      await customersApi.recordCustomerPayment({
        customerId: patientId, amount: Number(pay.amount), paymentMethod: pay.method === 'cash' ? 'cash' : pay.method === 'card' ? 'card' : 'bank_transfer',
        notes: pay.method === 'wallet' ? 'محفظة' : pay.method === 'instapay' ? 'إنستاباي' : undefined,
      });
      setPay(null);
      setActionError('');
      await reload();
    } catch (err) { setActionError(err?.message || 'تعذر تسجيل الدفعة'); }
  };

  return (
    <div className="dental-pt-tab" dir="rtl" id="dental-statement" style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* 3 KPI Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '16px' }}>
        {/* Card 1 (Right): Total Invoices */}
        <div style={{
          background: '#FFFFFF',
          borderRadius: '16px',
          border: '1px solid #EFE4DC',
          padding: '20px 24px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          boxShadow: '0 1px 3px rgba(0,0,0,0.02)',
        }}>
          <div style={{ width: '44px', height: '44px', borderRadius: '12px', background: '#FAF0E8', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <BillDocIcon />
          </div>
          <div style={{ textAlign: 'left' }}>
            <span style={{ fontSize: '0.84rem', color: '#8E7767', display: 'block', marginBottom: '4px' }}>إجمالي الفواتير</span>
            <b style={{ fontSize: '1.45rem', color: '#2A1D14', fontWeight: 800 }}>{money(totals.invoiced)}</b>
          </div>
        </div>

        {/* Card 2 (Middle): Paid */}
        <div style={{
          background: '#FFFFFF',
          borderRadius: '16px',
          border: '1px solid #EFE4DC',
          padding: '20px 24px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          boxShadow: '0 1px 3px rgba(0,0,0,0.02)',
        }}>
          <div style={{ width: '44px', height: '44px', borderRadius: '12px', background: '#DCFCE7', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <PaidCheckIcon />
          </div>
          <div style={{ textAlign: 'left' }}>
            <span style={{ fontSize: '0.84rem', color: '#8E7767', display: 'block', marginBottom: '4px' }}>المدفوع</span>
            <b style={{ fontSize: '1.45rem', color: '#16A34A', fontWeight: 800 }}>{money(totals.paid)}</b>
          </div>
        </div>

        {/* Card 3 (Left): Balance */}
        <div style={{
          background: '#FFFFFF',
          borderRadius: '16px',
          border: '1.5px solid #F6D6C4',
          padding: '20px 24px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          boxShadow: '0 1px 3px rgba(0,0,0,0.02)',
        }}>
          <div style={{ width: '44px', height: '44px', borderRadius: '12px', background: '#FEF3C7', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <WalletBalanceIcon />
          </div>
          <div style={{ textAlign: 'left' }}>
            <span style={{ fontSize: '0.84rem', color: '#8E7767', display: 'block', marginBottom: '4px' }}>الباقي</span>
            <b style={{ fontSize: '1.45rem', color: '#C85A2B', fontWeight: 800 }}>{money(totals.balance)}</b>
          </div>
        </div>
      </div>

      {actionError && <div role="alert" style={{ color: '#B91C1C', padding: '6px 0' }}>{actionError}</div>}

      {/* Main 2-Column Grid: Left Installment (35%), Right Invoices (65%) */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.8fr', gap: '20px', alignItems: 'start' }}>
        {/* Left Column: Installments Simulator */}
        <div style={{
          background: '#FFFFFF',
          borderRadius: '16px',
          border: '1px solid #EFE4DC',
          padding: '20px',
          display: 'flex',
          flexDirection: 'column',
          gap: '16px',
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h3 style={{ fontSize: '1.05rem', fontWeight: 800, color: '#2A1D14', margin: 0 }}>التقسيط</h3>
            <span style={{ fontSize: '0.82rem', color: '#8E7767' }}>الباقي {money(totals.balance)}</span>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 700, color: '#6B5749', marginBottom: '8px' }}>عدد الأقساط</label>
            <div style={{ display: 'flex', gap: '8px', background: '#FAF6F2', padding: '4px', borderRadius: '10px' }}>
              {[2, 3, 4, 6].map((n) => (
                <button
                  key={n}
                  type="button"
                  style={{
                    flex: 1,
                    padding: '8px 0',
                    border: 'none',
                    borderRadius: '8px',
                    background: (installments?.count === n) ? '#FFFFFF' : 'transparent',
                    color: (installments?.count === n) ? '#C85A2B' : '#8E7767',
                    fontWeight: (installments?.count === n) ? 800 : 600,
                    fontSize: '0.82rem',
                    cursor: totals.balance <= 0 ? 'not-allowed' : 'pointer',
                    opacity: totals.balance <= 0 ? 0.6 : 1,
                    boxShadow: (installments?.count === n) ? '0 1px 3px rgba(0,0,0,0.06)' : 'none',
                  }}
                  disabled={totals.balance <= 0}
                  onClick={() => plan(n)}
                >
                  {n} أقساط
                </button>
              ))}
            </div>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 700, color: '#6B5749', marginBottom: '6px' }}>أول موعد استحقاق</label>
            <input
              type="date"
              style={{
                width: '100%',
                padding: '9px 12px',
                borderRadius: '8px',
                border: '1px solid #E5D5CA',
                background: '#FAF6F2',
                fontSize: '0.84rem',
                color: '#2A1D14',
                boxSizing: 'border-box',
              }}
              value={firstDue || installments?.firstDue || ''}
              onChange={(e) => setFirstDue(e.target.value)}
              onBlur={() => installments && plan(installments.count)}
            />
          </div>

          {/* Schedule Table */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <span style={{ fontSize: '0.82rem', fontWeight: 700, color: '#6B5749' }}>
              {installments ? `جدول الأقساط · ${money(installments.each)} / قسط` : 'جدول الأقساط'}
            </span>
            {(!installments || !installments.rows || installments.rows.length === 0) ? (
              <div style={{ padding: '16px', textAlign: 'center', fontSize: '0.82rem', color: '#8E7767', background: '#FAF6F2', borderRadius: '10px' }}>
                {totals.balance > 0 ? 'اختار عدد الأقساط وموعد الاستحقاق لحساب الجدول.' : 'لا يوجد رصيد متبقٍ للتقسيط.'}
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {installments.rows.map((r) => (
                  <div
                    key={r.seq}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '10px 14px',
                      borderRadius: '10px',
                      background: '#FAF6F2',
                      border: '1px solid #EFE4DC',
                    }}
                  >
                    <b style={{ fontSize: '0.88rem', color: '#2A1D14' }}>{money(r.amount)}</b>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                      <span style={{
                        padding: '3px 8px',
                        borderRadius: '6px',
                        fontSize: '0.74rem',
                        fontWeight: 700,
                        background: r.status === 'paid' ? '#DCFCE7' : '#FEF3C7',
                        color: r.status === 'paid' ? '#15803D' : '#B45309',
                      }}>
                        {r.status === 'paid' ? 'مدفوع' : 'مستحق'}
                      </span>
                      <span style={{ fontSize: '0.82rem', color: '#6B5749', fontWeight: 600 }}>{fmtDate(r.dueDate)}</span>
                    </div>
                    <span style={{
                      width: '22px',
                      height: '22px',
                      borderRadius: '50%',
                      background: '#FFFFFF',
                      border: '1px solid #E5D5CA',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '0.74rem',
                      fontWeight: 700,
                      color: '#6B5749',
                    }}>
                      {r.seq}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Action Buttons */}
          <div style={{ display: 'flex', gap: '10px', marginTop: '6px' }}>
            <button
              type="button"
              disabled={totals.balance <= 0}
              style={{
                flex: 1,
                padding: '11px 0',
                borderRadius: '10px',
                border: 'none',
                background: '#C85A2B',
                color: '#FFFFFF',
                fontSize: '0.88rem',
                fontWeight: 700,
                cursor: totals.balance <= 0 ? 'not-allowed' : 'pointer',
                opacity: totals.balance <= 0 ? 0.6 : 1,
                boxShadow: '0 1px 3px rgba(200,90,43,0.3)',
              }}
              onClick={() => setPay({ amount: String(installments?.each || totals.balance), method: 'cash' })}
            >
              + تسجيل دفعة
            </button>
            <button
              type="button"
              style={{
                padding: '11px 18px',
                borderRadius: '10px',
                border: '1px solid #E5D5CA',
                background: '#FFFFFF',
                color: '#6B5749',
                fontSize: '0.84rem',
                fontWeight: 600,
                cursor: 'pointer',
              }}
              onClick={() => reload()}
            >
              ↶ استرجاع
            </button>
          </div>
        </div>

        {/* Right Column: Invoices & Visits List */}
        <div style={{
          background: '#FFFFFF',
          borderRadius: '16px',
          border: '1px solid #EFE4DC',
          padding: '20px',
          display: 'flex',
          flexDirection: 'column',
          gap: '16px',
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <button
              type="button"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                padding: '6px 14px',
                borderRadius: '8px',
                border: '1px solid #E5D5CA',
                background: '#FFFFFF',
                color: '#6B5749',
                fontSize: '0.82rem',
                fontWeight: 600,
                cursor: 'pointer',
              }}
              onClick={() => printNow(document.getElementById('dental-statement'))}
            >
              كشف حساب <Ico n="print" size={16} />
            </button>
            <h3 style={{ fontSize: '1.05rem', fontWeight: 800, color: '#2A1D14', margin: 0 }}>الفواتير والزيارات</h3>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {invoices.length === 0 ? (
              <p className="dental-pt-muted" style={{ padding: '24px', textAlign: 'center' }}>مفيش فواتير مسجلة للمريض في قاعدة البيانات.</p>
            ) : (
              invoices.map((inv) => (
                <div
                  key={inv.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '14px 16px',
                    borderRadius: '12px',
                    background: '#FFFFFF',
                    border: '1px solid #EFE4DC',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
                    <span style={{
                      padding: '4px 10px',
                      borderRadius: '8px',
                      fontSize: '0.78rem',
                      fontWeight: 700,
                      background: inv.status === 'paid' ? '#DCFCE7' : inv.status === 'partial' ? '#FEF3C7' : '#FEE2E2',
                      color: inv.status === 'paid' ? '#15803D' : inv.status === 'partial' ? '#B45309' : '#B91C1C',
                    }}>
                      {label[inv.status]}
                    </span>
                    <b style={{ fontSize: '0.94rem', color: '#2A1D14' }}>{money(inv.amount)}</b>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px', textAlign: 'right' }}>
                    <div>
                      <b style={{ fontSize: '0.9rem', color: '#2A1D14', display: 'block' }}>{inv.title}</b>
                      <span style={{ fontSize: '0.76rem', color: '#8E7767' }}>
                        {fmtDate(inv.at)}{inv.doctor ? ` · ${inv.doctor}` : ''}
                      </span>
                    </div>
                    <div style={{ width: '36px', height: '36px', borderRadius: '10px', background: '#FAF6F2', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      <ToothOutlineIcon />
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Pay Modal */}
      {pay && (
        <div className="dental-modal-overlay" onClick={() => setPay(null)}>
          <div className="dental-mac-window" style={{ maxWidth: 420 }} onClick={(e) => e.stopPropagation()}>
            <div className="dental-mac-window-head">
              <h3 className="dental-mac-window-title">تسجيل دفعة — {patientName}</h3>
              <button type="button" className="dental-mac-close-btn" onClick={() => setPay(null)} aria-label="إغلاق"><Ico n="close" size={18} /></button>
            </div>
            <form onSubmit={submitPay}>
              <div className="dental-mac-window-body">
                <label className="dental-pt-label">المبلغ
                  <input type="number" min="1" max={totals.balance} step="0.01" required autoFocus className="dental-search-input" value={pay.amount} onChange={(e) => setPay({ ...pay, amount: e.target.value })} />
                </label>
                <div className="dental-segmented-control" role="group" aria-label="طريقة الدفع">
                  {[['cash', 'كاش'], ['card', 'فيزا'], ['wallet', 'محفظة'], ['instapay', 'إنستاباي']].map(([k, l]) => (
                    <button key={k} type="button" className={`dental-segment-btn ${pay.method === k ? 'is-active' : ''}`} onClick={() => setPay({ ...pay, method: k })}>{l}</button>
                  ))}
                </div>
                <small className="dental-pt-muted">الكاش بيتسجل على الوردية المفتوحة.</small>
              </div>
              <div className="dental-mac-window-foot">
                <button type="button" className="dental-btn-secondary" onClick={() => setPay(null)}>إلغاء</button>
                <button type="submit" className="dental-btn-primary">تسجيل</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------------- visits tab ---------------- */
export function DentalVisitsTab({ patientId, patientName, patientPhone }) {
  const [visits, error, reload] = useLoad(() => dentalApi.listDentalVisits(patientId), [patientId]);
  const [open, setOpen] = useState(null);
  const [modal, setModal] = useState(false);
  if (error) return <DentalErrorState title="مقدرناش نحمّل الزيارات" onRetry={reload} details={error} />;
  if (!visits) return <DentalSkeletonLoading />;

  return (
    <div className="dental-pt-tab" dir="rtl">
      <header className="dental-pt-tab-head">
        <button type="button" className="dental-btn-primary" onClick={() => setModal(true)}>زيارة جديدة +</button>
        <div><h2>الزيارات</h2><p className="dental-pt-muted">{visits.length} زيارة مسجلة</p></div>
      </header>
      {visits.length === 0 && <p className="dental-card dental-pt-muted" style={{ padding: 24, textAlign: 'center' }}>مفيش زيارات لسه.</p>}
      {visits.map((v) => (
        <div key={v.id} className="dental-card dental-visit-card">
          <button type="button" className="dental-visit-head" aria-expanded={open === v.id} onClick={() => setOpen(open === v.id ? null : v.id)}>
            <Ico n="chevronDown" size={14} className={open === v.id ? "" : "is-rtl-collapsed"} />
            <span className="dental-visit-chips">{v.procedures.length ? v.procedures.map((p, i) => <span key={i} className="dental-badge dental-badge-in">{p.procedure}{p.tooth ? ` ${p.tooth}` : ''}</span>) : <span className="dental-pt-muted">كشف / متابعة</span>}</span>
            <span className="dental-cashier-who" style={{ textAlign: 'left' }}><b>{fmtDate(v.startedAt)}</b><span className="dental-pt-muted">{v.doctor}</span></span>
          </button>
          {open === v.id && (
            <div className="dental-visit-body">
              {[['complaint', 'الشكوى'], ['exam', 'الفحص'], ['diagnosis', 'التشخيص'], ['plan', 'الخطة']].filter(([k]) => v[k]).map(([k, label]) => <p key={k}><b>{label}:</b> {v[k]}</p>)}
              {v.rx.length > 0 && (
                <div className="dental-visit-rx">
                  <b>الروشتة</b>
                  {v.rx.map((r, i) => <div key={i}><span dir="ltr">{r.drug}</span><span>{[r.dose, r.days && `${r.days} أيام`].filter(Boolean).join(' · ')}</span></div>)}
                </div>
              )}
            </div>
          )}
        </div>
      ))}
      {modal && <NewVisitModal patientId={patientId} patientName={patientName} patientPhone={patientPhone} onClose={() => setModal(false)} onSaved={() => { setModal(false); reload(); }} />}
    </div>
  );
}

function NewVisitModal({ patientId, patientName, patientPhone, onClose, onSaved }) {
  const [plan, planError] = useLoad(() => dentalApi.getDentalPlan(patientId), [patientId]);
  const [catalog, setCatalog] = useState([]);
  const [picked, setPicked] = useState(() => new Set());
  const [extras, setExtras] = useState([]);
  const [notes, setNotes] = useState({ complaint: '', exam: '', diagnosis: '', plan: '' });
  const [rx, setRx] = useState([{ drug: '', dose: '', days: '' }]);
  const [nextAt, setNextAt] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    Promise.resolve(dentalApi.listDentalProcedureCatalog()).then((c) => setCatalog(c?.procedures || [])).catch(() => {});
  }, []);
  const items = useMemo(() => (plan ? Object.values(plan.options).flatMap((o) => o.phases.flatMap((p) => p.items)).filter((i) => ['approved', 'scheduled'].includes(i.status)) : []), [plan]);
  const toggle = (id) => setPicked((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const setRxRow = (i, patch) => setRx((l) => l.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  const save = async () => {
    setSaving(true);
    setError('');
    try {
      await dentalApi.recordDentalVisit({ patientId, itemIds: [...picked], extras: extras.filter((x) => x.procedure), notes, rx: rx.filter((r) => r.drug.trim()) });
      if (nextAt) {
        try {
          const [svcs, chairs] = await Promise.all([inventoryApi.getAppointmentServices({ activeOnly: true }), inventoryApi.getAppointmentResources({ activeOnly: true })]);
          const chair = (chairs || []).find((c) => c.resource_type === 'chair');
          if (!svcs?.length || !chair) throw new Error('مفيش كرسي أو خدمة متسجلة');
          await inventoryApi.createAppointment({ serviceId: svcs[0].id, resourceId: chair.id, customerId: patientId, customerName: patientName, customerPhone: patientPhone || '', startAt: nextAt });
        } catch (err) {
          setError(`الزيارة اتسجلت لكن موعد المراجعة ما اتحجزش: ${err?.message || ''}`);
          setSaving(false);
          setTimeout(onSaved, 2500);
          return;
        }
      }
      onSaved();
    } catch (e) {
      setError(e?.message || 'تعذر حفظ الزيارة');
      setSaving(false);
    }
  };

  return (
    <div className="dental-modal-overlay" onClick={onClose}>
      <div className="dental-mac-window dental-nv" dir="rtl" onClick={(e) => e.stopPropagation()}>
        <div className="dental-mac-window-head">
          <div><h3 className="dental-mac-window-title">زيارة جديدة</h3><p className="dental-mac-window-subtitle">{new Date().toLocaleDateString('ar-EG', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</p></div>
          <button type="button" className="dental-mac-close-btn" onClick={onClose} aria-label="إغلاق"><Ico n="close" size={18} /></button>
        </div>
        <div className="dental-mac-window-body dental-nv-body">
          <div className="dental-nv-sec"><b>إجراءات من الخطة المعتمدة</b><span className="dental-pt-muted">{picked.size} مختارين</span></div>
          {planError && <span role="alert" style={{ color: '#B91C1C' }}>{planError}</span>}
          {!plan && !planError && <DentalSkeletonLoading />}
          {plan && items.length === 0 && <p className="dental-pt-muted">مفيش إجراءات معتمدة. اعتمد الخطة من تبويب «الخطة».</p>}
          {items.map((i) => (
            <label key={i.id} className={`dental-nv-item ${picked.has(i.id) ? 'is-picked' : ''}`}>
              <input type="checkbox" checked={picked.has(i.id)} onChange={() => toggle(i.id)} />
              <span className="dental-badge dental-badge-in">{i.tooth || '—'}</span>
              <span className="dental-cashier-who"><b>{i.procedure}</b><span className="dental-pt-muted">{i.surfaces}</span></span>
              <b className="dental-pt-mono">{money(i.net)}</b>
            </label>
          ))}

          <div className="dental-nv-sec"><b>إجراءات إضافية (برّه الخطة)</b></div>
          {extras.map((x, i) => (
            <div key={i} className="dental-setup-row">
              <input type="number" className="dental-search-input" style={{ maxWidth: 90 }} placeholder="السن" value={x.tooth} onChange={(e) => setExtras((l) => l.map((y, j) => (j === i ? { ...y, tooth: e.target.value } : y)))} />
              <select className="dental-search-input" value={x.procedure} onChange={(e) => setExtras((l) => l.map((y, j) => (j === i ? { ...y, procedure: e.target.value } : y)))}>
                <option value="">اختار إجراء</option>
                {catalog.map((c) => <option key={c.id} value={c.name}>{c.name} — {money(c.price)}</option>)}
              </select>
              <button type="button" className="dental-xr-del" aria-label="حذف" onClick={() => setExtras((l) => l.filter((_, j) => j !== i))}><Ico n="trash" size={18} /></button>
            </div>
          ))}
          <button type="button" className="dental-setup-add" onClick={() => setExtras((l) => [...l, { tooth: '', procedure: '' }])}>ضيف إجراء +</button>

          <div className="dental-nv-sec"><b>الملاحظة الإكلينيكية</b></div>
          <div className="dental-nv-notes">
            {[['complaint', 'الشكوى'], ['exam', 'الفحص'], ['diagnosis', 'التشخيص'], ['plan', 'الخطة']].map(([k, l]) => (
              <label key={k} className="dental-pt-label">{l}<textarea className="dental-search-input" rows={3} value={notes[k]} onChange={(e) => setNotes({ ...notes, [k]: e.target.value })} /></label>
            ))}
          </div>

          <div className="dental-nv-sec"><b>الروشتة (اختياري)</b></div>
          {rx.map((r, i) => (
            <div key={i} className="dental-nv-rx">
              <input dir="ltr" className="dental-search-input" placeholder="اسم الدوا" value={r.drug} onChange={(e) => setRxRow(i, { drug: e.target.value })} />
              <input className="dental-search-input" placeholder="قرص كل 8 ساعات" value={r.dose} onChange={(e) => setRxRow(i, { dose: e.target.value })} />
              <input className="dental-search-input" placeholder="أيام" value={r.days} onChange={(e) => setRxRow(i, { days: e.target.value })} />
              <button type="button" className="dental-xr-del" aria-label="حذف الدوا" onClick={() => setRx((l) => l.filter((_, j) => j !== i))}><Ico n="trash" size={18} /></button>
            </div>
          ))}
          <button type="button" className="dental-setup-add" onClick={() => setRx((l) => [...l, { drug: '', dose: '', days: '' }])}>ضيف دوا +</button>

          <div className="dental-nv-sec"><b>موعد المراجعة القادم</b></div>
          <input type="datetime-local" className="dental-search-input" style={{ maxWidth: 280 }} value={nextAt} onChange={(e) => setNextAt(e.target.value)} />
          {error && <span role="alert" style={{ color: '#B91C1C', fontSize: '0.86rem' }}>{error}</span>}
        </div>
        <div className="dental-mac-window-foot">
          <button type="button" className="dental-btn-secondary" onClick={onClose}>إلغاء</button>
          <button type="button" className="dental-btn-primary" disabled={saving} onClick={save}>إنهاء الزيارة <Ico n="check" size={16} /></button>
        </div>
      </div>
    </div>
  );
}
