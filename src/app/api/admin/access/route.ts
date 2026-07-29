import { NextResponse } from 'next/server';
import { requireAdminPermission } from '@/lib/admin';
import { ADMIN_ROLE_LABELS } from '@/lib/admin-permissions';

export async function GET() {
  try {
    const auth = await requireAdminPermission();
    if (auth.error || !auth.adminRole) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    return NextResponse.json({
      role: auth.adminRole,
      roleLabel: ADMIN_ROLE_LABELS[auth.adminRole],
      permissions: auth.permissions,
    });
  } catch (error) {
    console.error('GET /api/admin/access', error);
    return NextResponse.json(
      { error: 'Gagal memuat hak akses admin', code: 'ADMIN_ACCESS_FAILED' },
      { status: 500 }
    );
  }
}
