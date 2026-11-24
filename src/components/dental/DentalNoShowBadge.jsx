import { useEffect, useState, useRef } from 'react';
import '../../styles/macosIntelligenceWidgets.css';

function PhoneCallSvg({ size = 12 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" />
    </svg>
  );
}

function UserCheckSvg({ size = 12 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
      <circle cx="8.5" cy="7" r="4" />
      <polyline points="17 11 19 13 23 9" />
    </svg>
  );
}

export default function DentalNoShowBadge({
  patientId,
  appointmentDate,
  bookingDate = null,
  depositAmount = 0,
  patientPhone = '',
}) {
  const [assessment, setAssessment] = useState(null);
  const [popoverOpen, setPopoverOpen] = useState(false);
  const popoverRef = useRef(null);

  useEffect(() => {
    let isCancelled = false;

    async function evaluateRisk() {
      if (!appointmentDate) return;
      try {
        if (window?.electronAPI?.calculateDentalNoShowRisk) {
          const res = await window.electronAPI.calculateDentalNoShowRisk({
            patientId,
            appointmentDate,
            bookingDate,
            depositAmount,
          });
          if (!isCancelled && res?.isReliable) {
            setAssessment(res);
          }
        }
      } catch (err) {
        console.debug('[DentalNoShowBadge] Error:', err);
      }
    }

    evaluateRisk();
    return () => {
      isCancelled = true;
    };
  }, [patientId, appointmentDate, bookingDate, depositAmount]);

  useEffect(() => {
    function handleClickOutside(e) {
      if (popoverRef.current && !popoverRef.current.contains(e.target)) {
        setPopoverOpen(false);
      }
    }
    if (popoverOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [popoverOpen]);

  if (!assessment) return null;

  const isLow = assessment.riskCategory === 'LOW';
  const isCritical = assessment.riskCategory === 'CRITICAL';
  const badgeClass = isLow ? 'low' : isCritical ? 'critical' : 'high';

  const badgeText = isLow
    ? `مؤكد ${assessment.attendancePercent}%`
    : `خطر غياب ${assessment.noShowRiskPercent}%`;

  return (
    <div className="macos-noshow-wrapper" ref={popoverRef}>
      <button
        type="button"
        className={`macos-noshow-badge ${badgeClass}`}
        onClick={() => setPopoverOpen((prev) => !prev)}
        title="انقر لعرض تفاصيل تحليل الحضور الذكي"
        aria-expanded={popoverOpen}
      >
        <UserCheckSvg size={12} />
        <span>{badgeText}</span>
      </button>

      {popoverOpen && (
        <div className="macos-popover-card" role="dialog" aria-label="تحليل احتمالية الحضور">
          <div style={{ fontSize: '0.8rem', fontWeight: 600, color: '#f8fafc', marginBottom: '0.4rem' }}>
            تحليل الحضور الإحصائي للموعد
          </div>
          <div style={{ fontSize: '0.74rem', color: '#cbd5e1', lineHeight: 1.45, marginBottom: '0.6rem' }}>
            {assessment.suggestedAction}
          </div>

          {assessment.factors?.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', marginBottom: '0.6rem' }}>
              {assessment.factors.map((f, i) => (
                <div key={i} style={{ fontSize: '0.7rem', color: '#94a3b8' }}>
                  • {f.description}
                </div>
              ))}
            </div>
          )}

          {patientPhone && (
            <a
              href={`tel:${patientPhone}`}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.35rem',
                fontSize: '0.72rem',
                color: '#38bdf8',
                textDecoration: 'none',
                padding: '0.3rem 0.5rem',
                borderRadius: '6px',
                background: 'rgba(56, 189, 248, 0.1)',
              }}
            >
              <PhoneCallSvg size={11} />
              <span>اتصال لتأكيد الحضور ({patientPhone})</span>
            </a>
          )}
        </div>
      )}
    </div>
  );
}
