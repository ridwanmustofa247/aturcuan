import { describe, expect, it } from 'vitest';
import {
  parsePresentationFeatures,
  validatePlanPresentationInput,
} from '@/lib/plan-presentation';

describe('plan presentation', () => {
  it('parses a stored feature list', () => {
    expect(parsePresentationFeatures('[" Fitur A ","Fitur B"]')).toEqual([
      'Fitur A',
      'Fitur B',
    ]);
  });

  it('uses fallback features for malformed content', () => {
    expect(parsePresentationFeatures('not-json', ['Fitur aman'])).toEqual(['Fitur aman']);
  });

  it('normalizes valid presentation input', () => {
    const result = validatePlanPresentationInput({
      displayName: ' Starter ',
      tagline: ' Untuk usaha kecil ',
      badge: '',
      features: [' 500 transaksi ', 'Export laporan'],
      isVisible: true,
      isFeatured: false,
      sortOrder: 1,
    });

    expect(result).toEqual({
      ok: true,
      value: {
        displayName: 'Starter',
        tagline: 'Untuk usaha kecil',
        badge: null,
        features: ['500 transaksi', 'Export laporan'],
        isVisible: true,
        isFeatured: false,
        sortOrder: 1,
      },
    });
  });

  it('rejects duplicate features', () => {
    const result = validatePlanPresentationInput({
      displayName: 'Pro',
      tagline: 'Untuk bisnis',
      badge: null,
      features: ['Export laporan', 'export laporan'],
      isVisible: true,
      isFeatured: true,
      sortOrder: 2,
    });

    expect(result).toMatchObject({ ok: false, code: 'DUPLICATE_FEATURES' });
  });

  it('rejects a hidden featured plan', () => {
    const result = validatePlanPresentationInput({
      displayName: 'Pro',
      tagline: 'Untuk bisnis',
      badge: 'Populer',
      features: ['Export laporan'],
      isVisible: false,
      isFeatured: true,
      sortOrder: 2,
    });

    expect(result).toMatchObject({ ok: false, code: 'FEATURED_PLAN_HIDDEN' });
  });
});
