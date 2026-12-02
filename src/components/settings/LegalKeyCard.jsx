import { useEffect, useState } from 'react';
import * as settingsApi from '../../api/settings.js';
import Modal from '../Modal.jsx';

// The recovery key of the law firm's sealed files (case documents, national ids, power-of-attorney numbers, notes).
// Without it, a backup cannot be opened on a new PC after the old one is lost.
export default function LegalKeyCard() {
  const [status, setStatus] = useState(null);
  const [asking, setAsking] = useState(false);
  const [password, setPassword] = useState('');
  const [recoveryKey, setRecoveryKey] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  async function load() {
    try {
      if (settingsApi.getLegalKeyStatus.isAvailable()) setStatus(await settingsApi.getLegalKeyStatus());
    } catch {
      setStatus(null); // admin only: the card is hidden for everyone else
    }
  }
  useEffect(() => { load(); }, []);

  async function reveal(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const res = await settingsApi.exportLegalRecoveryKey(password);
      setRecoveryKey(res.recoveryKey);
      setAsking(false);
    } catch (err) {
      setError(err.message || 'تعذر عرض المفتاح');
    } finally {
      setPassword('');
      setBusy(false);
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(recoveryKey);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  function closeKey() {
    setRecoveryKey('');
    setCopied(false);
    load();
  }

  if (!status || !status.hasLegalData) return null;

  const badge = !status.keyReadable
    ? { bg: '#FEE2E2', color: '#991B1B', text: 'المفتاح غير متاح على الجهاز ده' }
    : status.exportedAt
      ? { bg: '#DCFCE7', color: '#166534', text: `اتحفظ ${new Date(status.exportedAt).toLocaleDateString('ar-EG')}` }
      : { bg: '#FEE2E2', color: '#991B1B', text: 'لسه ماتحفظش' };

  return (
    <div className="stg-card">
      <div className="stg-row">
        <div>
          <h2>مفتاح استرداد ملفات المكتب</h2>
          <p>
            مستندات القضايا والأرقام القومية وأرقام التوكيلات والملاحظات مشفّرة بمفتاح مربوط بالجهاز ده.
            لو الجهاز باظ، النسخة الاحتياطية بتفتح على جهاز جديد بكود الاسترداد ده، مرة واحدة وعلى جهاز واحد بس، وبموافقة الدعم الفني.
            الكود لوحده مش بيفتح حاجة. احفظه مطبوع أو على فلاشة بعيد عن الجهاز. الخطوة دي محتاجة إنترنت.
          </p>
          <span style={{ display: 'inline-block', marginTop: 8, padding: '4px 12px', borderRadius: 999, background: badge.bg, color: badge.color, fontWeight: 700, fontSize: 13 }}>
            {badge.text}
          </span>
        </div>
        <button type="button" className="stg-btn stg-btn--ok" disabled={!status.keyReadable} onClick={() => { setAsking(true); setError(''); }}>
          عرض مفتاح الاسترداد
        </button>
      </div>

      {asking && (
        <Modal
          title="أكّد كلمة السر"
          onClose={() => { setAsking(false); setPassword(''); }}
          actions={(
            <>
              <button type="button" className="secondary-btn" onClick={() => { setAsking(false); setPassword(''); }}>إلغاء</button>
              <button type="submit" form="legal-key-form" className="primary-btn" disabled={!password || busy}>{busy ? 'جاري التحقق...' : 'عرض المفتاح'}</button>
            </>
          )}
        >
          <form id="legal-key-form" onSubmit={reveal}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontWeight: 600 }}>
              كلمة سر حسابك
              <input type="password" autoFocus value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" style={{ minHeight: 40, padding: '0 12px', borderRadius: 10, border: '1px solid #CBD5E1' }} />
            </label>
            {error && <p role="alert" style={{ color: '#B42318', margin: '8px 0 0' }}>{error}</p>}
          </form>
        </Modal>
      )}

      {recoveryKey && (
        <Modal
          title="مفتاح الاسترداد"
          onClose={closeKey}
          actions={(
            <>
              <button type="button" className="secondary-btn" onClick={copy}>{copied ? 'اتنسخ' : 'نسخ'}</button>
              <button type="button" className="secondary-btn" onClick={() => window.print()}>طباعة</button>
              <button type="button" className="primary-btn" onClick={closeKey}>حفظته في مكان آمن</button>
            </>
          )}
        >
          <p style={{ margin: '0 0 12px' }}>اكتب الكود ده أو اطبعه واحتفظ به بعيداً عن الجهاز. بيشتغل مرة واحدة على جهاز واحد، وبعد موافقة الدعم الفني. مش هيتعوّض لو ضاع مع الجهاز.</p>
          <code dir="ltr" style={{ display: 'block', padding: 14, borderRadius: 12, background: '#FFF4ED', border: '1px solid #FFD2B8', fontSize: 17, letterSpacing: 1, wordBreak: 'break-all', userSelect: 'all' }}>
            {recoveryKey}
          </code>
        </Modal>
      )}
    </div>
  );
}
