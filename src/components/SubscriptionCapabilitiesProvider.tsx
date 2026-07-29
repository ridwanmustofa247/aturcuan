'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { useSession } from 'next-auth/react';
import { PLAN_LIMITS, normalizePlan } from '@/lib/subscription/plans';
import type {
  PlanLimits,
  SubscriptionFeature,
  SubscriptionPlan,
} from '@/lib/subscription/types';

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
  const [data, setData] = useState<CapabilitiesResponse | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    if (status !== 'authenticated' || !companyId) {
      setData(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const response = await fetch('/api/subscription/capabilities', {
        cache: 'no-store',
      });
      if (!response.ok) return;
      setData(await response.json());
    } finally {
      setLoading(false);
    }
  }, [companyId, status]);

  useEffect(() => {
    const timer = window.setTimeout(() => void refresh(), 0);
    return () => window.clearTimeout(timer);
  }, [refresh]);

  const effectivePlan = data?.effectivePlan || fallbackPlan;
  const limits = data?.limits || PLAN_LIMITS[effectivePlan];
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
