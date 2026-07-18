import { prisma } from '@/lib/prisma';
import { requireFeature } from '@/lib/subscription/enforce';
import type { SubscriptionFeature } from '@/lib/subscription/types';
import type { MemberRole } from '@/lib/api-auth';

export type WhatsAppActor = {
  phoneE164: string;
  linkId: string;
  userId: string;
  companyId: string;
  role: MemberRole;
  userName: string;
  userEmail: string;
  twoFactorEnabled: boolean;
  twoFactorSensitiveUntil: Date | null;
};

type WhatsAppActorOptions = {
  write?: boolean;
  roles?: MemberRole[];
  feature?: SubscriptionFeature;
};

type WhatsAppActorResult =
  | { ok: true; actor: WhatsAppActor }
  | { ok: false; reply: string; code: string };

function isMemberRole(value: string): value is MemberRole {
  return value === 'OWNER' || value === 'ADMIN' || value === 'STAFF' || value === 'VIEWER';
}

export async function requireWhatsAppActor(
  phoneE164: string,
  options: WhatsAppActorOptions = {}
): Promise<WhatsAppActorResult> {
  const link = await prisma.whatsAppLink.findFirst({
    where: { phoneE164, status: 'ACTIVE' },
    include: {
      user: {
        select: {
          id: true,
          name: true,
          email: true,
          twoFactorEnabled: true,
          twoFactorSensitiveUntil: true,
        },
      },
      company: { select: { id: true } },
    },
  });

  if (!link) {
    return {
      ok: false,
      code: 'WHATSAPP_NOT_LINKED',
      reply:
        'Nomor ini belum terhubung ke AturCuan.\n\nBuka Pengaturan → WhatsApp, kirim kode ke nomor ini, lalu masukkan kode OTP di halaman web.',
    };
  }

  const membership = await prisma.member.findFirst({
    where: { userId: link.userId, companyId: link.companyId },
    select: { role: true },
  });

  if (!membership || !isMemberRole(membership.role)) {
    return {
      ok: false,
      code: 'MEMBERSHIP_INVALID',
      reply: 'Keanggotaan workspace tidak valid. Hubungkan ulang WhatsApp dari pengaturan.',
    };
  }

  if (options.write && membership.role === 'VIEWER') {
    return {
      ok: false,
      code: 'VIEWER_READ_ONLY',
      reply: 'Peran Viewer hanya dapat melihat data dan tidak dapat mengubahnya.',
    };
  }

  if (options.roles && !options.roles.includes(membership.role)) {
    return {
      ok: false,
      code: 'ROLE_FORBIDDEN',
      reply: 'Peran Anda tidak memiliki izin untuk melakukan tindakan tersebut.',
    };
  }

  // Chatbot WhatsApp is Pro+ only for all actors.
  const whatsappLock = await requireFeature(link.companyId, 'whatsapp');
  if (whatsappLock) {
    return {
      ok: false,
      code: whatsappLock.code,
      reply: `${whatsappLock.message}\n\nUpgrade di web: AturCuan → Langganan.`,
    };
  }

  if (options.feature && options.feature !== 'whatsapp') {
    const violation = await requireFeature(link.companyId, options.feature);
    if (violation) {
      return { ok: false, code: violation.code, reply: violation.message };
    }
  }

  return {
    ok: true,
    actor: {
      phoneE164,
      linkId: link.id,
      userId: link.userId,
      companyId: link.companyId,
      role: membership.role,
      userName: link.user.name,
      userEmail: link.user.email,
      twoFactorEnabled: link.user.twoFactorEnabled,
      twoFactorSensitiveUntil: link.user.twoFactorSensitiveUntil,
    },
  };
}
