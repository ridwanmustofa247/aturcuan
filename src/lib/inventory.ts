import 'server-only';
import { Prisma, type PrismaClient } from '@prisma/client';
import { decimal, nonNegativeDecimal, quantity } from '@/lib/invoices';

type DbClient = PrismaClient | Prisma.TransactionClient;

export const MANUAL_STOCK_TYPES = ['IN', 'OUT', 'ADJUST'] as const;
export type ManualStockType = (typeof MANUAL_STOCK_TYPES)[number];
export type StockMovementType = ManualStockType | 'SALE' | 'SALE_REVERSAL';

const ZERO = new Prisma.Decimal(0);
const INVOICE_REF = 'invoice';

export function isManualStockType(value: unknown): value is ManualStockType {
  return typeof value === 'string' && MANUAL_STOCK_TYPES.includes(value as ManualStockType);
}

function stockQty(value: unknown, field = 'quantity'): Prisma.Decimal {
  return quantity(nonNegativeDecimal(String(value ?? 0), field));
}

async function writeMovement(
  db: DbClient,
  input: {
    companyId: string;
    productId: string;
    type: StockMovementType;
    quantity: Prisma.Decimal;
    balanceAfter: Prisma.Decimal;
    note?: string | null;
    referenceType?: string | null;
    referenceId?: string | null;
    createdById?: string | null;
  }
) {
  return db.stockMovement.create({
    data: {
      companyId: input.companyId,
      productId: input.productId,
      type: input.type,
      quantity: input.quantity.abs(),
      balanceAfter: input.balanceAfter,
      note: input.note || null,
      referenceType: input.referenceType || null,
      referenceId: input.referenceId || null,
      createdById: input.createdById || null,
    },
  });
}

/**
 * Manual stock change. For ADJUST, `quantity` is the new absolute stock level.
 * For IN/OUT, `quantity` is the amount to add/remove.
 */
export async function adjustStock(
  db: DbClient,
  input: {
    companyId: string;
    productId: string;
    type: ManualStockType;
    quantity: Prisma.Decimal | string | number;
    note?: string | null;
    createdById?: string | null;
  }
) {
  let product = await db.product.findFirst({
    where: { id: input.productId, companyId: input.companyId },
  });
  if (!product) throw new Error('Produk tidak ditemukan');

  const rawQty = decimal(input.quantity, 'quantity');

  if (input.type === 'ADJUST') {
    if (rawQty.isNegative()) throw new Error('Stok tidak boleh negatif');
    const target = quantity(rawQty);

    for (let attempt = 0; attempt < 3; attempt += 1) {
      const current = quantity(product.stockQty);
      const diff = target.minus(current);
      if (diff.isZero()) {
        return { product, movement: null };
      }

      const [updated] = await db.product.updateManyAndReturn({
        where: {
          id: product.id,
          companyId: input.companyId,
          stockQty: current,
        },
        data: {
          trackStock: true,
          stockQty: target,
        },
      });

      if (updated) {
        const movement = await writeMovement(db, {
          companyId: input.companyId,
          productId: updated.id,
          type: 'ADJUST',
          quantity: diff.abs(),
          balanceAfter: target,
          note: input.note,
          createdById: input.createdById,
        });
        return { product: updated, movement };
      }

      const refreshed = await db.product.findFirst({
        where: { id: input.productId, companyId: input.companyId },
      });
      if (!refreshed) throw new Error('Produk tidak ditemukan');
      product = refreshed;
    }

    throw new Error('Stok berubah bersamaan; coba lagi');
  }

  const movementQty = stockQty(rawQty);
  const [updated] =
    input.type === 'IN'
      ? await db.product.updateManyAndReturn({
          where: { id: product.id, companyId: input.companyId },
          data: {
            trackStock: true,
            stockQty: { increment: movementQty },
          },
        })
      : await db.product.updateManyAndReturn({
          where: {
            id: product.id,
            companyId: input.companyId,
            stockQty: { gte: movementQty },
          },
          data: {
            trackStock: true,
            stockQty: { decrement: movementQty },
          },
        });

  if (!updated) {
    const latest = await db.product.findFirst({
      where: { id: input.productId, companyId: input.companyId },
    });
    if (!latest) throw new Error('Produk tidak ditemukan');
    const available = quantity(latest.stockQty);
    throw new Error(
      'Stok ' +
        latest.name +
        ' tidak cukup (tersedia ' +
        available.toString() +
        ', diminta ' +
        movementQty.toString() +
        ')'
    );
  }

  const next = quantity(updated.stockQty);
  const movement = await writeMovement(db, {
    companyId: input.companyId,
    productId: updated.id,
    type: input.type,
    quantity: movementQty,
    balanceAfter: next,
    note: input.note,
    createdById: input.createdById,
  });

  return { product: updated, movement };
}

/**
 * Deduct stock for invoice line items when issuing (DRAFT → SENT).
 * Idempotent via unique (referenceType, referenceId, productId, type).
 */
export async function applyInvoiceStockOut(
  db: DbClient,
  input: { companyId: string; invoiceId: string; createdById?: string | null }
) {
  const items = await db.invoiceItem.findMany({
    where: {
      invoiceId: input.invoiceId,
      companyId: input.companyId,
      productId: { not: null },
    },
    select: { productId: true, quantity: true, productName: true },
  });

  const byProduct = new Map<string, { qty: Prisma.Decimal; name: string }>();
  for (const item of items) {
    if (!item.productId) continue;
    const prev = byProduct.get(item.productId);
    const qty = quantity(item.quantity);
    if (prev) {
      prev.qty = quantity(prev.qty.plus(qty));
    } else {
      byProduct.set(item.productId, { qty, name: item.productName });
    }
  }

  for (const [productId, { qty, name }] of byProduct) {
    const existing = await db.stockMovement.findFirst({
      where: {
        referenceType: INVOICE_REF,
        referenceId: input.invoiceId,
        productId,
        type: 'SALE',
      },
      select: { id: true },
    });
    if (existing) continue;

    const product = await db.product.findFirst({
      where: { id: productId, companyId: input.companyId },
    });
    if (!product || !product.trackStock) continue;

    const [updated] = await db.product.updateManyAndReturn({
      where: {
        id: productId,
        companyId: input.companyId,
        trackStock: true,
        stockQty: { gte: qty },
      },
      data: { stockQty: { decrement: qty } },
    });

    if (!updated) {
      const latest = await db.product.findFirst({
        where: { id: productId, companyId: input.companyId },
      });
      const available = latest ? quantity(latest.stockQty) : ZERO;
      throw new Error(
        'Stok "' +
          (latest?.name || product.name || name) +
          '" tidak cukup untuk menerbitkan invoice (tersedia ' +
          available.toString() +
          ', dibutuhkan ' +
          qty.toString() +
          ')'
      );
    }

    const next = quantity(updated.stockQty);
    await writeMovement(db, {
      companyId: input.companyId,
      productId,
      type: 'SALE',
      quantity: qty,
      balanceAfter: next,
      note: 'Penjualan invoice',
      referenceType: INVOICE_REF,
      referenceId: input.invoiceId,
      createdById: input.createdById,
    });
  }
}

/**
 * Restore stock when canceling an issued invoice that previously recorded SALE movements.
 */
export async function reverseInvoiceStock(
  db: DbClient,
  input: { companyId: string; invoiceId: string; createdById?: string | null }
) {
  const sales = await db.stockMovement.findMany({
    where: {
      companyId: input.companyId,
      referenceType: INVOICE_REF,
      referenceId: input.invoiceId,
      type: 'SALE',
    },
  });

  for (const sale of sales) {
    const existingReversal = await db.stockMovement.findFirst({
      where: {
        referenceType: INVOICE_REF,
        referenceId: input.invoiceId,
        productId: sale.productId,
        type: 'SALE_REVERSAL',
      },
      select: { id: true },
    });
    if (existingReversal) continue;

    const restoreQty = quantity(sale.quantity);
    const [updated] = await db.product.updateManyAndReturn({
      where: { id: sale.productId, companyId: input.companyId },
      data: { stockQty: { increment: restoreQty } },
    });
    if (!updated) continue;

    const next = quantity(updated.stockQty);
    await writeMovement(db, {
      companyId: input.companyId,
      productId: updated.id,
      type: 'SALE_REVERSAL',
      quantity: restoreQty,
      balanceAfter: next,
      note: 'Pembatalan invoice',
      referenceType: INVOICE_REF,
      referenceId: input.invoiceId,
      createdById: input.createdById,
    });
  }
}

export function parseOptionalStockFields(body: Record<string, unknown>, existing?: {
  trackStock: boolean;
  stockQty: Prisma.Decimal;
  lowStockThreshold: Prisma.Decimal | null;
}) {
  const trackStock =
    typeof body.trackStock === 'boolean'
      ? body.trackStock
      : (existing?.trackStock ?? false);

  let stockQtyValue = existing?.stockQty ?? ZERO;
  if (body.stockQty !== undefined && body.stockQty !== null && body.stockQty !== '') {
    try {
      stockQtyValue = stockQty(body.stockQty, 'stockQty');
    } catch {
      return { error: 'Jumlah stok tidak valid' } as const;
    }
  }

  let lowStockThreshold: Prisma.Decimal | null = existing?.lowStockThreshold ?? null;
  if (body.lowStockThreshold === null || body.lowStockThreshold === '') {
    lowStockThreshold = null;
  } else if (body.lowStockThreshold !== undefined) {
    try {
      lowStockThreshold = stockQty(body.lowStockThreshold, 'lowStockThreshold');
    } catch {
      return { error: 'Ambang stok rendah tidak valid' } as const;
    }
  }

  return { trackStock, stockQty: stockQtyValue, lowStockThreshold } as const;
}
