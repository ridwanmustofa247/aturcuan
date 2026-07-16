import { NextRequest, NextResponse } from 'next/server';
import {
  dedupeActiveDeviceSessions,
  listActiveDeviceSessions,
  registerOrTouchDeviceSession,
  revokeDeviceSession,
} from '@/lib/device-session';
import { requireSession } from '@/lib/api-auth';

async function getSessionUser() {
  const authResult = await requireSession();
  if (!authResult.ok) return null;
  const { userId, session } = authResult.auth;
  const deviceSessionId = (session.user as { deviceSessionId?: string } | undefined)?.deviceSessionId;
  return { userId, deviceSessionId: deviceSessionId || null };
}

export async function GET() {
  try {
    const ctx = await getSessionUser();
    if (!ctx) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    await dedupeActiveDeviceSessions(ctx.userId, ctx.deviceSessionId);
    const devices = await listActiveDeviceSessions(ctx.userId);
    return NextResponse.json({
      devices: devices.map((d) => ({
        id: d.id,
        deviceLabel: d.deviceLabel,
        lastActiveAt: d.lastActiveAt.toISOString(),
        createdAt: d.createdAt.toISOString(),
        isCurrent: d.id === ctx.deviceSessionId,
      })),
      currentDeviceSessionId: ctx.deviceSessionId,
    });
  } catch (error) {
    console.error('GET /api/profile/devices', error);
    return NextResponse.json({ error: 'Gagal memuat daftar perangkat' }, { status: 500 });
  }
}

/** Register or refresh current device session */
export async function POST(req: NextRequest) {
  try {
    const ctx = await getSessionUser();
    if (!ctx) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json().catch(() => ({}));
    const preferredId =
      typeof body.deviceSessionId === 'string' && body.deviceSessionId
        ? body.deviceSessionId
        : ctx.deviceSessionId;
    const userAgent = req.headers.get('user-agent');

    const device = await registerOrTouchDeviceSession({
      userId: ctx.userId,
      deviceSessionId: preferredId,
      userAgent,
    });
    await dedupeActiveDeviceSessions(ctx.userId, device.id);

    return NextResponse.json({
      deviceSessionId: device.id,
      deviceLabel: device.deviceLabel,
      lastActiveAt: device.lastActiveAt.toISOString(),
    });
  } catch (error) {
    console.error('POST /api/profile/devices', error);
    return NextResponse.json({ error: 'Gagal mendaftarkan perangkat' }, { status: 500 });
  }
}

/** Revoke a device session */
export async function DELETE(req: NextRequest) {
  try {
    const ctx = await getSessionUser();
    if (!ctx) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json().catch(() => ({}));
    const deviceSessionId = typeof body.deviceSessionId === 'string' ? body.deviceSessionId : '';
    if (!deviceSessionId) {
      return NextResponse.json({ error: 'ID perangkat wajib diisi' }, { status: 400 });
    }

    await revokeDeviceSession(ctx.userId, deviceSessionId);
    const isCurrent = deviceSessionId === ctx.deviceSessionId;

    return NextResponse.json({
      success: true,
      revokedCurrent: isCurrent,
      message: isCurrent
        ? 'Perangkat ini dikeluarkan. Anda akan keluar.'
        : 'Perangkat berhasil dikeluarkan',
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Gagal mengeluarkan perangkat';
    console.error('DELETE /api/profile/devices', error);
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
