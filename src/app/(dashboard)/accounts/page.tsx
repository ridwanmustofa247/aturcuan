'use client';

import { Suspense } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import AccountsView from '@/components/accounts/AccountsView';
import BudgetView from '@/components/budget/BudgetView';
import ProductTour from '@/components/ProductTour';

type AccountsTab = 'rekening' | 'kantong';

function parseTab(value: string | null): AccountsTab {
  if (value === 'kantong' || value === 'budget' || value === 'alokasi') return 'kantong';
  return 'rekening';
}

function AccountsPageInner() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const activeTab = parseTab(searchParams.get('tab'));

  const switchTab = (tab: AccountsTab) => {
    const params = new URLSearchParams(searchParams.toString());
    if (tab === 'rekening') {
      params.delete('tab');
    } else {
      params.set('tab', 'kantong');
    }
    const q = params.toString();
    router.replace(q ? `${pathname}?${q}` : pathname, { scroll: false });
  };

  return (
    <div className="accounts-page">
      {activeTab === 'rekening' ? (
        <ProductTour phase="ACCOUNTS" />
      ) : (
        <ProductTour phase="ALLOCATION" />
      )}

      <div className="accounts-page-nav">
        <div className="tabs accounts-page-tabs" role="tablist" aria-label="Tampilan rekening dan kantong">
          <button
            type="button"
            className={`tab ${activeTab === 'rekening' ? 'active' : ''}`}
            onClick={() => switchTab('rekening')}
            role="tab"
            aria-selected={activeTab === 'rekening'}
          >
            Rekening
          </button>
          <button
            type="button"
            className={`tab ${activeTab === 'kantong' ? 'active' : ''}`}
            onClick={() => switchTab('kantong')}
            role="tab"
            aria-selected={activeTab === 'kantong'}
          >
            Kantong Alokasi
          </button>
        </div>
        <p>Kelola sumber dana dan alokasi.</p>
      </div>

      {activeTab === 'rekening' ? <AccountsView /> : <BudgetView />}
    </div>
  );
}

export default function AccountsPage() {
  return (
    <Suspense fallback={<div className="page-subtitle">Memuat…</div>}>
      <AccountsPageInner />
    </Suspense>
  );
}
