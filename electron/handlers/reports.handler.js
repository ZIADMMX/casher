const reportsService = require('../services/reports.service');
const { safeHandle } = require('./safeHandle');
const caseAccess = require('../services/caseAccess.service');
const { reportPeriodSchema, legalReportQuerySchema, reportLedgerQuerySchema } = require('../validators/schema');

// Read-only: reports never write. The numbers come from the sales ledger,
// which the database itself keeps append-only (see migrations/salesLedger.js).
function registerReportsHandlers() {
  safeHandle('reports:get', reportPeriodSchema, (event, period) => {
    return reportsService.getFullReport(period);
  });

  safeHandle('reports:getInvoices', reportLedgerQuerySchema, (event, query) => {
    return reportsService.getInvoicesPage(query);
  });

  safeHandle('reports:getLegalCases', legalReportQuerySchema, (event, period) => {
    // The firm-wide report mixes every lawyer's fees, so a lawyer limited to their own cases does not get it.
    if (caseAccess.isRestricted(require('../services/auth.service').getCurrentSession())) throw new Error(caseAccess.DENIED);
    return reportsService.getLegalCaseReport(period);
  });
}

module.exports = { registerReportsHandlers };