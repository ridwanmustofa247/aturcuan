'use client';

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import {
  BarChart3,
  Calculator,
  CheckCircle2,
  Clock3,
  ChevronDown,
  ChevronRight,
  Download,
  Link2,
  Loader2,
  Package,
  RefreshCw,
  Search,
  ShoppingBag,
  TrendingUp,
  Unlink,
  X,
} from 'lucide-react';
import { useSession } from 'next-auth/react';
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
import SyncDateRangePicker, {
  defaultSyncDateRange,
  type SyncDateRange,
} from '@/components/marketplace/SyncDateRangePicker';
import CurrencyInput from '@/components/CurrencyInput';
import DashboardHeaderActions from '@/components/DashboardHeaderActions';
import UpgradePrompt from '@/components/UpgradePrompt';
import { useSubscriptionCapabilities } from '@/components/SubscriptionCapabilitiesProvider';
import FinancialBreakdown, {
  type FinancialBreakdownLine,
} from '@/components/marketplace/FinancialBreakdownPopover';
import { formatCurrency, parseInputCurrency } from '@/lib/utils';
import {
  reconcileMarketplaceFeeBreakdown,
  type MarketplaceFeeBreakdownItem,
} from '@/lib/marketplace/analytics/fee-breakdown';
import { reconcileNewOrderSummary } from '@/lib/marketplace/sync-summary';

type Tab = 'overview' | 'orders' | 'fulfillment' | 'products' | 'ads' | 'integrations';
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
  sellerDiscount: number;
  platformDiscount: number;
  refunds: number;
  marketplaceFees: number;
  shippingCosts: number;
  reimbursements: number;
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
  marketplaceFeeBreakdown: MarketplaceFeeBreakdownItem[];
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
  createdAt: string;
  isCod: boolean;
  isSettled: boolean;
  settledAt: string | null;
  grossSales: number;
  netRevenue: number;
  costOfGoods: number;
  profitBeforeAds: number;
  marketplaceFee: number;
  sellerDiscount: number;
  platformDiscount: number;
  refundAmount: number;
  sellerShippingCost: number;
  reimbursement: number;
  feeIsEstimated?: boolean;
  estimatedMarketplaceFee?: number | null;
  estimatedProfitBeforeAds?: number | null;
  estimatedFeeRate?: number | null;
  connection: { platform: string; shopName: string };
  items: Array<{ name: string; externalSku: string | null; quantity: number }>;
  fees: Array<{ type: string; label: string; amount: number }>;
};
type MarketplaceProduct = {
  id: string;
  name: string;
  externalProductId: string;
  externalSku: string;
  connectionId: string;
  thumbnailUrl: string | null;
  currentCost: number | null;
  costEffectiveFrom: string | null;
  connection: { platform: string; shopName: string };
  product: { id: string; name: string; sku: string | null } | null;
};
type FulfillmentStatusFilter = 'all' | 'ready_to_ship' | 'awaiting_collection';
type FulfillmentSummary = {
  orderCount: number;
  itemQuantity: number;
  components: Array<{ name: string; quantity: number }>;
  skus: Array<{
    sku: string;
    quantity: number;
    components: Array<{ name: string; quantity: number }>;
    isParsed: boolean;
  }>;
  unparsedSkuCount: number;
  from: string;
  to: string;
  statusFilter: FulfillmentStatusFilter;
  statuses: string[];
};

const EMPTY_TOTALS: Totals = {
  grossSales: 0,
  sellerDiscount: 0,
  platformDiscount: 0,
  refunds: 0,
  marketplaceFees: 0,
  shippingCosts: 0,
  reimbursements: 0,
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
  marketplaceFeeBreakdown: [],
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
const formatPercentage = (value: number) =>
  `${value.toLocaleString('id-ID', { maximumFractionDigits: 1 })}%`;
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

const ORDER_STATUS_LABELS: Record<string, string> = {
  UNPAID: 'Belum Dibayar',
  ON_HOLD: 'Ditahan',
  AWAITING_PAYMENT: 'Menunggu Pembayaran',
  PAID: 'Sudah Dibayar',
  AWAITING_SHIPMENT: 'Siap Dikirim',
  AWAITING_COLLECTION: 'Menunggu Kurir',
  READY_TO_SHIP: 'Siap Dikirim',
  PROCESSED: 'Diproses',
  RETRY_SHIP: 'Kirim Ulang',
  PARTIALLY_SHIPPING: 'Dikirim Sebagian',
  SHIPPED: 'Dikirim',
  IN_TRANSIT: 'Dalam Pengiriman',
  TO_CONFIRM_RECEIVE: 'Menunggu Konfirmasi Terima',
  DELIVERED: 'Terkirim',
  COMPLETED: 'Selesai',
  IN_CANCEL: 'Proses Pembatalan',
  CANCELLED: 'Dibatalkan',
  TO_RETURN: 'Pengembalian',
  RETURNED: 'Dikembalikan',
  INVOICE_PENDING: 'Menunggu Faktur',
  UNKNOWN: 'Tidak Diketahui',
};

const orderStatusLabel = (order: Order) => {
  const status = order.status.toUpperCase();
  const base = ORDER_STATUS_LABELS[status];
  if (status === 'DELIVERED') {
    return order.isSettled ? 'Terkirim - Sudah Cair' : 'Terkirim - Belum Cair';
  }
  return base ?? order.status.replace(/_/g, ' ').toLowerCase();
};

const orderStatusFilterLabel = (status: string) =>
  ORDER_STATUS_LABELS[status.toUpperCase()] ?? status.replace(/_/g, ' ').toLowerCase();

const orderStatusClass = (order: Order) => {
  const status = order.status.toUpperCase();
  if (status === 'DELIVERED') return order.isSettled ? 'emerald' : 'amber';
  return statusClass(status);
};

/** Finished orders never show the Estimasi badge (final / near-final Finance numbers). */
const orderShowsFeeEstimate = (order: Order) => {
  if (order.isSettled) return false;
  if (/^(COMPLETED|DELIVERED|CANCELLED|IN_CANCEL|RETURNED|TO_RETURN)/i.test(order.status)) {
    return false;
  }
  return Boolean(order.feeIsEstimated);
};

const productBaseName = (name: string) => {
  const separator = name.lastIndexOf(' - ');
  return separator > 0 ? name.slice(0, separator) : name;
};

const productVariantLabel = (product: MarketplaceProduct, baseName: string) => {
  if (product.name.startsWith(`${baseName} - `)) {
    return product.name.slice(baseName.length + 3);
  }
  return product.externalSku;
};

const localDateString = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
const formatQuantity = (value: number) =>
  value.toLocaleString('id-ID', { maximumFractionDigits: 4 });
const formatOrderDateRange = (range: SyncDateRange) =>
  `${range.from.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })}–${range.to.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })}`;

type OrdersPagination = { page: number; pageSize: number; total: number; pages: number };
type OrderStatusOption = { value: string; count: number };
type SyncResourceStat = { key: string; label: string; fetched: number; created: number; updated: number };
type SyncLoadingState = {
  shopName: string;
  rangeLabel: string;
  startedAt: number;
  resources: Array<{ key: string; label: string; status: 'pending' | 'active' | 'done' | 'warn' }>;
  activeLabel: string;
  detail: string;
};
type SyncSummary = {
  shopName: string;
  rangeLabel: string;
  resources: SyncResourceStat[];
  totalBefore: number | null;
  totalAfter: number | null;
  newOrders: Order[];
  newOrderCount: number;
  warnings: string[];
  failures: string[];
};

export default function MarketplacePage() {
  const { data: session } = useSession();
  const { loading: capabilitiesLoading, features } = useSubscriptionCapabilities();
  const canUseMarketplace = features.marketplace;
  const isSuperAdmin = Boolean(
    (session?.user as { isSuperAdmin?: boolean } | undefined)?.isSuperAdmin
  );
  const [tab, setTab] = useState<Tab>('overview');
  const [selectedPlatform, setSelectedPlatform] = useState<Platform>('TIKTOK_SHOP');
  const [syncRange, setSyncRange] = useState<SyncDateRange>(() => defaultSyncDateRange());
  const [connections, setConnections] = useState<Connection[]>([]);
  const [overview, setOverview] = useState<Overview | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [ordersPage, setOrdersPage] = useState(1);
  const [ordersPagination, setOrdersPagination] = useState<OrdersPagination | null>(null);
  const [ordersLoading, setOrdersLoading] = useState(true);
  const [orderSearchInput, setOrderSearchInput] = useState('');
  const [orderSearch, setOrderSearch] = useState('');
  const [selectedConnectionId, setSelectedConnectionId] = useState('');
  const [orderStatus, setOrderStatus] = useState('');
  const [orderProfit, setOrderProfit] = useState('');
  const [orderPayment, setOrderPayment] = useState('');
  const [orderStatusOptions, setOrderStatusOptions] = useState<OrderStatusOption[]>([]);
  const [fulfillmentStatus, setFulfillmentStatus] =
    useState<FulfillmentStatusFilter>('all');
  const [fulfillmentSummary, setFulfillmentSummary] = useState<FulfillmentSummary | null>(null);
  const [fulfillmentLoading, setFulfillmentLoading] = useState(false);
  const [fulfillmentError, setFulfillmentError] = useState<string | null>(null);
  const [products, setProducts] = useState<MarketplaceProduct[]>([]);
  const [costDrafts, setCostDrafts] = useState<Record<string, string>>({});
  const [collapsedProductGroups, setCollapsedProductGroups] = useState<Record<string, boolean>>({});
  const [costToast, setCostToast] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null
  );
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [syncLoading, setSyncLoading] = useState<SyncLoadingState | null>(null);
  const [syncElapsed, setSyncElapsed] = useState(0);
  const [syncSummary, setSyncSummary] = useState<SyncSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const ordersSnapshotAtRef = useRef<string | null>(null);

  // One date range drives both what is displayed and what gets synced.
  const range = useMemo(
    () => ({
      from: syncRange.from.toISOString(),
      to: syncRange.to.toISOString(),
    }),
    [syncRange]
  );

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const query = new URLSearchParams(range);
      query.set('platform', selectedPlatform);
      if (selectedConnectionId) query.set('connectionId', selectedConnectionId);
      const productsQuery = new URLSearchParams({ platform: selectedPlatform });
      if (selectedConnectionId) productsQuery.set('connectionId', selectedConnectionId);
      const [connectionsRes, overviewRes, productsRes] = await Promise.all([
        fetch('/api/marketplace/connections'),
        fetch(`/api/marketplace/overview?${query}`),
        fetch(`/api/marketplace/products?${productsQuery}`),
      ]);
      const failed = [connectionsRes, overviewRes, productsRes].find((res) => !res.ok);
      if (failed) {
        const body = await failed.json().catch(() => ({}));
        throw new Error(body.error || 'Gagal memuat data marketplace');
      }
      const [connectionData, overviewData, productData] = await Promise.all([
        connectionsRes.json(),
        overviewRes.json(),
        productsRes.json(),
      ]);
      setConnections(connectionData.connections);
      setOverview(overviewData);
      setProducts(productData.products);
      setCostDrafts(
        Object.fromEntries(
          productData.products.map((product: MarketplaceProduct) => [
            product.id,
            product.currentCost == null
              ? ''
              : parseInputCurrency(String(Math.round(Number(product.currentCost)))),
          ])
        )
      );
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Gagal memuat marketplace');
    } finally {
      setLoading(false);
    }
  }, [range, selectedConnectionId, selectedPlatform]);

  const loadOrders = useCallback(async () => {
    setOrdersLoading(true);
    setError(null);
    try {
      const query = new URLSearchParams(range);
      query.set('platform', selectedPlatform);
      query.set('pageSize', '50');
      query.set('page', String(ordersPage));
      if (selectedConnectionId) query.set('connectionId', selectedConnectionId);
      if (orderSearch) query.set('search', orderSearch);
      if (orderStatus) query.set('status', orderStatus);
      if (orderProfit) query.set('profit', orderProfit);
      if (orderPayment) query.set('payment', orderPayment);
      const response = await fetch(`/api/marketplace/orders?${query}`);
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw new Error(body.error || 'Gagal memuat pesanan marketplace');
      }
      const data = await response.json();
      setOrders(data.orders);
      setOrdersPagination(data.pagination ?? null);
      setOrderStatusOptions(data.filters?.statuses ?? []);
      // Orders already returned by this request are considered seen. A webhook
      // can add more rows before the next manual sync, so remember this point
      // independently from the sync job's own `created` counter.
      ordersSnapshotAtRef.current = new Date().toISOString();
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Gagal memuat pesanan marketplace');
    } finally {
      setOrdersLoading(false);
    }
  }, [
    range,
    selectedPlatform,
    ordersPage,
    selectedConnectionId,
    orderSearch,
    orderStatus,
    orderProfit,
    orderPayment,
  ]);

  const loadFulfillment = useCallback(async () => {
    if (!isSuperAdmin) return;

    const query = new URLSearchParams({
      ...range,
      platform: selectedPlatform,
      statusFilter: fulfillmentStatus,
    });
    if (selectedConnectionId) query.set('connectionId', selectedConnectionId);

    setFulfillmentLoading(true);
    setFulfillmentError(null);
    try {
      const response = await fetch(`/api/marketplace/order-fulfillment?${query}`);
      const body = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(body?.error || 'Gagal menghitung kebutuhan kiriman');
      }
      setFulfillmentSummary(body);
    } catch (loadError) {
      setFulfillmentError(
        loadError instanceof Error ? loadError.message : 'Gagal menghitung kebutuhan kiriman'
      );
    } finally {
      setFulfillmentLoading(false);
    }
  }, [fulfillmentStatus, isSuperAdmin, range, selectedConnectionId, selectedPlatform]);

  const refreshMarketplaceData = useCallback(async () => {
    await Promise.all([
      loadData(),
      loadOrders(),
      ...(isSuperAdmin ? [loadFulfillment()] : []),
    ]);
  }, [isSuperAdmin, loadData, loadFulfillment, loadOrders]);

  const productGroups = useMemo(() => {
    const groups = new Map<string, {
      key: string;
      title: string;
      thumbnailUrl: string | null;
      connection: MarketplaceProduct['connection'];
      variants: MarketplaceProduct[];
    }>();
    for (const product of products) {
      const key = `${product.connectionId}:${product.externalProductId || product.id}`;
      const title = productBaseName(product.name);
      const current = groups.get(key);
      if (current) {
        current.variants.push(product);
        if (!current.thumbnailUrl && product.thumbnailUrl) {
          current.thumbnailUrl = product.thumbnailUrl;
        }
      } else {
        groups.set(key, {
          key,
          title,
          thumbnailUrl: product.thumbnailUrl,
          connection: product.connection,
          variants: [product],
        });
      }
    }
    return [...groups.values()].map((group) => ({
      ...group,
      variants: [...group.variants].sort((left, right) =>
        left.externalSku.localeCompare(right.externalSku, 'id')
      ),
    }));
  }, [products]);

  const productHppSummary = useMemo(() => {
    const configured = products.filter((product) => product.currentCost !== null).length;
    return {
      configured,
      missing: products.length - configured,
    };
  }, [products]);

  const visibleOrderStatusOptions = useMemo(() => {
    if (!orderStatus || orderStatusOptions.some((option) => option.value === orderStatus)) {
      return orderStatusOptions;
    }
    return [{ value: orderStatus, count: 0 }, ...orderStatusOptions];
  }, [orderStatus, orderStatusOptions]);

  const storeOptions = useMemo(
    () =>
      connections
        .filter((connection) => connection.platform === selectedPlatform)
        .sort((left, right) => left.shopName.localeCompare(right.shopName, 'id')),
    [connections, selectedPlatform]
  );
  const hasShopeeConnection = useMemo(
    () =>
      connections.some(
        (connection) => connection.platform === 'SHOPEE' && connection.status !== 'REVOKED'
      ),
    [connections]
  );

  const hasOrderFilters = Boolean(
    orderSearchInput || orderSearch || orderStatus || orderProfit || orderPayment
  );

  useEffect(() => {
    if (capabilitiesLoading || !canUseMarketplace) return;
    // Data loading is intentionally tied to the selected accounting period.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadData();
  }, [canUseMarketplace, capabilitiesLoading, loadData]);

  useEffect(() => {
    if (capabilitiesLoading || !canUseMarketplace) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadOrders();
  }, [canUseMarketplace, capabilitiesLoading, loadOrders]);

  useEffect(() => {
    if (
      !capabilitiesLoading &&
      canUseMarketplace &&
      tab === 'fulfillment' &&
      isSuperAdmin
    ) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      void loadFulfillment();
    }
  }, [
    canUseMarketplace,
    capabilitiesLoading,
    isSuperAdmin,
    loadFulfillment,
    tab,
  ]);

  useEffect(() => {
    const nextSearch = orderSearchInput.trim();
    if (nextSearch === orderSearch) return;
    const timer = window.setTimeout(() => {
      setOrderSearch(nextSearch);
      setOrdersPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [orderSearchInput, orderSearch]);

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

  const syncConnection = async (connectionId: string, range = syncRange) => {
    setBusy(`sync-${connectionId}`);
    setError(null);
    setSyncSummary(null);
    const resources = [
      { key: 'PRODUCTS', label: 'Produk' },
      { key: 'ORDERS', label: 'Pesanan' },
      { key: 'FINANCE', label: 'Keuangan' },
      { key: 'ADS', label: 'Iklan' },
    ] as const;
    const failures: string[] = [];
    const warnings: string[] = [];
    const rangePayload = {
      from: range.from.toISOString(),
      to: range.to.toISOString(),
    };
    const syncStartedIso = new Date().toISOString();
    const ordersSnapshotAt = ordersSnapshotAtRef.current ?? syncStartedIso;
    const shopName =
      connections.find((connection) => connection.id === connectionId)?.shopName ?? 'Toko';
    const rangeFormat: Intl.DateTimeFormatOptions = {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    };
    const rangeLabel = `${range.from.toLocaleDateString('id-ID', rangeFormat)} – ${range.to.toLocaleDateString('id-ID', rangeFormat)}`;
    const startedAt = Date.now();
    const stepStatus: SyncLoadingState['resources'] = resources.map((resource) => ({
      key: resource.key,
      label: resource.label,
      status: 'pending',
    }));
    const patchLoading = (
      activeKey: string,
      detail: string,
      options?: { doneKey?: string; warnKey?: string }
    ) => {
      for (const step of stepStatus) {
        if (options?.doneKey && step.key === options.doneKey) {
          step.status = 'done';
          continue;
        }
        if (options?.warnKey && step.key === options.warnKey) {
          step.status = 'warn';
          continue;
        }
        if (step.key === activeKey) {
          step.status = 'active';
          continue;
        }
        // Keep prior done/warn; only demote leftover active → done when moving on.
        if (step.status === 'active') step.status = 'done';
      }
      setSyncLoading({
        shopName,
        rangeLabel,
        startedAt,
        activeLabel: resources.find((item) => item.key === activeKey)?.label ?? activeKey,
        detail,
        resources: stepStatus.map((step) => ({ ...step })),
      });
    };
    const stats: Record<string, SyncResourceStat> = Object.fromEntries(
      resources.map((resource) => [
        resource.key,
        { key: resource.key, label: resource.label.toLowerCase(), fetched: 0, created: 0, updated: 0 },
      ])
    );
    const fetchOrderTotal = async () => {
      try {
        const params = new URLSearchParams({
          from: rangePayload.from,
          to: rangePayload.to,
          connectionId,
          pageSize: '1',
        });
        const response = await fetch(`/api/marketplace/orders?${params}`);
        const body = await response.json().catch(() => null);
        return typeof body?.pagination?.total === 'number' ? body.pagination.total : null;
      } catch {
        return null;
      }
    };
    try {
      patchLoading('PRODUCTS', 'Menyiapkan sinkronisasi…');
      const totalBefore = await fetchOrderTotal();
      for (const resource of resources) {
        let guard = 0;
        let hasMore = true;
        let fromCursor = rangePayload.from;
        let pageCursor: string | undefined;
        let resourceFailed = false;
        patchLoading(resource.key, `Mengambil data ${resource.label.toLowerCase()}…`);
        while (hasMore && guard < 60) {
          patchLoading(
            resource.key,
            guard > 0
              ? `Melanjutkan ${resource.label.toLowerCase()} (bagian ${guard + 1})…`
              : `Mengambil data ${resource.label.toLowerCase()}…`
          );
          const controller = new AbortController();
          // Finance can require several API pages; keep it above the route's
          // 60-second server limit so the browser does not cancel it first.
          const timeoutMs = resource.key === 'FINANCE' ? 75_000 : 90_000;
          const timer = window.setTimeout(() => controller.abort(), timeoutMs);
          let response: Response;
          try {
            response = await fetch('/api/marketplace/sync', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                connectionId,
                resource: resource.key,
                ...(resource.key === 'PRODUCTS'
                  ? (pageCursor ? { cursor: pageCursor } : {})
                  : {
                      from: fromCursor,
                      to: rangePayload.to,
                      ...(pageCursor ? { cursor: pageCursor } : {}),
                    }),
              }),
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
            patchLoading(resource.key, message, { warnKey: resource.key });
            resourceFailed = true;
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
            patchLoading(resource.key, message, { warnKey: resource.key });
            resourceFailed = true;
            break;
          }
          const result = Array.isArray(body?.results) ? body.results[0] : null;
          if (result) {
            const stat = stats[resource.key];
            stat.fetched += Number(result.fetched) || 0;
            stat.created += Number(result.created) || 0;
            stat.updated += Number(result.updated) || 0;
          }
          if (result?.warning) {
            warnings.push(`${resource.label}: ${result.warning}`);
            patchLoading(resource.key, result.warning, { warnKey: resource.key });
            resourceFailed = true;
            break;
          }
          const nextFrom = typeof result?.nextFrom === 'string' ? result.nextFrom : undefined;
          const nextCursor = typeof result?.nextCursor === 'string' ? result.nextCursor : undefined;
          if (nextFrom) {
            fromCursor = result.nextFrom;
            pageCursor = undefined;
          } else if (nextCursor) {
            pageCursor = nextCursor;
          }
          hasMore = Boolean(result?.hasMore);
          if (hasMore && !nextFrom && !nextCursor) {
            const message = 'Server tidak mengirim cursor kelanjutan sinkronisasi';
            warnings.push(`${resource.label}: ${message}`);
            patchLoading(resource.key, message, { warnKey: resource.key });
            resourceFailed = true;
            break;
          }
          guard += 1;
        }
        if (hasMore && guard >= 60 && !resourceFailed) {
          const message = 'Batas kelanjutan sinkronisasi tercapai. Jalankan ulang untuk melanjutkan.';
          warnings.push(`${resource.label}: ${message}`);
          patchLoading(resource.key, message, { warnKey: resource.key });
          resourceFailed = true;
        }
        if (!resourceFailed) {
          const stat = stats[resource.key];
          patchLoading(
            resource.key,
            `${stat.fetched} diambil · ${stat.created} baru · ${stat.updated} diperbarui`,
            { doneKey: resource.key }
          );
        }
      }
      patchLoading('ADS', 'Menyusun ringkasan…', { doneKey: 'ADS' });
      const totalAfter = await fetchOrderTotal();
      let newOrders: Order[] = [];
      let unseenOrderCount = 0;
      try {
        const params = new URLSearchParams({
          from: rangePayload.from,
          to: rangePayload.to,
          connectionId,
          pageSize: '100',
          createdSince: ordersSnapshotAt,
        });
        const response = await fetch(`/api/marketplace/orders?${params}`);
        const body = await response.json().catch(() => null);
        if (Array.isArray(body?.orders)) {
          newOrders = body.orders as Order[];
          unseenOrderCount =
            typeof body?.pagination?.total === 'number'
              ? body.pagination.total
              : newOrders.length;
        }
      } catch {
        // The summary modal can render without the detail rows.
      }
      const reconciledOrders = reconcileNewOrderSummary({
        createdDuringSync: stats.ORDERS.created,
        unseenSinceLastView: unseenOrderCount,
        unseenOrders: newOrders,
      });
      const summaryResources = resources.map((resource) => ({
        ...stats[resource.key],
        ...(resource.key === 'ORDERS' ? { created: reconciledOrders.count } : {}),
      }));
      await refreshMarketplaceData();
      setSyncSummary({
        shopName,
        rangeLabel,
        resources: summaryResources,
        totalBefore,
        totalAfter,
        newOrders: reconciledOrders.orders,
        newOrderCount: reconciledOrders.count,
        warnings,
        failures,
      });
      if (failures.length > 0) {
        setError(`Sebagian gagal — ${failures.join('; ')}`);
      }
    } catch (syncError) {
      setError(syncError instanceof Error ? syncError.message : 'Sinkronisasi gagal');
    } finally {
      setSyncLoading(null);
      setBusy(null);
    }
  };

  const syncSelectedPlatform = async () => {
    const targets = connections.filter((connection) => connection.platform === selectedPlatform);
    if (!targets.length) {
      setError(`Belum ada koneksi ${platformLabel(selectedPlatform)} yang aktif.`);
      return;
    }
    for (const connection of targets) {
      await syncConnection(connection.id, syncRange);
    }
  };

  useEffect(() => {
    if (!syncLoading) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setSyncElapsed(0);
      return;
    }
    const tick = () =>
      setSyncElapsed(Math.max(0, Math.floor((Date.now() - syncLoading.startedAt) / 1000)));
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [syncLoading]);

  useEffect(() => {
    if (!costToast) return;
    const timer = window.setTimeout(() => setCostToast(null), 3200);
    return () => window.clearTimeout(timer);
  }, [costToast]);

  const isCostDirty = (product: MarketplaceProduct) => {
    const draft = costDrafts[product.id];
    if (draft === undefined) return false;
    const next = Number(parseInputCurrency(draft));
    if (!Number.isFinite(next) || next < 0) return false;
    const saved = product.currentCost == null ? 0 : Number(product.currentCost);
    return next !== saved;
  };

  const disconnect = async (connection: Connection) => {
    if (
      !window.confirm(
        `Putuskan ${connection.shopName}? Semua pesanan, produk, iklan, dan ringkasan dari toko ini akan dihapus.`
      )
    ) {
      return;
    }
    setBusy(`disconnect-${connection.id}`);
    const response = await fetch(`/api/marketplace/connections/${connection.id}`, {
      method: 'DELETE',
    });
    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      setError(body.error || 'Gagal memutus koneksi');
    }
    await refreshMarketplaceData();
    setBusy(null);
  };

  const saveCost = async (product: MarketplaceProduct) => {
    if (!isCostDirty(product) || busy === `cost-${product.id}`) return;
    const unitCost = Number(parseInputCurrency(costDrafts[product.id] ?? ''));
    if (!Number.isFinite(unitCost) || unitCost < 0) {
      setCostToast({ type: 'error', message: 'HPP harus berupa angka positif' });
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
          effectiveFrom: localDateString(syncRange.from),
        }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(body?.error || 'Gagal menyimpan HPP');
      }
      setProducts((current) =>
        current.map((entry) =>
          entry.id === product.id
            ? { ...entry, currentCost: unitCost, costEffectiveFrom: localDateString(syncRange.from) }
            : entry
        )
      );
      setCostDrafts((current) => ({
        ...current,
        [product.id]: parseInputCurrency(String(unitCost)),
      }));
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
      const recalculated =
        Number(body?.recalculated?.ordersUpdated) || updatedOrders.length;
      setCostToast({
        type: 'success',
        message:
          recalculated > 0
            ? `HPP tersimpan · ${recalculated} pesanan diperbarui`
            : 'HPP berhasil disimpan',
      });
    } catch (saveError) {
      setCostToast({
        type: 'error',
        message: saveError instanceof Error ? saveError.message : 'Gagal menyimpan HPP',
      });
    } finally {
      setBusy(null);
    }
  };

  const exportData = async () => {
    if (!overview) return;
    setBusy('export');
    const { exportMarketplaceExcel } = await import('@/lib/marketplace/export');
    await exportMarketplaceExcel({
      period: `${localDateString(syncRange.from)}_${localDateString(syncRange.to)}`,
      orders: orders.map((order) => ({
        ...order,
        status: orderStatusLabel(order),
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

  if (capabilitiesLoading) {
    return (
      <div className="marketplace-page">
        <div className="page-header marketplace-header">
          <div>
            <h1 className="page-title">Marketplace</h1>
            <p className="page-subtitle">Memeriksa akses plan Anda…</p>
          </div>
        </div>
        <div className="glass-card feature-locked-preview">
          <Loader2 size={28} className="spin" aria-label="Memuat" />
        </div>
      </div>
    );
  }

  if (!canUseMarketplace) {
    return (
      <div className="marketplace-page">
        <div className="page-header marketplace-header">
          <div>
            <h1 className="page-title">Marketplace</h1>
            <p className="page-subtitle">
              Pantau penjualan, biaya, dan laba toko online dari satu tempat.
            </p>
          </div>
        </div>

        <UpgradePrompt
          message="Marketplace terkunci pada plan Free. Upgrade ke Pro atau Business untuk menghubungkan toko dan menyinkronkan data penjualan."
          upgradePlan="PRO"
        />

        <div className="glass-card feature-locked-preview">
          <div className="feature-locked-preview-icon" aria-hidden="true">
            <ShoppingBag size={28} />
          </div>
          <h2>Buka analisis Marketplace</h2>
          <p>
            Hubungkan toko online Anda untuk melihat laba bersih setelah biaya
            marketplace, HPP, dan iklan.
          </p>
          <ul>
            <li>Integrasi TikTok Shop dan Shopee</li>
            <li>Sinkronisasi pesanan, produk, biaya, dan iklan</li>
            <li>Perhitungan laba bersih dan margin otomatis</li>
            <li>Analisis tren penjualan dan ekspor laporan</li>
          </ul>
        </div>
      </div>
    );
  }

  const totals = overview?.totals ?? EMPTY_TOTALS;
  const totalSales = Math.max(0, totals.grossSales - totals.sellerDiscount);
  const marketplaceCosts = totals.marketplaceFees + totals.shippingCosts;
  const marketplaceCostRate = totalSales > 0 ? (marketplaceCosts / totalSales) * 100 : null;
  const hppRate = totals.netRevenue > 0 ? (totals.costOfGoods / totals.netRevenue) * 100 : null;
  const marketplaceCostBreakdownLines: FinancialBreakdownLine[] = [
    ...(totals.marketplaceFeeBreakdown ?? []).map((fee) => ({
      label: fee.label,
      value: fee.amount,
      operation: 'subtract' as const,
    })),
    ...(totals.shippingCosts > 0
      ? [{
          label: 'Ongkir ditanggung penjual',
          value: totals.shippingCosts,
          operation: 'subtract' as const,
        }]
      : []),
  ];
  if (marketplaceCostBreakdownLines.length === 0) {
    marketplaceCostBreakdownLines.push({
      label: 'Belum ada potongan tercatat',
      value: 0,
      operation: 'result',
    });
  }
  const netProfitBreakdownLines: FinancialBreakdownLine[] = [
    { label: 'Pendapatan sebelum HPP', value: totals.netRevenue, operation: 'result' },
    { label: 'HPP', value: totals.costOfGoods, operation: 'subtract' },
    { label: 'Laba sebelum iklan', value: totals.profitBeforeAds, operation: 'result', divider: true },
    { label: 'Biaya iklan', value: totals.adSpend, operation: 'subtract' },
  ];
  const fulfillmentRangeLabel = formatOrderDateRange(syncRange);
  const fulfillmentStatusLabel =
    fulfillmentStatus === 'ready_to_ship'
      ? 'Siap Dikirim'
      : fulfillmentStatus === 'awaiting_collection'
        ? 'Menunggu Kurir'
        : 'Siap Dikirim + Menunggu Kurir';

  return (
    <div className="marketplace-page">
      <div className="page-header marketplace-header">
        <div>
          <h1 className="page-title">Marketplace</h1>
          <p className="page-subtitle">
            Laba pesanan dan performa {platformLabel(selectedPlatform)}.
          </p>
        </div>
        <div className="marketplace-header-actions">
          <div className="marketplace-sync-controls">
            <SyncDateRangePicker
              value={syncRange}
              onChange={(next) => {
                setSyncRange(next);
                setOrdersPage(1);
              }}
              disabled={Boolean(busy?.startsWith('sync-'))}
            />
            <label className="marketplace-store-filter">
              <span className="marketplace-store-filter-label">Toko</span>
              <select
                className="form-select marketplace-store-filter-select"
                value={selectedConnectionId}
                onChange={(event) => {
                  setSelectedConnectionId(event.target.value);
                  setOrdersPage(1);
                }}
                aria-label="Pilih toko marketplace"
              >
                <option value="">Semua toko</option>
                {storeOptions.map((connection) => (
                  <option key={connection.id} value={connection.id}>
                    {connection.shopName}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <DashboardHeaderActions>
            <button
              className="btn btn-primary"
              onClick={() => void syncSelectedPlatform()}
              disabled={Boolean(busy?.startsWith('sync-'))}
            >
              <RefreshCw size={17} className={busy?.startsWith('sync-') ? 'spin' : ''} />
              <span
                className="dashboard-header-action-label"
                data-mobile-label={busy?.startsWith('sync-') ? 'Sinkron…' : 'Sinkron'}
              >
                {busy?.startsWith('sync-') ? 'Menyinkronkan…' : 'Sinkronisasi Data'}
              </span>
            </button>
            <details className="dashboard-header-menu">
              <summary className="btn btn-secondary" aria-label="Aksi marketplace lainnya">
                <Download size={17} /> <span className="dashboard-header-action-label">Lainnya</span>
              </summary>
              <div className="dashboard-header-menu-popover">
                <button
                  type="button"
                  className="dashboard-header-menu-item"
                  onClick={(event) => {
                    event.currentTarget.closest('details')?.removeAttribute('open');
                    exportData();
                  }}
                  disabled={!overview || busy === 'export'}
                >
                  <Download size={17} /> {busy === 'export' ? 'Menyiapkan…' : 'Export data'}
                </button>
              </div>
            </details>
          </DashboardHeaderActions>
        </div>
      </div>

      {error ? (
        <div className="alert alert-danger marketplace-alert">
          <span>{error}</span>
          <button className="btn btn-secondary btn-sm" onClick={() => void refreshMarketplaceData()}>Coba lagi</button>
        </div>
      ) : null}
      <div className="marketplace-navigation">
        <div className="tabs marketplace-tabs" role="tablist" aria-label="Navigasi marketplace">
          {[
            { value: 'overview' as const, label: 'Ringkasan', Icon: BarChart3 },
            { value: 'orders' as const, label: 'Pesanan', Icon: ShoppingBag },
            ...(isSuperAdmin
              ? [{ value: 'fulfillment' as const, label: 'Hitung SKU', Icon: Calculator }]
              : []),
            { value: 'products' as const, label: 'Produk & HPP', Icon: Package },
            { value: 'ads' as const, label: 'Iklan', Icon: TrendingUp },
            { value: 'integrations' as const, label: 'Integrasi', Icon: Link2 },
          ].map(({ value, label, Icon }) => (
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
        <div className="marketplace-platform-control">
          <span className="marketplace-platform-label">Data dari</span>
          <div className="marketplace-platform-filter" role="group" aria-label="Pilih sumber data marketplace">
            {(['TIKTOK_SHOP', 'SHOPEE'] as const).map((platform) => (
              <button
                key={platform}
                type="button"
                className={`btn btn-sm ${selectedPlatform === platform ? 'btn-primary' : 'btn-secondary'}${platform === 'SHOPEE' && !hasShopeeConnection ? ' is-coming-soon' : ''}`}
                onClick={() => {
                  setSelectedPlatform(platform);
                  setSelectedConnectionId('');
                  setOrdersPage(1);
                }}
                aria-pressed={selectedPlatform === platform}
                aria-label={platform === 'SHOPEE' && !hasShopeeConnection ? `${platformLabel(platform)} - Coming Soon` : platformLabel(platform)}
                disabled={platform === 'SHOPEE' && !hasShopeeConnection}
                title={platform === 'SHOPEE' && !hasShopeeConnection ? 'Integrasi Shopee sedang menunggu onboarding Open Shopee' : undefined}
              >
                <MarketplacePlatformLogo platform={platform} compact />
                {platformLabel(platform)}
                {platform === 'SHOPEE' && !hasShopeeConnection ? (
                  <span className="marketplace-platform-coming-soon">Soon</span>
                ) : null}
              </button>
            ))}
          </div>
        </div>
      </div>

      {loading ? (
        <div className="glass-card-static marketplace-profit-flow marketplace-profit-flow-loading skeleton" />
      ) : tab === 'overview' ? (
        <>
          <section className="glass-card-static marketplace-profit-flow" aria-labelledby="marketplace-profit-flow-title">
            <div className="marketplace-section-heading">
              <div>
                <h2 id="marketplace-profit-flow-title">Alur laba</h2>
                <p>Penjualan dikurangi biaya marketplace, HPP, dan iklan.</p>
              </div>
            </div>
            <div className="marketplace-profit-flow-steps">
              <ProfitFlowStep
                label="Penjualan"
                value={formatCurrency(totalSales)}
                meta={`${totals.orderCount} pesanan`}
                tone="sales"
              />
              <ProfitFlowStep
                label="− Biaya marketplace"
                value={`−${formatCurrency(marketplaceCosts)}`}
                meta={marketplaceCostRate == null ? 'Belum ada biaya' : `${formatPercentage(marketplaceCostRate)} dari penjualan`}
                tone="cost"
                detail={
                  <FinancialBreakdown
                    title="Potongan marketplace"
                    description="Rincian biaya platform dan ongkir yang mengurangi pendapatan."
                    lines={marketplaceCostBreakdownLines}
                    totalLabel="Total biaya marketplace"
                    totalValue={marketplaceCosts}
                    totalOperation="subtract"
                    tone="cost"
                    estimated={(totals.marketplaceFeeBreakdown ?? []).some((fee) => /estimasi/i.test(fee.label))}
                    ariaLabel="Lihat rincian biaya marketplace"
                  />
                }
              />
              <ProfitFlowStep
                label="= Pendapatan diterima"
                value={formatCurrency(totals.netRevenue)}
                meta="Setelah biaya marketplace"
                tone="subtotal"
              />
              <ProfitFlowStep
                label="− HPP"
                value={`−${formatCurrency(totals.costOfGoods)}`}
                meta={hppRate == null ? 'Belum ada HPP tercatat' : `${formatPercentage(hppRate)} dari pendapatan diterima`}
                tone="cost"
              />
              <ProfitFlowStep
                label="− Biaya iklan"
                value={`−${formatCurrency(totals.adSpend)}`}
                meta={totals.adSpend > 0 ? `ROAS ${totals.roas?.toFixed(2) ?? '—'}x` : 'Belum ada data iklan'}
                tone="ads"
              />
              <ProfitFlowStep
                label="= Laba bersih"
                value={formatCurrency(totals.profitAfterAds)}
                meta={`Margin ${totals.marginPercent?.toFixed(1) ?? '—'}%`}
                tone={totals.profitAfterAds >= 0 ? 'profit' : 'loss'}
                detail={
                  <FinancialBreakdown
                    title="Dari pendapatan ke laba"
                    description="Pendapatan sebelum HPP sudah memperhitungkan potongan marketplace."
                    lines={netProfitBreakdownLines}
                    totalLabel="Laba bersih"
                    totalValue={totals.profitAfterAds}
                    totalOperation="result"
                    tone={totals.profitAfterAds >= 0 ? 'profit' : 'loss'}
                    ariaLabel="Lihat rincian perhitungan laba bersih"
                  />
                }
              />
            </div>
          </section>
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
          <div className="marketplace-orders-toolbar" aria-label="Filter pesanan">
            <label className="form-input-with-icon marketplace-order-search">
              <Search size={16} className="form-input-icon" aria-hidden />
              <input
                className="form-input"
                type="search"
                value={orderSearchInput}
                onChange={(event) => setOrderSearchInput(event.target.value)}
                placeholder="Cari nomor pesanan, produk, atau SKU"
                aria-label="Cari pesanan, produk, atau SKU"
              />
            </label>
            <div className="marketplace-order-filters">
              <label className="marketplace-order-filter">
                <span>Status pesanan</span>
                <select
                  className="form-input"
                  value={orderStatus}
                  onChange={(event) => {
                    setOrderStatus(event.target.value);
                    setOrdersPage(1);
                  }}
                >
                  <option value="">Semua status</option>
                  {visibleOrderStatusOptions.map((option) => (
                    <option key={option.value} value={option.value}>
                      {orderStatusFilterLabel(option.value)} ({option.count})
                    </option>
                  ))}
                </select>
              </label>
              <label className="marketplace-order-filter">
                <span>Laba/rugi</span>
                <select
                  className="form-input"
                  value={orderProfit}
                  onChange={(event) => {
                    setOrderProfit(event.target.value);
                    setOrdersPage(1);
                  }}
                >
                  <option value="">Semua hasil</option>
                  <option value="profit">Untung</option>
                  <option value="loss">Rugi</option>
                  <option value="break_even">Impas / belum ada laba</option>
                </select>
              </label>
              <label className="marketplace-order-filter">
                <span>Pembayaran</span>
                <select
                  className="form-input"
                  value={orderPayment}
                  onChange={(event) => {
                    setOrderPayment(event.target.value);
                    setOrdersPage(1);
                  }}
                >
                  <option value="">Semua pembayaran</option>
                  <option value="cod">COD</option>
                  <option value="non_cod">Non-COD</option>
                </select>
              </label>
            </div>
            {hasOrderFilters ? (
              <button
                type="button"
                className="btn btn-ghost btn-sm marketplace-order-filter-reset"
                onClick={() => {
                  setOrderSearchInput('');
                  setOrderSearch('');
                  setOrderStatus('');
                  setOrderProfit('');
                  setOrderPayment('');
                  setOrdersPage(1);
                }}
              >
                <X size={15} /> Reset
              </button>
            ) : null}
          </div>
          {orders.length ? (
            <div className="marketplace-table-wrap" aria-busy={ordersLoading}>
              <table className="data-table marketplace-orders-table">
                <thead><tr><th>Pesanan</th><th>SKU</th><th>Status</th><th>Total pendapatan</th><th>Total biaya</th><th>HPP</th><th>Laba</th></tr></thead>
                <tbody>{orders.map((order) => {
                  // Mirror Seller Center: Total Pendapatan = after seller discount (not product list price).
                  const totalPendapatan = Math.max(0, order.grossSales - order.sellerDiscount);
                  const isCancelledOrder = order.status.trim().toUpperCase() === 'CANCELLED';
                  // Mirror Seller Center / FinKami "Total Biaya": marketplace fees + seller shipping.
                  // Prefer Finance/unsettled est_*; shop-average only as last-resort display.
                  const financeTotalBiaya = order.marketplaceFee + order.sellerShippingCost;
                  const fallbackTotalBiaya =
                    order.estimatedMarketplaceFee != null
                      ? order.estimatedMarketplaceFee + order.sellerShippingCost
                      : null;
                  const totalBiaya =
                    financeTotalBiaya > 0 ? financeTotalBiaya : fallbackTotalBiaya;
                  const totalBiayaPercentage =
                    !isCancelledOrder && totalBiaya != null && totalBiaya > 0 && totalPendapatan > 0
                      ? (totalBiaya / totalPendapatan) * 100
                      : null;
                  const usesEstimatedFee = orderShowsFeeEstimate(order);
                  const displayedProfit = usesEstimatedFee
                    ? (order.estimatedProfitBeforeAds ?? order.profitBeforeAds)
                    : order.profitBeforeAds;
                  const displayedMarketplaceFee =
                    financeTotalBiaya > 0
                      ? order.marketplaceFee
                      : (order.estimatedMarketplaceFee ?? 0);
                  const orderCostBreakdownLines: FinancialBreakdownLine[] = [
                    ...reconcileMarketplaceFeeBreakdown({
                      fees: order.fees ?? [],
                      total: displayedMarketplaceFee,
                      fallbackLabel: usesEstimatedFee
                        ? 'Estimasi potongan marketplace'
                        : 'Biaya marketplace lainnya',
                    }).map((fee) => ({
                      label: fee.label,
                      value: fee.amount,
                      operation: 'subtract' as const,
                    })),
                    ...(order.sellerShippingCost > 0
                      ? [{
                          label: 'Ongkir ditanggung penjual',
                          value: order.sellerShippingCost,
                          operation: 'subtract' as const,
                        }]
                      : []),
                  ];
                  const revenueBeforeHpp = displayedProfit + order.costOfGoods;
                  const orderProfitBreakdown = (
                    <FinancialBreakdown
                      title="Dari pendapatan ke laba"
                      description="Nilai sebelum HPP dan hasil laba pesanan ini."
                      lines={[
                        {
                          label: 'Pendapatan sebelum HPP',
                          value: revenueBeforeHpp,
                          operation: 'result',
                        },
                        {
                          label: 'HPP',
                          value: order.costOfGoods,
                          operation: 'subtract',
                        },
                      ]}
                      totalLabel="Laba"
                      totalValue={displayedProfit}
                      totalOperation="result"
                      tone={displayedProfit >= 0 ? 'profit' : 'loss'}
                      estimated={usesEstimatedFee}
                      ariaLabel={`Lihat rincian laba pesanan ${order.orderNumber || order.id}`}
                    />
                  );
                  return (
                  <tr key={order.id} className={isCancelledOrder ? 'is-cancelled' : undefined}>
                    <td className="marketplace-order-details" data-label="Pesanan">
                      <div className="marketplace-order-id-row">
                        <strong>{order.orderNumber || order.id}</strong>
                        {order.isCod ? (
                          <span className="marketplace-cod-chip" title="Bayar di tempat">
                            COD
                          </span>
                        ) : null}
                      </div>
                      <small className="marketplace-order-meta">
                        {new Date(order.orderedAt).toLocaleDateString('id-ID')} · {order.items[0]?.name || 'Produk'}
                      </small>
                      <small className="marketplace-order-shop">{order.connection.shopName}</small>
                    </td>
                    <td data-label="SKU">
                      <div className="marketplace-order-sku-list">
                        {order.items.map((item, index) => (
                          <span className="marketplace-order-sku" key={`${item.externalSku ?? item.name}-${index}`}>
                            {item.externalSku || 'Tanpa SKU'} × {item.quantity}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="marketplace-order-status" data-label="Status">
                      <span className={`badge ${orderStatusClass(order)}`}>{orderStatusLabel(order)}</span>
                      {order.settledAt ? (
                        <small>Cair {new Date(order.settledAt).toLocaleDateString('id-ID')}</small>
                      ) : null}
                    </td>
                    <td className="currency marketplace-order-money" data-label="Total pendapatan">
                      {isCancelledOrder ? <span className="marketplace-empty-value">—</span> : formatCurrency(totalPendapatan)}
                    </td>
                    <td className="currency marketplace-order-money" data-label="Total biaya">
                      {totalBiaya != null && totalBiaya > 0 ? (
                        <span className="marketplace-money-stack">
                          <span className="marketplace-money-primary">
                            <span>{formatCurrency(totalBiaya)}</span>
                            <FinancialBreakdown
                              title="Rincian total biaya"
                              description="Potongan marketplace dan ongkir untuk pesanan ini."
                              lines={orderCostBreakdownLines}
                              totalLabel="Total biaya"
                              totalValue={totalBiaya}
                              totalOperation="subtract"
                              tone="cost"
                              estimated={usesEstimatedFee}
                              ariaLabel={`Lihat rincian biaya pesanan ${order.orderNumber || order.id}`}
                            />
                          </span>
                          {(usesEstimatedFee || totalBiayaPercentage != null) ? (
                            <span className="marketplace-money-meta">
                              {usesEstimatedFee ? <span className="marketplace-estimate-note">Estimasi</span> : null}
                              {totalBiayaPercentage != null ? (
                                <span className="marketplace-fee-percent">
                                  {formatPercentage(totalBiayaPercentage)} potongan
                                </span>
                              ) : null}
                            </span>
                          ) : null}
                        </span>
                      ) : isCancelledOrder ? (
                        <span className="marketplace-empty-value">—</span>
                      ) : (
                        <>
                          {formatCurrency(0)}
                          <small>Belum tersedia — sync ulang (Finance)</small>
                        </>
                      )}
                    </td>
                    <td className="currency marketplace-order-money" data-label="HPP">
                      {isCancelledOrder ? <span className="marketplace-empty-value">—</span> : formatCurrency(order.costOfGoods)}
                    </td>
                    <td
                      className={`currency marketplace-order-money ${
                        !isCancelledOrder && displayedProfit >= 0
                          ? 'marketplace-positive'
                          : !isCancelledOrder
                            ? 'marketplace-negative'
                            : ''
                      }`}
                      data-label="Laba"
                    >
                      {isCancelledOrder ? (
                        <span className="marketplace-empty-value">—</span>
                      ) : usesEstimatedFee ? (
                        <span className="marketplace-money-stack">
                          <span className="marketplace-money-primary">
                            <span>{formatCurrency(displayedProfit)}</span>
                            {orderProfitBreakdown}
                          </span>
                          <span className="marketplace-estimate-note">Estimasi</span>
                        </span>
                      ) : (
                        <span className="marketplace-money-primary">
                          <span>{formatCurrency(displayedProfit)}</span>
                          {orderProfitBreakdown}
                        </span>
                      )}
                    </td>
                  </tr>
                  );
                })}</tbody>
              </table>
            </div>
          ) : (
            <EmptyState
              title={hasOrderFilters ? 'Pesanan tidak ditemukan' : 'Belum ada pesanan'}
              copy={
                hasOrderFilters
                  ? 'Coba ubah kata kunci atau filter pesanan.'
                  : 'Pesanan akan muncul setelah toko berhasil disinkronkan.'
              }
            />
          )}
          {ordersPagination && ordersPagination.pages > 1 ? (
            <div className="marketplace-pagination">
              <button
                className="btn btn-secondary btn-sm"
                onClick={() => setOrdersPage((current) => Math.max(1, current - 1))}
                disabled={ordersPage <= 1 || ordersLoading}
              >
                Sebelumnya
              </button>
              <span>
                Halaman {ordersPagination.page} dari {ordersPagination.pages} · {ordersPagination.total} pesanan
              </span>
              <button
                className="btn btn-secondary btn-sm"
                onClick={() => setOrdersPage((current) => Math.min(ordersPagination.pages, current + 1))}
                disabled={ordersPage >= ordersPagination.pages || ordersLoading}
              >
                Berikutnya
              </button>
            </div>
          ) : null}
        </div>
      ) : tab === 'fulfillment' && isSuperAdmin ? (
        <div className="glass-card-static marketplace-table-card marketplace-fulfillment">
          <div className="marketplace-section-heading marketplace-fulfillment-heading">
            <div>
              <span className="marketplace-super-admin-label">Khusus super admin</span>
              <h2>Hitung kebutuhan kiriman</h2>
              <p>
                Mengikuti tanggal pesanan pada rentang data marketplace yang dipilih.
              </p>
            </div>
            <div className="marketplace-fulfillment-toolbar" aria-label="Filter hitung SKU">
              <div className="marketplace-order-filter marketplace-fulfillment-range-filter">
                <span>Rentang tanggal pesanan</span>
                <SyncDateRangePicker
                  value={syncRange}
                  onChange={(next) => {
                    setSyncRange(next);
                    setOrdersPage(1);
                  }}
                  disabled={fulfillmentLoading}
                />
              </div>
              <label className="marketplace-order-filter">
                <span>Status pesanan</span>
                <select
                  className="form-input"
                  value={fulfillmentStatus}
                  onChange={(event) =>
                    setFulfillmentStatus(event.target.value as FulfillmentStatusFilter)
                  }
                >
                  <option value="all">Semua status pengiriman</option>
                  <option value="ready_to_ship">Siap Dikirim</option>
                  <option value="awaiting_collection">Menunggu Kurir</option>
                </select>
              </label>
              <button
                type="button"
                className="btn btn-secondary btn-sm marketplace-fulfillment-refresh"
                onClick={() => void loadFulfillment()}
                disabled={fulfillmentLoading}
              >
                <RefreshCw size={15} className={fulfillmentLoading ? 'spin' : ''} />
                Hitung ulang
              </button>
            </div>
          </div>

          {fulfillmentError ? (
            <div className="alert alert-danger marketplace-alert">
              <span>{fulfillmentError}</span>
              <button
                className="btn btn-secondary btn-sm"
                onClick={() => void loadFulfillment()}
              >
                Coba lagi
              </button>
            </div>
          ) : null}

          {fulfillmentLoading && !fulfillmentSummary ? (
            <div className="marketplace-fulfillment-loading">
              <Loader2 size={20} className="spin" />
              Menghitung SKU…
            </div>
          ) : fulfillmentSummary?.orderCount ? (
            <div aria-busy={fulfillmentLoading}>
              <div className="marketplace-fulfillment-metrics">
                <div className="marketplace-fulfillment-metric is-primary">
                  <span>Pesanan dihitung</span>
                  <strong>{formatQuantity(fulfillmentSummary.orderCount)}</strong>
                  <small>{fulfillmentStatusLabel}</small>
                </div>
                <div className="marketplace-fulfillment-metric">
                  <span>Total paket / item</span>
                  <strong>{formatQuantity(fulfillmentSummary.itemQuantity)}</strong>
                  <small>Dari seluruh baris SKU</small>
                </div>
                <div className="marketplace-fulfillment-metric">
                  <span>Varian SKU</span>
                  <strong>{formatQuantity(fulfillmentSummary.skus.length)}</strong>
                  <small>SKU berbeda</small>
                </div>
                <div
                  className={`marketplace-fulfillment-metric ${
                    fulfillmentSummary.unparsedSkuCount ? 'is-warning' : 'is-ready'
                  }`}
                >
                  <span>SKU perlu dicek</span>
                  <strong>{formatQuantity(fulfillmentSummary.unparsedSkuCount)}</strong>
                  <small>
                    {fulfillmentSummary.unparsedSkuCount
                      ? 'Format belum bisa diurai'
                      : 'Semua SKU berhasil diurai'}
                  </small>
                </div>
              </div>

              <section className="marketplace-fulfillment-components">
                <div className="marketplace-section-heading">
                  <div>
                    <h2>Total isi pesanan</h2>
                    <p>Jumlah akhir yang perlu disiapkan berdasarkan komposisi setiap SKU.</p>
                  </div>
                </div>
                {fulfillmentSummary.components.length ? (
                  <div className="marketplace-fulfillment-component-grid">
                    {fulfillmentSummary.components.map((component) => (
                      <article
                        className="marketplace-fulfillment-component"
                        key={component.name.toLocaleLowerCase('id-ID')}
                      >
                        <span>{component.name}</span>
                        <strong>{formatQuantity(component.quantity)}</strong>
                        <small>pcs</small>
                      </article>
                    ))}
                  </div>
                ) : (
                  <div className="marketplace-fulfillment-notice">
                    Belum ada SKU yang bisa diurai. Gunakan format seperti{' '}
                    <strong>2 Rangu + 1 Suwir</strong>.
                  </div>
                )}
              </section>

              <section className="marketplace-fulfillment-breakdown">
                <div className="marketplace-section-heading">
                  <div>
                    <h2>Rincian per SKU</h2>
                    <p>Periksa asal angka sebelum menyiapkan kiriman.</p>
                  </div>
                </div>
                <div className="marketplace-table-wrap">
                  <table className="data-table marketplace-fulfillment-table">
                    <thead>
                      <tr>
                        <th>SKU</th>
                        <th>Jumlah item</th>
                        <th>Hasil hitung</th>
                      </tr>
                    </thead>
                    <tbody>
                      {fulfillmentSummary.skus.map((sku) => (
                        <tr key={sku.sku.toLocaleLowerCase('id-ID')}>
                          <td data-label="SKU"><strong>{sku.sku}</strong></td>
                          <td className="currency" data-label="Jumlah item">{formatQuantity(sku.quantity)}</td>
                          <td data-label="Hasil hitung">
                            {sku.isParsed ? (
                              <div className="marketplace-fulfillment-result">
                                {sku.components.map((component) => (
                                  <span key={component.name.toLocaleLowerCase('id-ID')}>
                                    {formatQuantity(component.quantity)} {component.name}
                                  </span>
                                ))}
                              </div>
                            ) : (
                              <span className="badge amber">Perlu dicek manual</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>

              <div className="marketplace-fulfillment-formula">
                <Calculator size={16} />
                Contoh: <strong>2 Rangu + 1 Suwir × 3 item</strong> dihitung menjadi{' '}
                <strong>6 Rangu + 3 Suwir</strong>.
              </div>
            </div>
          ) : (
            <EmptyState
              title="Tidak ada pesanan untuk dihitung"
              copy={`Belum ada pesanan ${platformLabel(selectedPlatform)} berstatus ${fulfillmentStatusLabel} pada ${fulfillmentRangeLabel}.`}
            />
          )}
        </div>
      ) : tab === 'products' ? (
        <div className="glass-card-static marketplace-table-card">
          <div className="marketplace-section-heading marketplace-products-heading">
            <div>
              <h2>Produk & HPP</h2>
              <p>Atur HPP per varian/SKU agar laba pesanan dihitung akurat.</p>
            </div>
            {products.length ? (
              <div className="marketplace-product-summary" aria-label="Status pengaturan HPP">
                <span className="is-ready"><strong>{productHppSummary.configured}</strong> HPP siap</span>
                {productHppSummary.missing ? (
                  <span className="is-pending"><strong>{productHppSummary.missing}</strong> perlu diatur</span>
                ) : null}
              </div>
            ) : null}
          </div>
          {productGroups.length ? (
            <div className="marketplace-product-groups">
              {productGroups.map((group) => {
                const collapsed = Boolean(collapsedProductGroups[group.key]);
                const multi = group.variants.length > 1;
                const configuredVariants = group.variants.filter(
                  (product) => product.currentCost !== null
                ).length;
                return (
                  <section key={group.key} className="marketplace-product-group">
                    <button
                      type="button"
                      className="marketplace-product-group-header"
                      onClick={() => {
                        if (!multi) return;
                        setCollapsedProductGroups((current) => ({
                          ...current,
                          [group.key]: !current[group.key],
                        }));
                      }}
                      aria-expanded={multi ? !collapsed : undefined}
                    >
                      <span className="marketplace-product-group-toggle" aria-hidden={!multi}>
                        {multi ? (collapsed ? <ChevronRight size={18} /> : <ChevronDown size={18} />) : null}
                      </span>
                      {group.thumbnailUrl ? (
                        // Marketplace image hosts vary by region; keep the original provider URL.
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          className="marketplace-product-thumbnail"
                          src={group.thumbnailUrl}
                          alt=""
                          width={36}
                          height={36}
                          loading="lazy"
                          decoding="async"
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        <span className="marketplace-product-thumbnail marketplace-product-thumbnail-placeholder">
                          <Package size={14} />
                        </span>
                      )}
                      <span className="marketplace-product-group-copy">
                        <strong>{group.title}</strong>
                        <small>
                          {platformLabel(group.connection.platform)} · {group.connection.shopName}
                          {multi ? ` · ${group.variants.length} varian` : ''}
                        </small>
                      </span>
                      <span
                        className={`marketplace-product-group-progress ${
                          configuredVariants === group.variants.length ? 'is-ready' : 'is-pending'
                        }`}
                      >
                        <strong>{configuredVariants}/{group.variants.length}</strong>
                        <small>HPP siap</small>
                      </span>
                    </button>
                    {!collapsed ? (
                      <div className="marketplace-product-variants">
                        {group.variants.map((product) => (
                          <div key={product.id} className="marketplace-product-variant-row">
                            <div className="marketplace-product-variant-meta">
                              <strong>{productVariantLabel(product, group.title)}</strong>
                              <small>SKU: {product.externalSku}</small>
                              <small>
                                {product.product
                                  ? `Terhubung: ${product.product.name}`
                                  : 'Belum dipetakan ke produk internal'}
                              </small>
                            </div>
                            <label className="marketplace-product-variant-cost">
                              <span>HPP per unit</span>
                              <CurrencyInput
                                className="form-input marketplace-cost-input"
                                value={costDrafts[product.id] ?? ''}
                                onValueChange={(raw) =>
                                  setCostDrafts((current) => ({
                                    ...current,
                                    [product.id]: raw,
                                  }))
                                }
                                placeholder="0"
                                aria-label={`HPP ${product.externalSku}`}
                              />
                              <small className={product.currentCost !== null ? 'is-ready' : 'is-pending'}>
                                {product.currentCost === null
                                  ? 'Belum diatur'
                                  : product.costEffectiveFrom
                                    ? `Berlaku sejak ${new Date(product.costEffectiveFrom).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })}`
                                    : 'HPP sudah diatur'}
                              </small>
                            </label>
                            <button
                              className="btn btn-secondary btn-sm"
                              onClick={() => void saveCost(product)}
                              disabled={
                                busy === `cost-${product.id}` || !isCostDirty(product)
                              }
                              title={
                                isCostDirty(product)
                                  ? 'Simpan perubahan HPP'
                                  : 'Ubah HPP dulu untuk menyimpan'
                              }
                            >
                              {busy === `cost-${product.id}` ? 'Menyimpan…' : 'Simpan'}
                            </button>
                          </div>
                        ))}
                      </div>
                    ) : null}
                  </section>
                );
              })}
            </div>
          ) : <EmptyState title="Belum ada produk" copy="Sinkronkan katalog toko untuk mengatur HPP setiap SKU." />}
        </div>
      ) : tab === 'ads' ? (
        <div className="glass-card-static marketplace-table-card">
          <div className="marketplace-section-heading"><div><h2>Analisis iklan</h2><p>Metrik mengikuti atribusi resmi dari platform iklan.</p></div></div>
          {overview?.campaigns.length ? (
            <div className="marketplace-table-wrap">
              <table className="data-table marketplace-ads-table">
                <thead><tr><th>Kampanye</th><th>Toko</th><th>Spend</th><th>Penjualan</th><th>ROAS</th><th>ACOS</th></tr></thead>
                <tbody>{overview.campaigns.map((campaign) => (
                  <tr key={campaign.id}>
                    <td data-label="Kampanye"><strong>{campaign.name}</strong><small><span className={`badge ${statusClass(campaign.status)}`}>{campaign.status}</span></small></td>
                    <td data-label="Toko">{platformLabel(campaign.platform)}<small>{campaign.shopName}</small></td>
                    <td className="currency" data-label="Spend">{formatCurrency(campaign.spend)}</td>
                    <td className="currency" data-label="Penjualan">{formatCurrency(campaign.attributedSales)}</td>
                    <td data-label="ROAS">{campaign.roas?.toFixed(2) ?? '—'}x</td>
                    <td data-label="ACOS">{campaign.acosPercent?.toFixed(1) ?? '—'}%</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          ) : <EmptyState title="Belum ada data iklan" copy="Scope Ads memerlukan persetujuan terpisah dari Shopee atau TikTok API for Business." />}
        </div>
      ) : (
        <div className="marketplace-integrations-grid">
          {connections.map((connection) => (
            <div
              key={connection.id}
              className={`glass-card-static marketplace-connection-card ${
                connection.platform === 'SHOPEE' ? 'shopee' : 'tiktok'
              }`}
            >
              <MarketplacePlatformLogo platform={connection.platform} />
              <div className="marketplace-connection-copy">
                <span>{platformLabel(connection.platform)}</span>
                <h3>{connection.shopName}</h3>
                <p>{connection.lastOrderSyncAt ? `Sinkron terakhir ${new Date(connection.lastOrderSyncAt).toLocaleString('id-ID')}` : 'Belum pernah disinkronkan'}</p>
                <small className="marketplace-connection-hint">Gunakan tombol “Sinkronisasi Data” di atas untuk menarik pesanan sesuai rentang tanggal.</small>
                {connection.lastSyncError ? <small className="marketplace-negative">{connection.lastSyncError}</small> : null}
              </div>
              <span className={`badge ${statusClass(connection.status)}`}>{statusLabel(connection.status)}</span>
              <div className="marketplace-connection-actions">
                <button className="btn btn-ghost btn-sm" onClick={() => disconnect(connection)} disabled={busy === `disconnect-${connection.id}`}><Unlink size={15} /> Putuskan</button>
              </div>
            </div>
          ))}
          <ConnectCard
            platform="shopee"
            title="Shopee Seller Center"
            copy="Integrasi resmi sedang menunggu onboarding Open Shopee."
            comingSoon
          />
          <ConnectCard platform="tiktok_shop" title="TikTok Shop" copy="Pesanan, finance/settlement, produk, dan Shop Ads. Aktifkan scope Product, Order, dan Finance di Partner Center." />
        </div>
      )}

      {syncLoading ? (
        <div
          className="marketplace-sync-summary-overlay"
          role="dialog"
          aria-modal="true"
          aria-label="Sedang sinkronisasi"
          aria-busy="true"
        >
          <div className="marketplace-sync-summary marketplace-sync-loading glass-card-static">
            <header className="marketplace-sync-summary-header">
              <div>
                <h2>Menyinkronkan…</h2>
                <p>
                  {syncLoading.shopName} · {syncLoading.rangeLabel}
                </p>
              </div>
              <RefreshCw size={22} className="spin marketplace-sync-loading-icon" aria-hidden />
            </header>
            <div className="marketplace-sync-summary-body">
              {(() => {
                const total = syncLoading.resources.length || 1;
                const finished = syncLoading.resources.filter(
                  (step) => step.status === 'done' || step.status === 'warn'
                ).length;
                const hasActive = syncLoading.resources.some((step) => step.status === 'active');
                const progress = Math.min(
                  99,
                  Math.round(((finished + (hasActive ? 0.45 : 0)) / total) * 100)
                );
                return (
                  <div className="marketplace-sync-loading-overview">
                    <div
                      className="marketplace-sync-progress-ring"
                      role="progressbar"
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={progress}
                      aria-label="Progres sinkronisasi"
                      style={{ '--sync-progress': `${progress * 3.6}deg` } as CSSProperties}
                    >
                      <strong>{progress}%</strong>
                      <span>selesai</span>
                    </div>
                    <div className="marketplace-sync-loading-overview-copy">
                      <span className="marketplace-sync-loading-eyebrow">Sedang diproses</span>
                      <strong>{syncLoading.activeLabel}</strong>
                      <span>{finished} dari {total} tahapan selesai · {syncElapsed} detik</span>
                    </div>
                  </div>
                );
              })()}
              <ul className="marketplace-sync-loading-chips">
                {syncLoading.resources.map((step) => (
                  <li
                    key={step.key}
                    className={`marketplace-sync-loading-chip is-${step.status}`}
                  >
                    <span className="marketplace-sync-loading-step-icon" aria-hidden>
                      {step.status === 'done' ? (
                        <CheckCircle2 size={15} />
                      ) : step.status === 'active' ? (
                        <Loader2 size={15} className="spin" />
                      ) : step.status === 'warn' ? (
                        <span className="marketplace-sync-loading-chip-warn">!</span>
                      ) : (
                        <span className="marketplace-sync-loading-chip-pending" />
                      )}
                    </span>
                    <span className="marketplace-sync-loading-step-copy">
                      <strong>{step.label}</strong>
                      <small>
                        {step.status === 'done'
                          ? 'Selesai'
                          : step.status === 'active'
                            ? 'Sedang diproses'
                            : step.status === 'warn'
                              ? 'Perlu perhatian'
                              : 'Menunggu giliran'}
                      </small>
                    </span>
                  </li>
                ))}
              </ul>
              <p className="marketplace-sync-loading-detail" role="status">
                <strong>Info proses</strong>
                <span>{syncLoading.detail}</span>
              </p>
            </div>
          </div>
        </div>
      ) : null}

      {costToast ? (
        <div className="toast-container">
          <div
            className={`toast ${costToast.type === 'success' ? 'toast-success' : 'toast-error'}`}
            role="status"
          >
            {costToast.type === 'success' ? <CheckCircle2 size={16} /> : null}
            <span>{costToast.message}</span>
          </div>
        </div>
      ) : null}

      {syncSummary ? (
        <div
          className="marketplace-sync-summary-overlay"
          role="dialog"
          aria-modal="true"
          aria-label="Hasil sinkronisasi"
          onClick={(event) => {
            if (event.target === event.currentTarget) setSyncSummary(null);
          }}
        >
          <div className="marketplace-sync-summary glass-card-static">
            <header className="marketplace-sync-summary-header">
              <div>
                <h2>Hasil Sinkronisasi</h2>
                <p>
                  {syncSummary.shopName} · {syncSummary.rangeLabel}
                </p>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setSyncSummary(null)}
                aria-label="Tutup"
              >
                <X size={18} />
              </button>
            </header>

            <div className="marketplace-sync-summary-body">
              <div className="marketplace-sync-summary-kpis">
                <div className="marketplace-sync-summary-kpi is-new">
                  <strong>{syncSummary.newOrderCount}</strong>
                  <span>Pesanan baru</span>
                </div>
                <div className="marketplace-sync-summary-kpi">
                  <strong>
                    {syncSummary.resources.reduce((sum, item) => sum + item.updated, 0)}
                  </strong>
                  <span>Pembaruan</span>
                </div>
                <div className="marketplace-sync-summary-kpi">
                  <strong>{syncSummary.totalBefore ?? '—'}</strong>
                  <span>Total sebelum</span>
                </div>
                <div className="marketplace-sync-summary-kpi is-total">
                  <strong>{syncSummary.totalAfter ?? '—'}</strong>
                  <span>Total sesudah</span>
                </div>
              </div>

              <div className="marketplace-sync-summary-resources">
                {syncSummary.resources.map((resource) => (
                  <div key={resource.key}>
                    <span className="marketplace-sync-summary-resource-label">
                      {resource.label}
                    </span>
                    <span>
                      {resource.created} baru · {resource.updated} diperbarui
                    </span>
                  </div>
                ))}
              </div>

              {syncSummary.newOrders.length > 0 ? (
                <div className="marketplace-sync-summary-orders">
                  <div className="marketplace-sync-summary-orders-heading">
                    <h3>Pesanan baru masuk</h3>
                    <small>
                      Menampilkan {syncSummary.newOrders.length} dari {syncSummary.newOrderCount}
                    </small>
                  </div>
                  <ul>
                    {syncSummary.newOrders.map((order) => (
                      <li key={order.id}>
                        <div>
                          <strong>{order.orderNumber || order.id}</strong>
                          <small className="marketplace-sync-summary-order-meta">
                            {new Date(order.orderedAt).toLocaleDateString('id-ID')} ·{' '}
                            {orderStatusLabel(order)}
                            {order.isCod ? (
                              <span className="marketplace-cod-chip marketplace-cod-chip--sm">COD</span>
                            ) : null}
                          </small>
                        </div>
                        <span className="currency">
                          {formatCurrency(Math.max(0, order.grossSales - (order.sellerDiscount || 0)))}
                        </span>
                      </li>
                    ))}
                  </ul>
                  {syncSummary.newOrderCount > syncSummary.newOrders.length ? (
                    <small className="marketplace-sync-summary-orders-more">
                      … dan {syncSummary.newOrderCount - syncSummary.newOrders.length} pesanan
                      baru lainnya di tab Pesanan
                    </small>
                  ) : null}
                </div>
              ) : null}

              {syncSummary.warnings.length > 0 || syncSummary.failures.length > 0 ? (
                <div className="marketplace-sync-summary-notes">
                  {syncSummary.failures.map((failure) => (
                    <p key={failure} className="marketplace-negative">
                      {failure}
                    </p>
                  ))}
                  {syncSummary.warnings.map((warning) => (
                    <p key={warning}>{warning}</p>
                  ))}
                </div>
              ) : null}
            </div>

            <footer className="marketplace-sync-summary-footer">
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => setSyncSummary(null)}
              >
                Selesai
              </button>
            </footer>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function ProfitFlowStep({
  label,
  value,
  meta,
  tone,
  detail,
}: {
  label: string;
  value: string;
  meta: string;
  tone: 'sales' | 'cost' | 'subtotal' | 'ads' | 'profit' | 'loss';
  detail?: ReactNode;
}) {
  return (
    <div className={`marketplace-profit-flow-step is-${tone}`}>
      <span className="marketplace-profit-flow-label">
        <span>{label}</span>
        {detail}
      </span>
      <strong className="marketplace-profit-flow-value currency">{value}</strong>
      <span className="marketplace-profit-flow-meta">{meta}</span>
    </div>
  );
}

function EmptyState({ title, copy }: { title: string; copy: string }) {
  return <div className="empty-state marketplace-empty"><ShoppingBag size={36} /><h3>{title}</h3><p>{copy}</p></div>;
}

function ConnectCard({
  platform,
  title,
  copy,
  comingSoon = false,
}: {
  platform: string;
  title: string;
  copy: string;
  comingSoon?: boolean;
}) {
  return (
    <div
      className={`glass-card-static marketplace-connect-card ${platform === 'shopee' ? 'shopee' : 'tiktok'}${comingSoon ? ' is-coming-soon' : ''}`}
    >
      <MarketplacePlatformLogo platform={platform} />
      <div className="marketplace-connect-copy">
        <div className="marketplace-connect-eyebrow-row">
          <span className="marketplace-connect-eyebrow">Tambah integrasi</span>
          {comingSoon ? (
            <span className="marketplace-coming-soon-badge" role="status">
              <Clock3 size={12} /> Coming Soon
            </span>
          ) : null}
        </div>
        <h3>{title}</h3>
        <p>{copy}</p>
        {comingSoon ? (
          <small className="marketplace-coming-soon-note">
            Akses koneksi akan dibuka setelah proses onboarding selesai.
          </small>
        ) : null}
      </div>
      {comingSoon ? (
        <button
          type="button"
          className="btn btn-secondary marketplace-connect-disabled"
          disabled
          title="Integrasi Shopee sedang menunggu onboarding Open Shopee"
        >
          <Clock3 size={16} /> Segera Hadir
        </button>
      ) : (
        <a href={`/api/marketplace/connect/${platform}`} className="btn btn-secondary">
          <Link2 size={16} /> Hubungkan
        </a>
      )}
    </div>
  );
}

function MarketplacePlatformLogo({
  platform,
  compact = false,
}: {
  platform: Platform | string;
  compact?: boolean;
}) {
  const isShopee = platform === 'SHOPEE' || platform === 'shopee';
  const label = isShopee ? 'Shopee' : 'TikTok Shop';

  return (
    <span
      className={`marketplace-platform-logo ${isShopee ? 'shopee' : 'tiktok'}${compact ? ' is-compact' : ''}`}
      role="img"
      aria-label={`Logo ${label}`}
    >
      {isShopee ? (
        <svg viewBox="0 0 48 48" aria-hidden="true">
          <path d="M12 16.5h24l2.5 22.1a3 3 0 0 1-3 3.4h-23a3 3 0 0 1-3-3.4L12 16.5Z" fill="#EE4D2D" />
          <path d="M18.5 17v-2.4a5.5 5.5 0 0 1 11 0V17" fill="none" stroke="#EE4D2D" strokeWidth="3.2" strokeLinecap="round" />
          <text x="24" y="33.5" textAnchor="middle" fill="#fff" fontFamily="Arial, sans-serif" fontSize="17" fontWeight="800">S</text>
        </svg>
      ) : (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-2.88 2.5 2.89 2.89 0 0 1-2.89-2.89 2.89 2.89 0 0 1 2.89-2.89c.28 0 .54.04.79.1v-3.5a6.37 6.37 0 0 0-.79-.05A6.34 6.34 0 0 0 3.16 15.7a6.34 6.34 0 0 0 6.34 6.34 6.34 6.34 0 0 0 6.34-6.34V8.73a8.19 8.19 0 0 0 4.76 1.52V6.79a4.84 4.84 0 0 1-1.01-.1Z" fill="#25F4EE" transform="translate(-0.65 0.65)" />
          <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-2.88 2.5 2.89 2.89 0 0 1-2.89-2.89 2.89 2.89 0 0 1 2.89-2.89c.28 0 .54.04.79.1v-3.5a6.37 6.37 0 0 0-.79-.05A6.34 6.34 0 0 0 3.16 15.7a6.34 6.34 0 0 0 6.34 6.34 6.34 6.34 0 0 0 6.34-6.34V8.73a8.19 8.19 0 0 0 4.76 1.52V6.79a4.84 4.84 0 0 1-1.01-.1Z" fill="#FE2C55" transform="translate(0.65 -0.25)" />
          <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-2.88 2.5 2.89 2.89 0 0 1-2.89-2.89 2.89 2.89 0 0 1 2.89-2.89c.28 0 .54.04.79.1v-3.5a6.37 6.37 0 0 0-.79-.05A6.34 6.34 0 0 0 3.16 15.7a6.34 6.34 0 0 0 6.34 6.34 6.34 6.34 0 0 0 6.34-6.34V8.73a8.19 8.19 0 0 0 4.76 1.52V6.79a4.84 4.84 0 0 1-1.01-.1Z" fill="#111827" />
        </svg>
      )}
    </span>
  );
}
