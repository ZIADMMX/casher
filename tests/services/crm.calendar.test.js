jest.mock('../../electron/repositories/crm/activities', () => ({ getActivities: jest.fn() }));
const activities = require('../../electron/repositories/crm/activities');
const { getCalendar } = require('../../electron/services/crmCalendar.service');

const at = (y, m, d, h = 10) => new Date(y, m - 1, d, h).toISOString(); // local time, stored as UTC like the app does
const now = new Date(2026, 11, 10, 9);

describe('getCalendar', () => {
  test('returns every day in range, places items on their local day and counts overdue', () => {
    activities.getActivities.mockReturnValue([
      { id: 1, title: 'اتصال', status: 'open', due_at: at(2026, 12, 8) },
      { id: 2, title: 'اجتماع', status: 'open', due_at: at(2026, 12, 10) },
      { id: 3, title: 'تم', status: 'completed', due_at: at(2026, 12, 8, 23) },
      { id: 4, title: 'ملغي', status: 'cancelled', due_at: at(2026, 12, 9) },
      { id: 5, title: 'بدون موعد', status: 'open', due_at: null },
      { id: 6, title: 'برة النطاق', status: 'open', due_at: at(2026, 12, 20) },
    ]);
    const result = getCalendar({ from: '2026-12-05', to: '2026-12-11' }, now);

    expect(result.days).toHaveLength(7);
    expect(result.summary).toEqual({ overdue: 1, today: 1, completed: 1 });
    expect(result.today).toBe('2026-12-10');
    const byDate = Object.fromEntries(result.days.map((d) => [d.date, d]));
    expect(byDate['2026-12-08']).toMatchObject({ open: 1, completed: 1, overdue: 1 });
    expect(byDate['2026-12-08'].items.map((i) => i.id)).toEqual([1, 3]);
    expect(byDate['2026-12-10']).toMatchObject({ open: 1, overdue: 0 });
    expect(byDate['2026-12-09'].items).toEqual([]);
    expect(result.days.flatMap((d) => d.items.map((i) => i.id))).not.toContain(6);
  });

  test('rejects malformed, impossible, reversed and oversized ranges', () => {
    expect(() => getCalendar({ from: '2026-13-01', to: '2026-13-05' })).toThrow('غير صحيح');
    expect(() => getCalendar({ from: '2026-02-30', to: '2026-03-02' })).toThrow('غير صحيح');
    expect(() => getCalendar({ from: "2026-12-01'; --", to: '2026-12-02' })).toThrow('غير صحيح');
    expect(() => getCalendar({ from: '2026-12-10', to: '2026-12-01' })).toThrow('نطاق');
    expect(() => getCalendar({ from: '2026-01-01', to: '2026-12-31' })).toThrow('نطاق');
    expect(() => getCalendar(null)).toThrow();
  });
});
