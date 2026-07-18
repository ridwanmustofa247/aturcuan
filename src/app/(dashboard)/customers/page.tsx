'use client';

import { Suspense, useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';

function CustomersRedirectInner() {
  const router = useRouter();
  const searchParams = useSearchParams();

  useEffect(() => {
    const params = new URLSearchParams(searchParams.toString());
    params.set('tab', 'pelanggan');
    router.replace(`/invoices?${params.toString()}`);
  }, [router, searchParams]);

  return <div className="page-subtitle">Mengalihkan ke Invoice…</div>;
}

export default function CustomersPage() {
  return (
    <Suspense fallback={<div className="page-subtitle">Mengalihkan…</div>}>
      <CustomersRedirectInner />
    </Suspense>
  );
}
