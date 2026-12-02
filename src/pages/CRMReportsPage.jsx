import { useCallback, useEffect, useState } from 'react';
import * as crmApi from '../api/crm.js';
import CRMHeader from '../components/crm/CRMHeader.jsx';
import {
  ArrowUpIcon, BriefcaseIcon, ChartIcon, DownloadIcon, PercentIcon, PrinterIcon, TrendUpIcon, UserPlusIcon,
} from '../components/icons/PosIcons.jsx';
import { money, num } from '../components/crm/crmFormat.js';
import '../styles/crm-overview.css';
import '../styles/crm-reports.css';

const pad = (n) => String(n).padStart(2, '0');
const key = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const addDays = (date, days) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);

/** The dates a preset button stands for; the main process validates whatever is sent. */
export function presetRange(preset, today = new Date()) {
  if (preset === 'week') return { from: key(addDays(today, -6)), to: key(today) };
  if (preset === 'quarter') return { from: key(new Date(today.getFullYear(), today.getMonth() - 2, 1)), to: key(new Date(today.getFullYear(), today.getMonth() + 1, 0)) };
  if (preset === 'year') return { from: key(new Date(today.getFullYear(), 0, 1)), to: key(new Date(today.getFullYear(), 11, 31)) };
  return { from: key(new Date(today.getFullYear(), today.getMonth(), 1)), to: key(new Date(today.getFullYear(), today.getMonth() + 1, 0)) };
}

const PRESETS = [['week', 'آخر ٧ أيام'], ['month', 'الشهر'], ['quarter', '٣ شهور'], ['year', 'السنة'], ['custom', 'مخصص']];
const FUNNEL = {
  leads: ['عملاء محتملون', 'var(--color-text-disabled)'],
  contacted: ['تم التواصل', 'var(--color-text-muted)'],
  qualified: ['مؤهَّل', 'var(--color-info)'],
  deals: ['صفقات', 'var(--color-primary)'],
  won: ['صفقات رابحة', 'var(--color-success)'],
};

function Delta({ change, unit }) {
  if (change == null) return null;
  const up = change >= 0;
  return (
    <span className={`crm-rp-delta crm-rp-delta--${up ? 'up' : 'down'}`}>
      <ArrowUpIcon size={13} />
      {num(Math.abs(change))}{unit} <small>عن الفترة السابقة</small>
    </span>
  );
}

function Meter({ label, value, caption, percent, color }) {
  return (
    <div className="crm-rp-meter">
      <div className="crm-rp-meterhead"><span>{label}</span><b>{value}</b></div>
      <div className="crm-rp-meterbar"><i style={{ width: `${percent}%`, '--meter-color': color }} /></div>
      <small>{caption}</small>
    </div>
  );
}

function CRMReportsPage() {
  const [preset, setPreset] = useState('month');
  const [range, setRange] = useState(() => presetRange('month'));
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setReport(await crmApi.getCRMReports(range.from, range.to));
    } catch (loadError) {
      console.error('Failed to load CRM reports:', loadError);
      setError(loadError.message || 'تعذر تحميل تقارير CRM');
    } finally {
      setLoading(false);
    }
  }, [range]);

  useEffect(() => { load(); }, [load]);

  const choose = (next) => {
    setPreset(next);
    if (next !== 'custom') setRange(presetRange(next));
  };

  const output = async (action, done) => {
    setError('');
    setMessage('');
    try {
      const result = await action(range.from, range.to);
      if (!result?.canceled && done) setMessage(done);
    } catch (err) {
      setError(err.message || 'تعذر تنفيذ العملية');
    }
  };

  const kpi = report?.kpis;
  const show = (value) => (loading && !report ? '—' : value);
  const cards = report && [
    { label: 'عملاء محتملون جدد', Icon: UserPlusIcon, value: num(kpi.leadsNew.value), delta: <Delta change={kpi.leadsNew.change} unit="٪" /> },
    { label: 'تحويل العملاء المحتملين', Icon: PercentIcon, value: `${num(kpi.leadConversion.value)}٪`, delta: <Delta change={kpi.leadConversion.change} unit=" نقطة" /> },
    { label: 'الصفقات المفتوحة', Icon: BriefcaseIcon, value: num(report.forecast.openDeals), hint: `${money(report.forecast.openValue)} قيمة متوقعة` },
    { label: 'التوقع المرجّح', Icon: TrendUpIcon, value: money(report.forecast.weightedValue), hint: `المتوقع إغلاقه في الفترة: ${money(report.forecast.closing.weightedValue)} (${num(report.forecast.closing.deals)} صفقة)` },
    { label: 'معدل نجاح الإغلاق', Icon: ChartIcon, value: `${num(kpi.winRate.value)}٪`, delta: <Delta change={kpi.winRate.change} unit=" نقطة" /> },
  ];
  const topFunnel = Math.max(...(report?.funnel || []).map((step) => step.count), 1);
  const topMonth = Math.max(...(report?.monthly || []).flatMap((m) => [m.current, m.previous]), 1);
  const topSource = Math.max(...(report?.sources || []).map((s) => s.wonValue), 1);
  const topLoss = Math.max(...(report?.lossReasons || []).map((l) => l.count), 1);
  const monthName = (value) => new Date(`${value}-01T00:00:00`).toLocaleDateString('ar-EG', { month: 'long' });
  const sources = (report?.sources || []).filter((s) => s.wonValue > 0).slice(0, 7);

  return (
    <main className="crm-ds crm-reports">
      <CRMHeader icon={ChartIcon} title="تقارير وتحليلات العملاء" subtitle="من أين بييجي العملاء، وفين بنخسر، ومين بيقفل أكتر — بالفترة اللي تختارها.">
        <button type="button" className="crm-ov-btn" onClick={() => output(crmApi.exportCRMReport, 'تم تصدير التقرير.')} disabled={!report}>
          <DownloadIcon size={18} /> تصدير Excel
        </button>
        <button type="button" className="crm-ov-btn crm-ov-btn--primary" onClick={() => output(crmApi.printCRMReport)} disabled={!report}>
          <PrinterIcon size={18} /> طباعة / PDF
        </button>
      </CRMHeader>

      <div className="crm-ov-card crm-rp-bar">
        <div className="crm-rp-seg" role="group" aria-label="الفترة">
          {PRESETS.map(([id, label]) => (
            <button key={id} type="button" aria-pressed={preset === id} onClick={() => choose(id)}>{label}</button>
          ))}
        </div>
        <div className="crm-rp-dates">
          <label>من <input type="date" aria-label="من تاريخ" value={range.from} onChange={(e) => { setPreset('custom'); setRange({ ...range, from: e.target.value }); }} /></label>
          <label>إلى <input type="date" aria-label="إلى تاريخ" value={range.to} onChange={(e) => { setPreset('custom'); setRange({ ...range, to: e.target.value }); }} /></label>
          {report?.previousPeriod && <span className="crm-rp-vs">{`مقارنة بـ ${report.previousPeriod.from} → ${report.previousPeriod.to}`}</span>}
        </div>
      </div>

      {error && (
        <div className="crm-reports-error" role="alert">
          <span>{error}</span>
          <button type="button" className="crm-ov-btn crm-ov-btn--sm" onClick={load} disabled={loading}>إعادة المحاولة</button>
        </div>
      )}
      {message && <div className="crm-success-banner" role="status">{message}</div>}

      <section className="crm-ov-kpis crm-reports-kpis" aria-label="المؤشرات الرئيسية">
        {(cards || Array.from({ length: 5 }, (_, i) => ({ label: `…${i}`, Icon: ChartIcon }))).map(({ label, Icon, value, hint, delta }) => (
          <article key={label} className="crm-ov-card crm-ov-kpi">
            <span className="crm-ov-kpi-label"><span className="crm-ov-chip"><Icon size={18} /></span>{report ? label : ''}</span>
            <strong className="crm-ov-kpi-value crm-reports-kpi-value">{show(value)}</strong>
            {delta || <span className="crm-ov-hint">{show(hint)}</span>}
          </article>
        ))}
      </section>

      {report && (
        <>
          <section className="crm-rp-split">
            <article className="crm-ov-card crm-rp-card">
              <header><h2>قمع المبيعات</h2><span>من عميل محتمل إلى صفقة رابحة</span></header>
              {report.funnel.map((step) => (
                <div key={step.key} className="crm-rp-step">
                  <span>{FUNNEL[step.key][0]}</span>
                  <div className="crm-rp-steptrack">
                    <div className="crm-rp-stepfill" style={{ width: `${(step.count / topFunnel) * 100}%`, '--step-color': FUNNEL[step.key][1] }}>{num(step.count)}</div>
                  </div>
                  <span className="crm-rp-steprate">{step.rate == null ? '' : `${num(step.rate)}٪`}</span>
                </div>
              ))}
              <p className="crm-rp-note">النسبة على اليمين = اللي كمّل للمرحلة دي من اللي قبلها.</p>
            </article>

            <article className="crm-ov-card crm-rp-card">
              <header>
                <h2>قيمة الصفقات الرابحة شهريًا</h2>
                <span className="crm-rp-legend"><span><i style={{ background: 'var(--color-primary)' }} />الحالي</span><span><i style={{ background: 'color-mix(in srgb, var(--color-primary) 35%, var(--color-surface))' }} />السنة السابقة</span></span>
              </header>
              <div className="crm-rp-chart" role="img" aria-label="قيمة الصفقات الرابحة لكل شهر">
                {report.monthly.map((m) => (
                  <div key={m.month} className="crm-rp-month" title={`${monthName(m.month)}: ${money(m.current)}`}>
                    <div className="crm-rp-bar-now" style={{ height: `${(m.current / topMonth) * 100}%` }} />
                    <div className="crm-rp-bar-prev" style={{ height: `${(m.previous / topMonth) * 100}%` }} />
                  </div>
                ))}
              </div>
              <div className="crm-rp-months">{report.monthly.map((m) => <span key={m.month}>{monthName(m.month)}</span>)}</div>
            </article>
          </section>

          <section className="crm-rp-three">
            <article className="crm-ov-card crm-rp-card">
              <header><h2>أربح مصدر للعملاء</h2>{report.bestSource && <span>الأفضل: <b>{report.bestSource}</b></span>}</header>
              {sources.length === 0 && <p className="crm-report-empty">مفيش صفقات رابحة مرتبطة بمصدر في الفترة دي.</p>}
              {sources.map((s) => (
                <Meter key={s.source} label={s.source} value={money(s.wonValue)} percent={(s.wonValue / topSource) * 100} caption={`تحويل ${num(s.conversionRate)}٪ · ${num(s.wonDeals)} صفقة`} />
              ))}
            </article>

            <article className="crm-ov-card crm-rp-card">
              <header><h2>أسباب خسارة الصفقات</h2><span>القيمة الضايعة {money(report.lostValue)}</span></header>
              {report.lossReasons.length === 0 && <p className="crm-report-empty">مفيش صفقات خاسرة في الفترة دي.</p>}
              {report.lossReasons.slice(0, 7).map((l) => (
                <Meter key={l.reason} label={l.reason} value={num(l.count)} percent={(l.count / topLoss) * 100} color="var(--color-danger)" caption={money(l.value)} />
              ))}
            </article>

            <article className="crm-ov-card crm-rp-card">
              <header><h2>أداء فريق المبيعات</h2></header>
              <div className="crm-rp-team crm-rp-team--head"><span>المسؤول</span><span>صفقات</span><span>نسبة الفوز</span><span>قيمة الرابحة</span></div>
              {report.owners.length === 0 && <p className="crm-report-empty">مفيش صفقات في الفترة دي.</p>}
              {report.owners.slice(0, 7).map((o) => (
                <div key={o.name} className="crm-rp-team">
                  <span>{o.name}</span>
                  <span className="crm-rp-num">{num(o.deals)}</span>
                  <span className={o.winRate >= 50 ? 'crm-rp-rate-good' : 'crm-rp-rate-low'}>{num(o.winRate)}٪</span>
                  <b>{money(o.wonValue)}</b>
                </div>
              ))}
            </article>
          </section>
        </>
      )}
    </main>
  );
}

export default CRMReportsPage;
