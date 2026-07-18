import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { isWhatsAppConfigured, sendWhatsAppText } from '@/lib/whatsapp/client';
import { generatePairingCode, normalizePhoneE164 } from '@/lib/whatsapp/types';
import { requireSensitiveAccessForUser } from '@/lib/two-factor';
import { requireCompanyAccess } from '@/lib/api-auth';
import { checkRateLimit, RATE_LIMITS, rateLimitResponse } from '@/lib/rate-limit';
import { canUseFeature } from '@/lib/subscription/plans';
import { getEffectivePlanForCompany } from '@/lib/subscription/service';

function serializeLink(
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
  return {
    id: link.id,
    phoneE164: link.phoneE164.startsWith('pending:') ? null : link.phoneE164,
    status: link.status,
    hasPendingCode: link.status === 'PENDING' && Boolean(link.pairingCode),
    pairingExpiresAt: link.pairingExpiresAt,
    verifiedAt: link.verifiedAt,
  };
}

export async function GET() {
  const authResult = await requireCompanyAccess();
  if (!authResult.ok) return authResult.response;
  const { companyId, userId } = authResult.auth;

  const plan = await getEffectivePlanForCompany(companyId);
  const featureEnabled = canUseFeature(plan, 'whatsapp');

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
    link: serializeLink(link),
  });
}

/** Start pairing: body { phone: "08..." } — OTP dikirim ke WhatsApp, diverifikasi di web. */
export async function POST(req: Request) {
  const authResult = await requireCompanyAccess({ write: true, feature: 'whatsapp' });
  if (!authResult.ok) return authResult.response;
  const { companyId, userId } = authResult.auth;

  const sendLimit = checkRateLimit(`whatsapp-pair-send:${userId}`, RATE_LIMITS.otpSend);
  if (!sendLimit.ok) return rateLimitResponse(sendLimit);

  const body = await req.json().catch(() => ({}));
  const phoneE164 = normalizePhoneE164(String(body.phone || ''));
  if (!phoneE164) {
    return NextResponse.json({ error: 'Nomor WhatsApp tidak valid' }, { status: 400 });
  }

  const existingActive = await prisma.whatsAppLink.findFirst({
    where: { phoneE164, status: 'ACTIVE', NOT: { userId, companyId } },
  });
  if (existingActive) {
    return NextResponse.json(
      { error: 'Nomor ini sudah terhubung ke akun/workspace lain.' },
      { status: 409 }
    );
  }

  if (!isWhatsAppConfigured()) {
    return NextResponse.json(
      { error: 'WhatsApp Cloud API belum dikonfigurasi. Tidak dapat mengirim kode OTP.' },
      { status: 503 }
    );
  }

  const pairingCode = generatePairingCode();
  const pairingExpiresAt = new Date(Date.now() + 15 * 60 * 1000);

  await prisma.whatsAppLink.updateMany({
    where: { userId, companyId, status: { in: ['PENDING', 'ACTIVE'] } },
    data: { status: 'REVOKED', pairingCode: null, pairingExpiresAt: null },
  });

  const existingSamePhone = await prisma.whatsAppLink.findFirst({
    where: { phoneE164 },
  });

  let link;
  if (existingSamePhone) {
    link = await prisma.whatsAppLink.update({
      where: { id: existingSamePhone.id },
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
        phoneE164,
        userId,
        companyId,
        status: 'PENDING',
        pairingCode,
        pairingExpiresAt,
      },
    });
  }

  const sent = await sendWhatsAppText(
    phoneE164,
    `Kode verifikasi AturCuan: *${pairingCode}*\n\nMasukkan kode ini di Pengaturan → WhatsApp pada aplikasi web.\n\nJangan bagikan kode ini. Berlaku 15 menit.`
  );

  if (!sent) {
    return NextResponse.json(
      {
        error:
          'Gagal mengirim kode ke WhatsApp. Pastikan nomor benar dan jendela percakapan dengan bot masih aktif (atau gunakan template pesan resmi).',
        link: serializeLink(link),
      },
      { status: 502 }
    );
  }

  return NextResponse.json({
    link: serializeLink(link),
    hint: 'Kode OTP telah dikirim ke WhatsApp. Masukkan kode di halaman ini.',
  });
}

/** Verify OTP from web: body { code: "123456" } */
export async function PUT(req: Request) {
  const authResult = await requireCompanyAccess({ write: true, feature: 'whatsapp' });
  if (!authResult.ok) return authResult.response;
  const { companyId, userId } = authResult.auth;

  const verifyLimit = checkRateLimit(`whatsapp-pair-verify:${userId}`, RATE_LIMITS.otpVerify);
  if (!verifyLimit.ok) return rateLimitResponse(verifyLimit);

  const body = await req.json().catch(() => ({}));
  const code = String(body.code || '').trim();
  if (!/^\d{6}$/.test(code)) {
    return NextResponse.json({ error: 'Kode harus 6 digit angka' }, { status: 400 });
  }

  const pending = await prisma.whatsAppLink.findFirst({
    where: {
      userId,
      companyId,
      status: 'PENDING',
      pairingCode: code,
      pairingExpiresAt: { gt: new Date() },
    },
  });

  if (!pending) {
    return NextResponse.json(
      { error: 'Kode tidak valid atau sudah kedaluwarsa. Kirim ulang kode baru.' },
      { status: 400 }
    );
  }

  const conflict = await prisma.whatsAppLink.findFirst({
    where: {
      phoneE164: pending.phoneE164,
      status: 'ACTIVE',
      id: { not: pending.id },
    },
  });
  if (conflict) {
    return NextResponse.json(
      { error: 'Nomor ini sudah terhubung ke akun/workspace lain.' },
      { status: 409 }
    );
  }

  await prisma.whatsAppLink.updateMany({
    where: {
      phoneE164: pending.phoneE164,
      id: { not: pending.id },
      status: { in: ['PENDING', 'ACTIVE'] },
    },
    data: { status: 'REVOKED', pairingCode: null, pairingExpiresAt: null },
  });

  const link = await prisma.whatsAppLink.update({
    where: { id: pending.id },
    data: {
      status: 'ACTIVE',
      verifiedAt: new Date(),
      pairingCode: null,
      pairingExpiresAt: null,
    },
  });

  if (isWhatsAppConfigured()) {
    await sendWhatsAppText(
      link.phoneE164,
      'Nomor WhatsApp Anda berhasil terhubung ke AturCuan.\n\nContoh: "beli kopi 15rb" atau ketik *bantuan*.'
    );
  }

  return NextResponse.json({
    link: serializeLink(link),
    message: 'WhatsApp berhasil terhubung',
  });
}

/** Unlink WhatsApp for current user+company. */
export async function DELETE() {
  const authResult = await requireCompanyAccess({ write: true });
  if (!authResult.ok) return authResult.response;
  const { companyId, userId } = authResult.auth;

  // Allow unlink even if plan was downgraded below Pro.
  const sensitiveBlock = await requireSensitiveAccessForUser(userId);
  if (sensitiveBlock) return sensitiveBlock;

  await prisma.whatsAppLink.updateMany({
    where: { userId, companyId, status: { in: ['ACTIVE', 'PENDING'] } },
    data: { status: 'REVOKED', pairingCode: null, pairingExpiresAt: null },
  });

  return NextResponse.json({ ok: true });
}
