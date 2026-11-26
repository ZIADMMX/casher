import React, { useState, useEffect } from 'react';
import * as aiApi from '../../api/ai';
import '../../styles/macosIntelligenceWidgets.css';

/**
 * LegalDeadlineCountdownBadge
 * ----------------------------
 * Statutory appeal deadline counter for legal cases.
 * Strictly adheres to procedural law (Egyptian / Arab legal code):
 * - Civil & Commercial: 40 days
 * - Misdemeanors: 10 days
 * - Cassation & Admin: 60 days
 * - Automatically accounts for judicial weekends and holidays.
 * - Does NOT disappear until an appeal is filed or the case status is updated.
 */
export default function LegalDeadlineCountdownBadge({
  caseId = null,
  verdictDate = null,
  caseType = 'civil',
  status = 'active',
  initialData = null,
  compact = false,
}) {
  const [data, setData] = useState(initialData);
  const [loading, setLoading] = useState(!initialData && (!!caseId || !!verdictDate));
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    let isMounted = true;
    if (initialData) {
      setData(initialData);
      setLoading(false);
      return;
    }
    if (!caseId && !verdictDate) return;

    setLoading(true);
    aiApi
      .calculateLegalDeadlines({ caseId, verdictDate, caseType, status })
      .then((res) => {
        if (isMounted && res) {
          setData(res);
        }
      })
      .catch((err) => {
        console.warn('[LegalDeadlineCountdownBadge] Error calculating deadlines:', err);
      })
      .finally(() => {
        if (isMounted) setLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [caseId, verdictDate, caseType, status, initialData]);

  if (loading || !data || !data.isReliable) return null;

  // If already appealed or satisfied, or no verdict yet, don't show countdown
  if (data.isDismissed || data.status === 'NO_VERDICT_YET' || data.status === 'APPEAL_SATISFIED') {
    return null;
  }

  const getStatusClass = (st) => {
    switch (st) {
      case 'EXPIRED':
        return 'expired';
      case 'EXPIRING_TODAY':
        return 'expiring-today';
      case 'CRITICAL_DEADLINE':
        return 'critical-deadline';
      case 'URGENT':
        return 'urgent';
      default:
        return 'safe';
    }
  };

  const getBadgeLabel = () => {
    if (data.status === 'EXPIRED') return 'فات الميعاد';
    if (data.status === 'EXPIRING_TODAY') return 'ينتهي اليوم!';
    if (data.daysRemaining !== null) {
      return `متبقي ${data.daysRemaining} يوم`;
    }
    return 'ميعاد الاستئناف';
  };

  const statusClass = getStatusClass(data.status);
  const badgeLabel = getBadgeLabel();

  return (
    <div
      className="macos-legal-deadline-wrapper"
      onMouseEnter={() => setIsOpen(true)}
      onMouseLeave={() => setIsOpen(false)}
      role="region"
      aria-label="الميعاد القانوني للطعن بالاستئناف"
    >
      <button
        type="button"
        className={`macos-legal-deadline-badge ${statusClass}`}
        onClick={() => setIsOpen(!isOpen)}
        title="انقر لعرض تفاصيل المسار الحرج للميعاد القضائي"
      >
        {/* Scale of Justice / Hourglass Crisp SVG */}
        <svg
          width="13"
          height="13"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <circle cx="12" cy="12" r="10" />
          <polyline points="12 6 12 12 16 14" />
        </svg>
        <span>{badgeLabel}</span>
      </button>

      {isOpen && (
        <div className="macos-legal-popover" role="tooltip">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.6rem' }}>
            <span style={{ fontSize: '0.78rem', fontWeight: 600, color: '#f1f5f9' }}>
              المسار الحرج للطعن القضائي
            </span>
            <span
              style={{
                fontSize: '0.68rem',
                padding: '0.1rem 0.45rem',
                borderRadius: '4px',
                background: data.isCritical ? 'rgba(239, 68, 68, 0.15)' : 'rgba(255,255,255,0.06)',
                color: data.isCritical ? '#f87171' : '#94a3b8',
                fontWeight: 600,
              }}
            >
              {data.statutoryDays} يوماً قانونياً
            </span>
          </div>

          <div
            style={{
              padding: '0.5rem 0.65rem',
              background: 'rgba(255,255,255,0.03)',
              borderRadius: '8px',
              border: '1px solid rgba(255,255,255,0.06)',
              marginBottom: '0.6rem',
              fontSize: '0.74rem',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.3rem', color: '#94a3b8' }}>
              <span>تاريخ صدور الحكم:</span>
              <span style={{ color: '#e2e8f0', fontWeight: 500 }}>{data.verdictDate}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', color: '#94a3b8' }}>
              <span>آخر موعد لإيداع الصحيفة:</span>
              <span style={{ color: data.isCritical ? '#f87171' : '#38bdf8', fontWeight: 600 }}>
                {data.deadlineDate}
              </span>
            </div>
            {data.extendedDate && (
              <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '0.3rem', color: '#94a3b8' }}>
                <span>قد يمتد إلى ({data.extensionReason}):</span>
                <span style={{ color: '#fbbf24', fontWeight: 600 }}>{data.extendedDate}</span>
              </div>
            )}
          </div>

          <p
            style={{
              fontSize: '0.74rem',
              lineHeight: 1.45,
              color: data.isCritical ? '#fca5a5' : '#cbd5e1',
              margin: '0 0 0.5rem 0',
            }}
          >
            {data.alertMessage}
          </p>

          <div
            style={{
              fontSize: '0.68rem',
              color: '#64748b',
              borderTop: '1px solid rgba(255,255,255,0.06)',
              paddingTop: '0.45rem',
            }}
          >
            {data.legalRule}
          </div>
        </div>
      )}
    </div>
  );
}
