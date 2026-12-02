const { db } = require('../../database/db');
const { transactionOf } = require('../../database/transaction');
const { recordAudit } = require('./audit');

const KINDS = {
  customer: { table: 'customers', recordType: 'customer' },
  lead: { table: 'crm_leads', recordType: 'lead' },
};
// Tables that point at any CRM record by (record_type, record_id) instead of a real foreign key.
const POLYMORPHIC = ['crm_activities', 'crm_notes', 'crm_attachments', 'crm_record_tags'];

const quote = (name) => `"${String(name).replace(/"/g, '""')}"`;

function listRecords(kind) {
  if (kind === 'customer') {
    return db.prepare(`
      SELECT customer.id, customer.name, customer.phone, customer.email, customer.created_at,
        (SELECT COUNT(*) FROM sales WHERE sales.customer_id = customer.id) AS sales_count
      FROM customers customer ORDER BY customer.id
    `).all();
  }
  return db.prepare(`
    SELECT id, name, phone, email, status, source, customer_id, created_at FROM crm_leads ORDER BY id
  `).all();
}

function getRecord(kind, id) {
  return db.prepare(`SELECT * FROM ${KINDS[kind].table} WHERE id = ?`).get(id);
}

/** Every (table, column) that has a declared foreign key to `parentTable`(id). */
function referencingColumns(parentTable) {
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all();
  const found = [];
  for (const { name } of tables) {
    for (const fk of db.prepare(`PRAGMA foreign_key_list(${quote(name)})`).all()) {
      if (fk.table === parentTable && (fk.to == null || fk.to === 'id')) found.push({ table: name, column: fk.from });
    }
  }
  return found;
}

function repointRecordLinks(kind, keepId, dropId) {
  const { table, recordType } = KINDS[kind];
  for (const { table: child, column } of referencingColumns(table)) {
    // A row that would collide with one the kept record already has stays behind and goes with the dropped record.
    db.prepare(`UPDATE OR IGNORE ${quote(child)} SET ${quote(column)} = ? WHERE ${quote(column)} = ?`).run(keepId, dropId);
  }
  for (const child of POLYMORPHIC) {
    db.prepare(`UPDATE OR IGNORE ${child} SET record_id = ? WHERE record_type = ? AND record_id = ?`).run(keepId, recordType, dropId);
    db.prepare(`DELETE FROM ${child} WHERE record_type = ? AND record_id = ?`).run(recordType, dropId);
  }
  db.prepare(`
    UPDATE OR IGNORE crm_custom_field_values SET record_id = ?
    WHERE record_id = ? AND field_id IN (SELECT id FROM crm_custom_fields WHERE entity_type = ?)
  `).run(keepId, dropId, recordType);
  db.prepare(`
    DELETE FROM crm_custom_field_values
    WHERE record_id = ? AND field_id IN (SELECT id FROM crm_custom_fields WHERE entity_type = ?)
  `).run(dropId, recordType);
}

/** Blank columns of the kept record take the dropped record's value; consent never widens (an opt-out wins). */
function mergedColumns(table, keep, drop, { skip = [] } = {}) {
  const updates = {};
  for (const column of db.prepare(`PRAGMA table_info(${quote(table)})`).all()) {
    const name = column.name;
    if (name === 'id' || name === 'created_at' || skip.includes(name)) continue;
    if (name.endsWith('_consent')) {
      updates[name] = Math.min(Number(keep[name]) || 0, Number(drop[name]) || 0);
    } else if (name === 'loyalty_points') {
      updates[name] = (Number(keep[name]) || 0) + (Number(drop[name]) || 0);
    } else if ((keep[name] == null || keep[name] === '') && drop[name] != null && drop[name] !== '') {
      updates[name] = drop[name];
    }
  }
  return updates;
}

function applyUpdates(table, id, updates) {
  const names = Object.keys(updates);
  if (!names.length) return;
  db.prepare(`UPDATE ${quote(table)} SET ${names.map((name) => `${quote(name)} = ?`).join(', ')} WHERE id = ?`)
    .run(...names.map((name) => updates[name]), id);
}

const count = (sql, ...params) => Number(db.prepare(sql).get(...params).n);

/** What a merge would move, so the screen can show it before anyone confirms. */
function previewMerge(kind, keepId, dropIds) {
  const { recordType } = KINDS[kind];
  const brief = (record) => ({
    id: record.id, name: record.name, phone: record.phone, email: record.email,
    sales_count: kind === 'customer' ? count('SELECT COUNT(*) AS n FROM sales WHERE customer_id = ?', record.id) : 0,
  });
  const keep = getRecord(kind, keepId);
  const drops = dropIds.map((id) => getRecord(kind, id));
  if (!keep || drops.some((record) => !record)) throw new Error('أحد السجلات غير موجود');
  const moves = { sales: 0, deals: 0, notes: 0, activities: 0 };
  for (const id of dropIds) {
    moves.deals += count(kind === 'customer'
      ? 'SELECT COUNT(*) AS n FROM crm_opportunities WHERE customer_id = ?'
      : 'SELECT COUNT(*) AS n FROM crm_opportunities WHERE lead_id = ?', id);
    moves.notes += count('SELECT COUNT(*) AS n FROM crm_notes WHERE record_type = ? AND record_id = ?', recordType, id);
    moves.activities += count('SELECT COUNT(*) AS n FROM crm_activities WHERE record_type = ? AND record_id = ?', recordType, id);
  }
  const briefs = drops.map(brief);
  moves.sales = briefs.reduce((sum, record) => sum + record.sales_count, 0);
  const erased = [keep, ...drops].some((record) => record.gdpr_deleted_at);
  return {
    keep: brief(keep), drops: briefs, moves,
    // Invoices cannot move, and an erased record must stay erased: either blocks the merge.
    blocked: moves.sales > 0 ? 'invoices' : (erased ? 'erased' : null),
  };
}

function mergeRecords(kind, keepId, dropId, userId) {
  const { table } = KINDS[kind];
  return transactionOf(db).wrap(() => {
    const keep = getRecord(kind, keepId);
    const drop = getRecord(kind, dropId);
    if (!keep || !drop) throw new Error('أحد السجلين غير موجود');
    // An erased customer must stay erased: merging would copy personal data back into it, or out of it.
    if (keep.gdpr_deleted_at || drop.gdpr_deleted_at) throw new Error('مينفعش دمج سجل اتحذف بطلب خصوصية');

    const updates = mergedColumns(table, keep, drop, { skip: kind === 'lead' ? ['status', 'customer_id', 'expected_value'] : [] });
    if (kind === 'lead') {
      updates.expected_value = Math.max(Number(keep.expected_value) || 0, Number(drop.expected_value) || 0);
      // A converted duplicate keeps its customer; the dropped row releases the link first.
      if (!keep.customer_id && drop.customer_id) {
        db.prepare('UPDATE crm_leads SET customer_id = NULL WHERE id = ?').run(dropId);
        updates.customer_id = drop.customer_id;
        updates.status = 'converted';
      }
    }
    try {
      repointRecordLinks(kind, keepId, dropId);
    } catch (error) {
      // Sales and similar ledgers are append-only: their rows cannot be moved to another customer.
      if (/append-only/i.test(error.message)) {
        throw new Error('السجل المكرر عليه فواتير أو حركات مالية مقفولة. ادمج في الاتجاه العكسي (ابقي السجل اللي عليه الفواتير).');
      }
      throw error;
    }
    db.prepare(`DELETE FROM ${quote(table)} WHERE id = ?`).run(dropId);
    applyUpdates(table, keepId, updates);
    recordAudit(kind, keepId, 'merged', { dropped_id: dropId, dropped_name: drop.name }, userId);
    return getRecord(kind, keepId);
  })();
}

module.exports = { listRecords, mergeRecords, previewMerge, getRecord, KINDS };
