import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireSensitiveAccessForUser } from '@/lib/two-factor';
import { requireCompanyAccess } from '@/lib/api-auth';
import { subscriptionError } from '@/lib/subscription/enforce';
import { requireAccountWritable } from '@/lib/subscription/resource-lock';
import { invalidateCompanyData } from '@/lib/cache/company-view-cache';
import { writeWorkspaceActivity } from '@/lib/workspace-activity';
import { hasOpenAdvanceForAccount } from '@/lib/pocket-advances';

export async function PUT(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authResult = await requireCompanyAccess({ write: true });
    if (!authResult.ok) return authResult.response;
    const { companyId, userId } = authResult.auth;
    const { id } = await params;

    const existing = await prisma.account.findFirst({ where: { id, companyId } });
    if (!existing) {
      return NextResponse.json({ error: 'Rekening tidak ditemukan' }, { status: 404 });
    }

    const lockViolation = await requireAccountWritable(companyId, id);
    if (lockViolation) return subscriptionError(lockViolation);

    const body = await req.json();
    const { name, type, initialBalance, color } = body;

    const updated = await prisma.account.update({
      where: { id },
      data: {
        ...(name && { name: name.trim() }),
        ...(type && { type }),
        ...(initialBalance !== undefined && { initialBalance: parseFloat(initialBalance) }),
        ...(color && { color }),
      },
    });

    await writeWorkspaceActivity({
      companyId,
      actorUserId: userId,
      action: 'UPDATE',
      resourceType: 'ACCOUNT',
      resourceId: updated.id,
      title: 'Rekening diperbarui',
      description: updated.name,
      amount: updated.initialBalance,
      metadata: { type: updated.type },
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

    const existing = await prisma.account.findFirst({ where: { id, companyId } });
    if (!existing) {
      return NextResponse.json({ error: 'Rekening tidak ditemukan' }, { status: 404 });
    }

    if (await hasOpenAdvanceForAccount(companyId, id)) {
      return NextResponse.json(
        { error: 'Rekening masih dipakai oleh talangan aktif' },
        { status: 409 }
      );
    }

    const [txCount, transferCount, pocketCount] = await Promise.all([
      prisma.transaction.count({ where: { accountId: id, companyId } }),
      prisma.accountTransfer.count({
        where: {
          companyId,
          OR: [{ fromAccountId: id }, { toAccountId: id }],
        },
      }),
      prisma.allocationCategory.count({
        where: { accountId: id, companyId, kind: 'USER' },
      }),
    ]);

    if (txCount > 0 || transferCount > 0) {
      return NextResponse.json(
        { error: 'Rekening tidak bisa dihapus karena masih memiliki transaksi atau transfer' },
        { status: 400 }
      );
    }

    if (pocketCount > 0) {
      return NextResponse.json(
        { error: 'Lepas tautan kantong dari rekening ini terlebih dahulu sebelum menghapus' },
        { status: 400 }
      );
    }

    await prisma.account.delete({ where: { id } });
    await writeWorkspaceActivity({
      companyId,
      actorUserId: userId,
      action: 'DELETE',
      resourceType: 'ACCOUNT',
      resourceId: existing.id,
      title: 'Rekening dihapus',
      description: existing.name,
      amount: existing.initialBalance,
      metadata: {
        type: existing.type,
        snapshot: {
          version: 1,
          id: existing.id,
          name: existing.name,
          type: existing.type,
          initialBalance: existing.initialBalance,
          color: existing.color,
          sortOrder: existing.sortOrder,
          companyId: existing.companyId,
          accountGroupId: existing.accountGroupId,
        },
      },
    });
    await invalidateCompanyData(companyId);
    return NextResponse.json({ message: 'Rekening berhasil dihapus' });
  } catch (error) {
    console.error('API Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
