import { Prisma, type PrismaClient } from '@prisma/client';

export type InvoiceStatus =
  | 'DRAFT'
  | 'SENT'
  | 'PARTIAL'
  | 'PAID'
  | 'OVERDUE'
  | 'CANCELED';

export type DecimalInput = Prisma.Decimal | string | number;
type DbClient = PrismaClient | Prisma.TransactionClient;

const MONEY_SCALE = 2;
const QUANTITY_SCALE = 4;
const ZERO = new Prisma.Decimal(0);

export const INVOICE_STATUSES: InvoiceStatus[] = [
  'DRAFT',
  'SENT',
  'PARTIAL',
  'PAID',
  'OVERDUE',
  'CANCELED',
];

export function isInvoiceStatus(value: unknown): value is InvoiceStatus {
  return typeof value === 'string' && INVOICE_STATUSES.includes(value as InvoiceStatus);
}

export function decimal(value: DecimalInput, field = 'amount'): Prisma.Decimal {
  try {
    const result = new Prisma.Decimal(value);
    if (!result.isFinite()) throw new Error();
    return result;
  } catch {
    throw new Error(`${field} must be a finite decimal`);
  }
}

export function money(value: DecimalInput): Prisma.Decimal {
  return decimal(value).toDecimalPlaces(MONEY_SCALE, Prisma.Decimal.ROUND_HALF_UP);
}

export function quantity(value: DecimalInput): Prisma.Decimal {
  return decimal(value, 'quantity').toDecimalPlaces(
    QUANTITY_SCALE,
    Prisma.Decimal.ROUND_HALF_UP
  );
}

export function nonNegativeDecimal(value: DecimalInput, field = 'amount'): Prisma.Decimal {
  const result = decimal(value, field);
  if (result.isNegative()) throw new Error(`${field} cannot be negative`);
  return result;
}

export type InvoiceLineInput = {
  quantity: DecimalInput;
  unitPrice: DecimalInput;
  discountAmount?: DecimalInput;
  taxRate?: DecimalInput;
};

export function calculateInvoiceLine(input: InvoiceLineInput) {
  const normalizedQuantity = quantity(input.quantity);
  const unitPrice = money(nonNegativeDecimal(input.unitPrice, 'unitPrice'));
  const grossAmount = money(normalizedQuantity.mul(unitPrice));
  const requestedDiscount = money(
    nonNegativeDecimal(input.discountAmount ?? 0, 'discountAmount')
  );
  const discountAmount = Prisma.Decimal.min(requestedDiscount, grossAmount);
  const taxableAmount = money(grossAmount.minus(discountAmount));
  const taxRate = decimal(
    nonNegativeDecimal(input.taxRate ?? 0, 'taxRate'),
    'taxRate'
  ).toDecimalPlaces(4, Prisma.Decimal.ROUND_HALF_UP);
  const taxAmount = money(taxableAmount.mul(taxRate).div(100));
  const lineTotal = money(taxableAmount.plus(taxAmount));

  return {
    quantity: normalizedQuantity,
    unitPrice,
    grossAmount,
    discountAmount,
    taxableAmount,
    taxRate,
    taxAmount,
    lineTotal,
  };
}

export function calculateInvoiceTotals(
  items: InvoiceLineInput[],
  additionalDiscount: DecimalInput = 0
) {
  const lines = items.map(calculateInvoiceLine);
  const subtotal = money(lines.reduce((sum, line) => sum.plus(line.grossAmount), ZERO));
  const itemDiscount = money(
    lines.reduce((sum, line) => sum.plus(line.discountAmount), ZERO)
  );
  const taxAmount = money(lines.reduce((sum, line) => sum.plus(line.taxAmount), ZERO));
  const maximumAdditionalDiscount = Prisma.Decimal.max(
    ZERO,
    subtotal.minus(itemDiscount).plus(taxAmount)
  );
  const normalizedAdditionalDiscount = Prisma.Decimal.min(
    money(nonNegativeDecimal(additionalDiscount, 'additionalDiscount')),
    maximumAdditionalDiscount
  );
  const discountAmount = money(itemDiscount.plus(normalizedAdditionalDiscount));
  const totalAmount = money(
    Prisma.Decimal.max(ZERO, subtotal.minus(discountAmount).plus(taxAmount))
  );

  return {
    lines,
    subtotal,
    itemDiscount,
    additionalDiscount: normalizedAdditionalDiscount,
    discountAmount,
    taxAmount,
    totalAmount,
  };
}

export function calculateInvoiceBalance(
  totalAmount: DecimalInput,
  paidAmount: DecimalInput
) {
  const total = money(nonNegativeDecimal(totalAmount, 'totalAmount'));
  const paid = money(nonNegativeDecimal(paidAmount, 'paidAmount'));
  return {
    totalAmount: total,
    paidAmount: paid,
    balanceDue: money(Prisma.Decimal.max(ZERO, total.minus(paid))),
    overpaidAmount: money(Prisma.Decimal.max(ZERO, paid.minus(total))),
  };
}

export function serializeDecimal(value: Prisma.Decimal): string {
  return value.toFixed(MONEY_SCALE);
}

/** Recursively converts Decimal values to exact strings and Dates to ISO strings. */
export function serializeInvoice<T>(value: T): unknown {
  if (Prisma.Decimal.isDecimal(value)) return value.toString();
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(serializeInvoice);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, nested]) => [key, serializeInvoice(nested)])
    );
  }
  return value;
}

const STATUS_TRANSITIONS: Record<InvoiceStatus, readonly InvoiceStatus[]> = {
  DRAFT: ['SENT', 'CANCELED'],
  SENT: ['PARTIAL', 'PAID', 'OVERDUE', 'CANCELED'],
  PARTIAL: ['PAID', 'OVERDUE', 'CANCELED'],
  PAID: [],
  OVERDUE: ['PARTIAL', 'PAID', 'CANCELED'],
  CANCELED: [],
};

export function canTransitionInvoiceStatus(
  from: InvoiceStatus,
  to: InvoiceStatus
): boolean {
  return from === to || STATUS_TRANSITIONS[from].includes(to);
}

export function assertInvoiceStatusTransition(
  from: InvoiceStatus,
  to: InvoiceStatus
): void {
  if (!canTransitionInvoiceStatus(from, to)) {
    throw new Error(`Invoice status cannot transition from ${from} to ${to}`);
  }
}

export function localDateKey(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function isDateOnly(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day
  );
}

/** Parse a calendar date without allowing the server timezone to shift its day. */
export function dateOnlyToUtc(value: string): Date {
  if (!isDateOnly(value)) throw new Error('Date must use YYYY-MM-DD');
  const [year, month, day] = value.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}

export function utcDateOnlyKey(value: Date | string): string {
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value)) {
    return value.slice(0, 10);
  }
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) throw new Error('Invalid date');
  return date.toISOString().slice(0, 10);
}

export function isPastDateOnly(
  value: Date | string,
  today = localDateKey()
): boolean {
  if (!isDateOnly(today)) throw new Error('today must use YYYY-MM-DD');
  return utcDateOnlyKey(value) < today;
}

export function deriveInvoiceStatus(params: {
  currentStatus: InvoiceStatus;
  totalAmount: DecimalInput;
  paidAmount: DecimalInput;
  dueDate: Date | string;
  today?: string;
}): InvoiceStatus {
  if (params.currentStatus === 'CANCELED' || params.currentStatus === 'DRAFT') {
    return params.currentStatus;
  }
  const { totalAmount, paidAmount, balanceDue } = calculateInvoiceBalance(
    params.totalAmount,
    params.paidAmount
  );
  if (totalAmount.isZero() || balanceDue.isZero()) return 'PAID';
  if (isPastDateOnly(params.dueDate, params.today ?? localDateKey())) return 'OVERDUE';
  if (paidAmount.greaterThan(0)) return 'PARTIAL';
  return 'SENT';
}

export function buildCustomerSnapshot(customer: {
  name: string;
  email?: string | null;
  phone?: string | null;
  address?: string | null;
  taxId?: string | null;
}) {
  return {
    customerName: customer.name,
    customerEmail: customer.email ?? null,
    customerPhone: customer.phone ?? null,
    customerAddress: customer.address ?? null,
    customerTaxId: customer.taxId ?? null,
  };
}

export function buildInvoiceItemSnapshot(product: {
  name: string;
  sku?: string | null;
  description?: string | null;
  unit?: string | null;
}) {
  return {
    productName: product.name,
    productSku: product.sku ?? null,
    description: product.description ?? null,
    unit: product.unit ?? null,
  };
}

export function formatInvoiceNumber(params: {
  sequence: number;
  issueDate?: Date;
  prefix?: string;
  sequenceWidth?: number;
}): string {
  if (!Number.isSafeInteger(params.sequence) || params.sequence < 1) {
    throw new Error('Invoice sequence must be a positive integer');
  }
  const issueDate = params.issueDate ?? new Date();
  const prefix = (params.prefix ?? 'INV').trim().toUpperCase();
  if (!/^[A-Z0-9_-]+$/.test(prefix)) throw new Error('Invalid invoice prefix');
  const width = Math.max(1, params.sequenceWidth ?? 4);
  return `${prefix}/${issueDate.getUTCFullYear()}/${String(params.sequence).padStart(
    width,
    '0'
  )}`;
}

export async function generateInvoiceNumber(
  db: DbClient,
  params: {
    companyId: string;
    issueDate?: Date;
    prefix?: string;
    sequenceWidth?: number;
  }
): Promise<string> {
  const issueDate = params.issueDate ?? new Date();
  const prefix = (params.prefix ?? 'INV').trim().toUpperCase();
  const stem = `${prefix}/${issueDate.getUTCFullYear()}/`;
  const recent = await db.invoice.findMany({
    where: { companyId: params.companyId, invoiceNumber: { startsWith: stem } },
    select: { invoiceNumber: true },
    orderBy: { invoiceNumber: 'desc' },
    take: 25,
  });
  const sequence = recent.reduce((maximum, row) => {
    const suffix = row.invoiceNumber.slice(stem.length);
    return /^\d+$/.test(suffix) ? Math.max(maximum, Number(suffix)) : maximum;
  }, 0);
  return formatInvoiceNumber({
    sequence: sequence + 1,
    issueDate,
    prefix,
    sequenceWidth: params.sequenceWidth,
  });
}

export function isPrismaUniqueConflict(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}

/**
 * Generates and creates in one retry loop. The database's
 * @@unique([companyId, invoiceNumber]) constraint arbitrates concurrent callers.
 */
export async function createWithInvoiceNumber<T>(
  db: DbClient,
  params: {
    companyId: string;
    issueDate?: Date;
    prefix?: string;
    sequenceWidth?: number;
    maxAttempts?: number;
  },
  create: (invoiceNumber: string) => Promise<T>
): Promise<T> {
  const maxAttempts = Math.max(1, params.maxAttempts ?? 5);
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const invoiceNumber = await generateInvoiceNumber(db, params);
    try {
      return await create(invoiceNumber);
    } catch (error) {
      if (!isPrismaUniqueConflict(error) || attempt === maxAttempts) throw error;
    }
  }
  throw new Error('Unable to allocate invoice number');
}

export type InvoiceForPaymentAllocation = {
  invoiceId: string;
  dueDate: Date | string;
  balanceDue: DecimalInput;
};

export function allocatePaymentFifo(
  paymentAmount: DecimalInput,
  invoices: InvoiceForPaymentAllocation[]
) {
  let remaining = money(nonNegativeDecimal(paymentAmount, 'paymentAmount'));
  const ordered = [...invoices].sort((left, right) => {
    const byDate = utcDateOnlyKey(left.dueDate).localeCompare(utcDateOnlyKey(right.dueDate));
    return byDate || left.invoiceId.localeCompare(right.invoiceId);
  });
  const allocations: { invoiceId: string; amount: Prisma.Decimal }[] = [];

  for (const invoice of ordered) {
    if (remaining.isZero()) break;
    const balanceDue = money(nonNegativeDecimal(invoice.balanceDue, 'balanceDue'));
    const amount = money(Prisma.Decimal.min(remaining, balanceDue));
    if (amount.isZero()) continue;
    allocations.push({ invoiceId: invoice.invoiceId, amount });
    remaining = money(remaining.minus(amount));
  }
  return { allocations, unallocatedAmount: remaining };
}

export function validatePaymentAllocations(
  paymentAmount: DecimalInput,
  allocations: { invoiceId: string; amount: DecimalInput }[]
) {
  const payment = money(nonNegativeDecimal(paymentAmount, 'paymentAmount'));
  const seen = new Set<string>();
  let allocatedAmount = ZERO;
  const normalized = allocations.map((allocation) => {
    if (!allocation.invoiceId || seen.has(allocation.invoiceId)) {
      throw new Error('Each invoice may be allocated only once per payment');
    }
    seen.add(allocation.invoiceId);
    const amount = money(nonNegativeDecimal(allocation.amount, 'allocation.amount'));
    if (!amount.greaterThan(0)) throw new Error('Allocation amount must be positive');
    allocatedAmount = allocatedAmount.plus(amount);
    return { invoiceId: allocation.invoiceId, amount };
  });
  allocatedAmount = money(allocatedAmount);
  if (allocatedAmount.greaterThan(payment)) {
    throw new Error('Allocated amount cannot exceed payment amount');
  }
  return {
    allocations: normalized,
    allocatedAmount,
    unallocatedAmount: money(payment.minus(allocatedAmount)),
  };
}

export function normalizeIdempotencyKey(value: string): string {
  const normalized = value.trim();
  if (!normalized || normalized.length > 191) {
    throw new Error('Idempotency key must contain 1 to 191 characters');
  }
  return normalized;
}

/** Data for optimistic updates guarded by companyId + version in updateMany. */
export function invoiceVersionGuard(companyId: string, invoiceId: string, version: number) {
  if (!Number.isSafeInteger(version) || version < 0) {
    throw new Error('Invalid invoice version');
  }
  return {
    where: { id: invoiceId, companyId, version },
    data: { version: { increment: 1 as const } },
  };
}

export function assertOptimisticUpdate(count: number): void {
  if (count !== 1) {
    throw new Error('Invoice changed concurrently; reload it before retrying');
  }
}
