import 'server-only';

import {
  getCachedCompanyView,
  invalidateGlobalPlanConfig,
} from '@/lib/cache/company-view-cache';
import { getActivePlanPrices } from '@/lib/plan-pricing';
import { getPlanPresentations } from '@/lib/plan-presentation';

export async function getCachedLandingPlanData() {
  return getCachedCompanyView(
    {
      companyId: 'global',
      resource: 'landing-page',
      dependencies: ['global-plan-config'],
      ttlSeconds: 300,
    },
    async () => {
      const [activePrices, planPresentations] = await Promise.all([
        getActivePlanPrices(),
        getPlanPresentations(),
      ]);
      return { activePrices, planPresentations };
    }
  );
}

export async function invalidatePlanConfigurationCaches() {
  await invalidateGlobalPlanConfig();
}
