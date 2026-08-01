import type { MetadataRoute } from 'next';
import { siteConfig } from '@/lib/site-config';

const PRIVATE_PATHS = [
  '/api/',
  '/admin',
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
  '/support',
  '/setup',
  '/onboarding',
  '/verify-2fa',
  '/login',
  '/register',
  '/forgot-password',
  '/verify-email',
  '/uploads/',
];

export default function robots(): MetadataRoute.Robots {
  const origin = new URL(siteConfig.website).origin;

  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: PRIVATE_PATHS,
    },
    sitemap: `${origin}/sitemap.xml`,
    host: origin,
  };
}
