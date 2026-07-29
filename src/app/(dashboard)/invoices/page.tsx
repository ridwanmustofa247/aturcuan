'use client';

import { Suspense } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { useSubscriptionCapabilities } from '@/components/SubscriptionCapabilitiesProvider';
import { FileText } from 'lucide-react';
import UpgradePrompt from '@/components/UpgradePrompt';
import InvoicesView from '@/components/invoices/InvoicesView';
import CustomersView from '@/components/invoices/CustomersView';
import ProductsView from '@/components/invoices/ProductsView';
import InventoryView from '@/components/inventory/InventoryView';

type InvoicingTab = 'invoice' | 'pelanggan' | 'produk' | 'inventori';

const TAB_META: Record<InvoicingTab, { label: string; subtitle: string }> = {
  invoice: {
    label: 'Invoice',
    subtitle: 'Pantau penagihan dan pembayaran pelanggan',
  },
  pelanggan: {
    label: 'Pelanggan',
    subtitle: 'Kelola data pelanggan untuk pembuatan invoice',
  },
  produk: {
    label: 'Produk & Jasa',
    subtitle: 'Kelola katalog produk dan jasa untuk item invoice',
  },
  inventori: {
    label: 'Inventori',
    subtitle: 'Stok produk, penyesuaian manual, dan riwayat gerakan',
  },
};

function parseTab(value: string | null): InvoicingTab {
  if (value === 'pelanggan' || value === 'customers') return 'pelanggan';
  if (value === 'produk' || value === 'products') return 'produk';
  if (value === 'inventori' || value === 'inventory' || value === 'stok') return 'inventori';
  return 'invoice';
}

function InvoicesPageInner() {
  const { status: sessionStatus } = useSession();
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const activeTab = parseTab(searchParams.get('tab'));

  const { loading: capabilitiesLoading, features } = useSubscriptionCapabilities();
  const canUseInvoicing = features.invoicing;

  const switchTab = (tab: InvoicingTab) => {
    const params = new URLSearchParams(searchParams.toString());
    if (tab === 'invoice') {
      params.delete('tab');
    } else {
      params.set('tab', tab);
    }
    const q = params.toString();
    router.replace(q ? `${pathname}?${q}` : pathname, { scroll: false });
  };

  if (sessionStatus !== 'loading' && !capabilitiesLoading && !canUseInvoicing) {
    return (
      <div>
        <div className="page-header">
          <div>
            <h1 className="page-title">Invoice</h1>
            <p className="page-subtitle">Pantau penagihan dan pembayaran pelanggan</p>
          </div>
        </div>
        <UpgradePrompt message="Fitur invoicing belum aktif pada plan ini. Upgrade ke plan yang menyediakan akses untuk membuat invoice, mencatat pembayaran, dan mengirim pengingat." />
        <div className="glass-card feature-locked-preview">
          <div className="feature-locked-preview-icon" aria-hidden="true">
            <FileText size={28} />
          </div>
          <h2>Tagih pelanggan dengan invoice profesional</h2>
          <p>
            Buat invoice dari katalog produk dan data pelanggan, catat pembayaran yang masuk ke
            rekening, dan kirim pengingat otomatis sebelum jatuh tempo.
          </p>
          <ul>
            <li>Data pelanggan &amp; katalog produk/jasa</li>
            <li>Invoice dengan pajak, diskon, dan jatuh tempo</li>
            <li>Pembayaran parsial masuk ke kas &amp; laporan</li>
            <li>Unduh PDF, kirim email, dan pengingat otomatis</li>
            <li>Inventori stok yang terintegrasi dengan penjualan</li>
          </ul>
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">{TAB_META[activeTab].label}</h1>
          <p className="page-subtitle">{TAB_META[activeTab].subtitle}</p>
        </div>
      </div>

      <div
        className="tabs"
        role="tablist"
        aria-label="Tampilan invoice, pelanggan, produk, dan inventori"
        style={{ marginBottom: 18 }}
      >
        {(Object.keys(TAB_META) as InvoicingTab[]).map((tab) => (
          <button
            key={tab}
            type="button"
            className={`tab ${activeTab === tab ? 'active' : ''}`}
            onClick={() => switchTab(tab)}
            role="tab"
            aria-selected={activeTab === tab}
          >
            {TAB_META[tab].label}
          </button>
        ))}
      </div>

      {activeTab === 'invoice' && <InvoicesView />}
      {activeTab === 'pelanggan' && <CustomersView />}
      {activeTab === 'produk' && <ProductsView />}
      {activeTab === 'inventori' && <InventoryView />}
    </div>
  );
}

export default function InvoicesPage() {
  return (
    <Suspense fallback={<div className="page-subtitle">Memuat…</div>}>
      <InvoicesPageInner />
    </Suspense>
  );
}
