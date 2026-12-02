import { useEffect, useRef, useState } from 'react';
import '../styles/idleLockScreen.css';

// Covers the app after idle time. Nothing is unmounted behind it, so a half-filled form is still there after unlocking.
export default function IdleLockScreen({ username, onUnlock, onLogout }) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const inputRef = useRef(null);

  useEffect(() => { inputRef.current?.focus(); }, []);

  async function submit(event) {
    event.preventDefault();
    if (!password || busy) return;
    setBusy(true);
    setError('');
    try {
      await onUnlock(password);
    } catch (err) {
      setError(err?.message || 'كلمة السر غير صحيحة');
      setPassword('');
      inputRef.current?.focus();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="ils-overlay" role="dialog" aria-modal="true" aria-labelledby="ils-title">
      <form className="ils-panel" onSubmit={submit}>
        <h2 id="ils-title">الشاشة مقفولة</h2>
        <p>اتقفلت بعد فترة من عدم الاستخدام لحماية ملفات القضايا. اكتب كلمة السر لـ <strong>{username}</strong> للمتابعة.</p>
        <label className="ils-field">
          <span>كلمة السر</span>
          <input ref={inputRef} type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" />
        </label>
        {error && <div className="ils-error" role="alert">{error}</div>}
        <div className="ils-actions">
          <button type="submit" className="ils-primary" disabled={!password || busy}>{busy ? 'جاري التحقق...' : 'فتح'}</button>
          <button type="button" className="ils-secondary" onClick={onLogout}>تسجيل خروج</button>
        </div>
      </form>
    </div>
  );
}
