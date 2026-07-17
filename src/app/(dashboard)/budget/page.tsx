'use client';

import { Suspense, useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';

function BudgetRedirectInner() {
  const router = useRouter();
  const searchParams = useSearchParams();

  useEffect(() => {
    const params = new URLSearchParams(searchParams.toString());
    params.set('tab', 'kantong');
    router.replace(`/accounts?${params.toString()}`);
  }, [router, searchParams]);

  return <div className="page-subtitle">Mengalihkan ke Rekening & Kantong…</div>;
}

export default function BudgetPage() {
  return (
    <Suspense fallback={<div className="page-subtitle">Mengalihkan…</div>}>
      <BudgetRedirectInner />
    </Suspense>
  );
}
