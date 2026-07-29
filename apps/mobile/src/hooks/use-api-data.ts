import { useCallback, useEffect, useState } from 'react';
import { ApiError, apiFetch } from '@/lib/api';
import { readCached, writeCached } from '@/lib/local-store';
import { useAuth } from '@/providers/AuthProvider';

export function useApiData<T>(key: string, path: string) {
  const { localScope } = useAuth();
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [cachedAt, setCachedAt] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const next = await apiFetch<T>(path);
      setData(next);
      if (localScope) {
        await writeCached(localScope, key, next);
        setCachedAt(Date.now());
      }
    } catch (cause) {
      const message = cause instanceof ApiError ? cause.message : 'Tidak dapat memuat data';
      setError(message);
    } finally {
      setLoading(false);
    }
  }, [key, localScope, path]);

  useEffect(() => {
    let active = true;
    (async () => {
      if (localScope) {
        const cached = await readCached<T>(localScope, key);
        if (active && cached) {
          setData(cached.value);
          setCachedAt(cached.updatedAt);
          setLoading(false);
        }
      }
      if (active) await refresh();
    })();
    return () => { active = false; };
  }, [key, localScope, refresh]);

  return { data, loading, error, cachedAt, refresh };
}
