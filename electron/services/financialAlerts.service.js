// Warns the admins before money or stock runs out: items about to sell out, supplier invoices and customer debts
// falling due, and the till's cash forecast with what to do about it. Run on a timer; each alert is raised at most
// once a day per admin for the same content (dedupeKey), and a failure here never touches the work in progress.
const { db } = require('../database/db');
const notifications = require('./notifications.service');
const { DynamicSafetyStockEngine } = require('./intelligence/DynamicSafetyStockEngine');
const CashFlowRunwayPredictor = require('./intelligence/CashFlowRunwayPredictor');

const DUE_WITHIN_DAYS = 3;
const MAX_LISTED = 5;
const egp = (n) => Math.round(n).toLocaleString('en-US');

function notifyAdmins(payload, key) {
  const admins = db.prepare("SELECT id FROM users WHERE role = 'admin' AND is_active = 1").all();
  for (const admin of admins) notifications.notify({ userId: admin.id, dedupeKey: `fin:${key}`, ...payload });
}

const when = (d) => (d < 0 ? `متأخر ${-d} يوم` : d === 0 ? 'اليوم' : `بعد ${d} يوم`);
const lines = (items, fmt) => items.slice(0, MAX_LISTED).map(fmt).join('\n') + (items.length > MAX_LISTED ? `\nو${items.length - MAX_LISTED} أخرى` : '');

function checkStock(engine = new DynamicSafetyStockEngine()) {
  const items = engine.evaluateInventoryStock({ onlyLowStock: true })
    .filter((r) => r.riskLevel === 'OUT_OF_STOCK' || r.riskLevel === 'CRITICAL');
  if (items.length === 0) return;
  const label = (r) => [r.product_name, r.size, r.color].filter(Boolean).join(' ');
  notifyAdmins({
    type: 'stock_runout',
    title: `مخزون على وشك النفاد (${items.length} صنف)`,
    message: lines(items, (r) => (r.riskLevel === 'OUT_OF_STOCK'
      ? `${label(r)}: نفد، اطلب ${r.suggestedOrderQty}`
      : `${label(r)}: يكفي ${r.daysRemaining} يوم فقط، اطلب ${r.suggestedOrderQty}`)),
    linkPage: 'products',
  }, `stock:${items.map((r) => r.variant_id).sort((a, b) => a - b).join(',')}`);
}

function checkDebtsAndCash(predictor = new CashFlowRunwayPredictor()) {
  const { payables, receivables } = predictor.dueSoon({ days: DUE_WITHIN_DAYS });
  const ids = (list) => list.map((x) => x.id).sort((a, b) => a - b).join(',');

  if (payables.length > 0) {
    notifyAdmins({
      type: 'payables_due',
      title: `فواتير موردين مستحقة السداد (${payables.length})`,
      message: lines(payables, (p) => `${p.name}${p.invoice ? ` (${p.invoice})` : ''}: ${egp(p.amount)} ج.م، ${when(p.daysLeft)}`),
      linkPage: 'suppliers',
    }, `payables:${ids(payables)}`);
  }
  if (receivables.length > 0) {
    notifyAdmins({
      type: 'receivables_due',
      title: `ديون عملاء حان موعدها (${receivables.length})`,
      message: lines(receivables, (c) => `${c.name}: ${egp(c.amount)} ج.م، ${when(c.daysLeft)}`),
      linkPage: 'customers',
    }, `receivables:${ids(receivables)}`);
  }

  const runway = predictor.predictRunway();
  if (runway.isReliable && runway.status !== 'HEALTHY' && runway.recommendations?.length) {
    notifyAdmins({
      type: 'cash_runway',
      title: 'تحذير سيولة الخزنة',
      message: [runway.message, ...runway.recommendations.slice(0, 3).map((r) => `• ${r}`)].join('\n'),
      linkPage: 'shifts',
    }, `runway:${runway.status}`);
  }
}

function checkFinancialAlerts() {
  for (const check of [checkStock, checkDebtsAndCash]) {
    try { check(); } catch (err) { require('./logger.service').logError('FinancialAlerts', err); }
  }
}

module.exports = { checkFinancialAlerts, checkStock, checkDebtsAndCash };
