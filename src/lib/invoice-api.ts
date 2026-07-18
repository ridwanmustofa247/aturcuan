import { Prisma, type PrismaClient } from '@prisma/client';
import {
  buildCustomerSnapshot,
  buildInvoiceItemSnapshot,
  calculateInvoiceTotals,
  dateOnlyToUtc,
  money,
  nonNegativeDecimal,
} from '@/lib/invoices';

type DbClient = PrismaClient | Prisma.TransactionClient;

export const invoiceDetailInclude = {
  company: {
    select: { name: true, address: true, phone: true },
  },
  customer: {
    select: { id: true, name: true, email: true, phone: true, address: true, taxId: true },
  },
  items: { orderBy: { lineNumber: 'asc' as const } },
  paymentAllocations: {
    include: {
      payment: {
        include: {
          account: { select: { id: true, name: true, color: true } },
          allocationCategory: { select: { id: true, name: true, color: true } },
          transaction: { select: { id: true } },
        },
      },
    },
    orderBy: { createdAt: 'desc' as const },
  },
} satisfies Prisma.InvoiceInclude;

function text(value: unknown) {
  return typeof value === 'string' ? value.trim() : '';
}

function optionalText(value: unknown, maximum: number, label: string) {
  const result = text(value);
  if (result.length > maximum) throw new Error(`${label} terlalu panjang`);
  return result || null;
}

export type ParsedInvoiceDraft = Awaited<ReturnType<typeof parseInvoiceDraft>>;

export async function parseInvoiceDraft(
  db: DbClient,
  companyId: string,
  body: Record<string, unknown>
) {
  const customerId = text(body.customerId);
  if (!customerId) throw new Error('Pelanggan wajib dipilih');

  const customer = await db.customer.findFirst({
    where: { id: customerId, companyId, isActive: true },
    select: { id: true, name: true, email: true, phone: true, address: true, taxId: true },
  });
  if (!customer) throw new Error('Pelanggan tidak valid atau sudah nonaktif');

  const issueDateText = text(body.issueDate);
  const dueDateText = text(body.dueDate);
  let issueDate: Date;
  let dueDate: Date;
  try {
    issueDate = dateOnlyToUtc(issueDateText);
    dueDate = dateOnlyToUtc(dueDateText);
  } catch {
    throw new Error('Tanggal terbit dan jatuh tempo wajib berformat YYYY-MM-DD');
  }
  if (dueDate < issueDate) throw new Error('Jatuh tempo tidak boleh sebelum tanggal terbit');

  if (!Array.isArray(body.items) || body.items.length === 0 || body.items.length > 100) {
    throw new Error('Invoice harus memiliki 1–100 item');
  }

  const requestedItems = body.items.map((raw, index) => {
    if (!raw || typeof raw !== 'object') throw new Error(`Item ${index + 1} tidak valid`);
    const item = raw as Record<string, unknown>;
    const productId = text(item.productId);
    const productName = text(item.productName);
    if (!productId && (productName.length < 2 || productName.length > 160)) {
      throw new Error(`Nama item ${index + 1} harus terdiri dari 2–160 karakter`);
    }
    return {
      productId: productId || null,
      productName,
      description: optionalText(item.description, 1000, `Deskripsi item ${index + 1}`),
      unit: optionalText(item.unit, 40, `Satuan item ${index + 1}`),
      quantity: String(item.quantity ?? ''),
      unitPrice: String(item.unitPrice ?? ''),
      discountAmount: String(item.discountAmount ?? '0'),
      taxRate: String(item.taxRate ?? '0'),
    };
  });

  const productIds = [
    ...new Set(requestedItems.map((item) => item.productId).filter((id): id is string => !!id)),
  ];
  const products = productIds.length
    ? await db.product.findMany({
        where: { id: { in: productIds }, companyId, isActive: true },
        select: {
          id: true,
          name: true,
          sku: true,
          description: true,
          unit: true,
          unitPrice: true,
          taxRate: true,
        },
      })
    : [];
  if (products.length !== productIds.length) {
    throw new Error('Salah satu produk tidak valid atau sudah nonaktif');
  }
  const productsById = new Map(products.map((product) => [product.id, product]));

  const itemInputs = requestedItems.map((item, index) => {
    const product = item.productId ? productsById.get(item.productId) : null;
    try {
      const quantity = nonNegativeDecimal(item.quantity, 'quantity');
      if (!quantity.greaterThan(0)) throw new Error();
      const unitPrice = money(nonNegativeDecimal(item.unitPrice, 'unitPrice'));
      const discountAmount = money(nonNegativeDecimal(item.discountAmount, 'discountAmount'));
      const taxRate = nonNegativeDecimal(item.taxRate, 'taxRate');
      if (taxRate.greaterThan(100)) throw new Error();
      return {
        productId: product?.id ?? null,
        snapshot: product
          ? buildInvoiceItemSnapshot(product)
          : {
              productName: item.productName,
              productSku: null,
              description: item.description,
              unit: item.unit,
            },
        quantity,
        unitPrice,
        discountAmount,
        taxRate,
      };
    } catch {
      throw new Error(`Jumlah, harga, diskon, atau pajak item ${index + 1} tidak valid`);
    }
  });

  let additionalDiscount: Prisma.Decimal;
  try {
    additionalDiscount = money(
      nonNegativeDecimal(String(body.discountAmount ?? '0'), 'discountAmount')
    );
  } catch {
    throw new Error('Diskon invoice tidak valid');
  }
  const totals = calculateInvoiceTotals(itemInputs, additionalDiscount);
  if (!totals.totalAmount.greaterThan(0)) throw new Error('Total invoice harus lebih dari 0');
  if (totals.totalAmount.greaterThan('99999999999999999.99')) {
    throw new Error('Total invoice terlalu besar');
  }

  const items = itemInputs.map((item, index) => {
    const calculated = totals.lines[index];
    return {
      companyId,
      lineNumber: index + 1,
      productId: item.productId,
      ...item.snapshot,
      quantity: calculated.quantity,
      unitPrice: calculated.unitPrice,
      discountAmount: calculated.discountAmount,
      taxRate: calculated.taxRate,
      taxAmount: calculated.taxAmount,
      lineTotal: calculated.lineTotal,
    };
  });

  return {
    customerId: customer.id,
    ...buildCustomerSnapshot(customer),
    issueDate,
    dueDate,
    currency: 'IDR',
    subtotal: totals.subtotal,
    discountAmount: totals.discountAmount,
    taxAmount: totals.taxAmount,
    totalAmount: totals.totalAmount,
    balanceDue: totals.totalAmount,
    notes: optionalText(body.notes, 2000, 'Catatan'),
    terms: optionalText(body.terms, 2000, 'Syarat pembayaran'),
    items,
  };
}

export function parseVersion(value: unknown) {
  const version = typeof value === 'number' ? value : Number(value);
  if (!Number.isSafeInteger(version) || version < 0) throw new Error('Versi invoice tidak valid');
  return version;
}

export function isConcurrencyError(error: unknown) {
  return error instanceof Error && error.message.includes('berubah');
}
