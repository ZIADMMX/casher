import { useEffect, useState } from 'react';
import * as settingsApi from '../../api/settings.js';
import {
  confirmDentalProcedure, listDentalProcedureCatalog, listDentalTeam, saveDentalChair, saveDentalDoctor, saveDentalProcedure,
} from '../../api/dental.js';
import Ico from '../dental/DentalIcons.jsx';

/** خطوة «جهّز عيادتك» في معالج التهيئة لعيادة الأسنان: الاسم واللوجو، الدكاترة والكراسي، ومراجعة قايمة الأسعار. */

const money = (n) => `${Math.round(n).toLocaleString('en-US')} ج.م`;

export default function DentalSetupStep({ storeName = '', onBack, onNext }) {
  const [name, setName] = useState(storeName);
  const [logoSaved, setLogoSaved] = useState(false);
  const [doctors, setDoctors] = useState([{ name: '', percent: 40 }]);
  const [chairs, setChairs] = useState([{ name: 'كرسي 1' }]);
  const [catalog, setCatalog] = useState({ procedures: [], unreviewed: 0 });
  const [editing, setEditing] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const loadCatalog = async () => {
    try { setCatalog((await listDentalProcedureCatalog()) || { procedures: [], unreviewed: 0 }); } catch (e) { setError(e?.message || 'تعذر تحميل قايمة الأسعار'); }
  };
  useEffect(() => { loadCatalog(); }, []);

  const reviewed = catalog.procedures.length - catalog.unreviewed;
  const run = async (fn) => { try { await fn(); await loadCatalog(); setError(''); } catch (e) { setError(e?.message || 'تعذر الحفظ'); } };

  const pickLogo = async () => {
    try {
      const r = await settingsApi.uploadStoreLogo();
      if (r?.success) setLogoSaved(true);
    } catch (e) { setError(e?.message || 'تعذر رفع اللوجو'); }
  };

  const finish = async (skipTeam) => {
    if (!name.trim()) { setError('اكتب اسم العيادة الأول'); return; }
    const namedDoctors = doctors.filter((x) => x.name.trim());
    if (!skipTeam && namedDoctors.length === 0) { setError('اكتب اسم دكتور واحد على الأقل، أو اضغط «هكمّل بعدين»'); return; }
    if (namedDoctors.some((d) => !(Number(d.percent) >= 0 && Number(d.percent) <= 100))) { setError('نسبة الطبيب لازم تكون بين 0 و100'); return; }
    setBusy(true);
    setError('');
    try {
      await settingsApi.saveSettings({ store_name: name.trim() });
      if (!skipTeam) {
        const existing = (await listDentalTeam()) || { doctors: [], chairs: [] };
        const have = new Set(existing.chairs.map((c) => c.name));
        for (const d of doctors.filter((x) => x.name.trim())) await saveDentalDoctor({ name: d.name.trim(), percent: Number(d.percent) || 0 });
        for (const c of chairs.filter((x) => x.name.trim() && !have.has(x.name.trim()))) await saveDentalChair({ name: c.name.trim() });
      }
      onNext({
        sectorKey: 'maintenance', storeName: name.trim(), customSectorName: '', storeLogo: null, workingHours: null,
        categories: [], products: [], addons: [], primaryActionTitle: 'ابدأ بأول مريض', primaryActionRoute: 'today',
      });
    } catch (e) {
      setError(e?.message || 'تعذر حفظ الإعداد');
      setBusy(false);
    }
  };

  const setDoc = (i, patch) => setDoctors((l) => l.map((d, j) => (j === i ? { ...d, ...patch } : d)));

  return (
    <div className="dental-setup" dir="rtl">
      <h2>جهّز عيادتك</h2>
      <p className="dental-pt-muted">3 دقايق وتبدأ تستقبل مرضى</p>

      <section className="dental-card dental-setup-block">
        <h3><span>1</span> اسم العيادة واللوجو</h3>
        <div className="dental-setup-two">
          <label className="dental-pt-label">اسم العيادة
            <input className="dental-search-input" value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <div className="dental-pt-label">اللوجو
            <button type="button" className="dental-setup-upload" onClick={pickLogo}>
              <b>{logoSaved ? 'اللوجو اتحفظ' : 'ارفع اللوجو'}</b>
              <span className="dental-pt-muted">اختياري · JPG أو PNG</span>
            </button>
          </div>
        </div>
      </section>

      <section className="dental-card dental-setup-block">
        <h3><span>2</span> الدكاترة والكراسي</h3>
        <div className="dental-setup-two">
          <div className="dental-setup-col">
            <header><b>الدكاترة</b><span className="dental-pt-muted">النسبة = نسبة الطبيب</span></header>
            {doctors.map((d, i) => (
              <div key={i} className="dental-setup-row">
                <input className="dental-search-input" placeholder="د. اسم الطبيب" required aria-label="اسم الطبيب" value={d.name} onChange={(e) => setDoc(i, { name: e.target.value })} />
                <span className="dental-setup-pct"><input type="number" min="0" max="100" aria-label="النسبة" value={d.percent} onChange={(e) => setDoc(i, { percent: e.target.value })} /> %</span>
                {doctors.length > 1 && <button type="button" className="dental-xr-del" aria-label="حذف الطبيب" onClick={() => setDoctors((l) => l.filter((_, j) => j !== i))}><Ico n="close" size={18} /></button>}
              </div>
            ))}
            <button type="button" className="dental-setup-add" onClick={() => setDoctors((l) => [...l, { name: '', percent: 40 }])}>إضافة دكتور +</button>
          </div>
          <div className="dental-setup-col">
            <header><b>الكراسي</b><span className="dental-pt-muted">{chairs.length === 1 ? 'كرسي واحد' : chairs.length === 2 ? 'كرسيين' : `${chairs.length} كراسي`}</span></header>
            {chairs.map((c, i) => (
              <div key={i} className="dental-setup-row">
                <input className="dental-search-input" aria-label="اسم الكرسي" value={c.name} onChange={(e) => setChairs((l) => l.map((x, j) => (j === i ? { name: e.target.value } : x)))} />
                {chairs.length > 1 && <button type="button" className="dental-xr-del" aria-label="حذف الكرسي" onClick={() => setChairs((l) => l.filter((_, j) => j !== i))}><Ico n="close" size={18} /></button>}
              </div>
            ))}
            <button type="button" className="dental-setup-add" onClick={() => setChairs((l) => [...l, { name: `كرسي ${l.length + 1}` }])}>إضافة كرسي +</button>
          </div>
        </div>
      </section>

      <section className="dental-card dental-setup-block">
        <h3>
          <span>3</span> قائمة الأسعار
          <em className="dental-badge dental-badge-waiting">اتراجع · من {catalog.procedures.length}: {reviewed}</em>
        </h3>
        {catalog.unreviewed > 0 && <div className="dental-pl-banner"><div><b>الأسعار دي استرشادية، راجعها قبل ما تبدأ</b></div></div>}
        <div className="dental-setup-table">
          <table className="dental-pt-table">
            <thead><tr><th>الإجراء</th><th>السعر</th><th>المراجعة</th></tr></thead>
            <tbody>
              {catalog.procedures.map((p) => (
                <tr key={p.id} style={{ cursor: 'default' }}>
                  <td><b>{p.name}</b></td>
                  <td>
                    {editing?.id === p.id ? (
                      <span style={{ display: 'inline-flex', gap: 6 }}>
                        <input type="number" min="0" autoFocus className="dental-search-input" style={{ width: 100 }} value={editing.price}
                          onChange={(e) => setEditing({ id: p.id, price: e.target.value })}
                          onKeyDown={(e) => { if (e.key === 'Enter') run(async () => { await saveDentalProcedure({ ...p, price: editing.price }); setEditing(null); }); if (e.key === 'Escape') setEditing(null); }} />
                        <button type="button" className="dental-btn-open-file" onClick={() => run(async () => { await saveDentalProcedure({ ...p, price: editing.price }); setEditing(null); })}>حفظ</button>
                      </span>
                    ) : (
                      <><b>{money(p.price)}</b> <button type="button" className="dental-pl-edit" aria-label={`تعديل سعر ${p.name}`} onClick={() => setEditing({ id: p.id, price: String(p.price) })}><Ico n="edit" size={18} /></button></>
                    )}
                  </td>
                  <td>
                    {p.reviewed ? <span className="dental-pl-ok"><Ico n="check" size={16} /> اتراجع</span>
                      : <button type="button" className="dental-badge dental-badge-waiting" style={{ cursor: 'pointer', border: 0 }} onClick={() => run(() => confirmDentalProcedure(p.id))}><Ico n="alert" size={16} /> مراجعة السعر</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {error && <div role="alert" className="launch-error-banner">{error}</div>}

      <footer className="dental-setup-foot">
        <span className="dental-pt-muted">{catalog.unreviewed > 0 ? ` فاضل ${catalog.unreviewed} سعر للمراجعة، تنبيهها هيفضل ظاهر في شاشة اليوم لحد ما تخلصها.` : ' كل الأسعار اتراجعت'}</span>
        <div>
          <button type="button" className="dental-btn-primary" disabled={busy} onClick={() => finish(false)}>ابدأ الشغل <Ico n="chevron" size={16} /></button>
          <button type="button" className="dental-btn-secondary" disabled={busy} onClick={() => finish(true)}>هكمّل بعدين</button>
          {onBack && <button type="button" className="dental-btn-secondary" disabled={busy} onClick={onBack}>رجوع</button>}
        </div>
      </footer>
    </div>
  );
}
