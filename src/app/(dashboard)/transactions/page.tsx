'use client';

import { Suspense } from 'react';
import TransactionsView from '@/components/transactions/TransactionsView';

export default function TransactionsPage() {
  return (
    <Suspense fallback={<div className="page-subtitle">Memuat transaksi…</div>}>
      <TransactionsView />
    </Suspense>
  );
}
