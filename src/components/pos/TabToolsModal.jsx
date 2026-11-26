import { useEffect, useState } from 'react';
import * as tablesApi from '../../api/tables.js';
import { CloseIcon } from '../icons/PosIcons.jsx';

/**
 * Two floor fixes on an open check: take a wrong item off (a manager's right, with a reason that goes to the audit log)
 * and move the whole check to another free table.
 */
export default function TabToolsModal({ tab, canVoid, onChanged, onClose }) {
  const [tables, setTables] = useState([]);
  const [reasons, setReasons] = useState({});
  const [target, setTarget] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!tab) return;
    setError('');
    Promise.resolve(tablesApi.getTables()).then((list) => setTables(Array.isArray(list) ? list : [])).catch(() => setTables([]));
  }, [tab]);

  if (!tab) return null;
  const unpaid = (tab.items || []).filter((item) => item.paid_sale_id == null);
  const freeTables = tables.filter((table) => !table.tab_id);

  async function run(action) {
    setBusy(true);
    setError('');
    try {
      onChanged(await action());
    } catch (err) {
      setError(err?.message || 'تعذر تنفيذ العملية');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="held-orders-modal pos-tables-modal" role="dialog" aria-label="تعديل الحساب" onClick={(e) => e.stopPropagation()}>
        <div className="held-modal-header">
          <div className="held-title-row"><h3>{`تعديل حساب ${tab.table_name}`}</h3></div>
          <button type="button" className="modal-close" onClick={onClose} aria-label="إغلاق"><CloseIcon size={18} /></button>
        </div>
        <div className="held-modal-body">
          {error && <p className="pos-tables-error" role="alert">{error}</p>}

          <h4>نقل الحساب لطاولة تانية</h4>
          {freeTables.length === 0 ? <p>مفيش طاولات فاضية.</p> : (
            <div className="pos-tables-add">
              <select aria-label="الطاولة الجديدة" value={target} onChange={(e) => setTarget(e.target.value)} disabled={busy}>
                <option value="" disabled>اختار طاولة فاضية</option>
                {freeTables.map((table) => <option key={table.id} value={table.id}>{table.name}</option>)}
              </select>
              <button type="button" className="pos-topbar-btn" disabled={busy || !target} onClick={() => run(() => tablesApi.moveTableTab(tab.id, Number(target)))}>نقل</button>
            </div>
          )}

          <h4>إلغاء صنف اتبعت بالغلط</h4>
          {!canVoid && <p>إلغاء الأصناف من صلاحية المدير.</p>}
          {unpaid.length === 0 && <p>مفيش أصناف على الحساب.</p>}
          {unpaid.map((item) => (
            <div key={item.id} className="pos-tables-add">
              <span>{`${item.quantity} × ${item.product_name || 'صنف محذوف'} — ${(item.quantity * item.unit_price).toFixed(2)} ج.م`}</span>
              {canVoid && (
                <>
                  <input aria-label={`سبب إلغاء ${item.product_name || 'الصنف'}`} placeholder="السبب" maxLength={120} value={reasons[item.id] || ''} onChange={(e) => setReasons((r) => ({ ...r, [item.id]: e.target.value }))} />
                  <button type="button" className="pos-topbar-btn" disabled={busy || (reasons[item.id] || '').trim().length < 3} onClick={() => run(() => tablesApi.voidTableItem(item.id, reasons[item.id]))}>إلغاء</button>
                </>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
