import { useState, useEffect } from 'react';
import DentalConsentsModal from './DentalConsentsModal.jsx';
import DentalMedicalHistoryModal from './DentalMedicalHistoryModal.jsx';
import * as dentalApi from '../../api/dental.js';
import DentalXrayViewer from './DentalXrayViewer.jsx';
import DentalVisitView from './DentalVisitView.jsx';
import DentalNewVisitModal from './DentalNewVisitModal.jsx';
import { DentalAlertChips, DentalBillingTab, DentalPlanTab, DentalVisitsTab } from './DentalPatientTabs.jsx';
import DentalFilesTab from './DentalFilesTab.jsx';
import DentalChartTab from './DentalChartTab.jsx';
import DentalPatientExport from './DentalPatientExport.jsx';
import DentalTreatmentConsent from './DentalTreatmentConsent.jsx';
import DentalProfileHeader from './DentalProfileHeader.jsx';

/**
 * Dental Patient Profile & Chart View (ملف المريض ورسم الأسنان)
 * متصل مباشرة بقاعدة البيانات الحقيقية SQLite
 */
export default function DentalPatientProfileView({
  patient = {
    id: 1,
    name: 'سارة محمود الشناوي',
    code: 'D-000123',
    age: 32,
    phone: '0100-000-0123',
    balanceDue: 2400,
    lastVisit: '12 نوفمبر 2026',
    nextAppointment: {
      date: 'الأحد 22 نوفمبر',
      time: '11:00 ص',
      chair: 'كرسي 2',
      doctor: 'د. كريم الدالي',
    },
    activePlan: {
      title: 'خطة الفك السفلي والحشوات',
      completedCount: 3,
      totalCount: 8,
      items: [
        { tooth: 36, procedure: 'علاج عصب + تاج زيركون', completed: true },
        { tooth: 46, procedure: 'حشو كومبوزيت', completed: true },
        { tooth: 24, procedure: 'حشو كومبوزيت', completed: true },
      ],
    },
  },
  onNavigate,
  onBack,
}) {
  const patientDbId = patient.rawId || patient.id || 1;

  // Modals state
  const [isConsentsOpen, setIsConsentsOpen] = useState(false);
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const [isXrayOpen, setIsXrayOpen] = useState(false);
  const [isVisitOpen, setIsVisitOpen] = useState(false);
  const [isChairVisitOpen, setIsChairVisitOpen] = useState(false);
  const [isExportOpen, setIsExportOpen] = useState(false);
  const [alertsKey, setAlertsKey] = useState(0);
  const [isTreatmentConsentOpen, setIsTreatmentConsentOpen] = useState(false);

  // Active top tab
  const [activeTab, setActiveTab] = useState('chart'); // 'chart' | 'plan' | 'visits' | 'files' | 'billing'

  // Chart view mode: '3d' | '2d'
  const [chartMode, setChartMode] = useState('2d');
  const [dentitionType, setDentitionType] = useState('permanent'); // 'permanent' | 'deciduous'
  const [numberingSystem, setNumberingSystem] = useState('FDI'); // 'FDI' | 'Universal'
  const [viewAngle, setViewAngle] = useState('frontal'); // 'frontal' | 'upper' | 'lower' | 'right' | 'left'
  const [showHistoryDrawer, setShowHistoryDrawer] = useState(false);

  // Selected tooth for popup inspector
  const [selectedTooth, setSelectedTooth] = useState(36);

  // Tooth status database (live state purely synced with SQLite)
  const [teethData, setTeethData] = useState({});
  const [medicalHistory, setMedicalHistory] = useState(null);
  const [dbToothProcedures, setDbToothProcedures] = useState([]);

  // Load Real Data from SQLite Database
  useEffect(() => {
    let isMounted = true;
    async function fetchRealDatabaseData() {
      try {
        const [chart, history, procedures] = await Promise.all([
          dentalApi.getDentalTeethChart(patientDbId),
          dentalApi.getDentalMedicalHistory(patientDbId),
          dentalApi.getDentalToothProcedures(patientDbId, selectedTooth),
        ]);
        if (isMounted) {
          if (chart) {
            setTeethData(chart);
          }
          if (history) {
            setMedicalHistory(history);
          }
          if (procedures) {
            setDbToothProcedures(procedures);
          }
        }
      } catch (err) {
        console.warn('[Dental] Note loading data from SQLite:', err.message);
      }
    }
    fetchRealDatabaseData();
    return () => { isMounted = false; };
  }, [patientDbId, selectedTooth]);

  // Teeth numbers for FDI
  const upperTeethFDI = [18, 17, 16, 15, 14, 13, 12, 11, 21, 22, 23, 24, 25, 26, 27, 28];
  const lowerTeethFDI = [48, 47, 46, 45, 44, 43, 42, 41, 31, 32, 33, 34, 35, 36, 37, 38];

  const currentToothInfo = teethData[selectedTooth] || {
    status: 'sound',
    nameAr: `سن ${selectedTooth}`,
    surfaces: { occlusal: 'sound', distal: 'sound', mesial: 'sound', buccal: 'sound', lingual: 'sound' },
    history: [],
  };

  // Crisp SVGs for Profile View (Zero Emojis)
const PrintIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <polyline points="6 9 6 2 18 2 18 9" />
    <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
    <rect x="6" y="14" width="12" height="8" />
  </svg>
);

const CalendarIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
    <line x1="16" y1="2" x2="16" y2="6" />
    <line x1="8" y1="2" x2="8" y2="6" />
    <line x1="3" y1="10" x2="21" y2="10" />
  </svg>
);

const ConsentIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M12 19l7-7 3 3-7 7-3-3z" />
    <path d="M18 13l-1.5-7.5L2 2l3.5 14.5L13 18l5-5z" />
    <path d="M2 2l7.586 7.586" />
  </svg>
);

const ToothTabIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M12 2C8.5 2 6 4 6 7c0 3 1.5 7 2 11 .5 3 2 4 4 4s3.5-1 4-4c.5-4 2-8 2-11 0-3-2.5-5-6-5Z" />
  </svg>
);

const PlanTabIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
    <rect x="8" y="2" width="8" height="4" rx="1" ry="1" />
  </svg>
);

const VisitsTabIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="12" cy="12" r="10" />
    <polyline points="12 6 12 12 16 14" />
  </svg>
);

const FilesTabIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
  </svg>
);

const BillingTabIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <rect x="1" y="4" width="22" height="16" rx="2" ry="2" />
    <line x1="1" y1="10" x2="23" y2="10" />
  </svg>
);
  const handleSaveTooth = async (statusOverride, planOverride) => {
    try {
      const updated = {
        ...currentToothInfo,
        status: statusOverride || currentToothInfo.status,
        plan: planOverride || currentToothInfo.plan,
      };
      setTeethData((prev) => ({ ...prev, [selectedTooth]: updated }));
      await dentalApi.saveDentalToothStatus(patientDbId, selectedTooth, updated);
    } catch (e) {
      console.error('Failed to save tooth status to DB:', e);
    }
  };

  return (
    <div className="dental-container" dir="rtl">
      <DentalProfileHeader
        patient={patient}
        patientId={patientDbId}
        alertsKey={alertsKey}
        activeTab={activeTab}
        onTab={setActiveTab}
        onBack={onBack}
        onBook={() => onNavigate?.('appointments')}
        onExport={() => setIsExportOpen(true)}
        onNewVisit={() => setIsVisitOpen(true)}
        onHistory={() => setIsHistoryOpen(true)}
        onConsents={() => setIsConsentsOpen(true)}
        onTreatmentConsent={() => setIsTreatmentConsentOpen(true)}
        onChairVisit={() => setIsChairVisitOpen(true)}
      />

      {isTreatmentConsentOpen && <DentalTreatmentConsent patientId={patientDbId} patientName={patient.name} onClose={() => setIsTreatmentConsentOpen(false)} />}
      {isExportOpen && <DentalPatientExport patientId={patientDbId} onClose={() => setIsExportOpen(false)} />}
      {isVisitOpen && (
        <DentalNewVisitModal
          isOpen={isVisitOpen}
          onClose={() => setIsVisitOpen(false)}
          patient={{ name: patient.name, id: patient.id, rawId: patientDbId, phone: patient.phone }}
          onSaved={() => setIsVisitOpen(false)}
        />
      )}
      {isChairVisitOpen && <DentalVisitView patientId={patientDbId} patientName={patient.name} age={typeof patient.age === 'number' ? patient.age : null} onClose={() => setIsChairVisitOpen(false)} />}
      {isXrayOpen && (
        <DentalXrayViewer patientId={patientDbId} patientName={patient.name} fileNo={patient.id} age={typeof patient.age === 'number' ? patient.age : null} onClose={() => setIsXrayOpen(false)} />
      )}

      {activeTab === 'plan' && <DentalPlanTab patientId={patientDbId} patientName={patient.name} />}
      {activeTab === 'visits' && <DentalVisitsTab patientId={patientDbId} patientName={patient.name} patientPhone={patient.phone} />}
      {activeTab === 'billing' && <DentalBillingTab patientId={patientDbId} patientName={patient.name} />}
      {activeTab === 'files' && <DentalFilesTab patientId={patientDbId} patientName={patient.name} fileNo={patient.id} age={typeof patient.age === 'number' ? patient.age : null} />}

      {activeTab === 'chart' && <DentalChartTab patientId={patientDbId} nextAppointment={patient.nextAppointment} onOpenTab={setActiveTab} />}

      {/* Consents Modal (Image 1) */}
      <DentalConsentsModal
        isOpen={isConsentsOpen}
        onClose={() => setIsConsentsOpen(false)}
        patient={{
          name: patient.name,
          id: patient.id,
          rawId: patientDbId,
          isMinor: typeof patient.age === 'number' && patient.age < 18,
          guardianName: '',
        }}
      />

      {/* Medical History Modal (Image 3) */}
      <DentalMedicalHistoryModal
        isOpen={isHistoryOpen}
        onClose={() => setIsHistoryOpen(false)}
        onSave={() => setAlertsKey((k) => k + 1)}
        patient={{ name: patient.name, id: patient.id, rawId: patientDbId }}
      />
    </div>
  );
}
