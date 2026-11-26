import { useEffect, useState } from 'react';
import { useSettings } from '../../contexts/SettingsContext.jsx';

// How long after the sale a return is accepted at the till. 0 = no limit. After that only the owner can take it back.
// Saved in `return_window_days`.
export default function ReturnPolicySettingsCard() {
  const { settings, saveSettings } = useSettings();
  const [days, setDays] = useState('0');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState(null);

  useEffect(() => { setDays(String(settings.return_window_days ?? 0)); }, [settings.return_window_days]);

  async function handleSave() {
    const n = Number(days);
    if (!Number.isInteger(n) || n < 0 || n > 3650) return setFeedback({ type: 'error', text: 'اكتب عدد أيام صحيح (0 يعني من غير حد)' });
    setSaving(true);
    const res = await saveSettings({ return_window_days: String(n) });
    setSaving(false);
    setFeedback(res?.success ? { type: 'success', text: 'تم حفظ مدة المرتجع' } : { type: 'error', text: res?.error || 'تعذر حفظ الإعدادات' });
  }

  return (
    <div style={{ background: '#FFFFFF', borderRadius: '16px', border: '1px solid #E2E8F0', padding: '24px', boxShadow: '0 2px 10px rgba(0,0,0,0.03)' }}>
      <h3 style={{ fontSize: '18px', fontWeight: '800', color: '#1E293B', marginBottom: '8px', display: 'flex', alignItems: 'center', gap: '8px' }}>
        <span>↩️</span> مدة المرتجع والاستبدال
      </h3>
      <p style={{ color: '#64748B', fontSize: '13px', margin: '0 0 16px 0' }}>
        بعد المدة دي من تاريخ الفاتورة الكاشير مش بيقدر يقبل مرتجع، والمدير بس. اكتب 0 لو مفيش حد زمني.
      </p>
      <label style={{ display: 'block', maxWidth: '220px', marginBottom: '12px' }}>
        <span className="form-label">عدد الأيام</span>
        <input className="form-input" type="number" min="0" max="3650" step="1" value={days} onChange={(ev) => setDays(ev.target.value)} />
      </label>
      <button type="button" className="primary-btn" disabled={saving} onClick={handleSave}>{saving ? 'جاري الحفظ...' : 'حفظ'}</button>
      {feedback && <p role="status" style={{ marginTop: '10px', color: feedback.type === 'error' ? '#B3261E' : '#15803D', fontWeight: 700 }}>{feedback.text}</p>}
    </div>
  );
}
