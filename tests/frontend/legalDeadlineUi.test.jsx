import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { vi } from 'vitest';
import { weekendNote, deadlineDueAt, deadlineDefaultReminder, defaultTaskReminder } from '../../src/components/legal/caseDetailsHelpers.jsx';
import LegalDeadlineCountdownBadge from '../../src/components/legal/LegalDeadlineCountdownBadge.jsx';

vi.mock('../../src/api/ai', () => ({ calculateLegalDeadlines: vi.fn() }));

describe('deadline form helpers', () => {
  it('counts from the day after the start: last day = start + days, end of day', () => {
    expect(deadlineDueAt('2030-03-01', 40)).toBe('2030-04-10T23:59');
    expect(deadlineDueAt('2030-03-01', 10)).toBe('2030-03-11T23:59');
  });

  it('returns nothing for a missing start or a bad period', () => {
    expect(deadlineDueAt('', 40)).toBe('');
    expect(deadlineDueAt('2030-03-01', 0)).toBe('');
    expect(deadlineDueAt('2030-03-01', 'abc')).toBe('');
  });

  it('names Friday and Saturday last days, and stays quiet on a working day', () => {
    expect(weekendNote('2030-06-14T23:59')).toContain('الجمعة');
    expect(weekendNote('2030-06-15T23:59')).toContain('السبت');
    expect(weekendNote('2030-06-16T23:59')).toBe('');
    expect(weekendNote('')).toBe('');
  });

  it('a legal deadline reminds a week ahead at 09:00, a normal task the day before', () => {
    expect(deadlineDefaultReminder('2030-04-10T23:59')).toBe('2030-04-03T09:00');
    expect(defaultTaskReminder('2030-04-10T23:59')).toBe('2030-04-09T23:59');
    expect(deadlineDefaultReminder('')).toBe('');
  });
});

describe('deadline countdown badge', () => {
  const base = { isReliable: true, daysRemaining: 12, status: 'SAFE', statutoryDays: 40, verdictDate: '2030-03-01', deadlineDate: '2030-04-10', alertMessage: 'رسالة', legalRule: 'قاعدة' };

  it('shows the days left and opens the details with the extension note', () => {
    render(<LegalDeadlineCountdownBadge initialData={{ ...base, extendedDate: '2030-04-14', extensionReason: 'الجمعة' }} />);
    fireEvent.click(screen.getByRole('button'));
    expect(screen.getByText('متبقي 12 يوم')).toBeTruthy();
    expect(screen.getByText('2030-04-10')).toBeTruthy();
    expect(screen.getByText('2030-04-14')).toBeTruthy();
  });

  it('says the deadline is missed or ends today', () => {
    const { rerender } = render(<LegalDeadlineCountdownBadge initialData={{ ...base, status: 'EXPIRED' }} />);
    expect(screen.getByText('فات الميعاد')).toBeTruthy();
    rerender(<LegalDeadlineCountdownBadge initialData={{ ...base, status: 'EXPIRING_TODAY' }} />);
    expect(screen.getByText('ينتهي اليوم!')).toBeTruthy();
  });

  it('shows nothing once appealed, with no verdict, or when the result is not reliable', () => {
    for (const data of [{ ...base, status: 'APPEAL_SATISFIED' }, { ...base, status: 'NO_VERDICT_YET' }, { ...base, isDismissed: true }, { ...base, isReliable: false }]) {
      const { container, unmount } = render(<LegalDeadlineCountdownBadge initialData={data} />);
      expect(container.firstChild).toBeNull();
      unmount();
    }
  });
});
