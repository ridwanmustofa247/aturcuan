import { redirect } from 'next/navigation';

export default async function IncomePage({
  searchParams,
}: {
  searchParams: Promise<{ tour?: string | string[] }>;
}) {
  const params = await searchParams;
  const next = new URLSearchParams({ type: 'income' });
  if (typeof params.tour === 'string') next.set('tour', params.tour);
  redirect(`/transactions?${next.toString()}`);
}
