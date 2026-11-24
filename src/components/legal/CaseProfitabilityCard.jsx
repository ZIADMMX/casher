import React, { useState, useEffect } from 'react';
import * as aiApi from '../../api/ai';
import '../../styles/macosIntelligenceWidgets.css';

/**
 * CaseProfitabilityCard
 * ---------------------
 * Displays the Case Profitability Index:
 * Compares agreed contract amount against actual lawyer hours logged,
 * session attendance costs, and firm litigation expenses.
 */
export default function CaseProfitabilityCard({
  caseId,
  initialData = null,
  compact = false,
}) {
  const [data, setData] = useState(initialData);
  const [loading, setLoading] = useState(!initialData && !!caseId);

  useEffect(() => {
    let isMounted = true;
    if (initialData) {
      setData(initialData);
      setLoading(false);
      return;
    }
    if (!caseId) return;

    setLoading(true);
    aiApi
      .evaluateLegalCaseProfitability({ caseId })
      .then((res) => {
        if (isMounted && res) {
          setData(res);
        }
      })
      .catch((err) => {
        console.warn('[CaseProfitabilityCard] Error evaluating case profitability:', err);
      })
      .finally(() => {
        if (isMounted) setLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [caseId, initialData]);

  if (loading || !data || !data.isReliable || data.profitabilityStatus === 'NO_DATA') {
    return null;
  }

  const getStatusClass = (status) => {
    switch (status) {
      case 'HIGHLY_PROFITABLE':
        return 'highly-profitable';
      case 'LOSS_MAKING':
        return 'loss-making';
      case 'AT_RISK':
        return 'at-risk';
      default:
        return 'healthy';
    }
  };

  const getStatusLabel = (status) => {
    switch (status) {
      case 'HIGHLY_PROFITABLE':
        return 'ربحية ممتازة';
      case 'LOSS_MAKING':
        return 'قضية خاسرة';
      case 'AT_RISK':
        return 'هامش حرج';
      default:
        return 'أداء متوازن';
    }
  };

  const statusClass = getStatusClass(data.profitabilityStatus);
  const statusLabel = getStatusLabel(data.profitabilityStatus);

  if (compact) {
    return (
      <span
        className={`macos-profitability-badge ${statusClass}`}
        title={`هامش الربح: ${data.profitMarginPercent}% | صافي الربح: ${data.netProfit?.toLocaleString()} ج.م`}
      >
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
          <line x1="12" y1="1" x2="12" y2="23" />
          <path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />
        </svg>
        <span>{statusLabel} ({data.profitMarginPercent}%)</span>
      </span>
    );
  }

  return (
    <div
      style={{
        padding: '0.85rem 1rem',
        background: 'rgba(30, 41, 59, 0.65)',
        backdropFilter: 'blur(16px)',
        WebkitBackdropFilter: 'blur(16px)',
        border: '1px solid rgba(255, 255, 255, 0.08)',
        borderRadius: '12px',
        margin: '0.5rem 0',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.6rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <div
            style={{
              width: '26px',
              height: '26px',
              borderRadius: '7px',
              background: data.profitMarginPercent >= 0 ? 'rgba(16, 185, 129, 0.12)' : 'rgba(239, 68, 68, 0.12)',
              color: data.profitMarginPercent >= 0 ? '#34d399' : '#f87171',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
              <line x1="12" y1="1" x2="12" y2="23" />
              <path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />
            </svg>
          </div>
          <span style={{ fontSize: '0.82rem', fontWeight: 600, color: '#f1f5f9' }}>
            مؤشر ربحية القضية
          </span>
        </div>
        <span className={`macos-profitability-badge ${statusClass}`}>
          {statusLabel} ({data.profitMarginPercent}%)
        </span>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(3, 1fr)',
          gap: '0.5rem',
          marginBottom: '0.6rem',
        }}
      >
        <div
          style={{
            padding: '0.5rem',
            background: 'rgba(255,255,255,0.02)',
            borderRadius: '8px',
            border: '1px solid rgba(255,255,255,0.04)',
          }}
        >
          <div style={{ fontSize: '0.68rem', color: '#94a3b8' }}>أتعاب العقد</div>
          <div style={{ fontSize: '0.95rem', fontWeight: 600, color: '#f8fafc' }}>
            {data.effectiveRevenue?.toLocaleString()} <span style={{ fontSize: '0.65rem' }}>ج.م</span>
          </div>
        </div>

        <div
          style={{
            padding: '0.5rem',
            background: 'rgba(255,255,255,0.02)',
            borderRadius: '8px',
            border: '1px solid rgba(255,255,255,0.04)',
          }}
        >
          <div style={{ fontSize: '0.68rem', color: '#94a3b8' }}>التكلفة الفعلية</div>
          <div style={{ fontSize: '0.95rem', fontWeight: 600, color: data.netProfit < 0 ? '#f87171' : '#f8fafc' }}>
            {data.totalCost?.toLocaleString()} <span style={{ fontSize: '0.65rem' }}>ج.م</span>
          </div>
          <div style={{ fontSize: '0.64rem', color: '#64748b' }}>
            ({data.totalHours} ساعة + {data.attendedSessions} جلسات)
          </div>
        </div>

        <div
          style={{
            padding: '0.5rem',
            background: 'rgba(255,255,255,0.02)',
            borderRadius: '8px',
            border: '1px solid rgba(255,255,255,0.04)',
          }}
        >
          <div style={{ fontSize: '0.68rem', color: '#94a3b8' }}>صافي الربح</div>
          <div
            style={{
              fontSize: '0.95rem',
              fontWeight: 600,
              color: data.netProfit >= 0 ? '#34d399' : '#f87171',
            }}
          >
            {data.netProfit?.toLocaleString()} <span style={{ fontSize: '0.65rem' }}>ج.م</span>
          </div>
        </div>
      </div>

      <p style={{ fontSize: '0.74rem', color: '#cbd5e1', lineHeight: 1.45, margin: 0 }}>
        {data.diagnosis}
      </p>
    </div>
  );
}
