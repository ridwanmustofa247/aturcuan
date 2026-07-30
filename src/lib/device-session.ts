import { prisma } from './prisma';

export function parseDeviceLabel(userAgent?: string | null): string {
  const ua = (userAgent || '').trim();
  if (!ua) return 'Perangkat tidak dikenal';

  let browser = 'Browser';
  if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/Chrome\//i.test(ua) && !/Chromium/i.test(ua)) browser = 'Chrome';
  else if (/Firefox\//i.test(ua)) browser = 'Firefox';
  else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = 'Safari';
  else if (/OPR\//i.test(ua) || /Opera/i.test(ua)) browser = 'Opera';

  let os = 'Perangkat';
  if (/Windows NT/i.test(ua)) os = 'Windows';
  else if (/Android/i.test(ua)) os = 'Android';
  else if (/iPhone|iPad|iPod/i.test(ua)) os = 'iOS';
  else if (/Mac OS X/i.test(ua)) os = 'macOS';
  else if (/Linux/i.test(ua)) os = 'Linux';

  return `${browser} di ${os}`;
}

export async function registerOrTouchDeviceSession(input: {
  userId: string;
  deviceSessionId?: string | null;
  userAgent?: string | null;
}) {
  const { userId, deviceSessionId } = input;
  const userAgent = input.userAgent?.slice(0, 512) || null;
  const deviceLabel = parseDeviceLabel(userAgent);

  if (deviceSessionId) {
    const existing = await prisma.deviceSession.findFirst({
      where: { id: deviceSessionId, userId, revokedAt: null },
    });
    if (existing) {
      return prisma.deviceSession.update({
        where: { id: existing.id },
        data: {
          lastActiveAt: new Date(),
          deviceLabel: existing.deviceLabel || deviceLabel,
          userAgent: userAgent || existing.userAgent,
        },
      });
    }
  }

  // Reuse an active session with the same browser signature to avoid duplicates
  // when the JWT does not yet carry deviceSessionId.
  const sameAgent = userAgent
    ? await prisma.deviceSession.findFirst({
        where: { userId, revokedAt: null, userAgent },
        orderBy: { lastActiveAt: 'desc' },
      })
    : null;
  if (sameAgent) {
    return prisma.deviceSession.update({
      where: { id: sameAgent.id },
      data: {
        lastActiveAt: new Date(),
        deviceLabel: sameAgent.deviceLabel || deviceLabel,
      },
    });
  }

  const sameLabel = await prisma.deviceSession.findFirst({
    where: { userId, revokedAt: null, deviceLabel },
    orderBy: { lastActiveAt: 'desc' },
  });
  if (sameLabel) {
    return prisma.deviceSession.update({
      where: { id: sameLabel.id },
      data: {
        lastActiveAt: new Date(),
        userAgent: userAgent || sameLabel.userAgent,
      },
    });
  }

  return prisma.deviceSession.create({
    data: {
      userId,
      deviceLabel,
      userAgent: userAgent || null,
      lastActiveAt: new Date(),
    },
  });
}

export async function listActiveDeviceSessions(userId: string) {
  return prisma.deviceSession.findMany({
    where: { userId, revokedAt: null },
    orderBy: { lastActiveAt: 'desc' },
    select: {
      id: true,
      deviceLabel: true,
      lastActiveAt: true,
      createdAt: true,
    },
  });
}

/** Keep newest session per device label; revoke the rest. */
export async function dedupeActiveDeviceSessions(
  userId: string,
  keepDeviceSessionId?: string | null
) {
  const sessions = await prisma.deviceSession.findMany({
    where: { userId, revokedAt: null },
    orderBy: { lastActiveAt: 'desc' },
    select: { id: true, deviceLabel: true },
  });

  const seen = new Set<string>();
  const revokeIds: string[] = [];
  for (const s of sessions) {
    if (keepDeviceSessionId && s.id === keepDeviceSessionId) {
      seen.add(s.deviceLabel);
      continue;
    }
    const key = s.deviceLabel || s.id;
    if (seen.has(key)) {
      revokeIds.push(s.id);
    } else {
      seen.add(key);
    }
  }

  if (revokeIds.length === 0) return 0;

  await prisma.deviceSession.updateMany({
    where: { id: { in: revokeIds }, userId },
    data: { revokedAt: new Date() },
  });
  return revokeIds.length;
}

export async function revokeDeviceSession(userId: string, deviceSessionId: string) {
  const session = await prisma.deviceSession.findFirst({
    where: { id: deviceSessionId, userId, revokedAt: null },
  });
  if (!session) {
    throw new Error('Perangkat tidak ditemukan atau sudah dikeluarkan');
  }

  const revokedAt = new Date();
  await prisma.$transaction([
    prisma.deviceSession.update({
      where: { id: session.id },
      data: { revokedAt },
    }),
    prisma.mobileAuthSession.updateMany({
      where: { deviceSessionId: session.id, revokedAt: null },
      data: { revokedAt },
    }),
  ]);

  return session;
}

export async function isDeviceSessionActive(userId: string, deviceSessionId: string) {
  const session = await prisma.deviceSession.findFirst({
    where: { id: deviceSessionId, userId, revokedAt: null },
    select: { id: true },
  });
  return Boolean(session);
}
