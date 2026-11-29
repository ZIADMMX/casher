const { logWarn } = require('../../logger.service');
const { makeInsight } = require('./insightContract');

// What every sector must provide: a name and its detectors. The engine only ever calls run(), so a new sector
// (or a test double) plugs in by extending this class; nothing in the engine knows which sectors exist.
class SectorPack {
  get sector() {
    throw new Error(`${this.constructor.name} must define sector`);
  }

  detectors() {
    throw new Error(`${this.constructor.name} must define detectors()`);
  }

  // Template method: one detector or one malformed insight never takes the others down.
  run(ctx) {
    const insights = [];
    let failed = 0;
    for (const detect of this.detectors()) {
      try {
        for (const raw of detect.call(this, ctx)) {
          try { insights.push(makeInsight(raw)); } catch { failed += 1; }
        }
      } catch (err) {
        failed += 1;
        logWarn(`[${this.constructor.name}] detector failed:`, err?.message || err);
      }
    }
    return { insights, failed };
  }
}

module.exports = { SectorPack };
