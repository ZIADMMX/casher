const { db } = require('../../database/db');
const { transactionOf } = require('../../database/transaction');
const { recordAudit } = require('./audit');

function createActivity(data, userId) {
  const result = db.prepare(`
    INSERT INTO crm_activities
      (record_type, record_id, activity_type, title, details, due_at, owner_user_id, created_by)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    data.record_type, data.record_id, data.activity_type, data.title,
    data.details || null, data.due_at || null, data.owner_user_id || userId || null, userId || null
  );
  const id = Number(result.lastInsertRowid);
  recordAudit(data.record_type, data.record_id, 'activity_created', { activity_id: id }, userId);
  return id;
}

function getActivities(filters = {}) {
  let query = `
    SELECT activity.*, users.username AS owner_username,
      CASE activity.record_type
        WHEN 'customer' THEN (SELECT name FROM customers WHERE id = activity.record_id)
        WHEN 'company' THEN (SELECT name FROM crm_companies WHERE id = activity.record_id)
        WHEN 'lead' THEN (SELECT name FROM crm_leads WHERE id = activity.record_id)
        WHEN 'opportunity' THEN (SELECT title FROM crm_opportunities WHERE id = activity.record_id)
      END AS record_name,
      CASE WHEN activity.record_type = 'opportunity'
        THEN (SELECT expected_value FROM crm_opportunities WHERE id = activity.record_id)
      END AS record_value
    FROM crm_activities activity
    LEFT JOIN users ON users.id = activity.owner_user_id
    WHERE 1 = 1
  `;
  const params = [];
  if (filters.status) {
    query += ' AND activity.status = ?';
    params.push(filters.status);
  }
  if (filters.from) {
    query += ' AND (activity.due_at IS NULL OR activity.due_at >= ?)';
    params.push(filters.from);
  }
  if (filters.to) {
    query += ' AND activity.due_at <= ?';
    params.push(filters.to);
  }
  query += ' ORDER BY activity.due_at IS NULL, activity.due_at, activity.id DESC';
  return db.prepare(query).all(...params);
}

function getDueActivities() {
  return db.prepare(`
    SELECT * FROM crm_activities
    WHERE status = 'open' AND due_at IS NOT NULL
      AND julianday(due_at) <= julianday('now')
      AND reminder_sent_at IS NULL
    ORDER BY due_at, id
  `).all();
}

function markActivityReminderSent(id) {
  return db.prepare(`
    UPDATE crm_activities SET reminder_sent_at = CURRENT_TIMESTAMP
    WHERE id = ? AND reminder_sent_at IS NULL
  `).run(id);
}

function completeActivity(id, userId) {
  const activity = db.prepare('SELECT * FROM crm_activities WHERE id = ?').get(id);
  if (!activity) throw new Error('النشاط غير موجود');
  db.prepare(`
    UPDATE crm_activities SET status = 'completed', updated_at = CURRENT_TIMESTAMP WHERE id = ?
  `).run(id);
  recordAudit(activity.record_type, activity.record_id, 'activity_completed', { activity_id: id }, userId);
  return db.prepare('SELECT * FROM crm_activities WHERE id = ?').get(id);
}

function getNotes(recordType, recordId) {
  return db.prepare(`
    SELECT note.*, users.username FROM crm_notes note
    LEFT JOIN users ON users.id = note.user_id
    WHERE note.record_type = ? AND note.record_id = ?
    ORDER BY note.created_at DESC
  `).all(recordType, recordId);
}

function createNote(data, userId) {
  const result = db.prepare(`
    INSERT INTO crm_notes (record_type, record_id, body, user_id) VALUES (?, ?, ?, ?)
  `).run(data.record_type, data.record_id, data.body, userId || null);
  const id = Number(result.lastInsertRowid);
  recordAudit(data.record_type, data.record_id, 'note_created', { note_id: id }, userId);
  return id;
}

function saveAttachment(data, userId) {
  const result = db.prepare(`
    INSERT INTO crm_attachments
      (record_type, record_id, file_name, file_path, mime_type, size_bytes, user_id)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(
    data.record_type, data.record_id, data.file_name, data.file_path,
    data.mime_type || null, data.size_bytes, userId || null
  );
  const id = Number(result.lastInsertRowid);
  recordAudit(data.record_type, data.record_id, 'attachment_added', { attachment_id: id }, userId);
  return id;
}

function getAttachments(recordType, recordId) {
  return db.prepare(`
    SELECT id, record_type, record_id, file_name, mime_type, size_bytes, user_id, created_at
    FROM crm_attachments WHERE record_type = ? AND record_id = ?
    ORDER BY created_at DESC
  `).all(recordType, recordId);
}

function getAttachmentById(id) {
  return db.prepare('SELECT * FROM crm_attachments WHERE id = ?').get(id);
}

function removeAttachments(recordType, recordId) {
  const remove = transactionOf(db).wrap(() => {
    const files = db.prepare(`
      SELECT id, file_path FROM crm_attachments WHERE record_type = ? AND record_id = ?
    `).all(recordType, recordId);
    db.prepare('DELETE FROM crm_attachments WHERE record_type = ? AND record_id = ?')
      .run(recordType, recordId);
    return files;
  });
  return remove();
}

function getTags(recordType, recordId) {
  return db.prepare(`
    SELECT tag.* FROM crm_tags tag
    JOIN crm_record_tags link ON link.tag_id = tag.id
    WHERE link.record_type = ? AND link.record_id = ?
    ORDER BY tag.name COLLATE NOCASE
  `).all(recordType, recordId);
}

function setTags(data, userId) {
  const update = transactionOf(db).wrap(() => {
    const tagIds = data.tags.map((tagName) => {
      const name = tagName.trim();
      db.prepare('INSERT OR IGNORE INTO crm_tags (name) VALUES (?)').run(name);
      return db.prepare('SELECT id FROM crm_tags WHERE name = ? COLLATE NOCASE').get(name).id;
    });
    db.prepare('DELETE FROM crm_record_tags WHERE record_type = ? AND record_id = ?')
      .run(data.record_type, data.record_id);
    const insert = db.prepare('INSERT INTO crm_record_tags (tag_id, record_type, record_id) VALUES (?, ?, ?)');
    tagIds.forEach((tagId) => insert.run(tagId, data.record_type, data.record_id));
    recordAudit(data.record_type, data.record_id, 'tags_updated', { tags: data.tags }, userId);
    return getTags(data.record_type, data.record_id);
  });
  return update();
}

function saveFilter(data, userId) {
  db.prepare(`
    INSERT INTO crm_saved_filters (name, entity_type, filters_json, user_id)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(user_id, entity_type, name)
    DO UPDATE SET filters_json = excluded.filters_json
  `).run(data.name, data.entity_type, JSON.stringify(data.filters), userId || null);
  return Number(db.prepare(`
    SELECT id FROM crm_saved_filters WHERE user_id IS ? AND entity_type = ? AND name = ?
  `).get(userId || null, data.entity_type, data.name).id);
}

function getSavedFilters(entityType, userId) {
  return db.prepare(`
    SELECT * FROM crm_saved_filters WHERE entity_type = ? AND (user_id = ? OR user_id IS NULL)
    ORDER BY name
  `).all(entityType, userId || null).map((filter) => ({
    ...filter,
    filters: JSON.parse(filter.filters_json),
  }));
}

function recordExists(recordType, recordId) {
  const tables = {
    customer: 'customers',
    company: 'crm_companies',
    lead: 'crm_leads',
    opportunity: 'crm_opportunities',
  };
  const table = tables[recordType];
  if (!table) return false;
  return Boolean(db.prepare(`SELECT id FROM ${table} WHERE id = ?`).get(recordId));
}


module.exports = {
  createActivity,
  getActivities,
  getDueActivities,
  markActivityReminderSent,
  completeActivity,
  getNotes,
  createNote,
  saveAttachment,
  getAttachments,
  getAttachmentById,
  removeAttachments,
  getTags,
  setTags,
  saveFilter,
  getSavedFilters,
  recordExists,
};
