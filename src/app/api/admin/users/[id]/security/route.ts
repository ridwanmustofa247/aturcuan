import { NextResponse } from 'next/server';
import { requireAdminPermission } from '@/lib/admin';
import { prisma } from '@/lib/prisma';

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireAdminPermission('users.read');
    if (auth.error) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
    const { id } = await params;
    const user = await prisma.user.findUnique({
      where: { id },
      select: {
        id: true,
        name: true,
        email: true,
        emailVerified: true,
        twoFactorEnabled: true,
        createdAt: true,
        deviceSessions: {
          select: {
            id: true,
            deviceLabel: true,
            userAgent: true,
            lastActiveAt: true,
            createdAt: true,
            revokedAt: true,
            mobileAuthSession: {
              select: {
                id: true,
                deviceId: true,
                expiresAt: true,
                lastUsedAt: true,
                revokedAt: true,
              },
            },
          },
          orderBy: { lastActiveAt: 'desc' },
        },
      },
    });
    if (!user) {
      return NextResponse.json(
        { error: 'User tidak ditemukan', code: 'USER_NOT_FOUND' },
        { status: 404 }
      );
    }
    const activeDevices = user.deviceSessions.filter((session) => !session.revokedAt);
    return NextResponse.json({
      ...user,
      loginLastAt: user.deviceSessions[0]?.lastActiveAt || null,
      activeDeviceCount: activeDevices.length,
      activeDevices,
      canForceLogout: user.id !== auth.userId,
    });
  } catch (error) {
    console.error('GET /api/admin/users/[id]/security', error);
    return NextResponse.json(
      { error: 'Gagal memuat keamanan user', code: 'USER_SECURITY_FAILED' },
      { status: 500 }
    );
  }
}
