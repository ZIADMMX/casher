const { db } = require('../../database/db');
const { transactionOf } = require('../../database/transaction');
const { recordAudit } = require('./audit');

const TOTALS = `
  COALESCE((SELECT SUM(item.quantity * item.unit_price) FROM crm_quote_items item WHERE item.quote_id = quote.id), 0) AS subtotal`;

function withTotals(quote) {
  if (!quote) return null;
  const subtotal = Math.round(Number(quote.subtotal) * 100) / 100;
  return { ...quote, subtotal, total: Math.round((subtotal - Number(quote.discount)) * 100) / 100 };
}

function getQuoteItems(quoteId) {
  return db.prepare(`
    SELECT item.id, item.variant_id, item.quantity, item.unit_price,
      product.name AS product_name, variant.size, variant.color
    FROM crm_quote_items item
    JOIN product_variants variant ON variant.id = item.variant_id
    JOIN products product ON product.id = variant.product_id
    WHERE item.quote_id = ?
    ORDER BY item.id
  `).all(quoteId);
}

function getQuote(id) {
  const quote = withTotals(db.prepare(`
    SELECT quote.*, opp.title AS opportunity_title, opp.customer_id, customer.name AS customer_name,
      customer.phone AS customer_phone, ${TOTALS}
    FROM crm_quotes quote
    JOIN crm_opportunities opp ON opp.id = quote.opportunity_id
    JOIN customers customer ON customer.id = opp.customer_id
    WHERE quote.id = ?
  `).get(id));
  return quote && { ...quote, items: getQuoteItems(id) };
}

function getQuotesByOpportunity(opportunityId) {
  return db.prepare(`
    SELECT quote.*, ${TOTALS} FROM crm_quotes quote
    WHERE quote.opportunity_id = ? ORDER BY quote.id DESC
  `).all(opportunityId).map(withTotals);
}

function getVariantPrices(variantIds) {
  const rows = db.prepare(`
    SELECT id, selling_price FROM product_variants WHERE id IN (${variantIds.map(() => '?').join(',')})
  `).all(...variantIds);
  return new Map(rows.map((row) => [row.id, Number(row.selling_price)]));
}

const round2 = (n) => Math.round(n * 100) / 100;

/** The one place quote lines are priced: catalog price unless a custom one is allowed. Used by the preview and by saving. */
function priceItems(items, discount, allowCustomPrice) {
  const prices = getVariantPrices(items.map((item) => item.variantId));
  const lines = items.map((item) => {
    if (!prices.has(item.variantId)) throw new Error('صنف في عرض السعر غير موجود');
    // A price other than the catalog's is a discount in disguise: it needs the discount right.
    if (item.unitPrice !== undefined && item.unitPrice !== prices.get(item.variantId) && !allowCustomPrice) {
      throw new Error('تعديل سعر الصنف في عرض السعر محتاج صلاحية الخصم');
    }
    const unitPrice = item.unitPrice ?? prices.get(item.variantId);
    return { variant_id: item.variantId, quantity: item.quantity, unit_price: unitPrice, line_total: round2(item.quantity * unitPrice) };
  });
  const subtotal = round2(lines.reduce((sum, line) => sum + line.line_total, 0));
  if (discount > subtotal) throw new Error('الخصم أكبر من إجمالي عرض السعر');
  return { lines, subtotal, discount, total: round2(subtotal - discount) };
}

/** Lines, subtotal and total for a quote that is still being built; nothing is saved. */
function previewQuote({ items, discount, allowCustomPrice = false }) {
  const priced = priceItems(items, discount, allowCustomPrice);
  const names = new Map(db.prepare(`
    SELECT variant.id, product.name, variant.size, variant.color
    FROM product_variants variant JOIN products product ON product.id = variant.product_id
    WHERE variant.id IN (${items.map(() => '?').join(',')})
  `).all(...items.map((item) => item.variantId)).map((row) => [row.id, [row.name, row.size, row.color].filter(Boolean).join(' - ')]));
  return { ...priced, lines: priced.lines.map((line) => ({ ...line, name: names.get(line.variant_id) })) };
}

/** Catalog lookup for the item picker: name, SKU or barcode; price and stock only, never cost. */
function searchVariants(term, limit = 20) {
  // "!" is the LIKE escape character, so a typed % or _ matches itself.
  const like = `%${term.replace(/[!%_]/g, (c) => `!${c}`)}%`;
  return db.prepare(`
    SELECT variant.id AS variant_id, product.name, variant.size, variant.color,
      variant.selling_price AS price, variant.stock_quantity AS stock, product.is_service
    FROM product_variants variant
    JOIN products product ON product.id = variant.product_id
    WHERE product.is_active = 1
      AND (product.name LIKE ? ESCAPE '!' OR variant.sku LIKE ? ESCAPE '!' OR variant.barcode LIKE ? ESCAPE '!')
    ORDER BY product.name, variant.id
    LIMIT ?
  `).all(like, like, like, limit).map((row) => ({
    variant_id: row.variant_id,
    name: [row.name, row.size, row.color].filter(Boolean).join(' - '),
    price: row.price,
    stock: row.is_service ? null : row.stock,
  }));
}

function createQuote({ opportunityId, items, discount, validUntil, notes, allowCustomPrice = false }, userId) {
  return transactionOf(db).wrap(() => {
    if (!db.prepare('SELECT 1 FROM crm_opportunities WHERE id = ?').get(opportunityId)) {
      throw new Error('الصفقة غير موجودة');
    }
    const { lines } = priceItems(items, discount, allowCustomPrice);

    const next = Number(db.prepare('SELECT COALESCE(MAX(id), 0) + 1 AS n FROM crm_quotes').get().n);
    const result = db.prepare(`
      INSERT INTO crm_quotes (opportunity_id, quote_number, discount, valid_until, notes, created_by)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(opportunityId, `Q-${String(next).padStart(5, '0')}`, discount, validUntil, notes, userId || null);
    const quoteId = Number(result.lastInsertRowid);
    const insert = db.prepare('INSERT INTO crm_quote_items (quote_id, variant_id, quantity, unit_price) VALUES (?, ?, ?, ?)');
    lines.forEach((line) => insert.run(quoteId, line.variant_id, line.quantity, line.unit_price));
    recordAudit('quote', quoteId, 'created', { opportunity_id: opportunityId, items: items.length }, userId);
    return quoteId;
  })();
}

/** The newest quote of each deal, for the pipeline cards. */
function latestQuotes() {
  return db.prepare(`
    SELECT opportunity_id, quote_number, status FROM crm_quotes
    WHERE id IN (SELECT MAX(id) FROM crm_quotes GROUP BY opportunity_id)
  `).all();
}

function setQuoteStatus(id, status, userId, saleId = null) {
  db.prepare(`
    UPDATE crm_quotes SET status = ?, sale_id = COALESCE(?, sale_id), updated_at = CURRENT_TIMESTAMP WHERE id = ?
  `).run(status, saleId, id);
  recordAudit('quote', id, `status_${status}`, { sale_id: saleId }, userId);
}

module.exports = { createQuote, previewQuote, searchVariants, latestQuotes, getQuote, getQuotesByOpportunity, setQuoteStatus };
