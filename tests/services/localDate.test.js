const { localIso, addDaysIso, addMonthsIso } = require('../../electron/utils/localDate');

describe('local calendar days (no UTC shift)', () => {
  it('formats a date by its local day, even just after midnight', () => {
    expect(localIso(new Date(2026, 10, 26, 0, 30))).toBe('2026-11-26');
    expect(localIso(new Date(2026, 10, 26, 23, 59))).toBe('2026-11-26');
  });

  it('adds months and days without drifting by a day', () => {
    expect(addMonthsIso('2026-11-26', 6)).toBe('2027-05-26');
    expect(addMonthsIso('2026-11-26', 12)).toBe('2027-11-26');
    expect(addMonthsIso('2026-11-26', 48)).toBe('2030-11-26');
    expect(addDaysIso('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDaysIso('2026-03-01', -1)).toBe('2026-02-28');
  });

  it('clamps to the end of a shorter month', () => {
    expect(addMonthsIso('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonthsIso('2028-01-31', 1)).toBe('2028-02-29');
    expect(addMonthsIso('2026-08-31', 6)).toBe('2027-02-28');
  });
});
