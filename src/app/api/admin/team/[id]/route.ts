import { NextResponse } from 'next/server';
import { requireAdminPermission } from '@/lib/admin';
import { writeAdminAuditLog } from '@/lib/admin-audit';
import {
  ADMIN_ROLE_LABELS,
  isAdminRole,
  resolveAdminRole,
} from '@/lib/admin-permissions';
import { prisma } from '@/lib/prisma';

const targetSelect = {
  id: true,
  email: true,
  name: true,
  isSuperAdmin: true,
  adminRole: true,
  adminAccessEnabled: true,
} as const;

const LAST_OWNER_ERROR = 'LAST_OWNER_PROTECTED';

function isLastOwnerError(error: unknown) {
  return error instanceof Error && error.message === LAST_OWNER_ERROR;
}

export async function PUT(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireAdminPermission('admin_team.manage', {
      requireTwoFactor: true,
    });
    if (auth.error || !auth.actor) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
    const { id } = await params;
    if (id === auth.userId) {
      return NextResponse.json(
        { error: 'Anda tidak dapat mengubah role sendiri', code: 'SELF_ROLE_CHANGE' },
        { status: 409 }
      );
    }
    const body = (await req.json().catch(() => null)) as {
      role?: string;
      confirmed?: boolean;
    } | null;
    const role = body?.role;
    if (!isAdminRole(role) || !body?.confirmed) {
      return NextResponse.json(
        { error: 'Role dan konfirmasi wajib diisi', code: 'INVALID_ADMIN_ROLE' },
        { status: 400 }
      );
    }

    const target = await prisma.user.findUnique({
      where: { id },
      select: targetSelect,
    });
    if (!target || (!target.adminRole && !target.isSuperAdmin)) {
      return NextResponse.json(
        { error: 'Anggota tim admin tidak ditemukan', code: 'ADMIN_NOT_FOUND' },
        { status: 404 }
      );
    }
    const previousRole = resolveAdminRole(target);
    if (previousRole === role && target.adminAccessEnabled) {
      return NextResponse.json(
        { error: 'Role tidak berubah', code: 'ADMIN_ROLE_UNCHANGED' },
        { status: 409 }
      );
    }
    const revokedAt = new Date();
    await prisma.$transaction(async (tx) => {
      const currentTarget = await tx.user.findUnique({
        where: { id },
        select: targetSelect,
      });
      const currentRole = currentTarget ? resolveAdminRole(currentTarget) : null;

      if (currentRole === 'OWNER' && role !== 'OWNER') {
        const ownerCount = await tx.user.count({
          where: {
            OR: [
              { adminRole: 'OWNER', adminAccessEnabled: true },
              { isSuperAdmin: true, adminRole: null },
            ],
          },
        });
        if (ownerCount <= 1) throw new Error(LAST_OWNER_ERROR);
      }

      await tx.user.update({
        where: { id },
        data: {
          adminRole: role,
          adminAccessEnabled: true,
          isSuperAdmin: role === 'OWNER',
        },
      });
      await Promise.all([
        tx.deviceSession.updateMany({
          where: { userId: id, revokedAt: null },
          data: { revokedAt },
        }),
        tx.mobileAuthSession.updateMany({
          where: { userId: id, revokedAt: null },
          data: { revokedAt },
        }),
      ]);
      await writeAdminAuditLog(tx, auth.actor!, {
        action: 'ADMIN_ROLE_UPDATED',
        targetType: 'ADMIN_ACCESS',
        targetId: id,
        summary: `Mengubah role admin ${target.email}`,
        changes: {
          before: { role: currentRole, enabled: Boolean(currentRole) },
          after: { role, enabled: true },
        },
      });
    }, { isolationLevel: 'Serializable' });

    return NextResponse.json({
      ok: true,
      id,
      role,
      roleLabel: ADMIN_ROLE_LABELS[role],
      enabled: true,
      message: 'Role admin berhasil diperbarui. Sesi lama telah dicabut.',
    });
  } catch (error) {
    if (isLastOwnerError(error)) {
      return NextResponse.json(
        {
          error: 'Owner aktif terakhir tidak dapat diturunkan rolenya',
          code: LAST_OWNER_ERROR,
        },
        { status: 409 }
      );
    }
    console.error('PUT /api/admin/team/[id]', error);
    return NextResponse.json(
      { error: 'Gagal memperbarui role admin', code: 'ADMIN_ROLE_UPDATE_FAILED' },
      { status: 500 }
    );
  }
}

export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireAdminPermission('admin_team.manage', {
      requireTwoFactor: true,
    });
    if (auth.error || !auth.actor) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
    const { id } = await params;
    if (id === auth.userId) {
      return NextResponse.json(
        { error: 'Anda tidak dapat menonaktifkan akses sendiri', code: 'SELF_DISABLE' },
        { status: 409 }
      );
    }
    const body = (await req.json().catch(() => null)) as {
      reason?: string;
      confirmed?: boolean;
    } | null;
    const reason = typeof body?.reason === 'string' ? body.reason.trim() : '';
    if (!body?.confirmed || reason.length < 5 || reason.length > 500) {
      return NextResponse.json(
        {
          error: 'Konfirmasi dan alasan 5-500 karakter wajib diisi',
          code: 'INVALID_DISABLE_REASON',
        },
        { status: 400 }
      );
    }

    const target = await prisma.user.findUnique({
      where: { id },
      select: targetSelect,
    });
    if (!target || !resolveAdminRole(target)) {
      return NextResponse.json(
        { error: 'Admin aktif tidak ditemukan', code: 'ADMIN_NOT_FOUND' },
        { status: 404 }
      );
    }
    const revokedAt = new Date();
    const revoked = await prisma.$transaction(async (tx) => {
      const currentTarget = await tx.user.findUnique({
        where: { id },
        select: targetSelect,
      });
      const currentRole = currentTarget ? resolveAdminRole(currentTarget) : null;

      if (currentRole === 'OWNER') {
        const ownerCount = await tx.user.count({
          where: {
            OR: [
              { adminRole: 'OWNER', adminAccessEnabled: true },
              { isSuperAdmin: true, adminRole: null },
            ],
          },
        });
        if (ownerCount <= 1) throw new Error(LAST_OWNER_ERROR);
      }

      await tx.user.update({
        where: { id },
        data: {
          adminAccessEnabled: false,
          isSuperAdmin: false,
        },
      });
      const [web, mobile] = await Promise.all([
        tx.deviceSession.updateMany({
          where: { userId: id, revokedAt: null },
          data: { revokedAt },
        }),
        tx.mobileAuthSession.updateMany({
          where: { userId: id, revokedAt: null },
          data: { revokedAt },
        }),
      ]);
      await writeAdminAuditLog(tx, auth.actor!, {
        action: 'ADMIN_ACCESS_DISABLED',
        targetType: 'ADMIN_ACCESS',
        targetId: id,
        summary: `Menonaktifkan akses admin ${target.email}`,
        changes: {
          reason,
          before: { role: currentRole, enabled: true },
          after: { role: target.adminRole || currentRole, enabled: false },
          revokedSessions: { web: web.count, mobile: mobile.count },
        },
      });
      return { web: web.count, mobile: mobile.count };
    }, { isolationLevel: 'Serializable' });

    return NextResponse.json({
      ok: true,
      id,
      enabled: false,
      revoked,
      message: 'Akses admin dinonaktifkan dan seluruh sesi telah dicabut.',
    });
  } catch (error) {
    if (isLastOwnerError(error)) {
      return NextResponse.json(
        {
          error: 'Owner aktif terakhir tidak dapat dinonaktifkan',
          code: LAST_OWNER_ERROR,
        },
        { status: 409 }
      );
    }
    console.error('DELETE /api/admin/team/[id]', error);
    return NextResponse.json(
      { error: 'Gagal menonaktifkan akses admin', code: 'ADMIN_ACCESS_DISABLE_FAILED' },
      { status: 500 }
    );
  }
}
