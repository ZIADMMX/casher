import { useState, useRef, useEffect } from 'react';
import * as dentalApi from '../../api/dental.js';
import Ico from './DentalIcons.jsx';

/**
 * Dental Consents Modal (الموافقات والتوقيع الرقمي)
 * مطابقة تامة للصورة 8: التوقيع الرقمي لولي الأمر، موافقات العلاج، واتساب، وتصوير الحالة
 * خالي تماماً من الإيموجي بأيقونات SVG نقية وتصميم ماك بوك دافئ
 */

const PenSvg = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M12 20h9" />
    <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
  </svg>
);

const WarnSvg = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#B45309" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z" />
    <line x1="12" y1="9" x2="12" y2="13" />
    <line x1="12" y1="17" x2="12.01" y2="17" />
  </svg>
);

const ToothConsentSvg = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#C85A2B" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M12 2C8.5 2 6 4 6 7c0 3 1.5 7 2 11 .5 3 2 4 4 4s3.5-1 4-4c.5-4 2-8 2-11 0-3-2.5-5-6-5Z" />
  </svg>
);

const ChatSvg = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#C85A2B" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
  </svg>
);

const CameraSvg = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#C85A2B" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
    <circle cx="12" cy="13" r="4" />
  </svg>
);

const LockConsentSvg = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#8E7767" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
    <path d="M7 11V7a5 5 0 0 1 10 0v4" />
  </svg>
);
export default function DentalConsentsModal({
  isOpen,
  onClose,
  patient = { name: 'يوسف أحمد الشامي', id: 'D-000124', isMinor: true, guardianName: 'أحمد محمد الشامي' },
  onSave,
}) {
  const [guardianName, setGuardianName] = useState(patient.guardianName || 'أحمد محمد الشامي');
  
  // Consents states
  const [treatmentConsent, setTreatmentConsent] = useState({
    active: true,
    signed: true,
    signedDate: '12 نوفمبر 2026',
    policyVersion: '2.1',
    policyDate: '3 يناير 2026',
  });

  const [whatsappConsent, setWhatsappConsent] = useState({
    active: true,
    signed: false,
    policyVersion: '1.4',
    policyDate: '18 مارس 2026',
    isSigningOpen: true, // Opened signature pad matching Image 1
  });

  const [photoConsent, setPhotoConsent] = useState({
    active: false,
    signed: false,
    policyVersion: '1.2',
    policyDate: '3 يناير 2026',
  });

  // Canvas Signature State
  const canvasRef = useRef(null);
  const [isDrawing, setIsDrawing] = useState(false);
  const [hasSignatureData, setHasSignatureData] = useState(false);

  // Initialize canvas
  useEffect(() => {
    if (!isOpen || !whatsappConsent.isSigningOpen) return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#1F2937';
  }, [isOpen, whatsappConsent.isSigningOpen]);

  if (!isOpen) return null;

  // Drawing handlers
  const startDrawing = (e) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = (e.clientX || e.touches?.[0]?.clientX) - rect.left;
    const y = (e.clientY || e.touches?.[0]?.clientY) - rect.top;

    const ctx = canvas.getContext('2d');
    ctx.beginPath();
    ctx.moveTo(x, y);
    setIsDrawing(true);
    setHasSignatureData(true);
  };

  const draw = (e) => {
    if (!isDrawing) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = (e.clientX || e.touches?.[0]?.clientX) - rect.left;
    const y = (e.clientY || e.touches?.[0]?.clientY) - rect.top;

    const ctx = canvas.getContext('2d');
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const stopDrawing = () => {
    setIsDrawing(false);
  };

  const clearSignature = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    setHasSignatureData(false);
  };

  const acceptSignature = () => {
    setWhatsappConsent((prev) => ({
      ...prev,
      signed: true,
      signedDate: 'الآن',
      isSigningOpen: false,
    }));
  };

  const handleSave = async () => {
    const payload = {
      guardianName,
      treatmentConsent,
      whatsappConsent,
      photoConsent,
    };
    try {
      const pid = patient.rawId || patient.id || 1;
      const signatureData = canvasRef.current ? canvasRef.current.toDataURL() : null;
      await Promise.all([
        dentalApi.saveDentalConsent(pid, 'treatment', { ...treatmentConsent, guardianName }),
        dentalApi.saveDentalConsent(pid, 'whatsapp', { ...whatsappConsent, guardianName, signatureData }),
        dentalApi.saveDentalConsent(pid, 'photography', { ...photoConsent, guardianName }),
      ]);
    } catch (e) {
      console.warn('Could not save consents to SQLite:', e);
    }
    onSave?.(payload);
    onClose();
  };

  return (
    <div className="dental-modal-overlay" onClick={onClose} dir="rtl">
      <div className="dental-mac-window" style={{ maxWidth: '640px' }} onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className="dental-mac-window-head">
          <div style={{ textAlign: 'center', width: '100%' }}>
            <h3 className="dental-mac-window-title" style={{ fontSize: '1.15rem' }}>الموافقات</h3>
            <p className="dental-mac-window-subtitle" style={{ fontSize: '0.82rem', color: '#8E7767' }}>
              {patient.name} ، {patient.id}
            </p>
          </div>
          <button type="button" className="dental-mac-close-btn" onClick={onClose}>
            <Ico n="close" size={18} />
          </button>
        </div>

        {/* Modal Body */}
        <div className="dental-mac-window-body" style={{ maxHeight: '560px', padding: '16px 20px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
          {/* Minor Guardian Warning Banner */}
          {patient.isMinor && (
            <div style={{
              background: '#FFFDF0',
              border: '1.5px solid #F3DE8A',
              borderRadius: '14px',
              padding: '14px 16px',
              display: 'flex',
              flexDirection: 'column',
              gap: '8px',
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <WarnSvg />
                <b style={{ fontSize: '0.88rem', color: '#92400E' }}>المريض قاصر: التوقيع لولي الأمر</b>
              </div>
              <p style={{ fontSize: '0.8rem', color: '#78350F', margin: 0 }}>
                اكتب اسم ولي الأمر الأول، وبعدها تقدر توقّع.
              </p>
              <div>
                <label style={{ display: 'block', fontSize: '0.76rem', color: '#92400E', fontWeight: 700, marginBottom: '4px' }}>
                  اسم ولي الأمر (إجباري)
                </label>
                <input
                  type="text"
                  value={guardianName}
                  onChange={(e) => setGuardianName(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '8px 12px',
                    borderRadius: '8px',
                    border: '1px solid #E5D5CA',
                    background: '#FFFFFF',
                    fontSize: '0.86rem',
                    color: '#2A1D14',
                    fontWeight: 600,
                    boxSizing: 'border-box',
                  }}
                  placeholder="اسم ولي الأمر..."
                />
              </div>
            </div>
          )}

          {/* Consent 1: Treatment Consent */}
          <div style={{
            background: '#FFFFFF',
            border: '1px solid #EFE4DC',
            borderRadius: '14px',
            padding: '12px 16px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <button
                type="button"
                onClick={() => setTreatmentConsent((prev) => ({ ...prev, active: !prev.active }))}
                style={{
                  width: '38px',
                  height: '22px',
                  borderRadius: '12px',
                  border: 'none',
                  background: treatmentConsent.active ? '#C85A2B' : '#E5E7EB',
                  position: 'relative',
                  cursor: 'pointer',
                  transition: 'background 0.2s',
                  padding: 0,
                }}
              >
                <span style={{
                  position: 'absolute',
                  top: '2px',
                  right: treatmentConsent.active ? '18px' : '2px',
                  width: '18px',
                  height: '18px',
                  borderRadius: '50%',
                  background: '#FFFFFF',
                  boxShadow: '0 1px 3px rgba(0,0,0,0.2)',
                  transition: 'right 0.2s',
                }} />
              </button>

              <button
                type="button"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '4px 10px',
                  borderRadius: '8px',
                  border: '1px solid #EFE4DC',
                  background: '#FFFFFF',
                  fontSize: '0.78rem',
                  color: '#6B5749',
                  cursor: 'pointer',
                }}
              >
                <PenSvg />
                <span>إعادة التوقيع</span>
              </button>

              <span style={{
                background: '#DCFCE7',
                color: '#15803D',
                fontSize: '0.76rem',
                fontWeight: 700,
                padding: '3px 10px',
                borderRadius: '6px',
              }}>
                <Ico n="check" size={16} /> اتوقع • {treatmentConsent.signedDate}
              </span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', textAlign: 'right' }}>
              <div>
                <b style={{ fontSize: '0.9rem', color: '#2A1D14', display: 'block' }}>موافقة على العلاج</b>
                <span style={{ fontSize: '0.74rem', color: '#8E7767' }}>
                  نسخة السياسة {treatmentConsent.policyVersion} • محدثة {treatmentConsent.policyDate}
                </span>
              </div>
              <ToothConsentSvg />
            </div>
          </div>

          {/* Consent 2: WhatsApp Consent (with interactive signature canvas) */}
          <div style={{
            background: '#FFFFFF',
            border: '1px solid #EFE4DC',
            borderRadius: '14px',
            padding: '12px 16px',
            display: 'flex',
            flexDirection: 'column',
            gap: '12px',
          }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <button
                  type="button"
                  onClick={() => setWhatsappConsent((prev) => ({ ...prev, active: !prev.active }))}
                  style={{
                    width: '38px',
                    height: '22px',
                    borderRadius: '12px',
                    border: 'none',
                    background: whatsappConsent.active ? '#C85A2B' : '#E5E7EB',
                    position: 'relative',
                    cursor: 'pointer',
                    transition: 'background 0.2s',
                    padding: 0,
                  }}
                >
                  <span style={{
                    position: 'absolute',
                    top: '2px',
                    right: whatsappConsent.active ? '18px' : '2px',
                    width: '18px',
                    height: '18px',
                    borderRadius: '50%',
                    background: '#FFFFFF',
                    boxShadow: '0 1px 3px rgba(0,0,0,0.2)',
                    transition: 'right 0.2s',
                  }} />
                </button>

                <button
                  type="button"
                  onClick={() => setWhatsappConsent((prev) => ({ ...prev, isSigningOpen: !prev.isSigningOpen }))}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    padding: '4px 10px',
                    borderRadius: '8px',
                    border: '1px solid #EFE4DC',
                    background: '#FFFFFF',
                    fontSize: '0.78rem',
                    color: '#6B5749',
                    cursor: 'pointer',
                  }}
                >
                  <PenSvg />
                  <span>{whatsappConsent.signed ? 'إعادة التوقيع' : 'توقيع'}</span>
                </button>

                <span style={{
                  background: whatsappConsent.signed ? '#DCFCE7' : '#FEF3C7',
                  color: whatsappConsent.signed ? '#15803D' : '#B45309',
                  fontSize: '0.76rem',
                  fontWeight: 700,
                  padding: '3px 10px',
                  borderRadius: '6px',
                }}>
                  {whatsappConsent.signed ? ' تم التوقيع' : 'مفيش توقيع لسه'}
                </span>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', textAlign: 'right' }}>
                <div>
                  <b style={{ fontSize: '0.9rem', color: '#2A1D14', display: 'block' }}>موافقة على رسائل واتساب</b>
                  <span style={{ fontSize: '0.74rem', color: '#8E7767' }}>
                    نسخة السياسة {whatsappConsent.policyVersion} • محدثة {whatsappConsent.policyDate}
                  </span>
                </div>
                <ChatSvg />
              </div>
            </div>

            {/* Expanded Signature Pad Canvas matching Image 1 */}
            {whatsappConsent.isSigningOpen && (
              <div style={{
                background: '#FAF6F2',
                border: '1px solid #EFE4DC',
                borderRadius: '12px',
                padding: '12px',
                display: 'flex',
                flexDirection: 'column',
                gap: '8px',
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.78rem' }}>
                  <b style={{ color: '#2A1D14' }}>توقيع ولي الأمر: {guardianName}</b>
                  <span style={{ color: '#8E7767' }}>وقّع بالإصبع أو بالماوس جوه الخانة</span>
                </div>

                <div style={{ position: 'relative', width: '100%', height: '110px', background: '#FFFFFF', borderRadius: '8px', border: '1px dashed #D6C2B4', overflow: 'hidden' }}>
                  <canvas
                    ref={canvasRef}
                    width={560}
                    height={110}
                    style={{ width: '100%', height: '100%', cursor: 'crosshair', display: 'block' }}
                    onMouseDown={startDrawing}
                    onMouseMove={draw}
                    onMouseUp={stopDrawing}
                    onMouseLeave={stopDrawing}
                    onTouchStart={startDrawing}
                    onTouchMove={draw}
                    onTouchEnd={stopDrawing}
                  />
                  {!hasSignatureData && (
                    <div style={{
                      position: 'absolute',
                      top: '50%',
                      left: '50%',
                      transform: 'translate(-50%, -50%)',
                      color: '#C2AEA0',
                      fontSize: '0.95rem',
                      pointerEvents: 'none',
                    }}>
                      وقّع هنا
                    </div>
                  )}
                  <div style={{ position: 'absolute', bottom: '6px', left: '10px', color: '#D6C2B4', fontSize: '0.75rem', pointerEvents: 'none' }}>
                    <Ico n="close" size={18} />
                  </div>
                </div>

                {/* Pad Action Controls */}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-start', gap: '8px', marginTop: '2px' }}>
                  <button
                    type="button"
                    onClick={acceptSignature}
                    style={{
                      padding: '5px 14px',
                      borderRadius: '6px',
                      border: '1px solid #BBF7D0',
                      background: '#DCFCE7',
                      color: '#15803D',
                      fontSize: '0.78rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    <Ico n="check" size={16} /> اعتماد التوقيع
                  </button>
                  <button
                    type="button"
                    onClick={clearSignature}
                    style={{
                      padding: '5px 12px',
                      borderRadius: '6px',
                      border: '1px solid #E5D5CA',
                      background: '#FFFFFF',
                      color: '#6B5749',
                      fontSize: '0.78rem',
                      cursor: 'pointer',
                    }}
                  >
                    مسح
                  </button>
                  <button
                    type="button"
                    onClick={() => setWhatsappConsent((prev) => ({ ...prev, isSigningOpen: false }))}
                    style={{
                      padding: '5px 12px',
                      borderRadius: '6px',
                      border: 'none',
                      background: 'transparent',
                      color: '#8E7767',
                      fontSize: '0.78rem',
                      cursor: 'pointer',
                    }}
                  >
                    إلغاء
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Consent 3: Photography Consent */}
          <div style={{
            background: '#FFFFFF',
            border: '1px solid #EFE4DC',
            borderRadius: '14px',
            padding: '12px 16px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <button
                type="button"
                onClick={() => setPhotoConsent((prev) => ({ ...prev, active: !prev.active }))}
                style={{
                  width: '38px',
                  height: '22px',
                  borderRadius: '12px',
                  border: 'none',
                  background: photoConsent.active ? '#C85A2B' : '#E5E7EB',
                  position: 'relative',
                  cursor: 'pointer',
                  transition: 'background 0.2s',
                  padding: 0,
                }}
              >
                <span style={{
                  position: 'absolute',
                  top: '2px',
                  right: photoConsent.active ? '18px' : '2px',
                  width: '18px',
                  height: '18px',
                  borderRadius: '50%',
                  background: '#FFFFFF',
                  boxShadow: '0 1px 3px rgba(0,0,0,0.2)',
                  transition: 'right 0.2s',
                }} />
              </button>

              <button
                type="button"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '4px 10px',
                  borderRadius: '8px',
                  border: '1px solid #EFE4DC',
                  background: '#FFFFFF',
                  fontSize: '0.78rem',
                  color: '#6B5749',
                  cursor: 'pointer',
                }}
              >
                <PenSvg />
                <span>توقيع</span>
              </button>

              <span style={{
                background: '#F3F4F6',
                color: '#6B7280',
                fontSize: '0.76rem',
                fontWeight: 700,
                padding: '3px 10px',
                borderRadius: '6px',
              }}>
                - مش موافق
              </span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', textAlign: 'right' }}>
              <div>
                <b style={{ fontSize: '0.9rem', color: '#2A1D14', display: 'block' }}>موافقة على تصوير الحالة</b>
                <span style={{ fontSize: '0.74rem', color: '#8E7767' }}>
                  نسخة السياسة {photoConsent.policyVersion} • محدثة {photoConsent.policyDate}
                </span>
              </div>
              <CameraSvg />
            </div>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="dental-mac-window-footer" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.76rem', color: '#8E7767' }}>
            <LockConsentSvg />
            <span>التوقيعات بتتسجل بالتاريخ ونسخة السياسة، ومبتتمسحش.</span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <button type="button" className="dental-btn dental-btn-ghost" onClick={onClose}>
              إلغاء
            </button>
            <button type="button" className="dental-btn dental-btn-primary" onClick={handleSave}>
              <Ico n="check" size={16} /> حفظ
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
