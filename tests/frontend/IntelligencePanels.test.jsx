import React from 'react';
import { render, screen } from '@testing-library/react';
import { vi } from 'vitest';
import ShiftRiskPanel from '../../src/components/shifts/ShiftRiskPanel.jsx';
import GymPeakHoursPanel from '../../src/components/reports/GymPeakHoursPanel.jsx';
import * as aiApi from '../../src/api/ai.js';

const method = (fn, available = true) => Object.assign(fn, { isAvailable: () => available });
vi.mock('../../src/api/ai.js', () => ({
  evaluateShiftTheftRisk: Object.assign(vi.fn(), { isAvailable: vi.fn(() => true) }),
  evaluateGymPeakHours: Object.assign(vi.fn(), { isAvailable: vi.fn(() => true) }),
}));

beforeEach(() => {
  aiApi.evaluateShiftTheftRisk.mockReset();
  aiApi.evaluateShiftTheftRisk.isAvailable.mockReturnValue(true);
  aiApi.evaluateGymPeakHours.mockReset();
  aiApi.evaluateGymPeakHours.isAvailable.mockReturnValue(true);
});

describe('ShiftRiskPanel', () => {
  it('shows the level, score and each alert for the shift', async () => {
    aiApi.evaluateShiftTheftRisk.mockResolvedValue({
      isReliable: true, riskScore: 65, riskLevel: 'HIGH',
      alerts: [{ type: 'DRAWER_NO_SALE_EXCESSIVE', severity: 'CRITICAL', title: 'فتح متكرر للدرج', description: 'تم فتح الدرج 4 مرات' }],
    });
    render(<ShiftRiskPanel shiftId={12} />);
    expect(await screen.findByText(/مؤشر خطر الوردية: مرتفع/)).toBeInTheDocument();
    expect(screen.getByText('65/100')).toBeInTheDocument();
    expect(screen.getByText(/تم فتح الدرج 4 مرات/)).toBeInTheDocument();
    expect(aiApi.evaluateShiftTheftRisk).toHaveBeenCalledWith({ shiftId: 12 });
  });

  it('says nothing is suspicious when there are no alerts', async () => {
    aiApi.evaluateShiftTheftRisk.mockResolvedValue({ isReliable: true, riskScore: 0, riskLevel: 'LOW', alerts: [] });
    render(<ShiftRiskPanel shiftId={3} />);
    expect(await screen.findByText(/مفيش مؤشرات مريبة/)).toBeInTheDocument();
  });

  it('stays hidden when the shift has too little data, the call fails, or there is no bridge', async () => {
    aiApi.evaluateShiftTheftRisk.mockResolvedValue({ isReliable: false, riskScore: 0, alerts: [] });
    const { container, rerender } = render(<ShiftRiskPanel shiftId={1} />);
    await vi.waitFor(() => expect(aiApi.evaluateShiftTheftRisk).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();

    aiApi.evaluateShiftTheftRisk.mockRejectedValue(new Error('x'));
    rerender(<ShiftRiskPanel shiftId={2} />);
    await vi.waitFor(() => expect(aiApi.evaluateShiftTheftRisk).toHaveBeenCalledTimes(2));
    expect(container).toBeEmptyDOMElement();

    aiApi.evaluateShiftTheftRisk.isAvailable.mockReturnValue(false);
    rerender(<ShiftRiskPanel shiftId={3} />);
    expect(aiApi.evaluateShiftTheftRisk).toHaveBeenCalledTimes(2);
    expect(container).toBeEmptyDOMElement();
  });
});

describe('GymPeakHoursPanel', () => {
  it('lists the hours with the peak and quiet ones marked', async () => {
    aiApi.evaluateGymPeakHours.mockResolvedValue({
      isReliable: true, totalCheckins: 100, lookbackDays: 60, peakSummary: 'ساعات الذروة القصوى تتركز بين (18:00 إلى 19:00)',
      hourlyDistribution: {
        6: { hour: 6, count: 10, percentOfTotal: 10, category: 'QUIET' },
        18: { hour: 18, count: 60, percentOfTotal: 60, category: 'PEAK' },
        12: { hour: 12, count: 30, percentOfTotal: 30, category: 'NORMAL' },
      },
    });
    render(<GymPeakHoursPanel />);
    expect(await screen.findByText(/ساعات الذروة القصوى/)).toBeInTheDocument();
    const labels = screen.getAllByText(/^\d\d:00$/).map((el) => el.textContent);
    expect(labels).toEqual(['06:00', '12:00', '18:00']);
    expect(screen.getByText(/ذروة/, { selector: '.gmr-pkg__meta' })).toBeInTheDocument();
  });

  it('shows nothing before there is enough check-in history', async () => {
    aiApi.evaluateGymPeakHours.mockResolvedValue({ isReliable: false, hourlyDistribution: {} });
    const { container } = render(<GymPeakHoursPanel />);
    await vi.waitFor(() => expect(aiApi.evaluateGymPeakHours).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });
});
