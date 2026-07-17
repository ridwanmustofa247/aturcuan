export type SubscriptionPlan = 'FREE' | 'PRO' | 'BUSINESS';

export type SubscriptionStatus =
  | 'ACTIVE'
  | 'TRIALING'
  | 'PAST_DUE'
  | 'CANCELED'
  | 'EXPIRED';

export type SubscriptionFeature =
  | 'custom_dashboard_period'
  | 'export_reports'
  | 'business_account_type'
  | 'company_branding'
  | 'debts'
  | 'payroll';

export type SubscriptionResource =
  | 'transactions_monthly'
  | 'accounts'
  | 'members'
  | 'custom_categories'
  | 'allocation_categories'
  | 'companies_owned';

export type PlanLimits = {
  transactionsPerMonth: number | null;
  maxAccounts: number | null;
  maxMembers: number | null;
  maxCustomCategories: number | null;
  maxAllocationCategories: number | null;
  maxCompaniesOwned: number | null;
  features: Record<SubscriptionFeature, boolean>;
};

export type SubscriptionRecord = {
  id: string;
  companyId: string;
  plan: string;
  status: string;
  currentPeriodEnd: Date | null;
  trialEndsAt: Date | null;
  trialUsedAt: Date | null;
  provider: string | null;
  providerSubId: string | null;
};

export const PLAN_PRICES_IDR: Record<Exclude<SubscriptionPlan, 'FREE'>, number> = {
  PRO: 35_000,
  BUSINESS: 199_000,
};
