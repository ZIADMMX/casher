import { useEffect, useState } from 'react';
import * as crmApi from '../../api/crm.js';
import * as customersApi from '../../api/customers.js';
import CRMModal from './CRMModal.jsx';
import { CalendarIcon } from '../icons/PosIcons.jsx';

const TYPES = [['task', 'مهمة داخلية'], ['call', 'مكالمة هاتفية'], ['meeting', 'اجتماع عمل'], ['email', 'بريد إلكتروني']];

/** New follow-up for a customer, opened from a day of the calendar with that day's 9 AM already filled in. */
function CRMActivityModal({ date, onClose, onSaved }) {
  const [customers, setCustomers] = useState([]);
  const [assignees, setAssignees] = useState([]);
  const [form, setForm] = useState({ record_id: '', activity_type: 'call', title: '', details: '', owner_user_id: '', due_at: `${date}T09:00` });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    Promise.all([customersApi.getAllCustomersWithStats(), crmApi.getCRMAssignees()])
      .then(([customerList, users]) => { setCustomers(customerList || []); setAssignees(users || []); })
      .catch((err) => setError(err.message || 'تعذر تحميل العملاء'));
  }, []);

  const update = (name) => (event) => setForm((current) => ({ ...current, [name]: event.target.value }));

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await crmApi.createCRMActivity({
        record_type: 'customer',
        record_id: Number(form.record_id),
        activity_type: form.activity_type,
        title: form.title,
        details: form.details,
        due_at: form.due_at || null,
        owner_user_id: form.owner_user_id ? Number(form.owner_user_id) : null,
      });
      onSaved();
    } catch (err) {
      setError(err.message || 'تعذر تسجيل النشاط');
      setBusy(false);
    }
  };

  return (
    <CRMModal icon={CalendarIcon} title="تسجيل نشاط / تذكير جديد" subtitle="هيظهر في التقويم وفي جدول المتابعة يوم ما ييجي." onClose={onClose}>
      <form onSubmit={submit}>
        <div className="crm-modal-body">
          {error && <div className="crm-error-banner" role="alert">{error}</div>}
          <div className="crm-form-grid">
            <label className="crm-form-group full-width">
              <span className="crm-form-label">العميل المعني <span className="required">*</span></span>
              <select className="crm-form-select" value={form.record_id} onChange={update('record_id')} required>
                <option value="">اختر العميل</option>
                {customers.map((customer) => <option key={customer.id} value={customer.id}>{customer.name}</option>)}
              </select>
            </label>
            <label className="crm-form-group">
              <span className="crm-form-label">نوع النشاط</span>
              <select className="crm-form-select" value={form.activity_type} onChange={update('activity_type')}>
                {TYPES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </label>
            <label className="crm-form-group">
              <span className="crm-form-label">الموعد</span>
              <input className="crm-form-input" type="datetime-local" value={form.due_at} onChange={update('due_at')} required />
            </label>
            <label className="crm-form-group full-width">
              <span className="crm-form-label">عنوان النشاط <span className="required">*</span></span>
              <input className="crm-form-input" value={form.title} onChange={update('title')} required maxLength={200} placeholder="مثال: متابعة عرض السعر النهائي" />
            </label>
            <label className="crm-form-group full-width">
              <span className="crm-form-label">المسؤول</span>
              <select className="crm-form-select" value={form.owner_user_id} onChange={update('owner_user_id')}>
                <option value="">المستخدم الحالي تلقائيًا</option>
                {assignees.map((user) => (
                  <option key={user.id} value={user.id}>{[user.first_name, user.last_name].filter(Boolean).join(' ') || user.username}</option>
                ))}
              </select>
            </label>
            <label className="crm-form-group full-width">
              <span className="crm-form-label">التفاصيل</span>
              <textarea className="crm-form-textarea" rows="3" value={form.details} onChange={update('details')} maxLength={5000} />
            </label>
          </div>
        </div>
        <div className="crm-modal-footer">
          <button type="button" className="secondary-btn" onClick={onClose}>إلغاء</button>
          <button type="submit" className="primary-btn" disabled={busy}>حفظ النشاط</button>
        </div>
      </form>
    </CRMModal>
  );
}

export default CRMActivityModal;
