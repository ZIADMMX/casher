const { db } = require('../../database/db');
const { transactionOf } = require('../../database/transaction');
const { recordAudit } = require('./audit');

function createCustomField(data) {
  const result = db.prepare(`
    INSERT INTO crm_custom_fields (entity_type, field_key, label, field_type, is_required, options_json, display_order)
    VALUES (?, ?, ?, ?, ?, ?,
      (SELECT COALESCE(MAX(display_order), 0) + 1 FROM crm_custom_fields WHERE entity_type = ?))
  `).run(
    data.entity_type, data.field_key, data.label, data.field_type, data.is_required ? 1 : 0,
    data.options ? JSON.stringify(data.options) : null, data.entity_type
  );
  return Number(result.lastInsertRowid);
}

function parseCustomField(field) {
  if (!field) return field;
  let options = null;
  if (field.options_json) {
    try {
      options = JSON.parse(field.options_json);
    } catch (error) {
      throw new Error(`تعذر قراءة اختيارات الحقل "${field.label}": ${error.message}`);
    }
  }
  return { ...field, options };
}

function getCustomFields(entityType) {
  return db.prepare(`
    SELECT * FROM crm_custom_fields WHERE entity_type = ? ORDER BY display_order, id
  `).all(entityType).map(parseCustomField);
}

function getCustomFieldById(id) {
  return parseCustomField(db.prepare('SELECT * FROM crm_custom_fields WHERE id = ?').get(id));
}

// Key and type stay fixed: stored values were validated against them.
function updateCustomField(data) {
  const result = db.prepare(`
    UPDATE crm_custom_fields SET label = ?, is_required = ?, options_json = ? WHERE id = ?
  `).run(data.label, data.is_required ? 1 : 0, data.options ? JSON.stringify(data.options) : null, data.id);
  if (!result.changes) throw new Error('الحقل المخصص غير موجود');
  return getCustomFieldById(data.id);
}

// Stored values go with the field (crm_custom_field_values has ON DELETE CASCADE).
function deleteCustomField(id) {
  const result = db.prepare('DELETE FROM crm_custom_fields WHERE id = ?').run(id);
  if (!result.changes) throw new Error('الحقل المخصص غير موجود');
  return { deleted: true };
}

function reorderCustomFields(entityType, orderedIds) {
  const reorder = transactionOf(db).wrap(() => {
    const save = db.prepare('UPDATE crm_custom_fields SET display_order = ? WHERE id = ? AND entity_type = ?');
    orderedIds.forEach((id, index) => save.run(index + 1, id, entityType));
  });
  reorder();
  return getCustomFields(entityType);
}

function setCustomFieldValues(entityType, recordId, values, userId) {
  const fields = getCustomFields(entityType);
  const fieldByKey = new Map(fields.map((field) => [field.field_key, field]));
  const update = transactionOf(db).wrap(() => {
    const save = db.prepare(`
      INSERT INTO crm_custom_field_values (field_id, record_id, value)
      VALUES (?, ?, ?)
      ON CONFLICT(field_id, record_id) DO UPDATE SET value = excluded.value, updated_at = CURRENT_TIMESTAMP
    `);
    Object.entries(values).forEach(([key, value]) => {
      const field = fieldByKey.get(key);
      if (!field) throw new Error(`الحقل المخصص "${key}" غير معروف`);
      save.run(field.id, recordId, value == null ? null : String(value));
    });
    recordAudit(entityType, recordId, 'custom_fields_updated', {}, userId);
  });
  update();
}

function getCustomFieldValues(entityType, recordId) {
  return db.prepare(`
    SELECT field.field_key, value.value
    FROM crm_custom_fields field
    LEFT JOIN crm_custom_field_values value ON value.field_id = field.id AND value.record_id = ?
    WHERE field.entity_type = ?
  `).all(recordId, entityType).reduce((values, entry) => {
    values[entry.field_key] = entry.value;
    return values;
  }, {});
}


module.exports = {
  createCustomField,
  parseCustomField,
  getCustomFields,
  getCustomFieldById,
  updateCustomField,
  deleteCustomField,
  reorderCustomFields,
  setCustomFieldValues,
  getCustomFieldValues,
};
