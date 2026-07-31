import { NextResponse } from 'next/server';
import { requireCompanyAccess } from '@/lib/api-auth';
import { applyInvoiceStockOut } from '@/lib/inventory';
import { isConcurrencyError, parseVersion } from '@/lib/invoice-api';
import { assertOptimisticUpdate, serializeInvoice } from '@/lib/invoices';
import { prisma } from '@/lib/prisma';
import { invalidateCompanyDependencies } from '@/lib/cache/company-view-cache';

type Context = { params: Promise<{ id: string }> };

export async function POST(req: Request, { params }: Context) {
  try {
    const authResult = await requireCompanyAccess({ write: true, feature: 'invoicing' });
    if (!authResult.ok) return authResult.response;
    const { companyId, userId } = authResult.auth;
    const { id } = await params;
    const body = (await req.json()) as Record<string, unknown>;
    const version = parseVersion(body.version);

    const invoice = await prisma.$transaction(async (db) => {
      const current = await db.invoice.findFirst({
        where: { id, companyId },
        select: { status: true, version: true, totalAmount: true, _count: { select: { items: true } } },
      });
      if (!current) throw new Error('Invoice tidak ditemukan');
      if (current.status !== 'DRAFT') throw new Error('Hanya draft yang dapat diterbitkan');
      if (current.version !== version) throw new Error('Invoice berubah; muat ulang sebelum mencoba lagi');
      if (current._count.items === 0 || !current.totalAmount.greaterThan(0)) {
        throw new Error('Invoice belum memiliki item dan total yang valid');
      }

      await applyInvoiceStockOut(db, {
        companyId,
        invoiceId: id,
        createdById: userId,
      });

      const updated = await db.invoice.updateMany({
        where: { id, companyId, status: 'DRAFT', version },
        data: { status: 'SENT', sentAt: new Date(), version: { increment: 1 } },
      });
      assertOptimisticUpdate(updated.count);
      return db.invoice.findUniqueOrThrow({
        where: { id },
        include: { items: { orderBy: { lineNumber: 'asc' } } },
      });
    });

    await invalidateCompanyDependencies(companyId, ['invoice-data', 'inventory-data']);
    return NextResponse.json(serializeInvoice(invoice));
  } catch (error) {
    if (isConcurrencyError(error)) {
      return NextResponse.json({ error: error instanceof Error ? error.message : 'Konflik data' }, { status: 409 });
    }
    const message = error instanceof Error ? error.message : 'Gagal menerbitkan invoice';
    return NextResponse.json(
      { error: message },
      { status: message === 'Invoice tidak ditemukan' ? 404 : 400 }
    );
  }
}
