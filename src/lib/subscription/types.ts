export type SubscriptionPlan = 'FREE' | 'BASIC' | 'PRO' | 'BUSINESS';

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
  | 'invoicing'
  | 'payroll'
  | 'whatsapp'
  | 'marketplace'
  | 'pocket_advances';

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
  maxMarketplaceConnections: number | null;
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

export type BillingInterval = 'monthly' | 'yearly';

export const PLAN_PRICES_IDR: Record<Exclude<SubscriptionPlan, 'FREE'>, number> = {
  BASIC: 29_000,
  PRO: 79_000,
  BUSINESS: 199_000,
};

/** Yearly = 10× monthly (hemat 2 bulan). */
export const PLAN_PRICES_YEARLY_IDR: Record<Exclude<SubscriptionPlan, 'FREE'>, number> = {
  BASIC: PLAN_PRICES_IDR.BASIC * 10,
  PRO: PLAN_PRICES_IDR.PRO * 10,
  BUSINESS: PLAN_PRICES_IDR.BUSINESS * 10,
};

export function planPriceIdr(
  plan: Exclude<SubscriptionPlan, 'FREE'>,
  interval: BillingInterval = 'monthly'
) {
  return interval === 'yearly' ? PLAN_PRICES_YEARLY_IDR[plan] : PLAN_PRICES_IDR[plan];
}

/** Paid plans that can be checked out via Midtrans. */
export const PAID_PLANS: Exclude<SubscriptionPlan, 'FREE'>[] = ['BASIC', 'PRO', 'BUSINESS'];
