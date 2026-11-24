import { useState } from 'react';
import { payDentalDoctorShare } from '../../api/dental.js';
import Ico from './DentalIcons.jsx';

/** صرف حصة طبيب: المبلغ (حد أقصى المتبقي)، كاش من الدرج أو تحويل، وملاحظة. */

const money = (n) => `${Math.round(n).toLocaleString('en-US')} ج.م`;

export default function DentalDoctorPayModal({ doctor, from, to, onClose, onPaid }) {
  const [amount, setAmount] = useState(String(doctor.remaining));
  const [method, setMethod] = useState('cash');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await payDentalDoctorShare({ doctorId: doctor.id, from, to, amount: Number(amount), method, notes });
      onPaid();
    } catch (err) {
      setError(err?.message || 'تعذر الصرف');
      setBusy(false);
    }
  };

  return (
    <div className="dental-modal-overlay" onClick={onClose}>
      <div className="dental-mac-window" style={{ maxWidth: 440 }} onClick={(e) => e.stopPropagation()}>
        <div className="dental-mac-window-head">
          <h3 className="dental-mac-window-title">صرف حصة {doctor.name}</h3>
          <button type="button" className="dental-mac-close-btn" onClick={onClose} aria-label="إغلاق"><Ico n="close" size={18} /></button>
        </div>
        <form onSubmit={submit}>
          <div className="dental-mac-window-body">
            <p className="dental-pt-muted" style={{ margin: 0 }}>المتبقي من حصة الفترة: <b>{money(doctor.remaining)}</b></p>
            <label className="dental-pt-label">المبلغ
              <input type="number" required autoFocus min="1" max={doctor.remaining} step="0.01" className="dental-search-input" value={amount} onChange={(e) => { setAmount(e.target.value); setError(''); }} />
            </label>
            <div className="dental-segmented-control" role="group" aria-label="طريقة الصرف">
              {[['cash', 'كاش من الدرج'], ['bank_transfer', 'تحويل']].map(([k, l]) => (
                <button key={k} type="button" className={`dental-segment-btn ${method === k ? 'is-active' : ''}`} onClick={() => { setMethod(k); setError(''); }}>{l}</button>
              ))}
            </div>
            <label className="dental-pt-label">ملاحظة<input className="dental-search-input" value={notes} onChange={(e) => setNotes(e.target.value)} /></label>
            <small className="dental-pt-muted">الكاش بيتسجل كمصروف على الوردية المفتوحة. حصص الأطباء بتتصرف من هنا بس ومش بتتضاف لمسير الرواتب عشان متتدفعش مرتين.</small>
            {error && <span role="alert" style={{ color: '#B91C1C', fontSize: '0.86rem' }}>{error}</span>}
          </div>
          <div className="dental-mac-window-foot">
            <button type="button" className="dental-btn-secondary" onClick={onClose}>إلغاء</button>
            <button type="submit" className="dental-btn-primary" disabled={busy}>تأكيد الصرف</button>
          </div>
        </form>
      </div>
    </div>
  );
}
