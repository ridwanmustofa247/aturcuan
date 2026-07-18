import { prisma } from '@/lib/prisma';
import type { SessionDraft } from './types';

const SESSION_TTL_MS = 15 * 60 * 1000;

export async function getOrCreateSession(phoneE164: string) {
  const existing = await prisma.whatsAppSession.findUnique({ where: { phoneE164 } });
  if (existing && existing.expiresAt > new Date()) return existing;

  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
  return prisma.whatsAppSession.upsert({
    where: { phoneE164 },
    create: {
      phoneE164,
      state: 'IDLE',
      expiresAt,
    },
    update: {
      state: 'IDLE',
      draftJson: null,
      expiresAt,
      linkId: null,
      companyId: null,
    },
  });
}

export async function setSessionDraft(
  phoneE164: string,
  state: 'IDLE' | 'AWAITING_CONFIRM' | 'AWAITING_CLARIFY' | 'AWAITING_OTP',
  draft: SessionDraft | null,
  meta?: { linkId?: string | null; companyId?: string | null }
) {
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
  return prisma.whatsAppSession.upsert({
    where: { phoneE164 },
    create: {
      phoneE164,
      state,
      draftJson: draft ? JSON.stringify(draft) : null,
      expiresAt,
      linkId: meta?.linkId ?? null,
      companyId: meta?.companyId ?? null,
    },
    update: {
      state,
      draftJson: draft ? JSON.stringify(draft) : null,
      expiresAt,
      ...(meta?.linkId !== undefined ? { linkId: meta.linkId } : {}),
      ...(meta?.companyId !== undefined ? { companyId: meta.companyId } : {}),
    },
  });
}

export function parseSessionDraft(raw: string | null): SessionDraft | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as SessionDraft;
  } catch {
    return null;
  }
}

export async function clearSession(phoneE164: string) {
  await setSessionDraft(phoneE164, 'IDLE', null);
}
