import { useEffect, useState } from 'react';
import '../../styles/macosIntelligenceWidgets.css';
import * as aiApi from '../../api/ai.js';

// Minimalist SVG chart/trend icon
function ChartTrendingSvg({ size = 18, className = '' }) {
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
      className={className}
      aria-hidden="true"
    >
      <polyline points="22 7 13.5 15.5 8.5 10.5 2 17" />
      <polyline points="16 7 22 7 22 13" />
    </svg>
  );
}

function ShieldCheckSvg({ size = 16, className = '' }) {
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
      className={className}
      aria-hidden="true"
    >
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
      <path d="M9 12l2 2 4-4" />
    </svg>
  );
}

function AlertCircleSvg({ size = 16, className = '' }) {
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
      className={className}
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="10" />
      <line x1="12" y1="8" x2="12" y2="12" />
      <line x1="12" y1="16" x2="12.01" y2="16" />
    </svg>
  );
}

export default function CashFlowRunwayCard() {
  const [forecast, setForecast] = useState(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let isCancelled = false;

    async function fetchRunway() {
      try {
        if (aiApi.predictCashRunway.isAvailable()) {
          const res = await aiApi.predictCashRunway({
            lookbackDays: 30,
            projectionDays: 60,
          });
          if (!isCancelled && res?.isReliable) {
            setForecast(res);
          }
        }
      } catch (err) {
        console.debug('[CashFlowRunwayCard] Error fetching runway:', err);
      } finally {
        if (!isCancelled) setIsLoading(false);
      }
    }

    fetchRunway();
    return () => {
      isCancelled = true;
    };
  }, []);

  if (isLoading || !forecast) {
    return null;
  }

  const isHealthy = forecast.status === 'HEALTHY';
  const isCritical = forecast.status === 'CRITICAL' || forecast.status === 'DEFICIT_NOW';
  const pillClass = isHealthy ? 'healthy' : isCritical ? 'critical' : 'warning';

  const pillText = isHealthy
    ? 'مستقرة • أمان مالي 60+ يوماً'
    : forecast.runwayDays
    ? `عجز سيولة متوقع بعد ${forecast.runwayDays} يوماً`
    : 'تنبيه سيولة غير مستقرة';

  return (
    <div className="macos-runway-card" role="region" aria-label="مدرج الأمان والسيولة النقدية">
      <div className="macos-runway-head">
        <div className="macos-runway-title-box">
          <ChartTrendingSvg size={18} className="macos-chart-icon" />
          <h3>مدرج الأمان والسيولة النقدية المتوقعة</h3>
        </div>

        <div className={`macos-status-pill ${pillClass}`}>
          {isHealthy ? <ShieldCheckSvg size={14} /> : <AlertCircleSvg size={14} />}
          <span>{pillText}</span>
        </div>
      </div>

      <div className="macos-runway-grid">
        <div className="macos-runway-stat">
          <span className="macos-runway-stat-label">السيولة الحالية المتاحة</span>
          <span className="macos-runway-stat-value">
            {Number(forecast.currentLiquidCash || 0).toLocaleString()} ج.م
          </span>
          <span className="macos-runway-stat-sub">في الدرج والحسابات</span>
        </div>

        <div className="macos-runway-stat">
          <span className="macos-runway-stat-label">صافي التدفق اليومي</span>
          <span className="macos-runway-stat-value" style={{ color: forecast.netDailyFlow >= 0 ? '#34d399' : '#f87171' }}>
            {forecast.netDailyFlow >= 0 ? '+' : ''}
            {Number(forecast.netDailyFlow || 0).toLocaleString()} ج.م/يوم
          </span>
          <span className="macos-runway-stat-sub">متوسط مبيعات ناقص المصاريف</span>
        </div>

        <div className="macos-runway-stat">
          <span className="macos-runway-stat-label">التزامات الموردين القادمة</span>
          <span className="macos-runway-stat-value">
            {Number(forecast.duePayablesTotal || 0).toLocaleString()} ج.م
          </span>
          <span className="macos-runway-stat-sub">فواتير شراء آجلة</span>
        </div>
      </div>

      <div className="macos-runway-message">
        {forecast.message}
      </div>
    </div>
  );
}
