import crypto from 'crypto';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';

export async function claimWhatsAppMessage(messageId: string, phoneE164?: string) {
  try {
    await prisma.whatsAppProcessedMessage.create({
      data: { messageId, phoneE164: phoneE164 || null },
    });
    return true;
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    ) {
      const staleBefore = new Date(Date.now() - 5 * 60 * 1000);
      const reclaimed = await prisma.whatsAppProcessedMessage.updateMany({
        where: {
          messageId,
          OR: [
            { status: 'FAILED' },
            { status: 'PROCESSING', updatedAt: { lt: staleBefore } },
          ],
        },
        data: {
          status: 'PROCESSING',
          attempts: { increment: 1 },
          processedAt: null,
          error: null,
          ...(phoneE164 ? { phoneE164 } : {}),
        },
      });
      return reclaimed.count === 1;
    }
    throw error;
  }
}

export async function completeWhatsAppMessage(messageId: string) {
  await prisma.whatsAppProcessedMessage.update({
    where: { messageId },
    data: { status: 'COMPLETED', processedAt: new Date(), error: null },
  });
}

export async function failWhatsAppMessage(messageId: string, error: unknown) {
  const message = error instanceof Error ? error.message : 'Unknown error';
  await prisma.whatsAppProcessedMessage.update({
    where: { messageId },
    data: {
      status: 'FAILED',
      processedAt: new Date(),
      error: message.slice(0, 1000),
    },
  });
}

export function hashWhatsAppPayload(payload: unknown) {
  return crypto
    .createHash('sha256')
    .update(JSON.stringify(payload))
    .digest('hex');
}

export async function logWhatsAppAction(input: {
  companyId: string;
  userId: string;
  phoneE164: string;
  messageId?: string | null;
  intent: string;
  resourceType: string;
  resourceId?: string | null;
  action: string;
  payload?: unknown;
  result: 'PENDING' | 'SUCCESS' | 'DENIED' | 'FAILED';
  detail?: string | null;
}) {
  return prisma.whatsAppActionLog.create({
    data: {
      companyId: input.companyId,
      userId: input.userId,
      phoneE164: input.phoneE164,
      messageId: input.messageId || null,
      intent: input.intent,
      resourceType: input.resourceType,
      resourceId: input.resourceId || null,
      action: input.action,
      payloadHash: input.payload === undefined ? null : hashWhatsAppPayload(input.payload),
      result: input.result,
      detail: input.detail?.slice(0, 1000) || null,
    },
  });
}
