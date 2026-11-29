const { db } = require('../../database/db');
const { transactionOf } = require('../../database/transaction');
const { recordAudit } = require('./audit');

function getAuditLog(entityType, entityId) {
  return db.prepare(`
    SELECT audit.*, users.username
    FROM crm_audit_log audit
    LEFT JOIN users ON users.id = audit.user_id
    WHERE audit.entity_type = ? AND audit.entity_id = ?
    ORDER BY audit.created_at DESC, audit.id DESC
  `).all(entityType, entityId).map((entry) => ({
    ...entry,
    changes: JSON.parse(entry.changes_json),
  }));
}

// نسخة السياسة بتتسجل مع الموافقة: الإثبات المطلوب قانونًا هو «وافق على إيه»،
// مش «وافق» وبس.
function setConsent(customerId, data, userId) {
  const { version } = require('../../../shared/privacyPolicy.json');
  db.prepare(`
    UPDATE customers
    SET email_consent = ?, sms_consent = ?, whatsapp_consent = ?,
        consent_policy_version = ?, consent_updated_at = CURRENT_TIMESTAMP
    WHERE id = ?
  `).run(
    data.email_consent ? 1 : 0,
    data.sms_consent ? 1 : 0,
    data.whatsapp_consent ? 1 : 0,
    version,
    customerId
  );
  recordAudit('customer', customerId, 'consent_updated', { ...data, policy_version: version }, userId);
  return db.prepare(`
    SELECT id, email_consent, sms_consent, whatsapp_consent, consent_policy_version, consent_updated_at
    FROM customers WHERE id = ?
  `).get(customerId);
}

function getCustomerRelationships(customerId) {
  return db.prepare(`
    SELECT relationship.id, relationship.relationship_type, relationship.created_at,
      CASE WHEN relationship.from_customer_id = ? THEN target.id ELSE source.id END AS related_customer_id,
      CASE WHEN relationship.from_customer_id = ? THEN target.name ELSE source.name END AS related_customer_name,
      CASE WHEN relationship.from_customer_id = ? THEN 'outgoing' ELSE 'incoming' END AS direction
    FROM crm_relationships relationship
    JOIN customers source ON source.id = relationship.from_customer_id
    JOIN customers target ON target.id = relationship.to_customer_id
    WHERE relationship.from_customer_id = ? OR relationship.to_customer_id = ?
    ORDER BY relationship.created_at DESC
  `).all(customerId, customerId, customerId, customerId, customerId);
}

function createCustomerRelationship(data, userId) {
  const result = db.prepare(`
    INSERT INTO crm_relationships (from_customer_id, to_customer_id, relationship_type)
    VALUES (?, ?, ?)
  `).run(data.from_customer_id, data.to_customer_id, data.relationship_type);
  recordAudit('customer', data.from_customer_id, 'relationship_created', {
    related_customer_id: data.to_customer_id,
    relationship_type: data.relationship_type,
  }, userId);
  return Number(result.lastInsertRowid);
}

function anonymizeCustomer(customerId, userId) {
  const anonymize = transactionOf(db).wrap(() => {
    const customer = db.prepare('SELECT id FROM customers WHERE id = ? AND is_active = 1').get(customerId);
    if (!customer) throw new Error('العميل غير موجود أو محذوف مسبقًا');
    db.prepare(`
      UPDATE sales
      SET customer_name = ?, customer_phone = NULL, notes = NULL
      WHERE customer_id = ?
    `).run(`محذوف-${customerId}`, customerId);
    db.prepare('UPDATE customer_payments SET notes = NULL WHERE customer_id = ?').run(customerId);
    db.prepare(`
      UPDATE crm_interactions
      SET subject = 'سجل تواصل محذوف', details = NULL
      WHERE customer_id = ?
    `).run(customerId);
    db.prepare(`
      UPDATE crm_leads
      SET name = 'عميل محتمل محذوف', phone = NULL, email = NULL, notes = NULL
      WHERE customer_id = ?
    `).run(customerId);
    db.prepare(`
      UPDATE crm_notes SET body = 'تم حذف محتوى الملاحظة بموجب طلب الخصوصية'
      WHERE record_type = 'customer' AND record_id = ?
    `).run(customerId);
    db.prepare(`
      UPDATE crm_activities SET title = 'نشاط محذوف', details = NULL
      WHERE record_type = 'customer' AND record_id = ?
    `).run(customerId);
    db.prepare(`
      UPDATE crm_opportunities SET title = 'صفقة محذوفة', notes = NULL
      WHERE customer_id = ?
    `).run(customerId);
    db.prepare('DELETE FROM crm_record_tags WHERE record_type = \'customer\' AND record_id = ?')
      .run(customerId);
    db.prepare(`
      DELETE FROM crm_relationships
      WHERE from_customer_id = ? OR to_customer_id = ?
    `).run(customerId, customerId);
    db.prepare(`
      UPDATE crm_audit_log SET changes_json = '{}'
      WHERE entity_type = 'customer' AND entity_id = ?
    `).run(customerId);
    db.prepare(`
      DELETE FROM crm_custom_field_values
      WHERE record_id = ? AND field_id IN (
        SELECT id FROM crm_custom_fields WHERE entity_type = 'customer'
      )
    `).run(customerId);
    db.prepare(`
      UPDATE customers
      SET name = ?, phone = NULL, email = NULL, address = NULL, notes = NULL,
          email_consent = 0, sms_consent = 0, whatsapp_consent = 0,
          consent_updated_at = CURRENT_TIMESTAMP,
          gdpr_deleted_at = CURRENT_TIMESTAMP, is_active = 0
      WHERE id = ?
    `).run(`محذوف-${customerId}`, customerId);
    recordAudit('customer', customerId, 'gdpr_anonymized', {}, userId);
  });
  anonymize();
  return { deleted: true };
}


module.exports = {
  getAuditLog,
  setConsent,
  getCustomerRelationships,
  createCustomerRelationship,
  anonymizeCustomer,
};
