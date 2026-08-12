import { Prisma } from '@prisma/client';
import { NextResponse } from 'next/server';
import { removeLedgerForTransaction, resolvePocketForAccount, syncLedgerForTransaction } from '@/lib/allocation-pockets';
import { requireCompanyAccess } from '@/lib/api-auth';
import { isConcurrencyError, parseVersion } from '@/lib/invoice-api';
import {
  assertOptimisticUpdate,
  dateOnlyToUtc,
  deriveInvoiceStatus,
  isPrismaUniqueConflict,
  money,
  nonNegativeDecimal,
  normalizeIdempotencyKey,
  serializeInvoice,
} from '@/lib/invoices';
import { prisma } from '@/lib/prisma';
import { requireSensitiveAccessForUser } from '@/lib/two-factor';
import { invalidateCompanyDependencies } from '@/lib/cache/company-view-cache';

type Context = { params: Promise<{ id: string }> };

async function ensureSalesCategory(db: Prisma.TransactionClient, companyId: string) {
  const existing = await db.category.findFirst({
    where: { companyId, name: 'Penjualan / Omzet', type: 'INCOME' },
    select: { id: true },
  });
  if (existing) return existing.id;
  const created = await db.category.create({
    data: {
      companyId,
      name: 'Penjualan / Omzet',
      type: 'INCOME',
      icon: 'ShoppingBag',
      color: '#10b981',
    },
    select: { id: true },
  });
  return created.id;
}

export async function GET(_req: Request, { params }: Context) {
  try {
    const authResult = await requireCompanyAccess({ feature: 'invoicing' });
    if (!authResult.ok) return authResult.response;
    const { companyId } = authResult.auth;
    const { id } = await params;
    const invoice = await prisma.invoice.findFirst({
      where: { id, companyId },
      select: { id: true },
    });
    if (!invoice) {
      return NextResponse.json({ error: 'Invoice tidak ditemukan' }, { status: 404 });
    }

    const allocations = await prisma.invoicePaymentAllocation.findMany({
      where: { companyId, invoiceId: id },
      include: {
        payment: {
          include: {
            account: { select: { id: true, name: true, color: true } },
            allocationCategory: { select: { id: true, name: true, color: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
    return NextResponse.json(
      serializeInvoice({
        payments: allocations.map((allocation) => ({
          ...allocation.payment,
          allocatedAmount: allocation.amount,
        })),
      })
    );
  } catch (error) {
    console.error('GET /api/invoices/[id]/payments', error);
    return NextResponse.json({ error: 'Gagal memuat pembayaran' }, { status: 500 });
  }
}

export async function POST(req: Request, { params }: Context) {
  try {
    const authResult = await requireCompanyAccess({ write: true, feature: 'invoicing' });
    if (!authResult.ok) return authResult.response;
    const { companyId, userId } = authResult.auth;
    const { id } = await params;
    const body = (await req.json()) as Record<string, unknown>;
    const version = parseVersion(body.version);
    const accountId = typeof body.accountId === 'string' ? body.accountId.trim() : '';
    const allocationCategoryId =
      typeof body.allocationCategoryId === 'string' && body.allocationCategoryId.trim()
        ? body.allocationCategoryId.trim()
        : null;
    const method = typeof body.method === 'string' ? body.method.trim() : '';
    const reference = typeof body.reference === 'string' ? body.reference.trim() : '';
    const note = typeof body.note === 'string' ? body.note.trim() : '';
    const rawKey = typeof body.idempotencyKey === 'string' ? body.idempotencyKey : '';
    let idempotencyKey: string;
    try {
      idempotencyKey = normalizeIdempotencyKey(rawKey);
    } catch {
      return NextResponse.json(
        { error: 'Kunci idempotensi wajib diisi dan maksimal 191 karakter' },
        { status: 400 }
      );
    }

    if (!accountId) {
      return NextResponse.json({ error: 'Rekening penerima wajib dipilih' }, { status: 400 });
    }
    if (method.length > 80 || reference.length > 191 || note.length > 1000) {
      return NextResponse.json({ error: 'Data pembayaran terlalu panjang' }, { status: 400 });
    }

    let amount: Prisma.Decimal;
    let paymentDate: Date;
    try {
      amount = money(nonNegativeDecimal(String(body.amount ?? ''), 'amount'));
      if (!amount.greaterThan(0)) throw new Error();
      paymentDate =
        typeof body.paymentDate === 'string'
          ? dateOnlyToUtc(body.paymentDate)
          : new Date();
    } catch {
      return NextResponse.json(
        { error: 'Nominal harus lebih dari 0 dan tanggal pembayaran harus valid' },
        { status: 400 }
      );
    }

    const result = await prisma.$transaction(async (db) => {
      const invoice = await db.invoice.findFirst({
        where: { id, companyId },
        select: {
          id: true,
          invoiceNumber: true,
          status: true,
          version: true,
          totalAmount: true,
          paidAmount: true,
          balanceDue: true,
          dueDate: true,
        },
      });
      if (!invoice) throw new Error('Invoice tidak ditemukan');
      if (!['SENT', 'PARTIAL', 'OVERDUE'].includes(invoice.status)) {
        throw new Error('Invoice ini tidak dapat menerima pembayaran');
      }
      if (invoice.version !== version) throw new Error('Invoice berubah; muat ulang sebelum mencoba lagi');
      if (amount.greaterThan(invoice.balanceDue)) throw new Error('Pembayaran melebihi sisa tagihan');

      const duplicate = await db.invoicePayment.findFirst({
        where: { companyId, idempotencyKey },
        select: { id: true },
      });
      if (duplicate) throw new Error('Kunci idempotensi pembayaran sudah digunakan');

      const account = await db.account.findFirst({
        where: { id: accountId, companyId },
        select: { id: true },
      });
      if (!account) throw new Error('Rekening penerima tidak valid');
      if (allocationCategoryId) {
        const chosenPocket = await db.allocationCategory.findFirst({
          where: { id: allocationCategoryId, companyId, accountId },
          select: { id: true },
        });
        if (!chosenPocket) throw new Error('Kantong tidak valid untuk rekening ini');
      }
      const pocket = await resolvePocketForAccount(db, {
        companyId,
        accountId,
        allocationCategoryId,
      });
      if (!pocket.ok) throw new Error(pocket.error);

      const categoryId = await ensureSalesCategory(db, companyId);
      const transaction = await db.transaction.create({
        data: {
          companyId,
          createdById: userId,
          date: paymentDate,
          amount: amount.toNumber(),
          description: `Pembayaran invoice ${invoice.invoiceNumber}${note ? ` · ${note}` : ''}`,
          type: 'INCOME',
          categoryId,
          accountId,
          allocationCategoryId: pocket.allocationCategoryId,
        },
      });
      await syncLedgerForTransaction(db, transaction);

      const payment = await db.invoicePayment.create({
        data: {
          companyId,
          createdById: userId,
          amount,
          paymentDate,
          method: method || null,
          reference: reference || null,
          note: note || null,
          idempotencyKey,
          accountId,
          allocationCategoryId: pocket.allocationCategoryId,
          transactionId: transaction.id,
          allocations: {
            create: { companyId, invoiceId: id, amount },
          },
        },
        include: {
          account: { select: { id: true, name: true, color: true } },
          allocationCategory: { select: { id: true, name: true, color: true } },
        },
      });

      const paidAmount = money(invoice.paidAmount.plus(amount));
      const balanceDue = money(invoice.totalAmount.minus(paidAmount));
      const status = deriveInvoiceStatus({
        currentStatus: invoice.status,
        totalAmount: invoice.totalAmount,
        paidAmount,
        dueDate: invoice.dueDate,
      });
      const updated = await db.invoice.updateMany({
        where: { id, companyId, version, balanceDue: { gte: amount } },
        data: {
          paidAmount,
          balanceDue,
          status,
          paidAt: status === 'PAID' ? paymentDate : null,
          version: { increment: 1 },
        },
      });
      assertOptimisticUpdate(updated.count);
      return { payment, invoice: await db.invoice.findUniqueOrThrow({ where: { id } }) };
    });

    await invalidateCompanyDependencies(companyId, ['company-data', 'invoice-data']);
    return NextResponse.json(serializeInvoice(result), { status: 201 });
  } catch (error) {
    if (isConcurrencyError(error)) {
      return NextResponse.json({ error: error instanceof Error ? error.message : 'Konflik data' }, { status: 409 });
    }
    if (isPrismaUniqueConflict(error)) {
      return NextResponse.json({ error: 'Kunci idempotensi pembayaran sudah digunakan' }, { status: 409 });
    }
    const message = error instanceof Error ? error.message : 'Gagal mencatat pembayaran';
    return NextResponse.json(
      { error: message },
      {
        status:
          message === 'Invoice tidak ditemukan'
            ? 404
            : message.includes('idempotensi')
              ? 409
              : 400,
      }
    );
  }
}

export async function DELETE(req: Request, { params }: Context) {
  try {
    const authResult = await requireCompanyAccess({ write: true, feature: 'invoicing' });
    if (!authResult.ok) return authResult.response;
    const { companyId, userId } = authResult.auth;
    const sensitiveBlock = await requireSensitiveAccessForUser(userId, authResult.auth.session);
    if (sensitiveBlock) return sensitiveBlock;
    const { id } = await params;
    const { searchParams } = new URL(req.url);
    const paymentId = searchParams.get('paymentId')?.trim();
    const version = parseVersion(searchParams.get('version'));
    if (!paymentId) {
      return NextResponse.json({ error: 'paymentId wajib diisi' }, { status: 400 });
    }

    const invoice = await prisma.$transaction(async (db) => {
      const current = await db.invoice.findFirst({
        where: { id, companyId },
        select: {
          status: true,
          version: true,
          totalAmount: true,
          paidAmount: true,
          dueDate: true,
        },
      });
      if (!current) throw new Error('Invoice tidak ditemukan');
      if (current.version !== version) throw new Error('Invoice berubah; muat ulang sebelum mencoba lagi');
      if (current.status === 'CANCELED' || current.status === 'DRAFT') {
        throw new Error('Pembayaran invoice ini tidak dapat dihapus');
      }

      const allocation = await db.invoicePaymentAllocation.findFirst({
        where: { companyId, invoiceId: id, paymentId },
        include: { payment: true },
      });
      if (!allocation) throw new Error('Pembayaran tidak ditemukan');

      const paidAmount = money(current.paidAmount.minus(allocation.amount));
      if (paidAmount.isNegative()) throw new Error('Data pembayaran invoice tidak konsisten');
      const balanceDue = money(current.totalAmount.minus(paidAmount));
      const status = deriveInvoiceStatus({
        currentStatus: current.status,
        totalAmount: current.totalAmount,
        paidAmount,
        dueDate: current.dueDate,
      });
      const updated = await db.invoice.updateMany({
        where: { id, companyId, version },
        data: {
          paidAmount,
          balanceDue,
          status,
          paidAt: null,
          version: { increment: 1 },
        },
      });
      assertOptimisticUpdate(updated.count);

      if (allocation.payment.transactionId) {
        await removeLedgerForTransaction(db, allocation.payment.transactionId);
      }
      await db.invoicePayment.delete({ where: { id: paymentId } });
      if (allocation.payment.transactionId) {
        await db.transaction.deleteMany({
          where: { id: allocation.payment.transactionId, companyId },
        });
      }
      return db.invoice.findUniqueOrThrow({ where: { id } });
    });

    await invalidateCompanyDependencies(companyId, ['company-data', 'invoice-data']);
    return NextResponse.json({ ok: true, invoice: serializeInvoice(invoice) });
  } catch (error) {
    if (isConcurrencyError(error)) {
      return NextResponse.json({ error: error instanceof Error ? error.message : 'Konflik data' }, { status: 409 });
    }
    const message = error instanceof Error ? error.message : 'Gagal menghapus pembayaran';
    return NextResponse.json(
      { error: message },
      {
        status:
          message === 'Invoice tidak ditemukan' || message === 'Pembayaran tidak ditemukan'
            ? 404
            : 400,
      }
    );
  }
}
