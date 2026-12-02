import { useEffect, useState } from 'react';
import * as aiApi from '../../api/ai.js';

const hourLabel = (h) => `${String(h).padStart(2, '0')}:00`;

// When members actually walk in (granted check-ins, last 60 days): peak and quiet hours for
// staffing and class timing. Hidden until there is enough history to say anything.
export default function GymPeakHoursPanel() {
  const [data, setData] = useState(null);

  useEffect(() => {
    if (!aiApi.evaluateGymPeakHours.isAvailable()) return undefined;
    let alive = true;
    Promise.resolve(aiApi.evaluateGymPeakHours({ lookbackDays: 60 }))
      .then((res) => { if (alive) setData(res); })
      .catch(() => {});
    return () => { alive = false; };
  }, []);

  if (!data || !data.isReliable) return null;
  const hours = Object.values(data.hourlyDistribution).sort((a, b) => a.hour - b.hour);
  const peak = Math.max(1, ...hours.map((h) => h.count));

  return (
    <section className="rep-card rep-panel" aria-label="أوقات الذروة في الجيم">
      <header className="rep-panel__head">
        <div>
          <h2 className="rep-panel__title">أوقات الذروة</h2>
          <p className="rep-panel__sub">{data.peakSummary} · من <bdi>{data.totalCheckins}</bdi> دخول آخر <bdi>{data.lookbackDays}</bdi> يوم</p>
        </div>
      </header>
      <ul className="gmr-pkg-list">
        {hours.map((h) => (
          <li key={h.hour} className="gmr-pkg">
            <span className="gmr-pkg__head">
              <b>{hourLabel(h.hour)}</b>
              <span className="gmr-pkg__meta">
                <bdi>{h.count}</bdi> دخول · <bdi>{h.percentOfTotal}%</bdi>
                {h.category === 'PEAK' ? ' · ذروة' : h.category === 'QUIET' ? ' · هادئ' : ''}
              </span>
            </span>
            <span className="gmr-pkg__bar"><i style={{ inlineSize: `${Math.round((h.count / peak) * 100)}%` }} /></span>
          </li>
        ))}
      </ul>
    </section>
  );
}
