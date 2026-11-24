import { useCallback, useEffect, useMemo, useState } from 'react';
import { DentalSyncDropdown, DentalErrorState, DentalSkeletonLoading } from './DentalSystemStates.jsx';
import DentalNoShowBadge from './DentalNoShowBadge.jsx';
import * as api from '../../api/inventory.js';
import Ico from './DentalIcons.jsx';

/**
 * شاشة المواعيد للعيادة: كراسي العيادة (موارد من نوع chair) على محور زمني + لوحة تفاصيل جانبية.
 * الداتا من جدول appointments الحقيقي. توقيتات الحجز مخزنة UTC ISO وبنعرضها بالتوقيت المحلي.
 */

const HOUR_PX = 120;
const DEFAULT_RANGE = [9, 18];
const DEFAULT_SERVICES = [
  ['كشف', 30, 300], ['جلسة', 45, 500], ['جلسة تنظيف', 45, 400], ['حشو عصب', 60, 1200],
  ['تبييض', 45, 1500], ['تقويم', 45, 800], ['تركيبات', 45, 1000],
];

const pad = (n) => String(n).padStart(2, '0');
const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const minutesOf = (d) => d.getHours() * 60 + d.getMinutes();
const clock = (d) => d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).replace('AM', 'ص').replace('PM', 'م');
const hourLabel = (h) => `${h % 12 || 12}:00 ${h < 12 ? 'ص' : 'م'}`;
const durationLabel = (m) => (m === 60 ? 'ساعة' : `${m} د`);

const BADGES = {
  in: ['dental-badge-in', 'جوه'],
  waiting: ['dental-badge-waiting', 'مستني'],
  done: ['dental-badge-done', 'خلص'],
  noshow: ['dental-badge-noshow', '× مجاش'],
  upcoming: ['dental-badge-upcoming', 'لسه'],
};

// shortcut: "جوه" has no DB status (appointments.status has no such value), so it is kept per-session; upgrade with a migration if it must survive reloads.
function uiStatus(row, insideIds) {
  if (row.status === 'completed' || row.status === 'converted') return 'done';
  if (row.status === 'no_show') return 'noshow';
  if (row.status === 'confirmed') return insideIds.has(row.id) ? 'in' : 'waiting';
  return 'upcoming';
}

const dayRangeLabel = (d) => d.toLocaleDateString('ar-EG', { weekday: 'long', day: 'numeric', month: 'long' });

export default function DentalAppointmentsView({ onNavigate }) {
  const [day, setDay] = useState(() => startOfDay(new Date()));
  const [chairs, setChairs] = useState([]);
  const [services, setServices] = useState([]);
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedId, setSelectedId] = useState(null);
  const [insideIds, setInsideIds] = useState(() => new Set());
  const [doctorFilter, setDoctorFilter] = useState('الكل');
  const [showNewModal, setShowNewModal] = useState(false);
  const [form, setForm] = useState({ patient: '', phone: '', serviceId: '', chairId: '', time: '10:00' });
  const [now, setNow] = useState(() => new Date());

  const load = useCallback(async () => {
    try {
      const [res, svc, apps] = await Promise.all([
        api.getAppointmentResources({ activeOnly: true }),
        api.getAppointmentServices({ activeOnly: true }),
        api.getAppointments({ from: day.toISOString(), to: addDays(day, 1).toISOString() }),
      ]);
      setChairs((res || []).filter((r) => r.resource_type === 'chair'));
      setServices(svc || []);
      setRows((apps || []).filter((a) => a.status !== 'cancelled'));
      setError('');
    } catch (e) {
      setError(e?.message || 'تعذر تحميل المواعيد');
    } finally {
      setLoading(false);
    }
  }, [day]);

  useEffect(() => { setLoading(true); load(); }, [load]);
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(t);
  }, []);

  const appointments = useMemo(() => rows.map((r) => {
    const start = new Date(r.start_at);
    const end = new Date(r.end_at);
    return {
      id: r.id, chairId: r.resource_id, patientName: r.customer_name, phone: r.customer_phone,
      customerId: r.customer_id, type: r.service_name, start, end,
      minutes: Math.round((end - start) / 60_000), raw: r,
      status: uiStatus(r, insideIds),
    };
  }), [rows, insideIds]);

  const doctors = useMemo(() => [...new Set(chairs.map((c) => c.description).filter(Boolean))], [chairs]);
  const visibleChairs = chairs.filter((c) => doctorFilter === 'الكل' || c.description === doctorFilter);
  const doctorOf = (chairId) => chairs.find((c) => c.id === chairId)?.description || '';
  const selectedApp = appointments.find((a) => a.id === selectedId) || null;

  const [rangeStart, rangeEnd] = useMemo(() => {
    let lo = DEFAULT_RANGE[0];
    let hi = DEFAULT_RANGE[1];
    const wd = day.getDay();
    for (const c of chairs) {
      const h = (c.workingHours || []).find((x) => x.weekday === wd);
      if (h) {
        lo = Math.min(lo, Number(h.start_time.slice(0, 2)));
        hi = Math.max(hi, Math.ceil(Number(h.end_time.slice(0, 2)) + Number(h.end_time.slice(3, 5)) / 60));
      }
    }
    for (const a of appointments) {
      lo = Math.min(lo, a.start.getHours());
      hi = Math.max(hi, Math.ceil(minutesOf(a.end) / 60));
    }
    return [lo, hi];
  }, [chairs, appointments, day]);

  const hours = Array.from({ length: rangeEnd - rangeStart }, (_, i) => rangeStart + i);
  const boardHeight = (rangeEnd - rangeStart) * HOUR_PX;
  const isToday = dayKey(day) === dayKey(now);
  const nowTop = ((minutesOf(now) - rangeStart * 60) / 60) * HOUR_PX;
  const gridCols = `70px repeat(${Math.max(visibleChairs.length, 1)}, 1fr)`;

  const inCount = appointments.filter((a) => a.status === 'in').length;
  const waitingCount = appointments.filter((a) => a.status === 'waiting').length;

  const run = async (fn) => {
    try {
      await fn();
      await load();
    } catch (e) {
      window.alert(e?.message || 'تعذر تنفيذ العملية');
    }
  };

  const setStatus = (status) => selectedApp && run(() => api.updateAppointmentStatus(selectedApp.id, status));

  const handleArrive = () => {
    if (!selectedApp) return;
    if (selectedApp.status === 'waiting') {
      setInsideIds((s) => new Set(s).add(selectedApp.id));
    } else {
      run(() => api.updateAppointmentStatus(selectedApp.id, 'confirmed'));
    }
  };

  const handleCancel = () => {
    if (selectedApp && window.confirm(`هل أنت متأكد من إلغاء موعد ${selectedApp.patientName}؟`)) {
      setStatus('cancelled').then(() => setSelectedId(null));
    }
  };

  const handleShift = (minutes) => {
    if (!selectedApp) return;
    run(() => api.rescheduleAppointment(selectedApp.id, {
      resourceId: selectedApp.chairId,
      startAt: new Date(selectedApp.start.getTime() + minutes * 60_000).toISOString(),
    }));
  };

  const handleSetup = () => run(async () => {
    const week = [0, 1, 2, 3, 4, 6].map((weekday) => ({ weekday, startTime: '09:00', endTime: '18:00' }));
    for (const n of [1, 2, 3]) {
      await api.saveAppointmentResource({ name: `كرسي ${n}`, resourceType: 'chair', workingHours: week });
    }
    for (const [name, durationMinutes, price] of DEFAULT_SERVICES) {
      await api.saveAppointmentService({ name, durationMinutes, price });
    }
  });

  const openNewModal = () => {
    setForm((f) => ({ ...f, serviceId: f.serviceId || services[0]?.id || '', chairId: f.chairId || chairs[0]?.id || '' }));
    setShowNewModal(true);
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    try {
      await api.createAppointment({
        serviceId: Number(form.serviceId),
        resourceId: Number(form.chairId),
        customerName: form.patient.trim(),
        customerPhone: form.phone.trim(),
        startAt: `${dayKey(day)}T${form.time}`,
      });
      setShowNewModal(false);
      setForm((f) => ({ ...f, patient: '', phone: '' }));
      await load();
    } catch (err) {
      window.alert(err?.message || 'تعذر حفظ الموعد');
    }
  };

  const needsSetup = !loading && !error && chairs.length === 0;

  return (
    <div className="dental-container" dir="rtl">
      <header className="dental-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
          <button type="button" className="dental-btn-primary" onClick={openNewModal} disabled={chairs.length === 0 || services.length === 0}>
            <span style={{ fontSize: '1.2rem', lineHeight: 1 }}>+</span>
            موعد جديد
          </button>

          {doctors.length > 0 && (
            <div className="dental-segmented-control" role="group" aria-label="تصفية حسب الطبيب">
              {[...doctors, 'الكل'].map((d) => (
                <button key={d} type="button" className={`dental-segment-btn ${doctorFilter === d ? 'is-active' : ''}`} onClick={() => setDoctorFilter(d)}>
                  {d}
                </button>
              ))}
            </div>
          )}

          <div className="dental-date-nav">
            <button type="button" className="dental-date-nav-btn" title="اليوم السابق" onClick={() => setDay(addDays(day, -1))}>‹</button>
            <div className="dental-date-text">
              <span>{dayRangeLabel(day)}</span>
              {isToday && <span className="dental-date-badge">النهارده</span>}
            </div>
            <button type="button" className="dental-date-nav-btn" title="اليوم التالي" onClick={() => setDay(addDays(day, 1))}><Ico n="chevron" size={18} /></button>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
          <DentalSyncDropdown />
          <div className="dental-header-title-group" style={{ textAlign: 'left' }}>
            <h1 className="dental-header-title">المواعيد</h1>
            <p className="dental-header-subtitle">
              {appointments.length} مواعيد ، {inCount} جوه ، {waitingCount} مستني
            </p>
          </div>
        </div>
      </header>

      {error && <DentalErrorState onRetry={() => { setLoading(true); load(); }} details={error} />}
      {loading && !error && <DentalSkeletonLoading />}

      {needsSetup && (
        <div className="dental-card" style={{ padding: 28, textAlign: 'center', display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'center' }}>
          <b>مفيش كراسي متسجلة في العيادة</b>
          <span style={{ fontSize: '0.84rem', color: '#8E7767' }}>
            هنجهّز 3 كراسي (9 ص – 6 م، ماعدا الجمعة) وقايمة خدمات أساسية، وتقدر تعدّلهم بعد كده. محتاج صلاحية مدير.
          </span>
          <button type="button" className="dental-btn-primary" onClick={handleSetup}>جهّز الكراسي والخدمات</button>
        </div>
      )}

      {!needsSetup && (
        <div className="dental-appointments-grid">
          {selectedApp ? (
            <aside className="dental-inspector">
              <button type="button" className="dental-inspector-close" onClick={() => setSelectedId(null)} title="إغلاق اللوحة" aria-label="إغلاق"><Ico n="close" size={18} /></button>

              <div className="dental-inspector-patient-header">
                <div className="dental-patient-avatar">{selectedApp.patientName?.trim()[0] || 'م'}</div>
                <h2 className="dental-inspector-name">{selectedApp.patientName}</h2>
                <p className="dental-inspector-subtitle">
                  {[selectedApp.type, durationLabel(selectedApp.minutes), doctorOf(selectedApp.chairId)].filter(Boolean).join(' . ')}
                </p>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', alignItems: 'flex-end' }}>
                  <span className={`dental-badge ${BADGES[selectedApp.status][0]}`}>{BADGES[selectedApp.status][1]}</span>
                  <DentalNoShowBadge
                    patientId={selectedApp.raw?.customer_id}
                    appointmentDate={selectedApp.start}
                    bookingDate={selectedApp.raw?.created_at}
                    depositAmount={selectedApp.raw?.deposit_amount}
                    patientPhone={selectedApp.phone}
                  />
                </div>
              </div>

              <div className="dental-inspector-info-list">
                <div className="dental-inspector-info-row">
                  <span className="dental-inspector-label">الوقت</span>
                  <span className="dental-inspector-value">{clock(selectedApp.start)} - {clock(selectedApp.end)}</span>
                </div>
                <div className="dental-inspector-info-row">
                  <span className="dental-inspector-label">الكرسي</span>
                  <span className="dental-inspector-value">{chairs.find((c) => c.id === selectedApp.chairId)?.name}</span>
                </div>
                <div className="dental-inspector-info-row">
                  <span className="dental-inspector-label">التليفون</span>
                  <span className="dental-inspector-value">{selectedApp.phone || 'مفيش رقم'}</span>
                </div>
              </div>

              <div className="dental-inspector-actions">
                {(selectedApp.status === 'upcoming' || selectedApp.status === 'waiting') && (
                  <button type="button" className="dental-btn-profile" onClick={handleArrive}>
                    {selectedApp.status === 'upcoming' ? 'وصل العيادة' : 'دخل الكرسي'}
                  </button>
                )}
                {selectedApp.status !== 'done' && (
                  <button type="button" className="dental-btn-checkout" onClick={() => setStatus('completed')}>
                    <span>خلص الزيارة</span>
                    <span><Ico n="check" size={18} /></span>
                  </button>
                )}

                {selectedApp.raw.status !== 'completed' && selectedApp.raw.status !== 'no_show' && (
                  <div className="dental-time-shift-row">
                    <button type="button" className="dental-btn-shift" onClick={() => handleShift(-30)}>‹ قدّم 30 د</button>
                    <button type="button" className="dental-btn-shift" onClick={() => handleShift(30)}>أخّر 30 د <Ico n="chevron" size={16} /></button>
                  </div>
                )}

                <button type="button" className="dental-btn-profile" onClick={() => onNavigate && onNavigate('customers')}>
                  افتح ملف المريض
                </button>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', marginTop: '4px' }}>
                  <button type="button" className="dental-btn-noshow-sub" onClick={() => setStatus('no_show')}>لم يحضر</button>
                  <button type="button" className="dental-btn-cancel-sub" onClick={handleCancel}>إلغاء الموعد</button>
                </div>
              </div>
            </aside>
          ) : (
            <div className="dental-card" style={{ padding: '24px 16px', textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '10px' }}>
              <div className="dental-patient-avatar" style={{ width: '44px', height: '44px', fontSize: '1.1rem' }}>ℹ</div>
              <b style={{ fontSize: '0.9rem' }}>تفاصيل الموعد</b>
              <span style={{ fontSize: '0.78rem', color: '#8E7767' }}>اضغط على أي موعد في الكراسي لعرض الإجراءات السريعة</span>
            </div>
          )}

          <section className="dental-matrix-board">
            <div className="dental-matrix-head" style={{ gridTemplateColumns: gridCols }}>
              <div className="dental-time-head-col">الوقت</div>
              {visibleChairs.map((c) => (
                <div key={c.id} className="dental-chair-head-col">
                  <span>{c.name}</span>
                  <span className="dental-chair-count-tag">| {appointments.filter((a) => a.chairId === c.id).length} مواعيد</span>
                </div>
              ))}
            </div>

            <div className="dental-matrix-body" style={{ gridTemplateColumns: gridCols, minHeight: boardHeight }}>
              {isToday && nowTop >= 0 && nowTop <= boardHeight && (
                <div className="dental-current-time-line" style={{ top: `${nowTop}px` }}>
                  <div className="dental-current-time-dot" />
                </div>
              )}

              <div className="dental-time-column" style={{ position: 'relative', padding: 0, justifyContent: 'flex-start' }}>
                {hours.map((h, i) => (
                  <span key={h} style={{ position: 'absolute', top: i * HOUR_PX + 6, insetInlineStart: 6 }}>{hourLabel(h)}</span>
                ))}
              </div>

              {visibleChairs.map((c) => (
                <div
                  key={c.id}
                  className="dental-chair-column"
                  style={{
                    display: 'block', padding: 0, height: boardHeight,
                    backgroundImage: `linear-gradient(#F4ECE4 1px, transparent 1px)`, backgroundSize: `100% ${HOUR_PX}px`,
                  }}
                >
                  {appointments.filter((a) => a.chairId === c.id).map((app) => {
                    const top = ((minutesOf(app.start) - rangeStart * 60) / 60) * HOUR_PX;
                    const height = Math.max((app.minutes / 60) * HOUR_PX - 4, 48);
                    const [badgeClass, badgeText] = BADGES[app.status];
                    return (
                      <div
                        key={app.id}
                        className={`dental-app-card status-${app.status} ${selectedId === app.id ? 'is-active-card' : ''}`}
                        style={{ position: 'absolute', top: top + 2, height, insetInline: 8, overflow: 'hidden' }}
                        onClick={() => setSelectedId(app.id)}
                      >
                        <div className="dental-app-card-head">
                          <h3 className="dental-app-patient-name">{app.patientName}</h3>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                            <span className={`dental-badge ${badgeClass}`}>{badgeText}</span>
                            <DentalNoShowBadge
                              patientId={app.raw?.customer_id}
                              appointmentDate={app.start}
                              bookingDate={app.raw?.created_at}
                              depositAmount={app.raw?.deposit_amount}
                              patientPhone={app.phone}
                            />
                          </div>
                        </div>
                        <p className="dental-app-details">
                          {[clock(app.start), app.type, doctorOf(app.chairId)].filter(Boolean).join(' . ')}
                        </p>
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {showNewModal && (
        <div className="dental-modal-overlay" onClick={() => setShowNewModal(false)}>
          <div className="dental-mac-window" onClick={(e) => e.stopPropagation()}>
            <div className="dental-mac-window-head">
              <div>
                <h3 className="dental-mac-window-title">+ حجز موعد جديد في العيادة</h3>
                <p className="dental-mac-window-subtitle">{dayRangeLabel(day)}</p>
              </div>
              <button type="button" className="dental-mac-close-btn" onClick={() => setShowNewModal(false)}><Ico n="close" size={18} /></button>
            </div>

            <form onSubmit={handleCreate}>
              <div className="dental-mac-window-body">
                <label style={{ fontSize: '0.84rem', fontWeight: 700 }}>
                  اسم المريض *
                  <input type="text" required value={form.patient} onChange={(e) => setForm({ ...form, patient: e.target.value })} className="dental-search-input" style={{ background: '#FFFDFB', marginTop: 6 }} />
                </label>
                <label style={{ fontSize: '0.84rem', fontWeight: 700 }}>
                  رقم الهاتف
                  <input type="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="dental-search-input" style={{ background: '#FFFDFB', marginTop: 6 }} />
                </label>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                  <label style={{ fontSize: '0.84rem', fontWeight: 700 }}>
                    نوع الجلسة
                    <select value={form.serviceId} onChange={(e) => setForm({ ...form, serviceId: e.target.value })} className="dental-search-input" style={{ background: '#FFFDFB', marginTop: 6 }}>
                      {services.map((s) => <option key={s.id} value={s.id}>{s.name} ({durationLabel(s.duration_minutes)})</option>)}
                    </select>
                  </label>
                  <label style={{ fontSize: '0.84rem', fontWeight: 700 }}>
                    الكرسي
                    <select value={form.chairId} onChange={(e) => setForm({ ...form, chairId: e.target.value })} className="dental-search-input" style={{ background: '#FFFDFB', marginTop: 6 }}>
                      {chairs.map((c) => <option key={c.id} value={c.id}>{c.name}{c.description ? ` - ${c.description}` : ''}</option>)}
                    </select>
                  </label>
                </div>
                <label style={{ fontSize: '0.84rem', fontWeight: 700 }}>
                  وقت الحجز
                  <input type="time" step="900" required value={form.time} onChange={(e) => setForm({ ...form, time: e.target.value })} className="dental-search-input" style={{ background: '#FFFDFB', marginTop: 6 }} />
                </label>
              </div>

              <div className="dental-mac-window-foot">
                <button type="button" className="dental-btn-secondary" onClick={() => setShowNewModal(false)}>إلغاء</button>
                <button type="submit" className="dental-btn-primary">حفظ الموعد</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
