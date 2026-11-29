const { SectorPack } = require('../SectorPack');
const { hourName, WEEKS } = require('../hourlyLoad');
const { fmt, median, mad } = require('../stats');
const { dayKey, addDays, daysBetween } = require('../demandModel');

const SECTOR = 'salon_barbershop';
const LIVE = ['booked', 'confirmed', 'in_service', 'completed'];
const DONE = ['completed', 'in_service'];
const asDate = (s) => new Date(`${s}T00:00:00`);
const minutes = (hhmm) => { const [h, m] = String(hhmm).split(':').map(Number); return h * 60 + (m || 0); };

function appointments(ctx) {
  return ctx.memo('appts', () => ctx.db.prepare(`
    SELECT a.id, a.customer_id, a.customer_name, a.customer_phone, a.stylist_id, a.chair_id, a.appointment_date, a.start_time, a.end_time, a.status, sv.price
    FROM salon_appointments a JOIN salon_services sv ON sv.id = a.service_id
    WHERE a.appointment_date >= ?
  `).all(dayKey(addDays(ctx.now, -365))));
}

// Customers whose usual gap between visits says they are about to come back (or have been away too long), with nothing booked yet.
function rebookCandidates(ctx) {
  return ctx.memo('rebook', () => {
    const today = dayKey(ctx.now);
    const byCustomer = new Map();
    for (const a of appointments(ctx)) {
      const key = a.customer_id ? `c${a.customer_id}` : `p${a.customer_phone}`;
      const e = byCustomer.get(key) || { name: a.customer_name, phone: a.customer_phone, done: [], future: false, prices: [] };
      if (a.status === 'completed') { e.done.push(a.appointment_date); e.prices.push(Number(a.price)); }
      if (a.appointment_date >= today && ['booked', 'confirmed'].includes(a.status)) e.future = true;
      byCustomer.set(key, e);
    }
    const out = [];
    for (const [key, e] of byCustomer) {
      if (e.future || e.done.length < 2) continue;
      const dates = [...new Set(e.done)].sort();
      if (dates.length < 2) continue;
      const gaps = dates.slice(1).map((d, i) => daysBetween(asDate(dates[i]), asDate(d))).filter((g) => g > 0);
      if (!gaps.length) continue;
      const interval = median(gaps);
      const regularity = 1 - Math.min(0.5, mad(gaps) / Math.max(interval, 1));
      const sinceLast = daysBetween(asDate(dates[dates.length - 1]), ctx.now);
      const untilDue = interval - sinceLast;
      const state = untilDue >= -2 && untilDue <= 5 ? 'due' : (sinceLast > interval * 1.5 && sinceLast < interval * 3 ? 'overdue' : null);
      if (!state) continue;
      const base = dates.length >= 4 ? 0.9 : dates.length === 3 ? 0.7 : 0.45;
      out.push({ key, ...e, interval, sinceLast, untilDue, state, avgPrice: median(e.prices), confidence: base * regularity, visits: dates.length });
    }
    return out;
  });
}

function rebooking(ctx) {
  return rebookCandidates(ctx).map((c) => ({
    id: `rebook:${c.key}`, sector: SECTOR, kind: 'rebook',
    severity: c.state === 'overdue' ? 'warning' : 'info',
    title: c.state === 'due' ? `${c.name}: متوقع يحجز قريب` : `${c.name}: اتأخر عن ميعاده`,
    why: `بيزورك كل ~${Math.round(c.interval)} يوم (على ${c.visits} زيارات) وآخر زيارة من ${Math.round(c.sinceLast)} يوم${c.state === 'due' ? '، يعني ميعاده الطبيعي دلوقتي' : '، أطول من المعتاد بكتير'} ومفيش حجز. ابعتله رسالة${c.phone ? ` على ${c.phone}` : ''} واعرض عليه ميعاد.`,
    impactEGP: c.avgPrice, confidence: c.confidence,
    action: { page: 'salon', label: 'افتح الحجوزات' }, data: { customer: c.name, phone: c.phone, intervalDays: fmt(c.interval), daysSinceLast: Math.round(c.sinceLast) },
  }));
}

// chair-hours booked per 'YYYY-MM-DD HH'
function occupancy(appts, statuses) {
  const occ = new Map();
  for (const a of appts) {
    if (!statuses.includes(a.status) || !a.chair_id) continue;
    const s = minutes(a.start_time);
    const e = minutes(a.end_time);
    for (let h = Math.floor(s / 60); h * 60 < e; h += 1) {
      const overlap = Math.min(e, (h + 1) * 60) - Math.max(s, h * 60);
      const k = `${a.appointment_date} ${String(h).padStart(2, '0')}`;
      occ.set(k, (occ.get(k) || 0) + overlap / 60);
    }
  }
  return occ;
}

// Hours that are usually busy for this weekday but are mostly empty on the diary for today/tomorrow.
function chairGaps(ctx) {
  const chairs = Number(ctx.db.prepare('SELECT COUNT(*) AS n FROM salon_chairs WHERE is_active = 1').all()[0]?.n || 0);
  if (!chairs) return [];
  const appts = appointments(ctx);
  const hist = occupancy(appts, DONE);
  const diary = occupancy(appts, LIVE);
  const openDays = new Set(appts.filter((a) => DONE.includes(a.status)).map((a) => a.appointment_date));
  const doneAppts = appts.filter((a) => DONE.includes(a.status));
  const booked = [...hist.values()].reduce((s, h) => s + h, 0);
  const revPerChairHour = booked > 0 ? doneAppts.reduce((s, a) => s + Number(a.price), 0) / booked : 0;
  const due = rebookCandidates(ctx).slice(0, 3).map((c) => c.name);

  const out = [];
  for (const offset of [0, 1]) {
    const day = addDays(ctx.now, offset);
    const dayStr = dayKey(day);
    const startHour = offset === 0 ? ctx.now.getHours() + 1 : 0;
    const runs = [];
    for (let h = startHour; h < 24; h += 1) {
      const past = [];
      for (let k = 1; k <= WEEKS; k += 1) {
        const d = dayKey(addDays(day, -7 * k));
        if (openDays.has(d)) past.push((hist.get(`${d} ${String(h).padStart(2, '0')}`) || 0) / chairs);
      }
      if (past.length < 3) continue;
      const typical = past.reduce((a, b) => a + b, 0) / past.length;
      const now = (diary.get(`${dayStr} ${String(h).padStart(2, '0')}`) || 0) / chairs;
      if (typical >= 0.5 && now < typical * 0.5) {
        const last = runs[runs.length - 1];
        if (last && last.to === h - 1) { last.to = h; last.typ.push(typical); last.now.push(now); last.n = past.length; } else runs.push({ from: h, to: h, typ: [typical], now: [now], n: past.length });
      }
    }
    for (const r of runs) {
      const hours = r.to - r.from + 1;
      const typ = r.typ.reduce((a, b) => a + b, 0) / hours;
      const cur = r.now.reduce((a, b) => a + b, 0) / hours;
      out.push({
        id: `gap:${dayStr}:${r.from}`, sector: SECTOR, kind: 'chair_gap', severity: typ - cur >= 0.6 ? 'warning' : 'info',
        title: `فراغ في الكراسي ${offset === 0 ? 'النهارده' : 'بكرة'} من ${hourName(r.from)} لـ ${hourName(r.to + 1)}`,
        why: `الفترة دي بتكون محجوزة ~${Math.round(typ * 100)}% في نفس اليوم من الأسابيع اللي فاتت، وحاليًا ${Math.round(cur * 100)}% بس.${due.length ? ` اعرض مواعيد فاضية على اللي ميعادهم قرب: ${due.join('، ')}.` : ''}`,
        impactEGP: (typ - cur) * chairs * hours * revPerChairHour, confidence: Math.min(1, r.n / 5),
        action: { page: 'salon', label: 'افتح الحجوزات' }, data: { date: dayStr, fromHour: r.from, toHour: r.to + 1, typicalPct: Math.round(typ * 100), bookedPct: Math.round(cur * 100) },
      });
    }
  }
  return out;
}

// Stylist scorecard: revenue per working day (last 4 weeks vs the 4 before), no-show rate, and spare capacity versus the team.
function stylists(ctx) {
  const avgPrice = median(appointments(ctx).filter((a) => a.status === 'completed').map((a) => Number(a.price)));
  const rows = ctx.db.prepare(`
    SELECT ss.stylist_id, u.full_name AS name, date(ss.created_at, 'localtime') AS d, ss.service_price AS price, sv.duration_minutes AS minutes
    FROM salon_service_sales ss JOIN users u ON u.id = ss.stylist_id JOIN salon_services sv ON sv.id = ss.service_id
    WHERE date(ss.created_at, 'localtime') >= ?
  `).all(dayKey(addDays(ctx.now, -56)));
  const cut = dayKey(addDays(ctx.now, -28));
  const by = new Map();
  for (const r of rows) {
    const e = by.get(r.stylist_id) || { name: r.name, recent: { rev: 0, days: new Set(), min: 0 }, prior: { rev: 0, days: new Set(), min: 0 } };
    const w = r.d >= cut ? e.recent : e.prior;
    w.rev += Number(r.price); w.min += Number(r.minutes); w.days.add(r.d);
    by.set(r.stylist_id, e);
  }
  const out = [];
  for (const [id, e] of by) {
    if (e.recent.days.size < 4 || e.prior.days.size < 4) continue;
    const now = e.recent.rev / e.recent.days.size;
    const before = e.prior.rev / e.prior.days.size;
    if (now < before * 0.75) {
      out.push({
        id: `stylist-decline:${id}`, sector: SECTOR, kind: 'stylist_kpi', severity: 'warning',
        title: `${e.name}: إيراد اليوم نزل ${Math.round((1 - now / before) * 100)}%`,
        why: `متوسط إيراده في يوم الشغل ${fmt(now)} في آخر 4 أسابيع مقابل ${fmt(before)} قبلها. شوف لو الحجوزات اتحولت لحد تاني أو فيه إجازات.`,
        impactEGP: (before - now) * e.recent.days.size, confidence: Math.min(1, Math.min(e.recent.days.size, e.prior.days.size) / 10),
        action: { page: 'commissions', label: 'تقرير العمولات' }, data: { stylistId: id, revenuePerDay: fmt(now), previous: fmt(before) },
      });
    }
  }
  // spare capacity: service minutes per working day vs the team median
  const loads = [...by.entries()].filter(([, e]) => e.recent.days.size >= 4).map(([id, e]) => ({ id, name: e.name, perDay: e.recent.min / e.recent.days.size }));
  if (loads.length >= 3) {
    const med = median(loads.map((l) => l.perDay));
    for (const l of loads.filter((x) => x.perDay < med * 0.6)) {
      out.push({
        id: `stylist-capacity:${l.id}`, sector: SECTOR, kind: 'stylist_kpi', severity: 'info',
        title: `${l.name}: عنده وقت فاضي`,
        why: `بيشتغل ${Math.round(l.perDay)} دقيقة خدمة في اليوم، والفريق وسيطه ${Math.round(med)}. وجّه له الحجوزات الجديدة.`,
        impactEGP: ((med - l.perDay) / 60) * avgPrice, confidence: 0.6,
        action: { page: 'salon', label: 'افتح الحجوزات' }, data: { stylistId: l.id, minutesPerDay: Math.round(l.perDay), teamMedian: Math.round(med) },
      });
    }
  }
  // no-shows on their own appointments
  const stats = new Map();
  for (const a of appointments(ctx)) {
    if (!a.stylist_id || a.appointment_date < dayKey(addDays(ctx.now, -56)) || !['completed', 'no_show'].includes(a.status)) continue;
    const s = stats.get(a.stylist_id) || { ok: 0, miss: 0 };
    if (a.status === 'no_show') s.miss += 1; else s.ok += 1;
    stats.set(a.stylist_id, s);
  }
  for (const [id, s] of stats) {
    const n = s.ok + s.miss;
    if (n < 8 || s.miss / n < 0.2) continue;
    out.push({
      id: `stylist-noshow:${id}`, sector: SECTOR, kind: 'stylist_kpi', severity: 'warning',
      title: `${by.get(id)?.name || `مصفف #${id}`}: ${Math.round((s.miss / n) * 100)}% من حجوزاته ما حضروش`,
      why: `${s.miss} من ${n} حجز في آخر 8 أسابيع. فعّل التذكير بالواتساب لحجوزاته أو خد عربون.`,
      impactEGP: s.miss * avgPrice, confidence: Math.min(1, n / 20),
      action: { page: 'salon', label: 'افتح الحجوزات' }, data: { stylistId: id, noShows: s.miss, appointments: n },
    });
  }
  return out;
}

class SalonPack extends SectorPack {
  get sector() { return SECTOR; }

  detectors() { return [rebooking, chairGaps, stylists]; }
}

module.exports = { SalonPack };
