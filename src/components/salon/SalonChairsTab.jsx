import { useCallback, useEffect, useState } from 'react';
import * as salonApi from '../../api/salon.js';
import { money } from '../crm/crmFormat.js';
import { HrEmpty } from '../hr/HrLayout.jsx';
import { PlusIcon, UserIcon } from '../icons/PosIcons.jsx';
import { localDateString } from '../../utils/hrStats.js';
import { Field, SalonAlert, SalonFormModal } from './SalonParts.jsx';
import { CHAIR_STATUS, STATION_TYPES, checkoutTotals, stylistName } from './salonFormat.js';
import { useSalonLoad } from './useSalonLoad.js';

const EMPTY_SEAT = { appointmentId: '', customerName: '', customerPhone: '', serviceId: '', stylistId: '' };
const EMPTY_PAY = { paymentMethod: 'cash', couponCode: '', coupon: null, subscriptionId: '', tipAmount: '', tipRecipient: 'stylist' };

export default function SalonChairsTab() {
  const today = localDateString();
  const { data, loading, busy, error, notice, setError, run } = useSalonLoad(useCallback(async () => {
    const [chairs, services, barbers, appointments] = await Promise.all([
      salonApi.getAllSalonChairs(),
      salonApi.getAllSalonServices(),
      salonApi.getSalonBarbersWithStats({}),
      salonApi.getSalonAppointments({ date: today }),
    ]);
    const waiting = (appointments || []).filter((a) => a.status === 'booked' || a.status === 'confirmed');
    return { chairs: chairs || [], services: services || [], barbers: barbers || [], waiting };
  }, [today]));
  const [chairForm, setChairForm] = useState(null);
  const [seat, setSeat] = useState(null); // { chair, ...EMPTY_SEAT }
  const [pay, setPay] = useState(null); // { chair, subs, ...EMPTY_PAY }
  const chairs = data?.chairs || [];
  const services = data?.services || [];

  // Cards of the customer on the chair, looked up by phone: the chair only keeps name and phone.
  const payChairId = pay?.chair.id;
  const payPhone = pay?.chair.current_customer_phone;
  useEffect(() => {
    if (!payChairId) return undefined;
    let alive = true;
    const load = payPhone ? salonApi.getCustomerActiveSalonSubscriptions({ phone: payPhone }) : Promise.resolve([]);
    load.then((subs) => alive && setPay((p) => (p ? { ...p, subs: subs || [] } : p))).catch(() => {});
    return () => { alive = false; };
  }, [payChairId, payPhone]);

  const setSeatField = (field) => (event) => setSeat((s) => ({ ...s, [field]: event.target.value }));
  const setPayField = (field) => (event) => setPay((p) => ({ ...p, [field]: event.target.value }));

  function pickAppointment(event) {
    const a = data.waiting.find((x) => String(x.id) === event.target.value);
    setSeat((s) => ({
      ...s,
      appointmentId: event.target.value,
      ...(a ? { customerName: a.customer_name, customerPhone: a.customer_phone || '', serviceId: String(a.service_id), stylistId: a.stylist_id ? String(a.stylist_id) : s.stylistId } : {}),
    }));
  }

  async function saveChair() {
    if (!chairForm.name.trim()) { setError('اكتب اسم الكرسي.'); return; }
    const ok = await run(() => salonApi.createSalonChair({ name: chairForm.name.trim(), station_type: chairForm.station_type }), 'تمت إضافة الكرسي.');
    if (ok) setChairForm(null);
  }

  async function seatCustomer() {
    if (!seat.serviceId || !seat.stylistId) { setError('اختار الخدمة والحلاق.'); return; }
    const ok = await run(() => salonApi.seatSalonChair({
      chairId: seat.chair.id,
      customerName: seat.customerName.trim(),
      customerPhone: seat.customerPhone.trim(),
      serviceId: Number(seat.serviceId),
      stylistId: Number(seat.stylistId),
      appointmentId: seat.appointmentId ? Number(seat.appointmentId) : null,
    }), 'العميل قعد على الكرسي.');
    if (ok) setSeat(null);
  }

  async function applyCoupon() {
    const code = pay.couponCode.trim();
    if (!code) { setPay((p) => ({ ...p, coupon: null })); return; }
    try {
      const coupon = await salonApi.applySalonCoupon(code, Number(pay.chair.current_service_price) || 0);
      setError('');
      setPay((p) => ({ ...p, coupon }));
    } catch (err) {
      setPay((p) => ({ ...p, coupon: null }));
      setError(err?.message || 'الكوبون غير صحيح.');
    }
  }

  async function checkout() {
    const totals = checkoutTotals(pay.chair.current_service_price, pay);
    const result = await run(() => salonApi.completeSalonChairService({
      chairId: pay.chair.id,
      paymentMethod: pay.paymentMethod,
      couponCode: pay.coupon ? pay.coupon.code : null,
      packageSubscriptionId: pay.subscriptionId ? Number(pay.subscriptionId) : null,
      tipAmount: totals.tip,
      tipRecipient: pay.tipRecipient,
    }), 'تم التحصيل وقفلنا الخدمة.');
    if (result) setPay(null);
  }

  function vacate(chair) {
    if (!window.confirm(`إخلاء الكرسي من ${chair.current_customer_name} من غير تحصيل؟ الخدمة مش هتتسجل.`)) return;
    run(() => salonApi.vacateSalonChair(chair.id), 'الكرسي فضي.');
  }

  const totals = pay ? checkoutTotals(pay.chair.current_service_price, pay) : null;

  return (
    <>
      {!chairForm && !seat && !pay && <SalonAlert error={error} notice={notice} />}
      <section className="hr-card">
        <header className="hr-card-head">
          <div>
            <h2>الكراسي</h2>
            <p>اقعّد العميل، وبعد ما يخلص حصّل منه. العمولة والبقشيش بيتسجلوا هنا.</p>
          </div>
          <button type="button" className="hr-btn is-primary" onClick={() => setChairForm({ name: '', station_type: 'barber_chair' })}>
            <PlusIcon size={18} /> كرسي جديد
          </button>
        </header>
        {loading ? <p className="hr-loading">جارٍ تحميل الكراسي...</p> : !chairs.length ? (
          <HrEmpty Icon={UserIcon} title="مفيش كراسي" text="ضيف كراسي الصالون (حلاقة، استشوار، بشرة) علشان تقدر تقعّد العملاء." />
        ) : (
          <div className="salon-chairs">
            {chairs.map((c) => {
              const status = CHAIR_STATUS[c.status] || CHAIR_STATUS.available;
              return (
                <article key={c.id} className={`salon-chair is-${c.status}`}>
                  <header>
                    <strong>{c.name}</strong>
                    <span className={`hr-pill is-${status.tone}`}>{status.label}</span>
                  </header>
                  {c.status === 'occupied' ? (
                    <div className="hr-stack">
                      <strong>{c.current_customer_name}</strong>
                      <small>{c.current_service_name} · {money(c.current_service_price)}</small>
                      <small>الحلاق: {c.current_stylist_name || '—'}</small>
                    </div>
                  ) : <small>{STATION_TYPES[c.station_type] || ''}</small>}
                  <div className="hr-row-actions">
                    {c.status === 'available' && (
                      <button type="button" className="hr-btn is-sm is-primary" disabled={busy || !services.length} onClick={() => setSeat({ chair: c, ...EMPTY_SEAT, stylistId: c.default_stylist_id ? String(c.default_stylist_id) : '' })}>قعّد عميل</button>
                    )}
                    {c.status === 'occupied' && (
                      <>
                        <button type="button" className="hr-btn is-sm is-success" disabled={busy} onClick={() => setPay({ chair: c, subs: [], ...EMPTY_PAY })}>تحصيل</button>
                        <button type="button" className="hr-btn is-sm" disabled={busy} onClick={() => vacate(c)}>إخلاء</button>
                      </>
                    )}
                    {c.status === 'available' && (
                      <button type="button" className="hr-btn is-sm" disabled={busy} onClick={() => run(() => salonApi.setSalonChairStatus(c.id, 'cleaning'), 'الكرسي بيتنضّف.')}>تنظيف</button>
                    )}
                    {(c.status === 'cleaning' || c.status === 'maintenance') && (
                      <button type="button" className="hr-btn is-sm is-success" disabled={busy} onClick={() => run(() => salonApi.setSalonChairStatus(c.id, 'available'), 'الكرسي جاهز.')}>جاهز</button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {chairForm && (
        <SalonFormModal isOpen onClose={() => setChairForm(null)} title="كرسي جديد" onSubmit={saveChair} busy={busy} error={error} submitLabel="إضافة الكرسي">
          <Field label="اسم الكرسي *" wide><input className="hr-input" value={chairForm.name} onChange={(e) => setChairForm((f) => ({ ...f, name: e.target.value }))} maxLength={60} required /></Field>
          <Field label="النوع" wide>
            <select className="hr-select" value={chairForm.station_type} onChange={(e) => setChairForm((f) => ({ ...f, station_type: e.target.value }))}>
              {Object.entries(STATION_TYPES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select>
          </Field>
        </SalonFormModal>
      )}

      {seat && (
        <SalonFormModal isOpen onClose={() => setSeat(null)} title={`قعّد عميل على ${seat.chair.name}`} subtitle="السعر بيتاخد من قائمة الخدمات." onSubmit={seatCustomer} busy={busy} error={error} submitLabel="قعّد العميل">
          {data.waiting.length > 0 && (
            <Field label="من مواعيد النهارده" wide>
              <select className="hr-select" value={seat.appointmentId} onChange={pickAppointment}>
                <option value="">عميل بدون حجز</option>
                {data.waiting.map((a) => <option key={a.id} value={a.id}>{a.start_time} · {a.customer_name} · {a.service_name}</option>)}
              </select>
            </Field>
          )}
          <Field label="اسم العميل"><input className="hr-input" value={seat.customerName} onChange={setSeatField('customerName')} maxLength={80} placeholder="عميل نقدي" /></Field>
          <Field label="الموبايل"><input className="hr-input" type="tel" dir="ltr" value={seat.customerPhone} onChange={setSeatField('customerPhone')} maxLength={20} /></Field>
          <Field label="الخدمة *">
            <select className="hr-select" value={seat.serviceId} onChange={setSeatField('serviceId')} required>
              <option value="">اختار الخدمة</option>
              {services.map((s) => <option key={s.id} value={s.id}>{s.name} · {money(s.price)}</option>)}
            </select>
          </Field>
          <Field label="الحلاق *">
            <select className="hr-select" value={seat.stylistId} onChange={setSeatField('stylistId')} required>
              <option value="">اختار الحلاق</option>
              {data.barbers.map((b) => <option key={b.id} value={b.id}>{stylistName(b)}</option>)}
            </select>
          </Field>
        </SalonFormModal>
      )}

      {pay && (
        <SalonFormModal isOpen onClose={() => setPay(null)} title={`تحصيل ${pay.chair.current_customer_name}`} subtitle={`${pay.chair.current_service_name} · ${money(pay.chair.current_service_price)}`} onSubmit={checkout} busy={busy} error={error} submitLabel={`تحصيل ${money(totals.total)}`}>
          {pay.subs.length > 0 && (
            <Field label="كارت زيارات للعميل" wide>
              <select className="hr-select" value={pay.subscriptionId} onChange={setPayField('subscriptionId')}>
                <option value="">ادفع الخدمة عادي</option>
                {pay.subs.map((s) => <option key={s.id} value={s.id}>{s.package_name} · باقي {s.remaining_visits} زيارة · لحد {s.end_date}</option>)}
              </select>
            </Field>
          )}
          {!pay.subscriptionId && (
            <Field label="كوبون خصم" wide>
              <div className="salon-toolbar">
                <input className="hr-input" dir="ltr" value={pay.couponCode} onChange={(e) => setPay((p) => ({ ...p, couponCode: e.target.value, coupon: null }))} maxLength={30} />
                <button type="button" className="hr-btn" onClick={applyCoupon} disabled={busy}>تطبيق</button>
              </div>
            </Field>
          )}
          <Field label="طريقة الدفع">
            <select className="hr-select" value={pay.paymentMethod} onChange={setPayField('paymentMethod')}>
              <option value="cash">كاش</option>
              <option value="card">فيزا</option>
            </select>
          </Field>
          <Field label="بقشيش (ج.م)"><input className="hr-input" type="number" min="0" step="1" value={pay.tipAmount} onChange={setPayField('tipAmount')} /></Field>
          <Field label="البقشيش لـ">
            <select className="hr-select" value={pay.tipRecipient} onChange={setPayField('tipRecipient')}>
              <option value="stylist">الحلاق</option>
              <option value="pool">صندوق الفريق</option>
            </select>
          </Field>
          <p className="salon-total is-wide">
            الخدمة {money(totals.price)}{totals.discount > 0 && ` − خصم ${money(totals.discount)}`}{totals.tip > 0 && ` + بقشيش ${money(totals.tip)}`}
            {' = '}<strong>{money(totals.total)}</strong>
          </p>
        </SalonFormModal>
      )}
    </>
  );
}
