import type { Prisma } from '@prisma/client';

const SECRET_KEY_PATTERN =
  /(password|passcode|token|credential|secret|authorization|cookie|payload|refresh|reset|twofactorcode)/i;

export type AdminAuditActor = {
  userId: string;
  email: string;
};

export type AdminAuditInput = {
  action: string;
  targetType: string;
  targetId?: string | null;
  companyId?: string | null;
  summary: string;
  changes?: unknown;
};

export function sanitizeAdminAuditValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sanitizeAdminAuditValue);
  if (!value || typeof value !== 'object') return value;

  const sanitized: Record<string, unknown> = {};
  for (const [key, nested] of Object.entries(value as Record<string, unknown>)) {
    if (SECRET_KEY_PATTERN.test(key)) continue;
    sanitized[key] = sanitizeAdminAuditValue(nested);
  }
  return sanitized;
}

export function auditExpiry(from = new Date()) {
  const expiresAt = new Date(from);
  expiresAt.setUTCDate(expiresAt.getUTCDate() + 365);
  return expiresAt;
}

export async function writeAdminAuditLog(
  tx: Prisma.TransactionClient,
  actor: AdminAuditActor,
  input: AdminAuditInput
) {
  const createdAt = new Date();
  const safeChanges =
    input.changes === undefined ? null : JSON.stringify(sanitizeAdminAuditValue(input.changes));

  return tx.adminAuditLog.create({
    data: {
      actorUserId: actor.userId,
      actorEmailSnapshot: actor.email,
      action: input.action,
      targetType: input.targetType,
      targetId: input.targetId || null,
      companyId: input.companyId || null,
      summary: input.summary.slice(0, 500),
      changesJson: safeChanges,
      createdAt,
      expiresAt: auditExpiry(createdAt),
    },
  });
}
