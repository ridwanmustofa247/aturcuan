'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSession } from 'next-auth/react';
import {
  BarChart3,
  Download,
  Link2,
  Package,
  RefreshCw,
  ShoppingBag,
  Store,
  TrendingUp,
  Unlink,
} from 'lucide-react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatCurrency } from '@/lib/utils';

type Tab = 'overview' | 'orders' | 'products' | 'ads' | 'integrations';
type Platform = 'SHOPEE' | 'TIKTOK_SHOP';
type Connection = {
  id: string;
  platform: Platform;
  shopName: string;
  status: string;
  lastOrderSyncAt: string | null;
  lastSyncError: string | null;
};
type Totals = {
  grossSales: number;
  netRevenue: number;
  costOfGoods: number;
  profitBeforeAds: number;
  profitAfterAds: number;
  adSpend: number;
  attributedSales: number;
  orderCount: number;
  marginPercent: number | null;
  roas: number | null;
  acosPercent: number | null;
};
type Overview = {
  totals: Totals;
  trend: Array<{
    date: string;
    grossSales: number;
    netRevenue: number;
    profit: number;
    adSpend: number;
  }>;
  campaigns: Array<{
    id: string;
    name: string;
    status: string;
    platform: string;
    shopName: string;
    spend: number;
    attributedSales: number;
    roas: number | null;
    acosPercent: number | null;
  }>;
  recentSync: Array<{
    id: string;
    resource: string;
    status: string;
    fetched: number;
    errorMessage: string | null;
    startedAt: string;
    connection: { platform: string; shopName: string };
  }>;
};
type Order = {
  id: string;
  orderNumber: string | null;
  status: string;
  orderedAt: string;
  grossSales: number;
  netRevenue: number;
  costOfGoods: number;
  profitBeforeAds: number;
  marketplaceFee: number;
  sellerDiscount: number;
  platformDiscount: number;
  sellerShippingCost: number;
  connection: { platform: string; shopName: string };
  items: Array<{ name: string; externalSku: string | null; quantity: number }>;
  fees: Array<{ type: string; label: string; amount: number }>;
};
type MarketplaceProduct = {
  id: string;
  name: string;
  externalSku: string;
  thumbnailUrl: string | null;
  currentCost: number | null;
  costEffectiveFrom: string | null;
  connection: { platform: string; shopName: string };
  product: { id: string; name: string; sku: string | null } | null;
};

const EMPTY_TOTALS: Totals = {
  grossSales: 0,
  netRevenue: 0,
  costOfGoods: 0,
  profitBeforeAds: 0,
  profitAfterAds: 0,
  adSpend: 0,
  attributedSales: 0,
  orderCount: 0,
  marginPercent: null,
  roas: null,
  acosPercent: null,
};

const platformLabel = (platform: string) =>
  platform === 'TIKTOK_SHOP' ? 'TikTok Shop' : 'Shopee';
const compactCurrency = (value: number) => {
  const prefix = value < 0 ? '-Rp' : 'Rp';
  const absolute = Math.abs(value);
  return absolute >= 1_000_000
    ? `${prefix}${(absolute / 1_000_000).toFixed(1)}jt`
    : `${prefix}${Math.round(absolute / 1_000)}rb`;
};
const statusClass = (status: string) =>
  ['ACTIVE', 'SUCCESS', 'COMPLETED', 'PAID'].includes(status.toUpperCase())
    ? 'emerald'
    : ['FAILED', 'ERROR', 'CANCELLED', 'REVOKED'].includes(status.toUpperCase())
      ? 'rose'
      : 'amber';
const statusLabel = (status: string) => {
  switch (status.toUpperCase()) {
    case 'ACTIVE':
      return 'Aktif';
    case 'ERROR':
      return 'Error';
    case 'REVOKED':
      return 'Diputuskan';
    case 'PENDING':
      return 'Menunggu';
    default:
      return status;
  }
};

export default function MarketplacePage() {
  const { data: session, status: sessionStatus } = useSession();
  const user = session?.user as { isSuperAdmin?: boolean } | undefined;
  const enabled = Boolean(user?.isSuperAdmin);
  const [tab, setTab] = useState<Tab>('overview');
  const [selectedPlatform, setSelectedPlatform] = useState<Platform>('TIKTOK_SHOP');
  const [period, setPeriod] = useState(new Date().toISOString().slice(0, 7));
  const [connections, setConnections] = useState<Connection[]>([]);
  const [overview, setOverview] = useState<Overview | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [products, setProducts] = useState<MarketplaceProduct[]>([]);
  const [costDrafts, setCostDrafts] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [syncProgress, setSyncProgress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const range = useMemo(() => {
    const [year, month] = period.split('-').map(Number);
    return {
      from: new Date(Date.UTC(year, month - 1, 1)).toISOString(),
      to: new Date(Date.UTC(year, month, 0, 23, 59, 59, 999)).toISOString(),
    };
  }, [period]);

  const loadData = useCallback(async () => {
    if (!enabled) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const query = new URLSearchParams(range);
      query.set('platform', selectedPlatform);
      const [connectionsRes, overviewRes, ordersRes, productsRes] = await Promise.all([
        fetch('/api/marketplace/connections'),
        fetch(`/api/marketplace/overview?${query}`),
        fetch(`/api/marketplace/orders?${query}&pageSize=100`),
        fetch(`/api/marketplace/products?platform=${selectedPlatform}`),
      ]);
      const failed = [connectionsRes, overviewRes, ordersRes, productsRes].find((res) => !res.ok);
      if (failed) {
        const body = await failed.json().catch(() => ({}));
        throw new Error(body.error || 'Gagal memuat data marketplace');
      }
      const [connectionData, overviewData, orderData, productData] = await Promise.all([
        connectionsRes.json(),
        overviewRes.json(),
        ordersRes.json(),
        productsRes.json(),
      ]);
      setConnections(connectionData.connections);
      setOverview(overviewData);
      setOrders(orderData.orders);
      setProducts(productData.products);
      setCostDrafts(
        Object.fromEntries(
          productData.products.map((product: MarketplaceProduct) => [
            product.id,
            product.currentCost == null ? '' : String(product.currentCost),
          ])
        )
      );
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Gagal memuat marketplace');
    } finally {
      setLoading(false);
    }
  }, [enabled, range, selectedPlatform]);

  useEffect(() => {
    // Data loading is intentionally tied to the selected accounting period.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadData();
  }, [loadData]);

  useEffect(() => {
    if (
      connections.length > 0
      && !connections.some((connection) => connection.platform === selectedPlatform)
    ) {
      const fallback = connections[0]?.platform;
      // Keep the first connected marketplace visible when only one is integrated.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (fallback) setSelectedPlatform(fallback);
    }
  }, [connections, selectedPlatform]);

  const syncConnection = async (connectionId: string) => {
    setBusy(`sync-${connectionId}`);
    setError(null);
    setSyncProgress(null);
    const resources = [
      { key: 'PRODUCTS', label: 'produk' },
      { key: 'ORDERS', label: 'pesanan' },
      { key: 'FINANCE', label: 'keuangan' },
      { key: 'ADS', label: 'iklan' },
    ] as const;
    const failures: string[] = [];
    const warnings: string[] = [];
    try {
      for (const resource of resources) {
        let guard = 0;
        let hasMore = true;
        while (hasMore && guard < 20) {
          setSyncProgress(
            `Menyinkronkan ${resource.label}${guard > 0 ? ` (lanjutan ${guard + 1})` : ''}…`
          );
          const controller = new AbortController();
          const timeoutMs = resource.key === 'FINANCE' ? 20_000 : 90_000;
          const timer = window.setTimeout(() => controller.abort(), timeoutMs);
          let response: Response;
          try {
            response = await fetch('/api/marketplace/sync', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ connectionId, resource: resource.key }),
              signal: controller.signal,
            });
          } catch (fetchError) {
            window.clearTimeout(timer);
            const aborted =
              fetchError instanceof DOMException && fetchError.name === 'AbortError';
            const message = aborted
              ? `timeout server (${Math.round(timeoutMs / 1000)}s)`
              : fetchError instanceof Error
                ? fetchError.message
                : 'gagal menghubungi server';
            if (resource.key === 'FINANCE' || resource.key === 'ADS') {
              warnings.push(`${resource.label}: ${message}`);
            } else {
              failures.push(`${resource.label}: ${message}`);
            }
            break;
          }
          window.clearTimeout(timer);
          const body = await response.json().catch(() => null);
          if (!response.ok) {
            const message = body?.error || `HTTP ${response.status}`;
            if (resource.key === 'FINANCE' || resource.key === 'ADS') {
              warnings.push(`${resource.label}: ${message}`);
            } else {
              failures.push(`${resource.label}: ${message}`);
            }
            break;
          }
          const result = Array.isArray(body?.results) ? body.results[0] : null;
          if (result?.warning) {
            warnings.push(`${resource.label}: ${result.warning}`);
            break;
          }
          hasMore = Boolean(result?.hasMore);
          guard += 1;
        }
      }
      await loadData();
      if (failures.length > 0) {
        setError(`Sebagian gagal — ${failures.join('; ')}`);
      } else if (warnings.length > 0) {
        setError(`Sinkron utama berhasil. Catatan: ${warnings.join('; ')}`);
      }
    } catch (syncError) {
      setError(syncError instanceof Error ? syncError.message : 'Sinkronisasi gagal');
    } finally {
      setSyncProgress(null);
      setBusy(null);
    }
  };

  const disconnect = async (connection: Connection) => {
    if (!window.confirm(`Putuskan koneksi ${connection.shopName}?`)) return;
    setBusy(`disconnect-${connection.id}`);
    const response = await fetch(`/api/marketplace/connections/${connection.id}`, {
      method: 'DELETE',
    });
    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      setError(body.error || 'Gagal memutus koneksi');
    }
    await loadData();
    setBusy(null);
  };

  const saveCost = async (product: MarketplaceProduct) => {
    const unitCost = Number(costDrafts[product.id]);
    if (!Number.isFinite(unitCost) || unitCost < 0) {
      setError('HPP harus berupa angka positif');
      return;
    }
    setBusy(`cost-${product.id}`);
    setError(null);
    try {
      const response = await fetch('/api/marketplace/products', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          marketplaceProductId: product.id,
          unitCost,
          effectiveFrom: `${period}-01`,
        }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(body?.error || 'Gagal menyimpan HPP');
      }
      setProducts((current) =>
        current.map((entry) =>
          entry.id === product.id
            ? { ...entry, currentCost: unitCost, costEffectiveFrom: `${period}-01` }
            : entry
        )
      );
      const updatedOrders = Array.isArray(body?.recalculated?.orders)
        ? (body.recalculated.orders as Array<{
            id: string;
            costOfGoods: number;
            profitBeforeAds: number;
          }>)
        : [];
      if (updatedOrders.length > 0) {
        const byId = new Map(updatedOrders.map((order) => [order.id, order]));
        setOrders((current) =>
          current.map((order) => {
            const next = byId.get(order.id);
            return next
              ? {
                  ...order,
                  costOfGoods: next.costOfGoods,
                  profitBeforeAds: next.profitBeforeAds,
                }
              : order;
          })
        );
      }
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Gagal menyimpan HPP');
    } finally {
      setBusy(null);
    }
  };

  const exportData = async () => {
    if (!overview) return;
    setBusy('export');
    const { exportMarketplaceExcel } = await import('@/lib/marketplace/export');
    await exportMarketplaceExcel({
      period,
      orders: orders.map((order) => ({
        ...order,
        platform: platformLabel(order.connection.platform),
        shopName: order.connection.shopName,
      })),
      campaigns: overview.campaigns.map((campaign) => ({
        ...campaign,
        platform: platformLabel(campaign.platform),
      })),
    });
    setBusy(null);
  };

  if (sessionStatus === 'loading') {
    return (
      <div className="stats-grid">
        {[1, 2, 3, 4].map((item) => (
          <div key={item} className="glass-card stat-card skeleton marketplace-skeleton" />
        ))}
      </div>
    );
  }

  if (!enabled) {
    return (
      <div>
        <div className="page-header">
          <div>
            <h1 className="page-title">Marketplace</h1>
            <p className="page-subtitle">Kelola penjualan lintas marketplace dalam satu tempat.</p>
          </div>
        </div>
        <div className="glass-card-static marketplace-upgrade">
          <span className="badge amber">COMING SOON</span>
          <ShoppingBag size={42} />
          <h2>Marketplace segera hadir</h2>
          <p>
            Integrasi Shopee dan TikTok Shop sedang dalam tahap uji coba terbatas.
            Nantikan analisis pesanan, laba, settlement, dan performa iklan langsung di AturCuan.
          </p>
        </div>
      </div>
    );
  }

  const totals = overview?.totals ?? EMPTY_TOTALS;

  return (
    <div className="marketplace-page">
      <div className="page-header marketplace-header">
        <div>
          <h1 className="page-title">
            Marketplace <span className="badge amber">SUPER ADMIN PREVIEW</span>
          </h1>
          <p className="page-subtitle">
            Laba pesanan dan performa {platformLabel(selectedPlatform)}.
          </p>
        </div>
        <div className="marketplace-header-actions">
          <div className="marketplace-platform-filter" role="group" aria-label="Pilih marketplace">
            {(['TIKTOK_SHOP', 'SHOPEE'] as const).map((platform) => (
              <button
                key={platform}
                type="button"
                className={`btn btn-sm ${selectedPlatform === platform ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setSelectedPlatform(platform)}
                aria-pressed={selectedPlatform === platform}
              >
                <Store size={15} />
                {platformLabel(platform)}
              </button>
            ))}
          </div>
          <input
            type="month"
            className="form-input"
            value={period}
            onChange={(event) => setPeriod(event.target.value)}
            aria-label="Periode marketplace"
          />
          <button className="btn btn-secondary" onClick={exportData} disabled={!overview || busy === 'export'}>
            <Download size={17} /> {busy === 'export' ? 'Menyiapkan…' : 'Export'}
          </button>
        </div>
      </div>

      {error ? (
        <div className="alert alert-danger marketplace-alert">
          <span>{error}</span>
          <button className="btn btn-secondary btn-sm" onClick={() => void loadData()}>Coba lagi</button>
        </div>
      ) : null}
      {syncProgress ? (
        <div className="alert marketplace-alert" role="status">
          <span>{syncProgress}</span>
        </div>
      ) : null}

      <div className="tabs marketplace-tabs" role="tablist">
        {([
          ['overview', 'Ringkasan', BarChart3],
          ['orders', 'Pesanan', ShoppingBag],
          ['products', 'Produk & HPP', Package],
          ['ads', 'Iklan', TrendingUp],
          ['integrations', 'Integrasi', Link2],
        ] as const).map(([value, label, Icon]) => (
          <button
            key={value}
            className={`tab ${tab === value ? 'active' : ''}`}
            onClick={() => setTab(value)}
            role="tab"
            aria-selected={tab === value}
          >
            <Icon size={16} /> {label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="stats-grid">
          {[1, 2, 3, 4].map((item) => <div key={item} className="glass-card stat-card skeleton marketplace-skeleton" />)}
        </div>
      ) : tab === 'overview' ? (
        <>
          <div className="stats-grid marketplace-kpi-grid">
            <MetricCard label="Penjualan kotor" value={formatCurrency(totals.grossSales)} tone="blue" meta={`${totals.orderCount} pesanan`} />
            <MetricCard label="Pendapatan bersih" value={formatCurrency(totals.netRevenue)} tone="emerald" meta={`Margin ${totals.marginPercent?.toFixed(1) ?? '—'}%`} />
            <MetricCard label="Laba setelah iklan" value={formatCurrency(totals.profitAfterAds)} tone={totals.profitAfterAds >= 0 ? 'emerald' : 'rose'} meta={`HPP ${formatCurrency(totals.costOfGoods)}`} />
            <MetricCard label="Biaya iklan" value={formatCurrency(totals.adSpend)} tone="purple" meta={`ROAS ${totals.roas?.toFixed(2) ?? '—'}x`} />
          </div>
          <div className="glass-card-static marketplace-chart-card">
            <div className="marketplace-section-heading">
              <div><h2>Tren penjualan dan laba</h2><p>Nilai harian setelah seluruh potongan dan biaya iklan.</p></div>
            </div>
            {overview?.trend.length ? (
              <div className="marketplace-chart">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={overview.trend} margin={{ left: 12, right: 8 }}>
                    <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" />
                    <XAxis dataKey="date" stroke="var(--text-secondary)" tickLine={false} tickFormatter={(value) => value.slice(5)} />
                    <YAxis stroke="var(--text-secondary)" tickLine={false} tickFormatter={compactCurrency} width={76} />
                    <Tooltip formatter={(value) => formatCurrency(Number(value))} contentStyle={{ background: 'var(--bg-tertiary)', border: '1px solid var(--border)' }} />
                    <Legend />
                    <Line type="monotone" dataKey="grossSales" name="Penjualan" stroke="var(--blue)" strokeWidth={2} dot={false} />
                    <Line type="monotone" dataKey="profit" name="Laba" stroke="var(--emerald)" strokeWidth={2} dot={false} />
                    <Line type="monotone" dataKey="adSpend" name="Iklan" stroke="var(--purple)" strokeWidth={2} dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            ) : <EmptyState title="Belum ada data penjualan" copy="Hubungkan toko dan jalankan sinkronisasi pertama." />}
          </div>
        </>
      ) : tab === 'orders' ? (
        <div className="glass-card-static marketplace-table-card">
          <div className="marketplace-section-heading"><div><h2>Pesanan</h2><p>Rincian omzet, biaya, HPP, dan laba per pesanan.</p></div></div>
          {orders.length ? (
            <div className="marketplace-table-wrap">
              <table className="data-table marketplace-orders-table">
                <thead><tr><th>Pesanan</th><th>SKU</th><th>Status</th><th>Penjualan</th><th>Potongan marketplace</th><th>HPP</th><th>Laba</th></tr></thead>
                <tbody>{orders.map((order) => (
                  <tr key={order.id}>
                    <td>
                      <strong>{order.orderNumber || order.id}</strong>
                      <small>{new Date(order.orderedAt).toLocaleDateString('id-ID')} · {order.items[0]?.name || 'Produk'}</small>
                      <small>{order.connection.shopName}</small>
                    </td>
                    <td>
                      {order.items.map((item, index) => (
                        <span className="marketplace-order-sku" key={`${item.externalSku ?? item.name}-${index}`}>
                          {item.externalSku || 'Tanpa SKU'} × {item.quantity}
                        </span>
                      ))}
                    </td>
                    <td><span className={`badge ${statusClass(order.status)}`}>{order.status}</span></td>
                    <td className="currency">{formatCurrency(order.grossSales)}</td>
                    <td className="currency">
                      {formatCurrency(order.marketplaceFee)}
                      {order.marketplaceFee > 0 ? (
                        <small>
                          {order.fees.length
                            ? order.fees.map((fee) => `${fee.label}: ${formatCurrency(fee.amount)}`).join(' · ')
                            : 'Biaya settlement'}
                        </small>
                      ) : <small>Menunggu data settlement</small>}
                      {order.sellerDiscount > 0 ? <small>Diskon penjual: {formatCurrency(order.sellerDiscount)}</small> : null}
                      {order.sellerShippingCost > 0 ? <small>Ongkir penjual: {formatCurrency(order.sellerShippingCost)}</small> : null}
                      {order.platformDiscount > 0 ? <small>Diskon platform: {formatCurrency(order.platformDiscount)} (ditanggung platform)</small> : null}
                    </td>
                    <td className="currency">{formatCurrency(order.costOfGoods)}</td>
                    <td className={`currency ${order.profitBeforeAds >= 0 ? 'marketplace-positive' : 'marketplace-negative'}`}>{formatCurrency(order.profitBeforeAds)}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          ) : <EmptyState title="Belum ada pesanan" copy="Pesanan akan muncul setelah toko berhasil disinkronkan." />}
        </div>
      ) : tab === 'products' ? (
        <div className="glass-card-static marketplace-table-card">
          <div className="marketplace-section-heading"><div><h2>Produk & HPP</h2><p>HPP berlaku mulai awal periode dan digunakan sebagai snapshot laba pesanan.</p></div></div>
          {products.length ? (
            <div className="marketplace-table-wrap">
              <table className="data-table">
                <thead><tr><th>Produk</th><th>SKU</th><th>Toko</th><th>HPP per unit</th><th></th></tr></thead>
                <tbody>{products.map((product) => (
                  <tr key={product.id}>
                    <td>
                      <div className="marketplace-product-cell">
                        {product.thumbnailUrl ? (
                          // Marketplace image hosts vary by region; keep the original provider URL.
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            className="marketplace-product-thumbnail"
                            src={product.thumbnailUrl}
                            alt=""
                            loading="lazy"
                            referrerPolicy="no-referrer"
                          />
                        ) : (
                          <span className="marketplace-product-thumbnail marketplace-product-thumbnail-placeholder">
                            <Package size={20} />
                          </span>
                        )}
                        <span>
                          <strong>{product.name}</strong>
                          <small>{product.product ? `Terhubung: ${product.product.name}` : 'Belum dipetakan ke produk internal'}</small>
                        </span>
                      </div>
                    </td>
                    <td>{product.externalSku}</td>
                    <td>{platformLabel(product.connection.platform)}<small>{product.connection.shopName}</small></td>
                    <td><input className="form-input marketplace-cost-input" inputMode="numeric" value={costDrafts[product.id] ?? ''} onChange={(event) => setCostDrafts((current) => ({ ...current, [product.id]: event.target.value }))} placeholder="0" /></td>
                    <td><button className="btn btn-secondary btn-sm" onClick={() => saveCost(product)} disabled={busy === `cost-${product.id}`}>{busy === `cost-${product.id}` ? 'Menyimpan…' : 'Simpan'}</button></td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          ) : <EmptyState title="Belum ada produk" copy="Sinkronkan katalog toko untuk mengatur HPP setiap SKU." />}
        </div>
      ) : tab === 'ads' ? (
        <div className="glass-card-static marketplace-table-card">
          <div className="marketplace-section-heading"><div><h2>Analisis iklan</h2><p>Metrik mengikuti atribusi resmi dari platform iklan.</p></div></div>
          {overview?.campaigns.length ? (
            <div className="marketplace-table-wrap">
              <table className="data-table">
                <thead><tr><th>Kampanye</th><th>Toko</th><th>Spend</th><th>Penjualan</th><th>ROAS</th><th>ACOS</th></tr></thead>
                <tbody>{overview.campaigns.map((campaign) => (
                  <tr key={campaign.id}>
                    <td><strong>{campaign.name}</strong><small><span className={`badge ${statusClass(campaign.status)}`}>{campaign.status}</span></small></td>
                    <td>{platformLabel(campaign.platform)}<small>{campaign.shopName}</small></td>
                    <td className="currency">{formatCurrency(campaign.spend)}</td>
                    <td className="currency">{formatCurrency(campaign.attributedSales)}</td>
                    <td>{campaign.roas?.toFixed(2) ?? '—'}x</td>
                    <td>{campaign.acosPercent?.toFixed(1) ?? '—'}%</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          ) : <EmptyState title="Belum ada data iklan" copy="Scope Ads memerlukan persetujuan terpisah dari Shopee atau TikTok API for Business." />}
        </div>
      ) : (
        <div className="marketplace-integrations-grid">
          {connections.map((connection) => (
            <div key={connection.id} className="glass-card-static marketplace-connection-card">
              <div className={`marketplace-platform-logo ${connection.platform === 'SHOPEE' ? 'shopee' : 'tiktok'}`}><Store size={24} /></div>
              <div className="marketplace-connection-copy">
                <span>{platformLabel(connection.platform)}</span><h3>{connection.shopName}</h3>
                <p>{connection.lastOrderSyncAt ? `Sinkron terakhir ${new Date(connection.lastOrderSyncAt).toLocaleString('id-ID')}` : 'Belum pernah disinkronkan'}</p>
                {connection.lastSyncError ? <small className="marketplace-negative">{connection.lastSyncError}</small> : null}
              </div>
              <span className={`badge ${statusClass(connection.status)}`}>{statusLabel(connection.status)}</span>
              <div className="marketplace-connection-actions">
                <button className="btn btn-primary btn-sm" onClick={() => syncConnection(connection.id)} disabled={busy === `sync-${connection.id}`}><RefreshCw size={15} className={busy === `sync-${connection.id}` ? 'spin' : ''} /> {busy === `sync-${connection.id}` ? (syncProgress?.replace('Menyinkronkan ', 'Sinkron ') ?? 'Sinkron…') : 'Sinkronkan'}</button>
                <button className="btn btn-ghost btn-sm" onClick={() => disconnect(connection)} disabled={busy === `disconnect-${connection.id}`}><Unlink size={15} /> Putuskan</button>
              </div>
            </div>
          ))}
          <ConnectCard platform="shopee" title="Shopee Seller Center" copy="Pesanan, escrow, produk, dan Shopee Ads." />
          <ConnectCard platform="tiktok_shop" title="TikTok Shop" copy="Pesanan, finance, produk, dan Shop Ads." />
        </div>
      )}
    </div>
  );
}

function MetricCard({ label, value, tone, meta }: { label: string; value: string; tone: string; meta: string }) {
  return <div className={`glass-card stat-card ${tone}`}><span className="stat-label">{label}</span><strong className="stat-value currency">{value}</strong><span className="marketplace-stat-meta">{meta}</span></div>;
}

function EmptyState({ title, copy }: { title: string; copy: string }) {
  return <div className="empty-state marketplace-empty"><ShoppingBag size={36} /><h3>{title}</h3><p>{copy}</p></div>;
}

function ConnectCard({ platform, title, copy }: { platform: string; title: string; copy: string }) {
  return (
    <div className="glass-card-static marketplace-connect-card">
      <div className={`marketplace-platform-logo ${platform === 'shopee' ? 'shopee' : 'tiktok'}`}><Store size={24} /></div>
      <div><span>Tambah integrasi</span><h3>{title}</h3><p>{copy}</p></div>
      <a href={`/api/marketplace/connect/${platform}`} className="btn btn-secondary"><Link2 size={16} /> Hubungkan</a>
    </div>
  );
}
