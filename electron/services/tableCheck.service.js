/**
 * طباعة حساب الطاولة قبل الدفع: الورقة اللي الويتر بيحطها قدام الضيف وهو بيطلب الحساب.
 * الأصناف اللي لسه ما اتدفعتش + رسوم الخدمة + الإجمالي، بنفس حساب البيع. مش فاتورة ضريبية:
 * الفاتورة بتتطبع بعد الدفع. مفيش خصم ولا تكلفة على الورقة.
 */
const tablesService = require('./tables.service');
const SettingsRepository = require('../repositories/settings.repository');

const esc = (v) => String(v ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');
const money = (n) => (Number(n) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const round2 = (n) => Math.round(n * 100) / 100;

function setting(key) {
  try { return String(SettingsRepository.get(key) || '').trim(); } catch { return ''; }
}

// Same rule as createSale for dine-in: a percentage of what is still to pay, capped at 30.
function totalsOf(tab) {
  const subtotal = round2(tab.items.filter((i) => i.paid_sale_id == null).reduce((s, i) => s + i.quantity * i.unit_price, 0));
  const percent = Math.min(Math.max(Number(setting('service_charge_percent')) || 0, 0), 30);
  const serviceCharge = subtotal > 0 ? round2((subtotal * percent) / 100) : 0;
  return { subtotal, percent, serviceCharge, total: round2(subtotal + serviceCharge) };
}

function getCheckHtml(tabId) {
  const tab = tablesService.getOpenTab(tabId);
  const lines = tab.items.filter((i) => i.paid_sale_id == null);
  if (lines.length === 0) throw new Error('مفيش أصناف على الحساب');
  const t = totalsOf(tab);
  const paper = setting('receipt_paper_size') === '58mm' ? '58mm' : '80mm';
  const row = (i) => {
    const name = [i.product_name || 'صنف', [i.size, i.color].filter(Boolean).join(' / ')].filter(Boolean).join(' ');
    const extras = i.modifiers?.length ? `<div class="sub">+ ${esc(i.modifiers.map((m) => m.name).join('، '))}</div>` : '';
    return `<tr><td>${esc(i.quantity)} × ${esc(name)}${extras}</td><td class="n">${money(i.quantity * i.unit_price)}</td></tr>`;
  };

  return `<!doctype html><html dir="rtl" lang="ar"><head><meta charset="UTF-8"><style>
    @page { size: ${paper} auto; margin: 0; }
    body { font-family: Tahoma, sans-serif; width: ${paper}; box-sizing: border-box; margin: 0; padding: 3mm; font-size: 14px; }
    h2 { text-align: center; margin: 0 0 2px; font-size: 18px; } .c { text-align: center; font-size: 12px; margin: 2px 0; }
    table { width: 100%; border-collapse: collapse; } td { padding: 3px 0; border-bottom: 1px dashed #000; vertical-align: top; } .n { text-align: left; white-space: nowrap; padding-inline-start: 6px; }
    .sub { font-size: 12px; padding-inline-start: 10px; }
    .tot td { border: 0; font-size: 16px; font-weight: bold; padding-top: 6px; }
  </style></head><body>
    <h2>${esc(setting('store_name') || 'الحساب')}</h2>
    <div class="c">${esc(tab.table_name)} · ${esc(new Date().toLocaleString('ar-EG'))}</div>
    <div class="c"><b>حساب مبدئي، مش فاتورة</b></div>
    <table>${lines.map(row).join('')}
      ${t.serviceCharge > 0 ? `<tr><td>خدمة ${esc(t.percent)}%</td><td class="n">${money(t.serviceCharge)}</td></tr>` : ''}
      <tr class="tot"><td>الإجمالي</td><td class="n">${money(t.total)}</td></tr>
    </table>
    ${Number(tab.paid_total) > 0 ? `<div class="c">اتدفع قبل كده: ${money(tab.paid_total)}</div>` : ''}
  </body></html>`;
}

async function printCheck(tabId) {
  const print = require('./print.service');
  const printer = setting('thermal_printer_name');
  const html = getCheckHtml(tabId);
  if (printer && !print.isValidPrinterName(printer)) throw new Error('اسم الطابعة غير صالح');
  return print.printHtml(html, printer ? { printerName: printer } : {});
}

module.exports = { getCheckHtml, printCheck, totalsOf };
