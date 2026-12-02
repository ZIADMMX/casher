const repo = require('../repositories/crm/quotes');
const pipelineRepo = require('../repositories/crm/pipeline');
const crmCache = require('./crm.cache');
const auth = require('./auth.service');

const STATUSES = ['draft', 'sent', 'accepted', 'rejected'];
// A quote moves forward only; "invoiced" is reached by converting, never set by hand.
const NEXT = { draft: ['sent', 'accepted', 'rejected'], sent: ['accepted', 'rejected'], accepted: ['rejected'], rejected: [], invoiced: [] };

function positiveInt(value, label) {
  const id = Number(value);
  if (!Number.isInteger(id) || id < 1) throw new Error(`${label} غير صحيح`);
  return id;
}

function money(value, label, { allowZero }) {
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < 0 || (!allowZero && amount === 0)) throw new Error(`${label} غير صحيح`);
  return Math.round(amount * 100) / 100;
}

function normalizeItems(data) {
  if (!data || typeof data !== 'object') throw new Error('بيانات عرض السعر غير صحيحة');
  if (!Array.isArray(data.items) || data.items.length === 0 || data.items.length > 200) {
    throw new Error('أضف صنفًا واحدًا على الأقل لعرض السعر');
  }
  return data.items.map((item) => ({
    variantId: positiveInt(item?.variant_id, 'الصنف'),
    quantity: money(item?.quantity, 'الكمية', { allowZero: false }),
    unitPrice: item?.unit_price == null || item.unit_price === '' ? undefined : money(item.unit_price, 'السعر', { allowZero: true }),
  }));
}

/** Lines, subtotal and total of a quote still being built, priced by the same code that saves it. */
function previewQuote(data) {
  auth.requireAuth();
  return repo.previewQuote({
    items: normalizeItems(data),
    discount: money(data.discount ?? 0, 'الخصم', { allowZero: true }),
    allowCustomPrice: auth.hasGrantedPermission('pos.discount'),
  });
}

function searchItems(term) {
  auth.requireAuth();
  const text = String(term ?? '').trim().slice(0, 60);
  return text.length < 1 ? [] : repo.searchVariants(text);
}

/** The quote as an A4 page, sent to the print dialog (which can also save it as a PDF). */
function printQuote(id) {
  auth.requireAuth();
  const html = require('./crmQuotePrint.service').buildQuoteHtml(getQuote(id));
  return require('./print.service').printHtml(html, { silent: false });
}

function createQuote(data, userId) {
  auth.requireAuth();
  const items = normalizeItems(data);
  const validUntil = data.valid_until ? String(data.valid_until).slice(0, 10) : null;
  if (validUntil && !/^\d{4}-\d{2}-\d{2}$/.test(validUntil)) throw new Error('تاريخ صلاحية العرض غير صحيح');
  const id = repo.createQuote({
    opportunityId: positiveInt(data.opportunity_id, 'الصفقة'),
    items,
    discount: money(data.discount ?? 0, 'الخصم', { allowZero: true }),
    validUntil,
    notes: data.notes ? String(data.notes).trim().slice(0, 1000) : null,
    allowCustomPrice: auth.hasGrantedPermission('pos.discount'),
  }, userId);
  crmCache.invalidate();
  return repo.getQuote(id);
}

function getQuotes(opportunityId) {
  return repo.getQuotesByOpportunity(positiveInt(opportunityId, 'الصفقة'));
}

function getQuote(id) {
  const quote = repo.getQuote(positiveInt(id, 'عرض السعر'));
  if (!quote) throw new Error('عرض السعر غير موجود');
  return quote;
}

function setStatus(id, status, userId) {
  auth.requireAuth();
  if (!STATUSES.includes(status)) throw new Error('حالة عرض السعر غير صحيحة');
  const quote = getQuote(id);
  if (!NEXT[quote.status].includes(status)) throw new Error('لا يمكن تغيير حالة عرض السعر ده');
  repo.setQuoteStatus(quote.id, status, userId);
  return getQuote(quote.id);
}

/** Adds what a pipeline card shows: the probability-weighted value and the deal's newest quote. Returns new objects (the list may be cached). */
function withQuoteSummary(deals) {
  const latest = new Map(repo.latestQuotes().map((quote) => [quote.opportunity_id, quote]));
  return deals.map((deal) => {
    const quote = latest.get(deal.id);
    return {
      ...deal,
      weighted_value: Math.round((Number(deal.expected_value) || 0) * (Number(deal.probability) || 0)) / 100,
      latest_quote: quote ? { number: quote.quote_number, status: quote.status } : null,
    };
  });
}

/** Server-fixed lines and discount for createSale; throws unless the quote can still be invoiced. */
function getBilling(id) {
  const quote = getQuote(id);
  if (quote.status === 'invoiced') throw new Error('عرض السعر ده اتحوّل لفاتورة قبل كده');
  if (quote.status === 'rejected') throw new Error('عرض السعر مرفوض');
  if (quote.valid_until && quote.valid_until < new Date().toISOString().slice(0, 10)) {
    throw new Error('عرض السعر منتهي الصلاحية');
  }
  return {
    quote,
    discount: quote.discount,
    items: quote.items.map((item) => ({ variantId: item.variant_id, quantity: item.quantity, unitPrice: item.unit_price })),
  };
}

/** Bills the quote through the normal sale path, then marks it invoiced and the deal won. */
function convertToSale(data, userId) {
  auth.requireAuth();
  const id = positiveInt(data?.quote_id, 'عرض السعر');
  const { quote } = getBilling(id);
  const result = require('./sales.service').createSale({
    quoteId: id,
    paymentMethod: data.payment_method,
    customerId: quote.customer_id,
    customerName: quote.customer_name,
    customerPhone: quote.customer_phone,
    dueDate: data.due_date || undefined,
    idempotencyKey: `crm-quote-${id}`,
  });
  repo.setQuoteStatus(id, 'invoiced', userId, result.saleId);
  const won = pipelineRepo.getPipelineStages().find((stage) => stage.outcome === 'won' && stage.is_active);
  if (won) pipelineRepo.moveOpportunity({ opportunityId: quote.opportunity_id, stageId: won.id }, userId);
  crmCache.invalidate();
  return { saleId: result.saleId, totalAmount: result.totalAmount, quote: getQuote(id) };
}

module.exports = { withQuoteSummary, createQuote, previewQuote, searchItems, printQuote, getQuotes, getQuote, setStatus, getBilling, convertToSale };
