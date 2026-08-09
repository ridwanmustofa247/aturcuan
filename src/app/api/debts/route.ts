import { writeWorkspaceActivity } from '@/lib/workspace-activity';
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import {
  createOpeningTransaction,
  debtListInclude,
  getCompanyDebtSummaries,
  parseDebtScheduleInput,
  replaceDebtInstallments,
  resolveOpeningCategoryId,
  serializeDebt,
  type DebtType,
} from '@/lib/debts';
import {
  requireFeature,
  requireTransactionQuota,
  subscriptionError,
} from '@/lib/subscription/enforce';
import { requireCompanyAccess } from '@/lib/api-auth';
import {
  getCachedCompanyView,
  invalidateCompanyData,
} from '@/lib/cache/company-view-cache';

export async function GET(req: Request) {
  try {
    const authResult = await requireCompanyAccess();
    if (!authResult.ok) return authResult.response;
    const { companyId } = authResult.auth;

    const featureViolation = await requireFeature(companyId, 'debts');
    if (featureViolation) return subscriptionError(featureViolation);

    const { searchParams } = new URL(req.url);
    const type = searchParams.get('type');
    const status = searchParams.get('status');
    const search = searchParams.get('search');

    const where: Record<string, unknown> = { companyId };
    if (type === 'UTANG' || type === 'PIUTANG') where.type = type;
    if (status && ['OPEN', 'PARTIAL', 'PAID', 'CANCELED'].includes(status)) {
      where.status = status;
    }
    if (search) {
      where.OR = [
        { title: { contains: search } },
        { description: { contains: search } },
        { contact: { name: { contains: search } } },
      ];
    }

    const payload = await getCachedCompanyView(
      {
        companyId,
        resource: 'debts',
        params: { type, status, search },
      },
      async () => {
        const [rows, summary] = await Promise.all([
          prisma.debt.findMany({
            where,
            include: debtListInclude,
            orderBy: [{ status: 'asc' }, { dueDate: 'asc' }, { createdAt: 'desc' }],
          }),
          getCompanyDebtSummaries(companyId),
        ]);
        return { debts: rows.map((debt) => serializeDebt(debt)), summary };
      }
    );

    return NextResponse.json(payload);
  } catch (error) {
    console.error('GET /api/debts', error);
    return NextResponse.json({ error: 'Gagal memuat utang/piutang' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const authResult = await requireCompanyAccess({ write: true });
    if (!authResult.ok) return authResult.response;
    const { companyId, userId } = authResult.auth;

    const featureViolation = await requireFeature(companyId, 'debts');
    if (featureViolation) return subscriptionError(featureViolation);

    const body = await req.json();
    const type = body.type as DebtType;
    const title = typeof body.title === 'string' ? body.title.trim() : '';
    const description = typeof body.description === 'string' ? body.description.trim() : '';
    const contactId = typeof body.contactId === 'string' ? body.contactId : '';
    const accountId = typeof body.accountId === 'string' ? body.accountId : '';
    const allocationCategoryId =
      typeof body.allocationCategoryId === 'string' ? body.allocationCategoryId : null;
    const amount = Number(body.amount);
    const issueDate = body.issueDate ? new Date(body.issueDate) : new Date();
    const dueDateInput = body.dueDate ? new Date(body.dueDate) : null;

    if (type !== 'UTANG' && type !== 'PIUTANG') {
      return NextResponse.json({ error: 'Tipe tidak valid' }, { status: 400 });
    }
    if (!title || title.length < 2) {
      return NextResponse.json({ error: 'Judul minimal 2 karakter' }, { status: 400 });
    }
    if (!contactId) {
      return NextResponse.json({ error: 'Kontak wajib dipilih' }, { status: 400 });
    }
    if (!accountId) {
      return NextResponse.json({ error: 'Rekening wajib dipilih' }, { status: 400 });
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      return NextResponse.json({ error: 'Nominal harus lebih dari 0' }, { status: 400 });
    }

    let schedule;
    try {
      schedule = parseDebtScheduleInput({
        tenorMonths: body.tenorMonths,
        interestRatePercent: body.interestRatePercent,
        interestPeriod: body.interestPeriod,
        amount,
        issueDate,
        dueDate: dueDateInput,
      });
    } catch (err) {
      return NextResponse.json(
        { error: err instanceof Error ? err.message : 'Data tenor/bunga tidak valid' },
        { status: 400 }
      );
    }

    const contact = await prisma.contact.findFirst({ where: { id: contactId, companyId } });
    if (!contact) {
      return NextResponse.json({ error: 'Kontak tidak valid' }, { status: 400 });
    }

    const account = await prisma.account.findFirst({ where: { id: accountId, companyId } });
    if (!account) {
      return NextResponse.json({ error: 'Rekening tidak valid' }, { status: 400 });
    }

    const quotaViolation = await requireTransactionQuota(companyId);
    if (quotaViolation) return subscriptionError(quotaViolation);

    const categoryId = await resolveOpeningCategoryId(companyId, type);

    const debt = await prisma.$transaction(async (db) => {
      const openingTx = await createOpeningTransaction(db, {
        companyId,
        userId,
        debtType: type,
        title,
        contactName: contact.name,
        amount,
        issueDate,
        accountId,
        categoryId,
        allocationCategoryId,
      });

      const created = await db.debt.create({
        data: {
          companyId,
          contactId,
          type,
          title,
          description,
          amount,
          tenorMonths: schedule.tenorMonths,
          interestRatePercent: schedule.interestRatePercent,
          interestPeriod: schedule.interestPeriod,
          totalInterest: schedule.totalInterest,
          totalPayable: schedule.totalPayable,
          issueDate,
          dueDate: schedule.dueDate,
          status: 'OPEN',
          accountId,
          openingTransactionId: openingTx.id,
          createdById: userId,
        },
      });

      await replaceDebtInstallments(db, created.id, schedule.installments);

      return db.debt.findUniqueOrThrow({
        where: { id: created.id },
        include: debtListInclude,
      });
    });

    await writeWorkspaceActivity({
      companyId,
      actorUserId: userId,
      action: 'CREATE',
      resourceType: 'DEBT',
      resourceId: debt.id,
      title: type === 'UTANG' ? 'Utang ditambahkan' : 'Piutang ditambahkan',
      description: title,
      amount: type === 'UTANG' ? -amount : amount,
      metadata: { type, contactName: contact.name },
    });
    await invalidateCompanyData(companyId);
    return NextResponse.json(serializeDebt(debt), { status: 201 });
  } catch (error) {
    console.error('POST /api/debts', error);
    if (error instanceof Error && error.message.includes('kantong')) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    return NextResponse.json({ error: 'Gagal menambah utang/piutang' }, { status: 500 });
  }
}
