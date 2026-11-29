const { db } = require('../../database/db');

function recordAudit(entityType, entityId, action, changes, userId) {
  const tableExists = db.prepare(
    "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'crm_audit_log'"
  ).get();
  if (!tableExists) return;
  db.prepare(`
    INSERT INTO crm_audit_log (entity_type, entity_id, action, changes_json, user_id)
    VALUES (?, ?, ?, ?, ?)
  `).run(entityType, entityId, action, JSON.stringify(changes || {}), userId || null);
}

module.exports = {
  recordAudit,
};
