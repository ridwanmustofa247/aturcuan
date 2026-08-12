import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { prisma } from '@/lib/prisma';
import { adminAuthErrorBody, requireAdminPermission } from '@/lib/admin';
import { resolveEffectivePlan } from '@/lib/subscription/trial';
import { PLAN_LABELS, normalizePlan } from '@/lib/subscription/plans';
import { getPasswordPolicyError } from '@/lib/password-policy';
import { writeAdminAuditLog } from '@/lib/admin-audit';

function serializeMembership(member: {
  role: string;
  company: {
    id: string;
    name: string;
    accountType: string;
    createdAt: Date;
    subscription: {
      id: string;
      companyId: string;
      plan: string;
      status: string;
      currentPeriodEnd: Date | null;
      trialEndsAt: Date | null;
      trialUsedAt: Date | null;
      provider: string | null;
      providerSubId: string | null;
    } | null;
    _count: { members: number; accounts: number; transactions: number };
  };
}) {
  const sub = member.company.subscription;
  const plan = normalizePlan(sub?.plan);
  const effectivePlan = sub
    ? resolveEffectivePlan({
        id: sub.id,
        companyId: sub.companyId,
        plan: sub.plan,
        status: sub.status,
        currentPeriodEnd: sub.currentPeriodEnd,
        trialEndsAt: sub.trialEndsAt,
        trialUsedAt: sub.trialUsedAt,
        provider: sub.provider,
        providerSubId: sub.providerSubId,
      })
    : ('FREE' as const);

  return {
    role: member.role,
    companyId: member.company.id,
    companyName: member.company.name,
    accountType: member.company.accountType,
    createdAt: member.company.createdAt,
    memberCount: member.company._count.members,
    accountCount: member.company._count.accounts,
    transactionCount: member.company._count.transactions,
    plan,
    planLabel: PLAN_LABELS[plan],
    effectivePlan,
    effectivePlanLabel: PLAN_LABELS[effectivePlan],
    subscriptionStatus: sub?.status ?? 'ACTIVE',
    currentPeriodEnd: sub?.currentPeriodEnd ?? null,
    trialEndsAt: sub?.trialEndsAt ?? null,
  };
}

function serializeUser(user: {
  id: string;
  name: string;
  email: string;
  avatar: string | null;
  isSuperAdmin: boolean;
  adminRole: string | null;
  adminAccessEnabled: boolean;
  password: string | null;
  createdAt: Date;
  members: Array<Parameters<typeof serializeMembership>[0]>;
}) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    avatar: user.avatar,
    isSuperAdmin: user.isSuperAdmin,
    isAdmin: Boolean(
      user.isSuperAdmin || (user.adminRole && user.adminAccessEnabled)
    ),
    adminRole: user.adminRole,
    hasPassword: Boolean(user.password),
    createdAt: user.createdAt,
    memberships: user.members.map(serializeMembership),
  };
}

const userInclude = {
  members: {
    include: {
      company: {
        select: {
          id: true,
          name: true,
          accountType: true,
          createdAt: true,
          subscription: true,
          _count: { select: { members: true, accounts: true, transactions: true } },
        },
      },
    },
    orderBy: { company: { createdAt: 'asc' as const } },
  },
} as const;

export async function GET() {
  try {
    const auth = await requireAdminPermission('users.read');
    if (auth.error) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const users = await prisma.user.findMany({
      include: userInclude,
      orderBy: { createdAt: 'desc' },
    });

    return NextResponse.json(users.map(serializeUser));
  } catch (error) {
    console.error('GET /api/admin/users', error);
    return NextResponse.json({ error: 'Gagal memuat daftar user' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const auth = await requireAdminPermission('users.manage', {
      requireTwoFactor: true,
    });
    if (auth.error) {
      return NextResponse.json(adminAuthErrorBody(auth), { status: auth.status });
    }

    const body = await req.json();
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';

    if (!name || name.length < 2 || name.length > 120) {
      return NextResponse.json({ error: 'Nama harus 2-120 karakter' }, { status: 400 });
    }

    if (!email || email.length > 254 || !email.includes('@')) {
      return NextResponse.json({ error: 'Email tidak valid' }, { status: 400 });
    }

    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      return NextResponse.json({ error: 'Email sudah terdaftar' }, { status: 400 });
    }

    if (!password) {
      return NextResponse.json(
        { error: 'Password wajib diisi untuk user baru' },
        { status: 400 }
      );
    }

    const passwordError = getPasswordPolicyError(password);
    if (passwordError) {
      return NextResponse.json({ error: passwordError }, { status: 400 });
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    const user = await prisma.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          name,
          email,
          password: hashedPassword,
          emailVerified: new Date(),
        },
        include: userInclude,
      });
      await writeAdminAuditLog(tx, auth.actor!, {
        action: 'USER_CREATED',
        targetType: 'USER',
        targetId: created.id,
        summary: `Membuat user ${created.email}`,
        changes: { name, email },
      });
      return created;
    });

    return NextResponse.json(serializeUser(user), { status: 201 });
  } catch (error) {
    console.error('POST /api/admin/users', error);
    return NextResponse.json({ error: 'Gagal menambahkan user' }, { status: 500 });
  }
}
