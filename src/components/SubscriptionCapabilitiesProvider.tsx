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
};

type SubscriptionCapabilitiesValue = {
  loading: boolean;
  effectivePlan: SubscriptionPlan;
  limits: PlanLimits;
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
    | { companyId?: string | null; effectivePlan?: string | null }
    | undefined;
  const companyId = sessionUser?.companyId || null;
  const fallbackPlan = normalizePlan(sessionUser?.effectivePlan);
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
  const loading = enabled ? isPending : false;
  const value = useMemo<SubscriptionCapabilitiesValue>(
    () => ({
      loading,
      effectivePlan,
      limits,
      features: limits.features,
      canUse: (feature) => limits.features[feature],
      refresh,
    }),
    [effectivePlan, limits, loading, refresh]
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
