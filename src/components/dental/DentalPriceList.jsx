import { useCallback, useEffect, useMemo, useState } from 'react';
import { confirmDentalProcedure, listDentalProcedureCatalog, saveDentalProcedure } from '../../api/dental.js';
import Ico from './DentalIcons.jsx';

/** أسعار الإجراءات (للمدير فقط): القايمة اللي بيتحاسب بيها المرضى، مع مراجعة السعر. */

const money = (n) => `${Math.round(n).toLocaleString('en-US')} ج.م`;
const EMPTY = { name: '', category: '', scope: 'سن', price: '', durationMinutes: 30, recallMonths: '' };

export default function DentalPriceList() {
  const [data, setData] = useState({ procedures: [], categories: [], scopes: [], unreviewed: 0 });
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [onlyUnreviewed, setOnlyUnreviewed] = useState(false);
  const [editing, setEditing] = useState(null); // { id, price } inline price edit
  const [form, setForm] = useState(null); // new procedure modal
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const r = await listDentalProcedureCatalog();
      if (r) setData(r);
      setError('');
    } catch (e) {
      setError(e?.message || 'تعذر تحميل الأسعار');
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const run = async (fn) => {
    try { await fn(); await load(); setError(''); } catch (e) { setError(e?.message || 'تعذر الحفظ'); }
  };

  const rows = useMemo(() => data.procedures.filter((p) => (
    (!category || p.category === category)
    && (!onlyUnreviewed || !p.reviewed)
    && (!search.trim() || p.name.includes(search.trim()) || p.code.toLowerCase().includes(search.trim().toLowerCase()))
  )), [data.procedures, category, onlyUnreviewed, search]);

  const savePrice = (p) => run(async () => {
    await saveDentalProcedure({ ...p, price: editing.price });
    setEditing(null);
  });

  return (
    <section className="dental-card dental-pl" dir="rtl">
      <header className="dental-pl-head">
        <button type="button" className="dental-btn-primary" onClick={() => setForm({ ...EMPTY, category: data.categories[0] || '' })}>إجراء جديد +</button>
        <div>
          <h2>أسعار الإجراءات <span className="dental-badge dental-badge-upcoming"><Ico n="lock" size={16} /> للمدير فقط</span></h2>
          <p className="dental-pt-muted">القايمة اللي بيتحاسب بيها المرضى وبتتحوّل لبنود في الخطة</p>
        </div>
      </header>

      {data.unreviewed > 0 && (
        <div className="dental-pl-banner">
          <button type="button" className="dental-btn-secondary" onClick={() => setOnlyUnreviewed((v) => !v)}>
            {onlyUnreviewed ? 'اعرض الكل' : 'اعرض اللي محتاج مراجعة'}
          </button>
          <div>
            <b>الأسعار دي استرشادية، راجعها قبل ما تبدأ</b>
            <p className="dental-pt-muted">لسه {data.unreviewed} سعر ما اتراجعش. تعديل السعر أو الضغط على «مراجعة السعر» بيأكّده.</p>
          </div>
        </div>
      )}

      {error && <div role="alert" style={{ color: '#B91C1C', padding: '8px 0' }}>{error}</div>}

      <div className="dental-pl-filters">
        <input className="dental-search-input" placeholder="دور بالاسم أو الكود" value={search} onChange={(e) => setSearch(e.target.value)} style={{ maxWidth: 280 }} />
        <div className="dental-pl-chips">
          {['', ...data.categories].map((c) => (
            <button key={c || 'all'} type="button" className={`dental-segment-btn ${category === c ? 'is-active' : ''}`} onClick={() => setCategory(c)}>{c || 'الكل'}</button>
          ))}
        </div>
      </div>

      <div style={{ overflowX: 'auto' }}>
        <table className="dental-pt-table">
          <thead>
            <tr><th>الكود</th><th>الإجراء</th><th>التصنيف</th><th>النطاق</th><th>السعر الافتراضي</th><th>المدة</th><th>الاستدعاء</th><th>المراجعة</th></tr>
          </thead>
          <tbody>
            {rows.map((p) => (
              <tr key={p.id} style={{ cursor: 'default' }}>
                <td className="dental-pt-mono">{p.code}</td>
                <td><b>{p.name}</b></td>
                <td><span className="dental-badge dental-badge-upcoming">{p.category}</span></td>
                <td className="dental-pt-muted">{p.scope}</td>
                <td>
                  {editing?.id === p.id ? (
                    <span style={{ display: 'inline-flex', gap: 6 }}>
                      <input type="number" min="0" autoFocus className="dental-search-input" style={{ width: 100 }} value={editing.price}
                        onChange={(e) => setEditing({ id: p.id, price: e.target.value })}
                        onKeyDown={(e) => { if (e.key === 'Enter') savePrice(p); if (e.key === 'Escape') setEditing(null); }} />
                      <button type="button" className="dental-btn-open-file" onClick={() => savePrice(p)}>حفظ</button>
                    </span>
                  ) : (
                    <>
                      <b>{money(p.price)}</b>{' '}
                      <button type="button" className="dental-pl-edit" aria-label={`تعديل سعر ${p.name}`} onClick={() => setEditing({ id: p.id, price: String(p.price) })}><Ico n="edit" size={18} /></button>
                    </>
                  )}
                </td>
                <td>{p.durationMinutes} د</td>
                <td>{p.recallMonths ? `${p.recallMonths} شهر` : '—'}</td>
                <td>
                  {p.reviewed
                    ? <span className="dental-pl-ok"><Ico n="check" size={16} /> اتراجع</span>
                    : <button type="button" className="dental-badge dental-badge-waiting" style={{ cursor: 'pointer', border: 0 }} onClick={() => run(() => confirmDentalProcedure(p.id))}><Ico n="alert" size={16} /> مراجعة السعر</button>}
                </td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={8} className="dental-pt-muted" style={{ textAlign: 'center', padding: 24 }}>مفيش إجراءات مطابقة</td></tr>}
          </tbody>
        </table>
      </div>

      <footer className="dental-pt-pager">
        <span>بيعرض {rows.length} من {data.procedures.length} إجراء</span>
        <span>تعديل الأسعار مش بيغيّر الفواتير القديمة.</span>
      </footer>

      {form && (
        <div className="dental-modal-overlay" onClick={() => setForm(null)}>
          <div className="dental-mac-window" style={{ maxWidth: 520 }} onClick={(e) => e.stopPropagation()}>
            <div className="dental-mac-window-head">
              <h3 className="dental-mac-window-title">إجراء جديد</h3>
              <button type="button" className="dental-mac-close-btn" onClick={() => setForm(null)} aria-label="إغلاق"><Ico n="close" size={18} /></button>
            </div>
            <form onSubmit={(e) => { e.preventDefault(); run(async () => { await saveDentalProcedure(form); setForm(null); }); }}>
              <div className="dental-mac-window-body">
                <label className="dental-pt-label">الاسم *<input required className="dental-search-input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                  <label className="dental-pt-label">التصنيف
                    <select className="dental-search-input" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                      {data.categories.map((c) => <option key={c}>{c}</option>)}
                    </select>
                  </label>
                  <label className="dental-pt-label">النطاق
                    <select className="dental-search-input" value={form.scope} onChange={(e) => setForm({ ...form, scope: e.target.value })}>
                      {data.scopes.map((c) => <option key={c}>{c}</option>)}
                    </select>
                  </label>
                  <label className="dental-pt-label">السعر (ج.م) *<input required type="number" min="0" className="dental-search-input" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} /></label>
                  <label className="dental-pt-label">المدة (دقيقة)<input type="number" min="1" className="dental-search-input" value={form.durationMinutes} onChange={(e) => setForm({ ...form, durationMinutes: e.target.value })} /></label>
                  <label className="dental-pt-label">الاستدعاء (شهور)<input type="number" min="1" className="dental-search-input" value={form.recallMonths} onChange={(e) => setForm({ ...form, recallMonths: e.target.value })} /></label>
                </div>
              </div>
              <div className="dental-mac-window-foot">
                <button type="button" className="dental-btn-secondary" onClick={() => setForm(null)}>إلغاء</button>
                <button type="submit" className="dental-btn-primary">حفظ الإجراء</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
