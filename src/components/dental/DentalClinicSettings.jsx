import { useCallback, useEffect, useState } from 'react';
import * as dentalApi from '../../api/dental.js';
import * as inventoryApi from '../../api/inventory.js';
import SettingsPage from '../../pages/SettingsPage.jsx';
import DentalPriceList from './DentalPriceList.jsx';
import DentalPrintedPapers from './DentalPrintedPapers.jsx';
import { useUser } from '../../contexts/UserContext.jsx';
import Ico from './DentalIcons.jsx';

/** إعدادات العيادة: الفريق والكراسي، ساعات العمل والإجازات، الترقيم والمظهر، قوالب الواتساب، سجل الاطلاع. */

const SECTIONS = [
  ['team', 'الفريق والكراسي'],
  ['hours', 'ساعات العمل والإجازات'],
  ['prices', 'أسعار الإجراءات'],
  ['papers', 'الأوراق المطبوعة'],
  ['look', 'الترقيم والمظهر'],
  ['templates', 'قوالب الواتساب'],
  ['access', 'سجل الاطلاع'],
];
const DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
const TEMPLATE_FIELDS = [
  ['tpl_reminder', 'تذكير بموعد', '{الاسم} {العيادة} {اليوم} {الساعة}'],
  ['tpl_recall', 'استدعاء مريض', '{الاسم} {العيادة} {السبب}'],
  ['tpl_dues', 'مستحقات', '{الاسم} {العيادة} {المبلغ}'],
];

function useAction(setError) {
  return async (fn) => {
    try { const r = await fn(); setError(''); return r; } catch (e) { setError(e?.message || 'تعذر تنفيذ العملية'); return undefined; }
  };
}

function Team() {
  const [team, setTeam] = useState({ doctors: [], chairs: [], specialties: [] });
  const [error, setError] = useState('');
  const [doctorForm, setDoctorForm] = useState(null);
  const [chairForm, setChairForm] = useState(null);
  const act = useAction(setError);
  const load = useCallback(() => act(async () => setTeam((await dentalApi.listDentalTeam()) || team)), []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load]);

  const activeDoctors = team.doctors.filter((d) => d.isActive).length;
  const activeChairs = team.chairs.filter((c) => c.isActive).length;
  const saveDoctor = (d) => act(async () => { await dentalApi.saveDentalDoctor(d); setDoctorForm(null); await load(); });
  const saveChair = (c) => act(async () => { await dentalApi.saveDentalChair(c); setChairForm(null); await load(); });

  return (
    <div className="dental-cs-stack">
      {error && <div role="alert" style={{ color: '#B91C1C' }}>{error}</div>}

      <section className="dental-card dental-cs-block">
        <header>
          <button type="button" className="dental-btn-secondary" onClick={() => setDoctorForm({ name: '', specialty: team.specialties[0] || '', percent: 40 })}>إضافة طبيب +</button>
          <div><h3>الدكاترة</h3><span className="dental-pt-muted">{activeDoctors} نشطين من {team.doctors.length}</span></div>
        </header>
        {doctorForm && (
          <form className="dental-cs-form" onSubmit={(e) => { e.preventDefault(); saveDoctor(doctorForm); }}>
            <label className="dental-pt-label">الاسم<input required autoFocus className="dental-search-input" placeholder="د. اسم الطبيب" value={doctorForm.name} onChange={(e) => setDoctorForm({ ...doctorForm, name: e.target.value })} /></label>
            <label className="dental-pt-label">التخصص
              <select className="dental-search-input" value={doctorForm.specialty} onChange={(e) => setDoctorForm({ ...doctorForm, specialty: e.target.value })}>
                {team.specialties.map((s) => <option key={s}>{s}</option>)}
              </select>
            </label>
            <label className="dental-pt-label">نسبة الطبيب %<input type="number" min="0" max="100" className="dental-search-input" value={doctorForm.percent} onChange={(e) => setDoctorForm({ ...doctorForm, percent: e.target.value })} /></label>
            <div><button type="button" className="dental-btn-secondary" onClick={() => setDoctorForm(null)}>إلغاء</button> <button type="submit" className="dental-btn-primary">إضافة</button></div>
          </form>
        )}
        {team.doctors.map((d) => (
          <div key={d.id} className={`dental-cs-row ${d.isActive ? '' : 'is-off'}`}>
            <span className="dental-pt-avatar">{d.name.replace('د.', '').trim()[0]}</span>
            <div className="dental-cashier-who"><b>{d.name}</b><span className="dental-badge dental-badge-upcoming" style={{ alignSelf: 'flex-start' }}>{d.specialty}</span></div>
            <label className="dental-cs-percent">نسبة الطبيب
              <input type="number" min="0" max="100" defaultValue={d.percent} onBlur={(e) => Number(e.target.value) !== d.percent && saveDoctor({ ...d, percent: e.target.value })} /> %
            </label>
            <button type="button" className="dental-btn-secondary" onClick={() => saveDoctor({ ...d, isActive: !d.isActive })}>{d.isActive ? 'إيقاف' : 'تفعيل'}</button>
          </div>
        ))}
        {team.doctors.length === 0 && !doctorForm && <p className="dental-pt-muted">لسه مفيش دكاترة، ضيف أول طبيب.</p>}
      </section>

      <section className="dental-card dental-cs-block">
        <header>
          <button type="button" className="dental-btn-secondary" onClick={() => setChairForm({ name: `كرسي ${team.chairs.length + 1}`, room: '', doctor: '' })}>إضافة كرسي +</button>
          <div><h3>الكراسي</h3><span className="dental-pt-muted">{activeChairs} شغّالة من {team.chairs.length}</span></div>
        </header>
        {chairForm && (
          <form className="dental-cs-form" onSubmit={(e) => { e.preventDefault(); saveChair(chairForm); }}>
            <label className="dental-pt-label">اسم الكرسي<input required autoFocus className="dental-search-input" value={chairForm.name} onChange={(e) => setChairForm({ ...chairForm, name: e.target.value })} /></label>
            <label className="dental-pt-label">الغرفة<input className="dental-search-input" placeholder="غرفة العلاج" value={chairForm.room} onChange={(e) => setChairForm({ ...chairForm, room: e.target.value })} /></label>
            <label className="dental-pt-label">الطبيب
              <select className="dental-search-input" value={chairForm.doctor} onChange={(e) => setChairForm({ ...chairForm, doctor: e.target.value })}>
                <option value="">—</option>
                {team.doctors.filter((d) => d.isActive).map((d) => <option key={d.id}>{d.name}</option>)}
              </select>
            </label>
            <div><button type="button" className="dental-btn-secondary" onClick={() => setChairForm(null)}>إلغاء</button> <button type="submit" className="dental-btn-primary">إضافة</button></div>
          </form>
        )}
        {team.chairs.map((c) => (
          <div key={c.id} className={`dental-cs-row ${c.isActive ? '' : 'is-off'}`}>
            <span className="dental-pt-avatar"><Ico n="armchair" size={18} /></span>
            <div className="dental-cashier-who"><b>{c.name}</b><span className="dental-pt-muted">{[c.room, c.doctor].filter(Boolean).join(' · ') || '—'}</span></div>
            <label className="dental-cs-switch">
              <span>{c.isActive ? 'نشط' : 'موقوف'}</span>
              <input type="checkbox" checked={c.isActive} onChange={() => saveChair({ ...c, isActive: !c.isActive })} aria-label={`تفعيل ${c.name}`} />
            </label>
          </div>
        ))}
      </section>
    </div>
  );
}

function Hours() {
  const [days, setDays] = useState([]);
  const [holidays, setHolidays] = useState([]);
  const [holiday, setHoliday] = useState({ name: '', startDate: '', endDate: '' });
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const act = useAction(setError);

  const loadHolidays = useCallback(() => act(async () => setHolidays((await inventoryApi.getAppointmentHolidays({})) || [])), []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    act(async () => setDays((await dentalApi.getDentalClinicHours()) || []));
    loadHolidays();
  }, [loadHolidays]); // eslint-disable-line react-hooks/exhaustive-deps

  const setDay = (i, patch) => { setSaved(false); setDays((d) => d.map((x, j) => (j === i ? { ...x, ...patch } : x))); };
  const saveHours = () => act(async () => { setDays(await dentalApi.saveDentalClinicHours(days)); setSaved(true); });
  const addHoliday = (e) => {
    e.preventDefault();
    act(async () => {
      await inventoryApi.saveAppointmentHoliday({ ...holiday, endDate: holiday.endDate || holiday.startDate });
      setHoliday({ name: '', startDate: '', endDate: '' });
      await loadHolidays();
    });
  };

  return (
    <div className="dental-cs-stack">
      {error && <div role="alert" style={{ color: '#B91C1C' }}>{error}</div>}
      <section className="dental-card dental-cs-block">
        <header><button type="button" className="dental-btn-primary" onClick={saveHours}>حفظ الساعات</button><div><h3>ساعات الدوام</h3><span className="dental-pt-muted">بتتطبق على كل الكراسي{saved ? ' · اتحفظت' : ''}</span></div></header>
        {days.map((d, i) => (
          <div key={d.weekday} className={`dental-cs-row ${d.closed ? 'is-off' : ''}`}>
            <b style={{ width: 80 }}>{DAYS[d.weekday]}</b>
            <label className="dental-cs-switch"><span>{d.closed ? 'إجازة' : 'مفتوح'}</span><input type="checkbox" checked={!d.closed} onChange={() => setDay(i, { closed: !d.closed })} aria-label={`فتح ${DAYS[d.weekday]}`} /></label>
            {!d.closed && (
              <span style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                من <input type="time" className="dental-search-input" style={{ width: 120 }} value={d.startTime} onChange={(e) => setDay(i, { startTime: e.target.value })} />
                إلى <input type="time" className="dental-search-input" style={{ width: 120 }} value={d.endTime} onChange={(e) => setDay(i, { endTime: e.target.value })} />
              </span>
            )}
          </div>
        ))}
      </section>

      <section className="dental-card dental-cs-block">
        <header><span /><div><h3>الإجازات</h3><span className="dental-pt-muted">المواعيد مش بتتحجز في الأيام دي</span></div></header>
        <form className="dental-cs-form" onSubmit={addHoliday}>
          <label className="dental-pt-label">السبب<input required className="dental-search-input" value={holiday.name} onChange={(e) => setHoliday({ ...holiday, name: e.target.value })} /></label>
          <label className="dental-pt-label">من<input required type="date" className="dental-search-input" value={holiday.startDate} onChange={(e) => setHoliday({ ...holiday, startDate: e.target.value })} /></label>
          <label className="dental-pt-label">إلى<input type="date" className="dental-search-input" value={holiday.endDate} onChange={(e) => setHoliday({ ...holiday, endDate: e.target.value })} /></label>
          <div><button type="submit" className="dental-btn-primary">إضافة إجازة</button></div>
        </form>
        {holidays.map((h) => (
          <div key={h.id} className="dental-cs-row">
            <div className="dental-cashier-who"><b>{h.name}</b><span className="dental-pt-muted">{h.start_date}{h.end_date !== h.start_date ? ` → ${h.end_date}` : ''}</span></div>
            <button type="button" className="dental-btn-secondary" onClick={() => act(async () => { await inventoryApi.removeAppointmentHoliday(h.id); await loadHolidays(); })}>حذف</button>
          </div>
        ))}
        {holidays.length === 0 && <p className="dental-pt-muted">مفيش إجازات متسجلة.</p>}
      </section>
    </div>
  );
}

function Templates() {
  const [values, setValues] = useState(null);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const act = useAction(setError);
  useEffect(() => { act(async () => setValues(await dentalApi.getDentalSettings())); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (!values) return <p className="dental-pt-muted">جاري التحميل…</p>;
  const save = () => act(async () => { setValues(await dentalApi.saveDentalSettings(values)); setSaved(true); });
  return (
    <section className="dental-card dental-cs-block">
      <header><button type="button" className="dental-btn-primary" onClick={save}>حفظ القوالب</button><div><h3>قوالب الواتساب</h3><span className="dental-pt-muted">{saved ? 'اتحفظت' : 'الرسايل اللي بتتبعت للمرضى'}</span></div></header>
      {error && <div role="alert" style={{ color: '#B91C1C' }}>{error}</div>}
      {TEMPLATE_FIELDS.map(([key, label, vars]) => (
        <label key={key} className="dental-pt-label">
          {label} <span className="dental-pt-muted" dir="rtl">المتغيرات: {vars}</span>
          <textarea className="dental-search-input" rows={3} value={values[key]} onChange={(e) => { setSaved(false); setValues({ ...values, [key]: e.target.value }); }} />
        </label>
      ))}
      <label className="dental-pt-label">ممنوع الإرسال بعد الساعة
        <input type="time" className="dental-search-input" style={{ width: 140 }} value={values.quiet_from} onChange={(e) => { setSaved(false); setValues({ ...values, quiet_from: e.target.value }); }} />
      </label>
    </section>
  );
}

function AccessLog() {
  const [rows, setRows] = useState([]);
  const [error, setError] = useState('');
  const act = useAction(setError);
  useEffect(() => { act(async () => setRows((await dentalApi.listDentalAccessLog(100)) || [])); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <section className="dental-card dental-cs-block">
      <header><span /><div><h3>سجل الاطلاع</h3><span className="dental-pt-muted">مين فتح ملفات المرضى ومتى (آخر 100)</span></div></header>
      {error && <div role="alert" style={{ color: '#B91C1C' }}>{error}</div>}
      <table className="dental-pt-table">
        <thead><tr><th>الوقت</th><th>المستخدم</th><th>المريض</th><th>الإجراء</th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} style={{ cursor: 'default' }}>
              <td>{new Date(`${String(r.at).replace(' ', 'T')}Z`).toLocaleString('ar-EG', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</td>
              <td>{r.userName || '—'}</td><td>{r.patientName}</td><td>{r.action}</td>
            </tr>
          ))}
          {rows.length === 0 && <tr><td colSpan={4} className="dental-pt-muted" style={{ textAlign: 'center', padding: 20 }}>لسه مفيش سجل</td></tr>}
        </tbody>
      </table>
    </section>
  );
}

export default function DentalClinicSettings() {
  const [section, setSection] = useState('team');
  const { currentUser } = useUser();
  const isAdmin = currentUser?.role === 'admin';
  return (
    <div className="dental-container" dir="rtl">
      <div className="dental-card dental-cs-shell">
        <div className="dental-cs-main">
          {section === 'team' && <><h2 className="dental-cs-title">الفريق والكراسي<small>إدارة الدكاترة ونسبهم والكراسي المتاحة</small></h2><Team /></>}
          {section === 'hours' && <><h2 className="dental-cs-title">ساعات العمل والإجازات</h2><Hours /></>}
          {section === 'prices' && (isAdmin ? <DentalPriceList /> : <p className="dental-pt-muted">أسعار الإجراءات للمدير فقط.</p>)}
          {section === 'papers' && <DentalPrintedPapers />}
          {section === 'look' && <SettingsPage />}
          {section === 'templates' && <><h2 className="dental-cs-title">قوالب الواتساب</h2><Templates /></>}
          {section === 'access' && <><h2 className="dental-cs-title">سجل الاطلاع</h2><AccessLog /></>}
        </div>
        <nav className="dental-cs-nav" aria-label="أقسام الإعدادات">
          <h1>إعدادات العيادة</h1>
          {SECTIONS.map(([key, label]) => (
            <button key={key} type="button" className={`dental-cs-nav-item ${section === key ? 'is-active' : ''}`} onClick={() => setSection(key)}>{label}</button>
          ))}
        </nav>
      </div>
    </div>
  );
}
