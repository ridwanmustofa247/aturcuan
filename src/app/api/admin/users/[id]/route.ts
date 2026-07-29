import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { prisma } from '@/lib/prisma';
import { requireSuperAdmin } from '@/lib/admin';
import { getPasswordPolicyError } from '@/lib/password-policy';
import { writeAdminAuditLog } from '@/lib/admin-audit';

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

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireSuperAdmin();
    if (auth.error) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const { id } = await params;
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

    const existing = await prisma.user.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: 'User tidak ditemukan' }, { status: 404 });
    }

    const emailTaken = await prisma.user.findFirst({
      where: { email, NOT: { id } },
    });
    if (emailTaken) {
      return NextResponse.json({ error: 'Email sudah digunakan user lain' }, { status: 400 });
    }

    if (existing.isSuperAdmin && !isSuperAdmin && existing.id === auth.userId) {
      return NextResponse.json(
        { error: 'Anda tidak dapat mencabut hak admin dari akun Anda sendiri' },
        { status: 400 }
      );
    }

    if (existing.isSuperAdmin && !isSuperAdmin) {
      const superAdminCount = await prisma.user.count({ where: { isSuperAdmin: true } });
      if (superAdminCount <= 1) {
        return NextResponse.json(
          { error: 'Minimal harus ada satu admin website' },
          { status: 400 }
        );
      }
    }

    const data: {
      name: string;
      email: string;
      isSuperAdmin: boolean;
      password?: string;
    } = { name, email, isSuperAdmin };

    if (password) {
      const passwordError = getPasswordPolicyError(password);
      if (passwordError) {
        return NextResponse.json({ error: passwordError }, { status: 400 });
      }
      data.password = await bcrypt.hash(password, 10);
    }

    const user = await prisma.$transaction(async (tx) => {
      const updated = await tx.user.update({
        where: { id },
        data,
        include: userInclude,
      });
      await writeAdminAuditLog(tx, auth.actor!, {
        action: 'USER_UPDATED',
        targetType: 'USER',
        targetId: id,
        summary: `Memperbarui user ${updated.email}`,
        changes: {
          before: {
            name: existing.name,
            email: existing.email,
            isSuperAdmin: existing.isSuperAdmin,
          },
          after: { name, email, isSuperAdmin },
          passwordChanged: Boolean(password),
        },
      });
      return updated;
    });

    return NextResponse.json(serializeUser(user));
  } catch (error) {
    console.error('PUT /api/admin/users/[id]', error);
    return NextResponse.json({ error: 'Gagal memperbarui user' }, { status: 500 });
  }
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireSuperAdmin();
    if (auth.error) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const { id } = await params;

    if (id === auth.userId) {
      return NextResponse.json({ error: 'Anda tidak dapat menghapus akun Anda sendiri' }, { status: 400 });
    }

    const existing = await prisma.user.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: 'User tidak ditemukan' }, { status: 404 });
    }

    if (existing.isSuperAdmin) {
      const superAdminCount = await prisma.user.count({ where: { isSuperAdmin: true } });
      if (superAdminCount <= 1) {
        return NextResponse.json(
          { error: 'Minimal harus ada satu admin website' },
          { status: 400 }
        );
      }
    }

    await prisma.$transaction(async (tx) => {
      await tx.user.delete({ where: { id } });
      await writeAdminAuditLog(tx, auth.actor!, {
        action: 'USER_DELETED',
        targetType: 'USER',
        targetId: id,
        summary: `Menghapus user ${existing.email}`,
        changes: {
          name: existing.name,
          email: existing.email,
          isSuperAdmin: existing.isSuperAdmin,
        },
      });
    });

    return NextResponse.json({ message: 'User berhasil dihapus' });
  } catch (error) {
    console.error('DELETE /api/admin/users/[id]', error);
    return NextResponse.json({ error: 'Gagal menghapus user' }, { status: 500 });
  }
}
