import { NextResponse } from 'next/server';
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
import {
  emailButton,
  emailMuted,
  escapeHtml,
  wrapEmailHtml,
  wrapEmailText,
} from '@/lib/email-layout';
import { requireCompanyAccess, isAssignableRole } from '@/lib/api-auth';

function generateTempPassword() {
  return `Ac1!${crypto.randomBytes(24).toString('base64url')}`;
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
  const passwordBlock =
    options.isNewUser && options.temporaryPassword
      ? `
      <p style="margin:0 0 12px;">Akun AturCuan sudah dibuat untuk Anda:</p>
      <div style="background:#f3f4f6;padding:14px 16px;border-radius:10px;font-size:14px;margin:0 0 12px;border:1px solid #e5e7eb;">
        Email: <strong>${escapeHtml(options.to)}</strong><br/>
        Password sementara: <strong>${escapeHtml(options.temporaryPassword)}</strong>
      </div>
      ${emailMuted('Harap ganti password setelah login pertama.')}
    `
      : `
      <p style="margin:0 0 12px;">Silakan login dengan akun AturCuan yang sudah Anda miliki, lalu pilih workspace
      <strong>${escapeHtml(options.companyName)}</strong>.</p>
    `;

  const html = wrapEmailHtml({
    title: subject,
    preheader: `Undangan ke workspace ${options.companyName}`,
    bodyHtml: `
      <h1 style="font-size:20px;margin:0 0 12px;color:#111827;">Halo ${escapeHtml(options.inviteeName)},</h1>
      <p style="margin:0 0 12px;">
        ${escapeHtml(options.inviterName)} mengundang Anda bergabung ke workspace
        <strong>${escapeHtml(options.companyName)}</strong> di AturCuan
        sebagai <strong>${escapeHtml(roleLabel)}</strong>.
      </p>
      ${passwordBlock}
      ${emailButton(loginUrl, 'Buka AturCuan')}
      ${emailMuted(`Atau buka tautan ini: ${loginUrl}`)}
      ${emailMuted('Jika Anda tidak mengharapkan undangan ini, abaikan saja.')}
    `,
  });

  const text = wrapEmailText(
    [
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
      .join('\n')
  );

  return sendMail({ to: options.to, subject, html, text });
}

export async function GET() {
  try {
    const authResult = await requireCompanyAccess();
    if (!authResult.ok) return authResult.response;
    const { companyId } = authResult.auth;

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
    const authResult = await requireCompanyAccess({ write: true, roles: ['OWNER', 'ADMIN'] });
    if (!authResult.ok) return authResult.response;
    const { companyId, role } = authResult.auth;

    const body = await req.json();
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const memberRole = typeof body.role === 'string' ? body.role : 'STAFF';

    if (!email || !name) {
      return NextResponse.json({ error: 'Nama dan email wajib diisi' }, { status: 400 });
    }
    if (!isAssignableRole(memberRole)) {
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

    const inviterName = authResult.auth.session.user?.name || 'Owner';
    const mailResult = await sendMemberInviteEmail({
      to: email,
      inviteeName: name,
      companyName: company.name,
      inviterName,
      role: memberRole,
      isNewUser,
      temporaryPassword,
    });

    if (isNewUser && !mailResult.sent) {
      await prisma.member.delete({ where: { id: member.id } }).catch(() => undefined);
      await prisma.user.delete({ where: { id: user.id } }).catch(() => undefined);
      return NextResponse.json(
        {
          error:
            'Undangan gagal dikirim. Konfigurasi email (SMTP) diperlukan untuk membuat anggota baru. Silakan coba lagi nanti.',
        },
        { status: 503 }
      );
    }

    if (!mailResult.sent) {
      console.warn(
        `[members] Undangan ke ${email} dibuat. Email gagal: ${mailResult.error || 'unknown'}`
      );
    }

    return NextResponse.json(
      {
        member,
        invite: {
          emailSent: mailResult.sent,
          emailError: mailResult.error || null,
          isNewUser,
        },
      },
      { status: 201 }
    );
  } catch (error) {
    console.error('POST /api/members', error);
    return NextResponse.json({ error: 'Gagal mengundang anggota' }, { status: 500 });
  }
}
