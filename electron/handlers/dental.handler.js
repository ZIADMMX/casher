const { safeHandle } = require('./safeHandle');
const { BrowserWindow } = require('electron');
const dentalService = require('../services/dental.service');

/**
 * Dental IPC Handler
 * تسجيل قنوات الـ IPC الآمنة لعيادة الأسنان عبر safeHandle
 */
function registerDentalHandlers() {
  safeHandle('dental:getMedicalHistory', (_event, patientId) => {
    return dentalService.getPatientMedicalHistory(patientId);
  });

  safeHandle('dental:saveMedicalHistory', (_event, payload) => {
    return dentalService.savePatientMedicalHistory(payload?.patientId, payload?.data);
  });

  safeHandle('dental:getTeethChart', (_event, patientId) => {
    return dentalService.getPatientTeethChart(patientId);
  });

  safeHandle('dental:saveToothStatus', (_event, payload) => {
    return dentalService.saveToothStatus(payload?.patientId, payload?.toothNumber, payload?.toothData);
  });

  safeHandle('dental:getToothProcedures', (_event, payload) => {
    return dentalService.getToothProcedures(payload?.patientId, payload?.toothNumber);
  });

  safeHandle('dental:addToothProcedure', (_event, payload) => {
    return dentalService.addToothProcedure(payload?.patientId, payload?.data);
  });

  safeHandle('dental:getConsents', (_event, patientId) => {
    return dentalService.getPatientConsents(patientId);
  });

  safeHandle('dental:saveConsent', (_event, payload) => {
    return dentalService.saveConsent(payload?.patientId, payload?.consentType, payload?.data);
  });

  safeHandle('dental:listPatients', (_event, opts) => dentalService.listPatients(opts));
  safeHandle('dental:findPatientsByPhone', (_event, phone) => dentalService.findPatientsByPhone(phone));
  safeHandle('dental:createPatient', (_event, data) => dentalService.createPatient(data));

  safeHandle('dental:getCashierDues', () => dentalService.getCashierDues());
  safeHandle('dental:getShiftReceipts', (_event, shiftId) => dentalService.getShiftReceipts(shiftId));

  safeHandle('dental:getClinicReport', (_event, range) => dentalService.getClinicReport(range));

  safeHandle('dental:listLabOrders', () => dentalService.listLabOrders());
  safeHandle('dental:createLabOrder', (_event, data) => dentalService.createLabOrder(data));
  safeHandle('dental:setLabOrderStatus', (_event, payload) => dentalService.setLabOrderStatus(payload?.id, payload?.status));

  safeHandle('dental:listProcedureCatalog', () => dentalService.listProcedureCatalog());
  safeHandle('dental:saveProcedure', (_event, data) => dentalService.saveProcedure(data));
  safeHandle('dental:confirmProcedure', (_event, id) => dentalService.confirmProcedure(id));

  safeHandle('dental:getSettings', () => dentalService.getDentalSettings());
  safeHandle('dental:saveSettings', (_event, patch) => dentalService.saveDentalSettings(patch));
  safeHandle('dental:listTeam', () => dentalService.listTeam());
  safeHandle('dental:saveDoctor', (_event, data) => dentalService.saveDoctor(data));
  safeHandle('dental:saveChair', (_event, data) => dentalService.saveChair(data));
  safeHandle('dental:getClinicHours', () => dentalService.getClinicHours());
  safeHandle('dental:saveClinicHours', (_event, days) => dentalService.saveClinicHours(days));
  safeHandle('dental:logAccess', (_event, payload) => dentalService.logAccess(payload));
  safeHandle('dental:listAccessLog', (_event, limit) => dentalService.listAccessLog(limit));
  safeHandle('dental:getReportVisits', (_event, range) => dentalService.getReportVisits(range));
  safeHandle('dental:exportReport', (event, payload) => dentalService.exportReport(payload, BrowserWindow.fromWebContents(event.sender)));
  safeHandle('dental:getTodaySummary', () => dentalService.getTodaySummary());
  safeHandle('dental:listRecall', () => dentalService.listRecall());
  safeHandle('dental:listNotifications', () => dentalService.listNotifications());
  safeHandle('dental:markNotificationsRead', () => dentalService.markNotificationsRead());

  safeHandle('dental:getDoctorShares', (_event, range) => dentalService.getDoctorShares(range));
  safeHandle('dental:setDoctorDeductLab', (_event, payload) => dentalService.setDoctorDeductLab(payload?.id, payload?.deduct));

  safeHandle('dental:listPatientImages', (_event, id) => dentalService.listPatientImages(id));
  safeHandle('dental:getPatientImage', (_event, id) => dentalService.getPatientImage(id));
  safeHandle('dental:addPatientImage', (_event, data) => dentalService.addPatientImage(data));
  safeHandle('dental:deletePatientImage', (_event, id) => dentalService.deletePatientImage(id));

  safeHandle('dental:startVisit', (_event, patientId) => dentalService.startVisit(patientId));
  safeHandle('dental:saveVisitNotes', (_event, payload) => dentalService.saveVisitNotes(payload?.id, payload?.notes));
  safeHandle('dental:endVisit', (_event, id) => dentalService.endVisit(id));
  safeHandle('dental:listVisitPlan', (_event, patientId) => dentalService.listVisitPlan(patientId));
  safeHandle('dental:setPlanItemDone', (_event, payload) => dentalService.setPlanItemDone(payload));

  safeHandle('dental:getPlan', (_event, id) => dentalService.getPlan(id));
  safeHandle('dental:addPlanItem', (_event, data) => dentalService.addPlanItem(data));
  safeHandle('dental:updatePlanItem', (_event, data) => dentalService.updatePlanItem(data));
  safeHandle('dental:approvePlan', (_event, payload) => dentalService.approvePlan(payload?.patientId, payload?.option));
  safeHandle('dental:savePlanTitle', (_event, payload) => dentalService.savePlanTitle(payload?.patientId, payload?.title));
  safeHandle('dental:recordVisit', (_event, data) => dentalService.recordVisit(data));
  safeHandle('dental:listVisits', (_event, id) => dentalService.listVisits(id));
  safeHandle('dental:getBilling', (_event, id) => dentalService.getBilling(id));
  safeHandle('dental:saveInstallmentPlan', (_event, data) => dentalService.saveInstallmentPlan(data));

  safeHandle('dental:getPatientExport', (_event, data) => dentalService.getPatientExport(data));

  safeHandle('dental:payDoctorShare', (_event, data) => dentalService.payDoctorShare(data));

  safeHandle('dental:getRevenueLeakage', () => dentalService.getRevenueLeakage());

  safeHandle('dental:seedClinicData', () => {
    return dentalService.seedClinicData();
  });
}

module.exports = {
  registerDentalHandlers,
};
