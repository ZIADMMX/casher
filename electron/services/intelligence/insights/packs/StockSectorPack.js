const { SectorPack } = require('../SectorPack');
const { stockoutRisk } = require('./stockoutRisk');

// Sectors that sell stocked goods all share the stock-out detector; each adds its own on top.
class StockSectorPack extends SectorPack {
  detectors() {
    return [(ctx) => stockoutRisk(ctx, this.sector), ...this.extraDetectors()];
  }

  extraDetectors() {
    return [];
  }
}

module.exports = { StockSectorPack };
