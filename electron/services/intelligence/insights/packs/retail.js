const { daysOfCover } = require('../demandModel');
const { StockSectorPack } = require('./StockSectorPack');
const { label } = require('./stockoutRisk');

const fmt = (n) => Number(n.toFixed(1));
const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : 0; };

// Size curve: stock is usually bought evenly across sizes but sells unevenly. Flags the size that will run out
// long before its siblings, which is the classic way clothing shops lose sales while shelves look full.
function sizeCurve(ctx) {
  const byProduct = new Map();
  for (const v of ctx.catalog) {
    if (!v.size) continue;
    if (!byProduct.has(v.product_id)) byProduct.set(v.product_id, []);
    byProduct.get(v.product_id).push(v);
  }
  const out = [];
  for (const [productId, variants] of byProduct) {
    if (variants.length < 2) continue;
    const rows = variants.map((v) => ({ v, m: ctx.models.get(v.variant_id), cover: 0 }));
    const totalUnits = rows.reduce((s, r) => s + (r.m ? r.m.units : 0), 0);
    if (totalUnits < 10) continue;
    for (const r of rows) r.cover = r.m ? daysOfCover(r.m, r.v.stock, ctx.now) : Infinity;
    for (const r of rows) {
      // Beyond the 120-day horizon a size is simply "well stocked"; cap it so it still counts as a sibling to compare with.
      const peer = median(rows.filter((o) => o !== r && o.v.stock > 0).map((o) => Math.min(o.cover, 120)));
      const share = r.m ? r.m.units / totalUnits : 0;
      if (share < 0.3 || !Number.isFinite(r.cover) || r.cover >= 14 || peer < r.cover * 2) continue;
      const margin = Math.max(0, r.v.selling_price - r.v.purchase_price);
      const gap = Math.ceil((Math.min(peer, 30) - r.cover) * r.m.base);
      out.push({
        id: `sizecurve:${r.v.variant_id}`,
        sector: 'retail',
        kind: 'size_curve',
        severity: 'warning',
        title: `${label(r.v)}: المقاس ده بيخلص قبل باقي المقاسات`,
        why: `بيمثل ${Math.round(share * 100)}% من مبيعات الموديل ويكفي ${fmt(r.cover)} يوم، بينما باقي المقاسات تكفي نحو ${fmt(peer)} يوم. زوّد الكمية المطلوبة منه (~${gap}) بدل التوزيع المتساوي.`,
        impactEGP: gap * margin,
        confidence: Math.min(1, totalUnits / 30),
        action: { page: 'suppliers', label: 'اطلب بالمقاس' },
        data: { productId, variantId: r.v.variant_id, share: fmt(share), coverDays: fmt(r.cover), peerCoverDays: fmt(peer), suggestedQty: gap },
      });
    }
  }
  return out;
}

// Slow movers that still sell: a measured discount that keeps a margin above cost, instead of waiting until they are dead stock.
function markdown(ctx) {
  const out = [];
  for (const v of ctx.catalog) {
    const m = ctx.models.get(v.variant_id);
    if (!m || m.units <= 0 || v.stock <= 0 || v.purchase_price <= 0 || v.selling_price <= v.purchase_price) continue;
    const sellThrough = m.units / (m.units + v.stock);
    const capital = v.stock * v.purchase_price;
    if (sellThrough >= 0.12 || capital < 100) continue;
    const marginPct = (v.selling_price - v.purchase_price) / v.selling_price;
    let pct = Math.min(25, Math.max(5, Math.round(marginPct * 50)));
    // never below cost + 5%
    while (pct > 1 && v.selling_price * (1 - pct / 100) < v.purchase_price * 1.05) pct -= 1;
    out.push({
      id: `markdown:${v.variant_id}`,
      sector: 'retail',
      kind: 'markdown',
      severity: 'info',
      title: `${label(v)}: بطيء البيع ومحتاج تخفيض`,
      why: `بيع ${m.units} قطعة بس في آخر 8 أسابيع وفاضل ${v.stock} (نسبة تصريف ${Math.round(sellThrough * 100)}%). تخفيض ${pct}% يحافظ على هامش فوق التكلفة ويفك رأس مال محبوس.`,
      impactEGP: capital,
      confidence: Math.min(1, m.activeDays / 4),
      action: { page: 'products', label: 'عدّل السعر' },
      data: { variantId: v.variant_id, stock: v.stock, units: m.units, suggestedDiscountPct: pct },
    });
  }
  return out;
}

class RetailPack extends StockSectorPack {
  get sector() { return 'retail'; }

  extraDetectors() { return [sizeCurve, markdown]; }
}

module.exports = { RetailPack };
