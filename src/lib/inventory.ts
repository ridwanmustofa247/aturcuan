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
  const product = await db.product.findFirst({
    where: { id: input.productId, companyId: input.companyId },
  });
  if (!product) throw new Error('Produk tidak ditemukan');

  const current = quantity(product.stockQty);
  const rawQty = decimal(input.quantity, 'quantity');

  let next: Prisma.Decimal;
  let movementQty: Prisma.Decimal;
  let movementType: StockMovementType = input.type;

  if (input.type === 'ADJUST') {
    if (rawQty.isNegative()) throw new Error('Stok tidak boleh negatif');
    next = quantity(rawQty);
    const diff = next.minus(current);
    if (diff.isZero()) {
      return { product, movement: null };
    }
    movementQty = diff.abs();
    // Store as ADJUST with absolute target reflected in balanceAfter;
    // quantity field holds |delta| for audit readability.
    movementType = 'ADJUST';
  } else if (input.type === 'IN') {
    movementQty = stockQty(rawQty);
    next = quantity(current.plus(movementQty));
  } else {
    movementQty = stockQty(rawQty);
    next = quantity(current.minus(movementQty));
    if (next.isNegative()) {
      throw new Error(
        `Stok ${product.name} tidak cukup (tersedia ${current.toString()}, diminta ${movementQty.toString()})`
      );
    }
  }

  if (!product.trackStock) {
    await db.product.update({
      where: { id: product.id },
      data: { trackStock: true },
    });
  }

  const updated = await db.product.update({
    where: { id: product.id },
    data: {
      trackStock: true,
      stockQty: next,
    },
  });

  const movement = await writeMovement(db, {
    companyId: input.companyId,
    productId: product.id,
    type: movementType,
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

    const current = quantity(product.stockQty);
    const next = quantity(current.minus(qty));
    if (next.isNegative()) {
      throw new Error(
        `Stok "${product.name || name}" tidak cukup untuk menerbitkan invoice (tersedia ${current.toString()}, dibutuhkan ${qty.toString()})`
      );
    }

    await db.product.update({
      where: { id: productId },
      data: { stockQty: next },
    });

    await writeMovement(db, {
      companyId: input.companyId,
      productId,
      type: 'SALE',
      quantity: qty,
      balanceAfter: next,
      note: `Penjualan invoice`,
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

    const product = await db.product.findFirst({
      where: { id: sale.productId, companyId: input.companyId },
    });
    if (!product) continue;

    const current = quantity(product.stockQty);
    const restoreQty = quantity(sale.quantity);
    const next = quantity(current.plus(restoreQty));

    await db.product.update({
      where: { id: product.id },
      data: { stockQty: next },
    });

    await writeMovement(db, {
      companyId: input.companyId,
      productId: product.id,
      type: 'SALE_REVERSAL',
      quantity: restoreQty,
      balanceAfter: next,
      note: `Pembatalan invoice`,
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
