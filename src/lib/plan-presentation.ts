import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import {
  describePlanEntitlements,
  getPlanEntitlements,
} from '@/lib/subscription/plan-entitlements';
import type { SubscriptionPlan } from '@/lib/subscription/types';

export type PlanPresentationPlan = SubscriptionPlan;

export type PlanPresentationView = {
  id: string | null;
  plan: PlanPresentationPlan;
  displayName: string;
  tagline: string;
  badge: string | null;
  features: string[];
  isVisible: boolean;
  isFeatured: boolean;
  sortOrder: number;
  updatedAt: Date | null;
};

type PresentationDefaults = Omit<PlanPresentationView, 'id' | 'updatedAt'>;

export const PLAN_PRESENTATION_DEFAULTS: Record<
  PlanPresentationPlan,
  PresentationDefaults
> = {
  FREE: {
    plan: 'FREE',
    displayName: 'Free',
    tagline: 'Mulai catat belanja & sisihkan tabungan',
    badge: null,
    features: [
      '100 transaksi/bulan',
      '2 rekening · 1 anggota',
      '4 kategori custom',
      '3 kantong alokasi',
      'Transfer antar rekening',
    ],
    isVisible: true,
    isFeatured: false,
    sortOrder: 0,
  },
  BASIC: {
    plan: 'BASIC',
    displayName: 'Starter',
    tagline: 'Lebih longgar untuk pribadi & usaha kecil',
    badge: null,
    features: [
      '500 transaksi/bulan',
      '5 rekening · 1 anggota',
      '10 kategori custom',
      '4 kantong alokasi',
      'Export laporan',
      'Periode dashboard custom',
    ],
    isVisible: true,
    isFeatured: false,
    sortOrder: 1,
  },
  PRO: {
    plan: 'PRO',
    displayName: 'Pro',
    tagline: 'Untuk UMKM aktif yang butuh laba marketplace',
    badge: 'Paling populer',
    features: [
      'Transaksi unlimited',
      '10 rekening · 3 anggota',
      'Utang & piutang',
      'Gaji karyawan & absensi',
      '1 toko marketplace & laporan laba',
      'Export, branding & tipe bisnis',
      'Coba gratis 30 hari',
    ],
    isVisible: true,
    isFeatured: true,
    sortOrder: 2,
  },
  BUSINESS: {
    plan: 'BUSINESS',
    displayName: 'Business',
    tagline: 'Multi workspace untuk beberapa usaha',
    badge: null,
    features: [
      'Semua fitur Pro',
      'Rekening & anggota unlimited',
      'Kantong alokasi unlimited',
      'Hingga 3 workspace',
      'Multi-toko marketplace & prioritas support',
    ],
    isVisible: true,
    isFeatured: false,
    sortOrder: 3,
  },
};

export const PRESENTATION_PLANS: PlanPresentationPlan[] = [
  'FREE',
  'BASIC',
  'PRO',
  'BUSINESS',
];

type PresentationClient = Pick<
  Prisma.TransactionClient,
  'planPresentation' | 'planEntitlementConfig'
>;

type StoredPresentation = {
  id: string;
  plan: string;
  displayName: string;
  tagline: string;
  badge: string | null;
  featuresJson: string;
  isVisible: boolean;
  isFeatured: boolean;
  sortOrder: number;
  updatedAt: Date;
};

export function parsePresentationFeatures(
  value: string | null | undefined,
  fallback: string[] = []
) {
  if (!value) return [...fallback];
  try {
    const parsed: unknown = JSON.parse(value);
    if (
      Array.isArray(parsed) &&
      parsed.length > 0 &&
      parsed.every((item) => typeof item === 'string' && item.trim())
    ) {
      return parsed.map((item) => item.trim());
    }
  } catch {
    // Invalid legacy content falls back to the safe built-in copy.
  }
  return [...fallback];
}

export function serializePlanPresentation(
  row: StoredPresentation,
  fallback = PLAN_PRESENTATION_DEFAULTS[row.plan as PlanPresentationPlan],
  features = parsePresentationFeatures(row.featuresJson, fallback?.features)
): PlanPresentationView {
  const plan = row.plan as PlanPresentationPlan;
  return {
    id: row.id,
    plan,
    displayName: row.displayName,
    tagline: row.tagline,
    badge: row.badge,
    features,
    isVisible: row.isVisible,
    isFeatured: row.isFeatured,
    sortOrder: row.sortOrder,
    updatedAt: row.updatedAt,
  };
}

export async function getPlanPresentations(
  client: PresentationClient = prisma
): Promise<PlanPresentationView[]> {
  const [rows, entitlements] = await Promise.all([
    client.planPresentation.findMany({
      where: { plan: { in: PRESENTATION_PLANS } },
    }),
    getPlanEntitlements(client),
  ]);
  const byPlan = new Map(rows.map((row) => [row.plan, row]));
  const featuresByPlan = new Map(
    entitlements.map((entitlement) => [
      entitlement.plan,
      describePlanEntitlements(entitlement.limits),
    ])
  );
  const hasStoredFeaturedPlan = rows.some((row) => row.isFeatured);

  return PRESENTATION_PLANS.map((plan) => {
    const row = byPlan.get(plan);
    const fallback = PLAN_PRESENTATION_DEFAULTS[plan];
    const features = featuresByPlan.get(plan) || [];
    return row
      ? serializePlanPresentation(row, fallback, features)
      : {
          ...fallback,
          id: null,
          updatedAt: null,
          features,
          isFeatured: hasStoredFeaturedPlan ? false : fallback.isFeatured,
        };
  }).sort(
    (a, b) =>
      a.sortOrder - b.sortOrder ||
      PRESENTATION_PLANS.indexOf(a.plan) - PRESENTATION_PLANS.indexOf(b.plan)
  );
}

export type ValidPlanPresentationInput = {
  displayName: string;
  tagline: string;
  badge: string | null;
  features: string[];
  isVisible: boolean;
  isFeatured: boolean;
  sortOrder: number;
};

export type PlanPresentationValidation =
  | { ok: true; value: ValidPlanPresentationInput }
  | { ok: false; error: string; code: string };

export function validatePlanPresentationInput(input: unknown): PlanPresentationValidation {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { ok: false, error: 'Data plan tidak valid', code: 'INVALID_BODY' };
  }
  const body = input as Record<string, unknown>;
  const displayName = typeof body.displayName === 'string' ? body.displayName.trim() : '';
  const tagline = typeof body.tagline === 'string' ? body.tagline.trim() : '';
  const badge = typeof body.badge === 'string' ? body.badge.trim() : '';
  const features = Array.isArray(body.features)
    ? body.features.map((item) => (typeof item === 'string' ? item.trim() : ''))
    : [];

  if (!displayName || displayName.length > 40) {
    return {
      ok: false,
      error: 'Nama plan wajib diisi dan maksimal 40 karakter',
      code: 'INVALID_DISPLAY_NAME',
    };
  }
  if (!tagline || tagline.length > 180) {
    return {
      ok: false,
      error: 'Deskripsi singkat wajib diisi dan maksimal 180 karakter',
      code: 'INVALID_TAGLINE',
    };
  }
  if (badge.length > 40) {
    return { ok: false, error: 'Badge maksimal 40 karakter', code: 'INVALID_BADGE' };
  }
  if (
    features.length < 1 ||
    features.length > 20 ||
    features.some((feature) => !feature || feature.length > 160)
  ) {
    return {
      ok: false,
      error: 'Isi 1–20 fitur; setiap fitur maksimal 160 karakter',
      code: 'INVALID_FEATURES',
    };
  }
  if (new Set(features.map((feature) => feature.toLocaleLowerCase('id-ID'))).size !== features.length) {
    return {
      ok: false,
      error: 'Daftar fitur tidak boleh berisi teks yang sama',
      code: 'DUPLICATE_FEATURES',
    };
  }
  if (typeof body.isVisible !== 'boolean' || typeof body.isFeatured !== 'boolean') {
    return {
      ok: false,
      error: 'Status tampil dan plan unggulan tidak valid',
      code: 'INVALID_VISIBILITY',
    };
  }
  if (body.isFeatured && !body.isVisible) {
    return {
      ok: false,
      error: 'Plan unggulan harus ditampilkan',
      code: 'FEATURED_PLAN_HIDDEN',
    };
  }
  const sortOrder = Number(body.sortOrder);
  if (!Number.isInteger(sortOrder) || sortOrder < 0 || sortOrder > 99) {
    return {
      ok: false,
      error: 'Urutan tampil harus berupa angka 1 sampai 100',
      code: 'INVALID_SORT_ORDER',
    };
  }

  return {
    ok: true,
    value: {
      displayName,
      tagline,
      badge: badge || null,
      features,
      isVisible: body.isVisible,
      isFeatured: body.isFeatured,
      sortOrder,
    },
  };
}
