// Who may open which case file, and the audit trail of what they did to it.
// A lawyer sees only the cases assigned to them; an admin or a role with `cases.view_all` sees all.
// The switch is the setting `legal_case_isolation` ('0' turns it off for a one-lawyer office);
// a case marked confidential stays closed to everyone but its lawyer and `cases.view_all` either way.
const { db } = require('../database/db');
const authService = require('./auth.service');
const SettingsRepository = require('../repositories/settings.repository');
const auditService = require('./audit.service');

// Table that holds a record id -> its case, for channels that carry only the record id.
const CASE_OF = {
  session: 'SELECT case_id FROM court_sessions WHERE id = ?',
  task: 'SELECT case_id FROM legal_case_tasks WHERE id = ?',
  financial: 'SELECT case_id FROM case_financials WHERE id = ?',
  timeLog: 'SELECT case_id FROM lawyer_time_logs WHERE id = ?',
  document: 'SELECT case_id FROM case_documents WHERE id = ?',
};

const DENIED = 'غير مصرح لك بالوصول لهذه القضية';

/** Null when the user sees every case, else { userId, open }: their own cases, plus the non-confidential ones when `open`. */
function visibility(session = authService.getCurrentSession()) {
  if (!session) return null; // no session: the license/auth layer in safeHandle already refused it
  const user = require('../repositories/users.repository').getById(session.id);
  if (user) {
    const permissions = authService.getPermissionsForUser(user);
    if (permissions.includes('*') || permissions.includes('cases.view_all')) return null;
  }
  return { userId: session.id, open: user ? SettingsRepository.get('legal_case_isolation') === '0' : false };
}

function isRestricted(session) {
  return visibility(session) !== null;
}

/** Ids of the cases the current user may see, or null when they see all of them. */
function allowedCaseIds(session = authService.getCurrentSession()) {
  const v = visibility(session);
  if (!v) return null;
  const sql = `SELECT id FROM legal_cases WHERE assigned_lawyer_id = ?${v.open ? ' OR is_confidential = 0' : ''}`;
  return new Set(db.prepare(sql).all(v.userId).map((r) => r.id));
}

function assertCaseAccess(caseId, session = authService.getCurrentSession()) {
  const v = visibility(session);
  if (!v) return;
  const id = Number(caseId);
  const row = Number.isInteger(id) && id > 0
    ? db.prepare('SELECT assigned_lawyer_id, is_confidential FROM legal_cases WHERE id = ?').get(id)
    : null;
  // A missing case is not a leak; the service answers "not found" on its own.
  if (row && row.assigned_lawyer_id !== v.userId && !(v.open && !row.is_confidential)) throw new Error(DENIED);
}

function assertRecordAccess(kind, recordId, session = authService.getCurrentSession()) {
  if (!CASE_OF[kind] || !isRestricted(session)) return;
  const row = db.prepare(CASE_OF[kind]).get(Number(recordId));
  if (row) assertCaseAccess(row.case_id, session);
}

/** Never lets a failed audit write block the lawyer's work. */
function audit(title, { caseId = null, details = null, severity = 'info' } = {}) {
  try {
    auditService.logAction({
      actionType: 'case_activity',
      title,
      details: [caseId ? `قضية #${caseId}` : null, details].filter(Boolean).join(' - ') || null,
      severity,
    });
  } catch {
    // The audit table is not available (first start or tests): the action itself still goes through.
  }
}

module.exports = { isRestricted, visibility, allowedCaseIds, assertCaseAccess, assertRecordAccess, audit, DENIED };
