const casesRepository = require('../repositories/cases.repository');

const TRANSACTION_LABELS = {
  retainer_deposit: 'إيداع أمانة من الموكل',
  court_fee: 'رسوم قضائية ومحكمة',
  expert_fee: 'أمانة خبير قضائي',
  announcement_fee: 'رسوم إعلان محضرين',
  fee_payment: 'سداد أتعاب محاماة',
  other_expense: 'مصروفات قضائية أخرى',
};

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function getReceiptHtml(financialId) {
  const receipt = casesRepository.getFinancialReceipt(financialId);
  if (!receipt) throw new Error('الحركة المالية غير موجودة');
  const amount = new Intl.NumberFormat('ar-EG', {
    style: 'currency',
    currency: 'EGP',
    maximumFractionDigits: 2,
  }).format(Number(receipt.amount));
  const type = TRANSACTION_LABELS[receipt.type] || receipt.type;
  const date = new Date(receipt.date).toLocaleString('ar-EG');

  return `<!doctype html>
    <html lang="ar" dir="rtl">
      <head>
        <meta charset="utf-8">
        <title>إيصال ${escapeHtml(receipt.receipt_number || receipt.id)}</title>
        <style>
          * { box-sizing: border-box; }
          @page { size: A4; margin: 14mm 12mm; }
          @media print { body { padding: 0; } main { border: 0; max-width: none; padding: 0; } }
          body { margin: 0; padding: 36px; color: #24231f; font: 16px "Segoe UI", Tahoma, sans-serif; }
          main { max-width: 720px; margin: auto; border: 1px solid #d8d2c4; border-radius: 12px; padding: 30px; }
          header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #b79443; padding-bottom: 18px; }
          h1 { margin: 0 0 6px; font-size: 24px; } p { margin: 5px 0; color: #625e54; }
          .amount { margin: 24px 0; padding: 18px; background: #f5f8f5; border: 1px solid #dce8dd; border-radius: 8px; text-align: center; }
          .amount strong { display: block; margin-top: 6px; font-size: 28px; color: #397354; }
          dl { display: grid; grid-template-columns: 150px 1fr; gap: 12px; }
          dt { color: #625e54; } dd { margin: 0; font-weight: 600; overflow-wrap: anywhere; }
          footer { margin-top: 30px; padding-top: 14px; border-top: 1px solid #e8e4d9; color: #827d70; font-size: 12px; }
          @media print { body { padding: 0; } main { border: 0; } }
        </style>
      </head>
      <body>
        <main>
          <header>
            <div><h1>إيصال حركة مالية</h1><p>ملف قضية رقم ${escapeHtml(receipt.case_number)}</p></div>
            <div><strong>رقم الإيصال</strong><p>${escapeHtml(receipt.receipt_number || `TX-${receipt.id}`)}</p></div>
          </header>
          <div class="amount">المبلغ المسجل<strong>${escapeHtml(amount)}</strong></div>
          <dl>
            <dt>نوع الحركة</dt><dd>${escapeHtml(type)}</dd>
            <dt>الموكّل</dt><dd>${escapeHtml(receipt.client_name || 'غير محدد')}</dd>
            <dt>المحكمة</dt><dd>${escapeHtml(receipt.court_name || 'غير محددة')}</dd>
            <dt>تاريخ الحركة</dt><dd>${escapeHtml(date)}</dd>
            <dt>البيان</dt><dd>${escapeHtml(receipt.description || '—')}</dd>
            <dt>تم التسجيل بواسطة</dt><dd>${escapeHtml(receipt.recorded_by_name || 'مسؤول النظام')}</dd>
          </dl>
          <footer>تم إنشاء الإيصال إلكترونيًا من سجل الحركات المالية للقضية.</footer>
        </main>
      </body>
    </html>`;
}

const ETA_STATUS_LABELS = {
  pending: 'بانتظار الإرسال لمصلحة الضرائب', submitted: 'أُرسلت لمصلحة الضرائب', valid: 'مقبولة لدى مصلحة الضرائب',
  invalid: 'غير صالحة لدى المصلحة', rejected: 'مرفوضة من المصلحة', cancelled: 'ملغاة', failed: 'تعذر الإرسال، ستُعاد المحاولة',
};

function getFeeInvoiceHtml(invoiceId) {
  const invoice = casesRepository.getFeeInvoice(invoiceId);
  if (!invoice) throw new Error('الفاتورة غير موجودة');
  const { getConfig } = require('./einvoice/config');
  const config = getConfig();
  const money = (value) => new Intl.NumberFormat('ar-EG', { style: 'currency', currency: 'EGP', maximumFractionDigits: 2 }).format(Number(value) || 0);
  const row = (line) => `<tr><td>${escapeHtml(line.description)}</td><td>${money(line.amount)}</td></tr>`;
  const fees = invoice.lines.filter((line) => line.kind !== 'expense');
  const expenses = invoice.lines.filter((line) => line.kind === 'expense');

  return `<!doctype html>
    <html lang="ar" dir="rtl">
      <head>
        <meta charset="utf-8">
        <title>فاتورة أتعاب ${escapeHtml(invoice.invoice_number)}</title>
        <style>
          * { box-sizing: border-box; }
          @page { size: A4; margin: 14mm 12mm; }
          @media print { body { padding: 0; } main { border: 0; max-width: none; padding: 0; } }
          body { margin: 0; padding: 36px; color: #24231f; font: 15px "Segoe UI", Tahoma, sans-serif; }
          main { max-width: 760px; margin: auto; border: 1px solid #d8d2c4; border-radius: 12px; padding: 30px; }
          header { display: flex; justify-content: space-between; border-bottom: 2px solid #b79443; padding-bottom: 16px; }
          h1 { margin: 0 0 6px; font-size: 24px; } h2 { margin: 22px 0 8px; font-size: 16px; } p { margin: 4px 0; color: #625e54; }
          table { width: 100%; border-collapse: collapse; } td, th { padding: 8px 10px; border-bottom: 1px solid #e8e4d9; text-align: right; }
          td:last-child, th:last-child { text-align: left; white-space: nowrap; } th { color: #625e54; font-weight: 600; }
          .total td { font-weight: 700; font-size: 17px; border-top: 2px solid #24231f; border-bottom: 0; }
          footer { margin-top: 26px; padding-top: 12px; border-top: 1px solid #e8e4d9; color: #827d70; font-size: 12px; }
          @media print { body { padding: 0; } main { border: 0; } }
        </style>
      </head>
      <body>
        <main>
          <header>
            <div><h1>فاتورة أتعاب محاماة</h1><p>${escapeHtml(config.issuerName || '')}${config.taxNumber ? ` — الرقم الضريبي ${escapeHtml(config.taxNumber)}` : ''}</p></div>
            <div><strong>رقم الفاتورة</strong><p>${escapeHtml(invoice.invoice_number)}</p><p>${escapeHtml(invoice.issue_date)}</p></div>
          </header>
          <p>الموكّل: <strong>${escapeHtml(invoice.client_name)}</strong> — القضية رقم ${escapeHtml(invoice.case_number)} (${escapeHtml(invoice.court_name)})</p>
          ${fees.length ? `<h2>الأتعاب</h2><table><tr><th>البيان</th><th>المبلغ</th></tr>${fees.map(row).join('')}
            <tr><td>صافي الأتعاب</td><td>${money(invoice.fees_net)}</td></tr>
            <tr><td>ضريبة القيمة المضافة (${invoice.vat_rate}%)</td><td>${money(invoice.vat_amount)}</td></tr></table>` : ''}
          ${expenses.length ? `<h2>مصروفات قضائية مستردة (بدون ضريبة)</h2><table><tr><th>البيان</th><th>المبلغ</th></tr>${expenses.map(row).join('')}</table>` : ''}
          <table><tr class="total"><td>الإجمالي المستحق</td><td>${money(invoice.total_amount)}</td></tr></table>
          ${invoice.settled_from_trust > 0 ? `<p>سُدد من أمانة الموكل: ${money(invoice.settled_from_trust)} — المتبقي ${money(invoice.total_amount - invoice.settled_from_trust)}</p>` : ''}
          ${invoice.notes ? `<p>ملاحظات: ${escapeHtml(invoice.notes)}</p>` : ''}
          <footer>${invoice.eta_status ? escapeHtml(ETA_STATUS_LABELS[invoice.eta_status] || invoice.eta_status) : 'الفاتورة الإلكترونية لمصلحة الضرائب غير مفعّلة'}${invoice.eta_long_id ? ` — ${escapeHtml(invoice.eta_long_id)}` : ''}</footer>
        </main>
      </body>
    </html>`;
}

module.exports = { getReceiptHtml, getFeeInvoiceHtml };
