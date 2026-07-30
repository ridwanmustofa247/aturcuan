import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { verifyCronRequest } from '@/lib/cron-auth';

export async function POST(req: Request) {
  if (!verifyCronRequest(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const now = new Date();
  const [auditLogs, idempotencyKeys] = await Promise.all([
    prisma.adminAuditLog.deleteMany({
      where: { expiresAt: { lt: now } },
    }),
    prisma.apiIdempotencyKey.deleteMany({
      where: { expiresAt: { lt: now } },
    }),
  ]);
  return NextResponse.json({
    ok: true,
    deleted: {
      auditLogs: auditLogs.count,
      idempotencyKeys: idempotencyKeys.count,
    },
  });
}
