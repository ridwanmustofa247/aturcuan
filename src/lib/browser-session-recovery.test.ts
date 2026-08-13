import { describe, expect, it, vi } from 'vitest';
import {
  confirmBrowserSession,
  probeBrowserSession,
  type BrowserSessionFetch,
} from './browser-session-recovery';

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('browser session recovery', () => {
  it('recognizes a valid authenticated session', async () => {
    const session = {
      user: { id: 'user-1', email: 'user@example.com' },
      expires: '2026-09-12T00:00:00.000Z',
    };
    const fetchSession = vi.fn<BrowserSessionFetch>().mockResolvedValue(jsonResponse(session));

    await expect(probeBrowserSession(fetchSession)).resolves.toEqual({
      status: 'authenticated',
      session,
    });
  });

  it('only treats an empty successful response as a confirmed logout', async () => {
    const fetchSession = vi.fn<BrowserSessionFetch>().mockResolvedValue(jsonResponse({}));

    await expect(probeBrowserSession(fetchSession)).resolves.toEqual({
      status: 'unauthenticated',
    });
  });

  it('does not turn server or network failures into a logout', async () => {
    const serverFailure = vi
      .fn<BrowserSessionFetch>()
      .mockResolvedValue(jsonResponse({ error: 'database unavailable' }, 500));
    const networkFailure = vi
      .fn<BrowserSessionFetch>()
      .mockRejectedValue(new Error('offline'));

    await expect(probeBrowserSession(serverFailure)).resolves.toEqual({
      status: 'indeterminate',
    });
    await expect(probeBrowserSession(networkFailure)).resolves.toEqual({
      status: 'indeterminate',
    });
  });

  it('retries an inconclusive check and recovers the existing session', async () => {
    const session = {
      user: { id: 'user-1', email: 'user@example.com' },
      expires: '2026-09-12T00:00:00.000Z',
    };
    const fetchSession = vi
      .fn<BrowserSessionFetch>()
      .mockResolvedValueOnce(jsonResponse({ error: 'temporary' }, 500))
      .mockResolvedValueOnce(jsonResponse(session));
    const sleep = vi.fn(async () => undefined);

    await expect(
      confirmBrowserSession(fetchSession, { attempts: 3, sleep }),
    ).resolves.toEqual({ status: 'authenticated', session });
    expect(fetchSession).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenCalledTimes(1);
  });

  it('does not retry a confirmed empty session', async () => {
    const fetchSession = vi.fn<BrowserSessionFetch>().mockResolvedValue(jsonResponse({}));
    const sleep = vi.fn(async () => undefined);

    await expect(
      confirmBrowserSession(fetchSession, { attempts: 3, sleep }),
    ).resolves.toEqual({ status: 'unauthenticated' });
    expect(fetchSession).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();
  });

  it('stays indeterminate after all retries fail', async () => {
    const fetchSession = vi
      .fn<BrowserSessionFetch>()
      .mockResolvedValue(jsonResponse({ error: 'temporary' }, 503));
    const sleep = vi.fn(async () => undefined);

    await expect(
      confirmBrowserSession(fetchSession, { attempts: 3, sleep }),
    ).resolves.toEqual({ status: 'indeterminate' });
    expect(fetchSession).toHaveBeenCalledTimes(3);
    expect(sleep).toHaveBeenCalledTimes(2);
  });
});
