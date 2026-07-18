'use client';

import { Suspense, useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';

function ProductsRedirectInner() {
  const router = useRouter();
  const searchParams = useSearchParams();

  useEffect(() => {
    const params = new URLSearchParams(searchParams.toString());
    params.set('tab', 'produk');
    router.replace(`/invoices?${params.toString()}`);
  }, [router, searchParams]);

  return <div className="page-subtitle">Mengalihkan ke Invoice…</div>;
}

export default function ProductsPage() {
  return (
    <Suspense fallback={<div className="page-subtitle">Mengalihkan…</div>}>
      <ProductsRedirectInner />
    </Suspense>
  );
}
