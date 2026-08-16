import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Platform } from 'react-native';
import type { MobileTokens, MobileTwoFactorChallenge, MobileUser } from '@aturcuan/contracts';
import { apiFetch, mobileAuthFetch } from '@/lib/api';
import { clearCredentials, getRefreshToken, setAccessToken, setRefreshToken } from '@/lib/token-store';
import { clearLocalScope } from '@/lib/local-store';

type AuthStatus = 'loading' | 'authenticated' | 'unauthenticated';
type AuthContextValue = {
  status: AuthStatus;
  user: MobileUser | null;
  localScope: string | null;
  signIn: (email: string, password: string) => Promise<MobileTwoFactorChallenge | null>;
  signInSocial: (provider: 'GOOGLE' | 'APPLE', identityToken: string, profile?: { email?: string; name?: string }) => Promise<MobileTwoFactorChallenge | null>;
  verifyTwoFactor: (challenge: string, code: string) => Promise<void>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  switchWorkspace: (companyId: string) => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

function isChallenge(value: unknown): value is MobileTwoFactorChallenge {
  return Boolean(value && typeof value === 'object' && (value as { requiresTwoFactor?: unknown }).requiresTwoFactor === true);
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [user, setUser] = useState<MobileUser | null>(null);

  const applyTokens = useCallback(async (result: MobileTokens) => {
    setAccessToken(result.accessToken);
    await setRefreshToken(result.refreshToken);
    setUser(result.user);
    setStatus('authenticated');
  }, []);

  const signOut = useCallback(async () => {
    const refreshToken = await getRefreshToken();
    try {
      if (refreshToken) {
        await mobileAuthFetch('/api/mobile/auth/logout', { refreshToken });
      }
    } catch {
      // Local cleanup is intentionally unconditional.
    }
    const scope = user ? `${user.id}:${user.companyId || 'none'}` : null;
    await clearCredentials();
    if (scope) await clearLocalScope(scope);
    setUser(null);
    setStatus('unauthenticated');
  }, [user]);

  const restore = useCallback(async () => {
    const refreshToken = await getRefreshToken();
    if (!refreshToken) {
      setStatus('unauthenticated');
      return;
    }
    try {
      const result = await mobileAuthFetch<MobileTokens>('/api/mobile/auth/refresh', { refreshToken });
      await applyTokens(result);
    } catch {
      await clearCredentials();
      setStatus('unauthenticated');
    }
  }, [applyTokens]);

  // Restoring a persisted native session is an intentional mount-time bootstrap.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void restore(); }, [restore]);

  const completeLogin = useCallback(async (result: MobileTokens | MobileTwoFactorChallenge) => {
    if (isChallenge(result)) return result;
    await applyTokens(result);
    return null;
  }, [applyTokens]);

  const signIn = useCallback(async (email: string, password: string) => {
    const result = await mobileAuthFetch<MobileTokens | MobileTwoFactorChallenge>('/api/mobile/auth/login', { email, password });
    return completeLogin(result);
  }, [completeLogin]);

  const signInSocial = useCallback(async (
    provider: 'GOOGLE' | 'APPLE',
    identityToken: string,
    profile: { email?: string; name?: string } = {},
  ) => {
    const result = await mobileAuthFetch<MobileTokens | MobileTwoFactorChallenge>('/api/mobile/auth/social', {
      provider,
      identityToken,
      ...profile,
    });
    return completeLogin(result);
  }, [completeLogin]);

  const verifyTwoFactor = useCallback(async (challenge: string, code: string) => {
    const result = await mobileAuthFetch<MobileTokens>('/api/mobile/auth/two-factor', { challenge, code });
    await applyTokens(result);
  }, [applyTokens]);

  const refreshProfile = useCallback(async () => {
    const result = await apiFetch<{ user: MobileUser }>('/api/mobile/auth/me');
    setUser(result.user);
  }, []);

  const switchWorkspace = useCallback(async (companyId: string) => {
    await apiFetch('/api/workspaces/switch', { method: 'POST', body: JSON.stringify({ companyId }) });
    await refreshProfile();
  }, [refreshProfile]);

  const value = useMemo<AuthContextValue>(() => ({
    status,
    user,
    localScope: user ? `${user.id}:${user.companyId || 'none'}` : null,
    signIn,
    signInSocial,
    verifyTwoFactor,
    signOut,
    refreshProfile,
    switchWorkspace,
  }), [status, user, signIn, signInSocial, verifyTwoFactor, signOut, refreshProfile, switchWorkspace]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used within AuthProvider');
  return value;
}

export const isApplePlatform = Platform.OS === 'ios';
