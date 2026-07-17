'use client';

import { Suspense, useEffect, useState } from 'react';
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
  const [activeTab, setActiveTab] = useState<AccountsTab>(() => parseTab(searchParams.get('tab')));

  useEffect(() => {
    setActiveTab(parseTab(searchParams.get('tab')));
  }, [searchParams]);

  const switchTab = (tab: AccountsTab) => {
    setActiveTab(tab);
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
    <div>
      {activeTab === 'rekening' ? (
        <ProductTour phase="ACCOUNTS" />
      ) : (
        <ProductTour phase="ALLOCATION" />
      )}

      <div className="page-header">
        <div>
          <h1 className="page-title">Rekening & Kantong</h1>
          <p className="page-subtitle">Kelola sumber dana dan alokasi kantong di satu tempat</p>
        </div>
      </div>

      <div className="tabs" style={{ marginBottom: '24px' }}>
        <button
          type="button"
          className={`tab ${activeTab === 'rekening' ? 'active' : ''}`}
          onClick={() => switchTab('rekening')}
        >
          Rekening
        </button>
        <button
          type="button"
          className={`tab ${activeTab === 'kantong' ? 'active' : ''}`}
          onClick={() => switchTab('kantong')}
        >
          Kantong Alokasi
        </button>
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
