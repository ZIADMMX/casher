import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { listDentalPatients } from '../../api/dental.js';
import { useSettings } from '../../contexts/SettingsContext.jsx';
import { useUser } from '../../contexts/UserContext.jsx';
import Ico from './DentalIcons.jsx';

/** الأوراق المطبوعة: إيصال استلام (رول 80مم)، روشتة A5، كارت موعد، وتقرير طبي A4 — بياخدوا بيانات العيادة من الإعدادات. */

const PAPERS = [
  ['all', 'كل الأوراق', 'عرض سريع للأربعة', null],
  ['rx', 'روشتة', 'A5', '148mm 210mm'],
  ['receipt', 'إيصال استلام', 'ورق حراري 80 مم', '80mm auto'],
  ['card', 'كارت موعد', '5.5 × 9 سم', '90mm 55mm'],
  ['report', 'تقرير طبي', 'A4', 'A4'],
];
const METHODS = ['كاش', 'فيزا', 'محفظة', 'إنستاباي'];
const today = () => new Date().toISOString().slice(0, 10);
const fmtDate = (s) => new Date(`${s}T00:00:00`).toLocaleDateString('ar-EG', { day: 'numeric', month: 'long', year: 'numeric' });
const money = (n) => `${Math.round(Number(n) || 0).toLocaleString('en-US')} ج.م`;

function useQr(text) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    let alive = true;
    QRCode.toDataURL(text, { margin: 0, width: 160 }).then((u) => alive && setSrc(u)).catch(() => alive && setSrc(''));
    return () => { alive = false; };
  }, [text]);
  return src;
}

function Header({ clinic }) {
  return (
    <div className="dental-paper-head">
      <span className="dental-paper-logo"><Ico n="tooth" size={18} /></span>
      <div>
        <b>{clinic.name}</b>
        <small>{[clinic.address, clinic.phone].filter(Boolean).join(' · ')}</small>
      </div>
    </div>
  );
}

function Receipt({ clinic, patient, d, cashier }) {
  const qr = useQr(`${clinic.name}|${d.no}|${d.date}|${d.amount}`);
  const remaining = Math.max((Number(d.balance) || 0) - (Number(d.amount) || 0), 0);
  return (
    <div className="dental-paper dental-paper-receipt">
      <Header clinic={clinic} />
      <dl>
        <dt>إيصال رقم</dt><dd>#{d.no}</dd>
        <dt>التاريخ</dt><dd>{fmtDate(d.date)}</dd>
        <dt>المريض</dt><dd>{patient?.name || '—'}</dd>
      </dl>
      <hr />
      <dl><dt>المدفوع</dt><dd>{money(d.amount)}</dd></dl>
      <p className="dental-paper-total"><span>الإجمالي المدفوع</span><b>{money(d.amount)}</b></p>
      <dl>
        <dt>طريقة الدفع</dt><dd>{d.method}</dd>
        <dt>الباقي على المريض</dt><dd>{money(remaining)}</dd>
        <dt>الكاشير</dt><dd>{cashier}</dd>
      </dl>
      {qr && <img className="dental-paper-qr" src={qr} alt="QR" />}
      <small className="dental-paper-foot">شكرًا لثقتكم، سلامتكم تهمنا.</small>
    </div>
  );
}

function Prescription({ clinic, patient, d, doctor }) {
  const meds = d.meds.filter((m) => m.name.trim());
  return (
    <div className="dental-paper dental-paper-a5">
      <Header clinic={clinic} />
      <div className="dental-paper-strip">
        <span>المريض<b>{patient?.name || '—'}</b></span>
        <span>السن<b>{patient?.age ?? '—'}</b></span>
        <span>التاريخ<b>{fmtDate(d.date)}</b></span>
      </div>
      <h4>الروشتة ℞</h4>
      {meds.map((m, i) => (
        <div key={i} className="dental-paper-med">
          <i>{i + 1}</i>
          <b dir="ltr">{m.name}</b>
          <span>{m.dose}</span>
        </div>
      ))}
      {d.notes && <div className="dental-paper-note"><b>تعليمات</b><span>{d.notes}</span></div>}
      <div className="dental-paper-sign"><span>توقيع الطبيب وختم</span><b>{doctor}</b></div>
      <small className="dental-paper-foot">الروشتة صالحة لمدة 30 يومًا</small>
    </div>
  );
}

function AppointmentCard({ clinic, patient, d }) {
  return (
    <div className="dental-paper dental-paper-card">
      <div className="dental-paper-card-top"><span className="dental-paper-logo"><Ico n="tooth" size={18} /></span><b>{clinic.name}</b></div>
      <small>كارت موعد</small>
      <h3>{patient?.name || '—'}</h3>
      <div className="dental-paper-card-when">
        <span>اليوم<b>{d.date ? new Date(`${d.date}T00:00:00`).toLocaleDateString('ar-EG', { weekday: 'long', day: 'numeric', month: 'long' }) : '—'}</b></span>
        <span>الساعة<b>{d.time}</b></span>
      </div>
      <small>تعالى قبل الميعاد بـ 10 دقايق، ولو مش هتقدر كلمنا قبلها بيوم.</small>
      <small>{clinic.phone}</small>
    </div>
  );
}

function MedicalReport({ clinic, patient, d, doctor }) {
  const qr = useQr(`${clinic.name}|${d.no}|${d.date}`);
  const procs = d.procs.filter((p) => p.name.trim());
  const recs = d.recs.split('\n').map((s) => s.trim()).filter(Boolean);
  return (
    <div className="dental-paper dental-paper-a4">
      <Header clinic={clinic} />
      <div className="dental-paper-title"><h3>تقرير طبي</h3><span>رقم التقرير <b>{d.no}</b> · التاريخ <b>{fmtDate(d.date)}</b></span></div>
      <div className="dental-paper-strip">
        <span>اسم المريض<b>{patient?.name || '—'}</b></span>
        <span>السن<b>{patient?.age ?? '—'}</b></span>
        <span>رقم الملف<b>{patient?.fileNo || '—'}</b></span>
        <span>الطبيب المعالج<b>{doctor}</b></span>
      </div>
      <h4>التشخيص</h4>
      <p>{d.diagnosis || '—'}</p>
      <h4>الإجراءات اللي اتنفذت</h4>
      <table>
        <thead><tr><th>التاريخ</th><th>الإجراء</th><th>السن</th></tr></thead>
        <tbody>{procs.map((p, i) => <tr key={i}><td>{p.date ? fmtDate(p.date) : ''}</td><td>{p.name}</td><td>{p.tooth}</td></tr>)}</tbody>
      </table>
      <h4>التوصيات</h4>
      <ul>{recs.map((r, i) => <li key={i}>{r}</li>)}</ul>
      <small>صدر التقرير بناءً على طلب المريض، وللتقديم للجهات اللي تطلبه، صالح لمدة 30 يومًا من تاريخ الإصدار.</small>
      <div className="dental-paper-a4-foot">
        <div className="dental-paper-sign"><span>ختم العيادة</span></div>
        <div className="dental-paper-sign"><span>توقيع الطبيب</span></div>
        {qr && <figure><img className="dental-paper-qr" src={qr} alt="QR" /><figcaption>امسح للتحقق من التقرير</figcaption></figure>}
      </div>
    </div>
  );
}

export default function DentalPrintedPapers() {
  const { settings } = useSettings();
  const { currentUser } = useUser();
  const clinic = { name: settings?.store_name || 'العيادة', address: settings?.store_address || '', phone: settings?.store_phone || '' };
  const doctor = currentUser?.name || '';

  const [paper, setPaper] = useState('all');
  const [search, setSearch] = useState('');
  const [matches, setMatches] = useState([]);
  const [patient, setPatient] = useState(null);
  const [rx, setRx] = useState({ date: today(), notes: '', meds: [{ name: '', dose: '' }, { name: '', dose: '' }] });
  const [receipt, setReceipt] = useState({ date: today(), amount: '', balance: '', method: METHODS[0], no: Date.now().toString(36).toUpperCase().slice(-6) });
  const [card, setCard] = useState({ date: today(), time: '11:30 ص' });
  const [report, setReport] = useState({
    date: today(), no: `MR-${new Date().getFullYear()}-${String(Date.now()).slice(-4)}`, diagnosis: '',
    procs: [{ date: today(), name: '', tooth: '' }], recs: '',
  });

  useEffect(() => {
    if (patient || !search.trim()) { setMatches([]); return undefined; }
    let alive = true;
    const t = setTimeout(() => {
      Promise.resolve(listDentalPatients({ search: search.trim(), pageSize: 5 }))
        .then((r) => alive && setMatches(r?.patients || [])).catch(() => alive && setMatches([]));
    }, 200);
    return () => { alive = false; clearTimeout(t); };
  }, [search, patient]);

  const pickPatient = (p) => { setPatient(p); setMatches([]); setReceipt((r) => ({ ...r, balance: p.balance || 0 })); };

  const print = () => {
    const size = PAPERS.find(([k]) => k === paper)?.[3];
    if (!size) return;
    const style = document.createElement('style');
    style.textContent = `@page { size: ${size}; margin: 6mm; }`;
    document.head.appendChild(style);
    const cleanup = () => { style.remove(); window.removeEventListener('afterprint', cleanup); };
    window.addEventListener('afterprint', cleanup);
    document.body.classList.add('dental-printing');
    window.print();
    document.body.classList.remove('dental-printing');
  };

  const show = (k) => paper === 'all' || paper === k;
  const setList = (state, setState, key, i, field, value) => setState({ ...state, [key]: state[key].map((row, j) => (j === i ? { ...row, [field]: value } : row)) });

  return (
    <section className="dental-card dental-pp" dir="rtl">
      <div className="dental-pp-grid">
        <div className="dental-pp-sheets dental-print-sheet">
          {show('receipt') && <Receipt clinic={clinic} patient={patient} d={receipt} cashier={doctor} />}
          {show('rx') && <Prescription clinic={clinic} patient={patient} d={rx} doctor={doctor} />}
          {show('card') && <AppointmentCard clinic={clinic} patient={patient} d={card} />}
          {show('report') && <MedicalReport clinic={clinic} patient={patient} d={report} doctor={doctor} />}
        </div>

        <aside className="dental-pp-side">
          <h2>الأوراق المطبوعة</h2>
          <p className="dental-pt-muted">قوالب العيادة الجاهزة للطباعة</p>
          {PAPERS.map(([key, label, sub]) => (
            <button key={key} type="button" className={`dental-pp-item ${paper === key ? 'is-active' : ''}`} onClick={() => setPaper(key)}>
              <b>{label}</b><span className="dental-pt-muted">{sub}</span>
            </button>
          ))}

          <label className="dental-pt-label" style={{ position: 'relative' }}>
            المريض
            {patient ? (
              <span className="dental-search-input" style={{ display: 'flex', justifyContent: 'space-between' }}>{patient.name}
                <button type="button" className="dental-btn-open-file" onClick={() => { setPatient(null); setSearch(''); }}>تغيير</button></span>
            ) : <input className="dental-search-input" placeholder="ابحث عن مريض" value={search} onChange={(e) => setSearch(e.target.value)} />}
            {matches.length > 0 && (
              <div className="dental-pt-dupe" style={{ padding: 6 }}>
                {matches.map((m) => <button key={m.id} type="button" className="dental-lab-pick" onClick={() => pickPatient(m)}>{m.name} · {m.fileNo}</button>)}
              </div>
            )}
          </label>

          {paper === 'receipt' && (
            <div className="dental-pp-form">
              <label className="dental-pt-label">المبلغ المدفوع<input type="number" min="0" className="dental-search-input" value={receipt.amount} onChange={(e) => setReceipt({ ...receipt, amount: e.target.value })} /></label>
              <label className="dental-pt-label">الرصيد قبل الدفع<input type="number" min="0" className="dental-search-input" value={receipt.balance} onChange={(e) => setReceipt({ ...receipt, balance: e.target.value })} /></label>
              <label className="dental-pt-label">طريقة الدفع<select className="dental-search-input" value={receipt.method} onChange={(e) => setReceipt({ ...receipt, method: e.target.value })}>{METHODS.map((m) => <option key={m}>{m}</option>)}</select></label>
            </div>
          )}
          {paper === 'rx' && (
            <div className="dental-pp-form">
              {rx.meds.map((m, i) => (
                <div key={i} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                  <input dir="ltr" className="dental-search-input" placeholder="الدواء" value={m.name} onChange={(e) => setList(rx, setRx, 'meds', i, 'name', e.target.value)} />
                  <input className="dental-search-input" placeholder="الجرعة" value={m.dose} onChange={(e) => setList(rx, setRx, 'meds', i, 'dose', e.target.value)} />
                </div>
              ))}
              <button type="button" className="dental-btn-secondary" onClick={() => setRx({ ...rx, meds: [...rx.meds, { name: '', dose: '' }] })}>+ دواء</button>
              <label className="dental-pt-label">تعليمات<textarea className="dental-search-input" rows={2} value={rx.notes} onChange={(e) => setRx({ ...rx, notes: e.target.value })} /></label>
            </div>
          )}
          {paper === 'card' && (
            <div className="dental-pp-form">
              <label className="dental-pt-label">اليوم<input type="date" className="dental-search-input" value={card.date} onChange={(e) => setCard({ ...card, date: e.target.value })} /></label>
              <label className="dental-pt-label">الساعة<input className="dental-search-input" value={card.time} onChange={(e) => setCard({ ...card, time: e.target.value })} /></label>
            </div>
          )}
          {paper === 'report' && (
            <div className="dental-pp-form">
              <label className="dental-pt-label">التشخيص<textarea className="dental-search-input" rows={3} value={report.diagnosis} onChange={(e) => setReport({ ...report, diagnosis: e.target.value })} /></label>
              {report.procs.map((p, i) => (
                <div key={i} style={{ display: 'grid', gridTemplateColumns: '1fr 2fr 60px', gap: 6 }}>
                  <input type="date" className="dental-search-input" value={p.date} onChange={(e) => setList(report, setReport, 'procs', i, 'date', e.target.value)} />
                  <input className="dental-search-input" placeholder="الإجراء" value={p.name} onChange={(e) => setList(report, setReport, 'procs', i, 'name', e.target.value)} />
                  <input className="dental-search-input" placeholder="السن" value={p.tooth} onChange={(e) => setList(report, setReport, 'procs', i, 'tooth', e.target.value)} />
                </div>
              ))}
              <button type="button" className="dental-btn-secondary" onClick={() => setReport({ ...report, procs: [...report.procs, { date: today(), name: '', tooth: '' }] })}>+ إجراء</button>
              <label className="dental-pt-label">التوصيات (سطر لكل توصية)<textarea className="dental-search-input" rows={3} value={report.recs} onChange={(e) => setReport({ ...report, recs: e.target.value })} /></label>
            </div>
          )}

          <button type="button" className="dental-btn-checkout" disabled={paper === 'all'} onClick={print}>اطبع ورقة <Ico n="print" size={16} /></button>
          <small className="dental-pt-muted">اختار ورقة واحدة عشان تطبعها بمقاسها الصح.</small>
        </aside>
      </div>
    </section>
  );
}
