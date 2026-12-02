import React from 'react';
import { render } from '@testing-library/react';
import { vi } from 'vitest';
import LegalReportDocument from '../../src/components/legal/LegalReportDocument.jsx';

vi.mock('../../src/contexts/SettingsContext.jsx', () => ({ useSettings: () => ({ settings: {} }) }));

const report = { startDate: '2026-11-01', endDate: '2026-11-30', financialMovements: [], filters: {}, office: {} };

describe('law report watermark', () => {
  it('names who took the report out on the printed page', () => {
    const { container } = render(<LegalReportDocument report={report} stamp="سارة — ١ ديسمبر" />);
    const mark = container.querySelector('.lr-watermark');
    expect(mark).not.toBeNull();
    expect(mark.textContent).toContain('سارة — ١ ديسمبر');
    expect(mark.getAttribute('aria-hidden')).toBe('true');
  });

  it('has no watermark when no stamp is given', () => {
    const { container } = render(<LegalReportDocument report={report} />);
    expect(container.querySelector('.lr-watermark')).toBeNull();
  });
});
