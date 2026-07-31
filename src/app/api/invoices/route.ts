import { Prisma } from '@prisma/client';
import { NextResponse } from 'next/server';
import { requireCompanyAccess } from '@/lib/api-auth';
import { invoiceDetailInclude, parseInvoiceDraft } from '@/lib/invoice-api';
import {
  createWithInvoiceNumber,
  dateOnlyToUtc,
  isInvoiceStatus,
  serializeInvoice,
} from '@/lib/invoices';
import { prisma } from '@/lib/prisma';
import {
  getCachedCompanyView,
  invalidateCompanyDependencies,
} from '@/lib/cache/company-view-cache';

export async function GET(req: Request) {
  try {
    const authResult = await requireCompanyAccess({ feature: 'invoicing' });
    if (!authResult.ok) return authResult.response;
    const { companyId } = authResult.auth;
    const { searchParams } = new URL(req.url);
    const status = searchParams.get('status');
    const customerId = searchParams.get('customerId')?.trim();
    const search = searchParams.get('search')?.trim();
    const from = searchParams.get('from');
    const to = searchParams.get('to');

    if (status && status !== 'all' && !isInvoiceStatus(status)) {
      return NextResponse.json({ error: 'Status invoice tidak valid' }, { status: 400 });
    }
    const statusFilter = isInvoiceStatus(status) ? status : undefined;

    let dateFilter: Prisma.DateTimeFilter | undefined;
    try {
      dateFilter =
        from || to
          ? {
              ...(from ? { gte: dateOnlyToUtc(from) } : {}),
              ...(to ? { lte: dateOnlyToUtc(to) } : {}),
            }
          : undefined;
    } catch {
      return NextResponse.json({ error: 'Filter tanggal tidak valid' }, { status: 400 });
    }

    const where: Prisma.InvoiceWhereInput = {
      companyId,
      ...(statusFilter ? { status: statusFilter } : {}),
      ...(customerId ? { customerId } : {}),
      ...(dateFilter ? { issueDate: dateFilter } : {}),
      ...(search
        ? {
            OR: [
              { invoiceNumber: { contains: search, mode: 'insensitive' } },
              { customerName: { contains: search, mode: 'insensitive' } },
              { customerEmail: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const payload = await getCachedCompanyView(
      {
        companyId,
        resource: 'invoices',
        params: { status: statusFilter || null, customerId, search, from, to },
        dependencies: ['invoice-data'],
      },
      async () => {
        const [invoices, grouped, totals] = await Promise.all([
          prisma.invoice.findMany({
            where,
            select: {
              id: true,
              invoiceNumber: true,
              status: true,
              issueDate: true,
              dueDate: true,
              customerId: true,
              customerName: true,
              totalAmount: true,
              paidAmount: true,
              balanceDue: true,
              version: true,
              updatedAt: true,
            },
            orderBy: [{ issueDate: 'desc' }, { createdAt: 'desc' }],
          }),
          prisma.invoice.groupBy({
            by: ['status'],
            where: { companyId },
            _count: { _all: true },
            _sum: { totalAmount: true, paidAmount: true, balanceDue: true },
          }),
          prisma.invoice.aggregate({
            where: { companyId, status: { not: 'CANCELED' } },
            _count: { _all: true },
            _sum: { totalAmount: true, paidAmount: true, balanceDue: true },
          }),
        ]);

        return serializeInvoice({
          invoices,
          summary: {
            count: totals._count._all,
            totalAmount: totals._sum.totalAmount ?? 0,
            paidAmount: totals._sum.paidAmount ?? 0,
            balanceDue: totals._sum.balanceDue ?? 0,
            byStatus: Object.fromEntries(
              grouped.map((row) => [
                row.status,
                {
                  count: row._count._all,
                  totalAmount: row._sum.totalAmount ?? 0,
                  paidAmount: row._sum.paidAmount ?? 0,
                  balanceDue: row._sum.balanceDue ?? 0,
                },
              ])
            ),
          },
        });
      }
    );

    return NextResponse.json(payload);
  } catch (error) {
    console.error('GET /api/invoices', error);
    return NextResponse.json({ error: 'Gagal memuat invoice' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const authResult = await requireCompanyAccess({ write: true, feature: 'invoicing' });
    if (!authResult.ok) return authResult.response;
    const { companyId, userId } = authResult.auth;
    const body = (await req.json()) as Record<string, unknown>;

    const invoice = await prisma.$transaction(async (db) => {
      const draft = await parseInvoiceDraft(db, companyId, body);
      return createWithInvoiceNumber(
        db,
        { companyId, issueDate: draft.issueDate },
        (invoiceNumber) =>
          db.invoice.create({
            data: {
              companyId,
              createdById: userId,
              invoiceNumber,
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
              balanceDue: draft.balanceDue,
              notes: draft.notes,
              terms: draft.terms,
              items: { create: draft.items },
            },
            include: invoiceDetailInclude,
          })
      );
    });

    await invalidateCompanyDependencies(companyId, ['invoice-data']);
    return NextResponse.json(serializeInvoice(invoice), { status: 201 });
  } catch (error) {
    if (error instanceof Error && !error.message.includes('Unable to allocate')) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    console.error('POST /api/invoices', error);
    return NextResponse.json({ error: 'Gagal membuat invoice' }, { status: 500 });
  }
}
