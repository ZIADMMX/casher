/**
 * عرض السعر / ورقة أمر الشغل: اللي العميل بيشوفه ويوافق عليه قبل التنفيذ (من غير ما يحتاج النت أو صفحة المتابعة).
 * فيها المركبة والعميل والأعمال والقطع بأسعارها والإجمالي والضمان، ومكان توقيع الموافقة.
 * مفيهاش أي تكلفة أو ربح. الـ HTML بيتبني هنا وبيتطبع بـ print.service.printHtml.
 */
const workshop = require('./autoWorkshop.service');
const SettingsRepository = require('../repositories/settings.repository');

const esc = (v) => String(v ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');
const money = (n) => (Number(n) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const qty = (n) => (Number(n) || 0).toLocaleString('en-US', { maximumFractionDigits: 2 });

function setting(key) {
  try { return String(SettingsRepository.get(key) || '').trim(); } catch { return ''; }
}

function getEstimateHtml(orderId) {
  const order = workshop.getOrder(orderId);
  const car = [order.make, order.model, order.year].filter(Boolean).join(' ');
  const opened = new Date(`${String(order.opened_at).replace(' ', 'T')}Z`);
  const date = Number.isNaN(opened.getTime()) ? '' : opened.toLocaleDateString('ar-EG-u-nu-latn', { day: 'numeric', month: 'long', year: 'numeric' });
  const row = (l) => `<tr><td>${esc(l.description)}</td><td class="n">${qty(l.quantity)}</td><td class="n">${money(l.unit_price)}</td><td class="n">${money(l.line_total)}</td></tr>`;
  const section = (title, lines) => (lines.length
    ? `<h3>${title}</h3><table><thead><tr><th>البند</th><th class="n">الكمية</th><th class="n">السعر</th><th class="n">الإجمالي</th></tr></thead><tbody>${lines.map(row).join('')}</tbody></table>`
    : '');
  const labor = order.lines.filter((l) => l.kind === 'labor');
  const parts = order.lines.filter((l) => l.kind === 'part');
  const phone = setting('store_phone');
  const address = setting('store_address');

  return `<!doctype html><html dir="rtl" lang="ar"><head><meta charset="UTF-8"><title>عرض سعر ${esc(order.order_number)}</title><style>
    @page { size: A4; margin: 14mm; }
    body { font-family: Tahoma, sans-serif; color: #111; font-size: 13px; }
    header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #111; padding-bottom: 8px; margin-bottom: 12px; }
    h1 { margin: 0 0 4px; font-size: 20px; } h2 { margin: 0; font-size: 16px; } h3 { margin: 16px 0 6px; font-size: 14px; }
    .meta { display: grid; grid-template-columns: 1fr 1fr; gap: 4px 24px; margin-bottom: 8px; }
    .meta b { color: #555; font-weight: 600; margin-inline-end: 4px; }
    table { width: 100%; border-collapse: collapse; } th, td { border: 1px solid #bbb; padding: 5px 8px; text-align: right; } th { background: #f3f3f3; }
    .n { text-align: left; white-space: nowrap; }
    .total { margin-top: 12px; text-align: left; font-size: 16px; font-weight: 700; }
    .note { margin-top: 10px; padding: 6px 10px; border: 1px solid #bbb; }
    .sign { display: flex; justify-content: space-between; margin-top: 36px; } .sign div { width: 40%; border-top: 1px solid #111; padding-top: 4px; text-align: center; }
  </style></head><body>
    <header>
      <div><h1>${esc(setting('store_name') || 'الورشة')}</h1><div>${esc(setting('store_tagline'))}</div><div>${esc([phone, address].filter(Boolean).join(' · '))}</div></div>
      <div><h2>عرض سعر</h2><div dir="ltr">${esc(order.order_number)}</div><div>${esc(date)}</div></div>
    </header>
    <div class="meta">
      <div><b>العميل:</b>${esc(order.customer_name)}</div><div><b>الهاتف:</b><span dir="ltr">${esc(order.customer_phone || '')}</span></div>
      <div><b>المركبة:</b>${esc(car || 'مركبة')}</div><div><b>اللوحة:</b>${esc(order.plate)}</div>
      <div><b>العدّاد:</b>${qty(order.odometer_in)} كم</div><div><b>الفني:</b>${esc(order.mechanic || '')}</div>
    </div>
    ${order.complaint ? `<div class="note"><b>شكوى العميل:</b> ${esc(order.complaint)}</div>` : ''}
    ${order.diagnosis ? `<div class="note"><b>التشخيص:</b> ${esc(order.diagnosis)}</div>` : ''}
    ${section('الأعمال والعمالة', labor)}
    ${section('قطع الغيار', parts)}
    ${order.lines.length ? '' : '<p>لا توجد بنود بعد.</p>'}
    <div class="total">الإجمالي: ${money(order.total)} ج.م</div>
    ${Number(order.warranty_days) > 0 ? `<div class="note">ضمان الإصلاح: ${qty(order.warranty_days)} يوم من تاريخ التسليم.</div>` : ''}
    <div class="sign"><div>موافقة العميل</div><div>الورشة</div></div>
  </body></html>`;
}

module.exports = { getEstimateHtml };
