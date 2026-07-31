import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getCachedCompanyView: vi.fn(),
  getActivePlanPrices: vi.fn(async () => ({ BASIC: { monthlyAmount: 29_000 } })),
  getPlanPresentations: vi.fn(async () => [{ plan: 'FREE' }]),
  invalidateGlobalPlanConfig: vi.fn(async () => undefined),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/cache/company-view-cache', () => ({
  getCachedCompanyView: mocks.getCachedCompanyView,
  invalidateGlobalPlanConfig: mocks.invalidateGlobalPlanConfig,
}));
vi.mock('@/lib/plan-pricing', () => ({
  getActivePlanPrices: mocks.getActivePlanPrices,
}));
vi.mock('@/lib/plan-presentation', () => ({
  getPlanPresentations: mocks.getPlanPresentations,
}));

import {
  getCachedLandingPlanData,
  invalidatePlanConfigurationCaches,
} from './plan-cache';

describe('plan cache invalidation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getCachedCompanyView.mockImplementation(
      async (_options: unknown, loader: () => Promise<unknown>) => loader()
    );
  });

  it('loads landing plan data through the shared five-minute cache', async () => {
    await expect(getCachedLandingPlanData()).resolves.toEqual({
      activePrices: { BASIC: { monthlyAmount: 29_000 } },
      planPresentations: [{ plan: 'FREE' }],
    });

    expect(mocks.getCachedCompanyView).toHaveBeenCalledWith(
      {
        companyId: 'global',
        resource: 'landing-page',
        dependencies: ['global-plan-config'],
        ttlSeconds: 300,
      },
      expect.any(Function)
    );
  });

  it('invalidates global plan data', async () => {
    await invalidatePlanConfigurationCaches();

    expect(mocks.invalidateGlobalPlanConfig).toHaveBeenCalledOnce();
  });
});
