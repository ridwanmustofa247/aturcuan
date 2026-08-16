import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import {
  BrandMark,
  CachedNotice,
  Empty,
  IconButton,
  LoadingBlock,
  Pill,
  Screen,
  SectionHeader,
  colors,
  formatCompactRupiah,
  formatRupiah,
  getInitials,
  radii,
} from '@/components/ui';
import { useApiData } from '@/hooks/use-api-data';
import { useAuth } from '@/providers/AuthProvider';

type RecentTransaction = {
  id: string;
  date: string;
  description?: string | null;
  amount: number;
  type: 'INCOME' | 'EXPENSE';
  categoryName?: string | null;
  categoryColor?: string | null;
  accountName?: string | null;
};

type DashboardData = {
  totalIncome?: number;
  totalExpense?: number;
  totalBalance?: number;
  profit?: number;
  profitMargin?: number;
  periodLabel?: string;
  transferRecommendationCount?: number;
  unallocatedIncomeCount?: number;
  unallocatedIncomeAmount?: number;
  recentTransactions?: RecentTransaction[];
  summary?: {
    income?: number;
    expense?: number;
    balance?: number;
  };
};

function greeting() {
  const hour = new Date().getHours();
  if (hour < 11) return 'Selamat pagi';
  if (hour < 15) return 'Selamat siang';
  if (hour < 18) return 'Selamat sore';
  return 'Selamat malam';
}

function transactionDate(value: string) {
  const date = new Date(value);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);

  if (date.toDateString() === today.toDateString()) return 'Hari ini';
  if (date.toDateString() === yesterday.toDateString()) return 'Kemarin';
  return date.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' });
}

function QuickAction({
  icon,
  label,
  onPress,
  tone = 'brand',
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  tone?: 'brand' | 'coral' | 'amber';
}) {
  const palette = {
    brand: { surface: colors.mint, icon: colors.brandDark },
    coral: { surface: colors.coralSoft, icon: colors.coral },
    amber: { surface: colors.amberSoft, icon: colors.amber },
  }[tone];

  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.quickAction, pressed && styles.pressed]}
    >
      <View style={[styles.quickIcon, { backgroundColor: palette.surface }]}>
        <Ionicons name={icon} size={21} color={palette.icon} />
      </View>
      <Text style={styles.quickLabel}>{label}</Text>
    </Pressable>
  );
}

export default function HomeScreen() {
  const { user } = useAuth();
  const [balanceVisible, setBalanceVisible] = useState(true);
  const { data, loading, error, cachedAt, refresh } = useApiData<DashboardData>(
    'dashboard',
    '/api/dashboard?preset=this_month'
  );

  const income = Number(data?.summary?.income ?? data?.totalIncome ?? 0);
  const expense = Number(data?.summary?.expense ?? data?.totalExpense ?? 0);
  const totalBalance = Number(data?.summary?.balance ?? data?.totalBalance ?? 0);
  const profit = Number(data?.profit ?? income - expense);
  const rawMargin = income > 0 ? (profit / income) * 100 : 0;
  const margin = Number.isFinite(data?.profitMargin) ? Number(data?.profitMargin) : rawMargin;
  const healthProgress = Math.max(0, Math.min(100, margin));
  const recent = data?.recentTransactions?.slice(0, 4) || [];
  const firstName = user?.name?.trim().split(/\s+/)[0] || 'Sobat Cuan';
  const transferRecommendationCount = Number(
    data?.transferRecommendationCount || 0
  );
  const unallocatedIncomeCount = Number(
    data?.unallocatedIncomeCount || 0
  );
  const hasAction =
    transferRecommendationCount > 0 || unallocatedIncomeCount > 0;

  return (
    <Screen
      safeTop
      refreshing={loading}
      onRefresh={() => void refresh()}
      contentContainerStyle={styles.screenContent}
    >
      <View style={styles.header}>
        <View style={styles.identity}>
          <BrandMark size={42} />
          <View style={styles.greetingWrap}>
            <Text style={styles.greeting}>{greeting()},</Text>
            <Text style={styles.name}>{firstName}</Text>
            <View style={styles.workspaceRow}>
              <View style={styles.liveDot} />
              <Text style={styles.workspace} numberOfLines={1}>
                {user?.companyName || 'Workspace aktif'}
              </Text>
            </View>
          </View>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Buka pengaturan profil"
          onPress={() => router.push('/(app)/settings')}
          style={({ pressed }) => [styles.avatar, pressed && styles.pressed]}
        >
          <Text style={styles.avatarText}>{getInitials(user?.name)}</Text>
        </Pressable>
      </View>

      {loading && !data ? <LoadingBlock label="Menyusun ringkasan bulan ini…" /> : null}
      {error && !data ? (
        <Empty
          icon="cloud-offline-outline"
          title="Data belum tersambung"
          message={error}
        />
      ) : null}

      {data ? (
        <>
          <View style={styles.balanceCard}>
            <View pointerEvents="none" style={styles.orbitLarge} />
            <View pointerEvents="none" style={styles.orbitSmall} />
            <View style={styles.balanceTop}>
              <View style={styles.periodPill}>
                <Ionicons name="calendar-clear-outline" size={13} color={colors.white} />
                <Text style={styles.periodText}>{data.periodLabel || 'Bulan ini'}</Text>
              </View>
              <IconButton
                tone="dark"
                icon={balanceVisible ? 'eye-outline' : 'eye-off-outline'}
                label={balanceVisible ? 'Sembunyikan saldo' : 'Tampilkan saldo'}
                onPress={() => setBalanceVisible((current) => !current)}
              />
            </View>
            <Text style={styles.balanceLabel}>SALDO SELURUH REKENING</Text>
            <Text
              style={styles.balanceAmount}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.7}
            >
              {balanceVisible ? formatRupiah(totalBalance) : 'Rp ••••••••'}
            </Text>
            <View style={styles.balanceFooter}>
              <View style={styles.healthBadge}>
                <View
                  style={[
                    styles.healthDot,
                    { backgroundColor: profit >= 0 ? colors.lime : colors.coral },
                  ]}
                />
                <Text style={styles.healthBadgeText}>
                  {profit >= 0 ? 'Arus kas positif' : 'Perlu perhatian'}
                </Text>
              </View>
              <Text style={styles.profitText}>
                {profit >= 0 ? '+' : '-'}
                {formatCompactRupiah(Math.abs(profit))}
              </Text>
            </View>
          </View>

          <View style={styles.quickRow}>
            <QuickAction
              icon="add"
              label="Catat"
              onPress={() => router.push('/(app)/transaction-new')}
            />
            <QuickAction
              icon="swap-horizontal"
              label="Transfer"
              tone="coral"
              onPress={() => router.push('/(app)/transfer-new')}
            />
            <QuickAction
              icon="pie-chart"
              label="Atur kantong"
              tone="amber"
              onPress={() => router.push('/(app)/(tabs)/budget')}
            />
          </View>

          <SectionHeader title="Arus kas" eyebrow="Bulan berjalan" />
          <View style={styles.flowRow}>
            <View style={[styles.flowCard, styles.incomeCard]}>
              <View style={[styles.flowIcon, { backgroundColor: colors.mint }]}>
                <Ionicons name="arrow-down" size={18} color={colors.positive} />
              </View>
              <Text style={styles.flowLabel}>Pemasukan</Text>
              <Text
                style={[styles.flowAmount, { color: colors.positive }]}
                numberOfLines={1}
                adjustsFontSizeToFit
              >
                {formatCompactRupiah(income)}
              </Text>
            </View>
            <View style={[styles.flowCard, styles.expenseCard]}>
              <View style={[styles.flowIcon, { backgroundColor: colors.coralSoft }]}>
                <Ionicons name="arrow-up" size={18} color={colors.negative} />
              </View>
              <Text style={styles.flowLabel}>Pengeluaran</Text>
              <Text
                style={[styles.flowAmount, { color: colors.negative }]}
                numberOfLines={1}
                adjustsFontSizeToFit
              >
                {formatCompactRupiah(expense)}
              </Text>
            </View>
          </View>

          <View style={[styles.insightCard, hasAction && styles.insightCardWarning]}>
            <View style={styles.insightTop}>
              <View style={styles.insightIcon}>
                <Ionicons
                  name={hasAction ? 'sparkles' : 'pulse'}
                  size={20}
                  color={hasAction ? colors.amber : colors.brand}
                />
              </View>
              <View style={styles.insightCopy}>
                <Text style={styles.insightTitle}>
                  {hasAction ? 'Ada yang perlu dirapikan' : 'Keuangan bulan ini'}
                </Text>
                <Text style={styles.insightDescription}>
                  {hasAction
                    ? `${Number(data.transferRecommendationCount || 0)} saran transfer · ${Number(data.unallocatedIncomeCount || 0)} pemasukan belum dialokasikan`
                    : margin > 0
                      ? `${margin.toLocaleString('id-ID', { maximumFractionDigits: 1 })}% pemasukan berhasil menjadi surplus.`
                      : 'Mulai catat transaksi agar kesehatan arus kas dapat dihitung.'}
                </Text>
              </View>
              {hasAction ? <Pill label="Tinjau" tone="warning" /> : null}
            </View>
            {!hasAction ? (
              <View style={styles.progressTrack}>
                <View style={[styles.progressFill, { width: `${healthProgress}%` }]} />
              </View>
            ) : (
              <Pressable
                accessibilityRole="button"
                onPress={() =>
                  router.push(
                    transferRecommendationCount > 0
                      ? '/(app)/(tabs)/accounts'
                      : '/(app)/(tabs)/budget'
                  )
                }
                style={({ pressed }) => [
                  styles.insightAction,
                  pressed && styles.pressed,
                ]}
              >
                <Text style={styles.insightActionText}>
                  {transferRecommendationCount > 0
                    ? 'Lihat saran transfer'
                    : 'Atur pemasukan'}
                </Text>
                <Ionicons
                  name="arrow-forward"
                  size={16}
                  color={colors.brandDark}
                />
              </Pressable>
            )}
          </View>

          <SectionHeader
            title="Aktivitas terbaru"
            actionLabel="Lihat semua"
            onAction={() => router.push('/(app)/(tabs)/transactions')}
          />
          {recent.length ? (
            <View style={styles.activityCard}>
              {recent.map((transaction, index) => {
                const incomeTransaction = transaction.type === 'INCOME';
                return (
                  <View
                    key={transaction.id}
                    style={[
                      styles.transactionRow,
                      index < recent.length - 1 && styles.transactionDivider,
                    ]}
                  >
                    <View
                      style={[
                        styles.transactionIcon,
                        {
                          backgroundColor: incomeTransaction
                            ? colors.mintSoft
                            : colors.coralSoft,
                        },
                      ]}
                    >
                      <Ionicons
                        name={incomeTransaction ? 'arrow-down' : 'arrow-up'}
                        size={17}
                        color={incomeTransaction ? colors.positive : colors.negative}
                      />
                    </View>
                    <View style={styles.transactionCopy}>
                      <Text style={styles.transactionTitle} numberOfLines={1}>
                        {transaction.description ||
                          transaction.categoryName ||
                          'Transaksi'}
                      </Text>
                      <Text style={styles.transactionMeta} numberOfLines={1}>
                        {transaction.categoryName || 'Tanpa kategori'} ·{' '}
                        {transactionDate(transaction.date)}
                      </Text>
                    </View>
                    <Text
                      style={[
                        styles.transactionAmount,
                        {
                          color: incomeTransaction
                            ? colors.positive
                            : colors.negative,
                        },
                      ]}
                      numberOfLines={1}
                    >
                      {incomeTransaction ? '+' : '-'}
                      {formatCompactRupiah(transaction.amount)}
                    </Text>
                  </View>
                );
              })}
            </View>
          ) : (
            <Empty
              icon="receipt-outline"
              title="Belum ada aktivitas"
              message="Transaksi pertama Anda akan muncul di sini."
            />
          )}
        </>
      ) : null}

      <CachedNotice at={cachedAt} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  screenContent: {
    gap: 17,
  },
  header: {
    minHeight: 72,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  identity: {
    minWidth: 0,
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingRight: 12,
  },
  greetingWrap: {
    minWidth: 0,
    flex: 1,
  },
  greeting: {
    color: colors.muted,
    fontSize: 13,
    fontWeight: '600',
  },
  name: {
    color: colors.ink,
    fontSize: 25,
    lineHeight: 30,
    fontWeight: '900',
    letterSpacing: -0.75,
  },
  workspaceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 3,
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.positive,
  },
  workspace: {
    color: colors.muted,
    fontSize: 11,
    fontWeight: '700',
    flexShrink: 1,
  },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 17,
    backgroundColor: colors.mint,
    borderWidth: 1,
    borderColor: colors.brandLine,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    color: colors.brandDeep,
    fontSize: 15,
    fontWeight: '900',
  },
  balanceCard: {
    minHeight: 221,
    overflow: 'hidden',
    borderRadius: radii.large,
    backgroundColor: colors.brandDeep,
    padding: 20,
    shadowColor: colors.brandInk,
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.2,
    shadowRadius: 24,
    elevation: 8,
  },
  orbitLarge: {
    position: 'absolute',
    width: 240,
    height: 240,
    borderRadius: 120,
    borderWidth: 38,
    borderColor: 'rgba(203,233,120,0.09)',
    right: -112,
    top: -78,
  },
  orbitSmall: {
    position: 'absolute',
    width: 105,
    height: 105,
    borderRadius: 53,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.13)',
    right: 23,
    top: 23,
  },
  balanceTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  periodPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.12)',
    paddingVertical: 7,
    paddingHorizontal: 10,
  },
  periodText: {
    color: colors.white,
    fontSize: 11,
    fontWeight: '800',
  },
  balanceLabel: {
    color: 'rgba(255,255,255,0.62)',
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1.35,
    marginTop: 24,
  },
  balanceAmount: {
    color: colors.white,
    fontSize: 34,
    lineHeight: 43,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
    letterSpacing: -1.4,
    marginTop: 3,
  },
  balanceFooter: {
    marginTop: 'auto',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  healthBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  healthDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  healthBadgeText: {
    color: 'rgba(255,255,255,0.76)',
    fontSize: 11,
    fontWeight: '700',
  },
  profitText: {
    color: colors.lime,
    fontSize: 13,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
  quickRow: {
    flexDirection: 'row',
    gap: 10,
  },
  quickAction: {
    flex: 1,
    minHeight: 92,
    borderRadius: radii.medium,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 12,
    justifyContent: 'space-between',
  },
  quickIcon: {
    width: 40,
    height: 40,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickLabel: {
    color: colors.ink,
    fontSize: 12,
    fontWeight: '800',
    marginTop: 10,
  },
  pressed: {
    opacity: 0.78,
    transform: [{ scale: 0.985 }],
  },
  flowRow: {
    flexDirection: 'row',
    gap: 11,
  },
  flowCard: {
    flex: 1,
    minHeight: 136,
    borderRadius: radii.medium,
    padding: 15,
    borderWidth: 1,
  },
  incomeCard: {
    backgroundColor: colors.mintSoft,
    borderColor: colors.brandLine,
  },
  expenseCard: {
    backgroundColor: colors.coralSoft,
    borderColor: colors.negativeLine,
  },
  flowIcon: {
    width: 35,
    height: 35,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 15,
  },
  flowLabel: {
    color: colors.muted,
    fontSize: 11,
    fontWeight: '700',
  },
  flowAmount: {
    fontSize: 20,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
    letterSpacing: -0.65,
    marginTop: 4,
  },
  insightCard: {
    borderRadius: radii.medium,
    backgroundColor: colors.mintSoft,
    borderWidth: 1,
    borderColor: colors.brandLine,
    padding: 16,
  },
  insightCardWarning: {
    backgroundColor: colors.amberSoft,
    borderColor: colors.warningLine,
  },
  insightTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 11,
  },
  insightIcon: {
    width: 38,
    height: 38,
    borderRadius: 13,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  insightCopy: {
    flex: 1,
  },
  insightTitle: {
    color: colors.ink,
    fontSize: 14,
    fontWeight: '900',
  },
  insightDescription: {
    color: colors.muted,
    fontSize: 12,
    lineHeight: 18,
    marginTop: 3,
  },
  progressTrack: {
    height: 7,
    borderRadius: 4,
    backgroundColor: colors.lineStrong,
    overflow: 'hidden',
    marginTop: 14,
  },
  progressFill: {
    height: 7,
    borderRadius: 4,
    backgroundColor: colors.brand,
  },
  insightAction: {
    alignSelf: 'flex-end',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 12,
    paddingVertical: 6,
  },
  insightActionText: {
    color: colors.brandDark,
    fontSize: 12,
    fontWeight: '900',
  },
  activityCard: {
    backgroundColor: colors.card,
    borderRadius: radii.medium,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 15,
  },
  transactionRow: {
    minHeight: 74,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    paddingVertical: 12,
  },
  transactionDivider: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  },
  transactionIcon: {
    width: 40,
    height: 40,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  transactionCopy: {
    flex: 1,
    minWidth: 0,
  },
  transactionTitle: {
    color: colors.ink,
    fontSize: 13,
    fontWeight: '800',
  },
  transactionMeta: {
    color: colors.muted,
    fontSize: 10,
    fontWeight: '600',
    marginTop: 4,
  },
  transactionAmount: {
    maxWidth: 104,
    fontSize: 12,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
});
