import { useEffect, useMemo, useRef, useState } from 'react';
import { exportDentalReport, getDentalClinicReport, getDentalReportVisits } from '../../api/dental.js';
import Ico from './DentalIcons.jsx';

/**
 * تقارير العيادة: كل رقم من الداتا بيز. الفترة والطبيب بيغيّروا كل الشاشة، والتصدير بيطلّع ملف Excel/PDF فعلي.
 */

const PERIODS = [['today', 'النهارده'], ['week', 'الأسبوع'], ['month', 'الشهر'], ['custom', 'مخصص']];
const COLORS = ['#EA580C', '#EDA56B', '#C9992E', '#D9B56B'];
const SERIES = [['plans', 'خطط متجدولتش', '#EA580C'], ['missed', 'غياب', '#C9992E'], ['dues', 'مستحقات', '#B8793E']];
const STATUS = { booked: ['محجوز', 'upcoming'], confirmed: ['وصل', 'waiting'], completed: ['خلّص', 'done'], converted: ['خلّص', 'done'], no_show: ['غاب', 'noshow'] };
const STATUS_FILTERS = [['all', 'الكل'], ['completed', 'خلّصوا'], ['booked', 'محجوزين'], ['no_show', 'غابوا']];
const PAGE = 12;

const pad = (n) => String(n).padStart(2, '0');
const isoDay = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const num = (n) => Math.round(n || 0).toLocaleString('en-US');
const money = (n) => `${num(n)} ج.م`;

function rangeFor(period, custom) {
  const today = new Date();
  if (period === 'today') return { from: isoDay(today), to: isoDay(addDays(today, 1)) };
  if (period === 'week') return { from: isoDay(addDays(today, -6)), to: isoDay(addDays(today, 1)) };
  if (period === 'custom' && custom.from && custom.to && custom.to >= custom.from) {
    return { from: custom.from, to: isoDay(addDays(new Date(`${custom.to}T00:00:00`), 1)) };
  }
  return { from: isoDay(addDays(today, -29)), to: isoDay(addDays(today, 1)) };
}

function Sparkline({ data, color, days }) {
  const pts = data.length > 1 ? data : [0, ...data, 0];
  const max = Math.max(...pts, 1);
  const w = 320; const h = 56;
  const xy = pts.map((v, i) => [(i / (pts.length - 1)) * w, h - 4 - (v / max) * (h - 12)]);
  const line = xy.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" width="100%" height="56" aria-hidden="true">
      <path d={`${line} L${w} ${h} L0 ${h} Z`} fill={color} opacity="0.14" />
      <path d={line} fill="none" stroke={color} strokeWidth="2" vectorEffect="non-scaling-stroke" />
      {days && xy.map(([x, y], i) => <circle key={i} cx={x} cy={y} r="7" fill="transparent"><title>{`${days[i] || ''}: ${num(pts[i])}`}</title></circle>)}
    </svg>
  );
}

function Delta({ value, unit, lowerIsBetter }) {
  if (value === null || value === undefined) return <span className="dental-rp-delta">مفيش فترة سابقة للمقارنة</span>;
  const up = value >= 0;
  const good = lowerIsBetter ? !up : up;
  return (
    <span className={`dental-rp-delta ${good ? 'is-good' : 'is-bad'}`}>
      <b>{Math.abs(value).toFixed(1)}{unit}</b>
      <Ico n="chevronDown" size={12} strokeWidth={2.6} className={up ? 'is-flipped' : ''} />
      <span className="dental-pt-muted">عن الفترة اللي فاتت</span>
    </span>
  );
}

function TrendChart({ trend }) {
  const w = 1000; const h = 260; const px = 30;
  const max = Math.max(1, ...trend.flatMap((t) => SERIES.map(([k]) => t[k])));
  const x = (i) => px + (i / Math.max(trend.length - 1, 1)) * (w - px * 2);
  const y = (v) => h - px - (v / max) * (h - px * 2);
  return (
    <svg viewBox={`0 0 ${w} ${h + 24}`} width="100%" role="img" aria-label="اتجاه فلوس بتضيع على 6 شهور">
      {[0, 0.5, 1].map((g) => <line key={g} x1={px} x2={w - px} y1={y(max * g)} y2={y(max * g)} stroke="#F0DCCB" strokeDasharray="4 6" />)}
      {SERIES.map(([k, label, color]) => {
        const d = trend.map((t, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(t[k]).toFixed(1)}`).join(' ');
        return (
          <g key={k}>
            <path d={`${d} L${x(trend.length - 1)} ${h - px} L${x(0)} ${h - px} Z`} fill={color} opacity="0.1" />
            <path d={d} fill="none" stroke={color} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
            {trend.map((t, i) => <circle key={i} cx={x(i)} cy={y(t[k])} r="9" fill={color} fillOpacity="0" stroke="none"><title>{`${label} · ${t.month}: ${money(t[k])}`}</title></circle>)}
          </g>
        );
      })}
      {trend.map((t, i) => <text key={t.month + i} x={x(i)} y={h + 14} textAnchor="middle" fontSize="13" fill="#8E7767">{t.month}</text>)}
    </svg>
  );
}

export default function DentalReportsView() {
  const [period, setPeriod] = useState('month');
  const [custom, setCustom] = useState({ from: '', to: '' });
  const [role, setRole] = useState('manager'); // manager = كل العيادة، doctor = طبيب واحد
  const [doctor, setDoctor] = useState('');
  const [report, setReport] = useState(null);
  const [visits, setVisits] = useState([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [exporting, setExporting] = useState('');
  const [menu, setMenu] = useState(false);
  const [filter, setFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [shown, setShown] = useState(PAGE);
  const doctors = useRef([]);
  const range = useMemo(() => rangeFor(period, custom), [period, custom]);
  const who = role === 'doctor' ? doctor : '';

  useEffect(() => {
    let alive = true;
    const args = { ...range, doctor: who };
    Promise.all([getDentalClinicReport(args), getDentalReportVisits(args)])
      .then(([r, v]) => {
        if (!alive) return;
        doctors.current = r.doctors || doctors.current;
        setReport(r); setVisits(v || []); setError('');
        if (role === 'doctor' && !doctor && r.doctors?.length) setDoctor(r.doctors[0]);
      })
      .catch((e) => alive && setError(e?.message || 'تعذر تحميل التقرير'));
    return () => { alive = false; };
  }, [range, who, role, doctor]);

  useEffect(() => { setShown(PAGE); }, [range, who, filter, query]);

  const doExport = async (format) => {
    setMenu(false); setNotice(''); setExporting(format);
    try {
      const res = await exportDentalReport({ ...range, doctor: who, format });
      if (!res?.canceled) setNotice(`اتحفظ ملف ${format === 'pdf' ? 'PDF' : 'Excel'} (${res.rows} زيارة) في: ${res.path}`);
    } catch (e) {
      setError(e?.message || 'تعذر التصدير');
    } finally {
      setExporting('');
    }
  };

  const t = report?.current.totals;
  const days = report?.current.days;
  const isDoctor = Boolean(who);
  const kpis = report ? [
    { label: 'الإيراد المحصّل', icon: 'cash', value: money(t.revenue), series: report.current.revenue, color: '#EA580C', delta: <Delta value={report.deltas.revenue} unit="%" /> },
    { label: 'عدد الزيارات', icon: 'clock', value: num(t.visits), series: report.current.visits, color: '#EDA56B', delta: <Delta value={report.deltas.visits} unit="%" /> },
    { label: 'نسبة الغياب', icon: 'calendar', value: `${t.noShowRate.toFixed(1)}%`, series: report.current.noShows, color: '#B8793E', delta: <Delta value={report.deltas.noShowRate} unit="%" lowerIsBetter /> },
    isDoctor
      ? { label: 'متوسط سعر الزيارة', icon: 'chart', value: money(t.visits ? t.revenue / t.visits : 0), series: report.current.revenue, color: '#C9992E', delta: <span className="dental-rp-delta dental-pt-muted">محسوب من أسعار الزيارات</span> }
      : { label: 'صافي الربح', icon: 'chart', value: money(t.profit), series: report.current.revenue.map((v, i) => v - report.current.expenses[i]), color: '#C9992E', delta: <Delta value={report.deltas.profit} unit="%" /> },
  ] : [];
  const maxDoctor = Math.max(1, ...(report?.byDoctor || []).map((d) => d.amount));
  const maxProc = Math.max(1, ...(report?.procedures || []).map((d) => d.amount));

  const rows = visits.filter((v) => (filter === 'all' || v.status === filter || (filter === 'completed' && v.status === 'converted'))
    && (!query.trim() || v.patient.includes(query.trim()) || v.service.includes(query.trim())));
  const rowsTotal = rows.reduce((n, v) => n + (v.status === 'completed' || v.status === 'converted' ? v.price : 0), 0);

  return (
    <div className="dental-container" dir="rtl">
      <header className="dental-rp-head">
        <h1 className="dental-header-title">التقارير</h1>
        <div className="dental-rp-tools">
          <div className="dental-segmented-control" role="tablist" aria-label="الفترة">
            {PERIODS.map(([key, label]) => (
              <button key={key} type="button" role="tab" aria-selected={period === key} className={`dental-segment-btn ${period === key ? 'is-active' : ''}`} onClick={() => setPeriod(key)}>{label}</button>
            ))}
          </div>
          <div className="dental-segmented-control" role="tablist" aria-label="العرض">
            <button type="button" role="tab" aria-selected={role === 'manager'} className={`dental-segment-btn ${role === 'manager' ? 'is-active' : ''}`} onClick={() => setRole('manager')}>مدير</button>
            <button type="button" role="tab" aria-selected={role === 'doctor'} className={`dental-segment-btn ${role === 'doctor' ? 'is-active' : ''}`} onClick={() => { setRole('doctor'); if (!doctor && doctors.current[0]) setDoctor(doctors.current[0]); }}>طبيب</button>
          </div>
          {role === 'doctor' && (
            <select className="dental-search-input dental-rp-select" value={doctor} onChange={(e) => setDoctor(e.target.value)} aria-label="الطبيب">
              {(report?.doctors || doctors.current).map((d) => <option key={d} value={d}>{d}</option>)}
            </select>
          )}
          {period === 'custom' && (
            <>
              <input type="date" className="dental-search-input dental-rp-date" value={custom.from} onChange={(e) => setCustom({ ...custom, from: e.target.value })} aria-label="من" />
              <input type="date" className="dental-search-input dental-rp-date" value={custom.to} onChange={(e) => setCustom({ ...custom, to: e.target.value })} aria-label="إلى" />
            </>
          )}
          <div className="dental-rp-export">
            <button type="button" className="dental-btn-secondary" onClick={() => setMenu((v) => !v)} disabled={!report || Boolean(exporting)} aria-haspopup="menu" aria-expanded={menu}>
              <Ico n="download" size={16} /> {exporting ? 'جاري التصدير…' : 'تصدير Excel / PDF'}
            </button>
            {menu && (
              <>
                <div className="dental-leak-backdrop" onClick={() => setMenu(false)} />
                <div className="dental-rp-menu" role="menu">
                  <button type="button" role="menuitem" onClick={() => doExport('xlsx')}><Ico n="sheet" size={17} /> ملف Excel (.xlsx) <small>كل الشيتات والزيارات</small></button>
                  <button type="button" role="menuitem" onClick={() => doExport('pdf')}><Ico n="doc" size={17} /> ملف PDF <small>ملخص جاهز للطباعة</small></button>
                </div>
              </>
            )}
          </div>
        </div>
      </header>

      {error && <div className="dental-rp-alert is-error" role="alert"><Ico n="alert" size={17} /> {error}</div>}
      {notice && <div className="dental-rp-alert" role="status"><Ico n="check" size={17} strokeWidth={2.4} /> {notice}</div>}
      {!report && !error && <div className="dental-card dental-empty-note">جاري تحميل التقرير…</div>}

      {report && (
        <>
          <div className="dental-rp-kpis">
            {kpis.map((k) => (
              <div key={k.label} className="dental-card dental-rp-kpi">
                <div className="dental-rp-kpi-top"><span className="dental-rp-kpi-ico" style={{ color: k.color }}><Ico n={k.icon} size={18} /></span><span>{k.label}</span></div>
                <b>{k.value}</b>
                {k.delta}
                <Sparkline data={k.series} color={k.color} days={days} />
              </div>
            ))}
          </div>

          <div className="dental-rp-two">
            <section className="dental-card dental-rp-card">
              <h3>الإيراد حسب الطبيب</h3>
              <p className="dental-pt-muted">قيمة الزيارات المكتملة في الفترة · اضغط على عمود لعرض الطبيب لوحده</p>
              {report.byDoctor.length === 0 ? <p className="dental-empty-note">مفيش زيارات مكتملة في الفترة دي</p> : (
                <div className="dental-rp-bars">
                  {report.byDoctor.map((d, i) => (
                    <button type="button" key={d.name} className={`dental-rp-bar-col ${who === d.name ? 'is-picked' : ''}`} title={`${d.name}: ${money(d.amount)}`}
                      onClick={() => { setRole('doctor'); setDoctor(d.name); }}>
                      <span className="dental-pt-muted">{num(d.amount)}</span>
                      <div style={{ height: `${Math.max((d.amount / maxDoctor) * 180, 6)}px`, background: COLORS[i % 4] }} />
                      <span>{d.name}</span>
                    </button>
                  ))}
                </div>
              )}
            </section>

            <section className="dental-card dental-rp-card">
              <h3>أكثر الإجراءات تحصيلًا</h3>
              <p className="dental-pt-muted">ترتيب حسب الإيراد</p>
              {report.procedures.length === 0 ? <p className="dental-empty-note">مفيش إجراءات مسجلة في الفترة دي</p> : report.procedures.map((p, i) => (
                <div key={p.name} className="dental-rp-hbar" title={`${p.name}: ${money(p.amount)}`}>
                  <span>{p.name}</span>
                  <div><i style={{ width: `${Math.max((p.amount / maxProc) * 100, 4)}%`, background: COLORS[i % 4] }} /></div>
                  <b>{money(p.amount)}</b>
                </div>
              ))}
            </section>
          </div>

          {!isDoctor && (
            <section className="dental-card dental-rp-card">
              <div className="dental-rp-trend-head">
                <div>
                  <h3>فلوس بتضيع — الاتجاه</h3>
                  <p className="dental-pt-muted">آخر 6 شهور: مستحقات آخر الشهر، قيمة الغياب، والخطط اللي لسه متجدولتش</p>
                </div>
                <b className="dental-rp-leak-now">النهارده {money(report.leakNow)}</b>
              </div>
              <TrendChart trend={report.trend} />
              <div className="dental-rp-legend">
                {SERIES.map(([k, label, color]) => <span key={k}><i style={{ background: color }} />{label}</span>)}
              </div>
            </section>
          )}

          <section className="dental-card dental-rp-card">
            <div className="dental-rp-trend-head">
              <div>
                <h3>تفاصيل الزيارات</h3>
                <p className="dental-pt-muted">{num(rows.length)} زيارة · محصّل منها {money(rowsTotal)}</p>
              </div>
              <div className="dental-rp-filters">
                <input className="dental-search-input" placeholder="دور على مريض أو إجراء" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="بحث في الزيارات" />
                <div className="dental-segmented-control" role="tablist">
                  {STATUS_FILTERS.map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={filter === k} className={`dental-segment-btn ${filter === k ? 'is-active' : ''}`} onClick={() => setFilter(k)}>{l}</button>)}
                </div>
              </div>
            </div>
            {rows.length === 0 ? <p className="dental-empty-note">مفيش زيارات مطابقة في الفترة دي</p> : (
              <div className="dental-rp-table-wrap">
                <table className="dental-pt-table">
                  <thead><tr><th>التاريخ</th><th>المريض</th><th>الطبيب</th><th>الإجراء</th><th>السعر</th><th>الحالة</th></tr></thead>
                  <tbody>
                    {rows.slice(0, shown).map((v) => {
                      const [label, tone] = STATUS[v.status] || [v.status, 'upcoming'];
                      return (
                        <tr key={v.id} style={{ cursor: 'default' }}>
                          <td>{v.day}</td><td><b>{v.patient}</b></td><td>{v.doctor}</td><td>{v.service}</td><td>{money(v.price)}</td>
                          <td><span className={`dental-badge dental-badge-${tone}`}>{label}</span></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            {rows.length > shown && <button type="button" className="dental-btn-secondary dental-rp-more" onClick={() => setShown((n) => n + PAGE)}>عرض المزيد ({rows.length - shown})</button>}
          </section>
        </>
      )}
    </div>
  );
}
