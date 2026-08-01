import { redirect } from 'next/navigation';

export default async function ExpensesPage({
  searchParams,
}: {
  searchParams: Promise<{ tour?: string | string[] }>;
}) {
  const params = await searchParams;
  const next = new URLSearchParams({ type: 'expense' });
  if (typeof params.tour === 'string') next.set('tour', params.tour);
  redirect(`/transactions?${next.toString()}`);
}
