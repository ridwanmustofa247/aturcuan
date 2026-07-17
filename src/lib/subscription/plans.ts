import type { PlanLimits, SubscriptionFeature, SubscriptionPlan } from './types';

export const PLAN_LABELS: Record<SubscriptionPlan, string> = {
  FREE: 'Free',
  PRO: 'Pro',
  BUSINESS: 'Business',
};

export const PLAN_LIMITS: Record<SubscriptionPlan, PlanLimits> = {
  FREE: {
    transactionsPerMonth: 100,
    maxAccounts: 2,
    maxMembers: 1,
    maxCustomCategories: 4,
    maxAllocationCategories: 3,
    maxCompaniesOwned: 1,
    features: {
      custom_dashboard_period: false,
      export_reports: false,
      business_account_type: false,
      company_branding: false,
      debts: false,
      payroll: false,
    },
  },
  PRO: {
    transactionsPerMonth: null,
    maxAccounts: 10,
    maxMembers: 2,
    maxCustomCategories: null,
    maxAllocationCategories: 5,
    maxCompaniesOwned: 1,
    features: {
      custom_dashboard_period: true,
      export_reports: true,
      business_account_type: true,
      company_branding: true,
      debts: true,
      payroll: true,
    },
  },
  BUSINESS: {
    transactionsPerMonth: null,
    maxAccounts: null,
    maxMembers: null,
    maxCustomCategories: null,
    maxAllocationCategories: null,
    maxCompaniesOwned: 3,
    features: {
      custom_dashboard_period: true,
      export_reports: true,
      business_account_type: true,
      company_branding: true,
      debts: true,
      payroll: true,
    },
  },
};

export function normalizePlan(plan: string | null | undefined): SubscriptionPlan {
  if (plan === 'PRO' || plan === 'BUSINESS') return plan;
  return 'FREE';
}

export function getPlanLimits(plan: SubscriptionPlan): PlanLimits {
  return PLAN_LIMITS[plan];
}

export function canUseFeature(plan: SubscriptionPlan, feature: SubscriptionFeature): boolean {
  return PLAN_LIMITS[plan].features[feature];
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
    | 'maxCompaniesOwned'
  >,
  currentCount: number
): boolean {
  const limit = PLAN_LIMITS[plan][resource];
  if (limit === null) return true;
  return currentCount < limit;
}
