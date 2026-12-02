import { useEffect, useState } from 'react';
import * as aiApi from '../../api/ai.js';

const LEVELS = {
  HIGH: { label: 'مرتفع', color: '#B91C1C', bg: '#FEE2E2' },
  MEDIUM: { label: 'متوسط', color: '#B45309', bg: '#FEF3C7' },
  LOW: { label: 'منخفض', color: '#166534', bg: '#DCFCE7' },
};

// Risk read of one shift (no-sale drawer opens, returns, big discounts, cash difference).
// Optional: with no bridge, a failed call or too little data it renders nothing instead of a wrong score.
export default function ShiftRiskPanel({ shiftId }) {
  const [risk, setRisk] = useState(null);

  useEffect(() => {
    setRisk(null);
    if (!shiftId || !aiApi.evaluateShiftTheftRisk.isAvailable()) return undefined;
    let alive = true;
    Promise.resolve(aiApi.evaluateShiftTheftRisk({ shiftId }))
      .then((res) => { if (alive) setRisk(res); })
      .catch(() => {});
    return () => { alive = false; };
  }, [shiftId]);

  if (!risk || !risk.isReliable) return null;
  const level = LEVELS[risk.riskLevel] || LEVELS.LOW;

  return (
    <section aria-label="تحليل مخاطر الوردية" style={{ margin: '0 20px 12px', padding: '12px 14px', borderRadius: '14px', background: level.bg, color: level.color }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 800 }}>
        <span>مؤشر خطر الوردية: {level.label}</span>
        <bdi>{risk.riskScore}/100</bdi>
      </div>
      {risk.alerts?.length > 0 ? (
        <ul style={{ margin: '8px 0 0', paddingInlineStart: '18px', fontSize: '13px' }}>
          {risk.alerts.map((alert) => (
            <li key={alert.type}><b>{alert.title}</b>: {alert.description}</li>
          ))}
        </ul>
      ) : (
        <p style={{ margin: '6px 0 0', fontSize: '13px' }}>مفيش مؤشرات مريبة في الوردية دي.</p>
      )}
    </section>
  );
}
