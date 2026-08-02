export const META_PIXEL_ID = '4434428766845406';
export const TIKTOK_PIXEL_ID = 'D9NKR73C77U5M57UQDM0';

const MARKETING_PATHS = new Set([
  '/',
  '/contact',
  '/forgot-password',
  '/login',
  '/privacy',
  '/refund',
  '/register',
  '/terms',
  '/verify-email',
]);

/** Keep advertising trackers outside authenticated financial-product pages. */
export function isMarketingTrackingPath(pathname: string | null | undefined) {
  if (!pathname) return false;
  return MARKETING_PATHS.has(pathname);
}
