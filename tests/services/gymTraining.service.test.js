const originalUserDataDir = process.env.FOX_USER_DATA_DIR;
process.env.FOX_USER_DATA_DIR = ':memory:';
const { db, runAllMigrations, closeDatabase } = require('../../electron/database/db');
if (originalUserDataDir === undefined) delete process.env.FOX_USER_DATA_DIR;
else process.env.FOX_USER_DATA_DIR = originalUserDataDir;

const gym = require('../../electron/services/gymTraining.service');

const today = (() => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
})();

describe('gym training service', () => {
  let trainerId;
  let members;

  beforeAll(() => {
    jest.spyOn(console, 'log').mockImplementation(() => {});
    runAllMigrations();
    trainerId = gym.createTrainer({ name: 'م. حسام', specialty: 'قوة', session_rate: 420 }).id;
    members = ['أ', 'ب', 'ج'].map((name) => db.prepare('INSERT INTO customers (name) VALUES (?)').run(name).lastInsertRowid);
    // Class seats need a running subscription, and a PT package is paid into an open shift.
    const userId = db.prepare("INSERT INTO users (username, password_hash, role) VALUES ('desk', 'x', 'cashier')").run().lastInsertRowid;
    db.prepare("INSERT INTO shifts (user_id, opening_cash, status) VALUES (?, 0, 'open')").run(userId);
    const pkg = db.prepare("INSERT INTO packages (name, type, price, duration_days) VALUES ('شهري', 'time_based', 500, 30)").run().lastInsertRowid;
    members.slice(0, 2).forEach((customerId) => db.prepare("INSERT INTO customer_subscriptions (customer_id, package_id, status, end_date) VALUES (?, ?, 'active', '2099-01-01T00:00:00.000Z')").run(customerId, pkg));
  });
  afterAll(() => {
    console.log.mockRestore();
    closeDatabase();
  });

  it('prices packages with the plan discount (matches the approved mockup)', () => {
    expect(gym.quotePackage(420, 8).total).toBe(3360);
    expect(gym.quotePackage(420, 12).total).toBe(4788);
    expect(gym.quotePackage(420, 16).total).toBe(6048);
    expect(() => gym.quotePackage(420, 10)).toThrow();
  });

  it('computes commission as % of PT value plus a fee per group class', () => {
    const c = gym.commissionOf({ commission_pct: 18, group_fee: 35 }, 15960, 12);
    expect(c).toEqual({ ptCommission: 2873, groupCommission: 420, total: 3293 });
  });

  it('puts members on the waiting list when full and promotes them on cancel', () => {
    const cls = gym.createClass({ name: 'زومبا', trainer_id: trainerId, weekday: gym.weekdayOf(today), start_time: '13:00', capacity: 1 }).id;
    const first = gym.bookClass({ classId: cls, customerId: members[0], date: today });
    const second = gym.bookClass({ classId: cls, customerId: members[1], date: today });
    expect(first.status).toBe('booked');
    expect(second.status).toBe('waitlist');
    expect(() => gym.bookClass({ classId: cls, customerId: members[0], date: today })).toThrow('محجوز بالفعل');
    expect(() => gym.bookClass({ classId: cls, customerId: members[2], date: gym.addDays(today, 1) })).toThrow('يوم الحصة');

    gym.cancelBooking(first.id);
    const roster = gym.getClassRoster({ classId: cls, date: today });
    expect(roster).toHaveLength(1);
    expect(roster[0]).toMatchObject({ customer_id: members[1], status: 'booked' });

    const week = gym.getWeekSchedule({ weekStart: today });
    expect(week.classes.find((c) => c.id === cls)).toMatchObject({ booked: 1, waitlist: 0, date: today });
  });

  it('refuses a class seat to a member with no running subscription', () => {
    const cls = gym.createClass({ name: 'يوجا', trainer_id: trainerId, weekday: gym.weekdayOf(today), start_time: '18:00' }).id;
    expect(() => gym.bookClass({ classId: cls, customerId: members[2], date: today })).toThrow('اشتراك فعّال');
  });

  it('a class booked for a later day is not a class held, so it earns no group fee yet', () => {
    const trainer = gym.createTrainer({ name: 'م. نهى', session_rate: 300 }).id;
    const nextWeek = gym.addDays(today, 7);
    const cls = gym.createClass({ name: 'بيلاتس', trainer_id: trainer, weekday: gym.weekdayOf(nextWeek), start_time: '10:00' }).id;
    gym.bookClass({ classId: cls, customerId: members[0], date: nextWeek });
    const overview = gym.getTrainersOverview({ date: nextWeek }).find((t) => t.id === trainer);
    expect(overview.month.groupClasses).toBe(0);
    expect(overview.commission.groupCommission).toBe(0);
  });

  it('logs PT sessions until the package is used up and feeds the trainer stats', () => {
    const { id } = gym.createPackage({ customerId: members[2], trainerId, sessions: 8 });
    expect(db.prepare("SELECT total_amount, customer_id FROM sales WHERE notes IS NULL AND customer_id = ?").get(members[2])).toEqual({ total_amount: 3360, customer_id: members[2] });
    for (let i = 0; i < 8; i += 1) gym.logPtSession(id);
    expect(() => gym.logPtSession(id)).toThrow('خلصت');
    expect(gym.getPackages().find((p) => p.id === id)).toMatchObject({ remaining: 0, status: 'used_up' });

    const trainer = gym.getTrainersOverview({ date: today }).find((t) => t.id === trainerId);
    expect(trainer.month.ptSessions).toBe(8);
    expect(trainer.month.ptValue).toBe(3360);
    expect(trainer.commission.ptCommission).toBe(Math.round(3360 * 0.18));
  });
});
