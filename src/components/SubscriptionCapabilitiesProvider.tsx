'use client';

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
} from 'react';
import { useQuery } from '@tanstack/react-query';
import { useSession } from 'next-auth/react';
import { PLAN_LIMITS, normalizePlan } from '@/lib/subscription/plans';
import type {
  PlanLimits,
  SubscriptionFeature,
  SubscriptionPlan,
} from '@/lib/subscription/types';
import { fetchJson, financeQueryKeys } from '@/lib/web-query';

type CapabilitiesResponse = {
  effectivePlan: SubscriptionPlan;
  limits: PlanLimits;
  subscriptionStatus: string;
  currentPeriodEnd: string | null;
};

type SubscriptionCapabilitiesValue = {
  loading: boolean;
  effectivePlan: SubscriptionPlan;
  limits: PlanLimits;
  subscriptionStatus: string;
  currentPeriodEnd: string | null;
  features: PlanLimits['features'];
  canUse: (feature: SubscriptionFeature) => boolean;
  refresh: () => Promise<void>;
};

const SubscriptionCapabilitiesContext =
  createContext<SubscriptionCapabilitiesValue | null>(null);

export default function SubscriptionCapabilitiesProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const { data: session, status } = useSession();
  const sessionUser = session?.user as
    | {
        companyId?: string | null;
        effectivePlan?: string | null;
        subscriptionStatus?: string | null;
      }
    | undefined;
  const companyId = sessionUser?.companyId || null;
  const fallbackPlan = normalizePlan(sessionUser?.effectivePlan);
  const fallbackSubscriptionStatus = sessionUser?.subscriptionStatus || 'ACTIVE';
  const enabled = status === 'authenticated' && Boolean(companyId);
  const query = useQuery({
    queryKey: financeQueryKeys.capabilities(companyId || 'none'),
    queryFn: () =>
      fetchJson<CapabilitiesResponse>('/api/subscription/capabilities'),
    enabled,
  });
  const { data: queryData, isPending, refetch } = query;

  const refresh = useCallback(async () => {
    if (!enabled) return;
    await refetch();
  }, [enabled, refetch]);

  const effectivePlan = queryData?.effectivePlan || fallbackPlan;
  const limits = queryData?.limits || PLAN_LIMITS[effectivePlan];
  const subscriptionStatus = queryData?.subscriptionStatus || fallbackSubscriptionStatus;
  const currentPeriodEnd = queryData?.currentPeriodEnd || null;
  const loading = enabled ? isPending : false;
  const value = useMemo<SubscriptionCapabilitiesValue>(
    () => ({
      loading,
      effectivePlan,
      limits,
      subscriptionStatus,
      currentPeriodEnd,
      features: limits.features,
      canUse: (feature) => limits.features[feature],
      refresh,
    }),
    [currentPeriodEnd, effectivePlan, limits, loading, refresh, subscriptionStatus]
  );

  return (
    <SubscriptionCapabilitiesContext.Provider value={value}>
      {children}
    </SubscriptionCapabilitiesContext.Provider>
  );
}

export function useSubscriptionCapabilities() {
  const value = useContext(SubscriptionCapabilitiesContext);
  if (!value) {
    throw new Error(
      'useSubscriptionCapabilities must be used inside SubscriptionCapabilitiesProvider'
    );
  }
  return value;
}
