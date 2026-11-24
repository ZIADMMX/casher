'use strict';

const eventBus = require('../../electron/services/eventBus.service');
const lanEventBroadcaster = require('../../electron/services/realtime/LanEventBroadcaster');
require('../../electron/listeners/realtime.listener');

describe('RealtimeListener (EventBus -> LanEventBroadcaster Bridge)', () => {
  let broadcastSpy;

  beforeEach(() => {
    broadcastSpy = jest.spyOn(lanEventBroadcaster, 'broadcast').mockImplementation(() => 1);
  });

  afterEach(() => {
    broadcastSpy.mockRestore();
  });

  test('broadcasts SALE_COMPLETED and INVENTORY_MUTATED on sale:created', () => {
    eventBus.emit('sale:created', {
      saleId: 99,
      totalAmount: 450,
      paymentMethod: 'cash',
      activeShift: { id: 1, branchId: 2 },
      requestedVariantIds: [101, 102],
    });

    expect(broadcastSpy).toHaveBeenCalledWith('SALE_COMPLETED', expect.objectContaining({
      saleId: 99,
      totalAmount: 450,
      paymentMethod: 'cash',
      branchId: 2,
    }));

    expect(broadcastSpy).toHaveBeenCalledWith('INVENTORY_MUTATED', expect.objectContaining({
      reason: 'sale',
      saleId: 99,
      variantIds: [101, 102],
    }));
  });

  test('broadcasts SHIFT_MUTATED on shift:mutated', () => {
    eventBus.emit('shift:mutated', {
      shiftId: 5,
      type: 'close',
      session: { id: 12, username: 'ahmed' },
    });

    expect(broadcastSpy).toHaveBeenCalledWith('SHIFT_MUTATED', expect.objectContaining({
      shiftId: 5,
      type: 'close',
      userId: 12,
      username: 'ahmed',
    }));
  });

  test('broadcasts INVENTORY_MUTATED on direct inventory:mutated', () => {
    eventBus.emit('inventory:mutated', {
      warehouseId: 1,
      variantId: 77,
      delta: -5,
      movementType: 'sale',
      quantityAfter: 15,
    });

    expect(broadcastSpy).toHaveBeenCalledWith('INVENTORY_MUTATED', expect.objectContaining({
      warehouseId: 1,
      variantId: 77,
      delta: -5,
      movementType: 'sale',
      quantityAfter: 15,
    }));
  });

  test('broadcasts RETURN_COMPLETED and INVENTORY_MUTATED on return:created', () => {
    eventBus.emit('return:created', {
      returnId: 88,
      saleId: 99,
      refundAmount: 120,
    });

    expect(broadcastSpy).toHaveBeenCalledWith('RETURN_COMPLETED', expect.objectContaining({
      returnId: 88,
      saleId: 99,
      refundAmount: 120,
    }));

    expect(broadcastSpy).toHaveBeenCalledWith('INVENTORY_MUTATED', expect.objectContaining({
      reason: 'return',
      returnId: 88,
    }));
  });

  test('broadcasts KITCHEN_ORDER_DISPATCHED on kitchen:order_dispatched', () => {
    eventBus.emit('kitchen:order_dispatched', {
      saleId: 105,
      orderMode: 'dine_in',
      tableName: 'طاولة #4',
      itemsCount: 3,
    });

    expect(broadcastSpy).toHaveBeenCalledWith('KITCHEN_ORDER_DISPATCHED', expect.objectContaining({
      saleId: 105,
      orderMode: 'dine_in',
      tableName: 'طاولة #4',
      itemsCount: 3,
    }));
  });

  test('broadcasts FRAUD_ALERT_DISPATCHED on fraud:alert_dispatched', () => {
    const notificationsService = require('../../electron/services/notifications.service');
    const notifySpy = jest.spyOn(notificationsService, 'notify').mockImplementation(() => {});

    eventBus.emit('fraud:alert_dispatched', {
      actionType: 'manual_drawer_open',
      userId: 5,
      username: 'cashier_1',
      reason: 'فتح الدرج يدوياً بدون عملية بيع مسجلة',
    });

    expect(broadcastSpy).toHaveBeenCalledWith('FRAUD_ALERT_DISPATCHED', expect.objectContaining({
      actionType: 'manual_drawer_open',
      userId: 5,
      username: 'cashier_1',
      reason: 'فتح الدرج يدوياً بدون عملية بيع مسجلة',
    }));

    expect(notifySpy).toHaveBeenCalledWith(expect.objectContaining({
      type: 'security_alert',
      title: expect.stringContaining('فتح درج النقدية يدوياً'),
    }));

    notifySpy.mockRestore();
  });
});
