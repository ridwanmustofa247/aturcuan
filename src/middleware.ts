import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { getToken } from 'next-auth/jwt';
import { resolveNextAuthSecret } from '@/lib/auth-secret';

const PROTECTED_PREFIXES = [
  '/dashboard',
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

function isProtectedPath(pathname: string): boolean {
  return PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  if (!isProtectedPath(pathname)) {
    return NextResponse.next();
  }

  const token = await getToken({
    req,
    secret: resolveNextAuthSecret(),
  });

  if (!token) {
    const loginUrl = req.nextUrl.clone();
    loginUrl.pathname = '/login';
    loginUrl.searchParams.set('callbackUrl', `${pathname}${req.nextUrl.search}`);
    return NextResponse.redirect(loginUrl);
  }

  if (pathname === '/admin' || pathname.startsWith('/admin/')) {
    const hasAdminAccess =
      Boolean(token.isSuperAdmin) ||
      (Boolean(token.adminAccessEnabled) && typeof token.adminRole === 'string');
    if (!hasAdminAccess) {
      const dash = req.nextUrl.clone();
      dash.pathname = '/dashboard';
      dash.search = '';
      return NextResponse.redirect(dash);
    }
  }

  const twoFactorEnabled = Boolean(token.twoFactorEnabled);
  const twoFactorVerified =
    token.twoFactorVerified === undefined ? true : Boolean(token.twoFactorVerified);

  if (
    twoFactorEnabled &&
    twoFactorVerified === false &&
    pathname !== '/verify-2fa' &&
    !pathname.startsWith('/verify-2fa/')
  ) {
    const verifyUrl = req.nextUrl.clone();
    verifyUrl.pathname = '/verify-2fa';
    verifyUrl.search = '';
    return NextResponse.redirect(verifyUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    '/((?!api|_next/static|_next/image|favicon.ico|uploads|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|txt|xml|webmanifest|js|css|map)$).*)',
  ],
};
