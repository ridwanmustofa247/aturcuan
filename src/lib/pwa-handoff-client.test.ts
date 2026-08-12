import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  clearPwaHandoffToken,
  clearPwaLogoutMarker,
  hasPwaLogoutMarker,
  markPwaLogout,
  PWA_HANDOFF_CACHE,
  PWA_HANDOFF_KEY,
} from './pwa-handoff-client';

function createStorage() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value);
    },
    removeItem: (key: string) => {
      values.delete(key);
    },
    clear: () => values.clear(),
    key: (index: number) => Array.from(values.keys())[index] ?? null,
    get length() {
      return values.size;
    },
  } as unknown as Storage;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('PWA handoff logout cleanup', () => {
  it('blocks handoff claims after an explicit logout until the marker is cleared', () => {
    vi.stubGlobal('window', { sessionStorage: createStorage() });

    expect(hasPwaLogoutMarker()).toBe(false);
    markPwaLogout();
    expect(hasPwaLogoutMarker()).toBe(true);

    clearPwaLogoutMarker();
    expect(hasPwaLogoutMarker()).toBe(false);
  });

  it('removes the pending handoff token from Cache Storage', async () => {
    const deleteToken = vi.fn().mockResolvedValue(true);
    const openCache = vi.fn().mockResolvedValue({ delete: deleteToken });
    vi.stubGlobal('window', { sessionStorage: createStorage(), caches: { open: openCache } });

    await clearPwaHandoffToken();

    expect(openCache).toHaveBeenCalledWith(PWA_HANDOFF_CACHE);
    expect(deleteToken).toHaveBeenCalledWith(PWA_HANDOFF_KEY);
  });
});
