import { randomBytes } from 'node:crypto';
import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { getToken } from 'next-auth/jwt';
import { getConfiguredAppOrigin } from '@/lib/app-url';
import { resolveNextAuthSecret } from '@/lib/auth-secret';

const PROTECTED_PREFIXES = [
  '/dashboard',
  '/transactions',
  '/income',
  '/expenses',
  '/accounts',
  '/budget',
  '/reports',
  '/settings',
  '/billing',
  '/payroll',
  '/debts',
  '/invoices',
  '/customers',
  '/products',
  '/inventory',
  '/marketplace',
  '/setup',
  '/onboarding',
  '/verify-2fa',
  '/admin',
] as const;

const UNSAFE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
// Keep the proxy ceiling aligned with Next's request buffering and the
// support attachment endpoint. Sensitive JSON endpoints apply their own smaller
// schema/content limits after authentication.
const MAX_REQUEST_BYTES = 12 * 1024 * 1024;

function isProtectedPath(pathname: string): boolean {
  return PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

function contentSecurityPolicy(nonce: string) {
  const development = process.env.NODE_ENV !== 'production';
  return [
    "default-src 'self'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "object-src 'none'",
    "worker-src 'self'",
    "manifest-src 'self'",
    "img-src 'self' data: blob: https:",
    "font-src 'self' data: https://fonts.gstatic.com",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic' https://connect.facebook.net https://analytics.tiktok.com https://aanlytics-ipv6.tiktokw.us${development ? " 'unsafe-eval'" : ''}`,
    `connect-src 'self' https://connect.facebook.net https://www.facebook.com https://analytics.tiktok.com https://aanlytics-ipv6.tiktokw.us${development ? ' ws: wss:' : ''}`,
    ...(development ? [] : ['upgrade-insecure-requests']),
  ].join('; ');
}

function rejectUnsafeCrossOriginRequest(req: NextRequest) {
  if (!req.nextUrl.pathname.startsWith('/api/') || !UNSAFE_METHODS.has(req.method)) {
    return null;
  }

  const contentLength = req.headers.get('content-length');
  if (contentLength) {
    const bytes = Number(contentLength);
    if (!Number.isSafeInteger(bytes) || bytes < 0) {
      return NextResponse.json({ error: 'Content-Length tidak valid' }, { status: 400 });
    }
    if (bytes > MAX_REQUEST_BYTES) {
      return NextResponse.json({ error: 'Payload terlalu besar' }, { status: 413 });
    }
  }

  const fetchSite = req.headers.get('sec-fetch-site');
  if (fetchSite === 'cross-site') {
    return NextResponse.json({ error: 'Permintaan lintas situs ditolak' }, { status: 403 });
  }

  // Bearer-authenticated native/API clients do not rely on ambient cookies.
  if (/^Bearer\s+\S+$/i.test(req.headers.get('authorization') || '')) {
    return null;
  }

  const origin = req.headers.get('origin');
  if (!origin) return null;

  try {
    const trustedOrigin = getConfiguredAppOrigin(req.nextUrl.origin);
    if (new URL(origin).origin !== trustedOrigin) {
      return NextResponse.json({ error: 'Origin tidak diizinkan' }, { status: 403 });
    }
  } catch {
    return NextResponse.json({ error: 'Konfigurasi origin aplikasi tidak aman' }, { status: 503 });
  }

  return null;
}

export async function proxy(req: NextRequest) {
  const rejected = rejectUnsafeCrossOriginRequest(req);
  if (rejected) return rejected;

  const nonce = randomBytes(16).toString('base64');
  const csp = contentSecurityPolicy(nonce);
  const requestHeaders = new Headers(req.headers);
  requestHeaders.set('x-nonce', nonce);
  requestHeaders.set('Content-Security-Policy', csp);

  let response: NextResponse;
  const { pathname } = req.nextUrl;
  if (!isProtectedPath(pathname)) {
    response = NextResponse.next({ request: { headers: requestHeaders } });
  } else {
    const token = await getToken({ req, secret: resolveNextAuthSecret() });
    if (!token) {
      const loginUrl = req.nextUrl.clone();
      loginUrl.pathname = '/login';
      loginUrl.searchParams.set('callbackUrl', `${pathname}${req.nextUrl.search}`);
      response = NextResponse.redirect(loginUrl);
    } else if (pathname === '/admin' || pathname.startsWith('/admin/')) {
      const hasAdminAccess =
        Boolean(token.isSuperAdmin) ||
        (Boolean(token.adminAccessEnabled) && typeof token.adminRole === 'string');
      if (!hasAdminAccess) {
        const dash = req.nextUrl.clone();
        dash.pathname = '/dashboard';
        dash.search = '';
        response = NextResponse.redirect(dash);
      } else {
        response = NextResponse.next({ request: { headers: requestHeaders } });
      }
    } else {
      const twoFactorEnabled = Boolean(token.twoFactorEnabled);
      const twoFactorVerified =
        token.twoFactorVerified === undefined ? true : Boolean(token.twoFactorVerified);
      if (
        twoFactorEnabled &&
        !twoFactorVerified &&
        pathname !== '/verify-2fa' &&
        !pathname.startsWith('/verify-2fa/')
      ) {
        const verifyUrl = req.nextUrl.clone();
        verifyUrl.pathname = '/verify-2fa';
        verifyUrl.search = '';
        response = NextResponse.redirect(verifyUrl);
      } else {
        response = NextResponse.next({ request: { headers: requestHeaders } });
      }
    }
    response.headers.set('Cache-Control', 'private, no-store');
  }

  response.headers.set('Content-Security-Policy', csp);
  if (pathname.startsWith('/api/')) {
    response.headers.set('Cache-Control', 'no-store');
  }
  if (pathname.startsWith('/api/') || isProtectedPath(pathname)) {
    response.headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive');
  }
  return response;
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|uploads|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|txt|xml|webmanifest|js|css|map|woff2?)$).*)',
  ],
};
