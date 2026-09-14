import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireCompanyAccess } from '@/lib/api-auth';

type ActivityKind = 'INCOME' | 'EXPENSE' | 'TRANSFER' | 'ACTIVITY';

function parseMetadata(value: string | null) {
  if (!value) return null;
  try {
    return JSON.parse(value) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function objectValue(value: unknown) {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

export async function GET(request: Request) {
  try {
    const authResult = await requireCompanyAccess();
    if (!authResult.ok) return authResult.response;

    const { companyId, role } = authResult.auth;
    const { searchParams } = new URL(request.url);
    const rawLimit = Number(searchParams.get('limit') || 60);
    const limit = Math.min(Math.max(Number.isFinite(rawLimit) ? rawLimit : 60, 10), 100);

    const [transactions, transfers, logs, restoreLogs] = await Promise.all([
      prisma.transaction.findMany({
        where: { companyId },
        orderBy: [{ createdAt: 'desc' }],
        take: limit,
        include: {
          category: { select: { name: true, color: true } },
          account: { select: { name: true } },
          transferAdminFeeFor: { select: { id: true } },
        },
      }),
      prisma.accountTransfer.findMany({
        where: { companyId },
        orderBy: [{ createdAt: 'desc' }],
        take: limit,
        include: {
          fromAccount: { select: { name: true } },
          toAccount: { select: { name: true } },
        },
      }),
      prisma.workspaceActivityLog.findMany({
        where: { companyId },
        orderBy: [{ createdAt: 'desc' }],
        take: limit,
        include: {
          actor: { select: { name: true, email: true } },
        },
      }),
      prisma.workspaceActivityLog.findMany({
        where: { companyId, action: 'RESTORE' },
        orderBy: [{ createdAt: 'desc' }],
        take: 1000,
        select: { resourceType: true, resourceId: true, metadataJson: true },
      }),
    ]);

    const restoredActivityIds = new Set(
      restoreLogs
        .map((restoreLog) => {
          const metadata = parseMetadata(restoreLog.metadataJson);
          return typeof metadata?.restoredFromActivityId === 'string'
            ? metadata.restoredFromActivityId
            : null;
        })
        .filter((id): id is string => Boolean(id))
    );

    const loggedResourceKeys = new Set(
      logs
        .filter((log) => log.resourceId)
        .map((log) => log.resourceType + ':' + log.resourceId)
    );

    const actorUserIds = Array.from(
      new Set([
        ...transactions.map((transaction) => transaction.createdById),
        ...transfers.map((transfer) => transfer.createdById),
        ...logs.map((log) => log.actorUserId).filter((id): id is string => Boolean(id)),
      ])
    );
    const actorMemberships = await prisma.member.findMany({
      where: { companyId, userId: { in: actorUserIds } },
      select: {
        userId: true,
        role: true,
        user: { select: { name: true, email: true } },
      },
    });
    const actorById = new Map(
      actorMemberships.map((membership) => [membership.userId, membership.user])
    );
    const actorRoleById = new Map(
      actorMemberships.map((membership) => [membership.userId, membership.role])
    );

    const transactionItems = transactions
      .filter(
        (transaction) =>
          !transaction.transferAdminFeeFor && !loggedResourceKeys.has('TRANSACTION:' + transaction.id)
      )
      .map((transaction) => ({
        id: `transaction:${transaction.id}`,
        kind: (transaction.type === 'INCOME' ? 'INCOME' : 'EXPENSE') as ActivityKind,
        title: transaction.type === 'INCOME' ? 'Pemasukan dicatat' : 'Pengeluaran dicatat',
        description: transaction.description,
        amount: transaction.type === 'INCOME' ? transaction.amount : -transaction.amount,
        activityAt: transaction.createdAt.toISOString(),
        transactionDate: transaction.date.toISOString(),
        categoryName: transaction.category.name,
        categoryColor: transaction.category.color,
        accountName: transaction.account?.name || null,
        fromAccountName: null,
        toAccountName: null,
        actorName:
          actorById.get(transaction.createdById)?.name ||
          actorById.get(transaction.createdById)?.email ||
          null,
        actorRole: actorRoleById.get(transaction.createdById) || null,
        sourceActivityId: null,
        canRestore: false,
        restored: false,
      }));

    const transferItems = transfers
      .filter((transfer) => !loggedResourceKeys.has('TRANSFER:' + transfer.id))
      .map((transfer) => ({
        id: `transfer:${transfer.id}`,
        kind: 'TRANSFER' as ActivityKind,
        title: 'Transfer antar rekening',
        description: transfer.description,
        amount: -(transfer.amount + transfer.adminFee),
        activityAt: transfer.createdAt.toISOString(),
        transactionDate: transfer.date.toISOString(),
        categoryName: null,
        categoryColor: null,
        accountName: null,
        fromAccountName: transfer.fromAccount.name,
        toAccountName: transfer.toAccount.name,
        actorName:
          actorById.get(transfer.createdById)?.name ||
          actorById.get(transfer.createdById)?.email ||
          null,
        actorRole: actorRoleById.get(transfer.createdById) || null,
        sourceActivityId: null,
        canRestore: false,
        restored: false,
      }));

    const activityItems = logs.map((log) => {
      const metadata = parseMetadata(log.metadataJson);
      const type = typeof metadata?.type === 'string' ? metadata.type : null;
      const snapshot = objectValue(metadata?.snapshot);
      const kind: ActivityKind =
        log.resourceType === 'TRANSACTION' && type === 'INCOME'
          ? 'INCOME'
          : log.resourceType === 'TRANSACTION' && type === 'EXPENSE'
            ? 'EXPENSE'
            : log.resourceType === 'TRANSFER'
              ? 'TRANSFER'
              : 'ACTIVITY';
      return {
        id: `activity:${log.id}`,
        kind,
        title: log.title,
        description: log.description || '',
        amount: log.amount || 0,
        activityAt: log.createdAt.toISOString(),
        transactionDate: log.createdAt.toISOString(),
        categoryName: null,
        categoryColor: null,
        accountName: null,
        fromAccountName: null,
        toAccountName: null,
        actorName:
          (log.actorUserId ? actorById.get(log.actorUserId)?.name : null) ||
          log.actor?.name ||
          log.actor?.email ||
          null,
        actorRole: log.actorUserId ? actorRoleById.get(log.actorUserId) || null : null,
        sourceActivityId: log.id,
        canRestore:
          role === 'OWNER' &&
          log.action === 'DELETE' &&
          Boolean(snapshot) &&
          snapshot?.restorable !== false &&
          !restoredActivityIds.has(log.id),
        restored: restoredActivityIds.has(log.id),
        restoreUnavailableReason:
          role === 'OWNER' &&
          log.action === 'DELETE' &&
          snapshot?.restorable === false &&
          typeof snapshot.restoreReason === 'string'
            ? snapshot.restoreReason
            : null,
      };
    });

    const items = [...transactionItems, ...transferItems, ...activityItems]
      .sort((a, b) => new Date(b.activityAt).getTime() - new Date(a.activityAt).getTime())
      .slice(0, limit);

    return NextResponse.json({ items });
  } catch (error) {
    console.error('GET /api/activity', error);
    return NextResponse.json({ error: 'Gagal memuat log aktivitas' }, { status: 500 });
  }
}
