const { safeHandle } = require('./safeHandle');
const caseAccess = require('../services/caseAccess.service');
const { logWarn } = require('../services/logger.service');
const casesService = require('../services/cases.service');
const authService = require('../services/auth.service');
const { dialog, BrowserWindow } = require('electron');
const path = require('node:path');
const pickedFiles = require('../security/pickedFiles');
const {
  positiveIdSchema,
  createCustomerPowerOfAttorneySchema,
  updateCustomerPowerOfAttorneySchema,
  updateLegalClientProfileSchema,
} = require('../validators/schema');

// Every channel that reaches a case file passes the lawyer-isolation check, and the sensitive ones leave an audit row.
const first = (a) => a[0];
const caseOf = (key) => (a) => a[0]?.[key];
const CASE_RULES = {
  getCaseById: { caseId: first, audit: 'فتح ملف قضية' },
  updateCase: { caseId: caseOf('id'), audit: 'تعديل قضية' },
  deleteCase: { caseId: first, audit: 'حذف قضية', severity: 'warning' },
  getSessionsByCaseId: { caseId: first },
  getTasksByCaseId: { caseId: first },
  getDocumentsByCaseId: { caseId: first },
  getFinancialsByCaseId: { caseId: first, audit: 'عرض ماليات قضية' },
  getTimeLogsByCaseId: { caseId: first },
  getCaseFinancialBreakdown: { caseId: first, audit: 'عرض ماليات قضية' },
  createSession: { caseId: caseOf('case_id') },
  createTask: { caseId: caseOf('case_id') },
  createFinancial: { caseId: caseOf('case_id'), audit: 'تسجيل حركة مالية على قضية' },
  createTimeLog: { caseId: caseOf('case_id') },
  getUnbilledForCase: { caseId: first },
  getFeeInvoices: { caseId: first },
  createFeeInvoice: { caseId: caseOf('case_id'), audit: 'إصدار فاتورة أتعاب' },
  withdrawTrust: { caseId: caseOf('case_id'), audit: 'سحب من أمانة موكل', severity: 'warning' },
  createDocument: { caseId: caseOf('case_id'), audit: 'إضافة مستند لقضية' },
  getSessionById: { rec: 'session', recId: first },
  updateSession: { rec: 'session', recId: caseOf('id') },
  deleteSession: { rec: 'session', recId: first, audit: 'حذف جلسة', severity: 'warning' },
  recordSessionOutcome: { rec: 'session', recId: caseOf('sessionId'), audit: 'تسجيل نتيجة جلسة' },
  updateTask: { rec: 'task', recId: caseOf('id') },
  deleteTask: { rec: 'task', recId: first },
  updateFinancial: { rec: 'financial', recId: caseOf('id'), audit: 'تعديل حركة مالية' },
  deleteFinancial: { rec: 'financial', recId: first, audit: 'حذف حركة مالية', severity: 'warning' },
  printFinancialReceipt: { rec: 'financial', recId: first, audit: 'طباعة إيصال قضية' },
  updateTimeLog: { rec: 'timeLog', recId: caseOf('id') },
  deleteTimeLog: { rec: 'timeLog', recId: first },
  updateDocument: { rec: 'document', recId: caseOf('id'), audit: 'تعديل مستند قضية' },
  deleteDocument: { rec: 'document', recId: first, audit: 'حذف مستند قضية', severity: 'warning' },
  getDocumentVersions: { rec: 'document', recId: first },
  openDocument: { rec: 'document', recId: caseOf('id'), audit: 'فتح مستند قضية' },
  restoreDocumentVersion: { rec: 'document', recId: caseOf('id'), audit: 'استرجاع إصدار مستند' },
  downloadDocument: { rec: 'document', recId: caseOf('id'), audit: 'تنزيل نسخة من مستند قضية' },
};

// Lists cannot name one case, so a restricted user gets only the rows of their own cases.
const LIST_RULES = new Set(['getAllUpcomingSessions', 'getDailyDocket', 'getCasesByClientId']);

function handle(channel, ...rest) {
  const handler = rest.pop();
  const name = channel.split(':').pop();
  const rule = CASE_RULES[name];
  const scoped = name === 'getAllCases' || name === 'getCaseStatusCounts';
  safeHandle(channel, ...rest, async (event, ...args) => {
    if (rule?.caseId) caseAccess.assertCaseAccess(rule.caseId(args));
    if (rule?.rec) caseAccess.assertRecordAccess(rule.rec, rule.recId(args));
    if (rule?.audit) {
      caseAccess.audit(rule.audit, {
        caseId: rule.caseId ? rule.caseId(args) : null,
        details: rule.rec ? `${rule.rec} #${rule.recId(args)}` : null,
        severity: rule.severity,
      });
    }
    if (scoped) {
      const visibleTo = caseAccess.visibility();
      if (visibleTo) args[0] = { ...(args[0] || {}), visible_to: visibleTo };
    }
    const result = await handler(event, ...args);
    if (LIST_RULES.has(name) && Array.isArray(result)) {
      const allowed = caseAccess.allowedCaseIds();
      if (allowed) return result.filter((row) => allowed.has(row.case_id ?? row.id));
    }
    return result;
  });
}

/**
 * Register Legal Cases IPC Handlers
 */
function registerCasesHandlers() {
  try {
    require('../repositories/cases/sealExisting').sealExistingLegalFields();
  } catch (error) {
    logWarn('Sealing existing legal fields failed:', error.message);
  }
  // القضايا
  handle('cases:getCaseLawyers', () => {
    return casesService.getCaseLawyers();
  });

  handle('cases:getAllCases', (event, filters) => {
    return casesService.getAllCases(filters || {});
  });

  handle('cases:getCaseById', (event, id) => {
    return casesService.getCaseById(id);
  });

  handle('cases:createCase', (event, data) => {
    const session = authService.getCurrentSession();
    // A lawyer limited to their own cases must not create one they cannot open afterwards.
    const lawyer = caseAccess.isRestricted(session) ? { assigned_lawyer_id: data?.assigned_lawyer_id || session?.id } : {};
    const created = casesService.createCase({ ...(data || {}), ...lawyer, user_id: session?.id || null });
    caseAccess.audit('إنشاء قضية', {
      caseId: created?.id,
      details: [created?.is_confidential ? 'سرية' : null, data?.conflict_acknowledged ? 'بعد تأكيد تضارب مصالح' : null].filter(Boolean).join(' · ') || null,
      severity: data?.conflict_acknowledged ? 'warning' : undefined,
    });
    return created;
  });

  handle('cases:updateCase', (event, payload) => {
    const { id, data } = payload || {};
    return casesService.updateCase(id, data || {});
  });

  handle('cases:deleteCase', (event, id) => {
    return casesService.deleteCase(id);
  });

  handle('cases:checkConflicts', (event, data) => {
    return casesService.checkConflicts(data || {});
  });

  handle('cases:searchLegal', (event, query) => {
    return casesService.searchLegal(query, caseAccess.visibility());
  });

  handle('cases:getTrustAccount', (event, customerId) => {
    return casesService.getTrustAccount(customerId);
  });

  handle('cases:withdrawTrust', (event, data) => {
    return casesService.withdrawTrust(data || {}, authService.getCurrentSession()?.id);
  });

  handle('cases:getUnbilledForCase', (event, caseId) => {
    return casesService.getUnbilledForCase(caseId);
  });

  handle('cases:getFeeInvoices', (event, caseId) => {
    return casesService.getFeeInvoices(caseId);
  });

  handle('cases:getFeeInvoice', (event, id) => {
    const invoice = casesService.getFeeInvoice(id);
    caseAccess.assertCaseAccess(invoice.case_id);
    return invoice;
  });

  handle('cases:createFeeInvoice', (event, data) => {
    return casesService.createFeeInvoice(data || {}, authService.getCurrentSession()?.id);
  });

  handle('cases:voidFeeInvoice', (event, id) => {
    caseAccess.assertCaseAccess(casesService.getFeeInvoice(id).case_id);
    caseAccess.audit('إلغاء فاتورة أتعاب', { details: `invoice #${id}`, severity: 'warning' });
    return casesService.voidFeeInvoice(id);
  });

  handle('cases:sendFeeInvoiceToEta', (event, id) => {
    caseAccess.assertCaseAccess(casesService.getFeeInvoice(id).case_id);
    return casesService.sendFeeInvoiceToEta(id);
  });

  handle('cases:getCaseStatusCounts', (event, filters) => {
    return casesService.getCaseStatusCounts(filters || {});
  });

  handle('cases:getCasesSummaryStats', () => {
    return casesService.getCasesSummaryStats(caseAccess.visibility());
  });

  handle('cases:getCasesByClientId', positiveIdSchema, (event, clientId) => {
    return casesService.getCasesByClientId(clientId);
  });

  handle('cases:getLegalClientInteractions', positiveIdSchema, (event, customerId) => {
    return casesService.getLegalClientInteractions(customerId);
  });

  handle('cases:addLegalClientInteraction', (event, data) => {
    return casesService.addLegalClientInteraction(data || {}, {
      id: authService.getCurrentSession()?.id || null,
    });
  });

  handle('cases:getCustomerPowerOfAttorneys', positiveIdSchema, (event, customerId) => {
    return casesService.getCustomerPowerOfAttorneys(customerId);
  });

  handle('cases:createCustomerPowerOfAttorney', createCustomerPowerOfAttorneySchema, (event, payload) => {
    const { customerId, data } = payload || {};
    return casesService.createCustomerPowerOfAttorney(
      customerId,
      data || {},
      authService.getCurrentSession()?.id || null
    );
  });

  handle('cases:updateCustomerPowerOfAttorney', updateCustomerPowerOfAttorneySchema, (event, payload) => {
    const { id, data } = payload || {};
    return casesService.updateCustomerPowerOfAttorney(id, data || {});
  });

  handle('cases:deleteCustomerPowerOfAttorney', positiveIdSchema, (event, id) => {
    return casesService.deleteCustomerPowerOfAttorney(id);
  });

  handle('cases:recordSessionOutcome', (event, payload) => {
    return casesService.recordSessionOutcome(payload?.sessionId, payload?.data, authService.getCurrentSession());
  });

  handle('cases:updateLegalClientProfile', updateLegalClientProfileSchema, (event, payload) => {
    return casesService.updateLegalClientProfile(payload.customerId, payload.profile);
  });

  handle('cases:setLegalClientArchived', (event, payload) => {
    return casesService.setLegalClientArchived(payload?.customerId, payload?.archived === true);
  });

  handle('cases:getLegalClientsOverview', (event, date) => {
    return casesService.getLegalClientsOverview(date, caseAccess.visibility());
  });

  handle('cases:getLawFirmDashboard', (event, date) => {
    const dashboard = casesService.getLawFirmDashboard(date, caseAccess.visibility());
    const allowed = caseAccess.allowedCaseIds();
    if (!allowed) return dashboard;
    // The stats are already scoped in SQL; the row lists are cut to the cases this user may open.
    for (const key of ['todaySessions', 'upcomingSessions', 'financialMovements', 'criticalDeadlines', 'todayTasks']) {
      if (Array.isArray(dashboard[key])) dashboard[key] = dashboard[key].filter((row) => allowed.has(row.case_id));
    }
    return dashboard;
  });

  // الجلسات
  handle('cases:getSessionsByCaseId', (event, caseId) => {
    return casesService.getSessionsByCaseId(caseId);
  });

  handle('cases:getAllUpcomingSessions', (event, filters) => {
    return casesService.getAllUpcomingSessions(filters || {});
  });

  handle('cases:getSessionById', (event, id) => {
    return casesService.getSessionById(id);
  });

  handle('cases:createSession', (event, data) => {
    return casesService.createSession(data || {});
  });

  handle('cases:updateSession', (event, payload) => {
    const { id, data } = payload || {};
    return casesService.updateSession(id, data || {});
  });

  handle('cases:deleteSession', (event, id) => {
    return casesService.deleteSession(id);
  });

  handle('cases:getDailyDocket', (event, date) => {
    return casesService.getDailyDocket(date);
  });

  handle('cases:checkDueCourtSessionReminders', (event, hoursAhead) => {
    return casesService.checkDueCourtSessionReminders(hoursAhead);
  });

  handle('cases:getTasksByCaseId', positiveIdSchema, (event, caseId) => {
    return casesService.getTasksByCaseId(caseId);
  });

  handle('cases:createTask', (event, data) => {
    return casesService.createCaseTask(data || {}, authService.getCurrentSession()?.id || null);
  });

  handle('cases:updateTask', (event, payload) => {
    const { id, data } = payload || {};
    return casesService.updateCaseTask(id, data || {});
  });

  handle('cases:deleteTask', positiveIdSchema, (event, id) => {
    return casesService.deleteCaseTask(id);
  });

  handle('cases:getCaseFinancialBreakdown', (event, caseId) => {
    return casesService.getCaseFinancialBreakdown(caseId);
  });

  handle('cases:printFinancialReceipt', async (event, financialId) => {
    const receiptService = require('../services/caseReceipt.service');
    const html = receiptService.getReceiptHtml(financialId);
    const receiptWindow = new BrowserWindow({
      show: false,
      width: 800,
      height: 900,
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    });
    try {
      await receiptWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
      return await new Promise((resolve, reject) => {
        receiptWindow.webContents.print(
          { silent: false, printBackground: true, pageSize: 'A4' },
          (success, failureReason) => {
            if (!success && failureReason && failureReason !== 'cancelled') {
              reject(new Error(`تعذرت طباعة الإيصال: ${failureReason}`));
              return;
            }
            resolve({ printed: success });
          }
        );
      });
    } finally {
      if (!receiptWindow.isDestroyed()) receiptWindow.close();
    }
  });

  handle('cases:printFeeInvoice', async (event, id) => {
    caseAccess.assertCaseAccess(casesService.getFeeInvoice(id).case_id);
    const html = require('../services/caseReceipt.service').getFeeInvoiceHtml(id);
    const invoiceWindow = new BrowserWindow({
      show: false,
      width: 800,
      height: 900,
      webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
    });
    try {
      await invoiceWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
      return await new Promise((resolve, reject) => {
        invoiceWindow.webContents.print({ silent: false, printBackground: true, pageSize: 'A4' },(success, failureReason) => {
          if (!success && failureReason && failureReason !== 'cancelled') reject(new Error(`تعذرت طباعة الفاتورة: ${failureReason}`));
          else resolve({ printed: success });
        });
      });
    } finally {
      if (!invoiceWindow.isDestroyed()) invoiceWindow.close();
    }
  });

  // المستندات
  handle('cases:getDocumentsByCaseId', (event, caseId) => {
    return casesService.getDocumentsByCaseId(caseId);
  });

  handle('cases:selectDocumentFile', async (event) => {
    const options = {
      title: 'اختيار مستند للقضية',
      properties: ['openFile'],
      filters: [{
        name: 'مستندات وملفات',
        extensions: ['pdf', 'png', 'jpg', 'jpeg', 'doc', 'docx', 'xls', 'xlsx', 'csv', 'rtf', 'txt'],
      }],
    };
    const parent = event?.sender ? BrowserWindow.fromWebContents(event.sender) : null;
    const result = parent
      ? await dialog.showOpenDialog(parent, options)
      : await dialog.showOpenDialog(options);
    if (result.canceled || result.filePaths.length === 0) return { canceled: true };
    const selectedPath = result.filePaths[0];
    pickedFiles.remember(selectedPath);
    return { canceled: false, source_path: selectedPath, file_name: path.basename(selectedPath) };
  });

  // Only a file the user picked in the dialog can be archived (a page cannot name any path on the disk).
  // A save that fails (a missing title, say) gives the pick back so the user can fix the form and press save again.
  const withPickedSource = (data, save) => {
    if (data?.source_path && !pickedFiles.consume(data.source_path)) throw new Error('اختر الملف من نافذة الاختيار مرة تانية');
    try {
      return save();
    } catch (error) {
      if (data?.source_path) pickedFiles.remember(data.source_path);
      throw error;
    }
  };

  handle('cases:createDocument', (event, data) => {
    const created = withPickedSource(data, () => casesService.createDocument({ ...(data || {}), uploaded_by: authService.getCurrentSession()?.id || null }));
    require('../services/legalBackup.service').remindKeyNotSaved();
    return created;
  });

  handle('cases:updateDocument', (event, payload) => {
    const { id, data } = payload || {};
    return withPickedSource(data, () => casesService.updateDocument(id, {
      ...(data || {}),
      uploaded_by: authService.getCurrentSession()?.id || null,
    }));
  });

  handle('cases:deleteDocument', (event, id) => {
    return casesService.deleteDocument(id);
  });

  handle('cases:getDocumentVersions', (event, id) => casesService.getDocumentVersions(id));
  handle('cases:openDocument', (event, payload) => {
    const { id, version } = payload || {};
    return casesService.openDocument(id, version);
  });
  handle('cases:restoreDocumentVersion', (event, payload) => {
    const { id, version } = payload || {};
    return casesService.restoreDocumentVersion(id, version, authService.getCurrentSession()?.id || null);
  });
  handle('cases:downloadDocument', async (event, payload) => {
    const { id, version, fileName } = payload || {};
    if (!id || typeof fileName !== 'string' || !fileName.trim()) {
      throw new Error('بيانات تنزيل المستند غير مكتملة');
    }
    const options = {
      title: 'تنزيل نسخة من مستند القضية',
      defaultPath: path.basename(fileName),
    };
    const parent = event?.sender ? BrowserWindow.fromWebContents(event.sender) : null;
    const result = parent
      ? await dialog.showSaveDialog(parent, options)
      : await dialog.showSaveDialog(options);
    if (result.canceled || !result.filePath) return { canceled: true };
    return casesService.downloadDocument(id, result.filePath, version);
  });

  // الماليات والأمانات
  handle('cases:getFinancialsByCaseId', (event, caseId) => {
    return casesService.getFinancialsByCaseId(caseId);
  });

  handle('cases:createFinancial', (event, data) => {
    return casesService.createFinancial(data || {});
  });

  handle('cases:updateFinancial', (event, payload) => {
    const { id, data } = payload || {};
    return casesService.updateFinancial(id, data || {});
  });

  handle('cases:deleteFinancial', (event, id) => {
    return casesService.deleteFinancial(id);
  });

  // الساعات
  handle('cases:getTimeLogsByCaseId', (event, caseId) => {
    return casesService.getTimeLogsByCaseId(caseId);
  });

  handle('cases:createTimeLog', (event, data) => {
    return casesService.createTimeLog(data || {});
  });

  handle('cases:updateTimeLog', (event, payload) => {
    const { id, data } = payload || {};
    return casesService.updateTimeLog(id, data || {});
  });

  handle('cases:deleteTimeLog', (event, id) => {
    return casesService.deleteTimeLog(id);
  });
}

module.exports = { registerCasesHandlers };
