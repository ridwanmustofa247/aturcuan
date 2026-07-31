import { NextResponse } from 'next/server';
import { requireCompanyAccess } from '@/lib/api-auth';
import {
  invoiceDetailInclude,
  isConcurrencyError,
  parseInvoiceDraft,
  parseVersion,
} from '@/lib/invoice-api';
import { assertOptimisticUpdate, serializeInvoice } from '@/lib/invoices';
import { prisma } from '@/lib/prisma';
import { invalidateCompanyDependencies } from '@/lib/cache/company-view-cache';

type Context = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: Context) {
  try {
    const authResult = await requireCompanyAccess({ feature: 'invoicing' });
    if (!authResult.ok) return authResult.response;
    const { companyId } = authResult.auth;
    const { id } = await params;

    const invoice = await prisma.invoice.findFirst({
      where: { id, companyId },
      include: invoiceDetailInclude,
    });
    if (!invoice) {
      return NextResponse.json({ error: 'Invoice tidak ditemukan' }, { status: 404 });
    }
    return NextResponse.json(serializeInvoice(invoice));
  } catch (error) {
    console.error('GET /api/invoices/[id]', error);
    return NextResponse.json({ error: 'Gagal memuat invoice' }, { status: 500 });
  }
}

export async function PUT(req: Request, { params }: Context) {
  try {
    const authResult = await requireCompanyAccess({ write: true, feature: 'invoicing' });
    if (!authResult.ok) return authResult.response;
    const { companyId } = authResult.auth;
    const { id } = await params;
    const body = (await req.json()) as Record<string, unknown>;
    const version = parseVersion(body.version);

    const invoice = await prisma.$transaction(async (db) => {
      const existing = await db.invoice.findFirst({
        where: { id, companyId },
        select: { id: true, status: true, version: true },
      });
      if (!existing) throw new Error('Invoice tidak ditemukan');
      if (existing.status !== 'DRAFT') throw new Error('Hanya draft yang dapat diubah');
      if (existing.version !== version) throw new Error('Invoice berubah; muat ulang sebelum mencoba lagi');

      const draft = await parseInvoiceDraft(db, companyId, body);
      const updated = await db.invoice.updateMany({
        where: { id, companyId, status: 'DRAFT', version },
        data: {
          customerId: draft.customerId,
          customerName: draft.customerName,
          customerEmail: draft.customerEmail,
          customerPhone: draft.customerPhone,
          customerAddress: draft.customerAddress,
          customerTaxId: draft.customerTaxId,
          issueDate: draft.issueDate,
          dueDate: draft.dueDate,
          currency: draft.currency,
          subtotal: draft.subtotal,
          discountAmount: draft.discountAmount,
          taxAmount: draft.taxAmount,
          totalAmount: draft.totalAmount,
          paidAmount: 0,
          balanceDue: draft.balanceDue,
          notes: draft.notes,
          terms: draft.terms,
          version: { increment: 1 },
        },
      });
      assertOptimisticUpdate(updated.count);
      await db.invoiceItem.deleteMany({ where: { invoiceId: id, companyId } });
      await db.invoiceItem.createMany({
        data: draft.items.map((item) => ({ ...item, invoiceId: id })),
      });
      return db.invoice.findUniqueOrThrow({ where: { id }, include: invoiceDetailInclude });
    });

    await invalidateCompanyDependencies(companyId, ['invoice-data']);
    return NextResponse.json(serializeInvoice(invoice));
  } catch (error) {
    if (isConcurrencyError(error)) {
      return NextResponse.json({ error: error instanceof Error ? error.message : 'Konflik data' }, { status: 409 });
    }
    if (error instanceof Error && error.message === 'Invoice tidak ditemukan') {
      return NextResponse.json({ error: error.message }, { status: 404 });
    }
    if (error instanceof Error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    console.error('PUT /api/invoices/[id]', error);
    return NextResponse.json({ error: 'Gagal memperbarui invoice' }, { status: 500 });
  }
}

export async function DELETE(req: Request, { params }: Context) {
  try {
    const authResult = await requireCompanyAccess({ write: true, feature: 'invoicing' });
    if (!authResult.ok) return authResult.response;
    const { companyId } = authResult.auth;
    const { id } = await params;
    const version = parseVersion(new URL(req.url).searchParams.get('version'));

    await prisma.$transaction(async (db) => {
      const invoice = await db.invoice.findFirst({
        where: { id, companyId },
        select: { status: true, version: true },
      });
      if (!invoice) throw new Error('Invoice tidak ditemukan');
      if (invoice.status !== 'DRAFT') throw new Error('Hanya draft yang dapat dihapus');
      if (invoice.version !== version) throw new Error('Invoice berubah; muat ulang sebelum mencoba lagi');
      const deleted = await db.invoice.deleteMany({
        where: { id, companyId, status: 'DRAFT', version },
      });
      assertOptimisticUpdate(deleted.count);
    });

    await invalidateCompanyDependencies(companyId, ['invoice-data']);
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (isConcurrencyError(error)) {
      return NextResponse.json({ error: error instanceof Error ? error.message : 'Konflik data' }, { status: 409 });
    }
    if (error instanceof Error && error.message === 'Invoice tidak ditemukan') {
      return NextResponse.json({ error: error.message }, { status: 404 });
    }
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Gagal menghapus invoice' },
      { status: 400 }
    );
  }
}
