const dentalRepo = require('../repositories/dental.repository');
const reportExport = require('./dentalReportExport.service');
const { requireAuth, requireAdmin, getCurrentSession } = require('./auth.service');
const crmAdvancedRepo = require('../repositories/crmAdvanced.repository');
const eventBus = require('./eventBus.service');
require('../listeners/customers.listener');
const customersRepo = require('../repositories/customers.repository');
const shiftsRepo = require('../repositories/shifts.repository');

/**
 * Dental Service
 * طبقة الأعمال لعيادة الأسنان
 */

function getPatientMedicalHistory(patientId) {
  if (!patientId) throw new Error('معرف المريض مطلوب');
  return dentalRepo.getMedicalHistory(Number(patientId));
}

function savePatientMedicalHistory(patientId, data) {
  if (!patientId) throw new Error('معرف المريض مطلوب');
  return dentalRepo.saveMedicalHistory(Number(patientId), data || {});
}

function getPatientTeethChart(patientId) {
  if (!patientId) throw new Error('معرف المريض مطلوب');
  return dentalRepo.getTeethChart(Number(patientId));
}

function saveToothStatus(patientId, toothNumber, toothData) {
  if (!patientId || !toothNumber) throw new Error('معرف المريض ورقم السن مطلوبان');
  return dentalRepo.saveToothStatus(Number(patientId), Number(toothNumber), toothData || {});
}

function getToothProcedures(patientId, toothNumber) {
  if (!patientId) throw new Error('معرف المريض مطلوب');
  return dentalRepo.getToothProcedures(Number(patientId), toothNumber ? Number(toothNumber) : null);
}

function addToothProcedure(patientId, data) {
  if (!patientId) throw new Error('معرف المريض مطلوب');
  return dentalRepo.addToothProcedure(Number(patientId), data || {});
}

function getPatientConsents(patientId) {
  if (!patientId) throw new Error('معرف المريض مطلوب');
  return dentalRepo.getConsents(Number(patientId));
}

function saveConsent(patientId, consentType, data) {
  if (!patientId || !consentType) throw new Error('بيانات الموافقة غير مكتملة');
  return dentalRepo.saveConsent(Number(patientId), consentType, data || {});
}

function seedClinicData() {
  return dentalRepo.seedRealisticClinicData();
}

function getRevenueLeakage() {
  return dentalRepo.getRevenueLeakage();
}

function createPatient(data) {
  const session = requireAuth();
  const patient = dentalRepo.createPatient(data);
  // same audit trail + cloud-sync trigger as the generic addCustomer path
  crmAdvancedRepo.recordAudit('customer', patient.id, 'created', { company_id: null, lead_source: 'dental' }, session?.id);
  try { eventBus.emit('customer:saved', { id: patient.id }); } catch { /* sync is best-effort */ }
  return patient;
}

const sessionUser = () => {
  const s = requireAuth();
  return { id: s.id, name: s.name || s.username || s.full_name || '' };
};

module.exports = {
  payDoctorShare: (d) => {
    requireAdmin();
    const u = sessionUser();
    const shift = d?.method === "bank_transfer" ? null : shiftsRepo.getCurrentOpenShift(u.id);
    return dentalRepo.payDoctorShare({ ...d, paidBy: u.name, shiftId: shift?.id, userId: u.id });
  },
  getPatientExport: (d) => { requireAuth(); return dentalRepo.getPatientExport(d); },
  startVisit: (pid) => dentalRepo.startVisit({ patientId: pid, doctorName: sessionUser().name }),
  saveVisitNotes: (id, n) => { requireAuth(); return dentalRepo.saveVisitNotes(id, n); },
  endVisit: (id) => { requireAuth(); return dentalRepo.endVisit(id); },
  listVisitPlan: (pid) => { requireAuth(); return dentalRepo.listVisitPlan(pid); },
  setPlanItemDone: (p) => dentalRepo.setPlanItemDone({ ...p, doctorName: sessionUser().name }),
  getPlan: (id) => { requireAuth(); return dentalRepo.getPlan(id); },
  addPlanItem: (d) => { requireAuth(); return dentalRepo.addPlanItem(d); },
  updatePlanItem: (d) => { requireAuth(); return dentalRepo.updatePlanItem(d); },
  approvePlan: (id, opt) => { requireAuth(); return dentalRepo.approvePlan(id, opt); },
  savePlanTitle: (id, t) => { requireAuth(); return dentalRepo.savePlanTitle(id, t); },
  recordVisit: (d) => dentalRepo.recordVisit({ ...d, doctorName: sessionUser().name }),
  listVisits: (id) => { requireAuth(); return dentalRepo.listVisits(id); },
  getBilling: (id) => { requireAuth(); return dentalRepo.getBilling(id); },
  saveInstallmentPlan: (d) => { requireAuth(); return dentalRepo.saveInstallmentPlan(d); },
  listPatientImages: (id) => { requireAuth(); return dentalRepo.listPatientImages(id); },
  getPatientImage: (id) => { requireAuth(); return dentalRepo.getPatientImage(id); },
  addPatientImage: (d) => { requireAuth(); return dentalRepo.addPatientImage(d); },
  deletePatientImage: (id) => { requireAdmin(); return dentalRepo.deletePatientImage(id); },
  getDoctorShares: (r) => { requireAdmin(); return dentalRepo.getDoctorShares(r); },
  setDoctorDeductLab: (id, v) => { requireAdmin(); return dentalRepo.setDoctorDeductLab(id, v); },
  getDentalSettings: () => { requireAuth(); return dentalRepo.getDentalSettings(); },
  saveDentalSettings: (p) => { requireAdmin(); return dentalRepo.saveDentalSettings(p); },
  listTeam: () => { requireAuth(); return dentalRepo.listTeam(); },
  saveDoctor: (d) => { requireAdmin(); return dentalRepo.saveDoctor(d); },
  saveChair: (d) => { requireAdmin(); return dentalRepo.saveChair(d); },
  getClinicHours: () => { requireAuth(); return dentalRepo.getClinicHours(); },
  saveClinicHours: (d) => { requireAdmin(); return dentalRepo.saveClinicHours(d); },
  logAccess: (p) => { const u = sessionUser(); return dentalRepo.logAccess({ userId: u.id, userName: u.name, patientId: p?.patientId, action: p?.action }); },
  listAccessLog: (n) => { requireAdmin(); return dentalRepo.listAccessLog(n); },
  listRecall: () => { requireAuth(); return dentalRepo.listRecall(); },
  getReportVisits: (r) => { requireAuth(); return dentalRepo.getReportVisits(r); },
  exportReport: (p, parent) => { requireAdmin(); return reportExport.exportReport(p, parent); },
  getTodaySummary: () => { requireAuth(); return dentalRepo.getTodaySummary(); },
  listNotifications: () => dentalRepo.listNotifications(sessionUser().id),
  markNotificationsRead: () => dentalRepo.markNotificationsRead(sessionUser().id),
  listProcedureCatalog: () => { requireAuth(); return dentalRepo.listProcedureCatalog(); },
  saveProcedure: (d) => { requireAdmin(); return dentalRepo.saveProcedure(d); },
  confirmProcedure: (id) => { requireAdmin(); return dentalRepo.confirmProcedure(id); },
  listLabOrders: () => dentalRepo.listLabOrders(),
  createLabOrder: (d) => dentalRepo.createLabOrder(d),
  setLabOrderStatus: (id, s) => dentalRepo.setLabOrderStatus(id, s),
  getClinicReport: (o) => dentalRepo.getClinicReport(o),
  getCashierDues: () => dentalRepo.getCashierDues(),
  getShiftReceipts: (id) => dentalRepo.getShiftReceipts(id),
  listPatients: (o) => dentalRepo.listPatients(o),
  findPatientsByPhone: (p) => dentalRepo.findPatientsByPhone(p),
  createPatient,
  getRevenueLeakage,
  getPatientMedicalHistory,
  savePatientMedicalHistory,
  getPatientTeethChart,
  saveToothStatus,
  getToothProcedures,
  addToothProcedure,
  getPatientConsents,
  saveConsent,
  seedClinicData,
};
