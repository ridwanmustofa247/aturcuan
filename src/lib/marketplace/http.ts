import 'server-only';

const RETRYABLE_STATUS = new Set([408, 425, 429, 500, 502, 503, 504]);

export async function marketplaceFetch(
  url: string,
  init: RequestInit = {},
  options: { attempts?: number; timeoutMs?: number } = {}
): Promise<Response> {
  const attempts = Math.max(1, options.attempts ?? 3);
  const timeoutMs = Math.max(1_000, options.timeoutMs ?? 20_000);
  let lastError: unknown;

  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      const response = await fetch(url, {
        ...init,
        signal: init.signal ?? AbortSignal.timeout(timeoutMs),
        headers: {
          Accept: 'application/json',
          ...init.headers,
        },
      });
      if (!RETRYABLE_STATUS.has(response.status) || attempt === attempts - 1) return response;
      await response.body?.cancel();
    } catch (error) {
      lastError = error;
      if (attempt === attempts - 1) {
        const message =
          error instanceof Error && /abort|timeout/i.test(error.message)
            ? `Timeout menghubungi Marketplace API (${timeoutMs}ms)`
            : error instanceof Error
              ? error.message
              : 'Marketplace request gagal';
        throw new Error(message);
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 250 * 2 ** attempt));
  }

  throw lastError instanceof Error ? lastError : new Error('Marketplace request gagal');
}

export async function expectMarketplaceJson<T>(response: Response): Promise<T> {
  const body = (await response.json().catch(() => null)) as T | null;
  if (!response.ok) {
    const detail =
      body && typeof body === 'object' && 'message' in body
        ? String((body as { message?: unknown }).message)
        : `HTTP ${response.status}`;
    throw new Error(`Marketplace API gagal: ${detail}`);
  }
  return body as T;
}
