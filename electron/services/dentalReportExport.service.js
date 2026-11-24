const fs = require('node:fs');
const { dialog, BrowserWindow } = require('electron');
const ExcelJS = require('exceljs');
const dentalRepo = require('../repositories/dental.repository');

/**
 * تصدير تقرير العيادة فعلياً: ملف Excel (xlsx) بعدة شيتات أو PDF، من نفس البيانات اللي في شاشة التقارير.
 * الملف بيتحفظ في المكان اللي المستخدم يختاره، والنتيجة بترجع مساره.
 */

const STATUS_AR = { booked: 'محجوز', confirmed: 'وصل', completed: 'خلّص', converted: 'خلّص', no_show: 'غاب' };
const LEAK_AR = {
  approved_unscheduled: 'خطط علاج معتمدة ومتجدولتش',
  missed_followup: 'مرضى فاتهم ميعاد المراجعة',
  noshow_30days: 'غياب من غير إلغاء (آخر 30 يوم)',
  pending_balances: 'مستحقات عند مرضى',
};
const ORANGE = 'FFE8590C';
const DAY = /^\d{4}-\d{2}-\d{2}$/;

function loadData({ from, to, doctor }) {
  if (!DAY.test(String(from)) || !DAY.test(String(to))) throw new Error('فترة التقرير غير صالحة');
  const report = dentalRepo.getClinicReport({ from, to, doctor });
  const visits = dentalRepo.getReportVisits({ from, to, doctor });
  const leaks = doctor ? [] : dentalRepo.getRevenueLeakage();
  return { report, visits, leaks };
}

function addSheet(wb, name, headers, rows, widths) {
  const ws = wb.addWorksheet(name, { views: [{ rightToLeft: true, state: 'frozen', ySplit: 1 }] });
  ws.addRow(headers);
  rows.forEach((r) => ws.addRow(r));
  const head = ws.getRow(1);
  head.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  head.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: ORANGE } };
  head.alignment = { horizontal: 'center', vertical: 'middle' };
  head.height = 22;
  widths.forEach((w, i) => { ws.getColumn(i + 1).width = w; });
  return ws;
}

async function buildWorkbook({ report, visits, leaks }) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Fox';
  wb.created = new Date();
  const t = report.current.totals;
  const d = report.deltas;
  const pct = (v) => (v === null || v === undefined ? 'مفيش فترة سابقة' : `${v.toFixed(1)}%`);

  const summary = addSheet(wb, 'الملخص', ['البند', 'القيمة', 'التغيّر عن الفترة اللي فاتت'], [
    ['من', report.from, ''], ['إلى (غير شامل)', report.to, ''], ['الطبيب', report.doctor || 'كل الأطباء', ''],
    ['الإيراد', t.revenue, pct(d.revenue)], ['عدد الزيارات', t.visits, pct(d.visits)],
    ['نسبة الغياب %', Number(t.noShowRate.toFixed(1)), pct(d.noShowRate)],
    ['صافي الربح', report.doctor ? 'غير متاح لطبيب بعينه' : t.profit, report.doctor ? '' : pct(d.profit)],
  ], [24, 24, 30]);
  summary.getColumn(2).numFmt = '#,##0.##';

  const byDoc = addSheet(wb, 'الإيراد حسب الطبيب', ['الطبيب', 'الإيراد'], report.byDoctor.map((r) => [r.name, r.amount]), [30, 18]);
  byDoc.getColumn(2).numFmt = '#,##0';
  const procs = addSheet(wb, 'أكثر الإجراءات', ['الإجراء', 'الإيراد'], report.procedures.map((r) => [r.name, r.amount]), [34, 18]);
  procs.getColumn(2).numFmt = '#,##0';
  const trend = addSheet(wb, 'اتجاه فلوس بتضيع', ['الشهر', 'خطط متجدولتش', 'غياب', 'مستحقات'], report.trend.map((r) => [r.month, r.plans, r.missed, r.dues]), [14, 20, 16, 16]);
  [2, 3, 4].forEach((c) => { trend.getColumn(c).numFmt = '#,##0'; });
  const vis = addSheet(wb, 'الزيارات', ['التاريخ', 'المريض', 'الطبيب', 'الكرسي', 'الإجراء', 'السعر', 'الحالة'],
    visits.map((v) => [v.day, v.patient, v.doctor, v.chair, v.service, v.price, STATUS_AR[v.status] || v.status]), [14, 26, 20, 14, 26, 14, 12]);
  vis.getColumn(6).numFmt = '#,##0';
  if (leaks.length) {
    const rows = leaks.flatMap((c) => c.patients.map((p) => [LEAK_AR[c.id] || c.id, p.name, p.phone || '', p.amount, p.lastAt ? String(p.lastAt).slice(0, 10) : '']));
    const sheet = addSheet(wb, 'فلوس بتضيع', ['الفئة', 'المريض', 'التليفون', 'المبلغ', 'آخر زيارة'], rows, [32, 26, 16, 14, 14]);
    sheet.getColumn(4).numFmt = '#,##0';
  }
  return wb;
}

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const num = (n) => Math.round(Number(n) || 0).toLocaleString('en-US');

function buildHtml({ report, visits, leaks }) {
  const t = report.current.totals;
  const table = (heads, rows) => `<table><thead><tr>${heads.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${
    rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('') || `<tr><td colspan="${heads.length}" class="muted">مفيش بيانات في الفترة دي</td></tr>`}</tbody></table>`;
  const leakTotal = leaks.reduce((n, c) => n + c.amount, 0);
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><style>
    @page { size: A4; margin: 14mm; }
    body { font-family: 'Cairo', 'Segoe UI', Tahoma, sans-serif; color: #2A1D14; font-size: 12px; }
    h1 { margin: 0 0 4px; color: #B4481C; } h2 { margin: 22px 0 8px; font-size: 15px; border-bottom: 2px solid #FFD7BC; padding-bottom: 4px; }
    .muted { color: #8E7767; text-align: center; } .kpis { display: flex; gap: 10px; margin-top: 12px; }
    .kpi { flex: 1; border: 1px solid #F0D9C8; border-radius: 10px; padding: 10px 12px; background: #FFF8F2; }
    .kpi b { display: block; font-size: 18px; margin-top: 4px; }
    table { width: 100%; border-collapse: collapse; } th { background: #E8590C; color: #fff; padding: 6px 8px; text-align: right; }
    td { padding: 6px 8px; border-bottom: 1px solid #F3E6DB; } tr { page-break-inside: avoid; }
  </style></head><body>
    <h1>تقرير العيادة</h1>
    <div>${esc(report.from)} حتى ${esc(report.to)} (غير شامل) · ${esc(report.doctor || 'كل الأطباء')}</div>
    <div class="kpis">
      <div class="kpi">الإيراد<b>${num(t.revenue)} ج.م</b></div>
      <div class="kpi">عدد الزيارات<b>${num(t.visits)}</b></div>
      <div class="kpi">نسبة الغياب<b>${t.noShowRate.toFixed(1)}%</b></div>
      <div class="kpi">${report.doctor ? 'فلوس بتضيع' : 'صافي الربح'}<b>${report.doctor ? '—' : `${num(t.profit)} ج.م`}</b></div>
    </div>
    <h2>الإيراد حسب الطبيب</h2>${table(['الطبيب', 'الإيراد'], report.byDoctor.map((r) => [r.name, `${num(r.amount)} ج.م`]))}
    <h2>أكثر الإجراءات تحصيلًا</h2>${table(['الإجراء', 'الإيراد'], report.procedures.map((r) => [r.name, `${num(r.amount)} ج.م`]))}
    ${report.doctor ? '' : `<h2>فلوس بتضيع الآن: ${num(leakTotal)} ج.م</h2>${table(['الفئة', 'عدد المرضى', 'المبلغ'], leaks.map((c) => [LEAK_AR[c.id] || c.id, c.count, `${num(c.amount)} ج.م`]))}`}
    <h2>الزيارات (${visits.length})</h2>${table(['التاريخ', 'المريض', 'الطبيب', 'الإجراء', 'السعر', 'الحالة'],
    visits.map((v) => [v.day, v.patient, v.doctor, v.service, `${num(v.price)} ج.م`, STATUS_AR[v.status] || v.status]))}
  </body></html>`;
}

async function pickPath(parent, defaultPath, name, ext) {
  const options = { title: 'حفظ تقرير العيادة', defaultPath, filters: [{ name, extensions: [ext] }] };
  const res = parent ? await dialog.showSaveDialog(parent, options) : await dialog.showSaveDialog(options);
  return res.canceled || !res.filePath ? null : res.filePath;
}

/** format: 'xlsx' | 'pdf'. Returns { canceled } or { canceled: false, path, rows }. */
async function exportReport({ from, to, doctor = '', format = 'xlsx' } = {}, parent = null) {
  const data = loadData({ from, to, doctor: String(doctor || '').slice(0, 80) });
  const base = `تقرير-العيادة-${from}${doctor ? `-${doctor}` : ''}`.replace(/[\\/:*?"<>|]/g, '-');

  if (format === 'pdf') {
    const file = await pickPath(parent, `${base}.pdf`, 'PDF', 'pdf');
    if (!file) return { canceled: true };
    const win = new BrowserWindow({ show: false, webPreferences: { sandbox: true, javascript: false } });
    try {
      await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(buildHtml(data))}`);
      fs.writeFileSync(file, await win.webContents.printToPDF({ printBackground: true, pageSize: 'A4' }));
    } finally {
      win.destroy();
    }
    return { canceled: false, path: file, rows: data.visits.length };
  }

  const file = await pickPath(parent, `${base}.xlsx`, 'Excel', 'xlsx');
  if (!file) return { canceled: true };
  await (await buildWorkbook(data)).xlsx.writeFile(file);
  return { canceled: false, path: file, rows: data.visits.length };
}

module.exports = { exportReport, buildWorkbook, buildHtml, loadData };
