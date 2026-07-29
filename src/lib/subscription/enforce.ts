import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { DEFAULT_CATEGORY_NAMES } from '@/lib/bootstrap-company';
import type { SubscriptionFeature, SubscriptionPlan } from './types';
import { canUseFeature, isWithinLimit, PLAN_LIMITS } from './plans';
import {
  countMonthlyTransactions,
  countOwnedCompanies,
  getCompanySubscription,
  getEffectivePlanForCompany,
} from './service';
import { resolveEffectivePlan } from './trial';
import { nextUpgradePlan, upgradePlanForFeature } from './resource-lock';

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
  if (!canUseFeature(plan, feature)) {
    const messages: Record<SubscriptionFeature, string> = {
      custom_dashboard_period: 'Periode custom dashboard hanya tersedia di paket Starter ke atas.',
      export_reports: 'Export laporan hanya tersedia di paket Starter ke atas.',
      business_account_type: 'Tipe akun bisnis hanya tersedia di plan Pro ke atas.',
      company_branding: 'Logo perusahaan hanya tersedia di plan Pro ke atas.',
      debts: 'Utang & piutang hanya tersedia di plan Pro dan Business.',
      invoicing: 'Invoice, pelanggan, dan produk hanya tersedia di plan Pro dan Business.',
      payroll: 'Gaji karyawan hanya tersedia di plan Pro dan Business.',
      whatsapp: 'Chatbot WhatsApp hanya tersedia di plan Pro dan Business.',
      marketplace: 'Marketplace hanya tersedia di plan Pro dan Business.',
    };
    return {
      code: 'FEATURE_LOCKED',
      message: messages[feature],
      upgradePlan: upgradePlanForFeature(feature),
    };
  }
  return null;
}

export async function requireTransactionQuota(companyId: string): Promise<SubscriptionViolation | null> {
  const plan = await getEffectivePlanForCompany(companyId);
  const count = await countMonthlyTransactions(companyId);
  if (!isWithinLimit(plan, 'transactionsPerMonth', count)) {
    const upgrade = nextUpgradePlan(plan);
    const hint =
      upgrade === 'BASIC'
        ? 'Upgrade ke Starter untuk 500 transaksi/bulan.'
        : upgrade === 'PRO'
          ? 'Upgrade ke Pro untuk transaksi unlimited.'
          : 'Upgrade ke Business untuk kuota lebih besar.';
    return {
      code: 'TRANSACTION_LIMIT',
      message: `Kuota transaksi bulan ini (${count}) sudah penuh. ${hint}`,
      upgradePlan: upgrade,
    };
  }
  return null;
}

export async function requireAccountLimit(companyId: string): Promise<SubscriptionViolation | null> {
  const plan = await getEffectivePlanForCompany(companyId);
  const count = await prisma.account.count({ where: { companyId } });
  if (!isWithinLimit(plan, 'maxAccounts', count)) {
    return {
      code: 'ACCOUNT_LIMIT',
      message: `Batas rekening untuk plan ${plan} sudah tercapai. Upgrade untuk menambah rekening.`,
      upgradePlan: nextUpgradePlan(plan),
    };
  }
  return null;
}

export async function requireMemberLimit(companyId: string): Promise<SubscriptionViolation | null> {
  const plan = await getEffectivePlanForCompany(companyId);
  const count = await prisma.member.count({ where: { companyId } });
  if (!isWithinLimit(plan, 'maxMembers', count)) {
    return {
      code: 'MEMBER_LIMIT',
      message: `Batas anggota tim untuk plan ${plan} sudah tercapai. Upgrade untuk mengundang lebih banyak anggota.`,
      upgradePlan: nextUpgradePlan(plan),
    };
  }
  return null;
}

export async function requireCategoryLimit(companyId: string): Promise<SubscriptionViolation | null> {
  const plan = await getEffectivePlanForCompany(companyId);
  const count = await countCustomCategories(companyId);
  if (!isWithinLimit(plan, 'maxCustomCategories', count)) {
    return {
      code: 'CATEGORY_LIMIT',
      message: `Batas kategori custom untuk plan ${plan} sudah tercapai. Upgrade untuk menambah kategori.`,
      upgradePlan: nextUpgradePlan(plan),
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
  if (!isWithinLimit(plan, 'maxAllocationCategories', count)) {
    return {
      code: 'ALLOCATION_LIMIT',
      message: `Batas kantong alokasi untuk plan ${plan} sudah tercapai. Upgrade untuk menambah kantong.`,
      upgradePlan: nextUpgradePlan(plan),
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

  if (!isWithinLimit(plan, 'maxMarketplaceConnections', count)) {
    return {
      code: 'MARKETPLACE_CONNECTION_LIMIT',
      message:
        plan === 'PRO'
          ? 'Paket Pro mendukung 1 toko marketplace. Upgrade ke Business untuk menghubungkan lebih banyak toko.'
          : 'Batas toko marketplace untuk paket Anda sudah tercapai.',
      upgradePlan: 'BUSINESS',
    };
  }

  return null;
}

export async function getCompanyOwnershipQuota(userId: string) {
  const owned = await countOwnedCompanies(userId);
  const memberships = await prisma.member.findMany({
    where: { userId, role: 'OWNER' },
    include: { company: { include: { subscription: true } } },
  });

  let maxOwned = 1;
  let canUseBusinessAccountType = false;
  for (const m of memberships) {
    const sub = m.company.subscription;
    if (!sub) continue;
    const plan = resolveEffectivePlan(sub);
    if (plan === 'BUSINESS') {
      maxOwned = Math.max(maxOwned, 3);
    }
    if (canUseFeature(plan, 'business_account_type')) {
      canUseBusinessAccountType = true;
    }
  }

  return {
    ownedCount: owned,
    maxOwned,
    canCreate: owned < maxOwned,
    canUseBusinessAccountType,
  };
}

export async function requireCompanyOwnershipLimit(userId: string): Promise<SubscriptionViolation | null> {
  const quota = await getCompanyOwnershipQuota(userId);

  if (!quota.canCreate) {
    if (quota.maxOwned >= 3) {
      return {
        code: 'COMPANY_LIMIT_CONTACT_ADMIN',
        message:
          'Batas 3 workspace paket Business sudah tercapai. Hubungi admin AturCuan untuk menambah workspace.',
        upgradePlan: 'BUSINESS',
      };
    }
    return {
      code: 'COMPANY_LIMIT',
      message:
        'Multi-workspace hanya tersedia di paket Business (hingga 3 workspace). Upgrade untuk menambah workspace.',
      upgradePlan: 'BUSINESS',
    };
  }
  return null;
}

export async function getSubscriptionUsage(companyId: string) {
  const sub = await getCompanySubscription(companyId);
  const effectivePlan = resolveEffectivePlan(sub);
  const planLimits = PLAN_LIMITS[effectivePlan];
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
