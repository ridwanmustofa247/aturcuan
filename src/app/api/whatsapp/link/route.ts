import { NextResponse } from 'next/server';
import QRCode from 'qrcode';
import { prisma } from '@/lib/prisma';
import {
  buildPairingDeepLink,
  getWhatsAppBotDisplayNumber,
  isWhatsAppConfigured,
} from '@/lib/whatsapp/client';
import { generatePairingCode } from '@/lib/whatsapp/types';
import { requireSensitiveAccessForUser } from '@/lib/two-factor';
import { requireCompanyAccess } from '@/lib/api-auth';
import { checkRateLimitAsync, RATE_LIMITS, rateLimitResponse } from '@/lib/rate-limit';
import { canUseConfiguredFeature } from '@/lib/subscription/plan-entitlements';
import { getEffectivePlanForCompany } from '@/lib/subscription/service';

function pendingPhoneKey(userId: string, companyId: string) {
  return `pending:${userId}:${companyId}`;
}

async function buildPairingAssets(pairingCode: string | null | undefined) {
  if (!pairingCode || !/^\d{8}$/.test(pairingCode)) {
    return { deepLink: null as string | null, qrDataUrl: null as string | null };
  }
  const deepLink = buildPairingDeepLink(pairingCode);
  if (!deepLink) return { deepLink: null, qrDataUrl: null };
  try {
    const qrDataUrl = await QRCode.toDataURL(deepLink, {
      width: 220,
      margin: 2,
      errorCorrectionLevel: 'M',
    });
    return { deepLink, qrDataUrl };
  } catch {
    return { deepLink, qrDataUrl: null };
  }
}

async function serializeLink(
  link: {
    id: string;
    phoneE164: string;
    status: string;
    pairingCode: string | null;
    pairingExpiresAt: Date | null;
    verifiedAt: Date | null;
  } | null
) {
  if (!link) return null;
  const isPending = link.status === 'PENDING';
  const assets = isPending ? await buildPairingAssets(link.pairingCode) : { deepLink: null, qrDataUrl: null };
  return {
    id: link.id,
    phoneE164: link.phoneE164.startsWith('pending:') ? null : link.phoneE164,
    status: link.status,
    pairingCode: isPending ? link.pairingCode : null,
    hasPendingCode: isPending && Boolean(link.pairingCode),
    pairingExpiresAt: link.pairingExpiresAt,
    verifiedAt: link.verifiedAt,
    deepLink: assets.deepLink,
    qrDataUrl: assets.qrDataUrl,
  };
}

export async function GET() {
  const authResult = await requireCompanyAccess();
  if (!authResult.ok) return authResult.response;
  const { companyId, userId } = authResult.auth;

  const plan = await getEffectivePlanForCompany(companyId);
  const featureEnabled = await canUseConfiguredFeature(plan, 'whatsapp');

  const link = await prisma.whatsAppLink.findFirst({
    where: {
      userId,
      companyId,
      status: { in: ['ACTIVE', 'PENDING'] },
    },
    orderBy: { updatedAt: 'desc' },
  });

  return NextResponse.json({
    configured: isWhatsAppConfigured(),
    featureEnabled,
    upgradePlan: featureEnabled ? null : 'PRO',
    botDisplayNumber: getWhatsAppBotDisplayNumber() || null,
    link: await serializeLink(link),
  });
}

/** Start user-initiated pairing: create code + wa.me / QR (no outbound WhatsApp message). */
export async function POST() {
  const authResult = await requireCompanyAccess({ write: true, feature: 'whatsapp' });
  if (!authResult.ok) return authResult.response;
  const { companyId, userId } = authResult.auth;

  const sendLimit = await checkRateLimitAsync(`whatsapp-pair-send:${userId}`, RATE_LIMITS.otpSend);
  if (!sendLimit.ok) return rateLimitResponse(sendLimit);

  if (!isWhatsAppConfigured()) {
    return NextResponse.json(
      { error: 'WhatsApp Cloud API belum dikonfigurasi. Tidak dapat memulai pairing.' },
      { status: 503 }
    );
  }

  if (!getWhatsAppBotDisplayNumber()) {
    return NextResponse.json(
      {
        error:
          'Nomor bot belum dikonfigurasi. Set WHATSAPP_DISPLAY_NUMBER (atau BUSINESS_WHATSAPP) di environment.',
      },
      { status: 503 }
    );
  }

  const pairingCode = generatePairingCode();
  const pairingExpiresAt = new Date(Date.now() + 15 * 60 * 1000);
  const pendingKey = pendingPhoneKey(userId, companyId);

  await prisma.whatsAppLink.updateMany({
    where: { userId, companyId, status: { in: ['PENDING', 'ACTIVE'] }, phoneE164: { not: pendingKey } },
    data: { status: 'REVOKED', pairingCode: null, pairingExpiresAt: null },
  });

  const existingPending = await prisma.whatsAppLink.findUnique({
    where: { phoneE164: pendingKey },
  });

  let link;
  if (existingPending) {
    link = await prisma.whatsAppLink.update({
      where: { id: existingPending.id },
      data: {
        userId,
        companyId,
        status: 'PENDING',
        pairingCode,
        pairingExpiresAt,
        verifiedAt: null,
      },
    });
  } else {
    link = await prisma.whatsAppLink.create({
      data: {
        phoneE164: pendingKey,
        userId,
        companyId,
        status: 'PENDING',
        pairingCode,
        pairingExpiresAt,
      },
    });
  }

  return NextResponse.json({
    link: await serializeLink(link),
    hint: 'Scan QR atau buka tautan WhatsApp, lalu kirim pesan yang sudah terisi.',
  });
}

/** @deprecated Web OTP verify — pairing now completes when user sends DAFTAR <code> via WhatsApp. */
export async function PUT() {
  return NextResponse.json(
    {
      error:
        'Pairing sekarang via WhatsApp. Scan QR atau buka tautan, lalu kirim pesan DAFTAR beserta kode.',
    },
    { status: 410 }
  );
}

/** Unlink WhatsApp for current user+company. */
export async function DELETE() {
  const authResult = await requireCompanyAccess({ write: true });
  if (!authResult.ok) return authResult.response;
  const { companyId, userId } = authResult.auth;

  // Allow unlink even if plan was downgraded below Pro.
  const sensitiveBlock = await requireSensitiveAccessForUser(userId, authResult.auth.session);
  if (sensitiveBlock) return sensitiveBlock;

  await prisma.whatsAppLink.updateMany({
    where: { userId, companyId, status: { in: ['ACTIVE', 'PENDING'] } },
    data: { status: 'REVOKED', pairingCode: null, pairingExpiresAt: null },
  });

  return NextResponse.json({ ok: true });
}
