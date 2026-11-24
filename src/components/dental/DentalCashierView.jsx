import { useCallback, useEffect, useMemo, useState } from 'react';
import * as dentalApi from '../../api/dental.js';
import * as shiftsApi from '../../api/shifts.js';
import * as customersApi from '../../api/customers.js';
import Ico from './DentalIcons.jsx';

/** كاشير العيادة (الاستقبال والدفع): مستحقات المرضى + إيصالات الوردية + لوحة استلام مبلغ. */

const METHODS = [
  ['cash', 'كاش', 'cash'],
  ['card', 'فيزا', 'card'],
  ['wallet', 'محفظة', 'bank_transfer'],
  ['instapay', 'إنستاباي', 'bank_transfer'],
];
const METHOD_LABEL = { cash: 'كاش', card: 'فيزا', bank_transfer: 'تحويل / محفظة' };

const num = (n) => Math.round(Number(n) || 0).toLocaleString('en-US');
const money = (n) => `${num(n)} ج.م`;
const startOfToday = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };

// A balance is "due now" when its earliest due date has arrived (or it never had one).
function dueInfo(row) {
  if (!row.dueDate) return { dueNow: true, tone: 'today', label: 'النهارده' };
  const days = Math.floor((startOfToday() - new Date(String(row.dueDate).replace(' ', 'T'))) / 864e5);
  if (days > 0) return { dueNow: true, tone: 'late', label: `متأخر ${days} يوم` };
  if (days === 0) return { dueNow: true, tone: 'today', label: 'النهارده' };
  return { dueNow: false, tone: 'later', label: `بعد ${-days} يوم` };
}

export default function DentalCashierView({ onNavigate }) {
  const [shift, setShift] = useState(null);
  const [dues, setDues] = useState([]);
  const [receipts, setReceipts] = useState([]);
  const [tab, setTab] = useState('dues');
  const [selectedId, setSelectedId] = useState(null);
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState('cash');
  const [given, setGiven] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const current = await shiftsApi.getCurrentShift();
      setShift(current || null);
      const [d, r] = await Promise.all([dentalApi.getDentalCashierDues(), current ? dentalApi.getDentalShiftReceipts(current.id) : []]);
      setDues(d);
      setReceipts(r);
      setError('');
    } catch (e) {
      setError(e?.message || 'تعذر تحميل بيانات الكاشير');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const rows = useMemo(() => dues.map((d) => ({ ...d, ...dueInfo(d) })), [dues]);
  const selected = rows.find((r) => r.id === selectedId) || null;
  const dueNowTotal = rows.reduce((n, r) => n + (r.dueNow ? r.balance : 0), 0);
  const dueNowCount = rows.filter((r) => r.dueNow).length;

  const live = shift?.liveTotals || {};
  const receiptsTotal = receipts.reduce((n, r) => n + r.amount, 0);
  const nonCashReceipts = receipts.filter((r) => r.method !== 'cash').reduce((n, r) => n + r.amount, 0);
  const shiftTotal = receiptsTotal + (live.cash_sales || 0) + (live.card_sales || 0);
  const nonCash = nonCashReceipts + (live.card_sales || 0);

  const pick = (row) => {
    setSelectedId(row.id);
    setAmount(String(row.balance));
    setGiven('');
    setMethod('cash');
  };

  const value = Number(amount) || 0;
  const overLimit = selected && value > selected.balance + 0.001;
  const change = method === 'cash' && given !== '' ? Math.max(Number(given) - value, 0) : 0;
  const shortfall = method === 'cash' && given !== '' && Number(given) < value;
  const remainingAfter = selected ? Math.max(selected.balance - value, 0) : 0;
  const canPay = selected && value > 0 && !overLimit && !shortfall && !saving;

  const handlePay = async () => {
    const m = METHODS.find((x) => x[0] === method);
    setSaving(true);
    setError('');
    try {
      await customersApi.recordCustomerPayment({
        customerId: selected.id,
        amount: value,
        paymentMethod: m[2],
        notes: m[0] === 'wallet' || m[0] === 'instapay' ? `سداد عبر ${m[1]}` : undefined,
      });
      setSelectedId(null);
      await load();
    } catch (e) {
      setError(e?.message || 'تعذر تسجيل السداد');
    } finally {
      setSaving(false);
    }
  };

  const goShifts = () => onNavigate && onNavigate('shifts');

  return (
    <div className="dental-container" dir="rtl">
      <header className="dental-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <button type="button" className="dental-btn-secondary" onClick={goShifts}>
            {shift ? 'اقفل الوردية' : 'افتح وردية'}
          </button>
          <span className={`dental-badge ${shift ? 'dental-badge-done' : 'dental-badge-noshow'}`}>{shift ? ' مفتوحة' : 'مقفولة'}</span>
        </div>
        <div className="dental-header-title-group" style={{ textAlign: 'left' }}>
          <h1 className="dental-header-title">الكاشير</h1>
          <p className="dental-header-subtitle">
            {shift
              ? `وردية ${shift.shift_type === 'evening' ? 'المساء' : 'الصبح'} · من ${new Date(String(shift.start_time).replace(' ', 'T') + 'Z').toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).replace('AM', 'ص').replace('PM', 'م')} · ${receipts.length} إيصال`
              : 'مفيش وردية مفتوحة، افتح وردية عشان تستلم كاش'}
          </p>
        </div>
      </header>

      <div className="dental-cashier-kpis">
        {[
          ['إجمالي الوردية', shiftTotal],
          ['كاش في الدرج', live.expectedCash ?? 0],
          ['فيزا ومحافظ', nonCash],
          ['لسه مستحق النهارده', dueNowTotal],
        ].map(([label, v]) => (
          <div key={label} className="dental-card dental-cashier-kpi">
            <span>{label}</span>
            <b>{shift || label === 'لسه مستحق النهارده' ? money(v) : '—'}</b>
          </div>
        ))}
      </div>

      {error && <div className="dental-card" role="alert" style={{ padding: 14, color: '#B91C1C' }}>{error}</div>}

      <div className="dental-cashier-grid">
        {selected ? (
          <aside className="dental-card dental-cashier-panel">
            <div className="dental-cashier-panel-head">
              <button type="button" className="dental-mac-close-btn" onClick={() => setSelectedId(null)} aria-label="إغلاق"><Ico n="close" size={18} /></button>
              <div>
                <h2>{selected.name}</h2>
                <span className="dental-pt-muted">{selected.label}</span>
              </div>
            </div>

            <div className="dental-cashier-two">
              <div className="dental-card"><span>المستحق</span><b>{money(selected.dueNow ? selected.balance : 0)}</b></div>
              <div className="dental-card"><span>الباقي</span><b>{money(selected.balance)}</b></div>
            </div>

            <label className="dental-pt-label">
              المبلغ المستلم
              <input type="number" min="0" step="0.01" className="dental-search-input" value={amount} onChange={(e) => setAmount(e.target.value)} />
            </label>
            {overLimit && <span role="alert" style={{ color: '#B91C1C', fontSize: '0.82rem' }}>المبلغ أكبر من المتبقي على المريض</span>}
            <div className="dental-cashier-presets">
              {selected.dueNow && <button type="button" className={`dental-segment-btn ${value === selected.balance ? 'is-active' : ''}`} onClick={() => setAmount(String(selected.balance))}>المستحق</button>}
              <button type="button" className="dental-segment-btn" onClick={() => setAmount(String(Math.round(selected.balance / 2 * 100) / 100))}>نصّه</button>
              <button type="button" className="dental-segment-btn" onClick={() => setAmount(String(selected.balance))}>الباقي كله</button>
            </div>

            <b className="dental-pt-label">طريقة الدفع</b>
            <div className="dental-cashier-methods">
              {METHODS.map(([key, label]) => (
                <button key={key} type="button" className={`dental-segment-btn ${method === key ? 'is-active' : ''}`} onClick={() => setMethod(key)}>{label}</button>
              ))}
            </div>

            {method === 'cash' && (
              <>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <b className="dental-pt-label">اللي المريض دفعه كاش</b>
                  {given !== '' && !shortfall && <span className="dental-badge dental-badge-done">الباقي للمريض {money(change)}</span>}
                  {shortfall && <span className="dental-badge dental-badge-noshow">ناقص {money(value - Number(given))}</span>}
                </div>
                <input type="number" min="0" className="dental-search-input" value={given} placeholder={String(value || '')} onChange={(e) => setGiven(e.target.value)} />
              </>
            )}

            <div className="dental-cashier-after"><span>الباقي بعد الدفع</span><b>{money(remainingAfter)}</b></div>
            <button type="button" className="dental-btn-checkout" disabled={!canPay} onClick={handlePay}>
              <span>استلم {money(value)}</span><span><Ico n="check" size={18} /></span>
            </button>
            {method === 'cash' && !shift && <span className="dental-pt-muted">لازم تفتح وردية قبل الاستلام كاش.</span>}
          </aside>
        ) : (
          <div className="dental-card dental-cashier-hint">
            <b>اختار مريض من القايمة</b>
            <span className="dental-pt-muted">اضغط «استلم» جنب المريض عشان تسجل دفعة.</span>
          </div>
        )}

        <section className="dental-card dental-pt-card">
          <div className="dental-cashier-listhead">
            <div className="dental-segmented-control" role="tablist">
              <button type="button" role="tab" aria-selected={tab === 'dues'} className={`dental-segment-btn ${tab === 'dues' ? 'is-active' : ''}`} onClick={() => setTab('dues')}>المستحقات</button>
              <button type="button" role="tab" aria-selected={tab === 'receipts'} className={`dental-segment-btn ${tab === 'receipts' ? 'is-active' : ''}`} onClick={() => setTab('receipts')}>إيصالات الوردية</button>
            </div>
            <span className="dental-pt-muted">
              {tab === 'dues' ? `${dueNowCount} مريض · ${money(dueNowTotal)}` : `${receipts.length} إيصال · ${money(receiptsTotal)}`}
            </span>
          </div>

          {tab === 'dues' && (
            <ul className="dental-cashier-list">
              {rows.map((r) => (
                <li key={r.id} className={r.id === selectedId ? 'is-active' : ''}>
                  <span className="dental-pt-avatar">{r.name.trim()[0]}</span>
                  <div className="dental-cashier-who">
                    <b>{r.name}</b>
                    <span className="dental-pt-muted">
                      الباقي {money(r.balance)}{r.lastPaid ? ` · آخر سداد ${new Date(String(r.lastPaid).replace(' ', 'T') + 'Z').toLocaleDateString('ar-EG', { day: 'numeric', month: 'long' })}` : ''}
                    </span>
                  </div>
                  <span className={`dental-badge ${r.tone === 'late' ? 'dental-badge-noshow' : r.tone === 'today' ? 'dental-badge-waiting' : 'dental-badge-upcoming'}`}>{r.label}</span>
                  <b className="dental-pt-mono">{money(r.balance)}</b>
                  <button type="button" className="dental-btn-open-file" onClick={() => pick(r)}>استلم</button>
                </li>
              ))}
              {!loading && rows.length === 0 && <li className="dental-pt-muted" style={{ justifyContent: 'center' }}>مفيش مستحقات على أي مريض <Ico n="party" size={16} /></li>}
            </ul>
          )}

          {tab === 'receipts' && (
            <ul className="dental-cashier-list">
              {receipts.map((r) => (
                <li key={r.id}>
                  <span className="dental-pt-avatar">{r.name.trim()[0]}</span>
                  <div className="dental-cashier-who">
                    <b>{r.name}</b>
                    <span className="dental-pt-muted">{METHOD_LABEL[r.method] || r.method}{r.notes ? ` · ${r.notes}` : ''}</span>
                  </div>
                  <b className="dental-pt-mono">{money(r.amount)}</b>
                </li>
              ))}
              {receipts.length === 0 && <li className="dental-pt-muted" style={{ justifyContent: 'center' }}>{shift ? 'لسه مفيش إيصالات في الوردية دي' : 'مفيش وردية مفتوحة'}</li>}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
