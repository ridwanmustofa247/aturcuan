import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { DEFAULT_CATEGORY_NAMES } from '@/lib/bootstrap-company';
import type { SubscriptionFeature, SubscriptionPlan } from './types';
import {
  canUseConfiguredFeature,
  findUpgradePlanForFeature,
  findUpgradePlanForLimit,
  getConfiguredPlanLimits,
  getPlanEntitlements,
  isWithinConfiguredLimit,
} from './plan-entitlements';
import {
  countMonthlyTransactions,
  countOwnedCompanies,
  getCompanySubscription,
  getEffectivePlanForCompany,
} from './service';
import { resolveEffectivePlan } from './trial';

export type SubscriptionViolation = {
  code: string;
  message: string;
  upgradePlan?: SubscriptionPlan;
};

export function subscriptionError(violation: SubscriptionViolation, status = 403) {
  return NextResponse.json(
    {
      error: violation.message,
      code: violation.code,
      upgradePlan: violation.upgradePlan ?? 'BASIC',
    },
    { status }
  );
}

export async function countCustomCategories(companyId: string) {
  const categories = await prisma.category.findMany({
    where: { companyId },
    select: { name: true },
  });
  return categories.filter((c) => !DEFAULT_CATEGORY_NAMES.has(c.name)).length;
}

export async function requireFeature(
  companyId: string,
  feature: SubscriptionFeature
): Promise<SubscriptionViolation | null> {
  const plan = await getEffectivePlanForCompany(companyId);
  if (!(await canUseConfiguredFeature(plan, feature))) {
    const messages: Record<SubscriptionFeature, string> = {
      custom_dashboard_period: 'Periode custom dashboard belum aktif pada plan ini.',
      export_reports: 'Export laporan belum aktif pada plan ini.',
      business_account_type: 'Tipe akun bisnis belum aktif pada plan ini.',
      company_branding: 'Logo perusahaan belum aktif pada plan ini.',
      debts: 'Utang & piutang belum aktif pada plan ini.',
      invoicing: 'Invoice, pelanggan, dan produk belum aktif pada plan ini.',
      payroll: 'Gaji karyawan belum aktif pada plan ini.',
      whatsapp: 'Chatbot WhatsApp belum aktif pada plan ini.',
      marketplace: 'Marketplace belum aktif pada plan ini.',
      pocket_advances: 'Talangan Antar Kantong tersedia di paket Pro dan Business.',
    };
    return {
      code: 'FEATURE_LOCKED',
      message: messages[feature],
      upgradePlan: await findUpgradePlanForFeature(plan, feature),
    };
  }
  return null;
}

export async function requireTransactionQuota(companyId: string): Promise<SubscriptionViolation | null> {
  const plan = await getEffectivePlanForCompany(companyId);
  const count = await countMonthlyTransactions(companyId);
  if (!(await isWithinConfiguredLimit(plan, 'transactionsPerMonth', count))) {
    const upgrade = await findUpgradePlanForLimit(
      plan,
      'transactionsPerMonth',
      count
    );
    return {
      code: 'TRANSACTION_LIMIT',
      message: `Kuota transaksi bulan ini (${count}) sudah penuh. Upgrade plan untuk mendapat kuota lebih besar.`,
      upgradePlan: upgrade,
    };
  }
  return null;
}

export async function requireAccountLimit(companyId: string): Promise<SubscriptionViolation | null> {
  const plan = await getEffectivePlanForCompany(companyId);
  const count = await prisma.account.count({ where: { companyId } });
  if (!(await isWithinConfiguredLimit(plan, 'maxAccounts', count))) {
    return {
      code: 'ACCOUNT_LIMIT',
      message: `Batas rekening untuk plan ${plan} sudah tercapai. Upgrade untuk menambah rekening.`,
      upgradePlan: await findUpgradePlanForLimit(plan, 'maxAccounts', count),
    };
  }
  return null;
}

export async function requireMemberLimit(companyId: string): Promise<SubscriptionViolation | null> {
  const plan = await getEffectivePlanForCompany(companyId);
  const count = await prisma.member.count({ where: { companyId } });
  if (!(await isWithinConfiguredLimit(plan, 'maxMembers', count))) {
    return {
      code: 'MEMBER_LIMIT',
      message: `Batas anggota tim untuk plan ${plan} sudah tercapai. Upgrade untuk mengundang lebih banyak anggota.`,
      upgradePlan: await findUpgradePlanForLimit(plan, 'maxMembers', count),
    };
  }
  return null;
}

export async function requireCategoryLimit(companyId: string): Promise<SubscriptionViolation | null> {
  const plan = await getEffectivePlanForCompany(companyId);
  const count = await countCustomCategories(companyId);
  if (!(await isWithinConfiguredLimit(plan, 'maxCustomCategories', count))) {
    return {
      code: 'CATEGORY_LIMIT',
      message: `Batas kategori custom untuk plan ${plan} sudah tercapai. Upgrade untuk menambah kategori.`,
      upgradePlan: await findUpgradePlanForLimit(
        plan,
        'maxCustomCategories',
        count
      ),
    };
  }
  return null;
}

export async function requireAllocationCategoryLimit(
  companyId: string
): Promise<SubscriptionViolation | null> {
  const plan = await getEffectivePlanForCompany(companyId);
  const count = await prisma.allocationCategory.count({
    where: { companyId, kind: { not: 'UNALLOCATED' } },
  });
  if (!(await isWithinConfiguredLimit(plan, 'maxAllocationCategories', count))) {
    return {
      code: 'ALLOCATION_LIMIT',
      message: `Batas kantong alokasi untuk plan ${plan} sudah tercapai. Upgrade untuk menambah kantong.`,
      upgradePlan: await findUpgradePlanForLimit(
        plan,
        'maxAllocationCategories',
        count
      ),
    };
  }
  return null;
}

export async function requireMarketplaceConnectionLimit(
  companyId: string
): Promise<SubscriptionViolation | null> {
  const plan = await getEffectivePlanForCompany(companyId);
  const count = await prisma.marketplaceConnection.count({
    where: { companyId, status: { not: 'REVOKED' } },
  });
  const limits = await getConfiguredPlanLimits(plan);

  if (
    limits.maxMarketplaceConnections !== null &&
    count >= limits.maxMarketplaceConnections
  ) {
    return {
      code: 'MARKETPLACE_CONNECTION_LIMIT',
      message: `Batas toko marketplace (${limits.maxMarketplaceConnections}) untuk paket Anda sudah tercapai.`,
      upgradePlan: await findUpgradePlanForLimit(
        plan,
        'maxMarketplaceConnections',
        count
      ),
    };
  }

  return null;
}

export async function getCompanyOwnershipQuota(userId: string) {
  const owned = await countOwnedCompanies(userId);
  const [memberships, entitlements] = await Promise.all([
    prisma.member.findMany({
      where: { userId, role: 'OWNER' },
      include: { company: { include: { subscription: true } } },
    }),
    getPlanEntitlements(),
  ]);
  const entitlementByPlan = new Map(
    entitlements.map((entitlement) => [entitlement.plan, entitlement.limits])
  );
  const freeLimits = entitlementByPlan.get('FREE');

  let maxOwned: number | null = freeLimits
    ? freeLimits.maxCompaniesOwned
    : 1;
  let canUseBusinessAccountType =
    freeLimits?.features.business_account_type ?? false;
  for (const m of memberships) {
    const sub = m.company.subscription;
    const plan = sub ? resolveEffectivePlan(sub) : 'FREE';
    const limits = entitlementByPlan.get(plan);
    if (!limits) continue;
    if (limits.maxCompaniesOwned === null) {
      maxOwned = null;
    } else if (maxOwned !== null) {
      maxOwned = Math.max(maxOwned, limits.maxCompaniesOwned);
    }
    if (limits.features.business_account_type) {
      canUseBusinessAccountType = true;
    }
  }

  return {
    ownedCount: owned,
    maxOwned,
    canCreate: maxOwned === null || owned < maxOwned,
    canUseBusinessAccountType,
  };
}

export async function requireCompanyOwnershipLimit(userId: string): Promise<SubscriptionViolation | null> {
  const quota = await getCompanyOwnershipQuota(userId);

  if (!quota.canCreate) {
    return {
      code: 'COMPANY_LIMIT',
      message: `Batas ${quota.maxOwned ?? ''} workspace untuk paket Anda sudah tercapai. Upgrade plan atau hubungi admin AturCuan.`,
      upgradePlan: 'BUSINESS',
    };
  }
  return null;
}

export async function getSubscriptionUsage(companyId: string) {
  const sub = await getCompanySubscription(companyId);
  const effectivePlan = resolveEffectivePlan(sub);
  const planLimits = await getConfiguredPlanLimits(effectivePlan);
  const [transactionsThisMonth, accounts, members, customCategories, allocationCategories] =
    await Promise.all([
      countMonthlyTransactions(companyId),
      prisma.account.count({ where: { companyId } }),
      prisma.member.count({ where: { companyId } }),
      countCustomCategories(companyId),
      prisma.allocationCategory.count({
        where: { companyId, kind: { not: 'UNALLOCATED' } },
      }),
    ]);

  const overLimit = {
    accounts: planLimits.maxAccounts != null && accounts > planLimits.maxAccounts,
    members: planLimits.maxMembers != null && members > planLimits.maxMembers,
    customCategories:
      planLimits.maxCustomCategories != null && customCategories > planLimits.maxCustomCategories,
    allocationCategories:
      planLimits.maxAllocationCategories != null &&
      allocationCategories > planLimits.maxAllocationCategories,
  };

  return {
    subscription: sub,
    effectivePlan,
    planLimits,
    usage: {
      transactionsThisMonth,
      accounts,
      members,
      customCategories,
      allocationCategories,
    },
    overLimit,
    hasOverLimit: Object.values(overLimit).some(Boolean),
  };
}
