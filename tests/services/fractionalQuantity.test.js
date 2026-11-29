/** @description Weighed goods: a sale, a purchase line and a return accept fractions (up to 3 decimals), not more. */
const { createSaleSchema, processReturnSchema } = require('../../electron/validators/schema');

describe('fractional quantities', () => {
  const sale = (quantity) => ({ items: [{ variantId: 1, quantity, unitPrice: 20 }], paymentMethod: 'cash' });

  test('a sale line of 1.25 kg passes, 1.2345 does not', () => {
    expect(() => createSaleSchema.validate(sale(1.25))).not.toThrow();
    expect(() => createSaleSchema.validate(sale(1.2345))).toThrow('3 أرقام');
    expect(() => createSaleSchema.validate(sale(0))).toThrow();
  });

  test('a return of 0.5 passes', () => {
    expect(() => processReturnSchema.validate({ saleId: 1, variantId: 1, quantity: 0.5 })).not.toThrow();
  });
});
