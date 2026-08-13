'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import type { Session } from 'next-auth';
import { SessionProvider, useSession } from 'next-auth/react';
import { confirmBrowserSession } from '@/lib/browser-session-recovery';

export type SessionRecoveryState =
  | 'idle'
  | 'checking'
  | 'confirmed-unauthenticated'
  | 'unavailable';

type SessionRecoveryContextValue = {
  state: SessionRecoveryState;
  retry: () => void;
};

const SessionRecoveryContext = createContext<SessionRecoveryContextValue | null>(null);


function SessionRecoveryBridge({
  retryNonce,
  onChecking,
  onRecovered,
  onConfirmedUnauthenticated,
  onUnavailable,
  onSessionAvailable,
}: {
  retryNonce: number;
  onChecking: () => void;
  onRecovered: (session: Session) => void;
  onConfirmedUnauthenticated: () => void;
  onUnavailable: () => void;
  onSessionAvailable: () => void;
}) {
  const { status } = useSession();

  useEffect(() => {
    if (status !== 'unauthenticated') {
      onSessionAvailable();
      return;
    }


    let cancelled = false;
    onChecking();

    void confirmBrowserSession().then((result) => {
      if (cancelled) return;

      if (result.status === 'authenticated') {
        onRecovered(result.session);
      } else if (result.status === 'unauthenticated') {
        onConfirmedUnauthenticated();
      } else {
        onUnavailable();
      }
    });

    return () => {
      cancelled = true;
    };
  }, [
    onChecking,
    onConfirmedUnauthenticated,
    onRecovered,
    onSessionAvailable,
    onUnavailable,
    retryNonce,
    status,
  ]);

  return null;
}

export default function ResilientSessionProvider({ children }: { children: React.ReactNode }) {
  const [providerGeneration, setProviderGeneration] = useState(0);
  const [recoveredSession, setRecoveredSession] = useState<Session | undefined>(undefined);
  const [recoveryState, setRecoveryState] = useState<SessionRecoveryState>('idle');
  const [retryNonce, setRetryNonce] = useState(0);

  const handleChecking = useCallback(() => setRecoveryState('checking'), []);
  const handleRecovered = useCallback((session: Session) => {
    setRecoveredSession(session);
    setRecoveryState('idle');
    setProviderGeneration((generation) => generation + 1);
  }, []);
  const handleConfirmedUnauthenticated = useCallback(
    () => setRecoveryState('confirmed-unauthenticated'),
    [],
  );
  const handleUnavailable = useCallback(() => setRecoveryState('unavailable'), []);
  const handleSessionAvailable = useCallback(() => {
    setRecoveryState((current) => (current === 'idle' ? current : 'idle'));
  }, []);
  const retry = useCallback(() => {
    setRecoveryState('checking');
    setRetryNonce((nonce) => nonce + 1);
  }, []);

  useEffect(() => {
    if (recoveryState !== 'unavailable') return;

    const retryWhenOnline = () => retry();
    window.addEventListener('online', retryWhenOnline);
    return () => window.removeEventListener('online', retryWhenOnline);
  }, [recoveryState, retry]);

  const contextValue = useMemo(
    () => ({ state: recoveryState, retry }),
    [recoveryState, retry],
  );

  return (
    <SessionRecoveryContext.Provider value={contextValue}>
      <SessionProvider
        key={providerGeneration}
        session={recoveredSession}
        refetchWhenOffline={false}
      >
        <SessionRecoveryBridge
          retryNonce={retryNonce}
          onChecking={handleChecking}
          onRecovered={handleRecovered}
          onConfirmedUnauthenticated={handleConfirmedUnauthenticated}
          onUnavailable={handleUnavailable}
          onSessionAvailable={handleSessionAvailable}
        />
        {children}
      </SessionProvider>
    </SessionRecoveryContext.Provider>
  );
}

/**
 * Keeps route guards in a loading state until an empty session has been
 * confirmed. This prevents a transient session fetch failure from navigating
 * to the login page.
 */
export function useResilientSession() {
  const session = useSession();
  const recovery = useContext(SessionRecoveryContext);

  if (!recovery) {
    throw new Error('useResilientSession harus digunakan di dalam ResilientSessionProvider');
  }

  const masksUnconfirmedLogout =
    session.status === 'unauthenticated' &&
    recovery.state !== 'confirmed-unauthenticated';

  return {
    ...session,
    status: masksUnconfirmedLogout ? ('loading' as const) : session.status,
    recoveryState: session.status === 'unauthenticated' ? recovery.state : ('idle' as const),
    retrySession: recovery.retry,
  };
}
