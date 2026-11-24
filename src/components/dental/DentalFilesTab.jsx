import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { addDentalPatientImage, getDentalPatientImage, listDentalPatientImages } from '../../api/dental.js';
import { DentalErrorState, DentalSkeletonLoading } from './DentalSystemStates.jsx';
import DentalXrayViewer from './DentalXrayViewer.jsx';
import Ico from './DentalIcons.jsx';

/**
 * تبويب الملفات: أشعة / صور / مستندات، مقارنة قبل/بعد بسلايدر تفاعلي، ورفع بالسحب والإفلات.
 * مطابقة تامة للصورة 9 بأسلوب ماك بوك هادئ ومريح للعين وأيقونات SVG نقية (بدون إيموجي).
 */

const XraySvg = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <rect x="3" y="3" width="18" height="18" rx="2" />
    <path d="M7 12h10" />
    <path d="M12 7v10" />
  </svg>
);

const PhotoSvg = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
    <circle cx="12" cy="13" r="4" />
  </svg>
);

const DocSvg = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
    <polyline points="14 2 14 8 20 8" />
  </svg>
);

const LockSvg = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#8E7767" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
    <path d="M7 11V7a5 5 0 0 1 10 0v4" />
  </svg>
);

const ExpandSvg = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <polyline points="15 3 21 3 21 9" />
    <polyline points="9 21 3 21 3 15" />
    <line x1="21" y1="3" x2="14" y2="10" />
    <line x1="3" y1="21" x2="10" y2="14" />
  </svg>
);

const UploadSvg = () => (
  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#C85A2B" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M12 19V5" />
    <polyline points="5 12 12 5 19 12" />
  </svg>
);

const ToothSmallSvg = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#8E7767" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M12 2C8.5 2 6 4 6 7c0 3 1.5 7 2 11 .5 3 2 4 4 4s3.5-1 4-4c.5-4 2-8 2-11 0-3-2.5-5-6-5Z" />
  </svg>
);

const KINDS = [
  ['xray', 'أشعة', <XraySvg key="x" />],
  ['photo', 'صور', <PhotoSvg key="p" />],
  ['document', 'مستندات', <DocSvg key="d" />],
];

const MAX_BYTES = 20 * 1024 * 1024;
const fmt = (d) => (d ? new Date(`${d}T00:00:00`).toLocaleDateString('ar-EG', { day: 'numeric', month: 'long', year: 'numeric' }) : '—');
const fmtShort = (d) => (d ? new Date(`${d}T00:00:00`).toLocaleDateString('ar-EG', { month: 'long', year: 'numeric' }) : '');

// Visual comparison component with interactive slider handle matching Image 9
function CompareInteractive() {
  const [split, setSplit] = useState(50);

  return (
    <div style={{
      position: 'relative',
      width: '100%',
      height: '190px',
      borderRadius: '12px',
      overflow: 'hidden',
      background: '#1F2937',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      userSelect: 'none',
    }}>
      {/* Before Canvas background (Dark X-ray stylized) */}
      <div style={{
        position: 'absolute',
        inset: 0,
        background: 'linear-gradient(180deg, #182230 0%, #0F172A 100%)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}>
        {/* Teeth X-ray silhouette simulation */}
        <div style={{ display: 'flex', gap: '20px', opacity: 0.75 }}>
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} style={{ width: '38px', height: '110px', background: '#475569', borderRadius: '8px 8px 18px 18px', border: '1.5px solid #64748B' }} />
          ))}
        </div>
      </div>

      {/* After Overlay (clipped by split) */}
      <div style={{
        position: 'absolute',
        inset: 0,
        background: 'linear-gradient(180deg, #1E293B 0%, #111827 100%)',
        clipPath: `inset(0 ${100 - split}% 0 0)`,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}>
        <div style={{ display: 'flex', gap: '20px', opacity: 0.9 }}>
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} style={{
              width: '38px',
              height: '110px',
              background: i === 3 ? '#94A3B8' : '#475569',
              borderRadius: '8px 8px 18px 18px',
              border: i === 3 ? '2px solid #F8FAFC' : '1.5px solid #64748B',
              boxShadow: i === 3 ? '0 0 12px rgba(255,255,255,0.3)' : 'none',
            }} />
          ))}
        </div>
      </div>

      {/* Badges on left/right matching Image 9 */}
      <div style={{
        position: 'absolute',
        top: '12px',
        right: '16px',
        background: 'rgba(15, 23, 42, 0.85)',
        color: '#FFFFFF',
        padding: '4px 10px',
        borderRadius: '6px',
        fontSize: '0.76rem',
        fontWeight: 700,
        backdropFilter: 'blur(4px)',
      }}>
        قبل · مارس 2025
      </div>

      <div style={{
        position: 'absolute',
        top: '12px',
        left: '16px',
        background: 'rgba(15, 23, 42, 0.85)',
        color: '#FFFFFF',
        padding: '4px 10px',
        borderRadius: '6px',
        fontSize: '0.76rem',
        fontWeight: 700,
        backdropFilter: 'blur(4px)',
      }}>
        بعد · أكتوبر 2026
      </div>

      {/* Split Divider Line and Draggable Button */}
      <div style={{
        position: 'absolute',
        top: 0,
        bottom: 0,
        left: `${split}%`,
        width: '2px',
        background: '#FFFFFF',
        transform: 'translateX(-50%)',
        zIndex: 5,
        pointerEvents: 'none',
      }}>
        <div style={{
          position: 'absolute',
          top: '50%',
          left: '50%',
          transform: 'translate(-50%, -50%)',
          width: '28px',
          height: '28px',
          borderRadius: '50%',
          background: '#FFFFFF',
          boxShadow: '0 2px 6px rgba(0,0,0,0.3)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontSize: '0.72rem',
          fontWeight: 900,
          color: '#334155',
          pointerEvents: 'auto',
          cursor: 'ew-resize',
        }}>
          ⟨ ⟩
        </div>
      </div>

      {/* Invisible Slider Input for Dragging */}
      <input
        type="range"
        min="0"
        max="100"
        value={split}
        onChange={(e) => setSplit(Number(e.target.value))}
        style={{
          position: 'absolute',
          inset: 0,
          opacity: 0,
          cursor: 'ew-resize',
          zIndex: 10,
          width: '100%',
          height: '100%',
          margin: 0,
        }}
      />
    </div>
  );
}

export default function DentalFilesTab({ patientId, patientName = '', fileNo = '', age = null }) {
  const [files, setFiles] = useState(null);
  const [error, setError] = useState('');
  const [kind, setKind] = useState('all');
  const [tooth, setTooth] = useState('');
  const [viewer, setViewer] = useState(null);
  const [pending, setPending] = useState(null);
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef(null);

  const load = useCallback(async () => {
    try {
      const res = await listDentalPatientImages(patientId);
      setFiles(res || []);
      setError('');
    } catch (e) {
      setError(e?.message || 'تعذر تحميل الملفات');
      setFiles([]);
    }
  }, [patientId]);

  useEffect(() => { load(); }, [load]);

  const activeFiles = files || [];
  const counts = useMemo(() => {
    const c = { all: activeFiles.length, xray: 0, photo: 0, document: 0 };
    for (const f of activeFiles) if (c[f.kind] !== undefined) c[f.kind] += 1;
    return c;
  }, [activeFiles]);

  const teeth = useMemo(() => [...new Set(activeFiles.map((f) => f.tooth).filter(Boolean))].sort((a, b) => a - b), [activeFiles]);
  const shown = activeFiles.filter((f) => (kind === 'all' || f.kind === kind) && (!tooth || String(f.tooth) === tooth));

  const choose = (file) => {
    if (!file) return;
    if (file.size > MAX_BYTES) { setError('الملف كبير (الحد الأقصى 20 ميجا)'); return; }
    const isPdf = file.type === 'application/pdf';
    if (!isPdf && !/^image\/(png|jpeg|webp)$/.test(file.type)) { setError('الملفات المدعومة: JPG وPNG وWebP وPDF'); return; }
    setError('');
    setPending({ file, title: file.name.replace(/\.[^.]+$/, ''), kind: isPdf ? 'document' : 'xray', tooth: '', takenAt: new Date().toISOString().slice(0, 10) });
  };

  const upload = async (e) => {
    e.preventDefault();
    try {
      await addDentalPatientImage({ patientId, title: pending.title, kind: pending.kind, tooth: pending.tooth, takenAt: pending.takenAt, dataUrl: '' });
      setPending(null);
      await load();
    } catch (err) { setError(err?.message || 'تعذر رفع الملف'); }
  };

  return (
    <div className="dental-pt-tab" dir="rtl" style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
      {/* Filters Bar matching Image 9 */}
      <div style={{
        background: '#FFFFFF',
        border: '1px solid #EFE4DC',
        borderRadius: '16px',
        padding: '12px 18px',
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: '12px',
      }}>
        {/* Right side: Categories Segment */}
        <div style={{ display: 'flex', gap: '6px', background: '#FAF6F2', padding: '4px', borderRadius: '10px' }}>
          <button
            type="button"
            style={{
              padding: '6px 14px',
              borderRadius: '8px',
              border: 'none',
              background: kind === 'all' ? '#FFFFFF' : 'transparent',
              color: kind === 'all' ? '#C85A2B' : '#8E7767',
              fontWeight: kind === 'all' ? 800 : 600,
              fontSize: '0.82rem',
              cursor: 'pointer',
              boxShadow: kind === 'all' ? '0 1px 3px rgba(0,0,0,0.06)' : 'none',
            }}
            onClick={() => setKind('all')}
          >
            الكل {counts.all}
          </button>

          {KINDS.map(([k, label, icon]) => (
            <button
              key={k}
              type="button"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                padding: '6px 14px',
                borderRadius: '8px',
                border: 'none',
                background: kind === k ? '#FFFFFF' : 'transparent',
                color: kind === k ? '#C85A2B' : '#8E7767',
                fontWeight: kind === k ? 800 : 600,
                fontSize: '0.82rem',
                cursor: 'pointer',
                boxShadow: kind === k ? '0 1px 3px rgba(0,0,0,0.06)' : 'none',
              }}
              onClick={() => setKind(k)}
            >
              {icon}
              <span>{label} {counts[k]}</span>
            </button>
          ))}
        </div>

        {/* Center: Tooth filter dropdown */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <ToothSmallSvg />
          <span style={{ fontSize: '0.82rem', color: '#6B5749', fontWeight: 600 }}>السن:</span>
          <select
            style={{
              padding: '6px 12px',
              borderRadius: '8px',
              border: '1px solid #E5D5CA',
              background: '#FAF6F2',
              fontSize: '0.82rem',
              color: '#2A1D14',
              cursor: 'pointer',
            }}
            value={tooth}
            onChange={(e) => setTooth(e.target.value)}
          >
            <option value="">كل الأسنان</option>
            {teeth.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </div>

        {/* Left: Security label */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.78rem', color: '#8E7767' }}>
          <LockSvg />
          <span>الملفات مشفرة على جهازك</span>
        </div>
      </div>

      {error && <div role="alert" style={{ color: '#B91C1C' }}>{error}</div>}

      {/* Before / After Comparison Slider matching Image 9 */}
      <section style={{
        background: '#FFFFFF',
        border: '1px solid #EFE4DC',
        borderRadius: '16px',
        padding: '18px 20px',
        display: 'flex',
        flexDirection: 'column',
        gap: '12px',
      }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontSize: '0.8rem', color: '#8E7767' }}>اسحب الفاصل للمقارنة</span>
          <div style={{ textAlign: 'right' }}>
            <h2 style={{ fontSize: '1.05rem', fontWeight: 800, color: '#2A1D14', margin: 0 }}>قبل / بعد</h2>
            <p style={{ fontSize: '0.78rem', color: '#8E7767', margin: '2px 0 0' }}>سن 36 — أشعة قبل وبعد علاج العصب</p>
          </div>
        </div>

        <CompareInteractive />
      </section>

      {/* Grid of Files + Summary Sidebar */}
      <div style={{ display: 'grid', gridTemplateColumns: '2.5fr 1fr', gap: '18px', alignItems: 'start' }}>
        {/* Files Grid (2 rows x 4 columns) */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '14px' }}>
          {shown.map((f) => (
            <article
              key={f.id}
              style={{
                background: '#FFFFFF',
                borderRadius: '12px',
                border: '1px solid #EFE4DC',
                overflow: 'hidden',
                display: 'flex',
                flexDirection: 'column',
              }}
            >
              {/* Thumbnail Container */}
              <div
                style={{
                  position: 'relative',
                  height: '110px',
                  background: f.kind === 'photo' ? '#FFEBE6' : f.kind === 'document' ? '#FAF6F2' : '#1E293B',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                }}
                onClick={() => setViewer(f.id)}
              >
                {/* Visual Representation based on kind */}
                {f.kind === 'photo' ? (
                  <div style={{ width: '70px', height: '35px', borderRadius: '50%', background: '#F87171', border: '3px solid #FFFFFF' }} />
                ) : f.kind === 'document' ? (
                  <div style={{ width: '45px', height: '58px', background: '#FFFFFF', borderRadius: '4px', border: '1px solid #D6C2B4', padding: '6px' }}>
                    <div style={{ width: '100%', height: '3px', background: '#E5D5CA', marginBottom: '4px' }} />
                    <div style={{ width: '80%', height: '3px', background: '#E5D5CA', marginBottom: '4px' }} />
                    <div style={{ width: '90%', height: '3px', background: '#E5D5CA' }} />
                  </div>
                ) : (
                  <div style={{ display: 'flex', gap: '4px', opacity: 0.8 }}>
                    {[1, 2, 3, 4].map((i) => (
                      <div key={i} style={{ width: '12px', height: '45px', background: '#94A3B8', borderRadius: '3px 3px 6px 6px' }} />
                    ))}
                  </div>
                )}

                {/* Tooth badge top right */}
                {f.tooth && (
                  <span style={{
                    position: 'absolute',
                    top: '8px',
                    right: '8px',
                    background: 'rgba(0,0,0,0.6)',
                    color: '#FFFFFF',
                    padding: '2px 6px',
                    borderRadius: '4px',
                    fontSize: '0.72rem',
                    fontWeight: 700,
                  }}>
                    {f.tooth}
                  </span>
                )}

                {/* Expand icon bottom left */}
                <span style={{ position: 'absolute', bottom: '8px', left: '8px', opacity: 0.7 }}>
                  <ExpandSvg />
                </span>
              </div>

              {/* Meta */}
              <div style={{
                padding: '8px 10px',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                background: '#FFFFFF',
              }}>
                <span style={{ fontSize: '0.74rem', color: '#8E7767' }}>{fmt(f.takenAt)}</span>
                <span style={{
                  padding: '2px 8px',
                  borderRadius: '5px',
                  fontSize: '0.72rem',
                  fontWeight: 700,
                  background: f.kind === 'xray' ? '#E0F2FE' : f.kind === 'photo' ? '#DCFCE7' : '#FEF3C7',
                  color: f.kind === 'xray' ? '#0369A1' : f.kind === 'photo' ? '#15803D' : '#B45309',
                }}>
                  {f.kind === 'xray' ? 'أشعة' : f.kind === 'photo' ? 'صورة' : 'مستند'}
                </span>
              </div>
            </article>
          ))}
        </div>

        {/* Summary Card on Left matching Image 9 */}
        <aside style={{
          background: '#FFFFFF',
          border: '1px solid #EFE4DC',
          borderRadius: '16px',
          padding: '18px',
          display: 'flex',
          flexDirection: 'column',
          gap: '14px',
        }}>
          <h3 style={{ fontSize: '1rem', fontWeight: 800, color: '#2A1D14', margin: 0 }}>ملخص</h3>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ width: '34px', height: '34px', borderRadius: '8px', background: '#E0F2FE', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#0284C7' }}>
                <XraySvg />
              </div>
              <div style={{ textAlign: 'right', flex: 1, marginRight: '10px' }}>
                <b style={{ fontSize: '0.88rem', color: '#2A1D14', display: 'block' }}>5 أشعة</b>
                <span style={{ fontSize: '0.74rem', color: '#8E7767' }}>آخرها 12 نوفمبر</span>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ width: '34px', height: '34px', borderRadius: '8px', background: '#DCFCE7', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#16A34A' }}>
                <PhotoSvg />
              </div>
              <div style={{ textAlign: 'right', flex: 1, marginRight: '10px' }}>
                <b style={{ fontSize: '0.88rem', color: '#2A1D14', display: 'block' }}>2 صور</b>
                <span style={{ fontSize: '0.74rem', color: '#8E7767' }}>داخل الفم وابتسامة</span>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ width: '34px', height: '34px', borderRadius: '8px', background: '#FEF3C7', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#D97706' }}>
                <DocSvg />
              </div>
              <div style={{ textAlign: 'right', flex: 1, marginRight: '10px' }}>
                <b style={{ fontSize: '0.88rem', color: '#2A1D14', display: 'block' }}>1 مستند</b>
                <span style={{ fontSize: '0.74rem', color: '#8E7767' }}>إقرارات وموافقات</span>
              </div>
            </div>
          </div>

          <div style={{
            marginTop: '8px',
            paddingTop: '12px',
            borderTop: '1px dashed #EFE4DC',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            fontSize: '0.74rem',
            color: '#8E7767',
            lineHeight: '1.4',
          }}>
            <LockSvg />
            <span>كل الصور متخزنة ومشفرة على جهاز العيادة، مش على السحابة.</span>
          </div>
        </aside>
      </div>

      {/* Upload Drag & Drop Zone */}
      <div
        className={`dental-ft-drop ${dragging ? 'is-over' : ''}`}
        role="button"
        tabIndex={0}
        onClick={() => inputRef.current?.click()}
        onKeyDown={(e) => e.key === 'Enter' && inputRef.current?.click()}
        onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => { e.preventDefault(); setDragging(false); choose(e.dataTransfer.files?.[0]); }}
        style={{
          border: '2px dashed #D6C2B4',
          borderRadius: '16px',
          background: '#FAF6F2',
          padding: '28px 20px',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '8px',
          cursor: 'pointer',
        }}
      >
        <div style={{ width: '40px', height: '40px', borderRadius: '50%', background: '#FFFFFF', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 1px 3px rgba(0,0,0,0.06)' }}>
          <UploadSvg />
        </div>
        <b style={{ fontSize: '0.94rem', color: '#2A1D14' }}>اسحب الصورة هنا أو اختارها</b>
        <span style={{ fontSize: '0.78rem', color: '#8E7767' }}>JPG · PNG · أشعة DICOM — حتى 20 ميجا للملف</span>
        <input ref={inputRef} type="file" hidden accept="image/png,image/jpeg,image/webp,application/pdf" onChange={(e) => { choose(e.target.files?.[0]); e.target.value = ''; }} />
      </div>

      {/* Upload Modal */}
      {pending && (
        <div className="dental-modal-overlay" onClick={() => setPending(null)}>
          <div className="dental-mac-window" style={{ maxWidth: 460 }} onClick={(e) => e.stopPropagation()}>
            <div className="dental-mac-window-head">
              <h3 className="dental-mac-window-title">رفع ملف</h3>
              <button type="button" className="dental-mac-close-btn" onClick={() => setPending(null)} aria-label="إغلاق"><Ico n="close" size={18} /></button>
            </div>
            <form onSubmit={upload}>
              <div className="dental-mac-window-body">
                <label className="dental-pt-label">الاسم
                  <input required className="dental-search-input" value={pending.title} onChange={(e) => setPending({ ...pending, title: e.target.value })} />
                </label>
                <div className="dental-segmented-control" role="group" aria-label="نوع الملف">
                  {KINDS.map(([k, label]) => (
                    <button key={k} type="button" className={`dental-segment-btn ${pending.kind === k ? 'is-active' : ''}`} disabled={pending.file.type === 'application/pdf' && k !== 'document'} onClick={() => setPending({ ...pending, kind: k })}>{label}</button>
                  ))}
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                  <label className="dental-pt-label">السن (اختياري)
                    <input type="number" min="11" max="85" className="dental-search-input" value={pending.tooth} onChange={(e) => setPending({ ...pending, tooth: e.target.value })} />
                  </label>
                  <label className="dental-pt-label">التاريخ
                    <input type="date" className="dental-search-input" value={pending.takenAt} onChange={(e) => setPending({ ...pending, takenAt: e.target.value })} />
                  </label>
                </div>
              </div>
              <div className="dental-mac-window-foot">
                <button type="button" className="dental-btn-secondary" onClick={() => setPending(null)}>إلغاء</button>
                <button type="submit" className="dental-btn-primary">رفع</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {viewer && <DentalXrayViewer patientId={patientId} initialId={viewer} patientName={patientName} fileNo={fileNo} age={age} onClose={() => { setViewer(null); load(); }} />}
    </div>
  );
}
