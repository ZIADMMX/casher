const { db } = require('../../database/db');
const { transactionOf } = require('../../database/transaction');
const { recordAudit } = require('./audit');

function createLead(data, userId) {
  const result = db.prepare(`
    INSERT INTO crm_leads (name, phone, email, company_id, source, status, owner_user_id, notes, expected_value)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    data.name, data.phone || null, data.email || null, data.company_id || null,
    data.source || null, data.status || 'new', data.owner_user_id || userId || null, data.notes || null,
    data.expected_value || 0
  );
  const id = Number(result.lastInsertRowid);
  recordAudit('lead', id, 'created', { source: data.source, status: data.status }, userId);
  return id;
}

function updateLead(data, userId) {
  const existing = db.prepare('SELECT * FROM crm_leads WHERE id = ?').get(data.id);
  if (!existing) throw new Error('العميل المحتمل غير موجود');
  if (existing.customer_id || existing.status === 'converted') {
    throw new Error('لا يمكن تعديل عميل محتمل تم تحويله');
  }
  db.prepare(`
    UPDATE crm_leads
    SET name = ?, phone = ?, email = ?, company_id = ?, source = ?, status = ?,
        owner_user_id = ?, notes = ?, expected_value = ?, updated_at = CURRENT_TIMESTAMP
    WHERE id = ?
  `).run(
    data.name, data.phone, data.email, data.company_id, data.source, data.status,
    data.owner_user_id, data.notes, data.expected_value || 0, data.id
  );
  recordAudit('lead', data.id, 'updated', { name: data.name, status: data.status }, userId);
  return db.prepare('SELECT * FROM crm_leads WHERE id = ?').get(data.id);
}

function getLeadById(leadId) {
  return db.prepare('SELECT * FROM crm_leads WHERE id = ?').get(leadId);
}

function deleteLead(leadId, userId) {
  const remove = transactionOf(db).wrap(() => {
    const lead = db.prepare('SELECT id, name, customer_id, status FROM crm_leads WHERE id = ?').get(leadId);
    if (!lead) throw new Error('العميل المحتمل غير موجود');
    if (lead.customer_id || lead.status === 'converted') {
      throw new Error('لا يمكن حذف عميل محتمل تم تحويله');
    }

    recordAudit('lead', lead.id, 'deleted', { name: lead.name }, userId);
    db.prepare("DELETE FROM crm_activities WHERE record_type = 'lead' AND record_id = ?").run(lead.id);
    db.prepare("DELETE FROM crm_notes WHERE record_type = 'lead' AND record_id = ?").run(lead.id);
    db.prepare("DELETE FROM crm_record_tags WHERE record_type = 'lead' AND record_id = ?").run(lead.id);
    db.prepare(`
      DELETE FROM crm_custom_field_values
      WHERE record_id = ? AND field_id IN (
        SELECT id FROM crm_custom_fields WHERE entity_type = 'lead'
      )
    `).run(lead.id);
    db.prepare("DELETE FROM crm_attachments WHERE record_type = 'lead' AND record_id = ?").run(lead.id);
    db.prepare('DELETE FROM crm_leads WHERE id = ?').run(lead.id);
    return { deleted: true };
  });
  return remove();
}

function createLeads(data, userId) {
  const insertLeads = transactionOf(db).wrap((leads) => leads.map((lead) => {
    const result = db.prepare(`
      INSERT INTO crm_leads (name, phone, email, company_id, source, status, owner_user_id, notes, expected_value)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      lead.name, lead.phone || null, lead.email || null, lead.company_id || null,
      lead.source || null, lead.status || 'new', lead.owner_user_id || userId || null, lead.notes || null,
      lead.expected_value || 0
    );
    const id = Number(result.lastInsertRowid);
    recordAudit('lead', id, 'created', { source: lead.source, status: lead.status }, userId);
    return id;
  }));
  return insertLeads(data);
}

function getLeads(filters = {}) {
  let query = `
    SELECT lead.*, company.name AS company_name, users.username AS owner_username
    FROM crm_leads lead
    LEFT JOIN crm_companies company ON company.id = lead.company_id
    LEFT JOIN users ON users.id = lead.owner_user_id
    WHERE 1 = 1
  `;
  const params = [];
  if (filters.status) {
    query += ' AND lead.status = ?';
    params.push(filters.status);
  }
  if (filters.search) {
    query += ` AND (lead.name LIKE ? OR lead.phone LIKE ? OR lead.email LIKE ? OR lead.source LIKE ? OR company.name LIKE ?)`;
    const search = `%${filters.search}%`;
    params.push(search, search, search, search, search);
  }
  query += ' ORDER BY lead.created_at DESC';
  return db.prepare(query).all(...params);
}

function updateLeadStatus(leadId, status, userId) {
  const result = db.prepare(`
    UPDATE crm_leads SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?
  `).run(status, leadId);
  if (!result.changes) throw new Error('العميل المحتمل غير موجود');
  recordAudit('lead', leadId, 'status_changed', { status }, userId);
  return db.prepare('SELECT * FROM crm_leads WHERE id = ?').get(leadId);
}

function convertLead(leadId, userId) {
  const convert = transactionOf(db).wrap(() => {
    const lead = db.prepare('SELECT * FROM crm_leads WHERE id = ?').get(leadId);
    if (!lead) throw new Error('العميل المحتمل غير موجود');
    if (lead.customer_id) return lead.customer_id;

    const customer = db.prepare(`
      INSERT INTO customers (name, phone, email, company_id, lead_source)
      VALUES (?, ?, ?, ?, ?)
    `).run(lead.name, lead.phone, lead.email, lead.company_id, lead.source);
    const customerId = Number(customer.lastInsertRowid);
    db.prepare(`
      UPDATE crm_leads
      SET customer_id = ?, status = 'converted', updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(customerId, leadId);
    recordAudit('lead', leadId, 'converted', { customer_id: customerId }, userId);
    recordAudit('customer', customerId, 'created_from_lead', { lead_id: leadId }, userId);
    return customerId;
  });
  return convert();
}


module.exports = {
  createLead,
  updateLead,
  getLeadById,
  deleteLead,
  createLeads,
  getLeads,
  updateLeadStatus,
  convertLead,
};
