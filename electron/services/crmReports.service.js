const repo = require('../repositories/crm/reports');

const MAX_DAYS = 400;
const DAY = 24 * 60 * 60 * 1000;
const FUNNEL_LABELS = { leads: 'عملاء محتملون', contacted: 'تم التواصل', qualified: 'مؤهَّل', deals: 'صفقات', won: 'صفقات رابحة' };

function parseDay(value, label) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value ?? ''));
  if (!match) throw new Error(`${label} غير صحيح`);
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  if (date.getFullYear() !== Number(match[1]) || date.getMonth() !== Number(match[2]) - 1 || date.getDate() !== Number(match[3])) {
    throw new Error(`${label} غير صحيح`);
  }
  return date;
}

/** No filters means all time; otherwise both ends are required, real dates, in order and not absurdly far apart. */
function periodOf(filters) {
  if (filters == null) return null;
  if (typeof filters !== 'object') throw new Error('فترة التقرير غير صحيحة');
  if (filters.from == null && filters.to == null) return null;
  const from = parseDay(filters.from, 'بداية الفترة');
  const to = parseDay(filters.to, 'نهاية الفترة');
  const days = Math.round((to - from) / DAY) + 1;
  if (days < 1 || days > MAX_DAYS) throw new Error('فترة التقرير غير صحيحة');
  return { from: filters.from, to: filters.to };
}

function getReport(filters) {
  return repo.getCrmReport(periodOf(filters));
}

/** The report as flat rows (section, item, figures) for one Excel or CSV sheet. */
function reportRows(report) {
  const rows = [];
  const add = (section, item, a = '', b = '', c = '') => rows.push({ 'القسم': section, 'البند': item, 'القيمة': a, 'تفاصيل': b, 'إضافي': c });
  add('الفترة', report.period ? `${report.period.from} → ${report.period.to}` : 'كل الفترات');
  add('مؤشرات', 'عملاء محتملون جدد', report.kpis.leadsNew.value);
  add('مؤشرات', 'تحويل العملاء المحتملين %', report.kpis.leadConversion.value);
  add('مؤشرات', 'معدل نجاح الإغلاق %', report.kpis.winRate.value);
  add('مؤشرات', 'التوقع المرجّح', report.forecast.weightedValue);
  report.funnel.forEach((step) => add('القمع', FUNNEL_LABELS[step.key], step.count, step.rate == null ? '' : `${step.rate}%`));
  report.sources.forEach((source) => add('المصادر', source.source, source.wonValue, `${source.leads} عميل محتمل`, `تحويل ${source.conversionRate}%`));
  report.lossReasons.forEach((loss) => add('أسباب الخسارة', loss.reason, loss.count, loss.value));
  report.owners.forEach((owner) => add('فريق المبيعات', owner.name, owner.wonValue, `${owner.deals} صفقة`, `فوز ${owner.winRate}%`));
  return rows;
}

const esc = (v) => String(v ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');
const money = (n) => (Number(n) || 0).toLocaleString('en-US', { maximumFractionDigits: 2 });

function buildReportHtml(report) {
  const table = (title, head, rows) => `<h3>${title}</h3><table><thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${
    rows.length ? rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('') : `<tr><td colspan="${head.length}">لا توجد بيانات</td></tr>`
  }</tbody></table>`;
  const period = report.period ? `${report.period.from} → ${report.period.to}` : 'كل الفترات';
  return `<!doctype html><html dir="rtl" lang="ar"><head><meta charset="UTF-8"><title>تقرير CRM</title><style>
    @page { size: A4; margin: 14mm; }
    body { font-family: Tahoma, sans-serif; color: #111; font-size: 12.5px; }
    h1 { margin: 0 0 4px; font-size: 20px; } h3 { margin: 16px 0 6px; font-size: 14px; }
    table { width: 100%; border-collapse: collapse; } th, td { border: 1px solid #bbb; padding: 5px 8px; text-align: right; } th { background: #f3f3f3; }
    .kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin: 10px 0; } .kpis div { border: 1px solid #bbb; padding: 8px; } .kpis b { display: block; font-size: 18px; }
  </style></head><body>
    <h1>تقرير CRM</h1><div>الفترة: ${esc(period)}</div>
    <div class="kpis">
      <div>عملاء محتملون جدد<b>${report.kpis.leadsNew.value}</b></div>
      <div>تحويل العملاء المحتملين<b>${report.kpis.leadConversion.value}%</b></div>
      <div>معدل نجاح الإغلاق<b>${report.kpis.winRate.value}%</b></div>
      <div>التوقع المرجّح (ج.م)<b>${money(report.forecast.weightedValue)}</b></div>
    </div>
    ${table('قمع المبيعات', ['المرحلة', 'العدد', 'نسبة الاستمرار'], report.funnel.map((s) => [FUNNEL_LABELS[s.key], s.count, s.rate == null ? '' : `${s.rate}%`]))}
    ${table('مصادر العملاء', ['المصدر', 'قيمة الرابحة', 'عملاء محتملون', 'تحويل'], report.sources.map((s) => [s.source, money(s.wonValue), s.leads, `${s.conversionRate}%`]))}
    ${table('أسباب الخسارة', ['السبب', 'العدد', 'القيمة'], report.lossReasons.map((l) => [l.reason, l.count, money(l.value)]))}
    ${table('أداء الفريق', ['المسؤول', 'صفقات', 'نسبة الفوز', 'قيمة الرابحة'], report.owners.map((o) => [o.name, o.deals, `${o.winRate}%`, money(o.wonValue)]))}
  </body></html>`;
}

function printReport(filters) {
  return require('./print.service').printHtml(buildReportHtml(getReport(filters)), { silent: false });
}

module.exports = { getReport, reportRows, buildReportHtml, printReport, periodOf };
