import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { ALL_PLANS, PLAN_LIMITS } from './plans';
import type {
  PlanLimits,
  SubscriptionFeature,
  SubscriptionPlan,
} from './types';

export const PLAN_LIMIT_KEYS = [
  'transactionsPerMonth',
  'maxAccounts',
  'maxMembers',
  'maxCustomCategories',
  'maxAllocationCategories',
  'maxMarketplaceConnections',
  'maxCompaniesOwned',
] as const;

export type PlanLimitKey = (typeof PLAN_LIMIT_KEYS)[number];

export const PLAN_FEATURE_KEYS: SubscriptionFeature[] = [
  'custom_dashboard_period',
  'export_reports',
  'business_account_type',
  'company_branding',
  'debts',
  'invoicing',
  'payroll',
  'whatsapp',
  'marketplace',
  'pocket_advances',
];

const ID_NUMBER = new Intl.NumberFormat('id-ID');

function formatCount(value: number | null, label: string) {
  return value === null
    ? `${label.charAt(0).toUpperCase()}${label.slice(1)} tanpa batas`
    : `${ID_NUMBER.format(value)} ${label}`;
}

function joinEnabledFeatureLabels(
  limits: PlanLimits,
  features: Array<{ key: SubscriptionFeature; label: string }>
) {
  return features
    .filter(({ key }) => limits.features[key])
    .map(({ label }) => label)
    .join(' · ');
}

/**
 * Builds the customer-facing feature list from the same limits used by server
 * authorization. This keeps landing and Billing copy aligned with real access.
 */
export function describePlanEntitlements(limits: PlanLimits): string[] {
  const descriptions = [
    limits.transactionsPerMonth === null
      ? 'Transaksi tanpa batas'
      : `${ID_NUMBER.format(limits.transactionsPerMonth)} transaksi/bulan`,
    limits.maxAccounts === null && limits.maxMembers === null
      ? 'Rekening & anggota tanpa batas'
      : `${formatCount(limits.maxAccounts, 'rekening')} · ${formatCount(
          limits.maxMembers,
          'anggota'
        )}`,
    limits.maxCustomCategories === null && limits.maxAllocationCategories === null
      ? 'Kategori custom & kantong alokasi tanpa batas'
      : `${formatCount(limits.maxCustomCategories, 'kategori custom')} · ${formatCount(
          limits.maxAllocationCategories,
          'kantong alokasi'
        )}`,
    limits.maxCompaniesOwned === null
      ? 'Workspace tanpa batas'
      : limits.maxCompaniesOwned === 1
        ? '1 workspace'
        : `Hingga ${ID_NUMBER.format(limits.maxCompaniesOwned)} workspace`,
  ];

  const reporting = joinEnabledFeatureLabels(limits, [
    { key: 'custom_dashboard_period', label: 'Periode dashboard custom' },
    { key: 'export_reports', label: 'Export laporan' },
  ]);
  const businessIdentity = joinEnabledFeatureLabels(limits, [
    { key: 'business_account_type', label: 'Tipe akun bisnis' },
    { key: 'company_branding', label: 'Logo & branding' },
  ]);
  const operations = joinEnabledFeatureLabels(limits, [
    { key: 'debts', label: 'Utang & piutang' },
    { key: 'invoicing', label: 'Invoice' },
    { key: 'payroll', label: 'Gaji karyawan & absensi' },
    { key: 'pocket_advances', label: 'Talangan Antar Kantong' },
  ]);

  if (reporting) descriptions.push(reporting);
  if (businessIdentity) descriptions.push(businessIdentity);
  if (operations) descriptions.push(operations);
  if (limits.features.whatsapp) descriptions.push('Chatbot WhatsApp');
  if (limits.features.marketplace) {
    descriptions.push(
      limits.maxMarketplaceConnections === null
        ? 'Marketplace · Toko tanpa batas'
        : `Marketplace · ${ID_NUMBER.format(
            limits.maxMarketplaceConnections
          )} toko`
    );
  }

  return descriptions;
}

export type PlanEntitlementView = {
  id: string | null;
  plan: SubscriptionPlan;
  limits: PlanLimits;
  updatedAt: Date | null;
};

type EntitlementClient = Pick<Prisma.TransactionClient, 'planEntitlementConfig'>;

type StoredEntitlement = {
  id: string;
  plan: string;
  transactionsPerMonth: number | null;
  maxAccounts: number | null;
  maxMembers: number | null;
  maxCustomCategories: number | null;
  maxAllocationCategories: number | null;
  maxMarketplaceConnections: number | null;
  maxCompaniesOwned: number | null;
  featureCustomDashboardPeriod: boolean;
  featureExportReports: boolean;
  featureBusinessAccountType: boolean;
  featureCompanyBranding: boolean;
  featureDebts: boolean;
  featureInvoicing: boolean;
  featurePayroll: boolean;
  featureWhatsapp: boolean;
  featureMarketplace: boolean;
  featurePocketAdvances: boolean;
  updatedAt: Date;
};

export function serializePlanEntitlement(row: StoredEntitlement): PlanEntitlementView {
  return {
    id: row.id,
    plan: row.plan as SubscriptionPlan,
    limits: {
      transactionsPerMonth: row.transactionsPerMonth,
      maxAccounts: row.maxAccounts,
      maxMembers: row.maxMembers,
      maxCustomCategories: row.maxCustomCategories,
      maxAllocationCategories: row.maxAllocationCategories,
      maxMarketplaceConnections: row.maxMarketplaceConnections,
      maxCompaniesOwned: row.maxCompaniesOwned,
      features: {
        custom_dashboard_period: row.featureCustomDashboardPeriod,
        export_reports: row.featureExportReports,
        business_account_type: row.featureBusinessAccountType,
        company_branding: row.featureCompanyBranding,
        debts: row.featureDebts,
        invoicing: row.featureInvoicing,
        payroll: row.featurePayroll,
        whatsapp: row.featureWhatsapp,
        marketplace: row.featureMarketplace,
        pocket_advances: row.featurePocketAdvances,
      },
    },
    updatedAt: row.updatedAt,
  };
}

function fallbackEntitlement(plan: SubscriptionPlan): PlanEntitlementView {
  const defaults = PLAN_LIMITS[plan];
  return {
    id: null,
    plan,
    limits: {
      ...defaults,
      features: { ...defaults.features },
    },
    updatedAt: null,
  };
}

export async function getPlanEntitlement(
  plan: SubscriptionPlan,
  client: EntitlementClient = prisma
): Promise<PlanEntitlementView> {
  const row = await client.planEntitlementConfig.findUnique({ where: { plan } });
  return row ? serializePlanEntitlement(row) : fallbackEntitlement(plan);
}

export async function getPlanEntitlements(
  client: EntitlementClient = prisma
): Promise<PlanEntitlementView[]> {
  const rows = await client.planEntitlementConfig.findMany({
    where: { plan: { in: ALL_PLANS } },
  });
  const byPlan = new Map(rows.map((row) => [row.plan, row]));
  return ALL_PLANS.map((plan) => {
    const row = byPlan.get(plan);
    return row ? serializePlanEntitlement(row) : fallbackEntitlement(plan);
  });
}

export async function getConfiguredPlanLimits(
  plan: SubscriptionPlan,
  client: EntitlementClient = prisma
): Promise<PlanLimits> {
  return (await getPlanEntitlement(plan, client)).limits;
}

export async function canUseConfiguredFeature(
  plan: SubscriptionPlan,
  feature: SubscriptionFeature,
  client: EntitlementClient = prisma
) {
  return (await getConfiguredPlanLimits(plan, client)).features[feature];
}

export async function isWithinConfiguredLimit(
  plan: SubscriptionPlan,
  resource: PlanLimitKey,
  currentCount: number,
  client: EntitlementClient = prisma
) {
  const limit = (await getConfiguredPlanLimits(plan, client))[resource];
  return limit === null || currentCount < limit;
}

export async function findUpgradePlanForFeature(
  plan: SubscriptionPlan,
  feature: SubscriptionFeature,
  client: EntitlementClient = prisma
): Promise<SubscriptionPlan> {
  const entitlements = await getPlanEntitlements(client);
  const currentIndex = ALL_PLANS.indexOf(plan);
  return (
    entitlements
      .slice(currentIndex + 1)
      .find((entitlement) => entitlement.limits.features[feature])?.plan ||
    ALL_PLANS[Math.min(currentIndex + 1, ALL_PLANS.length - 1)]
  );
}

export async function findUpgradePlanForLimit(
  plan: SubscriptionPlan,
  resource: PlanLimitKey,
  currentCount: number,
  client: EntitlementClient = prisma
): Promise<SubscriptionPlan> {
  const entitlements = await getPlanEntitlements(client);
  const currentIndex = ALL_PLANS.indexOf(plan);
  return (
    entitlements.slice(currentIndex + 1).find((entitlement) => {
      const limit = entitlement.limits[resource];
      return limit === null || limit > currentCount;
    })?.plan || ALL_PLANS[Math.min(currentIndex + 1, ALL_PLANS.length - 1)]
  );
}

export function planLimitsToDatabaseData(limits: PlanLimits) {
  return {
    transactionsPerMonth: limits.transactionsPerMonth,
    maxAccounts: limits.maxAccounts,
    maxMembers: limits.maxMembers,
    maxCustomCategories: limits.maxCustomCategories,
    maxAllocationCategories: limits.maxAllocationCategories,
    maxMarketplaceConnections: limits.maxMarketplaceConnections,
    maxCompaniesOwned: limits.maxCompaniesOwned,
    featureCustomDashboardPeriod: limits.features.custom_dashboard_period,
    featureExportReports: limits.features.export_reports,
    featureBusinessAccountType: limits.features.business_account_type,
    featureCompanyBranding: limits.features.company_branding,
    featureDebts: limits.features.debts,
    featureInvoicing: limits.features.invoicing,
    featurePayroll: limits.features.payroll,
    featureWhatsapp: limits.features.whatsapp,
    featureMarketplace: limits.features.marketplace,
    featurePocketAdvances: limits.features.pocket_advances,
  };
}

export type PlanEntitlementValidation =
  | { ok: true; value: PlanLimits }
  | { ok: false; error: string; code: string };

const MAX_CONFIGURED_LIMIT = 10_000_000;

export function validatePlanEntitlementInput(input: unknown): PlanEntitlementValidation {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { ok: false, error: 'Data batas plan tidak valid', code: 'INVALID_BODY' };
  }
  const body = input as Record<string, unknown>;
  const limitsInput =
    body.limits && typeof body.limits === 'object' && !Array.isArray(body.limits)
      ? (body.limits as Record<string, unknown>)
      : null;
  const featuresInput =
    body.features && typeof body.features === 'object' && !Array.isArray(body.features)
      ? (body.features as Record<string, unknown>)
      : null;
  if (!limitsInput || !featuresInput) {
    return {
      ok: false,
      error: 'Batas penggunaan dan akses fitur wajib diisi',
      code: 'MISSING_ENTITLEMENTS',
    };
  }

  const parsedLimits = {} as Record<PlanLimitKey, number | null>;
  for (const key of PLAN_LIMIT_KEYS) {
    const value = limitsInput[key];
    const minimum = key === 'maxMembers' || key === 'maxCompaniesOwned' ? 1 : 0;
    if (
      value !== null &&
      (!Number.isInteger(value) ||
        Number(value) < minimum ||
        Number(value) > MAX_CONFIGURED_LIMIT)
    ) {
      return {
        ok: false,
        error:
          key === 'maxMembers' || key === 'maxCompaniesOwned'
            ? 'Batas anggota dan workspace minimal 1, atau pilih tanpa batas'
            : 'Setiap batas harus berupa bilangan bulat positif, nol, atau tanpa batas',
        code: 'INVALID_PLAN_LIMIT',
      };
    }
    parsedLimits[key] = value === null ? null : Number(value);
  }

  const features = {} as Record<SubscriptionFeature, boolean>;
  for (const feature of PLAN_FEATURE_KEYS) {
    if (typeof featuresInput[feature] !== 'boolean') {
      return {
        ok: false,
        error: 'Semua status akses fitur wajib dipilih',
        code: 'INVALID_PLAN_FEATURES',
      };
    }
    features[feature] = featuresInput[feature] as boolean;
  }

  return {
    ok: true,
    value: {
      ...parsedLimits,
      features,
    },
  };
}
