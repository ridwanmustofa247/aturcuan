import { Prisma } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { adjustStock, applyInvoiceStockOut, reverseInvoiceStock } from '@/lib/inventory';

const product = (stock: string, trackStock = true) => ({
  id: 'product-1',
  companyId: 'company-1',
  name: 'Kopi',
  stockQty: new Prisma.Decimal(stock),
  trackStock,
});

describe('atomic inventory updates', () => {
  it('uses a conditional atomic decrement for manual stock out', async () => {
    const findFirst = vi
      .fn()
      .mockResolvedValueOnce(product('5'))
      .mockResolvedValueOnce(product('1'));
    const updateManyAndReturn = vi.fn().mockResolvedValue([]);
    const createMovement = vi.fn();

    const db = {
      product: { findFirst, updateManyAndReturn },
      stockMovement: { create: createMovement },
    } as never;

    await expect(
      adjustStock(db, {
        companyId: 'company-1',
        productId: 'product-1',
        type: 'OUT',
        quantity: 4,
      })
    ).rejects.toThrow('tersedia 1');

    const query = updateManyAndReturn.mock.calls[0][0];
    expect(query.where.stockQty.gte.toString()).toBe('4');
    expect(query.data.stockQty.decrement.toString()).toBe('4');
    expect(createMovement).not.toHaveBeenCalled();
  });

  it('retries an absolute adjustment against the latest stock value', async () => {
    const findFirst = vi
      .fn()
      .mockResolvedValueOnce(product('5'))
      .mockResolvedValueOnce(product('6'));
    const updateManyAndReturn = vi
      .fn()
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([product('8')]);
    const createMovement = vi.fn().mockResolvedValue({ id: 'movement-1' });

    const db = {
      product: { findFirst, updateManyAndReturn },
      stockMovement: { create: createMovement },
    } as never;

    const result = await adjustStock(db, {
      companyId: 'company-1',
      productId: 'product-1',
      type: 'ADJUST',
      quantity: 8,
    });

    expect(updateManyAndReturn.mock.calls[0][0].where.stockQty.toString()).toBe('5');
    expect(updateManyAndReturn.mock.calls[1][0].where.stockQty.toString()).toBe('6');
    expect(createMovement.mock.calls[0][0].data.quantity.toString()).toBe('2');
    expect(createMovement.mock.calls[0][0].data.balanceAfter.toString()).toBe('8');
    expect(result.product.stockQty.toString()).toBe('8');
  });

  it('decrements invoice stock atomically and records the returned balance', async () => {
    const updateManyAndReturn = vi.fn().mockResolvedValue([product('2')]);
    const createMovement = vi.fn().mockResolvedValue({ id: 'movement-1' });

    const db = {
      invoiceItem: {
        findMany: vi.fn().mockResolvedValue([
          {
            productId: 'product-1',
            productName: 'Kopi',
            quantity: new Prisma.Decimal(3),
          },
        ]),
      },
      product: {
        findFirst: vi.fn().mockResolvedValue(product('5')),
        updateManyAndReturn,
      },
      stockMovement: {
        findFirst: vi.fn().mockResolvedValue(null),
        create: createMovement,
      },
    } as never;

    await applyInvoiceStockOut(db, {
      companyId: 'company-1',
      invoiceId: 'invoice-1',
    });

    const query = updateManyAndReturn.mock.calls[0][0];
    expect(query.where.stockQty.gte.toString()).toBe('3');
    expect(query.data.stockQty.decrement.toString()).toBe('3');
    expect(createMovement.mock.calls[0][0].data.balanceAfter.toString()).toBe('2');
  });

  it('restores canceled invoice stock with an atomic increment', async () => {
    const updateManyAndReturn = vi.fn().mockResolvedValue([product('5')]);
    const createMovement = vi.fn().mockResolvedValue({ id: 'movement-2' });

    const db = {
      product: { updateManyAndReturn },
      stockMovement: {
        findMany: vi.fn().mockResolvedValue([
          {
            productId: 'product-1',
            quantity: new Prisma.Decimal(3),
          },
        ]),
        findFirst: vi.fn().mockResolvedValue(null),
        create: createMovement,
      },
    } as never;

    await reverseInvoiceStock(db, {
      companyId: 'company-1',
      invoiceId: 'invoice-1',
    });

    const query = updateManyAndReturn.mock.calls[0][0];
    expect(query.data.stockQty.increment.toString()).toBe('3');
    expect(createMovement.mock.calls[0][0].data.balanceAfter.toString()).toBe('5');
  });
});
