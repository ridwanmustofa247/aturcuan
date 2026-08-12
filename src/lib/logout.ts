'use client';

import { signOut as nextAuthSignOut, type SignOutParams } from 'next-auth/react';
import { clearPwaHandoffToken, markPwaLogout } from './pwa-handoff-client';

/**
 * Ends the NextAuth session and invalidates the pending PWA handoff first.
 * Without the cleanup, a standalone PWA can immediately sign in again.
 */
export async function signOutWithPwaCleanup(options?: SignOutParams) {
  markPwaLogout();
  await clearPwaHandoffToken();
  return nextAuthSignOut(options);
}
