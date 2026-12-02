import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { vi } from 'vitest';
import CaseTimeline, { buildCaseEvents, pendingOutcomeSessions } from '../../src/components/legal/CaseTimeline.jsx';
import LegalQuickSearch from '../../src/components/legal/LegalQuickSearch.jsx';
import * as legalApi from '../../src/api/legal.js';

vi.mock('../../src/api/legal.js', () => ({
  searchLegal: vi.fn(),
  getLegalClientsOverview: vi.fn(),
}));

const caseData = {
  sessions: [
    { id: 1, status: 'scheduled', session_date: '2020-01-10T10:00', session_reason: 'مرافعة' },
    { id: 2, status: 'scheduled', session_date: '2099-01-10T10:00', session_reason: 'قادمة' },
    { id: 3, status: 'attended', session_date: '2020-02-10T10:00', session_reason: 'سابقة', decision: 'تأجيل' },
  ],
  documents: [{ id: 5, title: 'صحيفة الدعوى', version: 3, created_at: '2020-03-01 09:00:00' }],
  financials: [{ id: 8, type: 'fee_payment', amount: 1000, date: '2020-04-01 09:00:00', receipt_number: '55' }],
  tasks: [{ id: 9, title: 'مذكرة', status: 'pending', due_at: '2020-05-01T09:00:00' }],
};

describe('case timeline', () => {
  it('merges every kind of event, newest first, and finds sessions still without an outcome', () => {
    const events = buildCaseEvents(caseData);
    expect(events).toHaveLength(6);
    expect(events[0].title).toBe('قادمة');
    expect(pendingOutcomeSessions(caseData).map((s) => s.id)).toEqual([1]);
  });

  it('filters by kind and offers to record the outcome of a past scheduled session', () => {
    const onRecord = vi.fn();
    render(<CaseTimeline caseData={caseData} onRecordOutcome={onRecord} />);
    fireEvent.click(screen.getByRole('button', { name: 'سجّل النتيجة' }));
    expect(onRecord).toHaveBeenCalledWith(expect.objectContaining({ id: 1 }));
    fireEvent.click(screen.getByRole('button', { name: 'مستندات' }));
    expect(screen.getByText('صحيفة الدعوى')).toBeTruthy();
    expect(screen.queryByText('مرافعة')).toBeNull();
  });
});

describe('quick search', () => {
  it('opens on Ctrl+K, finds a case and a client, and opens the case', async () => {
    legalApi.getLegalClientsOverview.mockResolvedValue({ clients: [{ id: 4, name: 'شركة الأفق', phone: '0100', cases_count: 2 }] });
    legalApi.searchLegal.mockResolvedValue([{ id: 11, case_number: '1245 لسنة 2026', client_name: 'شركة الأفق', subject: 'عقد توريد' }]);
    const onNavigate = vi.fn();
    render(<LegalQuickSearch onNavigate={onNavigate} />);
    expect(screen.queryByRole('dialog')).toBeNull();

    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    const input = await screen.findByPlaceholderText('ابحث برقم القضية أو اسم العميل');
    fireEvent.change(input, { target: { value: 'الأفق' } });

    await waitFor(() => expect(screen.getByText('1245 لسنة 2026')).toBeTruthy());
    expect(screen.getAllByText('شركة الأفق').length).toBeGreaterThan(0);

    fireEvent.click(screen.getByText('1245 لسنة 2026'));
    expect(onNavigate).toHaveBeenCalledWith('cases', { caseId: 11 });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('closes on Escape', async () => {
    legalApi.getLegalClientsOverview.mockResolvedValue({ clients: [] });
    render(<LegalQuickSearch onNavigate={() => {}} />);
    fireEvent.keyDown(window, { key: 'k', metaKey: true });
    const input = await screen.findByPlaceholderText('ابحث برقم القضية أو اسم العميل');
    fireEvent.keyDown(input, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
