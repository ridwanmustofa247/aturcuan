import type { Session } from 'next-auth';

export type BrowserSessionProbeResult =
  | { status: 'authenticated'; session: Session }
  | { status: 'unauthenticated' }
  | { status: 'indeterminate' };

export type BrowserSessionFetch = (
  input: string,
  init?: RequestInit,
) => Promise<Response>;

type ConfirmBrowserSessionOptions = {
  attempts?: number;
  baseDelayMs?: number;
  sleep?: (delayMs: number) => Promise<void>;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Reads NextAuth's session endpoint without collapsing transport/server errors
 * into a logged-out state. NextAuth returns an empty object for a valid request
 * with no session.
 */
export async function probeBrowserSession(
  fetchSession: BrowserSessionFetch = fetch,
): Promise<BrowserSessionProbeResult> {
  try {
    const response = await fetchSession('/api/auth/session', {
      cache: 'no-store',
      credentials: 'same-origin',
      headers: { Accept: 'application/json' },
    });

    if (!response.ok) return { status: 'indeterminate' };

    const payload: unknown = await response.json();
    if (!isRecord(payload)) return { status: 'indeterminate' };

    if (Object.keys(payload).length === 0) {
      return { status: 'unauthenticated' };
    }

    if (isRecord(payload.user) && typeof payload.expires === 'string') {
      return { status: 'authenticated', session: payload as unknown as Session };
    }

    return { status: 'indeterminate' };
  } catch {
    return { status: 'indeterminate' };
  }
}

/** Retry only inconclusive checks. A confirmed empty session is never retried. */
export async function confirmBrowserSession(
  fetchSession: BrowserSessionFetch = fetch,
  options: ConfirmBrowserSessionOptions = {},
): Promise<BrowserSessionProbeResult> {
  const attempts =
    Number.isInteger(options.attempts) && Number(options.attempts) > 0
      ? Number(options.attempts)
      : 3;
  const baseDelayMs =
    typeof options.baseDelayMs === 'number' && options.baseDelayMs >= 0
      ? options.baseDelayMs
      : 250;
  const sleep =
    options.sleep ??
    ((delayMs: number) => new Promise<void>((resolve) => window.setTimeout(resolve, delayMs)));

  let result: BrowserSessionProbeResult = { status: 'indeterminate' };
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    result = await probeBrowserSession(fetchSession);
    if (result.status !== 'indeterminate') return result;

    if (attempt < attempts - 1) {
      await sleep(baseDelayMs * 2 ** attempt);
    }
  }

  return result;
}
