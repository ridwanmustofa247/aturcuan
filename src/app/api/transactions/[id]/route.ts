import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import {
  removeLedgerForTransaction,
  resolveExpenseAllocationCategory,
  syncLedgerForTransaction,
} from '@/lib/allocation-pockets';
import { requireSensitiveAccessForUser } from '@/lib/two-factor';
import { requireCompanyAccess } from '@/lib/api-auth';
import { subscriptionError } from '@/lib/subscription/enforce';
import { requireAccountWritable } from '@/lib/subscription/resource-lock';
import { invalidateCompanyData } from '@/lib/cache/company-view-cache';
import { writeWorkspaceActivity } from '@/lib/workspace-activity';

export async function PUT(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authResult = await requireCompanyAccess({ write: true });
    if (!authResult.ok) return authResult.response;
    const { companyId, userId } = authResult.auth;
    const { id } = await params;

    const body = await req.json();
    const {
      date,
      amount,
      description,
      categoryId,
      accountId,
      type,
      allocationCategoryId,
      allocateIncome,
    } = body;

    if (allocateIncome !== undefined && typeof allocateIncome !== 'boolean') {
      return NextResponse.json({ error: 'Pilihan alokasi pemasukan tidak valid' }, { status: 400 });
    }

    const existing = await prisma.transaction.findFirst({
      where: { id, companyId },
      include: {
        incomeAllocationPlan: { select: { mode: true } },
        transferAdminFeeFor: { select: { id: true } },
      },
    });

    if (!existing) {
      return NextResponse.json({ error: 'Transaksi tidak ditemukan' }, { status: 404 });
    }
    if (existing.transferAdminFeeFor) {
      return NextResponse.json(
        { error: 'Biaya admin hanya dapat diubah dari transfer terkait' },
        { status: 409 }
      );
    }

    const nextAccountId = accountId || existing.accountId;
    const nextType = type || existing.type;
    const nextAllocateIncome =
      nextType === 'INCOME'
        ? typeof allocateIncome === 'boolean'
          ? allocateIncome
          : existing.incomeAllocationPlan?.mode !== 'NONE'
        : undefined;

    if (nextAccountId) {
      const account = await prisma.account.findFirst({
        where: { id: nextAccountId, companyId },
      });
      if (!account) {
        return NextResponse.json({ error: 'Rekening tidak valid' }, { status: 400 });
      }
      const lockViolation = await requireAccountWritable(companyId, nextAccountId);
      if (lockViolation) return subscriptionError(lockViolation);
    }

    if (existing.accountId && existing.accountId !== nextAccountId) {
      const existingLock = await requireAccountWritable(companyId, existing.accountId);
      if (existingLock) return subscriptionError(existingLock);
    }

    let resolvedPocketId: string | null | undefined = undefined;
    if (nextType === 'EXPENSE' && nextAccountId) {
      const pocketResult = await resolveExpenseAllocationCategory(prisma, {
        companyId,
        accountId: nextAccountId,
        allocationCategoryId:
          allocationCategoryId !== undefined
            ? allocationCategoryId
            : existing.allocationCategoryId,
        requireForMulti: true,
      });
      if (!pocketResult.ok) {
        return NextResponse.json({ error: pocketResult.error }, { status: 400 });
      }
      resolvedPocketId = pocketResult.allocationCategoryId;
    } else if (nextType !== 'EXPENSE') {
      resolvedPocketId = null;
    }

    const updated = await prisma.$transaction(async (db) => {
      const row = await db.transaction.update({
        where: { id },
        data: {
          date: new Date(date),
          amount: parseFloat(amount),
          description,
          categoryId,
          ...(nextAccountId && { accountId: nextAccountId }),
          ...(nextType && { type: nextType }),
          ...(resolvedPocketId !== undefined && {
            allocationCategoryId: resolvedPocketId,
          }),
        },
        include: {
          category: true,
          account: true,
          allocationCategory: { select: { id: true, name: true, color: true } },
        },
      });

      await syncLedgerForTransaction(db, row, { allocateIncome: nextAllocateIncome });
      return db.transaction.findUniqueOrThrow({
        where: { id: row.id },
        include: {
          category: true,
          account: true,
          allocationCategory: { select: { id: true, name: true, color: true } },
          incomeAllocationPlan: { select: { mode: true } },
        },
      });
    });

    await writeWorkspaceActivity({
      companyId,
      actorUserId: userId,
      action: 'UPDATE',
      resourceType: 'TRANSACTION',
      resourceId: updated.id,
      title: 'Transaksi diperbarui',
      description: updated.description,
      amount: updated.type === 'INCOME' ? updated.amount : -updated.amount,
      metadata: {
        type: updated.type,
        ...(updated.type === 'INCOME'
          ? { allocateIncome: updated.incomeAllocationPlan?.mode !== 'NONE' }
          : {}),
      },
    });
    await invalidateCompanyData(companyId);
    return NextResponse.json(updated);
  } catch (error) {
    console.error('API Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authResult = await requireCompanyAccess({ write: true });
    if (!authResult.ok) return authResult.response;
    const { companyId, userId } = authResult.auth;

    const sensitiveBlock = await requireSensitiveAccessForUser(userId, authResult.auth.session);
    if (sensitiveBlock) return sensitiveBlock;

    const { id } = await params;

    const existing = await prisma.transaction.findFirst({
      where: { id, companyId },
      include: {
        incomeAllocationPlan: { select: { mode: true } },
        transferAdminFeeFor: { select: { id: true } },
      },
    });

    if (!existing) {
      return NextResponse.json({ error: 'Transaksi tidak ditemukan' }, { status: 404 });
    }
    if (existing.transferAdminFeeFor) {
      return NextResponse.json(
        { error: 'Biaya admin hanya dapat dihapus dari transfer terkait' },
        { status: 409 }
      );
    }

    await prisma.$transaction(async (db) => {
      await removeLedgerForTransaction(db, id);
      await db.transaction.delete({ where: { id } });
    });

    await writeWorkspaceActivity({
      companyId,
      actorUserId: userId,
      action: 'DELETE',
      resourceType: 'TRANSACTION',
      resourceId: existing.id,
      title: 'Transaksi dihapus',
      description: existing.description,
      amount: existing.type === 'INCOME' ? existing.amount : -existing.amount,
      metadata: {
        type: existing.type,
        snapshot: {
          version: 1,
          id: existing.id,
          date: existing.date.toISOString(),
          amount: existing.amount,
          description: existing.description,
          type: existing.type,
          categoryId: existing.categoryId,
          accountId: existing.accountId,
          allocationCategoryId: existing.allocationCategoryId,
          ...(existing.type === 'INCOME'
            ? { allocateIncome: existing.incomeAllocationPlan?.mode !== 'NONE' }
            : {}),
          companyId: existing.companyId,
          createdById: existing.createdById,
          createdAt: existing.createdAt.toISOString(),
        },
      },
    });
    await invalidateCompanyData(companyId);
    return NextResponse.json({ message: 'Transaksi berhasil dihapus' });
  } catch (error) {
    console.error('API Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
