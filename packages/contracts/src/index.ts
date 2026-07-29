/** Shared, framework-independent API contracts for AturCuan web and mobile clients. */

export type ApiErrorCode =
  | 'FEATURE_LOCKED'
  | 'TRANSACTION_LIMIT'
  | 'ACCOUNT_LIMIT'
  | 'MEMBER_LIMIT'
  | 'IDEMPOTENCY_REPLAY'
  | 'DEVICE_SESSION_REVOKED';

export type ApiError = {
  error: string;
  code?: ApiErrorCode | string;
  upgradePlan?: 'BASIC' | 'PRO' | 'BUSINESS';
};

export type WorkspaceSummary = {
  id: string;
  name: string;
  logo?: string | null;
  accountType?: string | null;
  role?: 'OWNER' | 'ADMIN' | 'STAFF' | 'VIEWER' | null;
};

export type MobileUser = {
  id: string;
  email: string;
  name: string;
  image?: string | null;
  companyId?: string | null;
  companyName?: string | null;
  companyLogo?: string | null;
  accountType?: string | null;
  role?: 'OWNER' | 'ADMIN' | 'STAFF' | 'VIEWER' | null;
  isSuperAdmin?: boolean;
  twoFactorEnabled: boolean;
  twoFactorVerified: boolean;
  needsOnboarding: boolean;
};

export type MobileTokens = {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  deviceSessionId: string;
  user: MobileUser;
};

export type MobileTwoFactorChallenge = {
  requiresTwoFactor: true;
  challenge: string;
  message: string;
  emailSent: boolean;
};

export type IdempotentMutationHeaders = {
  'Idempotency-Key': string;
  'X-AturCuan-Idempotency-Scope': string;
  'X-AturCuan-Request-Hash': string;
};

export type BillingStore = 'APPLE_APP_STORE' | 'GOOGLE_PLAY';
export type BillingPlan = 'BASIC' | 'PRO' | 'BUSINESS';
