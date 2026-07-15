import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { isWhatsAppConfigured, sendWhatsAppText } from '@/lib/whatsapp/client';
import { generatePairingCode, normalizePhoneE164 } from '@/lib/whatsapp/types';

async function requireSession() {
  const session = await getServerSession(authOptions);
  if (!session?.user || !(session.user as { companyId?: string }).companyId) {
    return null;
  }
  return {
    userId: (session.user as { id: string }).id,
    companyId: (session.user as { companyId: string }).companyId,
  };
}

export async function GET() {
  const ctx = await requireSession();
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const link = await prisma.whatsAppLink.findFirst({
    where: {
      userId: ctx.userId,
      companyId: ctx.companyId,
      status: { in: ['ACTIVE', 'PENDING'] },
    },
    orderBy: { updatedAt: 'desc' },
  });

  return NextResponse.json({
    configured: isWhatsAppConfigured(),
    link: link
      ? {
          id: link.id,
          phoneE164: link.phoneE164.startsWith('pending:') ? null : link.phoneE164,
          status: link.status,
          pairingCode: link.status === 'PENDING' ? link.pairingCode : null,
          pairingExpiresAt: link.pairingExpiresAt,
          verifiedAt: link.verifiedAt,
        }
      : null,
  });
}

/** Start pairing: body { phone: "08..." } */
export async function POST(req: Request) {
  const ctx = await requireSession();
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const phoneE164 = normalizePhoneE164(String(body.phone || ''));
  if (!phoneE164) {
    return NextResponse.json({ error: 'Nomor WhatsApp tidak valid' }, { status: 400 });
  }

  const existingActive = await prisma.whatsAppLink.findFirst({
    where: { phoneE164, status: 'ACTIVE', NOT: { userId: ctx.userId, companyId: ctx.companyId } },
  });
  if (existingActive) {
    return NextResponse.json(
      { error: 'Nomor ini sudah terhubung ke akun/workspace lain.' },
      { status: 409 }
    );
  }

  const pairingCode = generatePairingCode();
  const pairingExpiresAt = new Date(Date.now() + 15 * 60 * 1000);

  // Revoke previous pending/active for this user+company
  await prisma.whatsAppLink.updateMany({
    where: { userId: ctx.userId, companyId: ctx.companyId, status: { in: ['PENDING', 'ACTIVE'] } },
    data: { status: 'REVOKED', pairingCode: null, pairingExpiresAt: null },
  });

  // Placeholder unique phone until verified — use pending:<id> then update; SQLite unique on phone.
  // Create with temporary phone, then set intended phone only after verify OR store intended in draft.
  // Simpler: store intended phone immediately; if another ACTIVE has it we already blocked.
  // If same user reconnects, reuse row.
  const revokedSamePhone = await prisma.whatsAppLink.findFirst({
    where: { phoneE164 },
  });

  let link;
  if (revokedSamePhone) {
    link = await prisma.whatsAppLink.update({
      where: { id: revokedSamePhone.id },
      data: {
        userId: ctx.userId,
        companyId: ctx.companyId,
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
        userId: ctx.userId,
        companyId: ctx.companyId,
        status: 'PENDING',
        pairingCode,
        pairingExpiresAt,
      },
    });
  }

  // Best-effort notify; pairing completes when user sends code (24h window / template may block).
  if (isWhatsAppConfigured()) {
    await sendWhatsAppText(
      phoneE164,
      `Kode pairing AturCuan: ${pairingCode}\n\nBalas pesan ini dengan:\nhubungkan ${pairingCode}\n\nKode berlaku 15 menit.`
    );
  }

  return NextResponse.json({
    link: {
      id: link.id,
      phoneE164: link.phoneE164,
      status: link.status,
      pairingCode,
      pairingExpiresAt,
    },
    hint: `Kirim ke nomor bot WhatsApp AturCuan: hubungkan ${pairingCode}`,
  });
}

/** Unlink WhatsApp for current user+company. */
export async function DELETE() {
  const ctx = await requireSession();
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  await prisma.whatsAppLink.updateMany({
    where: { userId: ctx.userId, companyId: ctx.companyId, status: { in: ['ACTIVE', 'PENDING'] } },
    data: { status: 'REVOKED', pairingCode: null, pairingExpiresAt: null },
  });

  return NextResponse.json({ ok: true });
}
