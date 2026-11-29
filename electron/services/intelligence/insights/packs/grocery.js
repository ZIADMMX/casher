const { forecastUnits, daysBetween } = require('../demandModel');
const { StockSectorPack } = require('./StockSectorPack');
const { label } = require('./stockoutRisk');

const ELASTICITY = 2; // assumed: a 10% discount lifts sales ~20%; stated in the text so the owner can judge it
const fmt = (n) => Number(n.toFixed(1));

// FEFO simulation: batches sell earliest-expiry first at the forecast rate, so we know how many units of each
// batch will NOT sell in time, not just that a date is near. A near date on a fast item is fine; a far date on a slow one is not.
function expiryLoss(ctx) {
  const byVariant = new Map();
  for (const b of ctx.batches) {
    if (!byVariant.has(b.variant_id)) byVariant.set(b.variant_id, []);
    byVariant.get(b.variant_id).push(b);
  }
  const out = [];
  for (const [variantId, batches] of byVariant) {
    const v = ctx.catalogById.get(variantId);
    if (!v) continue;
    const m = ctx.models.get(variantId);
    batches.sort((a, b) => String(a.expiry_date).localeCompare(String(b.expiry_date)));
    let consumed = 0;
    for (const b of batches) {
      const days = daysBetween(ctx.now, new Date(`${String(b.expiry_date).slice(0, 10)}T00:00:00`));
      const qty = Number(b.quantity);
      const expired = days < 0;
      const sellable = expired || !m ? 0 : Math.max(0, forecastUnits(m, ctx.now, days) - consumed);
      const sold = Math.min(qty, sellable);
      const atRisk = qty - sold;
      if (!expired) consumed += sold;
      if (atRisk < 0.5) continue;

      const marginPct = v.selling_price > 0 ? Math.max(0, (v.selling_price - v.purchase_price) / v.selling_price) : 0;
      const needed = Math.round(10 + 30 * (atRisk / qty));
      const pct = Math.max(0, Math.min(Math.round(marginPct * 100), needed)); // selling at cost beats binning it
      const rescued = expired ? 0 : Math.min(atRisk, sold * ELASTICITY * (pct / 100));
      const urgent = expired || days <= 3;
      out.push({
        id: `expiry:${b.id}`,
        sector: 'grocery',
        kind: 'expiry_loss',
        severity: urgent ? 'critical' : 'warning',
        title: expired
          ? `${label(v)}: تشغيلة منتهية (${b.batch_number || b.id}) لازم تتسحب`
          : `${label(v)}: ${fmt(atRisk)} من ${qty} مش هيتباعوا قبل الانتهاء`,
        why: expired
          ? `انتهت من ${-days} يوم وفيها ${qty} وحدة. اسحبها من الرف وسجّلها هالك.`
          : `تنتهي بعد ${days} يوم، وبمعدل بيع ${m ? fmt(m.base) : 0}/يوم هيتباع حوالي ${fmt(sold)} فقط.${pct >= 5 ? ` خصم ${pct}% (بافتراض إن الخصم 10% يرفع البيع ${ELASTICITY * 10}%) ينقذ تقريبًا ${fmt(rescued)} وحدة.` : ' هامشه ضعيف فمفيش مساحة لخصم، فكّر في إرجاعه للمورد.'}`,
        impactEGP: atRisk * v.purchase_price,
        confidence: m ? m.confidence : 0.6,
        action: { page: 'inventory', label: 'افتح التشغيلات' },
        data: { batchId: b.id, variantId, daysToExpiry: days, quantity: qty, atRiskUnits: fmt(atRisk), suggestedDiscountPct: pct, rescuedUnits: fmt(rescued) },
      });
    }
  }
  return out;
}

class GroceryPack extends StockSectorPack {
  get sector() { return 'grocery'; }

  extraDetectors() { return [expiryLoss]; }
}

module.exports = { GroceryPack };
