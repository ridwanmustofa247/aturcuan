import type { QueryClient } from '@tanstack/react-query';

export const financeQueryKeys = {
  all: ['finance'] as const,
  dashboard: (companyId: string, query: string) =>
    ['finance', companyId, 'dashboard', query] as const,
  reports: (companyId: string, period: string, type: string) =>
    ['finance', companyId, 'reports', period, type] as const,
  accounts: (companyId: string, insights: boolean) =>
    ['finance', companyId, 'accounts', { insights }] as const,
  budget: (companyId: string, period: string) =>
    ['finance', companyId, 'budget', period] as const,
  capabilities: (companyId: string) =>
    ['subscription', companyId, 'capabilities'] as const,
};

export async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { cache: 'no-store', ...init });
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    const error = new Error(body?.error || 'Permintaan gagal diproses');
    Object.assign(error, { status: response.status });
    throw error;
  }
  return body as T;
}

export async function invalidateFinanceQueries(queryClient: QueryClient) {
  await queryClient.invalidateQueries({ queryKey: financeQueryKeys.all });
}

export async function invalidateSubscriptionQueries(
  queryClient: QueryClient,
  companyId?: string | null
) {
  await queryClient.invalidateQueries({
    queryKey: companyId
      ? financeQueryKeys.capabilities(companyId)
      : ['subscription'],
  });
}

