/**
 * عرض السعر كورقة للعميل (A4): البنود والإجمالي وصلاحية العرض ومكان الموافقة.
 * مفيهاش أي تكلفة أو ربح. الـ HTML بيتبني هنا وبيتطبع بـ print.service.printHtml (ومنها يتحفظ PDF).
 */
const SettingsRepository = require('../repositories/settings.repository');

const esc = (v) => String(v ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');
const money = (n) => (Number(n) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const qty = (n) => (Number(n) || 0).toLocaleString('en-US', { maximumFractionDigits: 2 });

function setting(key) {
  try { return String(SettingsRepository.get(key) || '').trim(); } catch { return ''; }
}

function buildQuoteHtml(quote) {
  const phone = setting('store_phone');
  const address = setting('store_address');
  const rows = quote.items.map((item) => {
    const name = [item.product_name, item.size, item.color].filter(Boolean).join(' - ');
    return `<tr><td>${esc(name)}</td><td class="n">${qty(item.quantity)}</td><td class="n">${money(item.unit_price)}</td><td class="n">${money(item.quantity * item.unit_price)}</td></tr>`;
  }).join('');

  return `<!doctype html><html dir="rtl" lang="ar"><head><meta charset="UTF-8"><title>عرض سعر ${esc(quote.quote_number)}</title><style>
    @page { size: A4; margin: 14mm; }
    body { font-family: Tahoma, sans-serif; color: #111; font-size: 13px; }
    header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #111; padding-bottom: 8px; margin-bottom: 12px; }
    h1 { margin: 0 0 4px; font-size: 20px; } h2 { margin: 0; font-size: 16px; }
    .meta { display: grid; grid-template-columns: 1fr 1fr; gap: 4px 24px; margin-bottom: 10px; }
    .meta b { color: #555; font-weight: 600; margin-inline-end: 4px; }
    table { width: 100%; border-collapse: collapse; } th, td { border: 1px solid #bbb; padding: 5px 8px; text-align: right; } th { background: #f3f3f3; }
    .n { text-align: left; white-space: nowrap; }
    .totals { margin-top: 12px; margin-inline-start: auto; width: 260px; }
    .totals div { display: flex; justify-content: space-between; padding: 3px 0; }
    .totals .grand { border-top: 2px solid #111; font-size: 16px; font-weight: 700; margin-top: 4px; padding-top: 6px; }
    .note { margin-top: 10px; padding: 6px 10px; border: 1px solid #bbb; }
    .sign { display: flex; justify-content: space-between; margin-top: 36px; } .sign div { width: 40%; border-top: 1px solid #111; padding-top: 4px; text-align: center; }
  </style></head><body>
    <header>
      <div><h1>${esc(setting('store_name') || 'عرض سعر')}</h1><div>${esc([phone, address].filter(Boolean).join(' · '))}</div></div>
      <div><h2>عرض سعر</h2><div dir="ltr">${esc(quote.quote_number)}</div></div>
    </header>
    <div class="meta">
      <div><b>العميل:</b>${esc(quote.customer_name)}</div><div><b>الهاتف:</b><span dir="ltr">${esc(quote.customer_phone || '')}</span></div>
      <div><b>الصفقة:</b>${esc(quote.opportunity_title)}</div><div><b>سارية حتى:</b>${esc(quote.valid_until || 'غير محدد')}</div>
    </div>
    <table><thead><tr><th>البند</th><th class="n">الكمية</th><th class="n">السعر</th><th class="n">الإجمالي</th></tr></thead><tbody>${rows}</tbody></table>
    <div class="totals">
      <div><span>المجموع</span><span>${money(quote.subtotal)}</span></div>
      ${Number(quote.discount) > 0 ? `<div><span>الخصم</span><span>- ${money(quote.discount)}</span></div>` : ''}
      <div class="grand"><span>الإجمالي (ج.م)</span><span>${money(quote.total)}</span></div>
    </div>
    ${quote.notes ? `<div class="note">${esc(quote.notes)}</div>` : ''}
    <div class="sign"><div>موافقة العميل</div><div>المسؤول</div></div>
  </body></html>`;
}

module.exports = { buildQuoteHtml };
