import { describe, expect, it } from 'vitest';
import { reconcileNewOrderSummary } from './sync-summary';

describe('reconcileNewOrderSummary', () => {
  it('counts an order persisted by webhook before the manual sync', () => {
    const order = { id: 'order-1' };

    expect(
      reconcileNewOrderSummary({
        createdDuringSync: 0,
        unseenSinceLastView: 1,
        unseenOrders: [order],
      })
    ).toEqual({ count: 1, orders: [order] });
  });

  it('keeps the server-created counter when detail rows are unavailable', () => {
    expect(
      reconcileNewOrderSummary({
        createdDuringSync: 2,
        unseenSinceLastView: 0,
        unseenOrders: [],
      })
    ).toEqual({ count: 2, orders: [] });
  });

  it('limits modal detail rows without reducing the total count', () => {
    const orders = Array.from({ length: 6 }, (_, index) => ({ id: `order-${index + 1}` }));

    expect(
      reconcileNewOrderSummary({
        createdDuringSync: 0,
        unseenSinceLastView: 6,
        unseenOrders: orders,
      })
    ).toEqual({ count: 6, orders: orders.slice(0, 4) });
  });
});
