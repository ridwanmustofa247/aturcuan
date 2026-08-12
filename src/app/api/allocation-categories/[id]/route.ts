import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { ALLOCATION_KIND } from '@/lib/bootstrap-company';
import { requireSensitiveAccessForUser } from '@/lib/two-factor';
import { requireCompanyAccess } from '@/lib/api-auth';
import { requireFeature, subscriptionError } from '@/lib/subscription/enforce';
import { requireAllocationWritable } from '@/lib/subscription/resource-lock';
import { invalidateCompanyData } from '@/lib/cache/company-view-cache';
import { writeWorkspaceActivity } from '@/lib/workspace-activity';
import { hasOpenAdvanceForPocket } from '@/lib/pocket-advances';

const accountSelect = { id: true, name: true, color: true, type: true };

const includeRelations = {
  account: { select: accountSelect },
  allocationGroup: { select: { id: true, name: true, color: true, sortOrder: true } },
};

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
    const { name, color, icon, accountId, minimumSafeBalance } = body;

    const existing = await prisma.allocationCategory.findFirst({
      where: { id, companyId },
    });

    if (!existing) {
      return NextResponse.json({ error: 'Pos alokasi tidak ditemukan' }, { status: 404 });
    }

    if (existing.kind === ALLOCATION_KIND.UNALLOCATED) {
      return NextResponse.json({ error: 'Kantong sistem tidak bisa diubah' }, { status: 400 });
    }

    const lockViolation = await requireAllocationWritable(companyId, id);
    if (lockViolation) return subscriptionError(lockViolation);

    if (accountId !== undefined && (accountId === null || accountId === '')) {
      return NextResponse.json({ error: 'Kantong wajib dikaitkan ke rekening' }, { status: 400 });
    }

    let linkedAccountId: string | undefined = undefined;
    if (accountId !== undefined) {
      const account = await prisma.account.findFirst({
        where: { id: accountId, companyId },
      });
      if (!account) {
        return NextResponse.json({ error: 'Rekening tidak valid' }, { status: 400 });
      }
      linkedAccountId = account.id;
    }

    const hasOpenAdvance = await hasOpenAdvanceForPocket(companyId, id);
    if (accountId !== undefined && linkedAccountId !== existing.accountId && hasOpenAdvance) {
      return NextResponse.json(
        { error: 'Rekening kantong tidak dapat diubah selama ada talangan aktif' },
        { status: 409 }
      );
    }

    let parsedSafeBalance: number | null | undefined;
    if (minimumSafeBalance !== undefined) {
      const featureViolation = await requireFeature(companyId, 'pocket_advances');
      if (featureViolation) return subscriptionError(featureViolation);
      if (minimumSafeBalance === null || minimumSafeBalance === '') {
        parsedSafeBalance = null;
      } else {
        const numeric = Number(minimumSafeBalance);
        if (!Number.isSafeInteger(numeric) || numeric < 0) {
          return NextResponse.json(
            { error: 'Saldo aman harus berupa rupiah bulat minimal 0' },
            { status: 400 }
          );
        }
        parsedSafeBalance = numeric;
      }
    }

    const nextAccountId = linkedAccountId ?? existing.accountId;
    if (!nextAccountId) {
      return NextResponse.json({ error: 'Kantong wajib dikaitkan ke rekening' }, { status: 400 });
    }

    const updated = await prisma.allocationCategory.update({
      where: { id },
      data: {
        ...(name && { name: name.trim() }),
        ...(color && { color }),
        ...(icon && { icon }),
        accountId: nextAccountId,
        ...(minimumSafeBalance !== undefined && { minimumSafeBalance: parsedSafeBalance }),
      },
      include: includeRelations,
    });

    await writeWorkspaceActivity({
      companyId,
      actorUserId: userId,
      action: 'UPDATE',
      resourceType: 'POCKET',
      resourceId: updated.id,
      title: 'Kantong diperbarui',
      description: updated.name,
      metadata: {
        accountName: updated.account?.name,
        minimumSafeBalance: updated.minimumSafeBalance,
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
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authResult = await requireCompanyAccess({ write: true });
    if (!authResult.ok) return authResult.response;
    const { companyId, userId } = authResult.auth;

    const sensitiveBlock = await requireSensitiveAccessForUser(userId, authResult.auth.session);
    if (sensitiveBlock) return sensitiveBlock;

    const { id } = await params;

    const existing = await prisma.allocationCategory.findFirst({
      where: { id, companyId },
      include: { budgets: true },
    });

    if (!existing) {
      return NextResponse.json({ error: 'Pos alokasi tidak ditemukan' }, { status: 404 });
    }

    if (existing.kind === ALLOCATION_KIND.UNALLOCATED) {
      return NextResponse.json({ error: 'Kantong sistem tidak bisa dihapus' }, { status: 400 });
    }

    if (await hasOpenAdvanceForPocket(companyId, id)) {
      return NextResponse.json(
        { error: 'Kantong masih memiliki talangan aktif dan tidak dapat dihapus' },
        { status: 409 }
      );
    }

    await prisma.budgetAllocation.deleteMany({
      where: { allocationCategoryId: id, companyId },
    });
    await prisma.allocationCategory.delete({ where: { id } });

    await writeWorkspaceActivity({
      companyId,
      actorUserId: userId,
      action: 'DELETE',
      resourceType: 'POCKET',
      resourceId: existing.id,
      title: 'Kantong dihapus',
      description: existing.name,
      metadata: {
        accountId: existing.accountId,
        snapshot: {
          version: 1,
          id: existing.id,
          name: existing.name,
          color: existing.color,
          icon: existing.icon,
          sortOrder: existing.sortOrder,
          kind: existing.kind,
          sharePercent: existing.sharePercent,
          companyId: existing.companyId,
          accountId: existing.accountId,
          allocationGroupId: existing.allocationGroupId,
          budgets: existing.budgets.map((budget) => ({
            id: budget.id,
            mode: budget.mode,
            percentage: budget.percentage,
            nominalAmount: budget.nominalAmount,
            period: budget.period,
          })),
        },
      },
    });
    await invalidateCompanyData(companyId);
    return NextResponse.json({ message: 'Pos alokasi berhasil dihapus' });
  } catch (error) {
    console.error('API Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
