import { describe, expect, it } from 'vitest';
import {
  describePlanEntitlements,
  validatePlanEntitlementInput,
} from './plan-entitlements';
import { PLAN_LIMITS } from './plans';

describe('plan entitlement validation', () => {
  it('accepts finite and unlimited limits', () => {
    const result = validatePlanEntitlementInput({
      limits: {
        ...PLAN_LIMITS.PRO,
        features: undefined,
      },
      features: PLAN_LIMITS.PRO.features,
    });

    expect(result).toEqual({ ok: true, value: PLAN_LIMITS.PRO });
  });

  it('accepts zero for resources that can be disabled by quota', () => {
    const result = validatePlanEntitlementInput({
      limits: {
        ...PLAN_LIMITS.FREE,
        maxAccounts: 0,
        maxMarketplaceConnections: 0,
        features: undefined,
      },
      features: PLAN_LIMITS.FREE.features,
    });

    expect(result).toMatchObject({
      ok: true,
      value: { maxAccounts: 0, maxMarketplaceConnections: 0 },
    });
  });

  it('rejects zero members', () => {
    const result = validatePlanEntitlementInput({
      limits: {
        ...PLAN_LIMITS.FREE,
        maxMembers: 0,
        features: undefined,
      },
      features: PLAN_LIMITS.FREE.features,
    });

    expect(result).toMatchObject({ ok: false, code: 'INVALID_PLAN_LIMIT' });
  });

  it('requires every feature flag', () => {
    const result = validatePlanEntitlementInput({
      limits: {
        ...PLAN_LIMITS.FREE,
        features: undefined,
      },
      features: { debts: false },
    });

    expect(result).toMatchObject({ ok: false, code: 'INVALID_PLAN_FEATURES' });
  });

  it('generates the landing feature list from finite limits', () => {
    expect(describePlanEntitlements(PLAN_LIMITS.BASIC)).toEqual([
      '500 transaksi/bulan',
      '5 rekening · 1 anggota',
      '10 kategori custom · 4 kantong alokasi',
      '1 workspace',
      'Periode dashboard custom · Export laporan',
    ]);
  });

  it('generates unlimited and enabled feature descriptions', () => {
    const descriptions = describePlanEntitlements(PLAN_LIMITS.BUSINESS);
    expect(descriptions).toContainEqual(expect.stringContaining('Talangan Antar Kantong'));
    expect(
      descriptions.map((description) => description.replace(/ \u00b7 Talangan Antar Kantong$/, ''))
    ).toEqual([
      'Transaksi tanpa batas',
      'Rekening & anggota tanpa batas',
      'Kategori custom & kantong alokasi tanpa batas',
      'Hingga 3 workspace',
      'Periode dashboard custom · Export laporan',
      'Tipe akun bisnis · Logo & branding',
      'Utang & piutang · Invoice · Gaji karyawan & absensi',
      'Chatbot WhatsApp',
      'Marketplace · Toko tanpa batas',
    ]);
  });
});
