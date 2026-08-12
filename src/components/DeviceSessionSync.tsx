'use client';

import { useEffect, useRef } from 'react';
import { useSession } from 'next-auth/react';
import { signOutWithPwaCleanup } from '@/lib/logout';

/**
 * Registers / refreshes the current device session after login,
 * and signs out if this device was revoked remotely.
 */
export default function DeviceSessionSync() {
  const { data: session, status, update } = useSession();
  const registeringRef = useRef(false);
  const lastTouchRef = useRef(0);

  useEffect(() => {
    const error = (session as { error?: string } | null)?.error;
    if (error === 'DeviceSessionRevoked' || error === 'SessionRevoked') {
      void signOutWithPwaCleanup({ callbackUrl: '/login' });
    }
  }, [session]);

  useEffect(() => {
    if (status !== 'authenticated' || !session?.user) return;

    const twoFactorEnabled = Boolean((session.user as { twoFactorEnabled?: boolean }).twoFactorEnabled);
    const twoFactorVerified = (session.user as { twoFactorVerified?: boolean }).twoFactorVerified;
    if (twoFactorEnabled && twoFactorVerified === false) return;

    const deviceSessionId = (session.user as { deviceSessionId?: string | null }).deviceSessionId;
    const now = Date.now();
    // Touch at most every 5 minutes once registered
    if (deviceSessionId && now - lastTouchRef.current < 5 * 60 * 1000) return;
    if (registeringRef.current) return;

    registeringRef.current = true;
    (async () => {
      try {
        const res = await fetch('/api/profile/devices', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ deviceSessionId: deviceSessionId || undefined }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) return;
        lastTouchRef.current = Date.now();
        if (data.deviceSessionId && data.deviceSessionId !== deviceSessionId) {
          await update({ deviceSessionId: data.deviceSessionId });
        }
      } catch {
        /* ignore */
      } finally {
        registeringRef.current = false;
      }
    })();
  }, [status, session, update]);

  return null;
}
