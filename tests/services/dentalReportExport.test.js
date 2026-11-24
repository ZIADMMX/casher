const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const ExcelJS = require('exceljs');

let mockSavePath = null;
jest.mock('electron', () => ({
  dialog: { showSaveDialog: jest.fn(async () => (mockSavePath ? { canceled: false, filePath: mockSavePath } : { canceled: true })) },
  BrowserWindow: jest.fn(),
}));
jest.mock('../../electron/repositories/dental.repository', () => ({
  getClinicReport: jest.fn(({ doctor }) => ({
    from: '2026-11-01', to: '2026-12-01', doctor,
    current: { totals: { revenue: 5000, visits: 4, noShowRate: 20, profit: 4200 } },
    deltas: { revenue: 10, visits: null, noShowRate: -1.5, profit: 5 },
    byDoctor: [{ name: 'د. كريم', amount: 3000 }],
    procedures: [{ name: 'حشو', amount: 2000 }],
    trend: [{ month: 'نوفمبر', plans: 100, missed: 50, dues: 25 }],
  })),
  getReportVisits: jest.fn(() => [
    { day: '2026-11-02', patient: 'سارة', doctor: 'د. كريم', chair: 'كرسي 1', service: 'حشو', price: 700, status: 'completed' },
  ]),
  getRevenueLeakage: jest.fn(() => [{ id: 'pending_balances', count: 1, amount: 300, patients: [{ id: 1, name: 'محمود', phone: '010', amount: 300, lastAt: '2026-10-30 10:00:00' }] }]),
}));

const { exportReport } = require('../../electron/services/dentalReportExport.service');

describe('dental report export', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dental-report-'));
  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

  test('writes a real xlsx with the report sheets and the visit rows', async () => {
    mockSavePath = path.join(dir, 'report.xlsx');
    const res = await exportReport({ from: '2026-11-01', to: '2026-12-01', format: 'xlsx' });
    expect(res).toEqual({ canceled: false, path: mockSavePath, rows: 1 });

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.readFile(mockSavePath);
    expect(wb.worksheets.map((w) => w.name)).toEqual(['الملخص', 'الإيراد حسب الطبيب', 'أكثر الإجراءات', 'اتجاه فلوس بتضيع', 'الزيارات', 'فلوس بتضيع']);
    expect(wb.getWorksheet('الملخص').getRow(5).getCell(2).value).toBe(5000);
    expect(wb.getWorksheet('الزيارات').getRow(2).getCell(2).value).toBe('سارة');
    expect(wb.getWorksheet('فلوس بتضيع').getRow(2).getCell(2).value).toBe('محمود');
  });

  test('cancelling the save dialog writes nothing', async () => {
    mockSavePath = null;
    expect(await exportReport({ from: '2026-11-01', to: '2026-12-01' })).toEqual({ canceled: true });
  });

  test('rejects a malformed period before touching the disk', async () => {
    mockSavePath = path.join(dir, 'bad.xlsx');
    await expect(exportReport({ from: 'x', to: 'y' })).rejects.toThrow('فترة التقرير غير صالحة');
    expect(fs.existsSync(mockSavePath)).toBe(false);
  });

  test('per-doctor export skips the clinic-wide leak sheet', async () => {
    mockSavePath = path.join(dir, 'doc.xlsx');
    await exportReport({ from: '2026-11-01', to: '2026-12-01', doctor: 'د. كريم' });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.readFile(mockSavePath);
    expect(wb.getWorksheet('فلوس بتضيع')).toBeUndefined();
  });
});
