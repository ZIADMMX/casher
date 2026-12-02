import { useState } from 'react';
import Modal from '../Modal.jsx';

// Shown when a backup was sealed by another PC's key: the owner types the recovery key they saved.
export default function RestoreKeyPrompt({ onSubmit, onCancel }) {
  const [value, setValue] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await onSubmit(value.trim());
    } catch (err) {
      setError(err.message || 'تعذرت الاستعادة');
      setBusy(false);
    }
  }

  return (
    <Modal
      title="مطلوب مفتاح الاسترداد"
      onClose={onCancel}
      actions={(
        <>
          <button type="button" className="secondary-btn" onClick={onCancel}>إلغاء</button>
          <button type="submit" form="restore-key-form" className="primary-btn" disabled={!value.trim() || busy}>{busy ? 'جاري الاستعادة...' : 'استعادة'}</button>
        </>
      )}
    >
      <form id="restore-key-form" onSubmit={submit}>
        <p style={{ margin: '0 0 12px' }}>
          النسخة دي متشفرة بمفتاح جهاز تاني. اكتب كود الاسترداد اللي حفظته من إعدادات المكتب (بيبدأ بـ FXR). الكود بيشتغل مرة واحدة على جهاز واحد، ومحتاج إنترنت وموافقة الدعم الفني قبل ما تستعمله على جهاز جديد.
        </p>
        <input
          dir="ltr"
          autoFocus
          value={value}
          onChange={(event) => setValue(event.target.value)}
          placeholder="FXR-XXXX-XXXX-..."
          aria-label="مفتاح الاسترداد"
          style={{ width: '100%', minHeight: 44, padding: '0 12px', borderRadius: 10, border: '1px solid #CBD5E1', fontSize: 16 }}
        />
        {error && <p role="alert" style={{ color: '#B42318', margin: '8px 0 0' }}>{error}</p>}
      </form>
    </Modal>
  );
}
