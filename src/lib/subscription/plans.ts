import type { PlanLimits, SubscriptionFeature, SubscriptionPlan } from './types';

export const PLAN_LABELS: Record<SubscriptionPlan, string> = {
  FREE: 'Free',
  BASIC: 'Starter',
  PRO: 'Pro',
  BUSINESS: 'Business',
};

export const ALL_PLANS: SubscriptionPlan[] = ['FREE', 'BASIC', 'PRO', 'BUSINESS'];

export const PLAN_LIMITS: Record<SubscriptionPlan, PlanLimits> = {
  FREE: {
    transactionsPerMonth: 100,
    maxAccounts: 2,
    maxMembers: 1,
    maxCustomCategories: 4,
    maxAllocationCategories: 3,
    maxMarketplaceConnections: 0,
    maxCompaniesOwned: 1,
    features: {
      custom_dashboard_period: false,
      export_reports: false,
      business_account_type: false,
      company_branding: false,
      debts: false,
      invoicing: false,
      payroll: false,
      whatsapp: false,
      marketplace: false,
      pocket_advances: false,
    },
  },
  BASIC: {
    transactionsPerMonth: 500,
    maxAccounts: 5,
    maxMembers: 1,
    maxCustomCategories: 10,
    maxAllocationCategories: 4,
    maxMarketplaceConnections: 0,
    maxCompaniesOwned: 1,
    features: {
      custom_dashboard_period: true,
      export_reports: true,
      business_account_type: false,
      company_branding: false,
      debts: false,
      invoicing: false,
      payroll: false,
      whatsapp: false,
      marketplace: false,
      pocket_advances: false,
    },
  },
  PRO: {
    transactionsPerMonth: null,
    maxAccounts: 10,
    maxMembers: 3,
    maxCustomCategories: null,
    maxAllocationCategories: 5,
    maxMarketplaceConnections: 1,
    maxCompaniesOwned: 1,
    features: {
      custom_dashboard_period: true,
      export_reports: true,
      business_account_type: true,
      company_branding: true,
      debts: true,
      invoicing: true,
      payroll: true,
      whatsapp: true,
      marketplace: true,
      pocket_advances: true,
    },
  },
  BUSINESS: {
    transactionsPerMonth: null,
    maxAccounts: null,
    maxMembers: null,
    maxCustomCategories: null,
    maxAllocationCategories: null,
    maxMarketplaceConnections: null,
    maxCompaniesOwned: 3,
    features: {
      custom_dashboard_period: true,
      export_reports: true,
      business_account_type: true,
      company_branding: true,
      debts: true,
      invoicing: true,
      payroll: true,
      whatsapp: true,
      marketplace: true,
      pocket_advances: true,
    },
  },
};

export function normalizePlan(plan: string | null | undefined): SubscriptionPlan {
  if (plan === 'BASIC' || plan === 'PRO' || plan === 'BUSINESS') return plan;
  return 'FREE';
}

export function getPlanLimits(plan: SubscriptionPlan): PlanLimits {
  return PLAN_LIMITS[plan];
}

export function canUseFeature(plan: SubscriptionPlan, feature: SubscriptionFeature): boolean {
  return PLAN_LIMITS[plan].features[feature];
}

/** True if plan is at least the minimum required tier. */
export function planAtLeast(plan: SubscriptionPlan, minimum: SubscriptionPlan): boolean {
  const rank: Record<SubscriptionPlan, number> = {
    FREE: 0,
    BASIC: 1,
    PRO: 2,
    BUSINESS: 3,
  };
  return rank[plan] >= rank[minimum];
}

export function isWithinLimit(
  plan: SubscriptionPlan,
  resource: keyof Pick<
    PlanLimits,
    | 'transactionsPerMonth'
    | 'maxAccounts'
    | 'maxMembers'
    | 'maxCustomCategories'
    | 'maxAllocationCategories'
    | 'maxMarketplaceConnections'
    | 'maxCompaniesOwned'
  >,
  currentCount: number
): boolean {
  const limit = PLAN_LIMITS[plan][resource];
  if (limit === null) return true;
  return currentCount < limit;
}
