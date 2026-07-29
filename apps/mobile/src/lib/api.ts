import { Platform } from 'react-native';
import * as Crypto from 'expo-crypto';
import * as Network from 'expo-network';
import { apiUrl } from '@/lib/config';
import { getAccessToken, getDeviceId, getRefreshToken, setAccessToken, setRefreshToken } from '@/lib/token-store';

type ApiOptions = RequestInit & { skipRefresh?: boolean; mutationKey?: string };

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code?: string,
  ) {
    super(message);
  }
}

export class OfflineError extends ApiError {
  constructor() {
    super('Anda sedang offline. Simpan formulir sebagai draf lalu coba lagi saat terhubung.', 0, 'OFFLINE');
  }
}

let refreshPromise: Promise<boolean> | null = null;

async function mutationHeaders(path: string, method: string, body: BodyInit | null | undefined, key?: string) {
  const idempotencyKey = key || Crypto.randomUUID();
  const bodyText = typeof body === 'string' ? body : '';
  const requestHash = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, bodyText);
  return {
    'Idempotency-Key': idempotencyKey,
    'X-AturCuan-Idempotency-Scope': `${method}:${path.split('?')[0]}`,
    'X-AturCuan-Request-Hash': requestHash,
  };
}

async function refreshAccessToken() {
  if (refreshPromise) return refreshPromise;
  refreshPromise = (async () => {
    const refreshToken = await getRefreshToken();
    if (!refreshToken) return false;
    const deviceId = await getDeviceId();
    const res = await fetch(apiUrl('/api/mobile/auth/refresh'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-AturCuan-Device-ID': deviceId,
        'X-AturCuan-Platform': Platform.OS,
      },
      body: JSON.stringify({ refreshToken }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json.accessToken || !json.refreshToken) return false;
    setAccessToken(json.accessToken);
    await setRefreshToken(json.refreshToken);
    return true;
  })().finally(() => {
    refreshPromise = null;
  });
  return refreshPromise;
}

export async function apiFetch<T>(path: string, options: ApiOptions = {}): Promise<T> {
  const method = (options.method || 'GET').toUpperCase();
  const mutating = !['GET', 'HEAD', 'OPTIONS'].includes(method);
  if (mutating) {
    const network = await Network.getNetworkStateAsync();
    if (!network.isConnected || !network.isInternetReachable) throw new OfflineError();
  }

  const deviceId = await getDeviceId();
  const headers = new Headers(options.headers);
  headers.set('Accept', 'application/json');
  headers.set('X-AturCuan-Device-ID', deviceId);
  headers.set('X-AturCuan-Device-Name', `${Platform.OS === 'ios' ? 'iPhone' : 'Android'} AturCuan`);
  headers.set('X-AturCuan-Platform', Platform.OS);
  const accessToken = getAccessToken();
  if (accessToken) headers.set('Authorization', `Bearer ${accessToken}`);
  if (options.body && !headers.has('Content-Type') && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }
  if (mutating && accessToken) {
    const idempotency = await mutationHeaders(path, method, options.body, options.mutationKey);
    Object.entries(idempotency).forEach(([name, value]) => headers.set(name, value));
  }

  const response = await fetch(apiUrl(path), { ...options, method, headers });
  if (response.status === 401 && accessToken && !options.skipRefresh && (await refreshAccessToken())) {
    return apiFetch<T>(path, { ...options, skipRefresh: true, mutationKey: options.mutationKey });
  }
  const json = await response.json().catch(() => ({}));
  if (!response.ok) throw new ApiError(json.error || 'Permintaan gagal diproses', response.status, json.code);
  return json as T;
}

export async function mobileAuthFetch<T>(path: string, body: Record<string, unknown>) {
  return apiFetch<T>(path, { method: 'POST', body: JSON.stringify(body) });
}
