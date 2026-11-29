import React, { useState, useEffect } from 'react';
import * as aiApi from '../../api/ai';
import '../../styles/macosIntelligenceWidgets.css';

/**
 * GymChurnAlertBadge
 * -------------------
 * Visual indicator predicting member drop-off / non-renewal risk based on check-in frequency.
 * Strict macOS MacBook styling: blurred background, spring animation, eye-comfort tints, SVGs only.
 */
export default function GymChurnAlertBadge({
  customerId,
  subscriptionId = null,
  initialData = null,
  compact = false,
}) {
  const [data, setData] = useState(initialData);
  const [loading, setLoading] = useState(!initialData && !!customerId);
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    let isMounted = true;
    if (initialData) {
      setData(initialData);
      setLoading(false);
      return;
    }
    // The badge is optional: without the bridge it stays hidden instead of breaking the profile.
    if (!customerId || !aiApi.evaluateGymMemberChurnRisk.isAvailable()) return;

    setLoading(true);
    aiApi
      .evaluateGymMemberChurnRisk({ customerId, subscriptionId })
      .then((res) => {
        if (isMounted && res) {
          setData(res);
        }
      })
      .catch((err) => {
        console.warn('[GymChurnAlertBadge] Error evaluating member churn:', err);
      })
      .finally(() => {
        if (isMounted) setLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [customerId, subscriptionId, initialData]);

  if (loading || !data || !data.isReliable) return null;

  // Don't render alert for brand new subscriptions
  if (data.status === 'NEW_SUBSCRIPTION') return null;

  const getStatusClass = (status) => {
    switch (status) {
      case 'CRITICAL_DROP':
        return 'critical-drop';
      case 'AT_RISK':
        return 'at-risk';
      case 'MODERATE_COOLING':
        return 'moderate-cooling';
      default:
        return 'committed';
    }
  };

  const getStatusLabel = (status) => {
    switch (status) {
      case 'CRITICAL_DROP':
        return 'انقطاع تام';
      case 'AT_RISK':
        return 'برود في التمرين';
      case 'MODERATE_COOLING':
        return 'تراجع الحضور';
      default:
        return 'مواظب';
    }
  };

  const statusClass = getStatusClass(data.riskStatus);
  const statusLabel = getStatusLabel(data.riskStatus);

  return (
    <div
      className="macos-gym-churn-wrapper"
      onMouseEnter={() => setIsOpen(true)}
      onMouseLeave={() => setIsOpen(false)}
      role="region"
      aria-label="مؤشر احتمالية انقطاع العضو"
    >
      <button
        type="button"
        className={`macos-gym-churn-badge ${statusClass}`}
        onClick={() => setIsOpen(!isOpen)}
        title="انقر لعرض التحليل الإحصائي لوتيرة التمرين"
      >
        {/* Crisp Pulse / Activity SVG */}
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
          <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />
        </svg>
        <span>{statusLabel}</span>
        {!compact && data.churnRiskPercent > 30 && (
          <span style={{ fontSize: '0.66rem', opacity: 0.85, marginInlineStart: '2px' }}>
            ({data.churnRiskPercent}%)
          </span>
        )}
      </button>

      {isOpen && (
        <div className="macos-gym-churn-popover" role="tooltip">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.6rem' }}>
            <span style={{ fontSize: '0.78rem', fontWeight: 600, color: '#f1f5f9' }}>
              مؤشر المواظبة والاحتباس
            </span>
            <span
              style={{
                fontSize: '0.68rem',
                padding: '0.1rem 0.4rem',
                borderRadius: '4px',
                background: 'rgba(255,255,255,0.06)',
                color: '#94a3b8',
              }}
            >
              متبقي {data.daysRemaining} يوم
            </span>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              gap: '0.4rem',
              marginBottom: '0.6rem',
            }}
          >
            <div
              style={{
                padding: '0.4rem 0.5rem',
                background: 'rgba(255,255,255,0.03)',
                borderRadius: '6px',
                border: '1px solid rgba(255,255,255,0.05)',
              }}
            >
              <div style={{ fontSize: '0.68rem', color: '#94a3b8' }}>المعدل الأساسي</div>
              <div style={{ fontSize: '0.9rem', fontWeight: 600, color: '#f8fafc' }}>
                {data.baselineVisitsPerWeek} <span style={{ fontSize: '0.65rem', fontWeight: 400 }}>أيام/أسبوع</span>
              </div>
            </div>

            <div
              style={{
                padding: '0.4rem 0.5rem',
                background: 'rgba(255,255,255,0.03)',
                borderRadius: '6px',
                border: '1px solid rgba(255,255,255,0.05)',
              }}
            >
              <div style={{ fontSize: '0.68rem', color: '#94a3b8' }}>آخر أسبوعين</div>
              <div
                style={{
                  fontSize: '0.9rem',
                  fontWeight: 600,
                  color: data.recentVisitsPerWeek <= 1 ? '#f87171' : '#f8fafc',
                }}
              >
                {data.recentVisitsPerWeek} <span style={{ fontSize: '0.65rem', fontWeight: 400 }}>أيام/أسبوع</span>
              </div>
            </div>
          </div>

          <p
            style={{
              fontSize: '0.74rem',
              lineHeight: 1.45,
              color: '#cbd5e1',
              margin: '0 0 0.6rem 0',
            }}
          >
            {data.rationale}
          </p>

          {data.recommendedAction && (
            <div
              style={{
                fontSize: '0.72rem',
                color: '#38bdf8',
                background: 'rgba(56, 189, 248, 0.08)',
                padding: '0.45rem 0.6rem',
                borderRadius: '6px',
                border: '1px solid rgba(56, 189, 248, 0.15)',
                display: 'flex',
                alignItems: 'center',
                gap: '0.4rem',
              }}
            >
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="12" cy="12" r="10" />
                <line x1="12" y1="16" x2="12" y2="12" />
                <line x1="12" y1="8" x2="12.01" y2="8" />
              </svg>
              <span>{data.recommendedAction}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
