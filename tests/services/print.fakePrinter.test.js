// End-to-end printing against a fake network printer: real sockets, real ESC/POS bytes.
jest.mock('../../electron/services/logger.service', () => ({ logError: jest.fn() }));

const printService = require('../../electron/services/print.service');
const { startFakePrinter, deadPort } = require('../helpers/fakePrinter');

const SALE = {
  saleId: 777,
  customerName: 'عميل تجربة',
  items: [
    { productName: 'تيشيرت', quantity: 2, unitPrice: 150 },
    { productName: 'بنطلون', quantity: 1, unitPrice: 350, modifiers: [{ name: 'مقاس 32' }] },
  ],
  subtotal: 650,
  discount: 50,
  total: 600,
};

let printer;
beforeEach(async () => { printer = await startFakePrinter(); });
afterEach(() => printer.close());

const target = () => ({ ip: printer.ip, port: printer.port, timeout: 1500 });
const types = () => printer.events().map((e) => e.type).filter((t) => ['init', 'drawer', 'cut'].includes(t));

describe('cash drawer', () => {
  test('kicks pin 2 by default', async () => {
    await printService.openCashDrawer(target());
    await printer.idle();
    expect(printer.events().filter((e) => e.type === 'drawer')).toEqual([{ type: 'drawer', pin: 2 }]);
  });

  test('kicks pin 5 when the drawer is wired to it', async () => {
    await printService.openCashDrawer({ ...target(), cashDrawerPin: 5 });
    await printer.idle();
    expect(printer.events().filter((e) => e.type === 'drawer')).toEqual([{ type: 'drawer', pin: 5 }]);
  });

  test('a printer that is off gives the cashier a readable error, not a hang', async () => {
    const port = await deadPort();
    await expect(printService.openCashDrawer({ ip: '127.0.0.1', port, timeout: 1500 }))
      .rejects.toThrow('تعذر الاتصال بالطابعة');
  });

  test('a printer that drops the connection does not leave the sale stuck', async () => {
    const flaky = await startFakePrinter({ mode: 'reset' });
    try {
      // Either outcome is fine; what matters is that it settles (no hanging promise).
      await Promise.race([
        printService.openCashDrawer({ ip: flaky.ip, port: flaky.port, timeout: 1500 }).catch(() => 'rejected'),
        new Promise((_, no) => setTimeout(() => no(new Error('hung')), 4000)),
      ]);
    } finally {
      await flaky.close();
    }
  });
});

describe('receipt on the roll', () => {
  test('cash sale: starts clean, kicks the drawer, prints the sale, then cuts last', async () => {
    await printService.printReceipt(SALE, { ...target(), openCashDrawer: true, cutPaper: true, storeName: 'محل التجربة' });
    await printer.idle();

    expect(types()).toEqual(['init', 'drawer', 'cut']);
    const text = printer.printedText();
    expect(text).toContain('محل التجربة');
    expect(text).toContain('777');
    expect(text).toContain('2 x 150 = 300 EGP');
    expect(text).toContain('مقاس 32');
    expect(text).toContain('TOTAL: 600 EGP');
    // Order on the wire: the drawer opens before the text, the cut comes after it.
    const order = printer.events().map((e) => e.type);
    expect(order.indexOf('drawer')).toBeLessThan(order.indexOf('text'));
    expect(order.lastIndexOf('cut')).toBeGreaterThan(order.lastIndexOf('text'));
  });

  test('card sale: the drawer stays shut', async () => {
    await printService.printReceipt(SALE, { ...target(), openCashDrawer: false, cutPaper: true });
    await printer.idle();
    expect(types()).toEqual(['init', 'cut']);
  });

  test('auto-cut switched off in settings: no cut command at all', async () => {
    await printService.printReceipt(SALE, { ...target(), openCashDrawer: false, cutPaper: false });
    await printer.idle();
    expect(types()).toEqual(['init']);
  });

  test('pin 5 setting reaches the printer on a receipt', async () => {
    await printService.printReceipt(SALE, { ...target(), openCashDrawer: true, cashDrawerPin: 5 });
    await printer.idle();
    expect(printer.events().find((e) => e.type === 'drawer')).toEqual({ type: 'drawer', pin: 5 });
  });

  test('two receipts in a row arrive whole and in order', async () => {
    await printService.printReceipt({ ...SALE, saleId: 1 }, { ...target(), openCashDrawer: false });
    await printer.idle(1);
    await printService.printReceipt({ ...SALE, saleId: 2 }, { ...target(), openCashDrawer: false });
    await printer.idle(2);
    expect(types()).toEqual(['init', 'cut', 'init', 'cut']);
    const text = printer.printedText();
    expect(text.indexOf('رقم 1')).toBeLessThan(text.indexOf('رقم 2'));
  });

  test('the till shape (db column names) prints the same totals', async () => {
    await printService.printReceipt({
      id: 9,
      total_amount: 120,
      items: [{ product_name: 'قهوة', quantity: 3, unit_price: 40 }],
    }, { ...target(), openCashDrawer: false });
    await printer.idle();
    expect(printer.printedText()).toContain('3 x 40 = 120 EGP');
    expect(printer.printedText()).toContain('TOTAL: 120 EGP');
  });

  test('printer off: the sale fails loudly so the cashier can fall back', async () => {
    const port = await deadPort();
    await expect(printService.printReceipt(SALE, { ip: '127.0.0.1', port, timeout: 1500 }))
      .rejects.toThrow('تعذر الاتصال بالطابعة');
  });
});

describe('known gap on real hardware', () => {
  // Real thermal printers do not understand UTF-8: without a codepage (ESC t) the Arabic prints
  // as garbage. This test passes while the gap exists and goes red once it is fixed, so whoever
  // fixes it deletes `.failing` and keeps the check.
  test.failing('Arabic text is sent in a codepage the printer can print', async () => {
    await printService.printReceipt(SALE, { ...target(), openCashDrawer: false });
    await printer.idle();
    const events = printer.events();
    const hasArabic = events.some((e) => e.type === 'text' && /[؀-ۿ]/.test(e.value));
    const selectedCodepage = events.some((e) => e.type === 'codepage');
    expect(hasArabic && !selectedCodepage).toBe(false);
  });
});
