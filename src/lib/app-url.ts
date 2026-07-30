const PLACEHOLDER_HOSTS = new Set(['example.com', 'your-domain.com']);

export function getConfiguredAppOrigin(requestOrigin?: string): string {
  const configured = process.env.NEXTAUTH_URL?.trim();
  const candidate =
    configured ||
    (process.env.NODE_ENV !== 'production' ? requestOrigin || 'http://localhost:3000' : '');

  if (!candidate) {
    throw new Error('NEXTAUTH_URL wajib di-set di production');
  }

  const url = new URL(candidate);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error('NEXTAUTH_URL harus menggunakan HTTP atau HTTPS');
  }
  if (
    url.username ||
    url.password ||
    (url.pathname !== '/' && url.pathname !== '') ||
    url.search ||
    url.hash
  ) {
    throw new Error('NEXTAUTH_URL harus berupa origin tanpa path, query, atau kredensial');
  }
  if (process.env.NODE_ENV === 'production' && url.protocol !== 'https:') {
    throw new Error('NEXTAUTH_URL wajib menggunakan HTTPS di production');
  }
  if (process.env.NODE_ENV === 'production' && PLACEHOLDER_HOSTS.has(url.hostname)) {
    throw new Error('NEXTAUTH_URL masih menggunakan domain placeholder');
  }
  return url.origin;
}

export function getAppBaseUrl(requestOrigin?: string): string {
  return getConfiguredAppOrigin(requestOrigin);
}
