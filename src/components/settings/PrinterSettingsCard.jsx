import { useEffect, useState } from 'react';
import { useSettings } from '../../contexts/SettingsContext.jsx';
import * as printingApi from '../../api/printing.js';

const TEST_SALE = {
  saleId: 'TEST',
  customerName: 'تجربة الطباعة',
  items: [
    { productName: 'صنف تجريبي بإسم طويل نسبيًا', quantity: 2, unitPrice: 25 },
    { productName: 'صنف تاني', quantity: 1, unitPrice: 10.5 },
  ],
  subtotal: 60.5,
  discount: 0,
  total: 60.5,
};

// Receipt printer, paper width, cash-drawer pin and auto-cut. Until this card existed the
// cashier printed on whatever Windows default printer was set, with no way to pick or test one.
export default function PrinterSettingsCard() {
  const { settings, saveSettings } = useSettings();
  const [printer, setPrinter] = useState('');
  const [paper, setPaper] = useState('80mm');
  const [pin, setPin] = useState('2');
  const [autoCut, setAutoCut] = useState(true);
  const [printers, setPrinters] = useState([]);
  const [busy, setBusy] = useState('');
  const [feedback, setFeedback] = useState(null);

  useEffect(() => {
    setPrinter(settings.thermal_printer_name || '');
    setPaper(settings.receipt_paper_size === '58mm' ? '58mm' : '80mm');
    setPin(String(settings.cash_drawer_pin) === '5' ? '5' : '2');
    setAutoCut(settings.receipt_auto_cut !== '0');
  }, [settings.thermal_printer_name, settings.receipt_paper_size, settings.cash_drawer_pin, settings.receipt_auto_cut]);

  useEffect(() => {
    Promise.resolve(printingApi.getPrinters.ifAvailable())
      .then((list) => setPrinters(Array.isArray(list) ? list.map((p) => p.name) : []))
      .catch(() => {});
  }, []);

  async function handleSave() {
    setBusy('save');
    const res = await saveSettings({
      thermal_printer_name: printer,
      receipt_paper_size: paper,
      cash_drawer_pin: pin,
      receipt_auto_cut: autoCut ? '1' : '0',
    });
    setBusy('');
    setFeedback(res?.success
      ? { type: 'success', text: 'تم حفظ إعدادات الطباعة' }
      : { type: 'error', text: res?.error || 'تعذر حفظ إعدادات الطباعة' });
  }

  // Tests use the values on screen, so the owner can try a printer before saving it.
  async function runTest(kind) {
    setBusy(kind);
    setFeedback(null);
    try {
      if (kind === 'receipt') {
        await printingApi.printReceipt(TEST_SALE, {
          printerName: printer || undefined,
          paperSize: paper,
          cashDrawerPin: Number(pin),
          cutPaper: autoCut,
          openCashDrawer: false,
        });
        setFeedback({ type: 'success', text: 'اتبعتت فاتورة تجريبية للطابعة. اتأكد إن العربي والعرض والقص مظبوطين.' });
      } else {
        await printingApi.openCashDrawer({ printerName: printer || undefined, cashDrawerPin: Number(pin) });
        setFeedback({ type: 'success', text: 'اتبعت أمر فتح الدرج. لو ما فتحش جرّب الدبوس التاني (5).' });
      }
    } catch (err) {
      setFeedback({ type: 'error', text: err?.message || 'فشلت التجربة' });
    } finally {
      setBusy('');
    }
  }

  return (
    <div style={{ background: '#FFFFFF', borderRadius: '16px', border: '1px solid #E2E8F0', padding: '24px', boxShadow: '0 2px 10px rgba(0,0,0,0.03)' }}>
      <h3 style={{ fontSize: '18px', fontWeight: '800', color: '#1E293B', marginBottom: '8px', display: 'flex', alignItems: 'center', gap: '8px' }}>
        <span>🖨️</span> طابعة الفاتورة والدرج
      </h3>
      <p style={{ color: '#64748B', fontSize: '13px', margin: '0 0 16px 0' }}>
        اختار طابعة الكاشير وعرض الورق، وجرّب قبل أول بيع. من غير طابعة محددة بتظهر نافذة الطباعة مع كل فاتورة.
      </p>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
        <label style={{ gridColumn: '1 / -1' }}>
          <span className="form-label">طابعة الفاتورة</span>
          <select className="form-input" value={printer} aria-label="طابعة الفاتورة" onChange={(e) => setPrinter(e.target.value)}>
            <option value="">اسأل عن الطابعة مع كل فاتورة (نافذة الطباعة)</option>
            {[...new Set([printer, ...printers].filter(Boolean))].map((name) => (
              <option key={name} value={name}>{name}</option>
            ))}
          </select>
          {printer && !printers.includes(printer) && printers.length > 0 && (
            <span className="form-helper" role="alert" style={{ color: '#DC2626' }}>
              الطابعة دي مش ظاهرة دلوقتي في ويندوز. اتأكد إنها متوصلة ومتعرّفة.
            </span>
          )}
        </label>

        <label>
          <span className="form-label">عرض الورق</span>
          <select className="form-input" value={paper} aria-label="عرض الورق" onChange={(e) => setPaper(e.target.value)}>
            <option value="80mm">80 مم (الأشهر)</option>
            <option value="58mm">58 مم</option>
          </select>
        </label>

        <label>
          <span className="form-label">دبوس درج الكاش</span>
          <select className="form-input" value={pin} aria-label="دبوس درج الكاش" onChange={(e) => setPin(e.target.value)}>
            <option value="2">دبوس 2 (الافتراضي)</option>
            <option value="5">دبوس 5</option>
          </select>
        </label>

        <label style={{ gridColumn: '1 / -1', display: 'flex', alignItems: 'center', gap: '8px' }}>
          <input type="checkbox" checked={autoCut} onChange={(e) => setAutoCut(e.target.checked)} />
          <span>قص الورق تلقائيًا بعد كل فاتورة</span>
        </label>
        <span className="form-helper" style={{ gridColumn: '1 / -1', marginTop: '-6px' }}>
          لو الطابعة بتقص لوحدها من إعدادات الدرايفر، شيل العلامة عشان ما يطلعش ورق فاضي.
        </span>
      </div>

      <div style={{ display: 'flex', gap: '10px', marginTop: '14px', flexWrap: 'wrap' }}>
        <button type="button" className="primary-btn" disabled={busy !== ''} onClick={handleSave}>
          {busy === 'save' ? 'جارٍ الحفظ...' : 'حفظ إعدادات الطباعة'}
        </button>
        <button type="button" className="secondary-btn" disabled={busy !== ''} onClick={() => runTest('receipt')}>
          {busy === 'receipt' ? 'جارٍ الطباعة...' : 'طباعة فاتورة تجريبية'}
        </button>
        <button type="button" className="secondary-btn" disabled={busy !== '' || !printer} onClick={() => runTest('drawer')}>
          {busy === 'drawer' ? 'جارٍ الفتح...' : 'تجربة فتح الدرج'}
        </button>
      </div>
      {feedback && (
        <p role={feedback.type === 'error' ? 'alert' : 'status'} style={{ marginTop: '10px', color: feedback.type === 'error' ? '#DC2626' : '#16A34A' }}>
          {feedback.text}
        </p>
      )}
    </div>
  );
}
