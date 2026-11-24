import { useCallback, useEffect, useRef, useState } from 'react';
import {
  addDentalPatientImage, deleteDentalPatientImage, getDentalPatientImage, listDentalPatientImages,
} from '../../api/dental.js';
import { useUser } from '../../contexts/UserContext.jsx';
import Ico from './DentalIcons.jsx';

/** عارض الأشعة: صورة واحدة / جنب بعض / سلايدر، مع سطوع وتباين وعكس ألوان وتكبير. الصور بتتحفظ في ملف المريض. */

const MODES = [['single', 'صورة واحدة'], ['side', 'جنب بعض'], ['slider', 'سلايدر']];
const MAX_BYTES = 12 * 1024 * 1024;
const fmt = (d) => (d ? new Date(`${d}T00:00:00`).toLocaleDateString('ar-EG', { day: 'numeric', month: 'long', year: 'numeric' }) : '');
const readFile = (file) => new Promise((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(r.result);
  r.onerror = () => reject(new Error('تعذر قراءة الملف'));
  r.readAsDataURL(file);
});

export default function DentalXrayViewer({ patientId, patientName, fileNo, age, initialId = null, onClose }) {
  const { currentUser } = useUser();
  const [images, setImages] = useState([]);
  const [cache, setCache] = useState({});
  const [selected, setSelected] = useState(null);
  const [compare, setCompare] = useState(null);
  const [mode, setMode] = useState('single');
  const [brightness, setBrightness] = useState(100);
  const [contrast, setContrast] = useState(100);
  const [invert, setInvert] = useState(false);
  const [zoom, setZoom] = useState(100);
  const [split, setSplit] = useState(50);
  const [error, setError] = useState('');
  const fileRef = useRef(null);

  const loadList = useCallback(async (selectId) => {
    try {
      const list = ((await listDentalPatientImages(patientId)) || []).filter((i) => i.kind !== 'document');
      setImages(list);
      setSelected((cur) => selectId || (list.some((i) => i.id === cur) ? cur : list[0]?.id ?? null));
      setError('');
    } catch (e) { setError(e?.message || 'تعذر تحميل الصور'); }
  }, [patientId]);
  useEffect(() => { loadList(initialId); }, [loadList]); // eslint-disable-line react-hooks/exhaustive-deps

  const ensure = useCallback(async (id) => {
    if (!id || cache[id]) return;
    try {
      const img = await getDentalPatientImage(id);
      setCache((c) => ({ ...c, [id]: img.dataUrl }));
    } catch (e) { setError(e?.message || 'تعذر فتح الصورة'); }
  }, [cache]);
  useEffect(() => { ensure(selected); }, [selected, ensure]);
  useEffect(() => { if (mode !== 'single') ensure(compare); }, [mode, compare, ensure]);
  useEffect(() => { // default comparison: the next-older image
    if (images.length > 1 && (compare == null || compare === selected)) setCompare(images.find((i) => i.id !== selected)?.id ?? null);
  }, [images, selected, compare]);
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const upload = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > MAX_BYTES) { setError('الصورة كبيرة (الحد الأقصى 12 ميجا)'); return; }
    try {
      const dataUrl = await readFile(file);
      const res = await addDentalPatientImage({
        patientId, title: file.name.replace(/\.[^.]+$/, '') || 'أشعة', takenAt: new Date().toISOString().slice(0, 10), dataUrl,
      });
      await loadList(res.id);
    } catch (err) { setError(err?.message || 'تعذر رفع الصورة'); }
  };
  const remove = async (img) => {
    if (!window.confirm(`حذف «${img.title}» نهائيًا؟`)) return;
    try { await deleteDentalPatientImage(img.id); await loadList(); } catch (err) { setError(err?.message || 'تعذر الحذف'); }
  };
  const reset = () => { setBrightness(100); setContrast(100); setInvert(false); setZoom(100); };
  const print = () => {
    document.body.classList.add('dental-printing');
    window.print();
    document.body.classList.remove('dental-printing');
  };

  const current = images.find((i) => i.id === selected);
  const other = images.find((i) => i.id === compare);
  const filter = `brightness(${brightness}%) contrast(${contrast}%)${invert ? ' invert(1)' : ''}`;
  const imgStyle = { filter, transform: `scale(${zoom / 100})` };

  return (
    <div className="dental-xr" dir="rtl" role="dialog" aria-label="عارض الأشعة">
      <header className="dental-xr-head">
        <button type="button" className="dental-mac-close-btn" onClick={onClose} aria-label="إغلاق"><Ico n="close" size={18} /></button>
        <button type="button" className="dental-btn-secondary" onClick={print} disabled={!current}>اطبع <Ico n="print" size={16} /></button>
        <span className="dental-pt-muted">{current && fmt(current.takenAt)}</span>
        {current && <span className="dental-badge dental-badge-waiting"><Ico n="image" size={15} /> {current.title}</span>}
        <div className="dental-xr-patient"><b>{patientName}</b><span className="dental-pt-muted">{[age != null && `${age} سنة`, fileNo].filter(Boolean).join(' · ')}</span></div>
        <button type="button" className="dental-btn-secondary" onClick={onClose}>رجوع لملف المريض <Ico n="chevron" size={16} /></button>
      </header>

      <div className="dental-xr-body">
        <aside className="dental-card dental-xr-side">
          <b>طريقة العرض</b>
          <div className="dental-segmented-control" role="tablist">
            {MODES.map(([k, label]) => (
              <button key={k} type="button" role="tab" aria-selected={mode === k} className={`dental-segment-btn ${mode === k ? 'is-active' : ''}`}
                disabled={k !== 'single' && images.length < 2} onClick={() => setMode(k)}>{label}</button>
            ))}
          </div>

          <label className="dental-xr-slider">
            <span className="dental-xr-slider-label">السطوع</span><span className="dental-xr-val">{brightness}%</span>
            <span className="dental-xr-slider-row"><Ico n="sun" size={18} />
              <input type="range" min="30" max="200" value={brightness} style={{ '--pct': `${((brightness - 30) / 170) * 100}%` }} onChange={(e) => setBrightness(Number(e.target.value))} /></span>
          </label>
          <label className="dental-xr-slider">
            <span className="dental-xr-slider-label">التباين</span><span className="dental-xr-val">{contrast}%</span>
            <span className="dental-xr-slider-row"><Ico n="contrast" size={18} />
              <input type="range" min="30" max="250" value={contrast} style={{ '--pct': `${((contrast - 30) / 220) * 100}%` }} onChange={(e) => setContrast(Number(e.target.value))} /></span>
          </label>
          <label className="dental-xr-switch">
            <span>اعكس الألوان</span>
            <input type="checkbox" role="switch" checked={invert} onChange={() => setInvert((v) => !v)} />
          </label>
          <button type="button" className="dental-xr-reset" onClick={reset}><Ico n="reset" size={16} /> رجّع الضبط الأصلي</button>

          {mode !== 'single' && images.length > 1 && (
            <label className="dental-pt-label">قارن مع
              <select className="dental-search-input" value={compare ?? ''} onChange={(e) => setCompare(Number(e.target.value))}>
                {images.filter((i) => i.id !== selected).map((i) => <option key={i.id} value={i.id}>{i.title} · {fmt(i.takenAt)}</option>)}
              </select>
            </label>
          )}

          <b>صور المريض</b>
          {images.map((i) => (
            <div key={i.id} className={`dental-xr-thumb ${i.id === selected ? 'is-active' : ''}`}>
              <button type="button" onClick={() => setSelected(i.id)}>
                <span className="dental-xr-thumb-img">{(i.thumb || cache[i.id]) ? <img src={i.thumb || cache[i.id]} alt="" /> : <Ico n="image" size={22} />}</span>
                <span><b>{i.title}</b><small>{fmt(i.takenAt)}</small></span>
              </button>
              {currentUser?.role === 'admin' && <button type="button" className="dental-xr-del" onClick={() => remove(i)} aria-label={`حذف ${i.title}`}><Ico n="trash" size={18} /></button>}
            </div>
          ))}
          <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={upload} />
          <button type="button" className="dental-btn-primary" onClick={() => fileRef.current?.click()}><Ico n="plus" size={16} strokeWidth={2.4} /> إضافة صورة</button>
          {error && <span role="alert" style={{ color: '#B91C1C', fontSize: '0.82rem' }}>{error}</span>}
        </aside>

        <section className="dental-xr-stage dental-print-sheet">
          {!current && <p className="dental-xr-empty">لسه مفيش صور للمريض ده. اضغط «إضافة صورة» وارفع أشعة.</p>}
          {current && mode === 'single' && cache[selected] && (
            <div className="dental-xr-pane"><img src={cache[selected]} alt={current.title} style={imgStyle} /></div>
          )}
          {current && mode === 'side' && (
            <div className="dental-xr-split">
              <div className="dental-xr-pane"><img src={cache[selected]} alt={current.title} style={imgStyle} /><span className="dental-xr-tag">{fmt(current.takenAt)}</span></div>
              <div className="dental-xr-pane">{other && cache[compare] && <img src={cache[compare]} alt={other.title} style={imgStyle} />}{other && <span className="dental-xr-tag">{fmt(other.takenAt)}</span>}</div>
            </div>
          )}
          {current && mode === 'slider' && cache[selected] && (
            <div className="dental-xr-pane dental-xr-slide">
              {other && cache[compare] && <img src={cache[compare]} alt={other.title} style={imgStyle} />}
              <img src={cache[selected]} alt={current.title} style={{ ...imgStyle, clipPath: `inset(0 ${100 - split}% 0 0)` }} className="dental-xr-top" />
              <input type="range" min="0" max="100" value={split} onChange={(e) => setSplit(Number(e.target.value))} className="dental-xr-range" aria-label="مقارنة الصورتين" />
            </div>
          )}
          {current && mode === 'single' && <span className="dental-xr-tag">بعد · {fmt(current.takenAt)}</span>}

          <div className="dental-xr-zoom">
            <button type="button" onClick={() => setZoom((z) => Math.max(z - 25, 50))} aria-label="تصغير"><Ico n="zoomOut" size={20} /></button>
            <span>{zoom}%</span>
            <button type="button" onClick={() => setZoom((z) => Math.min(z + 25, 400))} aria-label="تكبير"><Ico n="zoomIn" size={20} /></button>
            <i className="dental-xr-zoom-sep" />
            <button type="button" onClick={() => setZoom(100)}><Ico n="fit" size={17} /> ملاءمة</button>
          </div>
        </section>
      </div>
    </div>
  );
}
