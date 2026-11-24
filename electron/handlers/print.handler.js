const { printReceipt, printBarcodeLabel, printRawEscPos, openCashDrawer, cutPaper } = require('../services/print.service');
const authService = require('../services/auth.service');
const { printKitchenTicket } = require('../services/kitchenTicket.service');
const { safeHandle } = require('./safeHandle');

function registerPrintHandlers() {
  safeHandle('print:receipt', (event, payload) => {
    authService.requireAuth();
    if (payload && payload.sale) {
      return printReceipt(payload.sale, payload.options || {});
    }
    return printReceipt(payload);
  });

  safeHandle('print:raw', (event, payload) => {
    authService.requireAuth();
    const { rawBuffer, options } = payload || {};
    return printRawEscPos(rawBuffer, options);
  });

  safeHandle('print:openCashDrawer', (event, options) => {
    const session = authService.requireAuth();
    try {
      const eventBus = require('../services/eventBus.service');
      eventBus.emit('fraud:alert_dispatched', {
        actionType: 'manual_drawer_open',
        userId: session?.id,
        username: session?.username,
        reason: 'فتح الدرج يدوياً بدون عملية بيع مسجلة',
        timestamp: Date.now(),
      });
    } catch {}
    return openCashDrawer(options);
  });

  safeHandle('print:getPrinters', async (event) => {
    authService.requireAuth();
    if (event.sender && typeof event.sender.getPrintersAsync === 'function') {
      return await event.sender.getPrintersAsync();
    }
    return [];
  });

  safeHandle('print:cutPaper', (event, options) => {
    authService.requireAuth();
    return cutPaper(options);
  });

  // { saleId } or { roundId }: the ticket is built from the database, not from the till.
  safeHandle('print:kitchenTicket', (event, ref) => printKitchenTicket(ref));

  safeHandle('print:barcodeLabel', (event, labelData) => {
    authService.requireAdmin();
    return printBarcodeLabel(labelData);
  });
}

module.exports = { registerPrintHandlers };