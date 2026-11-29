const { SectorPack } = require('../SectorPack');
const { dayKey, addDays, daysBetween } = require('../demandModel');

const SECTOR = 'auto_workshop';
const HORIZON_DAYS = 14;
const MIN_PAIR_ORDERS = 4;
const OPEN = ['received', 'diagnosing', 'awaiting_approval', 'in_progress'];
const CLOSED = ['ready', 'delivered'];
const fmt = (n) => Number(n.toFixed(1));
const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : 0; };
const iso = (s) => new Date(`${String(s).slice(0, 10)}T00:00:00`);
const addMonthsTo = (d, n) => { const r = new Date(d); r.setMonth(r.getMonth() + n); return r; };
const utc = (s) => Date.parse(`${String(s).replace(' ', 'T')}Z`);

function loadRules(ctx) {
  if (ctx.rules) return ctx.rules;
  try {
    return require('../../../maintenanceReminders.service').getRules().filter((r) => r.active); // the owner's own rules, one source of truth
  } catch {
    return [];
  }
}

// Least-squares km/day from the car's own readings; falls back to lifetime average, then to the workshop's median car.
function drivingRate(readings, vehicle, now, fleetMedian) {
  const pts = readings.map((r) => ({ t: daysBetween(now, iso(r.read_at)), km: Number(r.km) })).filter((p) => p.t >= -365);
  if (pts.length >= 3 && pts[pts.length - 1].t - pts[0].t >= 14) {
    const n = pts.length;
    const mt = pts.reduce((s, p) => s + p.t, 0) / n;
    const mk = pts.reduce((s, p) => s + p.km, 0) / n;
    const vt = pts.reduce((s, p) => s + (p.t - mt) ** 2, 0);
    const slope = vt > 0 ? pts.reduce((s, p) => s + (p.t - mt) * (p.km - mk), 0) / vt : 0;
    if (slope > 0) return { perDay: slope, source: 'readings', confidence: 0.9 };
  }
  const age = Math.max(1, -daysBetween(now, iso(vehicle.created_at || dayKey(now))));
  if (age >= 90 && vehicle.odometer > 0) {
    const first = readings[0] ? Number(readings[0].km) : 0;
    const rate = (vehicle.odometer - first) / age;
    if (rate > 0) return { perDay: rate, source: 'lifetime', confidence: 0.6 };
  }
  return { perDay: fleetMedian || 40, source: 'fleet', confidence: 0.35 };
}

// The reminder screen compares the LAST recorded odometer with the due km, so a customer who has not visited for months looks fine.
// Here the odometer is projected forward at this car's own driving rate, and the due date is whichever limit (km or months) hits first.
function serviceForecast(ctx) {
  const rules = loadRules(ctx);
  if (!rules.length) return [];
  const vehicles = ctx.db.prepare(`
    SELECT v.id, v.plate, v.make, v.model, v.odometer, v.created_at, c.name AS customer_name
    FROM vehicles v JOIN customers c ON c.id = v.customer_id WHERE v.is_active = 1
  `).all();
  const readingsBy = new Map();
  for (const r of ctx.db.prepare('SELECT vehicle_id, km, read_at FROM odometer_readings ORDER BY read_at').all()) {
    if (!readingsBy.has(r.vehicle_id)) readingsBy.set(r.vehicle_id, []);
    readingsBy.get(r.vehicle_id).push(r);
  }
  const doneBy = new Map();
  for (const d of ctx.db.prepare('SELECT vehicle_id, kind, done_at, due_odometer FROM service_reminders WHERE done_at IS NOT NULL ORDER BY done_at DESC').all()) {
    const k = `${d.vehicle_id}:${d.kind}`;
    if (!doneBy.has(k)) doneBy.set(k, d);
  }
  const ticket = Number(ctx.db.prepare(`
    SELECT AVG(t) AS avg FROM (SELECT SUM(quantity * unit_price) AS t FROM work_order_lines GROUP BY work_order_id)
  `).all()[0]?.avg || 0);

  const rates = vehicles.map((v) => drivingRate(readingsBy.get(v.id) || [], v, ctx.now, 0)).filter((r) => r.source !== 'fleet').map((r) => r.perDay);
  const fleetMedian = median(rates);
  const today = ctx.now;
  const out = [];
  for (const v of vehicles) {
    const readings = readingsBy.get(v.id) || [];
    const rate = drivingRate(readings, v, today, fleetMedian);
    const last = readings[readings.length - 1];
    const sinceReading = last ? Math.max(0, -daysBetween(today, iso(last.read_at))) : 0;
    const estOdo = Math.max(Number(v.odometer), (last ? Number(last.km) : 0) + rate.perDay * sinceReading);
    for (const rule of rules) {
      const done = doneBy.get(`${v.id}:${rule.kind}`);
      const baseDate = done ? iso(done.done_at) : iso(v.created_at || dayKey(today));
      // Baseline km: the service's recorded target, else the car's reading at that service, else its first reading.
      const atDone = done ? readings.filter((r) => String(r.read_at).slice(0, 10) <= String(done.done_at).slice(0, 10)).pop() : null;
      const baseKm = done?.due_odometer ?? (atDone ? Number(atDone.km) : (readings[0] ? Number(readings[0].km) : 0));
      const byDate = rule.interval_months ? daysBetween(today, addMonthsTo(baseDate, rule.interval_months)) : null;
      const kmLeft = rule.interval_km ? baseKm + rule.interval_km - estOdo : null;
      const byKm = kmLeft != null ? Math.ceil(kmLeft / rate.perDay) : null;
      const days = [byDate, byKm].filter((d) => d != null).reduce((a, b) => Math.min(a, b), Infinity);
      if (!Number.isFinite(days) || days > HORIZON_DAYS) continue;
      const kmBinds = byKm != null && (byDate == null || byKm <= byDate);
      // Stale odometer lowers confidence: the older the last reading, the more the projection is a guess.
      const freshness = last ? Math.max(0.5, 1 - sinceReading / 365) : 0.5;
      out.push({
        id: `service:${v.id}:${rule.kind}`,
        sector: SECTOR,
        kind: 'service_due',
        severity: days <= 0 ? 'warning' : 'info',
        title: `${v.make || ''} ${v.model || ''} (${v.plate}): ${rule.kind}`.replace(/\s+/g, ' '),
        why: `${days <= 0 ? 'غالبًا متأخرة' : `مستحقة خلال ~${days} يوم`} ${kmBinds ? `حسب الكيلومترات: العداد المقدّر ${Math.round(estOdo).toLocaleString('ar-EG')} كم (بيمشي ~${Math.round(rate.perDay)} كم/يوم)` : 'حسب المدة المحددة للخدمة'}. ${rate.source === 'fleet' ? 'مفيش قراءات كفاية للعربية دي، استخدمنا متوسط الورشة.' : ''} كلّم ${v.customer_name || 'العميل'} واحجز له.`,
        impactEGP: ticket,
        confidence: Number((rate.confidence * freshness).toFixed(2)),
        action: { page: 'service-reminders', label: 'افتح التذكيرات' },
        data: { vehicleId: v.id, kind: rule.kind, daysUntilDue: days, estimatedOdometer: Math.round(estOdo), kmPerDay: fmt(rate.perDay), basis: kmBinds ? 'km' : 'date' },
      });
    }
  }
  return out;
}

// Parts that travel together: pairs mined from finished orders, shown on orders still open that have one but not the other.
function relatedParts(ctx) {
  const rows = ctx.db.prepare(`
    SELECT l.work_order_id AS oid, l.variant_id, l.description, l.unit_price, o.status
    FROM work_order_lines l JOIN work_orders o ON o.id = l.work_order_id
    WHERE l.kind = 'part' AND l.variant_id IS NOT NULL AND o.status != 'cancelled'
  `).all();
  const orders = new Map();
  const info = new Map();
  for (const r of rows) {
    if (!orders.has(r.oid)) orders.set(r.oid, { status: r.status, parts: new Set() });
    orders.get(r.oid).parts.add(r.variant_id);
    info.set(r.variant_id, { name: r.description, price: Number(r.unit_price) });
  }
  const trained = [...orders.values()].filter((o) => CLOSED.includes(o.status));
  if (trained.length < 10) return [];
  const single = new Map();
  const pair = new Map();
  for (const o of trained) {
    const ps = [...o.parts];
    for (const a of ps) {
      single.set(a, (single.get(a) || 0) + 1);
      for (const b of ps) if (a !== b) pair.set(`${a}>${b}`, (pair.get(`${a}>${b}`) || 0) + 1);
    }
  }
  const out = [];
  for (const [oid, o] of orders) {
    if (!OPEN.includes(o.status)) continue;
    const best = new Map();
    for (const a of o.parts) {
      for (const [k, together] of pair) {
        const [from, to] = k.split('>').map(Number);
        if (from !== a || o.parts.has(to) || together < MIN_PAIR_ORDERS) continue;
        const confidence = together / single.get(from);
        const lift = confidence / ((single.get(to) || 1) / trained.length); // >1 means they really go together, not just that `to` is popular
        if (confidence < 0.5 || lift < 1.5) continue;
        if (!best.has(to) || best.get(to).confidence < confidence) best.set(to, { from, confidence, lift, together });
      }
    }
    for (const [to, r] of best) {
      const p = info.get(to);
      out.push({
        id: `related:${oid}:${to}`,
        sector: SECTOR,
        kind: 'related_part',
        severity: 'info',
        title: `أمر #${oid}: اقترح "${p.name}"`,
        why: `${Math.round(r.confidence * 100)}% من الأوامر اللي فيها "${info.get(r.from).name}" اتركّب فيها كمان "${p.name}" (${r.together} مرة، ${fmt(r.lift)}× أكتر من المعتاد). مش موجودة في الأمر ده.`,
        impactEGP: p.price * r.confidence,
        confidence: Math.min(1, r.together / 10),
        action: { page: 'work-orders', label: 'افتح أوامر الشغل' },
        data: { workOrderId: oid, variantId: to, basedOnVariantId: r.from, support: r.together, lift: fmt(r.lift), probability: Number(r.confidence.toFixed(2)) },
      });
    }
  }
  return out;
}

// Robust (median/MAD) comparison against the team so one slow job or a tiny sample does not brand a mechanic.
function technicians(ctx) {
  const since = dayKey(addDays(ctx.now, -56));
  const rows = ctx.db.prepare(`
    SELECT o.id, o.mechanic, o.status, o.opened_at, o.closed_at,
           (SELECT SUM(quantity * unit_price) FROM work_order_lines WHERE work_order_id = o.id AND kind = 'labor') AS labor
    FROM work_orders o WHERE o.status != 'cancelled' AND o.mechanic IS NOT NULL AND o.mechanic != ''
      AND (o.closed_at IS NULL OR date(o.closed_at) >= ?)
  `).all(since);
  const team = new Map();
  for (const r of rows) {
    const t = team.get(r.mechanic) || { done: [], open: 0, labor: 0 };
    if (OPEN.includes(r.status)) t.open += 1;
    else if (r.closed_at) {
      t.done.push((utc(r.closed_at) - utc(r.opened_at)) / 3600000);
      t.labor += Number(r.labor || 0);
    }
    team.set(r.mechanic, t);
  }
  const names = [...team.keys()];
  if (names.length < 2) return [];
  const totalDone = names.reduce((s, n) => s + team.get(n).done.length, 0);
  const avgLabor = totalDone ? names.reduce((s, n) => s + team.get(n).labor, 0) / totalDone : 0;
  const out = [];

  const loads = names.map((n) => team.get(n).open);
  const avgOpen = loads.reduce((a, b) => a + b, 0) / names.length;
  for (const n of names) {
    const t = team.get(n);
    if (t.open >= 4 && t.open >= 1.8 * avgOpen) {
      const idle = names.filter((m) => team.get(m).open <= avgOpen * 0.5).slice(0, 2);
      out.push({
        id: `tech-load:${n}`, sector: SECTOR, kind: 'technician', severity: 'warning',
        title: `${n} محمّل أكتر من الباقي`,
        why: `عنده ${t.open} أوامر مفتوحة والمتوسط ${fmt(avgOpen)}.${idle.length ? ` وزّع على ${idle.join(' / ')}.` : ''} الأوامر الزيادة هتتأخر وتأخّر تسليم العملاء.`,
        impactEGP: (t.open - avgOpen) * avgLabor, confidence: 0.8,
        action: { page: 'work-orders', label: 'وزّع الأوامر' }, data: { mechanic: n, open: t.open, teamAvg: fmt(avgOpen) },
      });
    }
  }

  const eligible = names.filter((n) => team.get(n).done.length >= 5);
  if (eligible.length >= 3) {
    const meds = new Map(eligible.map((n) => [n, median(team.get(n).done)]));
    const teamMed = median([...meds.values()]);
    const mad = median([...meds.values()].map((m) => Math.abs(m - teamMed))) * 1.4826 || teamMed * 0.2;
    for (const n of eligible) {
      const z = (meds.get(n) - teamMed) / mad;
      if (z < 1.5 || meds.get(n) < teamMed * 1.3) continue;
      const t = team.get(n);
      // impact = labor value of the extra hours vs the team median
      out.push({
        id: `tech-slow:${n}`, sector: SECTOR, kind: 'technician', severity: 'info',
        title: `${n} أبطأ من الفريق في إنجاز الأوامر`,
        why: `وسيط وقت إنجازه ${fmt(meds.get(n))} ساعة مقابل ${fmt(teamMed)} للفريق (على ${t.done.length} أمر). قد يكون بياخد أصعب الأوامر، راجع نوع شغله قبل الحكم.`,
        impactEGP: t.labor * (1 - teamMed / meds.get(n)), confidence: Math.min(1, t.done.length / 15),
        action: { page: 'workshop-reports', label: 'تقارير الورشة' }, data: { mechanic: n, medianHours: fmt(meds.get(n)), teamMedianHours: fmt(teamMed), orders: t.done.length, laborEGP: Math.round(t.labor), zScore: fmt(z) },
      });
    }
  }
  return out;
}

class AutoWorkshopPack extends SectorPack {
  get sector() { return SECTOR; }

  detectors() { return [serviceForecast, relatedParts, technicians]; }
}

module.exports = { AutoWorkshopPack };
