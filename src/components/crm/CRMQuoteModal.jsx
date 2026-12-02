import { useCallback, useEffect, useState } from 'react';
import * as crmApi from '../../api/crm.js';
import CRMModal from './CRMModal.jsx';
import { CheckIcon, FileTextIcon, MinusIcon, PlusIcon, PrinterIcon, SearchIcon, TrashIcon } from '../icons/PosIcons.jsx';
import { money, num } from './crmFormat.js';
import '../../styles/crm-quotes.css';

const STATUS_LABEL = { draft: 'مسودة', sent: 'اتبعت', accepted: 'اتقبل', rejected: 'مرفوض', invoiced: 'اتفوتر' };
const PAYMENT = [['cash', 'كاش'], ['card', 'بطاقة'], ['credit', 'آجل']];
const OPEN = ['draft', 'sent', 'accepted'];
const DEBOUNCE_MS = 200;

const stockClass = (stock) => (stock === null ? '' : stock <= 0 ? 'is-out' : stock <= 5 ? 'is-low' : '');
const stockText = (stock) => (stock === null ? 'خدمة' : stock <= 0 ? 'نفد' : stock <= 5 ? `آخر ${num(stock)}` : `متاح ${num(stock)}`);

/**
 * Quotes of one deal. Every figure shown (prices, line totals, totals, status) comes from the
 * main process; the dialog only keeps what the person typed: which items, how many, the discount.
 */
function CRMQuoteModal({ opportunity, onClose, onChanged }) {
  const [quotes, setQuotes] = useState([]);
  const [lines, setLines] = useState([]); // { variant_id, quantity }
  const [preview, setPreview] = useState(null);
  const [term, setTerm] = useState('');
  const [results, setResults] = useState(null);
  const [discount, setDiscount] = useState('');
  const [validUntil, setValidUntil] = useState('');
  const [notes, setNotes] = useState('');
  const [converting, setConverting] = useState(null);
  const [payment, setPayment] = useState('cash');
  const [dueDate, setDueDate] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      setQuotes(await crmApi.getCRMQuotes(opportunity.id) || []);
    } catch (err) {
      setError(err.message || 'تعذر تحميل عروض الأسعار');
    }
  }, [opportunity.id]);

  useEffect(() => { load(); }, [load]);

  // Catalog search runs in the main process, after a short pause in typing.
  useEffect(() => {
    const text = term.trim();
    if (!text) { setResults(null); return undefined; }
    const timer = setTimeout(async () => {
      try {
        setResults(await crmApi.searchCRMQuoteItems(text) || []);
      } catch (err) {
        setError(err.message || 'تعذر البحث في الأصناف');
      }
    }, DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [term]);

  // Prices and totals come from the same code that saves the quote.
  useEffect(() => {
    if (lines.length === 0) { setPreview(null); return undefined; }
    const timer = setTimeout(async () => {
      try {
        setError('');
        setPreview(await crmApi.previewCRMQuote({ items: lines, discount: discount === '' ? 0 : Number(discount) }));
      } catch (err) {
        setPreview(null);
        setError(err.message || 'تعذر حساب عرض السعر');
      }
    }, DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [lines, discount]);

  const run = async (action) => {
    setError('');
    setBusy(true);
    try {
      await action();
      await load();
      onChanged?.();
    } catch (err) {
      setError(err.message || 'تعذر تنفيذ العملية');
    } finally {
      setBusy(false);
    }
  };

  const addItem = (item) => {
    setLines((current) => (current.some((line) => line.variant_id === item.variant_id)
      ? current.map((line) => (line.variant_id === item.variant_id ? { ...line, quantity: line.quantity + 1 } : line))
      : [...current, { variant_id: item.variant_id, quantity: 1 }]));
    setTerm('');
    setResults(null);
  };

  const setQuantity = (variantId, quantity) => setLines((current) => (quantity < 1
    ? current.filter((line) => line.variant_id !== variantId)
    : current.map((line) => (line.variant_id === variantId ? { ...line, quantity } : line))));

  const create = (thenPrint) => run(async () => {
    const quote = await crmApi.createCRMQuote({
      opportunity_id: opportunity.id,
      items: lines,
      discount: discount === '' ? 0 : Number(discount),
      valid_until: validUntil || undefined,
      notes: notes.trim() || undefined,
    });
    setLines([]);
    setDiscount('');
    setNotes('');
    if (thenPrint && quote?.id) await crmApi.printCRMQuote(quote.id);
  });

  const target = quotes.find((quote) => quote.id === converting);
  const status = (quote, next) => run(() => crmApi.setCRMQuoteStatus(quote.id, next));
  const lineOf = (variantId) => preview?.lines.find((line) => line.variant_id === variantId);

  return (
    <CRMModal
      className="crm-quote-modal"
      icon={FileTextIcon}
      title={`عروض أسعار — ${opportunity.title}`}
      subtitle={`العميل: ${opportunity.customer_name}`}
      onClose={onClose}
    >
      <div className="crm-modal-body crm-quote-layout">
        <aside className="crm-quote-side" aria-label="عروض الأسعار السابقة">
          <div className="crm-quote-sidehead">
            <span>العروض السابقة</span>
            <span className="crm-quote-badge-count">{num(quotes.length)}</span>
          </div>
          {quotes.length === 0 && <p className="crm-pl-drop-hint">مفيش عروض أسعار للصفقة دي لسه.</p>}
          {quotes.map((quote) => (
            <article key={quote.id} className={`crm-quote-card ${quote.status === 'accepted' ? 'is-accepted' : ''}`} data-testid={`quote-${quote.id}`}>
              <div className="crm-quote-cardhead">
                <span className="crm-quote-no">{quote.quote_number}</span>
                <span className={`crm-quote-status crm-quote-status--${quote.status}`}>{STATUS_LABEL[quote.status]}</span>
              </div>
              <div className="crm-quote-cardfoot">
                <span className="crm-quote-total">{money(quote.total)}</span>
                <span className="crm-quote-valid">
                  {quote.status === 'invoiced' ? `فاتورة رقم ${num(quote.sale_id)}` : quote.valid_until ? `سارية حتى ${quote.valid_until}` : ''}
                </span>
              </div>
              <div className="crm-quote-actions">
                {quote.status === 'draft' && <button type="button" disabled={busy} onClick={() => status(quote, 'sent')}>تم الإرسال</button>}
                {['draft', 'sent'].includes(quote.status) && <button type="button" disabled={busy} onClick={() => status(quote, 'accepted')}>العميل وافق</button>}
                {OPEN.includes(quote.status) && <button type="button" className="is-primary" disabled={busy} onClick={() => setConverting(quote.id)}>تحويل لفاتورة</button>}
                {OPEN.includes(quote.status) && <button type="button" className="is-danger" disabled={busy} onClick={() => status(quote, 'rejected')}>رفض</button>}
                <button type="button" aria-label={`طباعة ${quote.quote_number}`} disabled={busy} onClick={() => run(() => crmApi.printCRMQuote(quote.id))}><PrinterIcon size={15} /></button>
              </div>
            </article>
          ))}

          {target && OPEN.includes(target.status) && (
            <div className="crm-quote-convert">
              <strong>{`تحويل العرض ${target.quote_number} لفاتورة`}</strong>
              <div className="crm-quote-seg" role="group" aria-label="طريقة الدفع">
                {PAYMENT.map(([value, label]) => (
                  <button key={value} type="button" aria-pressed={payment === value} onClick={() => setPayment(value)}>{label}</button>
                ))}
              </div>
              {payment === 'credit' && (
                <input aria-label="تاريخ الاستحقاق" type="date" className="crm-form-input" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
              )}
              <button
                type="button"
                className="crm-quote-invoice"
                disabled={busy}
                onClick={() => run(async () => {
                  await crmApi.convertCRMQuoteToSale({ quote_id: target.id, payment_method: payment, due_date: dueDate || undefined });
                  setConverting(null);
                })}
              >
                {`تحويل لفاتورة ${money(target.total)}`}
              </button>
            </div>
          )}
        </aside>

        <section className="crm-quote-main" aria-label="عرض سعر جديد">
          <div className="crm-quote-maintitle">
            <strong>عرض سعر جديد</strong>
            <span>الأسعار من الكتالوج، وأي تعديل عليها محتاج صلاحية الخصم</span>
          </div>

          {error && <div className="crm-error-banner" role="alert">{error}</div>}

          <div className="crm-quote-find">
            <label className="crm-quote-search">
              <SearchIcon size={18} />
              <input type="search" value={term} onChange={(e) => setTerm(e.target.value)} placeholder="ابحث عن صنف بالاسم أو الكود" aria-label="ابحث عن صنف" />
            </label>
            {results && (
              <ul className="crm-quote-results" aria-label="نتائج البحث">
                {results.length === 0 && <li className="crm-quote-noresult">مفيش صنف بالاسم ده.</li>}
                {results.map((item) => (
                  <li key={item.variant_id}>
                    <button type="button" className="crm-quote-result" onClick={() => addItem(item)}>
                      <span>{item.name}</span>
                      <b>{money(item.price)}</b>
                      <span className={`crm-quote-stock ${stockClass(item.stock)}`}>{stockText(item.stock)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="crm-quote-table">
            <div className="crm-quote-cols" aria-hidden="true">
              <span>الصنف</span><span>الكمية</span><span>سعر الوحدة</span><span>الإجمالي</span><span />
            </div>
            {lines.length === 0 && <p className="crm-quote-empty">ابحث عن صنف وضيفه للعرض.</p>}
            {lines.map((line) => {
              const priced = lineOf(line.variant_id);
              const name = priced?.name || '...';
              return (
                <div key={line.variant_id} className="crm-quote-line">
                  <span className="crm-quote-linename">{name}</span>
                  <span className="crm-quote-stepper">
                    <button type="button" aria-label={`تقليل كمية ${name}`} onClick={() => setQuantity(line.variant_id, line.quantity - 1)}><MinusIcon size={16} /></button>
                    <output aria-label={`كمية ${name}`}>{num(line.quantity)}</output>
                    <button type="button" aria-label={`زيادة كمية ${name}`} onClick={() => setQuantity(line.variant_id, line.quantity + 1)}><PlusIcon size={16} /></button>
                  </span>
                  <span className="crm-quote-num">{priced ? money(priced.unit_price) : '—'}</span>
                  <span className="crm-quote-linetotal">{priced ? money(priced.line_total) : '—'}</span>
                  <button type="button" className="crm-quote-remove" aria-label={`حذف ${name}`} onClick={() => setQuantity(line.variant_id, 0)}><TrashIcon size={18} /></button>
                </div>
              );
            })}
          </div>

          <div className="crm-quote-bottom">
            <div className="crm-quote-fields">
              <label className="crm-form-group">
                <span className="crm-form-label">صالح حتى</span>
                <input type="date" className="crm-form-input" value={validUntil} onChange={(e) => setValidUntil(e.target.value)} />
              </label>
              <label className="crm-form-group">
                <span className="crm-form-label">خصم (ج.م)</span>
                <input type="number" min="0" className="crm-form-input" value={discount} onChange={(e) => setDiscount(e.target.value)} />
              </label>
              <label className="crm-form-group full">
                <span className="crm-form-label">ملاحظات للعميل</span>
                <textarea className="crm-form-textarea" rows={2} maxLength={1000} value={notes} onChange={(e) => setNotes(e.target.value)} />
              </label>
            </div>
            <div className="crm-quote-totals" aria-label="إجمالي عرض السعر">
              <div className="crm-quote-totalrow"><span>المجموع</span><b>{money(preview?.subtotal)}</b></div>
              <div className="crm-quote-totalrow"><span>الخصم</span><b className="is-minus">{money(preview?.discount)}</b></div>
              <div className="crm-quote-grand"><span>الإجمالي</span><b>{money(preview?.total)}</b></div>
            </div>
          </div>

          <div className="crm-quote-footer">
            <div>
              <button type="button" className="primary-btn" disabled={busy || lines.length === 0 || !preview} onClick={() => create(false)}>
                <CheckIcon size={16} /> إنشاء عرض السعر
              </button>
              <button type="button" className="secondary-btn" disabled={busy || lines.length === 0 || !preview} onClick={() => create(true)}>
                <PrinterIcon size={16} /> إنشاء وطباعة
              </button>
            </div>
            <button type="button" className="secondary-btn" onClick={onClose}>إغلاق</button>
          </div>
        </section>
      </div>
    </CRMModal>
  );
}

export default CRMQuoteModal;
