const { db } = require('../../database/db');
const { recordAudit } = require('./audit');

function getCompanies() {
  return db.prepare(`
    SELECT company.*, parent.name AS parent_company_name, users.username AS owner_username
    FROM crm_companies company
    LEFT JOIN crm_companies parent ON parent.id = company.parent_company_id
    LEFT JOIN users ON users.id = company.owner_user_id
    ORDER BY company.name COLLATE NOCASE
  `).all();
}

function getCRMUsers() {
  return db.prepare(`
    SELECT id, username, first_name, last_name, job_title
    FROM users WHERE is_active = 1
    ORDER BY first_name, last_name, username
  `).all();
}

function isActiveUser(userId) {
  return Boolean(db.prepare('SELECT id FROM users WHERE id = ? AND is_active = 1').get(userId));
}

function updateCompany(data, userId) {
  db.prepare(`
    UPDATE crm_companies
    SET name = ?, parent_company_id = ?, industry = ?, website = ?, phone = ?, email = ?,
        address = ?, notes = ?, owner_user_id = ?, updated_at = CURRENT_TIMESTAMP
    WHERE id = ?
  `).run(
    data.name, data.parent_company_id || null, data.industry || null, data.website || null,
    data.phone || null, data.email || null, data.address || null, data.notes || null,
    data.owner_user_id || null, data.id
  );
  recordAudit('company', data.id, 'updated', { name: data.name, parent_company_id: data.parent_company_id }, userId);
  return db.prepare('SELECT * FROM crm_companies WHERE id = ?').get(data.id);
}

function createCompany(data, userId) {
  const result = db.prepare(`
    INSERT INTO crm_companies
      (name, parent_company_id, industry, website, phone, email, address, notes, owner_user_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    data.name, data.parent_company_id || null, data.industry || null, data.website || null,
    data.phone || null, data.email || null, data.address || null, data.notes || null,
    data.owner_user_id || userId || null
  );
  const id = Number(result.lastInsertRowid);
  recordAudit('company', id, 'created', { name: data.name, industry: data.industry }, userId);
  return id;
}


module.exports = {
  getCompanies,
  getCRMUsers,
  isActiveUser,
  updateCompany,
  createCompany,
};
