import { describe, expect, it } from 'vitest';
import {
  parseSkuComponents,
  summarizeFulfillmentOrders,
} from '@/lib/marketplace/order-fulfillment';

describe('parseSkuComponents', () => {
  it('parses the bundle format used by marketplace SKUs', () => {
    expect(parseSkuComponents('2 Rangu + 1 Suwir')).toEqual([
      { name: 'Rangu', quantity: 2 },
      { name: 'Suwir', quantity: 1 },
    ]);
    expect(parseSkuComponents('2x Rangu + 1x Suwir')).toEqual([
      { name: 'Rangu', quantity: 2 },
      { name: 'Suwir', quantity: 1 },
    ]);
  });

  it('does not guess product codes without an explicit component quantity', () => {
    expect(parseSkuComponents('PAKET-250G')).toBeNull();
  });
});

describe('summarizeFulfillmentOrders', () => {
  it('multiplies every SKU component by the ordered item quantity', () => {
    const summary = summarizeFulfillmentOrders([
      {
        items: [
          { name: 'Paket A', externalSku: '2 Rangu + 1 Suwir', quantity: 3 },
          { name: 'Paket B', externalSku: '2 Suwir + 1 Rangu', quantity: 2 },
        ],
      },
      {
        items: [{ name: 'Rangu', externalSku: '1 Rangu', quantity: 4 }],
      },
    ]);

    expect(summary.orderCount).toBe(2);
    expect(summary.itemQuantity).toBe(9);
    expect(summary.components).toEqual([
      { name: 'Rangu', quantity: 12 },
      { name: 'Suwir', quantity: 7 },
    ]);
    expect(summary.skus[0]).toMatchObject({
      sku: '1 Rangu',
      quantity: 4,
      isParsed: true,
    });
  });

  it('keeps an unparseable SKU visible without adding guessed component totals', () => {
    const summary = summarizeFulfillmentOrders([
      {
        items: [
          { name: 'Paket Rahasia', externalSku: 'PAKET-A', quantity: 2 },
          { name: 'Tanpa Varian', externalSku: null, quantity: 1 },
        ],
      },
    ]);

    expect(summary.components).toEqual([]);
    expect(summary.unparsedSkuCount).toBe(2);
    expect(summary.skus).toHaveLength(2);
  });
});
