import { useState } from "react";
import {
  Alert,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as WebBrowser from "expo-web-browser";
import { Stack } from "expo-router";
import {
  CachedNotice,
  Card,
  Empty,
  LoadingBlock,
  PageTitle,
  Pill,
  PrimaryButton,
  Screen,
  SecondaryButton,
  SectionHeader,
  colors,
  formatCompactRupiah,
  formatRupiah,
  radii,
} from "@/components/ui";
import { CurrencyInput } from "@/components/currency-input";
import { useApiData } from "@/hooks/use-api-data";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/providers/AuthProvider";

type MarketplaceTab = "overview" | "orders" | "products" | "stores";
type Platform = "ALL" | "SHOPEE" | "TIKTOK_SHOP";

type Connection = {
  id: string;
  platform: Exclude<Platform, "ALL">;
  shopName: string;
  status: string;
  lastOrderSyncAt: string | null;
  lastSyncError: string | null;
};

type ConnectionsPayload = {
  connections: Connection[];
  shopeeAvailable?: boolean;
};

type Totals = {
  grossSales: number;
  netRevenue: number;
  costOfGoods: number;
  marketplaceFees: number;
  shippingCosts: number;
  refunds: number;
  profitBeforeAds: number;
  profitAfterAds: number;
  adSpend: number;
  orderCount: number;
  marginPercent: number | null;
  roas: number | null;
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
  isCod: boolean;
  isSettled: boolean;
  grossSales: number;
  netRevenue: number;
  costOfGoods: number;
  profitBeforeAds: number;
  feeIsEstimated?: boolean;
  estimatedProfitBeforeAds?: number | null;
  connection: { platform: string; shopName: string };
  items: Array<{ name: string; externalSku: string | null; quantity: number }>;
};

type Product = {
  id: string;
  name: string;
  externalSku: string;
  currentCost: number | null;
  connection: { platform: string; shopName: string };
  product?: { id: string; name: string; sku: string | null } | null;
};

type OrdersPayload = {
  orders: Order[];
  pagination: { page: number; pageSize: number; total: number; pages: number };
};

const emptyTotals: Totals = {
  grossSales: 0,
  netRevenue: 0,
  costOfGoods: 0,
  marketplaceFees: 0,
  shippingCosts: 0,
  refunds: 0,
  profitBeforeAds: 0,
  profitAfterAds: 0,
  adSpend: 0,
  orderCount: 0,
  marginPercent: null,
  roas: null,
};

const currentPeriod = () => new Date().toISOString().slice(0, 7);

function shiftPeriod(period: string, amount: number) {
  const [year, month] = period.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1 + amount, 1))
    .toISOString()
    .slice(0, 7);
}

function monthLabel(period: string) {
  const [year, month] = period.split("-").map(Number);
  return new Date(year, month - 1, 1).toLocaleDateString("id-ID", {
    month: "long",
    year: "numeric",
  });
}

function rangeForPeriod(period: string) {
  const [year, month] = period.split("-").map(Number);
  const from = new Date(Date.UTC(year, month - 1, 1));
  const to = new Date(Date.UTC(year, month, 0, 23, 59, 59, 999));
  return { from: from.toISOString(), to: to.toISOString() };
}

function platformLabel(platform: string) {
  if (platform === "TIKTOK_SHOP") return "TikTok Shop";
  if (platform === "SHOPEE") return "Shopee";
  return "Semua toko";
}

const orderLabels: Record<string, string> = {
  UNPAID: "Belum dibayar",
  AWAITING_PAYMENT: "Menunggu bayar",
  PAID: "Sudah dibayar",
  AWAITING_SHIPMENT: "Siap dikirim",
  AWAITING_COLLECTION: "Menunggu kurir",
  READY_TO_SHIP: "Siap dikirim",
  PROCESSED: "Diproses",
  SHIPPED: "Dikirim",
  IN_TRANSIT: "Dalam perjalanan",
  DELIVERED: "Terkirim",
  COMPLETED: "Selesai",
  CANCELLED: "Dibatalkan",
  RETURNED: "Dikembalikan",
};

function orderStatusLabel(order: Order) {
  if (order.status === "DELIVERED") {
    return order.isSettled ? "Terkirim · sudah cair" : "Terkirim · belum cair";
  }
  return (
    orderLabels[order.status.toUpperCase()] ||
    order.status.replace(/_/g, " ").toLocaleLowerCase("id-ID")
  );
}

function orderTone(
  order: Order,
): "positive" | "warning" | "negative" | "neutral" {
  const status = order.status.toUpperCase();
  if (
    ["COMPLETED", "PAID"].includes(status) ||
    (status === "DELIVERED" && order.isSettled)
  )
    return "positive";
  if (["CANCELLED", "RETURNED", "IN_CANCEL"].includes(status))
    return "negative";
  if (
    ["UNPAID", "AWAITING_PAYMENT", "AWAITING_SHIPMENT", "DELIVERED"].includes(
      status,
    )
  )
    return "warning";
  return "neutral";
}

function connectionTone(
  status: string,
): "positive" | "warning" | "negative" | "neutral" {
  if (status === "ACTIVE") return "positive";
  if (status === "ERROR") return "negative";
  if (status === "PENDING") return "warning";
  return "neutral";
}

function SegmentTabs({
  value,
  onChange,
}: {
  value: MarketplaceTab;
  onChange: (tab: MarketplaceTab) => void;
}) {
  const items: Array<{
    value: MarketplaceTab;
    label: string;
    icon: keyof typeof Ionicons.glyphMap;
  }> = [
    { value: "overview", label: "Ringkas", icon: "stats-chart-outline" },
    { value: "orders", label: "Pesanan", icon: "bag-handle-outline" },
    { value: "products", label: "HPP", icon: "pricetags-outline" },
    { value: "stores", label: "Toko", icon: "storefront-outline" },
  ];
  return (
    <View style={styles.tabs}>
      {items.map((item) => {
        const active = value === item.value;
        return (
          <Pressable
            key={item.value}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            onPress={() => onChange(item.value)}
            style={({ pressed }) => [
              styles.tab,
              active && styles.tabActive,
              pressed && styles.pressed,
            ]}
          >
            <Ionicons
              name={item.icon}
              size={16}
              color={active ? colors.brand : colors.muted}
            />
            <Text style={[styles.tabText, active && styles.tabTextActive]}>
              {item.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function Metric({
  label,
  value,
  icon,
  tone,
}: {
  label: string;
  value: string;
  icon: keyof typeof Ionicons.glyphMap;
  tone: "green" | "amber" | "purple" | "blue";
}) {
  const palette = {
    green: { bg: colors.mintSoft, fg: colors.brand },
    amber: { bg: colors.amberSoft, fg: colors.amber },
    purple: { bg: colors.purpleSoft, fg: colors.purple },
    blue: { bg: colors.blueSoft, fg: colors.blue },
  }[tone];
  return (
    <View style={styles.metricCard}>
      <View style={[styles.metricIcon, { backgroundColor: palette.bg }]}>
        <Ionicons name={icon} size={17} color={palette.fg} />
      </View>
      <Text style={styles.metricLabel}>{label}</Text>
      <Text
        style={[styles.metricValue, { color: palette.fg }]}
        numberOfLines={1}
        adjustsFontSizeToFit
      >
        {value}
      </Text>
    </View>
  );
}

export default function MarketplaceScreen() {
  const { user } = useAuth();
  const isSuperAdmin = Boolean(user?.isSuperAdmin);
  const [tab, setTab] = useState<MarketplaceTab>("overview");
  const [period, setPeriod] = useState(currentPeriod());
  const [platform, setPlatform] = useState<Platform>("ALL");
  const [search, setSearch] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [productModal, setProductModal] = useState<Product | null>(null);
  const [cost, setCost] = useState("");
  const [savingCost, setSavingCost] = useState(false);
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [syncStage, setSyncStage] = useState("");
  const [connectingPlatform, setConnectingPlatform] = useState<
    Exclude<Platform, "ALL"> | null
  >(null);

  const range = rangeForPeriod(period);
  const platformParam = platform === "ALL" ? "" : `&platform=${platform}`;
  const searchParam = appliedSearch
    ? `&search=${encodeURIComponent(appliedSearch)}`
    : "";
  const connectionsQuery = useApiData<ConnectionsPayload>(
    "marketplace-connections",
    "/api/marketplace/connections",
  );
  const overviewQuery = useApiData<Overview>(
    `marketplace-overview-${period}-${platform}`,
    `/api/marketplace/overview?from=${encodeURIComponent(range.from)}&to=${encodeURIComponent(range.to)}${platformParam}`,
  );
  const ordersQuery = useApiData<OrdersPayload>(
    `marketplace-orders-${period}-${platform}-${appliedSearch}`,
    `/api/marketplace/orders?page=1&pageSize=30&from=${encodeURIComponent(range.from)}&to=${encodeURIComponent(range.to)}${platformParam}${searchParam}`,
  );
  const productsQuery = useApiData<{ products: Product[] }>(
    `marketplace-products-${platform}`,
    `/api/marketplace/products?${platform === "ALL" ? "" : `platform=${platform}`}`,
  );

  const connections = connectionsQuery.data?.connections || [];
  const canUseShopee = Boolean(connectionsQuery.data?.shopeeAvailable || isSuperAdmin);
  const visiblePlatforms: Platform[] = canUseShopee ? ["ALL", "TIKTOK_SHOP", "SHOPEE"] : ["ALL", "TIKTOK_SHOP"];
  const totals = overviewQuery.data?.totals || emptyTotals;
  const orders = ordersQuery.data?.orders || [];
  const products = productsQuery.data?.products || [];
  const loading =
    connectionsQuery.loading ||
    overviewQuery.loading ||
    ordersQuery.loading ||
    productsQuery.loading;
  const firstError =
    connectionsQuery.error ||
    overviewQuery.error ||
    ordersQuery.error ||
    productsQuery.error;
  const cachedAt =
    Math.max(
      connectionsQuery.cachedAt || 0,
      overviewQuery.cachedAt || 0,
      ordersQuery.cachedAt || 0,
      productsQuery.cachedAt || 0,
    ) || null;

  const refreshAll = async () => {
    await Promise.all([
      connectionsQuery.refresh(),
      overviewQuery.refresh(),
      ordersQuery.refresh(),
      productsQuery.refresh(),
    ]);
  };

  const trend = (overviewQuery.data?.trend || []).slice(-7);
  const maxTrend = Math.max(
    1,
    ...trend.flatMap((row) => [Math.abs(row.netRevenue), Math.abs(row.profit)]),
  );
  const productsWithoutCost = products.filter(
    (product) => !Number(product.currentCost || 0),
  ).length;

  const saveCost = async () => {
    if (!productModal) return;
    setSavingCost(true);
    try {
      await apiFetch("/api/marketplace/products", {
        method: "PATCH",
        body: JSON.stringify({
          marketplaceProductId: productModal.id,
          unitCost: Number(cost || 0),
          effectiveFrom: `${period}-01`,
        }),
      });
      setProductModal(null);
      await Promise.all([
        productsQuery.refresh(),
        ordersQuery.refresh(),
        overviewQuery.refresh(),
      ]);
      Alert.alert(
        "HPP tersimpan",
        "Laba pesanan terkait sudah dihitung ulang.",
      );
    } catch (error) {
      Alert.alert(
        "HPP belum tersimpan",
        error instanceof Error ? error.message : "Silakan coba lagi.",
      );
    } finally {
      setSavingCost(false);
    }
  };

  const syncConnection = async (connection: Connection) => {
    setSyncingId(connection.id);
    const warnings: string[] = [];
    const resources = [
      ["PRODUCTS", "Produk"],
      ["ORDERS", "Pesanan"],
      ["FINANCE", "Keuangan"],
      ["ADS", "Iklan"],
    ] as const;
    try {
      for (const [resource, label] of resources) {
        setSyncStage(label);
        try {
          await apiFetch("/api/marketplace/sync", {
            method: "POST",
            body: JSON.stringify({
              connectionId: connection.id,
              resource,
              from: range.from,
              to: range.to,
            }),
          });
        } catch (error) {
          warnings.push(
            `${label}: ${error instanceof Error ? error.message : "gagal"}`,
          );
        }
      }
      await refreshAll();
      Alert.alert(
        warnings.length
          ? "Sinkronisasi selesai sebagian"
          : "Sinkronisasi selesai",
        warnings.length
          ? warnings.join("\n")
          : `Data ${connection.shopName} sudah diperbarui.`,
      );
    } finally {
      setSyncingId(null);
      setSyncStage("");
    }
  };

  const connectMarketplace = async (
    marketplacePlatform: Exclude<Platform, "ALL">,
  ) => {
    setConnectingPlatform(marketplacePlatform);
    try {
      const result = await apiFetch<{ authorizationUrl: string }>(
        `/api/mobile/marketplace/connect/${marketplacePlatform.toLowerCase()}`,
        { method: "POST", body: "{}" },
      );
      await WebBrowser.openBrowserAsync(result.authorizationUrl);
      await refreshAll();
    } catch (error) {
      Alert.alert(
        "Belum dapat menghubungkan toko",
        error instanceof Error ? error.message : "Silakan coba lagi.",
      );
    } finally {
      setConnectingPlatform(null);
    }
  };

  const disconnect = (connection: Connection) => {
    Alert.alert(
      `Putuskan ${connection.shopName}?`,
      "Pesanan, produk, iklan, dan ringkasan dari toko ini akan dihapus dari AturCuan.",
      [
        { text: "Batal", style: "cancel" },
        {
          text: "Putuskan",
          style: "destructive",
          onPress: async () => {
            try {
              await apiFetch(`/api/marketplace/connections/${connection.id}`, {
                method: "DELETE",
              });
              await refreshAll();
            } catch (error) {
              Alert.alert(
                "Belum berhasil",
                error instanceof Error
                  ? error.message
                  : "Toko gagal diputuskan.",
              );
            }
          },
        },
      ],
    );
  };

  return (
    <Screen
      refreshing={loading}
      onRefresh={() => void refreshAll()}
      contentContainerStyle={styles.content}
    >
      <Stack.Screen options={{ title: "Marketplace" }} />
      <PageTitle
        eyebrow="Penjualan terhubung"
        title="Marketplace"
        subtitle="Pantau omzet, biaya, HPP, dan laba setiap pesanan."
      />
      <CachedNotice at={cachedAt} />
      <SegmentTabs value={tab} onChange={setTab} />

      <View style={styles.platforms}>
        {visiblePlatforms.map((item) => {
          const active = platform === item;
          return (
            <Pressable
              key={item}
              onPress={() => setPlatform(item)}
              style={[styles.platform, active && styles.platformActive]}
            >
              <Ionicons
                name={
                  item === "ALL"
                    ? "apps-outline"
                    : item === "SHOPEE"
                      ? "bag-handle-outline"
                      : "musical-notes-outline"
                }
                size={15}
                color={active ? colors.brand : colors.muted}
              />
              <Text
                style={[
                  styles.platformText,
                  active && styles.platformTextActive,
                ]}
              >
                {platformLabel(item)}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.periodPicker}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Bulan sebelumnya"
          onPress={() => setPeriod((value) => shiftPeriod(value, -1))}
          style={styles.periodButton}
        >
          <Ionicons name="chevron-back" size={19} color={colors.ink} />
        </Pressable>
        <View style={styles.periodCopy}>
          <Text style={styles.periodLabel}>{monthLabel(period)}</Text>
          <Text style={styles.periodHint}>
            Periode analisis dan sinkronisasi
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Bulan berikutnya"
          onPress={() => setPeriod((value) => shiftPeriod(value, 1))}
          style={styles.periodButton}
        >
          <Ionicons name="chevron-forward" size={19} color={colors.ink} />
        </Pressable>
      </View>

      {loading && !connectionsQuery.data && !overviewQuery.data ? (
        <LoadingBlock label="Menghubungkan data toko…" />
      ) : null}
      {firstError && !connectionsQuery.data && !overviewQuery.data ? (
        <Empty
          icon="lock-closed-outline"
          title="Marketplace belum tersedia"
          message={firstError}
        />
      ) : null}

      {tab === "overview" && overviewQuery.data ? (
        <>
          <Card style={styles.hero}>
            <View pointerEvents="none" style={styles.heroOrbit} />
            <View style={styles.heroTop}>
              <View>
                <Text style={styles.heroEyebrow}>LABA SETELAH IKLAN</Text>
                <Text style={styles.heroShop}>{platformLabel(platform)}</Text>
              </View>
              <Pill
                label={`${totals.orderCount} pesanan`}
                tone="brand"
                icon="bag-check-outline"
              />
            </View>
            <Text
              style={[
                styles.heroAmount,
                totals.profitAfterAds < 0 && { color: "#FDA4AF" },
              ]}
              numberOfLines={1}
              adjustsFontSizeToFit
            >
              {formatRupiah(totals.profitAfterAds)}
            </Text>
            <View style={styles.profitRail}>
              <View style={styles.profitStep}>
                <Text style={styles.profitLabel}>Omzet</Text>
                <Text style={styles.profitValue}>
                  {formatCompactRupiah(totals.grossSales)}
                </Text>
              </View>
              <Ionicons
                name="remove"
                size={15}
                color="rgba(255,255,255,0.36)"
              />
              <View style={styles.profitStep}>
                <Text style={styles.profitLabel}>Biaya + HPP</Text>
                <Text style={styles.profitValue}>
                  {formatCompactRupiah(
                    totals.marketplaceFees +
                      totals.shippingCosts +
                      totals.costOfGoods,
                  )}
                </Text>
              </View>
              <Ionicons
                name="remove"
                size={15}
                color="rgba(255,255,255,0.36)"
              />
              <View style={styles.profitStep}>
                <Text style={styles.profitLabel}>Iklan</Text>
                <Text style={styles.profitValue}>
                  {formatCompactRupiah(totals.adSpend)}
                </Text>
              </View>
            </View>
          </Card>

          <View style={styles.metricGrid}>
            <Metric
              label="Pendapatan bersih"
              value={formatCompactRupiah(totals.netRevenue)}
              icon="cash-outline"
              tone="green"
            />
            <Metric
              label="HPP"
              value={formatCompactRupiah(totals.costOfGoods)}
              icon="cube-outline"
              tone="purple"
            />
            <Metric
              label="Margin"
              value={
                totals.marginPercent == null
                  ? "—"
                  : `${totals.marginPercent.toLocaleString("id-ID", { maximumFractionDigits: 1 })}%`
              }
              icon="analytics-outline"
              tone="blue"
            />
            <Metric
              label="ROAS"
              value={
                totals.roas == null
                  ? "—"
                  : `${totals.roas.toLocaleString("id-ID", { maximumFractionDigits: 2 })}x`
              }
              icon="trending-up-outline"
              tone="amber"
            />
          </View>

          <SectionHeader
            eyebrow="7 titik terakhir"
            title="Penjualan dan laba"
          />
          <Card style={styles.trendCard}>
            {trend.length ? (
              trend.map((row) => (
                <View key={row.date} style={styles.trendRow}>
                  <Text style={styles.trendDate}>
                    {new Date(row.date).toLocaleDateString("id-ID", {
                      day: "2-digit",
                      month: "short",
                    })}
                  </Text>
                  <View style={styles.trendBars}>
                    <View
                      style={[
                        styles.trendBar,
                        styles.revenueBar,
                        {
                          width: `${Math.max(2, (Math.abs(row.netRevenue) / maxTrend) * 100)}%`,
                        },
                      ]}
                    />
                    <View
                      style={[
                        styles.trendBar,
                        row.profit >= 0 ? styles.profitBar : styles.lossBar,
                        {
                          width: `${Math.max(2, (Math.abs(row.profit) / maxTrend) * 100)}%`,
                        },
                      ]}
                    />
                  </View>
                  <Text
                    style={[
                      styles.trendAmount,
                      row.profit < 0 && { color: colors.negative },
                    ]}
                  >
                    {formatCompactRupiah(row.profit)}
                  </Text>
                </View>
              ))
            ) : (
              <Text style={styles.emptyCopy}>
                Belum ada tren penjualan pada periode ini.
              </Text>
            )}
            <View style={styles.legend}>
              <View style={styles.legendItem}>
                <View style={[styles.legendDot, styles.revenueBar]} />
                <Text style={styles.legendText}>Pendapatan</Text>
              </View>
              <View style={styles.legendItem}>
                <View style={[styles.legendDot, styles.profitBar]} />
                <Text style={styles.legendText}>Laba</Text>
              </View>
            </View>
          </Card>

          {productsWithoutCost > 0 ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => setTab("products")}
              style={({ pressed }) => [
                styles.actionNotice,
                pressed && styles.pressed,
              ]}
            >
              <View style={styles.noticeIcon}>
                <Ionicons
                  name="alert-circle-outline"
                  size={20}
                  color={colors.amber}
                />
              </View>
              <View style={styles.noticeCopy}>
                <Text style={styles.noticeTitle}>
                  {productsWithoutCost} produk belum memiliki HPP
                </Text>
                <Text style={styles.noticeText}>
                  Isi HPP agar laba pesanan tidak terlalu tinggi.
                </Text>
              </View>
              <Ionicons name="arrow-forward" size={18} color={colors.amber} />
            </Pressable>
          ) : null}
        </>
      ) : null}

      {tab === "orders" && ordersQuery.data ? (
        <>
          <View style={styles.searchRow}>
            <View style={styles.searchBox}>
              <Ionicons name="search" size={18} color={colors.mutedLight} />
              <TextInput
                value={search}
                onChangeText={setSearch}
                onSubmitEditing={() => setAppliedSearch(search.trim())}
                placeholder="Nomor pesanan, produk, atau SKU"
                placeholderTextColor={colors.mutedLight}
                returnKeyType="search"
                style={styles.searchInput}
              />
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Cari pesanan"
              onPress={() => setAppliedSearch(search.trim())}
              style={styles.searchButton}
            >
              <Ionicons name="arrow-forward" size={19} color={colors.white} />
            </Pressable>
          </View>
          <SectionHeader
            eyebrow={`${ordersQuery.data.pagination.total} pesanan`}
            title="Rincian pesanan"
          />
          {orders.map((order) => {
            const displayedProfit =
              order.estimatedProfitBeforeAds ?? order.profitBeforeAds;
            const firstItem = order.items[0];
            return (
              <Card key={order.id} style={styles.orderCard}>
                <View style={styles.orderTop}>
                  <View style={styles.orderPlatformIcon}>
                    <Ionicons
                      name={
                        order.connection.platform === "TIKTOK_SHOP"
                          ? "musical-notes"
                          : "bag-handle"
                      }
                      size={17}
                      color={colors.brand}
                    />
                  </View>
                  <View style={styles.orderCopy}>
                    <Text style={styles.orderNumber}>
                      {order.orderNumber || order.id}
                    </Text>
                    <Text style={styles.orderShop}>
                      {order.connection.shopName} ·{" "}
                      {new Date(order.orderedAt).toLocaleDateString("id-ID")}
                    </Text>
                  </View>
                  <Pill
                    label={orderStatusLabel(order)}
                    tone={orderTone(order)}
                  />
                </View>
                <View style={styles.orderProduct}>
                  <Text style={styles.orderProductName} numberOfLines={1}>
                    {firstItem?.name || "Produk marketplace"}
                  </Text>
                  <Text style={styles.orderQuantity}>
                    {order.items.reduce(
                      (sum, item) => sum + Number(item.quantity || 0),
                      0,
                    )}{" "}
                    item
                  </Text>
                </View>
                <View style={styles.orderMoneyRow}>
                  <View>
                    <Text style={styles.orderMoneyLabel}>Pendapatan</Text>
                    <Text style={styles.orderRevenue}>
                      {formatRupiah(order.netRevenue)}
                    </Text>
                  </View>
                  <View style={styles.orderProfitWrap}>
                    <Text style={styles.orderMoneyLabel}>
                      Laba {order.feeIsEstimated ? "estimasi" : ""}
                    </Text>
                    <Text
                      style={[
                        styles.orderProfit,
                        displayedProfit < 0 && { color: colors.negative },
                      ]}
                    >
                      {formatRupiah(displayedProfit)}
                    </Text>
                  </View>
                </View>
                <View style={styles.orderTags}>
                  {order.isCod ? (
                    <Pill label="COD" tone="warning" />
                  ) : (
                    <Pill label="Non-COD" />
                  )}
                  {order.costOfGoods <= 0 ? (
                    <Pill label="HPP kosong" tone="negative" />
                  ) : null}
                </View>
              </Card>
            );
          })}
          {!orders.length ? (
            <Empty
              icon="bag-handle-outline"
              title={
                appliedSearch ? "Pesanan tidak ditemukan" : "Belum ada pesanan"
              }
              message={
                appliedSearch
                  ? "Coba kata kunci lain."
                  : "Hubungkan toko dan jalankan sinkronisasi pertama."
              }
            />
          ) : null}
        </>
      ) : null}

      {tab === "products" && productsQuery.data ? (
        <>
          <SectionHeader
            eyebrow={`${productsWithoutCost} belum lengkap`}
            title="HPP produk"
          />
          <Text style={styles.sectionCopy}>
            Ketuk produk untuk menyimpan biaya per unit. Pesanan lama yang cocok
            akan dihitung ulang.
          </Text>
          {products.map((product) => (
            <Pressable
              key={product.id}
              accessibilityRole="button"
              onPress={() => {
                setProductModal(product);
                setCost(
                  product.currentCost == null
                    ? ""
                    : String(product.currentCost),
                );
              }}
              style={({ pressed }) => [
                styles.productCard,
                pressed && styles.pressed,
              ]}
            >
              <View
                style={[
                  styles.productIcon,
                  !product.currentCost && { backgroundColor: colors.amberSoft },
                ]}
              >
                <Ionicons
                  name="cube-outline"
                  size={19}
                  color={product.currentCost ? colors.brand : colors.amber}
                />
              </View>
              <View style={styles.productCopy}>
                <Text style={styles.productName} numberOfLines={2}>
                  {product.name}
                </Text>
                <Text style={styles.productMeta}>
                  {product.connection.shopName} ·{" "}
                  {product.externalSku || "Tanpa SKU"}
                </Text>
              </View>
              <View style={styles.productCost}>
                <Text style={styles.productCostLabel}>HPP/unit</Text>
                <Text
                  style={[
                    styles.productCostValue,
                    !product.currentCost && { color: colors.amber },
                  ]}
                >
                  {product.currentCost
                    ? formatRupiah(product.currentCost)
                    : "Belum diisi"}
                </Text>
              </View>
            </Pressable>
          ))}
          {!products.length ? (
            <Empty
              icon="cube-outline"
              title="Produk belum tersinkron"
              message="Jalankan sinkronisasi produk dari tab Toko."
            />
          ) : null}
        </>
      ) : null}

      {tab === "stores" && connectionsQuery.data ? (
        <>
          <SectionHeader
            eyebrow={`${connections.length} terhubung`}
            title="Toko Anda"
          />
          {connections.map((connection) => {
            const syncing = syncingId === connection.id;
            return (
              <Card key={connection.id} style={styles.storeCard}>
                <View style={styles.storeTop}>
                  <View
                    style={[
                      styles.storeIcon,
                      {
                        backgroundColor:
                          connection.platform === "TIKTOK_SHOP"
                            ? colors.cardMuted
                            : colors.coralSoft,
                      },
                    ]}
                  >
                    <Ionicons
                      name={
                        connection.platform === "TIKTOK_SHOP"
                          ? "musical-notes"
                          : "bag-handle"
                      }
                      size={21}
                      color={
                        connection.platform === "TIKTOK_SHOP"
                          ? colors.ink
                          : colors.coral
                      }
                    />
                  </View>
                  <View style={styles.storeCopy}>
                    <Text style={styles.storeName}>{connection.shopName}</Text>
                    <Text style={styles.storePlatform}>
                      {platformLabel(connection.platform)}
                    </Text>
                  </View>
                  <Pill
                    label={
                      connection.status === "ACTIVE"
                        ? "Aktif"
                        : connection.status
                    }
                    tone={connectionTone(connection.status)}
                  />
                </View>
                <View style={styles.storeSyncInfo}>
                  <Ionicons
                    name="sync-outline"
                    size={14}
                    color={colors.muted}
                  />
                  <Text style={styles.storeSyncText}>
                    {syncing
                      ? `Menyinkronkan ${syncStage}…`
                      : connection.lastOrderSyncAt
                        ? `Terakhir ${new Date(connection.lastOrderSyncAt).toLocaleString("id-ID")}`
                        : "Belum pernah disinkronkan"}
                  </Text>
                </View>
                {connection.lastSyncError ? (
                  <Text style={styles.syncError}>
                    {connection.lastSyncError}
                  </Text>
                ) : null}
                <View style={styles.storeActions}>
                  <View style={styles.storePrimaryAction}>
                    <PrimaryButton
                      compact
                      icon="sync"
                      title={syncing ? `${syncStage}…` : "Sinkronkan"}
                      disabled={Boolean(syncingId)}
                      onPress={() => void syncConnection(connection)}
                    />
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Putuskan ${connection.shopName}`}
                    disabled={Boolean(syncingId)}
                    onPress={() => disconnect(connection)}
                    style={styles.disconnectButton}
                  >
                    <Ionicons
                      name="unlink-outline"
                      size={19}
                      color={colors.negative}
                    />
                  </Pressable>
                </View>
              </Card>
            );
          })}

          <SectionHeader eyebrow="Integrasi" title="Hubungkan toko" />
          <Card style={styles.connectCard}>
            <View
              style={[
                styles.connectIcon,
                { backgroundColor: colors.cardMuted },
              ]}
            >
              <Ionicons name="musical-notes" size={22} color={colors.ink} />
            </View>
            <View style={styles.connectCopy}>
              <Text style={styles.connectTitle}>TikTok Shop</Text>
              <Text style={styles.connectText}>
                Otorisasi dibuka melalui browser aman TikTok.
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              disabled={Boolean(connectingPlatform)}
              onPress={() => void connectMarketplace("TIKTOK_SHOP")}
              style={({ pressed }) => [
                styles.connectButton,
                pressed && styles.pressed,
              ]}
            >
              <Text style={styles.connectButtonText}>
                {connectingPlatform === "TIKTOK_SHOP" ? "Membuka…" : "Hubungkan"}
              </Text>
            </Pressable>
          </Card>
          <Card style={styles.connectCard}>
            <View
              style={[
                styles.connectIcon,
                { backgroundColor: colors.coralSoft },
              ]}
            >
              <Ionicons name="bag-handle" size={22} color={colors.coral} />
            </View>
            <View style={styles.connectCopy}>
              <Text style={styles.connectTitle}>Shopee</Text>
              <Text style={styles.connectText}>
                {canUseShopee
                  ? "Otorisasi dibuka melalui browser aman Shopee."
                  : "Integrasi Shopee sedang dalam pengembangan."}
              </Text>
            </View>
            {canUseShopee ? (
              <Pressable
                accessibilityRole="button"
                disabled={Boolean(connectingPlatform)}
                onPress={() => void connectMarketplace("SHOPEE")}
                style={({ pressed }) => [
                  styles.connectButton,
                  pressed && styles.pressed,
                ]}
              >
                <Text style={styles.connectButtonText}>
                  {connectingPlatform === "SHOPEE" ? "Membuka…" : "Hubungkan"}
                </Text>
              </Pressable>
            ) : (
              <Pill label="Coming Soon" tone="warning" />
            )}
          </Card>
        </>
      ) : null}

      <Modal
        visible={Boolean(productModal)}
        transparent
        animationType="slide"
        onRequestClose={() => setProductModal(null)}
      >
        <View style={styles.modalShade}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <View style={styles.modalTitleWrap}>
                <Text style={styles.modalEyebrow}>BIAYA PER UNIT</Text>
                <Text style={styles.modalTitle} numberOfLines={2}>
                  {productModal?.name}
                </Text>
                <Text style={styles.modalMeta}>
                  {productModal?.connection.shopName} ·{" "}
                  {productModal?.externalSku || "Tanpa SKU"}
                </Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Tutup"
                onPress={() => setProductModal(null)}
                style={styles.closeButton}
              >
                <Ionicons name="close" size={20} color={colors.ink} />
              </Pressable>
            </View>
            <Text style={styles.fieldLabel}>HPP produk</Text>
            <CurrencyInput
              value={cost}
              onChangeValue={setCost}
              accessibilityLabel="HPP produk per unit"
            />
            <View style={styles.hppNotice}>
              <Ionicons
                name="calculator-outline"
                size={18}
                color={colors.brand}
              />
              <Text style={styles.hppNoticeText}>
                Nilai ini dipakai untuk menghitung laba semua pesanan dengan SKU
                yang sama.
              </Text>
            </View>
            <View style={styles.modalActions}>
              <PrimaryButton
                title={savingCost ? "Menyimpan…" : "Simpan HPP"}
                disabled={savingCost}
                onPress={() => void saveCost()}
              />
              <SecondaryButton
                title="Batal"
                onPress={() => setProductModal(null)}
              />
            </View>
          </View>
        </View>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { gap: 16 },
  tabs: {
    flexDirection: "row",
    gap: 4,
    borderRadius: radii.medium,
    backgroundColor: colors.cardMuted,
    padding: 4,
  },
  tab: {
    minHeight: 53,
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    borderRadius: 9,
  },
  tabActive: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.line,
  },
  tabText: { color: colors.muted, fontSize: 10, fontWeight: "800" },
  tabTextActive: { color: colors.ink },
  platforms: { flexDirection: "row", gap: 7 },
  platform: {
    flex: 1,
    minHeight: 42,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.card,
  },
  platformActive: {
    borderColor: colors.brand,
    backgroundColor: colors.mintSoft,
  },
  platformText: { color: colors.muted, fontSize: 9, fontWeight: "800" },
  platformTextActive: { color: colors.brandDark },
  periodPicker: {
    minHeight: 72,
    flexDirection: "row",
    alignItems: "center",
    gap: 11,
    borderRadius: radii.medium,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 11,
  },
  periodButton: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 13,
    backgroundColor: colors.cardMuted,
  },
  periodCopy: { flex: 1, alignItems: "center" },
  periodLabel: {
    color: colors.ink,
    fontSize: 14,
    fontWeight: "900",
    textTransform: "capitalize",
  },
  periodHint: { color: colors.muted, fontSize: 9, marginTop: 3 },
  hero: {
    overflow: "hidden",
    backgroundColor: colors.brandDeep,
    borderColor: colors.brandDeep,
    padding: 20,
  },
  heroOrbit: {
    position: "absolute",
    width: 185,
    height: 185,
    borderRadius: 93,
    borderWidth: 31,
    borderColor: "rgba(52,211,153,0.08)",
    right: -87,
    top: -87,
  },
  heroTop: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 12,
  },
  heroEyebrow: {
    color: "rgba(255,255,255,0.56)",
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 1.15,
  },
  heroShop: {
    color: colors.white,
    fontSize: 13,
    fontWeight: "800",
    marginTop: 4,
  },
  heroAmount: {
    color: colors.white,
    fontSize: 32,
    fontWeight: "900",
    letterSpacing: -1,
    marginTop: 23,
    fontVariant: ["tabular-nums"],
  },
  profitRail: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "rgba(255,255,255,0.16)",
    marginTop: 18,
    paddingTop: 14,
  },
  profitStep: { flex: 1 },
  profitLabel: {
    color: "rgba(255,255,255,0.48)",
    fontSize: 8,
    fontWeight: "700",
  },
  profitValue: {
    color: colors.white,
    fontSize: 11,
    fontWeight: "900",
    marginTop: 3,
  },
  metricGrid: { flexDirection: "row", flexWrap: "wrap", gap: 9 },
  metricCard: {
    width: "48.6%",
    minHeight: 112,
    borderRadius: radii.medium,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 13,
  },
  metricIcon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  metricLabel: {
    color: colors.muted,
    fontSize: 10,
    fontWeight: "700",
    marginTop: 11,
  },
  metricValue: {
    fontSize: 18,
    fontWeight: "900",
    marginTop: 3,
    fontVariant: ["tabular-nums"],
  },
  trendCard: { gap: 12 },
  trendRow: {
    minHeight: 34,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  trendDate: { width: 47, color: colors.muted, fontSize: 9, fontWeight: "700" },
  trendBars: { flex: 1, gap: 4 },
  trendBar: { height: 5, borderRadius: 3 },
  revenueBar: { backgroundColor: colors.blue },
  profitBar: { backgroundColor: colors.brand },
  lossBar: { backgroundColor: colors.negative },
  trendAmount: {
    width: 63,
    color: colors.brand,
    fontSize: 9,
    fontWeight: "900",
    textAlign: "right",
  },
  legend: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line,
    paddingTop: 11,
  },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 5 },
  legendDot: { width: 8, height: 8, borderRadius: 3 },
  legendText: { color: colors.muted, fontSize: 9 },
  emptyCopy: {
    color: colors.muted,
    fontSize: 11,
    textAlign: "center",
    paddingVertical: 15,
  },
  actionNotice: {
    minHeight: 82,
    flexDirection: "row",
    alignItems: "center",
    gap: 11,
    borderRadius: radii.medium,
    borderWidth: 1,
    borderColor: colors.warningLine,
    backgroundColor: colors.amberSoft,
    padding: 14,
  },
  noticeIcon: {
    width: 42,
    height: 42,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.card,
  },
  noticeCopy: { flex: 1 },
  noticeTitle: { color: colors.ink, fontSize: 12, fontWeight: "900" },
  noticeText: {
    color: colors.muted,
    fontSize: 10,
    lineHeight: 15,
    marginTop: 3,
  },
  searchRow: { flexDirection: "row", gap: 8 },
  searchBox: {
    minHeight: 49,
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderRadius: radii.small,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.card,
    paddingHorizontal: 13,
  },
  searchInput: { flex: 1, color: colors.ink, fontSize: 12 },
  searchButton: {
    width: 49,
    height: 49,
    borderRadius: radii.small,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.brand,
  },
  orderCard: { gap: 13 },
  orderTop: { flexDirection: "row", alignItems: "center", gap: 9 },
  orderPlatformIcon: {
    width: 38,
    height: 38,
    borderRadius: 13,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.mintSoft,
  },
  orderCopy: { flex: 1, minWidth: 0 },
  orderNumber: { color: colors.ink, fontSize: 12, fontWeight: "900" },
  orderShop: { color: colors.muted, fontSize: 9, marginTop: 3 },
  orderProduct: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 10,
    borderRadius: radii.small,
    backgroundColor: colors.cardMuted,
    padding: 10,
  },
  orderProductName: {
    flex: 1,
    color: colors.ink,
    fontSize: 10,
    fontWeight: "800",
  },
  orderQuantity: { color: colors.muted, fontSize: 9, fontWeight: "700" },
  orderMoneyRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 12,
  },
  orderMoneyLabel: { color: colors.muted, fontSize: 9, fontWeight: "700" },
  orderRevenue: {
    color: colors.ink,
    fontSize: 14,
    fontWeight: "900",
    marginTop: 3,
  },
  orderProfitWrap: { alignItems: "flex-end" },
  orderProfit: {
    color: colors.brand,
    fontSize: 14,
    fontWeight: "900",
    marginTop: 3,
  },
  orderTags: { flexDirection: "row", gap: 6 },
  sectionCopy: {
    color: colors.muted,
    fontSize: 11,
    lineHeight: 17,
    marginTop: -9,
  },
  productCard: {
    minHeight: 88,
    flexDirection: "row",
    alignItems: "center",
    gap: 11,
    borderRadius: radii.medium,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 13,
  },
  productIcon: {
    width: 44,
    height: 44,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.mintSoft,
  },
  productCopy: { flex: 1, minWidth: 0 },
  productName: {
    color: colors.ink,
    fontSize: 12,
    fontWeight: "900",
    lineHeight: 16,
  },
  productMeta: { color: colors.muted, fontSize: 9, marginTop: 4 },
  productCost: { alignItems: "flex-end" },
  productCostLabel: { color: colors.muted, fontSize: 8, fontWeight: "700" },
  productCostValue: {
    color: colors.brand,
    fontSize: 11,
    fontWeight: "900",
    marginTop: 4,
  },
  storeCard: { gap: 13 },
  storeTop: { flexDirection: "row", alignItems: "center", gap: 11 },
  storeIcon: {
    width: 47,
    height: 47,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  storeCopy: { flex: 1 },
  storeName: { color: colors.ink, fontSize: 14, fontWeight: "900" },
  storePlatform: { color: colors.muted, fontSize: 10, marginTop: 3 },
  storeSyncInfo: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line,
    paddingTop: 12,
  },
  storeSyncText: { flex: 1, color: colors.muted, fontSize: 10 },
  syncError: { color: colors.negative, fontSize: 10, lineHeight: 15 },
  storeActions: { flexDirection: "row", alignItems: "center", gap: 8 },
  storePrimaryAction: { flex: 1 },
  disconnectButton: {
    width: 48,
    height: 44,
    borderRadius: radii.small,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: colors.negativeLine,
    backgroundColor: colors.coralSoft,
  },
  connectCard: {
    minHeight: 82,
    flexDirection: "row",
    alignItems: "center",
    gap: 11,
  },
  connectIcon: {
    width: 46,
    height: 46,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
  },
  connectCopy: { flex: 1 },
  connectTitle: { color: colors.ink, fontSize: 13, fontWeight: "900" },
  connectText: {
    color: colors.muted,
    fontSize: 9,
    lineHeight: 14,
    marginTop: 3,
  },
  connectButton: {
    minHeight: 38,
    justifyContent: "center",
    borderRadius: radii.pill,
    backgroundColor: colors.brand,
    paddingHorizontal: 13,
  },
  connectButtonText: { color: colors.white, fontSize: 10, fontWeight: "900" },
  modalShade: {
    flex: 1,
    justifyContent: "flex-end",
    backgroundColor: "rgba(2,6,23,0.58)",
  },
  modalCard: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    backgroundColor: colors.card,
    padding: 20,
  },
  modalHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
    marginBottom: 18,
  },
  modalTitleWrap: { flex: 1 },
  modalEyebrow: {
    color: colors.brand,
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 1.15,
  },
  modalTitle: {
    color: colors.ink,
    fontSize: 20,
    fontWeight: "900",
    lineHeight: 25,
    marginTop: 4,
  },
  modalMeta: { color: colors.muted, fontSize: 10, marginTop: 4 },
  closeButton: {
    width: 40,
    height: 40,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.cardMuted,
  },
  fieldLabel: {
    color: colors.ink,
    fontSize: 12,
    fontWeight: "900",
    marginBottom: 8,
  },
  hppNotice: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    borderRadius: radii.medium,
    backgroundColor: colors.mintSoft,
    marginTop: 14,
    padding: 12,
  },
  hppNoticeText: { flex: 1, color: colors.muted, fontSize: 10, lineHeight: 15 },
  modalActions: { gap: 9, marginTop: 18 },
  pressed: { opacity: 0.78, transform: [{ scale: 0.988 }] },
});
