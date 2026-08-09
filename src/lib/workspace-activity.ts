import { prisma } from '@/lib/prisma';
import type { Prisma } from '@prisma/client';

type ActivityDb = typeof prisma | Prisma.TransactionClient;

export type WorkspaceActivityInput = {
  companyId: string;
  actorUserId?: string | null;
  action: 'CREATE' | 'UPDATE' | 'DELETE' | string;
  resourceType: string;
  resourceId?: string | null;
  title: string;
  description?: string | null;
  amount?: number | null;
  metadata?: unknown;
};

/**
 * Writes a user-facing activity record without making a successful business
 * mutation fail just because the audit sink is unavailable.
 */
export async function writeWorkspaceActivity(
  input: WorkspaceActivityInput,
  db: ActivityDb = prisma
) {
  try {
    return await db.workspaceActivityLog.create({
      data: {
        companyId: input.companyId,
        actorUserId: input.actorUserId || null,
        action: input.action,
        resourceType: input.resourceType,
        resourceId: input.resourceId || null,
        title: input.title,
        description: input.description || null,
        amount: input.amount ?? null,
        metadataJson:
          input.metadata === undefined ? null : JSON.stringify(input.metadata),
      },
    });
  } catch (error) {
    console.error('Workspace activity log failed', error);
    return null;
  }
}
