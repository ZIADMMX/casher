'use strict';

/**
 * Real-Time LAN Event Listener
 * ----------------------------
 * Bridges domain events (sales, inventory, shifts, returns)
 * from internal eventBus to the LanEventBroadcaster.
 *
 * Ensures all connected cashier stations and tablets on the local network (LAN / Wi-Fi)
 * receive instant WebSocket updates (< 10ms) without manual browser refreshes.
 */

const { logWarn } = require('../services/logger.service');
const eventBus = require('../services/eventBus.service');
const lanEventBroadcaster = require('../services/realtime/LanEventBroadcaster');

// 1. Broadcast completed sales and deducted stock to all LAN terminals
eventBus.on('sale:created', (payload) => {
  try {
    const {
      saleId,
      totalAmount,
      paymentMethod,
      activeShift,
      verifiedItems,
      requestedVariantIds,
    } = payload || {};

    // Notify all cashiers that a sale was registered
    lanEventBroadcaster.broadcast('SALE_COMPLETED', {
      saleId,
      totalAmount,
      paymentMethod,
      branchId: activeShift?.branchId || null,
      timestamp: Date.now(),
    });

    // Notify all cashiers that inventory levels changed
    const itemIds = requestedVariantIds || (verifiedItems ? verifiedItems.map((i) => i.variantId) : []);
    lanEventBroadcaster.broadcast('INVENTORY_MUTATED', {
      reason: 'sale',
      saleId,
      variantIds: itemIds,
      timestamp: Date.now(),
    });
  } catch (err) {
    logWarn('[RealtimeListener] Error handling sale:created:', err?.message || err);
  }
});

// 2. Broadcast shift mutations (open, close, cash expenses)
eventBus.on('shift:mutated', (payload) => {
  try {
    const { shiftId, type, session } = payload || {};
    lanEventBroadcaster.broadcast('SHIFT_MUTATED', {
      shiftId,
      type, // 'open', 'close', 'expense'
      userId: session?.id || null,
      username: session?.username || null,
      timestamp: Date.now(),
    });
  } catch (err) {
    logWarn('[RealtimeListener] Error handling shift:mutated:', err?.message || err);
  }
});

// 3. Broadcast direct inventory adjustments and restocks
eventBus.on('inventory:mutated', (payload) => {
  try {
    const { warehouseId, variantId, delta, movementType, quantityAfter } = payload || {};
    lanEventBroadcaster.broadcast('INVENTORY_MUTATED', {
      warehouseId,
      variantId,
      delta,
      movementType,
      quantityAfter,
      timestamp: Date.now(),
    });
  } catch (err) {
    logWarn('[RealtimeListener] Error handling inventory:mutated:', err?.message || err);
  }
});

// 4. Broadcast returns and exchanges
eventBus.on('return:created', (payload) => {
  try {
    const { returnId, saleId, refundAmount } = payload || {};
    lanEventBroadcaster.broadcast('RETURN_COMPLETED', {
      returnId,
      saleId,
      refundAmount,
      timestamp: Date.now(),
    });
    lanEventBroadcaster.broadcast('INVENTORY_MUTATED', {
      reason: 'return',
      returnId,
      timestamp: Date.now(),
    });
  } catch (err) {
    logWarn('[RealtimeListener] Error handling return:created:', err?.message || err);
  }
});

// 5. Broadcast kitchen orders (Restaurant & Cafe order dispatch to Kitchen Display)
eventBus.on('kitchen:order_dispatched', (payload) => {
  try {
    lanEventBroadcaster.broadcast('KITCHEN_ORDER_DISPATCHED', {
      ...payload,
      timestamp: Date.now(),
    });
  } catch (err) {
    logWarn('[RealtimeListener] Error handling kitchen:order_dispatched:', err?.message || err);
  }
});

// 6. Broadcast silent fraud / theft alerts to owner screen (manual drawer open, anomalous voids)
eventBus.on('fraud:alert_dispatched', (payload) => {
  try {
    lanEventBroadcaster.broadcast('FRAUD_ALERT_DISPATCHED', {
      ...payload,
      timestamp: Date.now(),
    });

    // Notify store owner / administrator via in-app toast & Windows desktop notification
    try {
      const notificationsService = require('../services/notifications.service');
      notificationsService.notify({
        type: 'security_alert',
        title: 'تنبيه أمني: فتح درج النقدية يدوياً',
        message: `قام ${payload?.username || 'أحد الكاشيرات'} بفتح درج النقدية يدوياً بدون تسجيل فاتورة بيع.`,
        linkPage: 'shifts',
        desktop: true,
      });
    } catch {}

    // Record in central tamper-evident audit ledger
    try {
      const auditService = require('../services/audit.service');
      auditService.logAction({
        actionType: 'manual_drawer_open',
        title: 'فتح درج النقدية يدوياً بدون بيع',
        details: payload?.reason || 'تم فتح درج النقدية يدوياً بدون فاتورة بيع مسجلة',
        userId: payload?.userId || null,
        username: payload?.username || null,
        severity: 'warning',
      });
    } catch {}
  } catch (err) {
    logWarn('[RealtimeListener] Error handling fraud:alert_dispatched:', err?.message || err);
  }
});

module.exports = {
  active: true,
};
