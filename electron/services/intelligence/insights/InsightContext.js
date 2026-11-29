const { buildModels, dayKey } = require('./demandModel');

// Everything a detector may read, loaded on first use and then shared. Detectors only see the public getters,
// so how data is queried or cached can change without touching any sector pack.
class InsightContext {
  #db;
  #now;
  #rules;
  #cache = new Map();

  constructor({ db, now, rules = null }) {
    this.#db = db;
    this.#now = now;
    this.#rules = rules;
  }

  get db() { return this.#db; }
  get now() { return this.#now; }
  get rules() { return this.#rules; }

  // A detector's own expensive intermediate (hourly counts, recipe costs...) computed once per run.
  memo(key, compute) {
    if (!this.#cache.has(key)) this.#cache.set(key, compute());
    return this.#cache.get(key);
  }

  get catalog() {
    return this.memo('catalog', () => this.#db.prepare(`
      SELECT pv.id AS variant_id, p.id AS product_id, p.name AS product_name, pv.size, pv.color,
             COALESCE(pv.purchase_price, 0) AS purchase_price, COALESCE(pv.selling_price, 0) AS selling_price,
             COALESCE((SELECT SUM(quantity) FROM warehouse_stock ws WHERE ws.variant_id = pv.id), pv.stock_quantity, 0) AS stock
      FROM product_variants pv JOIN products p ON p.id = pv.product_id
    `).all());
  }

  get catalogById() {
    return this.memo('catalogById', () => new Map(this.catalog.map((v) => [v.variant_id, v])));
  }

  get models() {
    return this.memo('models', () => buildModels(this.#db, this.#now));
  }

  get batches() {
    return this.memo('batches', () => this.#db.prepare(`
      SELECT id, variant_id, batch_number, expiry_date, quantity FROM product_batches
      WHERE quantity > 0 AND date(expiry_date) <= date(?, '+60 days')
    `).all(dayKey(this.#now)));
  }
}

module.exports = { InsightContext };
