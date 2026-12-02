import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { vi } from 'vitest';
import CaseDetailsModal from '../../src/components/legal/CaseDetailsModal.jsx';
import * as legalApi from '../../src/api/legal.js';
import * as feedback from '../../src/components/legal/legalFeedback.jsx';

vi.mock('../../src/api/legal.js', () => {
  const available = (fn) => Object.assign(fn, { isAvailable: () => true });
  return {
    getCaseById: available(vi.fn()),
    getCaseFinancialBreakdown: available(vi.fn(async () => null)),
    printCaseFinancialReceipt: vi.fn(async () => ({ printed: true })),
  };
});
vi.mock('../../src/components/legal/CaseBillingPanel.jsx', () => ({ default: () => null }));
vi.mock('../../src/components/legal/CaseProfitabilityCard.jsx', () => ({ default: () => null }));
vi.mock('../../src/components/legal/legalFeedback.jsx', async (importOriginal) => ({
  ...(await importOriginal()),
  legalError: vi.fn(),
}));

const financials = [
  { id: 8, type: 'retainer_deposit', amount: 1000, date: '2026-01-01 09:00:00', receipt_number: 'R-1' },
  { id: 9, type: 'court_fee', amount: 200, date: '2026-01-02 09:00:00', receipt_number: null },
];

async function openFeesTab() {
  legalApi.getCaseById.mockResolvedValue({ id: 1, case_number: '1 لسنة 2026', sessions: [], tasks: [], documents: [], financials });
  render(<CaseDetailsModal caseId={1} initialTab="financials" onClose={() => {}} />);
  await screen.findAllByRole('button', { name: 'طباعة إيصال' });
}

describe('case money tab: receipt printing', () => {
  beforeEach(() => vi.clearAllMocks());

  it('every transaction row has its own print button that sends that transaction', async () => {
    await openFeesTab();
    const buttons = screen.getAllByRole('button', { name: 'طباعة إيصال' });
    expect(buttons).toHaveLength(2);
    fireEvent.click(buttons[1]);
    await waitFor(() => expect(legalApi.printCaseFinancialReceipt).toHaveBeenCalledWith(9));
  });

  it('a failed print tells the user instead of failing silently', async () => {
    legalApi.printCaseFinancialReceipt.mockRejectedValueOnce(new Error('لا توجد طابعة'));
    await openFeesTab();
    fireEvent.click(screen.getAllByRole('button', { name: 'طباعة إيصال' })[0]);
    await waitFor(() => expect(feedback.legalError).toHaveBeenCalledWith(expect.stringContaining('لا توجد طابعة')));
  });
});
