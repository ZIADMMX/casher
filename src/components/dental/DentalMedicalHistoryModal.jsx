import { useEffect, useState } from 'react';
import * as dentalApi from '../../api/dental.js';
import Ico from './DentalIcons.jsx';

/**
 * Dental Medical History Modal (التاريخ المرضي)
 * مطابقة تامة للصورة 6: الحساسية، الأمراض المزمنة، الأدوية، الحمل/الرضاعة، وملاحظات الطبيب
 * جمالية ماك بوك دافئة بلون الخوخ وتيراكوتا #C85A2B وأيقونات SVG نقية
 */

// Crisp SVG Icons (Zero Emojis)
const AlertIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#DC2626" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z" />
    <line x1="12" y1="9" x2="12" y2="13" />
    <line x1="12" y1="17" x2="12.01" y2="17" />
  </svg>
);

const HeartIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#D97706" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z" />
  </svg>
);

const PillIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#C85A2B" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="m10.5 20.5 10-10a4.95 4.95 0 1 0-7-7l-10 10a4.95 4.95 0 1 0 7 7Z" />
    <path d="m8.5 8.5 7 7" />
  </svg>
);

const PregnantIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#C85A2B" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="12" cy="5" r="3" />
    <path d="M9 22v-6c0-1.66 1.34-3 3-3s3 1.34 3 3v6" />
    <path d="M15 13a4 4 0 0 0 2-3.5c0-2-1.5-3.5-5-3.5" />
  </svg>
);

const NotesIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#C85A2B" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
    <rect x="8" y="2" width="8" height="4" rx="1" ry="1" />
  </svg>
);

const LockIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#8E7767" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
    <path d="M7 11V7a5 5 0 0 1 10 0v4" />
  </svg>
);

export default function DentalMedicalHistoryModal({
  isOpen,
  onClose,
  patient = { name: 'سارة محمود الشناوي', id: 'D-000123' },
  initialData = {},
  onSave,
}) {
  const [allergies, setAllergies] = useState([]);
  const [newAllergy, setNewAllergy] = useState('');
  const [loadError, setLoadError] = useState('');

  const [chronicDiseases, setChronicDiseases] = useState({
    diabetes: false,
    bloodPressure: false,
    heart: false,
    bloodThinning: false,
    liver: false,
    kidney: false,
  });

  const [medications, setMedications] = useState([]);
  const [newMedication, setNewMedication] = useState('');

  const [isPregnantOrNursing, setIsPregnantOrNursing] = useState(false);
  const [doctorNotes, setDoctorNotes] = useState('');

  const patientKey = patient.rawId || patient.id;
  useEffect(() => {
    if (!isOpen || !patientKey) return undefined;
    let alive = true;
    setLoadError('');
    Promise.resolve(dentalApi.getDentalMedicalHistory(patientKey)).then((h) => {
      if (!alive || !h) return;
      setAllergies(h.allergies || []);
      setChronicDiseases(h.chronicDiseases || { diabetes: false, bloodPressure: false, heart: false, bloodThinning: false, liver: false, kidney: false });
      setMedications(h.medications || []);
      setIsPregnantOrNursing(Boolean(h.isPregnantOrNursing));
      setDoctorNotes(h.doctorNotes || '');
    }).catch((e) => alive && setLoadError(e?.message || 'تعذر تحميل التاريخ المرضي'));
    return () => { alive = false; };
  }, [isOpen, patientKey]);

  if (!isOpen) return null;

  const handleAddAllergy = () => {
    if (!newAllergy.trim()) return;
    if (!allergies.includes(newAllergy.trim())) {
      setAllergies([...allergies, newAllergy.trim()]);
    }
    setNewAllergy('');
  };

  const handleRemoveAllergy = (tag) => {
    setAllergies(allergies.filter((a) => a !== tag));
  };

  const handleAddMedication = () => {
    if (!newMedication.trim()) return;
    if (!medications.includes(newMedication.trim())) {
      setMedications([...medications, newMedication.trim()]);
    }
    setNewMedication('');
  };

  const handleRemoveMedication = (med) => {
    setMedications(medications.filter((m) => m !== med));
  };

  const toggleDisease = (key) => {
    setChronicDiseases((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleSave = async () => {
    const payload = {
      allergies,
      chronicDiseases,
      medications,
      isPregnantOrNursing,
      doctorNotes,
    };
    try {
      await dentalApi.saveDentalMedicalHistory(patientKey, payload);
    } catch (e) {
      setLoadError(e?.message || 'تعذر حفظ التاريخ المرضي');
      return;
    }
    onSave?.(payload);
    onClose();
  };

  return (
    <div className="dental-modal-overlay" onClick={onClose} dir="rtl">
      <div className="dental-mac-window" style={{ maxWidth: '620px' }} onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className="dental-mac-window-head" style={{ borderBottom: '1px solid #EFE4DC', padding: '14px 20px', position: 'relative' }}>
          <div style={{ textAlign: 'center', width: '100%' }}>
            <h3 className="dental-mac-window-title" style={{ fontSize: '1.18rem', fontWeight: 800, color: '#2A1D14', margin: 0 }}>التاريخ المرضي</h3>
            <p className="dental-mac-window-subtitle" style={{ fontSize: '0.84rem', color: '#8E7767', marginTop: '3px', margin: 0 }}>
              {patient.name} · {patient.id}
            </p>
          </div>
          <button type="button" className="dental-mac-close-btn" onClick={onClose} style={{ position: 'absolute', left: '16px', top: '16px' }}>
            <Ico n="close" size={18} />
          </button>
        </div>

        {/* Modal Body */}
        <div className="dental-mac-window-body" style={{ maxHeight: '580px', padding: '18px 22px', display: 'flex', flexDirection: 'column', gap: '14px', background: '#FAF6F2' }}>
          {/* Section 1: Allergies */}
          <div style={{
            background: '#FFFFFF',
            border: '1px solid #EFE4DC',
            borderRadius: '14px',
            padding: '14px 16px',
            display: 'flex',
            flexDirection: 'column',
            gap: '10px',
          }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ width: '32px', height: '32px', borderRadius: '8px', background: '#FEE2E2', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <AlertIcon />
              </div>
              <div style={{ textAlign: 'right', flex: 1, marginRight: '10px' }}>
                <b style={{ fontSize: '0.92rem', color: '#2A1D14' }}>الحساسية</b>
                <p style={{ fontSize: '0.76rem', color: '#8E7767', margin: 0 }}>أي حاجة بتسبّب رد فعل للمريض</p>
              </div>
            </div>

            {/* Active Allergies Badges */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
              {allergies.map((allergy) => (
                <span
                  key={allergy}
                  style={{
                    background: '#FEE2E2',
                    color: '#B91C1C',
                    border: '1px solid #FECACA',
                    borderRadius: '8px',
                    padding: '4px 10px',
                    fontSize: '0.82rem',
                    fontWeight: 700,
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                  }}
                >
                  <button
                    type="button"
                    onClick={() => handleRemoveAllergy(allergy)}
                    style={{ border: 'none', background: 'transparent', color: '#B91C1C', cursor: 'pointer', padding: 0, fontWeight: 900, fontSize: '0.78rem' }}
                  >
                    <Ico n="close" size={18} />
                  </button>
                  {allergy}
                </span>
              ))}
            </div>

            {/* Add Allergy Input */}
            <div style={{ display: 'flex', gap: '8px', marginTop: '2px' }}>
              <button
                type="button"
                onClick={handleAddAllergy}
                style={{
                  padding: '7px 16px',
                  borderRadius: '8px',
                  border: '1px solid #E5D5CA',
                  background: '#FFFFFF',
                  color: '#6B5749',
                  fontSize: '0.82rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  transition: 'background 0.15s ease',
                }}
              >
                + إضافة
              </button>
              <input
                type="text"
                value={newAllergy}
                onChange={(e) => setNewAllergy(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleAddAllergy()}
                placeholder="اكتب الحساسية واضغط Enter"
                style={{
                  flex: 1,
                  padding: '7px 14px',
                  borderRadius: '8px',
                  border: '1px solid #E5D5CA',
                  fontSize: '0.84rem',
                  background: '#FFFFFF',
                  outline: 'none',
                }}
              />
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.76rem', color: '#8E7767' }}>
              <span>شائعة:</span>
              <button
                type="button"
                onClick={() => !allergies.includes('مخدر موضعي') && setAllergies([...allergies, 'مخدر موضعي'])}
                style={{
                  border: '1px dashed #D6C2B4',
                  background: '#FAF6F2',
                  color: '#C85A2B',
                  borderRadius: '6px',
                  padding: '3px 10px',
                  fontSize: '0.76rem',
                  cursor: 'pointer',
                  fontWeight: 600,
                }}
              >
                + مخدر موضعي
              </button>
            </div>
          </div>

          {/* Section 2: Chronic Diseases */}
          <div style={{
            background: '#FFFFFF',
            border: '1px solid #EFE4DC',
            borderRadius: '14px',
            padding: '14px 16px',
            display: 'flex',
            flexDirection: 'column',
            gap: '10px',
          }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ width: '32px', height: '32px', borderRadius: '8px', background: '#FEF3C7', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <HeartIcon />
              </div>
              <div style={{ textAlign: 'right', flex: 1, marginRight: '10px' }}>
                <b style={{ fontSize: '0.92rem', color: '#2A1D14' }}>الأمراض المزمنة</b>
                <p style={{ fontSize: '0.76rem', color: '#8E7767', margin: 0 }}>علّم اللي ينطبق</p>
              </div>
            </div>

            {/* 3x2 Grid matching Image 6 RTL: Top (سكر, ضغط, قلب), Bottom (سيولة دم, كبد, كلى) */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '10px', marginTop: '4px' }}>
              {[
                { key: 'diabetes', label: 'سكر' },
                { key: 'bloodPressure', label: 'ضغط' },
                { key: 'heart', label: 'قلب' },
                { key: 'bloodThinning', label: 'سيولة دم' },
                { key: 'liver', label: 'كبد' },
                { key: 'kidney', label: 'كلى' },
              ].map(({ key, label }) => {
                const isSelected = chronicDiseases[key];
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => toggleDisease(key)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '9px 12px',
                      borderRadius: '10px',
                      border: `1.5px solid ${isSelected ? '#F59E0B' : '#E5D5CA'}`,
                      background: isSelected ? '#FEF9C3' : '#FFFFFF',
                      color: isSelected ? '#854D0E' : '#6B5749',
                      fontSize: '0.88rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                      transition: 'all 0.15s ease',
                    }}
                  >
                    <span>{label}</span>
                    <span style={{
                      width: '18px',
                      height: '18px',
                      borderRadius: '5px',
                      border: `1.5px solid ${isSelected ? '#D97706' : '#C2AEA0'}`,
                      background: isSelected ? '#D97706' : '#FFFFFF',
                      color: '#FFFFFF',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '0.7rem',
                      fontWeight: 900,
                    }}>
                      {isSelected && <Ico n="check" size={14} />}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Section 3: Current Medications */}
          <div style={{
            background: '#FFFFFF',
            border: '1px solid #EFE4DC',
            borderRadius: '14px',
            padding: '14px 16px',
            display: 'flex',
            flexDirection: 'column',
            gap: '10px',
          }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ width: '32px', height: '32px', borderRadius: '8px', background: '#FEEFEA', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <PillIcon />
              </div>
              <div style={{ textAlign: 'right', flex: 1, marginRight: '10px' }}>
                <b style={{ fontSize: '0.92rem', color: '#2A1D14' }}>الأدوية الحالية</b>
                <p style={{ fontSize: '0.76rem', color: '#8E7767', margin: 0 }}>الاسم والجرعة لو معروفة</p>
              </div>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
              {medications.map((med) => (
                <span
                  key={med}
                  style={{
                    background: '#FFF5EF',
                    color: '#C85A2B',
                    border: '1px solid #F6D6C4',
                    borderRadius: '8px',
                    padding: '4px 10px',
                    fontSize: '0.82rem',
                    fontWeight: 700,
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                  }}
                >
                  <button
                    type="button"
                    onClick={() => handleRemoveMedication(med)}
                    style={{ border: 'none', background: 'transparent', color: '#C85A2B', cursor: 'pointer', padding: 0, fontWeight: 900, fontSize: '0.78rem' }}
                  >
                    <Ico n="close" size={18} />
                  </button>
                  {med}
                </span>
              ))}
            </div>

            <div style={{ display: 'flex', gap: '8px', marginTop: '2px' }}>
              <button
                type="button"
                onClick={handleAddMedication}
                style={{
                  padding: '7px 16px',
                  borderRadius: '8px',
                  border: '1px solid #E5D5CA',
                  background: '#FFFFFF',
                  color: '#6B5749',
                  fontSize: '0.82rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                + إضافة
              </button>
              <input
                type="text"
                value={newMedication}
                onChange={(e) => setNewMedication(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleAddMedication()}
                placeholder="اكتب اسم الدواء واضغط Enter"
                style={{
                  flex: 1,
                  padding: '7px 14px',
                  borderRadius: '8px',
                  border: '1px solid #E5D5CA',
                  fontSize: '0.84rem',
                  background: '#FFFFFF',
                  outline: 'none',
                }}
              />
            </div>
          </div>

          {/* Section 4: Pregnancy / Nursing */}
          <div style={{
            background: '#FFFFFF',
            border: '1px solid #EFE4DC',
            borderRadius: '14px',
            padding: '12px 16px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <span style={{ fontSize: '0.84rem', color: '#6B5749', fontWeight: 700 }}>
                {isPregnantOrNursing ? 'نعم' : 'لا'}
              </span>
              <button
                type="button"
                onClick={() => setIsPregnantOrNursing(!isPregnantOrNursing)}
                style={{
                  width: '42px',
                  height: '24px',
                  borderRadius: '12px',
                  border: 'none',
                  background: isPregnantOrNursing ? '#C85A2B' : '#E5E7EB',
                  position: 'relative',
                  cursor: 'pointer',
                  transition: 'background 0.2s',
                  padding: 0,
                }}
              >
                <span style={{
                  position: 'absolute',
                  top: '2px',
                  right: isPregnantOrNursing ? '20px' : '2px',
                  width: '20px',
                  height: '20px',
                  borderRadius: '50%',
                  background: '#FFFFFF',
                  boxShadow: '0 1px 3px rgba(0,0,0,0.2)',
                  transition: 'right 0.2s',
                }} />
              </button>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', textAlign: 'right' }}>
              <div>
                <b style={{ fontSize: '0.92rem', color: '#2A1D14', display: 'block' }}>حامل / مرضعة</b>
                <span style={{ fontSize: '0.76rem', color: '#8E7767' }}>بيأثر على الأشعة والأدوية والمخدر</span>
              </div>
              <div style={{ width: '32px', height: '32px', borderRadius: '8px', background: '#FEEFEA', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <PregnantIcon />
              </div>
            </div>
          </div>

          {/* Section 5: Doctor Notes */}
          <div style={{
            background: '#FFFFFF',
            border: '1px solid #EFE4DC',
            borderRadius: '14px',
            padding: '14px 16px',
            display: 'flex',
            flexDirection: 'column',
            gap: '8px',
          }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ width: '32px', height: '32px', borderRadius: '8px', background: '#FEEFEA', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <NotesIcon />
              </div>
              <div style={{ textAlign: 'right', flex: 1, marginRight: '10px' }}>
                <b style={{ fontSize: '0.92rem', color: '#2A1D14' }}>ملاحظة</b>
                <p style={{ fontSize: '0.76rem', color: '#8E7767', margin: 0 }}>أي حاجة تانية الطبيب لازم يعرفها</p>
              </div>
            </div>

            <textarea
              rows={2}
              value={doctorNotes}
              onChange={(e) => setDoctorNotes(e.target.value)}
              placeholder="اكتب ملاحظة..."
              style={{
                width: '100%',
                padding: '9px 12px',
                borderRadius: '8px',
                border: '1px solid #E5D5CA',
                fontSize: '0.84rem',
                color: '#2A1D14',
                fontFamily: 'inherit',
                boxSizing: 'border-box',
                resize: 'none',
                background: '#FFFFFF',
              }}
            />
          </div>
        </div>

        {/* Modal Footer */}
        {loadError && <div role="alert" style={{ color: '#B91C1C', padding: '0 20px 8px', fontSize: '0.84rem' }}>{loadError}</div>}
        <div className="dental-mac-window-footer" style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          padding: '14px 22px',
          borderTop: '1px solid #EFE4DC',
          background: '#FFFFFF',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.78rem', color: '#8E7767' }}>
            <LockIcon />
            <span>البيانات دي مشفرة وبتظهر للأطباء بس</span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <button
              type="button"
              className="dental-btn"
              onClick={onClose}
              style={{
                padding: '8px 18px',
                borderRadius: '8px',
                border: '1px solid #E5D5CA',
                background: '#FFFFFF',
                color: '#6B5749',
                fontSize: '0.86rem',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              إلغاء
            </button>
            <button
              type="button"
              onClick={handleSave}
              style={{
                padding: '8px 22px',
                borderRadius: '8px',
                border: 'none',
                background: '#C85A2B',
                color: '#FFFFFF',
                fontSize: '0.86rem',
                fontWeight: 700,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                boxShadow: '0 1px 3px rgba(200,90,43,0.3)',
              }}
            >
              <Ico n="check" size={16} /> حفظ
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
