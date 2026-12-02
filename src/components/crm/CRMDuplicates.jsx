import { useCallback, useEffect, useMemo, useState } from 'react';
import * as crmApi from '../../api/crm.js';
import CRMHeader from './CRMHeader.jsx';
import CRMModal from './CRMModal.jsx';
import { AlertIcon, CheckIcon, ChevronSideIcon, InfoIcon, SearchIcon, SwapIcon, UsersIcon } from '../icons/PosIcons.jsx';
import { num } from './crmFormat.js';
import '../../styles/crm-overview.css';
import '../../styles/crm-duplicates.css';

const KINDS = [['customer', 'العملاء'], ['lead', 'العملاء المحتملون']];
const REASONS = { phone: 'نفس رقم الهاتف', email: 'نفس البريد الإلكتروني' };

// The record with invoices should stay: ledger rows cannot be moved to another customer.
const defaultKeep = (group) => group.records.reduce((best, record) => ((record.sales_count || 0) > (best.sales_count || 0) ? record : best), group.records[0]).id;

const matches = (group, term) => !term || group.records.some((record) => [record.name, record.phone, record.email]
  .some((value) => String(value || '').toLowerCase().includes(term)));

/** What the merge will do, as the main process counted it, with a required acknowledgement before it runs. */
function MergeDialog({ kind, preview, busy, error, onConfirm, onClose }) {
  const [ack, setAck] = useState(false);
  const { keep, drops, moves, blocked } = preview;
  const blockText = blocked === 'invoices'
    ? 'السجل المكرر عليه فواتير. الفواتير مقفولة ومينفعش تتنقل، فادمج في الاتجاه العكسي (ابقي السجل اللي عليه الفواتير).'
    : 'مينفعش دمج سجل اتحذف بطلب خصوصية.';
  const stats = [[moves.sales, 'فواتير'], [moves.deals, 'صفقات'], [moves.notes, 'ملاحظات'], [moves.activities, 'أنشطة']];

  return (
    <CRMModal icon={SwapIcon} title={`دمج ${num(drops.length)} سجل في «${keep.name}»؟`} subtitle="الدمج نهائي ومينفعش يتراجع عنه. السجلات التانية هتتحذف بعد نقل بياناتها." onClose={onClose}>
      <div className="crm-modal-body crm-merge-box">
        <div className="crm-merge-compare">
          <div className="crm-merge-side">
            <small>هيتدمجوا ويتحذفوا</small>
            {drops.map((record) => (
              <div key={record.id}>
                <strong>{record.name}</strong>
                <span>{record.phone || record.email || '—'}</span>
              </div>
            ))}
          </div>
          <ChevronSideIcon size={28} className="crm-merge-arrow" aria-hidden="true" />
          <div className="crm-merge-side is-keep">
            <small>هيفضل</small>
            <strong>{keep.name}</strong>
            {keep.phone && <span>{keep.phone}</span>}
            {keep.email && <span>{keep.email}</span>}
            {kind === 'customer' && <b>{num(keep.sales_count)} فواتير</b>}
          </div>
        </div>

        <div>
          <strong>اللي هيتنقل للسجل الأساسي</strong>
          <div className="crm-merge-moves" aria-label="اللي هيتنقل">
            {stats.map(([n, label]) => (
              <div key={label} className="crm-merge-move"><b>{num(n)}</b><span>{label}</span></div>
            ))}
          </div>
        </div>

        {blocked ? (
          <div className="crm-merge-note crm-merge-note--block" role="alert"><AlertIcon size={18} />{blockText}</div>
        ) : (
          <>
            <div className="crm-merge-note crm-merge-note--ok"><CheckIcon size={18} />أي عدم موافقة على الرسائل بيفضل مفعّل (الأحوط بيكسب).</div>
            <div className="crm-merge-note crm-merge-note--warn"><InfoIcon size={18} />نقاط الولاء هتتجمع، والبيانات الناقصة هتتكمّل من السجلات المدمجة.</div>
          </>
        )}

        <label className="crm-merge-ack">
          <input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} />
          <span className="crm-merge-tick"><CheckIcon size={14} /></span>
          فاهم إن الدمج نهائي
        </label>
        {error && <div className="crm-error-banner" role="alert">{error}</div>}
      </div>
      <div className="crm-modal-footer">
        <button type="button" className="primary-btn crm-merge-danger" disabled={!ack || Boolean(blocked) || busy} onClick={onConfirm}>
          {`ادمج ${num(drops.length)} سجل`}
        </button>
        <button type="button" className="secondary-btn" onClick={onClose}>إلغاء</button>
      </div>
    </CRMModal>
  );
}

/** Records sharing a phone or email, found by the main process. Merging is permanent, so it asks first. */
function CRMDuplicates({ crmTabs = null }) {
  const [kind, setKind] = useState('customer');
  const [groupsByKind, setGroupsByKind] = useState(null);
  const [keep, setKeep] = useState({}); // group index -> id to keep
  const [term, setTerm] = useState('');
  const [pending, setPending] = useState(null); // { keepId, dropIds, preview }
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [dialogError, setDialogError] = useState('');
  const [message, setMessage] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const [customers, leads] = await Promise.all([crmApi.findCRMDuplicates('customer'), crmApi.findCRMDuplicates('lead')]);
      setGroupsByKind({ customer: customers || [], lead: leads || [] });
      setKeep({});
    } catch (err) {
      setError(err.message || 'تعذر البحث عن المكررات');
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const groups = useMemo(() => groupsByKind?.[kind] || [], [groupsByKind, kind]);
  const shown = useMemo(() => groups.filter((group) => matches(group, term.trim().toLowerCase())), [groups, term]);

  const openMerge = async (group, index) => {
    const keepId = keep[index] ?? defaultKeep(group);
    setError('');
    setMessage('');
    try {
      const dropIds = group.records.filter((record) => record.id !== keepId).map((record) => record.id);
      const preview = await crmApi.previewCRMMerge(kind, keepId, dropIds);
      setDialogError('');
      setPending({ keepId, dropIds, preview });
    } catch (err) {
      setError(err.message || 'تعذر معاينة الدمج');
    }
  };

  const confirm = async () => {
    setBusy(true);
    setDialogError('');
    try {
      for (const dropId of pending.dropIds) {
        await crmApi.mergeCRMRecords(kind, pending.keepId, dropId);
      }
      setPending(null);
      setMessage('تم الدمج.');
      await load();
    } catch (err) {
      setDialogError(err.message || 'تعذر الدمج');
      await load();
    } finally {
      setBusy(false);
    }
  };

  const count = (id) => groupsByKind?.[id]?.length ?? 0;

  return (
    <div className="crm-ds crm-dup">
      <CRMHeader icon={UsersIcon} title="المكررات" subtitle="سجلات بنفس رقم الهاتف أو البريد. اختار السجل اللي يفضل وادمج الباقي فيه.">
        <div className="crm-dup-seg" role="group" aria-label="نوع السجل">
          {KINDS.map(([id, label]) => (
            <button key={id} type="button" aria-pressed={kind === id} onClick={() => setKind(id)}>
              {label}<span className="crm-dup-count">{num(count(id))}</span>
            </button>
          ))}
        </div>
      </CRMHeader>
      {crmTabs}

      <div className="crm-dup-tools">
        <label className="crm-dup-search">
          <SearchIcon size={18} />
          <input type="search" value={term} onChange={(e) => setTerm(e.target.value)} placeholder="ابحث بالاسم أو الهاتف أو البريد" aria-label="بحث في المكررات" />
        </label>
        <div className="crm-dup-warn"><AlertIcon size={18} />الدمج نهائي — العميل اللي عليه فواتير هو اللي بيفضل</div>
      </div>

      {error && <div className="crm-error-banner" role="alert">{error}</div>}
      {message && <div className="crm-success-banner" role="status">{message}</div>}
      {!groupsByKind && !error && <p className="crm-pl-drop-hint">جارٍ البحث عن المكررات...</p>}
      {groupsByKind && shown.length === 0 && <p className="crm-pl-drop-hint">{term ? 'مفيش نتيجة للبحث ده.' : 'مفيش مكررات.'}</p>}

      <div className="crm-dup-list">
        {shown.map((group) => {
          const index = groups.indexOf(group);
          const keepId = keep[index] ?? defaultKeep(group);
          return (
            <article key={group.records.map((record) => record.id).join('-')} className="crm-ov-card crm-dup-group" aria-label={`مجموعة مكررات ${num(index + 1)}`}>
              <header className="crm-dup-head">
                <div className="crm-dup-why">
                  <span className="crm-dup-reason">{REASONS[group.reason] || REASONS.phone}</span>
                  <span className="crm-dup-key">{group.key}</span>
                </div>
                <span className="crm-dup-size">{num(group.records.length)} سجلات</span>
              </header>
              <div role="radiogroup" aria-label="السجل اللي هيفضل">
                <div className="crm-dup-cols" aria-hidden="true">
                  <span /><span>الاسم</span><span>الهاتف</span><span>البريد</span><span>فواتير</span><span>الحالة</span>
                </div>
                {group.records.map((record) => {
                  const isKeep = record.id === keepId;
                  return (
                    <label key={record.id} className={`crm-dup-row ${isKeep ? 'is-keep' : ''}`}>
                      <input type="radio" name={`keep-${index}`} checked={isKeep} onChange={() => setKeep({ ...keep, [index]: record.id })} aria-label={record.name} />
                      <span className="crm-dup-radio"><i /></span>
                      <span className="crm-dup-name">{record.name}</span>
                      <span className="crm-dup-ltr">{record.phone || '—'}</span>
                      <span className="crm-dup-ltr">{record.email || '—'}</span>
                      <span className={`crm-dup-sales ${record.sales_count > 0 ? 'has-sales' : ''}`}>{num(record.sales_count || 0)}</span>
                      <span className="crm-dup-tag">{isKeep ? 'السجل الأساسي — هيفضل' : 'هيتدمج ويتحذف'}</span>
                    </label>
                  );
                })}
              </div>
              <footer className="crm-dup-foot">
                <span>اضغط دمج لمعاينة اللي هيتنقل قبل التنفيذ.</span>
                <button type="button" className="crm-ov-btn crm-ov-btn--primary" onClick={() => openMerge(group, index)}>
                  <SwapIcon size={17} />
                  {group.records.length > 2 ? `دمج ${num(group.records.length - 1)} سجل` : 'دمج سجل واحد'}
                </button>
              </footer>
            </article>
          );
        })}
      </div>

      {pending && (
        <MergeDialog
          kind={kind}
          preview={pending.preview}
          busy={busy}
          error={dialogError}
          onConfirm={confirm}
          onClose={() => setPending(null)}
        />
      )}
    </div>
  );
}

export default CRMDuplicates;
