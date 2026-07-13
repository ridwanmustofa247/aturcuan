import { NextResponse } from 'next/server';
// @ts-ignore
import bcrypt from 'bcryptjs';
import { prisma } from '@/lib/prisma';
import { requireSuperAdmin } from '@/lib/admin';

function serializeUser(user: {
  id: string;
  name: string;
  email: string;
  avatar: string | null;
  isSuperAdmin: boolean;
  password: string | null;
  createdAt: Date;
  members: Array<{
    role: string;
    company: { id: string; name: string; accountType: string };
  }>;
}) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    avatar: user.avatar,
    isSuperAdmin: user.isSuperAdmin,
    hasPassword: Boolean(user.password),
    createdAt: user.createdAt,
    memberships: user.members.map((member) => ({
      role: member.role,
      companyId: member.company.id,
      companyName: member.company.name,
      accountType: member.company.accountType,
    })),
  };
}

const userInclude = {
  members: {
    include: {
      company: {
        select: { id: true, name: true, accountType: true },
      },
    },
  },
} as const;

export async function GET() {
  try {
    const auth = await requireSuperAdmin();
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
    const auth = await requireSuperAdmin();
    if (auth.error) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const body = await req.json();
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const isSuperAdmin = Boolean(body.isSuperAdmin);

    if (!name || name.length < 2) {
      return NextResponse.json({ error: 'Nama minimal 2 karakter' }, { status: 400 });
    }

    if (!email || !email.includes('@')) {
      return NextResponse.json({ error: 'Email tidak valid' }, { status: 400 });
    }

    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      return NextResponse.json({ error: 'Email sudah terdaftar' }, { status: 400 });
    }

    const hashedPassword = password ? await bcrypt.hash(password, 10) : null;
    if (!hashedPassword) {
      return NextResponse.json(
        { error: 'Password wajib diisi untuk user baru (minimal 6 karakter)' },
        { status: 400 }
      );
    }

    if (password.length < 6) {
      return NextResponse.json({ error: 'Password minimal 6 karakter' }, { status: 400 });
    }

    const user = await prisma.user.create({
      data: {
        name,
        email,
        password: hashedPassword,
        isSuperAdmin,
        emailVerified: new Date(),
      },
      include: userInclude,
    });

    return NextResponse.json(serializeUser(user), { status: 201 });
  } catch (error) {
    console.error('POST /api/admin/users', error);
    return NextResponse.json({ error: 'Gagal menambahkan user' }, { status: 500 });
  }
}
