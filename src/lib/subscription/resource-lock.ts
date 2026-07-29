import { prisma } from '@/lib/prisma';
import { DEFAULT_CATEGORY_NAMES } from '@/lib/bootstrap-company';
import type { SubscriptionPlan } from './types';
import {
  findUpgradePlanForLimit,
  getConfiguredPlanLimits,
} from './plan-entitlements';
import { getEffectivePlanForCompany } from './service';
import type { SubscriptionViolation } from './enforce';

export type LockableResource = 'accounts' | 'members' | 'custom_categories' | 'allocation_categories';

/**
 * Active (writable) slots = N oldest items.
 * Models without createdAt use id ASC (cuid is roughly chronological).
 */
export async function getActiveResourceIds(
  companyId: string,
  resource: LockableResource,
  limit: number | null
): Promise<Set<string>> {
  if (limit == null) {
    return new Set(); // empty set means "all writable" — callers check limit == null first
  }

  if (resource === 'accounts') {
    const rows = await prisma.account.findMany({
      where: { companyId },
      orderBy: { id: 'asc' },
      take: limit,
      select: { id: true },
    });
    return new Set(rows.map((r) => r.id));
  }

  if (resource === 'members') {
    const rows = await prisma.member.findMany({
      where: { companyId },
      orderBy: { id: 'asc' },
      take: limit,
      select: { id: true },
    });
    return new Set(rows.map((r) => r.id));
  }

  if (resource === 'custom_categories') {
    const categories = await prisma.category.findMany({
      where: { companyId },
      orderBy: { id: 'asc' },
      select: { id: true, name: true },
    });
    const custom = categories.filter((c) => !DEFAULT_CATEGORY_NAMES.has(c.name));
    return new Set(custom.slice(0, limit).map((c) => c.id));
  }

  // allocation_categories
  const rows = await prisma.allocationCategory.findMany({
    where: { companyId, kind: { not: 'UNALLOCATED' } },
    orderBy: { id: 'asc' },
    take: limit,
    select: { id: true },
  });
  return new Set(rows.map((r) => r.id));
}

export async function getAccountLockState(companyId: string) {
  const plan = await getEffectivePlanForCompany(companyId);
  const limit = (await getConfiguredPlanLimits(plan)).maxAccounts;
  const accounts = await prisma.account.findMany({
    where: { companyId },
    orderBy: { id: 'asc' },
    select: { id: true },
  });

  if (limit == null) {
    return {
      plan,
      limit,
      activeIds: new Set(accounts.map((a) => a.id)),
      lockedIds: new Set<string>(),
      overLimit: false,
    };
  }

  const activeIds = new Set(accounts.slice(0, limit).map((a) => a.id));
  const lockedIds = new Set(accounts.slice(limit).map((a) => a.id));
  return {
    plan,
    limit,
    activeIds,
    lockedIds,
    overLimit: lockedIds.size > 0,
  };
}

export function resourceLockedViolation(
  resourceLabel: string,
  upgradePlan: SubscriptionPlan = 'BASIC'
): SubscriptionViolation {
  return {
    code: 'RESOURCE_LOCKED',
    message: `${resourceLabel} terkunci karena melebihi limit plan. Upgrade atau hapus resource lain agar slot aktif tersedia.`,
    upgradePlan,
  };
}

export async function requireAccountWritable(
  companyId: string,
  accountId: string
): Promise<SubscriptionViolation | null> {
  const { plan, limit, activeIds, lockedIds } = await getAccountLockState(companyId);
  if (limit == null) return null;
  if (lockedIds.size === 0) return null;
  if (activeIds.has(accountId)) return null;
  return resourceLockedViolation(
    'Rekening ini',
    await findUpgradePlanForLimit(plan, 'maxAccounts', activeIds.size)
  );
}

export async function requireAccountsWritable(
  companyId: string,
  accountIds: string[]
): Promise<SubscriptionViolation | null> {
  for (const id of accountIds) {
    const v = await requireAccountWritable(companyId, id);
    if (v) return v;
  }
  return null;
}

export async function withAccountLockFlags<T extends { id: string }>(
  companyId: string,
  accounts: T[]
): Promise<(T & { lockedByPlanLimit: boolean })[]> {
  const { lockedIds } = await getAccountLockState(companyId);
  return accounts.map((a) => ({
    ...a,
    lockedByPlanLimit: lockedIds.has(a.id),
  }));
}

export async function requireCategoryWritable(
  companyId: string,
  categoryId: string
): Promise<SubscriptionViolation | null> {
  const plan = await getEffectivePlanForCompany(companyId);
  const limit = (await getConfiguredPlanLimits(plan)).maxCustomCategories;
  if (limit == null) return null;

  const category = await prisma.category.findFirst({
    where: { id: categoryId, companyId },
    select: { id: true, name: true },
  });
  if (!category) return null;
  if (DEFAULT_CATEGORY_NAMES.has(category.name)) return null;

  const activeIds = await getActiveResourceIds(companyId, 'custom_categories', limit);
  if (activeIds.has(categoryId)) return null;
  return resourceLockedViolation(
    'Kategori custom ini',
    await findUpgradePlanForLimit(plan, 'maxCustomCategories', activeIds.size)
  );
}

export async function requireAllocationWritable(
  companyId: string,
  allocationCategoryId: string
): Promise<SubscriptionViolation | null> {
  const plan = await getEffectivePlanForCompany(companyId);
  const limit = (await getConfiguredPlanLimits(plan)).maxAllocationCategories;
  if (limit == null) return null;

  const activeIds = await getActiveResourceIds(companyId, 'allocation_categories', limit);
  if (activeIds.has(allocationCategoryId)) return null;
  return resourceLockedViolation(
    'Kantong alokasi ini',
    await findUpgradePlanForLimit(
      plan,
      'maxAllocationCategories',
      activeIds.size
    )
  );
}

export function nextUpgradePlan(plan: SubscriptionPlan): SubscriptionPlan {
  if (plan === 'FREE') return 'BASIC';
  if (plan === 'BASIC') return 'PRO';
  return 'BUSINESS';
}

export function upgradePlanForFeature(
  feature:
    | 'custom_dashboard_period'
    | 'export_reports'
    | 'business_account_type'
    | 'company_branding'
    | 'debts'
    | 'invoicing'
    | 'payroll'
    | 'whatsapp'
    | 'marketplace'
): SubscriptionPlan {
  if (feature === 'custom_dashboard_period' || feature === 'export_reports') return 'BASIC';
  return 'PRO';
}
