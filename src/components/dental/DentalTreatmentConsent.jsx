import { useEffect, useRef, useState } from 'react';
import { getDentalConsents, saveDentalConsent } from '../../api/dental.js';
import { useSettings } from '../../contexts/SettingsContext.jsx';
import Ico from './DentalIcons.jsx';

/** موافقة على العلاج: ملخص بسيط + توقيع بالإصبع/الماوس + «قرأت ووافقت». بتتحفظ في موافقات المريض (نوع treatment). */

const POINTS = [
  'الدكتور هيشرحلك حالتك وخطة العلاج قبل ما يبدأ.',
  'تقدر تسأل أو توقّف العلاج في أي وقت.',
  'بياناتك محفوظة ومشفّرة، والفريق الطبي بس هو اللي بيشوفها.',
];
const POLICY_VERSION = '1.0';

export default function DentalTreatmentConsent({ patientId, patientName, onClose, onSigned }) {
  const { settings } = useSettings();
  const clinic = settings?.store_name || 'العيادة';
  const canvasRef = useRef(null);
  const drawing = useRef(false);
  const [hasInk, setHasInk] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [existing, setExisting] = useState(null);

  useEffect(() => {
    Promise.resolve(getDentalConsents(patientId)).then((c) => setExisting(c?.treatment?.isSigned ? c.treatment : null)).catch(() => {});
  }, [patientId]);

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  // size the canvas to its CSS box so strokes land under the pointer
  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const rect = c.getBoundingClientRect();
    c.width = Math.round(rect.width * 2);
    c.height = Math.round(rect.height * 2);
    const ctx = c.getContext('2d');
    ctx.scale(2, 2);
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#3b2415';
  }, [existing]);

  const point = (e) => {
    const r = canvasRef.current.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };
  const start = (e) => {
    e.preventDefault();
    canvasRef.current.setPointerCapture?.(e.pointerId);
    drawing.current = true;
    const ctx = canvasRef.current.getContext('2d');
    const [x, y] = point(e);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 0.1, y + 0.1);
    ctx.stroke();
    setHasInk(true);
  };
  const move = (e) => {
    if (!drawing.current) return;
    const ctx = canvasRef.current.getContext('2d');
    const [x, y] = point(e);
    ctx.lineTo(x, y);
    ctx.stroke();
  };
  const end = () => { drawing.current = false; };
  const clear = () => {
    const c = canvasRef.current;
    c.getContext('2d').clearRect(0, 0, c.width, c.height);
    setHasInk(false);
  };

  const canSign = hasInk && agreed && !saving;
  const sign = async () => {
    setSaving(true);
    setError('');
    try {
      await saveDentalConsent(patientId, 'treatment', {
        isActive: true, isSigned: true, signedDate: new Date().toISOString().slice(0, 10),
        policyVersion: POLICY_VERSION, signatureData: canvasRef.current.toDataURL('image/png'),
      });
      onSigned?.();
      onClose();
    } catch (e) {
      setError(e?.message || 'تعذر حفظ الموافقة');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="dental-modal-overlay" onClick={onClose}>
      <div className="dental-mac-window dental-tc" dir="rtl" role="dialog" aria-label="موافقة على العلاج" onClick={(e) => e.stopPropagation()}>
        <div className="dental-tc-head">
          <span className="dental-tc-patient"><Ico n="user" size={17} /> المريض: {patientName}</span>
          <b className="dental-tc-clinic"><span className="dental-tc-mark"><Ico n="tooth" size={24} /></span>{clinic}</b>
        </div>
        <h2>موافقة على العلاج</h2>
        <p className="dental-pt-muted">ملخص بسيط قبل ما نبدأ</p>

        {POINTS.map((p) => <div key={p} className="dental-tc-point"><span><Ico n="check" size={18} /></span>{p}</div>)}

        {existing ? (
          <div className="dental-tc-done">
            <b><Ico n="check" size={16} /> الموافقة موقّعة بتاريخ {existing.signedDate}</b>
            {existing.signatureData && <img src={existing.signatureData} alt="التوقيع" />}
            <button type="button" className="dental-btn-secondary" onClick={() => setExisting(null)}>توقيع جديد</button>
          </div>
        ) : (
          <>
            <div className="dental-tc-sign-head">
              <button type="button" className="dental-btn-secondary" onClick={clear} disabled={!hasInk}>امسح <Ico n="close" size={16} /></button>
              <b>التوقيع</b>
            </div>
            <div className="dental-tc-pad">
              {!hasInk && <span>وقّع هنا بإصبعك</span>}
              <i className="dental-tc-baseline" />
              {hasInk && <button type="button" className="dental-tc-pad-x" onClick={clear} aria-label="امسح التوقيع"><Ico n="close" size={18} /></button>}
              <canvas ref={canvasRef} onPointerDown={start} onPointerMove={move} onPointerUp={end} onPointerLeave={end} aria-label="مكان التوقيع" />
            </div>
            <div className="dental-tc-actions">
              <label className="dental-tc-agree">
                <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
                <b>قرأت ووافقت</b>
              </label>
              <button type="button" className="dental-btn-primary" disabled={!canSign} onClick={sign}>أوافق <Ico n="check" size={16} /></button>
            </div>
            <small className="dental-pt-muted" style={{ textAlign: 'center' }}>وقّع جوه الخانة بإصبعك</small>
          </>
        )}
        {error && <span role="alert" style={{ color: '#B91C1C', fontSize: '0.84rem' }}>{error}</span>}
      </div>
    </div>
  );
}
