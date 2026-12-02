import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { vi } from 'vitest';
import CaseDetailsModal from '../../src/components/legal/CaseDetailsModal.jsx';
import * as legalApi from '../../src/api/legal.js';

vi.mock('../../src/api/legal.js', () => {
  const available = (fn) => Object.assign(fn, { isAvailable: () => true });
  return {
    getCaseById: available(vi.fn()),
    getCaseFinancialBreakdown: available(vi.fn(async () => null)),
    selectCaseDocumentFile: vi.fn(),
    createCaseDocument: vi.fn(async () => ({})),
    getCaseDocumentVersions: vi.fn(),
    restoreCaseDocumentVersion: vi.fn(async () => ({})),
    openCaseDocument: vi.fn(async () => ({})),
    downloadCaseDocument: vi.fn(async () => ({})),
  };
});
vi.mock('../../src/components/legal/CaseBillingPanel.jsx', () => ({ default: () => null }));
vi.mock('../../src/components/legal/CaseProfitabilityCard.jsx', () => ({ default: () => null }));
vi.mock('../../src/components/legal/legalFeedback.jsx', async (importOriginal) => ({
  ...(await importOriginal()),
  legalConfirm: vi.fn(async () => true),
}));

const doc = { id: 5, title: 'صحيفة الدعوى', doc_type: 'pleading', version: 2, file_path: 'C:\\x\\case-1\\a.pdf', file_size: 2048, created_at: '2026-01-01 09:00:00' };
const versions = [
  { id: 12, document_id: 5, version: 2, created_at: '2026-02-01 09:00:00' },
  { id: 11, document_id: 5, version: 1, created_at: '2026-01-01 09:00:00' },
];

async function openDocumentsTab() {
  legalApi.getCaseById.mockResolvedValue({ id: 1, case_number: '1 لسنة 2026', sessions: [], tasks: [], financials: [], documents: [doc] });
  render(<CaseDetailsModal caseId={1} initialTab="documents" onClose={() => {}} />);
  await screen.findByText(/صحيفة الدعوى/);
}

describe('case documents tab', () => {
  beforeEach(() => vi.clearAllMocks());

  it('lists the archived documents with their current version', async () => {
    await openDocumentsTab();
    expect(screen.getByText(/النسخة 2/)).toBeTruthy();
  });

  it('opens the version history and restores an old version, the current one has no restore button', async () => {
    legalApi.getCaseDocumentVersions.mockResolvedValue(versions);
    await openDocumentsTab();
    fireEvent.click(screen.getByRole('button', { name: 'النسخ' }));
    await screen.findByText('سجل النسخ');
    expect(screen.getAllByRole('button', { name: 'استعادة كنسخة جديدة' })).toHaveLength(1);

    legalApi.getCaseById.mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'استعادة كنسخة جديدة' }));
    await waitFor(() => expect(legalApi.restoreCaseDocumentVersion).toHaveBeenCalledWith(5, 1));
    await waitFor(() => expect(legalApi.getCaseById).toHaveBeenCalled()); // list reloads after the restore
  });

  it('opens and downloads a chosen version', async () => {
    legalApi.getCaseDocumentVersions.mockResolvedValue(versions);
    await openDocumentsTab();
    fireEvent.click(screen.getByRole('button', { name: 'النسخ' }));
    await screen.findByText('سجل النسخ');
    fireEvent.click(screen.getAllByRole('button', { name: 'فتح' })[1]);
    await waitFor(() => expect(legalApi.openCaseDocument).toHaveBeenCalledWith(5, 1));
    fireEvent.click(screen.getAllByRole('button', { name: 'تنزيل' })[2]);
    await waitFor(() => expect(legalApi.downloadCaseDocument).toHaveBeenCalledWith(5, 'a.pdf', 1));
  });

  it('shows the error when opening fails', async () => {
    legalApi.openCaseDocument.mockRejectedValueOnce(new Error('الملف المؤرشف غير موجود على الجهاز'));
    await openDocumentsTab();
    fireEvent.click(screen.getByRole('button', { name: 'فتح / معاينة' }));
    expect((await screen.findByRole('alert')).textContent).toContain('الملف المؤرشف غير موجود');
  });

  it('archiving needs a title and a picked file, then sends both to the archive', async () => {
    legalApi.selectCaseDocumentFile.mockResolvedValue({ canceled: false, source_path: 'D:\\in\\deed.pdf', file_name: 'deed.pdf' });
    await openDocumentsTab();
    fireEvent.click(screen.getByRole('button', { name: '+ أرشفة مستند جديد' }));
    fireEvent.change(screen.getByPlaceholderText(/عريضة افتتاح الدعوى/), { target: { value: 'عقد' } });
    fireEvent.click(screen.getByRole('button', { name: 'حفظ بالأرشيف' }));
    expect(legalApi.createCaseDocument).not.toHaveBeenCalled(); // no file yet

    fireEvent.click(screen.getByRole('button', { name: 'اختيار ملف من الجهاز' }));
    await screen.findByText('deed.pdf');
    fireEvent.click(screen.getByRole('button', { name: 'حفظ بالأرشيف' }));
    await waitFor(() => expect(legalApi.createCaseDocument).toHaveBeenCalledWith(
      expect.objectContaining({ case_id: 1, title: 'عقد', source_path: 'D:\\in\\deed.pdf' }),
    ));
  });
});
