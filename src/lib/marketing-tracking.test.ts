import { describe, expect, it } from 'vitest';
import {
  isMarketingTrackingPath,
  META_PIXEL_ID,
  TIKTOK_PIXEL_ID,
} from './marketing-tracking';

describe('marketing tracking boundaries', () => {
  it('uses the configured Meta Pixel ID', () => {
    expect(META_PIXEL_ID).toBe('4434428766845406');
  });

  it('uses the configured TikTok Pixel ID', () => {
    expect(TIKTOK_PIXEL_ID).toBe('D9NKR73C77U5M57UQDM0');
  });

  it('allows public marketing and authentication pages', () => {
    expect(isMarketingTrackingPath('/')).toBe(true);
    expect(isMarketingTrackingPath('/register')).toBe(true);
    expect(isMarketingTrackingPath('/privacy')).toBe(true);
  });

  it('keeps trackers away from authenticated financial pages', () => {
    expect(isMarketingTrackingPath('/dashboard')).toBe(false);
    expect(isMarketingTrackingPath('/transactions')).toBe(false);
    expect(isMarketingTrackingPath('/payroll')).toBe(false);
    expect(isMarketingTrackingPath('/admin')).toBe(false);
  });
});
