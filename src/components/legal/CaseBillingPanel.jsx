import { useCallback, useEffect, useState } from 'react';
import * as legalApi from '../../api/legal.js';
import { legalConfirm } from './legalFeedback.jsx';

const money = (value) => `${(Number(value) || 0).toLocaleString('ar-EG', { maximumFractionDigits: 2 })} ج.م`;
const TRUST_LABELS = { deposit: 'إيداع من الموكل', expense: 'مصروف دُفع من الأمانة', fees_transfer: 'تحويل لأتعاب المكتب', refund: 'رد للموكل' };
const TRUST_IN = new Set(['deposit']);
const ETA_LABELS = {
  pending: 'بانتظار الإرسال', submitted: 'أُرسلت', valid: 'مقبولة', invalid: 'غير صالحة', rejected: 'مرفوضة', cancelled: 'ملغاة', failed: 'تعذر الإرسال',
};

// Client money (trust account) is shown apart from the office's own fees; invoices are billed from hours and office-paid expenses.
export default function CaseBillingPanel({ caseData, onChanged }) {
  const [trust, setTrust] = useState(null);
  const [invoices, setInvoices] = useState([]);
  const [unbilled, setUnbilled] = useState({ time_logs: [], expenses: [] });
  const [pickedLogs, setPickedLogs] = useState([]);
  const [pickedExpenses, setPickedExpenses] = useState([]);
  const [fee, setFee] = useState({ description: '', amount: '' });
  const [vatRate, setVatRate] = useState('14');
  const [notes, setNotes] = useState('');
  const [refund, setRefund] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const [account, list, open] = await Promise.all([
        legalApi.getClientTrustAccount(caseData.client_id),
        legalApi.getCaseFeeInvoices(caseData.id),
        legalApi.getUnbilledForCase(caseData.id),
      ]);
      setTrust(account);
      setInvoices(Array.isArray(list) ? list : []);
      setUnbilled(open || { time_logs: [], expenses: [] });
      setPickedLogs([]);
      setPickedExpenses([]);
    } catch (loadError) {
      setError(loadError.message);
    }
  }, [caseData.client_id, caseData.id]);

  useEffect(() => { load(); }, [load]);

  async function run(action, done) {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await action();
      if (done) setMessage(done);
      await load();
      onChanged?.();
    } catch (actionError) {
      setError(actionError.message);
    } finally {
      setBusy(false);
    }
  }

  const toggle = (list, setList, id) => setList(list.includes(id) ? list.filter((value) => value !== id) : [...list, id]);
  const hasFee = Number(fee.amount) > 0;
  const canIssue = pickedLogs.length > 0 || pickedExpenses.length > 0 || hasFee;

  const issue = () => run(async () => {
    await legalApi.createCaseFeeInvoice({
      case_id: caseData.id,
      time_log_ids: pickedLogs,
      expense_ids: pickedExpenses,
      fee: hasFee ? { description: fee.description, amount: Number(fee.amount) } : null,
      vat_rate: Number(vatRate) || 0,
      notes,
    });
    setFee({ description: '', amount: '' });
    setNotes('');
  }, 'تم إصدار الفاتورة');

  function settle(invoice) {
    const outstanding = Math.max(0, invoice.total_amount - invoice.settled_from_trust);
    const value = window.prompt(`المبلغ المراد سداده من أمانة الموكل (المتاح ${money(trust?.balance)}، المتبقي على الفاتورة ${money(outstanding)})`, String(Math.min(outstanding, trust?.balance || 0)));
    if (!value) return;
    run(() => legalApi.withdrawClientTrust({
      customer_id: caseData.client_id, case_id: caseData.id, kind: 'fees_transfer', amount: Number(value), invoice_id: invoice.id,
    }), 'تم السداد من الأمانة');
  }

  const refundTrust = () => run(async () => {
    await legalApi.withdrawClientTrust({ customer_id: caseData.client_id, case_id: caseData.id, kind: 'refund', amount: Number(refund) });
    setRefund('');
  }, 'تم رد المبلغ للموكل');

  async function voidInvoice(invoice) {
    if (!(await legalConfirm({ title: 'تأكيد', message: `إلغاء الفاتورة ${invoice.invoice_number}؟ ستعود الساعات والمصروفات للفوترة.`, confirmLabel: 'متابعة', danger: true }))) return;
    run(() => legalApi.voidCaseFeeInvoice(invoice.id), 'تم إلغاء الفاتورة');
  }

  return (
    <div className="case-billing">
      {error && <div className="legal-form-error" role="alert">{error}</div>}
      {message && <div className="legal-form-success" role="status">{message}</div>}

      <h3 style={{ margin: '0 0 8px' }}>أمانة الموكل (أموال الموكل، منفصلة عن أموال المكتب)</h3>
      <div className="financial-summary-grid">
        <div className="fin-mini-card"><span className="fin-mini-label">رصيد الأمانة المتاح</span><span className={`fin-mini-val ${trust?.balance < 0 ? 'negative' : 'positive'}`}>{money(trust?.balance)}</span></div>
        <div className="fin-mini-card"><span className="fin-mini-label">إجمالي الإيداعات</span><span className="fin-mini-val">{money(trust?.deposits)}</span></div>
        <div className="fin-mini-card"><span className="fin-mini-label">مصروفات من الأمانة</span><span className="fin-mini-val negative">{money(trust?.expenses)}</span></div>
        <div className="fin-mini-card"><span className="fin-mini-label">حُوِّل لأتعاب المكتب</span><span className="fin-mini-val">{money(trust?.fees_transferred)}</span></div>
        <div className="fin-mini-card"><span className="fin-mini-label">رُدّ للموكل</span><span className="fin-mini-val">{money(trust?.refunded)}</span></div>
      </div>
      <p style={{ color: '#64748b', fontSize: '0.85rem' }}>
        الإيداع يُسجَّل من تبويب «الأمانات والماليات» (نوع: إيداع أمانة). لا يُصرف من الأمانة أكثر من رصيدها، ولا تتحول لأتعاب المكتب إلا بسداد فاتورة.
      </p>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', margin: '8px 0 16px' }}>
        <input type="number" min="0" step="0.01" placeholder="مبلغ يُرد للموكل" value={refund} onChange={(e) => setRefund(e.target.value)} />
        <button type="button" className="btn-icon-action" disabled={busy || !(Number(refund) > 0)} onClick={refundTrust}>رد أمانة للموكل</button>
      </div>
      <div className="legal-table-wrap">
        <table className="legal-table">
          <thead><tr><th>التاريخ</th><th>الحركة</th><th>المبلغ</th><th>القضية / الفاتورة</th><th>البيان</th></tr></thead>
          <tbody>
            {(trust?.transactions || []).length === 0 && <tr><td colSpan="5" style={{ textAlign: 'center', color: '#64748b' }}>لا توجد حركات في أمانة هذا الموكل.</td></tr>}
            {(trust?.transactions || []).map((row) => (
              <tr key={row.id}>
                <td>{new Date(row.created_at).toLocaleDateString('ar-EG')}</td>
                <td>{TRUST_LABELS[row.type] || row.type}</td>
                <td style={{ fontWeight: 700, color: TRUST_IN.has(row.type) ? '#059669' : '#dc2626' }}>{TRUST_IN.has(row.type) ? '+' : '−'}{money(row.amount)}</td>
                <td>{row.invoice_number || row.case_number || '—'}</td>
                <td>{row.description || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h3 style={{ margin: '24px 0 8px' }}>فواتير الأتعاب</h3>
      <div className="legal-table-wrap">
        <table className="legal-table">
          <thead><tr><th>الرقم</th><th>التاريخ</th><th>الإجمالي</th><th>سُدد من الأمانة</th><th>الفاتورة الإلكترونية</th><th /></tr></thead>
          <tbody>
            {invoices.length === 0 && <tr><td colSpan="6" style={{ textAlign: 'center', color: '#64748b' }}>لا توجد فواتير أتعاب لهذه القضية بعد.</td></tr>}
            {invoices.map((invoice) => (
              <tr key={invoice.id} style={invoice.status === 'void' ? { opacity: 0.5 } : undefined}>
                <td><strong>{invoice.invoice_number}</strong>{invoice.status === 'void' && ' (ملغاة)'}</td>
                <td>{invoice.issue_date}</td>
                <td>{money(invoice.total_amount)}</td>
                <td>{money(invoice.settled_from_trust)}</td>
                <td title={invoice.eta_error || ''}>{invoice.eta_status ? ETA_LABELS[invoice.eta_status] : 'غير مرسلة'}</td>
                <td style={{ whiteSpace: 'nowrap' }}>
                  <button type="button" className="btn-icon-action" onClick={() => legalApi.printCaseFeeInvoice(invoice.id).catch((e) => setError(e.message))}>طباعة</button>
                  {invoice.status === 'issued' && invoice.total_amount > invoice.settled_from_trust && trust?.balance > 0 && (
                    <button type="button" className="btn-icon-action" disabled={busy} onClick={() => settle(invoice)}>سداد من الأمانة</button>
                  )}
                  {invoice.status === 'issued' && (!invoice.eta_status || ['rejected', 'invalid', 'failed'].includes(invoice.eta_status)) && (
                    <button type="button" className="btn-icon-action" disabled={busy} onClick={() => run(() => legalApi.sendCaseFeeInvoiceToEta(invoice.id), 'جُهّزت الفاتورة للإرسال لمصلحة الضرائب')}>إرسال للمصلحة</button>
                  )}
                  {invoice.status === 'issued' && !['submitted', 'valid'].includes(invoice.eta_status) && !(invoice.settled_from_trust > 0) && (
                    <button type="button" className="btn-icon-action" disabled={busy} onClick={() => voidInvoice(invoice)}>إلغاء</button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h3 style={{ margin: '24px 0 8px' }}>إصدار فاتورة أتعاب جديدة</h3>
      <p style={{ color: '#64748b', fontSize: '0.85rem' }}>
        الضريبة على الأتعاب فقط. المصروفات القضائية المستردة (التي دفعها المكتب من ماله) تُحمَّل على الفاتورة بدون ضريبة وخارج المستند الإلكتروني.
      </p>
      <div className="legal-table-wrap">
        <table className="legal-table">
          <thead><tr><th /><th>البند</th><th>المبلغ</th></tr></thead>
          <tbody>
            {unbilled.time_logs.length + unbilled.expenses.length === 0 && <tr><td colSpan="3" style={{ textAlign: 'center', color: '#64748b' }}>لا توجد ساعات أو مصروفات غير مفوترة.</td></tr>}
            {unbilled.time_logs.map((log) => (
              <tr key={`t${log.id}`}>
                <td><input type="checkbox" aria-label="تضمين الساعات" checked={pickedLogs.includes(log.id)} onChange={() => toggle(pickedLogs, setPickedLogs, log.id)} /></td>
                <td>ساعات: {log.activity_description} ({log.hours} ساعة — {log.lawyer_name || ''})</td>
                <td>{money(log.total_amount)}</td>
              </tr>
            ))}
            {unbilled.expenses.map((expense) => (
              <tr key={`e${expense.id}`}>
                <td><input type="checkbox" aria-label="تضمين المصروف" checked={pickedExpenses.includes(expense.id)} onChange={() => toggle(pickedExpenses, setPickedExpenses, expense.id)} /></td>
                <td>مصروف دفعه المكتب: {expense.description || expense.type}</td>
                <td>{money(expense.amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr', gap: 8, margin: '12px 0' }}>
        <input type="text" placeholder="بند أتعاب إضافي (مثال: أتعاب الاتفاق)" value={fee.description} onChange={(e) => setFee({ ...fee, description: e.target.value })} />
        <input type="number" min="0" step="0.01" placeholder="مبلغ البند" value={fee.amount} onChange={(e) => setFee({ ...fee, amount: e.target.value })} />
        <input type="number" min="0" max="100" step="0.01" aria-label="نسبة الضريبة" placeholder="الضريبة %" value={vatRate} onChange={(e) => setVatRate(e.target.value)} />
      </div>
      <input type="text" placeholder="ملاحظات على الفاتورة (اختياري)" value={notes} onChange={(e) => setNotes(e.target.value)} style={{ width: '100%', marginBottom: 12 }} />
      <button type="button" className="btn-primary-legal" disabled={busy || !canIssue || (hasFee && !fee.description.trim())} onClick={issue}>إصدار الفاتورة</button>
    </div>
  );
}
