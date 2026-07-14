import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import {
  getSubscriptionUsage,
  requireMemberLimit,
  subscriptionError,
} from '@/lib/subscription/enforce';
import { getPlanLimits } from '@/lib/subscription/plans';
import { sendMail, getAppBaseUrl } from '@/lib/email-verification';

const ALLOWED_ROLES = new Set(['ADMIN', 'STAFF', 'VIEWER']);

function generateTempPassword() {
  return `Ac${crypto.randomBytes(4).toString('hex')}!`;
}

async function sendMemberInviteEmail(options: {
  to: string;
  inviteeName: string;
  companyName: string;
  inviterName: string;
  role: string;
  isNewUser: boolean;
  temporaryPassword?: string;
}) {
  const loginUrl = `${getAppBaseUrl()}/login`;
  const roleLabel =
    options.role === 'ADMIN' ? 'Admin' : options.role === 'VIEWER' ? 'Viewer' : 'Staff';

  const subject = `${options.inviterName} mengundang Anda ke ${options.companyName}`;
  const passwordBlock = options.isNewUser && options.temporaryPassword
    ? `
      <p>Akun AturCuan sudah dibuat untuk Anda:</p>
      <p style="background:#f3f4f6;padding:12px 14px;border-radius:8px;font-size:14px;">
        Email: <strong>${options.to}</strong><br/>
        Password sementara: <strong>${options.temporaryPassword}</strong>
      </p>
      <p style="font-size: 14px; color: #6b7280;">Harap ganti password setelah login pertama.</p>
    `
    : `
      <p>Silakan login dengan akun AturCuan yang sudah Anda miliki, lalu pilih workspace
      <strong>${options.companyName}</strong>.</p>
    `;

  const html = `
    <div style="font-family: Arial, Helvetica, sans-serif; line-height: 1.6; color: #111827; max-width: 560px;">
      <p style="margin:0 0 16px;">Halo ${options.inviteeName},</p>
      <p>
        ${options.inviterName} mengundang Anda bergabung ke workspace
        <strong>${options.companyName}</strong> di AturCuan
        sebagai <strong>${roleLabel}</strong>.
      </p>
      ${passwordBlock}
      <p style="margin: 24px 0;">
        <a href="${loginUrl}" style="display: inline-block; background: #059669; color: #fff; text-decoration: none; padding: 12px 18px; border-radius: 8px; font-weight: 600;">
          Buka AturCuan
        </a>
      </p>
      <p style="font-size: 13px; color: #6b7280;">Atau buka tautan ini: ${loginUrl}</p>
      <p style="font-size: 12px; color: #9ca3af; margin-top: 28px;">
        Email ini dikirim karena Anda diundang ke workspace AturCuan.
        Jika Anda tidak mengharapkan undangan ini, abaikan saja.
      </p>
    </div>
  `;

  const text = [
    `Halo ${options.inviteeName},`,
    '',
    `${options.inviterName} mengundang Anda ke workspace ${options.companyName} sebagai ${roleLabel}.`,
    options.isNewUser && options.temporaryPassword
      ? `Login: ${options.to} / password sementara: ${options.temporaryPassword}`
      : `Login dengan akun AturCuan Anda, lalu pilih workspace ${options.companyName}.`,
    '',
    `Masuk: ${loginUrl}`,
  ]
    .filter(Boolean)
    .join('\n');

  return sendMail({ to: options.to, subject, html, text });
}

export async function GET() {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user || !(session.user as { companyId?: string }).companyId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const companyId = (session.user as { companyId: string }).companyId;

    const [members, usage] = await Promise.all([
      prisma.member.findMany({
        where: { companyId },
        include: {
          user: {
            select: { id: true, name: true, email: true },
          },
        },
        orderBy: { role: 'asc' },
      }),
      getSubscriptionUsage(companyId),
    ]);

    const limits = getPlanLimits(usage.effectivePlan);

    return NextResponse.json({
      members,
      usage: {
        members: usage.usage.members,
        maxMembers: limits.maxMembers,
        effectivePlan: usage.effectivePlan,
        canInvite: limits.maxMembers == null || usage.usage.members < limits.maxMembers,
      },
    });
  } catch (error) {
    console.error('GET /api/members', error);
    return NextResponse.json({ error: 'Gagal memuat anggota' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user || !(session.user as { companyId?: string }).companyId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const companyId = (session.user as { companyId: string }).companyId;
    const role = (session.user as { role?: string }).role;
    if (role !== 'OWNER' && role !== 'ADMIN') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const body = await req.json();
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const memberRole = typeof body.role === 'string' ? body.role : 'STAFF';

    if (!email || !name) {
      return NextResponse.json({ error: 'Nama dan email wajib diisi' }, { status: 400 });
    }
    if (!ALLOWED_ROLES.has(memberRole)) {
      return NextResponse.json({ error: 'Role tidak valid' }, { status: 400 });
    }
    if (memberRole === 'ADMIN' && role !== 'OWNER') {
      return NextResponse.json({ error: 'Hanya owner yang dapat mengundang Admin' }, { status: 403 });
    }

    const memberViolation = await requireMemberLimit(companyId);
    if (memberViolation) return subscriptionError(memberViolation);

    const company = await prisma.company.findUnique({
      where: { id: companyId },
      select: { name: true },
    });
    if (!company) {
      return NextResponse.json({ error: 'Workspace tidak ditemukan' }, { status: 404 });
    }

    let user = await prisma.user.findUnique({ where: { email } });
    let isNewUser = false;
    let temporaryPassword: string | undefined;

    if (!user) {
      temporaryPassword = generateTempPassword();
      const hashedPassword = await bcrypt.hash(temporaryPassword, 10);
      user = await prisma.user.create({
        data: {
          email,
          name,
          password: hashedPassword,
          emailVerified: new Date(),
        },
      });
      isNewUser = true;
    }

    const existingMember = await prisma.member.findUnique({
      where: { userId_companyId: { userId: user.id, companyId } },
    });
    if (existingMember) {
      return NextResponse.json(
        { error: 'Pengguna ini sudah menjadi anggota workspace' },
        { status: 400 }
      );
    }

    const member = await prisma.member.create({
      data: {
        userId: user.id,
        companyId,
        role: memberRole,
      },
      include: { user: { select: { id: true, name: true, email: true } } },
    });

    const inviterName = session.user.name || 'Owner';
    const mailResult = await sendMemberInviteEmail({
      to: email,
      inviteeName: name,
      companyName: company.name,
      inviterName,
      role: memberRole,
      isNewUser,
      temporaryPassword,
    });

    if (!mailResult.sent) {
      console.warn(
        `[members] Undangan ke ${email} dibuat. Email gagal: ${mailResult.error || 'unknown'}`,
        isNewUser ? `Password sementara: ${temporaryPassword}` : ''
      );
    }

    return NextResponse.json(
      {
        member,
        invite: {
          emailSent: mailResult.sent,
          emailError: mailResult.error || null,
          isNewUser,
          temporaryPassword: mailResult.sent ? undefined : temporaryPassword,
        },
      },
      { status: 201 }
    );
  } catch (error) {
    console.error('POST /api/members', error);
    return NextResponse.json({ error: 'Gagal mengundang anggota' }, { status: 500 });
  }
}
