import { useCallback, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import {
  CachedNotice,
  Empty,
  IconButton,
  LoadingBlock,
  PageTitle,
  Pill,
  PrimaryButton,
  Screen,
  SecondaryButton,
  SectionHeader,
  colors,
  formatRupiah,
  radii,
} from '@/components/ui';
import { useApiData } from '@/hooks/use-api-data';

type Account = {
  id: string;
  name: string;
  type: string;
  color?: string | null;
  balance?: number;
  currentBalance?: number;
  initialBalance?: number;
  lockedByPlanLimit?: boolean;
  group?: {
    id: string;
    name: string;
    color?: string | null;
  } | null;
};

type TransferRecommendation = {
  id: string;
  fromAccountId: string;
  fromAccountName: string;
  fromAccountColor?: string | null;
  toAccountId: string;
  toAccountName: string;
  toAccountColor?: string | null;
  amount: number;
  reason: string;
};

type AccountsPayload = {
  accounts: Account[];
  insights?: {
    recommendations?: TransferRecommendation[];
    pocketAdvanceRecommendations?: unknown[];
  };
};

function accountIcon(type: string): keyof typeof Ionicons.glyphMap {
  if (type === 'CASH') return 'cash-outline';
  if (type === 'EWALLET') return 'phone-portrait-outline';
  return 'business-outline';
}

function accountType(type: string) {
  if (type === 'CASH') return 'Kas';
  if (type === 'EWALLET') return 'E-Wallet';
  if (type === 'BANK') return 'Bank';
  return type || 'Rekening';
}

function safeColor(value?: string | null) {
  return value && /^#[0-9a-f]{6}$/i.test(value) ? value : colors.brand;
}

function balanceOf(account: Account) {
  return Number(account.balance ?? account.currentBalance ?? account.initialBalance ?? 0);
}

export default function AccountsScreen() {
  const [balanceVisible, setBalanceVisible] = useState(true);
  const { data, loading, error, cachedAt, refresh } = useApiData<AccountsPayload>(
    'accounts',
    '/api/accounts?insights=1'
  );

  const hasFocused = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (!hasFocused.current) {
        hasFocused.current = true;
        return;
      }

      const refreshTimer = setTimeout(() => {
        void refresh();
      }, 0);
      return () => clearTimeout(refreshTimer);
    }, [refresh])
  );

  const accounts = data?.accounts || [];
  const totalBalance = accounts.reduce((sum, account) => sum + balanceOf(account), 0);
  const positiveBalance = accounts.reduce(
    (sum, account) => sum + Math.max(0, balanceOf(account)),
    0
  );
  const transferRecommendations = data?.insights?.recommendations || [];
  const pocketRecommendationCount = Number(
    data?.insights?.pocketAdvanceRecommendations?.length || 0
  );
  const recommendationCount =
    transferRecommendations.length + pocketRecommendationCount;

  const openRecommendation = (recommendation: TransferRecommendation) => {
    router.push({
      pathname: '/(app)/transfer-new',
      params: {
        recommendationId: recommendation.id,
        fromAccountId: recommendation.fromAccountId,
        toAccountId: recommendation.toAccountId,
        amount: String(Math.round(recommendation.amount)),
        reason: recommendation.reason,
      },
    });
  };

  return (
    <Screen
      safeTop
      refreshing={loading}
      onRefresh={() => void refresh()}
      contentContainerStyle={styles.screenContent}
    >
      <PageTitle
        eyebrow="Portofolio uang"
        title="Rekening"
        subtitle="Kas, bank, dan dompet digital dalam satu pandangan."
        right={
          <IconButton
            icon="add"
            label="Tambah rekening"
            onPress={() => router.push('/(app)/account-new')}
          />
        }
      />

      {loading && !data ? <LoadingBlock label="Menghitung seluruh saldo…" /> : null}
      {error && !data ? (
        <Empty
          icon="cloud-offline-outline"
          title="Rekening belum tersambung"
          message={error}
        />
      ) : null}

      {data ? (
        <>
          <View style={styles.hero}>
            <View pointerEvents="none" style={styles.heroOrbit} />
            <View style={styles.heroTop}>
              <View>
                <Text style={styles.heroEyebrow}>TOTAL SALDO</Text>
                <Text style={styles.heroAccountCount}>
                  {accounts.length} rekening aktif
                </Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={
                  balanceVisible ? 'Sembunyikan saldo' : 'Tampilkan saldo'
                }
                onPress={() => setBalanceVisible((current) => !current)}
                style={({ pressed }) => [
                  styles.eyeButton,
                  pressed && styles.pressed,
                ]}
              >
                <Ionicons
                  name={balanceVisible ? 'eye-outline' : 'eye-off-outline'}
                  size={20}
                  color={colors.white}
                />
              </Pressable>
            </View>
            <Text
              style={styles.heroAmount}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.72}
            >
              {balanceVisible ? formatRupiah(totalBalance) : 'Rp ••••••••'}
            </Text>
            <View style={styles.heroBottom}>
              <View style={styles.heroStatus}>
                <View style={styles.heroStatusDot} />
                <Text style={styles.heroStatusText}>Saldo tersinkron</Text>
              </View>
              {recommendationCount > 0 ? (
                <View style={styles.heroRecommendation}>
                  <Ionicons name="sparkles" size={13} color={colors.lime} />
                  <Text style={styles.heroRecommendationText}>
                    {recommendationCount} saran
                  </Text>
                </View>
              ) : null}
            </View>
          </View>

          <View style={styles.actionRow}>
            <View style={styles.actionButton}>
              <PrimaryButton
                compact
                icon="swap-horizontal"
                title="Transfer"
                onPress={() => router.push('/(app)/transfer-new')}
              />
            </View>
            <View style={styles.actionButton}>
              <SecondaryButton
                compact
                icon="add-circle-outline"
                title="Tambah"
                onPress={() => router.push('/(app)/account-new')}
              />
            </View>
          </View>

          {transferRecommendations.length ? (
            <View style={styles.recommendationSection}>
              <SectionHeader
                eyebrow="Saran transfer"
                title="Rapikan alokasi saldo"
              />
              <View style={styles.recommendationList}>
                {transferRecommendations.map((recommendation) => (
                  <Pressable
                    key={recommendation.id}
                    accessibilityRole="button"
                    accessibilityLabel={`Transfer ${formatRupiah(recommendation.amount)} dari ${recommendation.fromAccountName} ke ${recommendation.toAccountName}`}
                    onPress={() => openRecommendation(recommendation)}
                    style={({ pressed }) => [
                      styles.transferRecommendation,
                      pressed && styles.pressed,
                    ]}
                  >
                    <View style={styles.recommendationTop}>
                      <View style={styles.recommendationBadge}>
                        <Ionicons name="sparkles" size={12} color={colors.amber} />
                        <Text style={styles.recommendationBadgeText}>
                          SIAP DILAKUKAN
                        </Text>
                      </View>
                      <Text style={styles.recommendationAmount}>
                        {formatRupiah(recommendation.amount)}
                      </Text>
                    </View>

                    <View style={styles.recommendationFlow}>
                      <View
                        style={[
                          styles.recommendationDot,
                          {
                            backgroundColor: safeColor(
                              recommendation.fromAccountColor
                            ),
                          },
                        ]}
                      />
                      <Text style={styles.recommendationAccount} numberOfLines={1}>
                        {recommendation.fromAccountName}
                      </Text>
                      <Ionicons
                        name="arrow-forward"
                        size={15}
                        color={colors.mutedLight}
                      />
                      <View
                        style={[
                          styles.recommendationDot,
                          {
                            backgroundColor: safeColor(
                              recommendation.toAccountColor
                            ),
                          },
                        ]}
                      />
                      <Text style={styles.recommendationAccount} numberOfLines={1}>
                        {recommendation.toAccountName}
                      </Text>
                    </View>

                    <Text style={styles.recommendationReason} numberOfLines={2}>
                      {recommendation.reason}
                    </Text>
                    <View style={styles.recommendationAction}>
                      <Text style={styles.recommendationActionText}>
                        Tinjau dan transfer
                      </Text>
                      <Ionicons
                        name="arrow-forward"
                        size={16}
                        color={colors.brand}
                      />
                    </View>
                  </Pressable>
                ))}
              </View>
            </View>
          ) : null}

          {pocketRecommendationCount > 0 ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push('/(app)/(tabs)/budget')}
              style={({ pressed }) => [
                styles.pocketRecommendation,
                pressed && styles.pressed,
              ]}
            >
              <View style={styles.pocketRecommendationIcon}>
                <Ionicons name="pie-chart-outline" size={19} color={colors.amber} />
              </View>
              <View style={styles.recommendationCopy}>
                <Text style={styles.recommendationTitle}>
                  Ada penyesuaian kantong
                </Text>
                <Text style={styles.recommendationText}>
                  {pocketRecommendationCount} saran talangan atau saldo aman menunggu ditinjau.
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.amber} />
            </Pressable>
          ) : null}

          <SectionHeader
            eyebrow="Sumber dana"
            title="Daftar rekening"
            actionLabel="Transfer"
            onAction={() => router.push('/(app)/transfer-new')}
          />

          {accounts.length ? (
            <View style={styles.accountList}>
              {accounts.map((account) => {
                const amount = balanceOf(account);
                const accent = safeColor(account.color);
                const share =
                  positiveBalance > 0
                    ? (Math.max(0, amount) / positiveBalance) * 100
                    : 0;
                const shareWidth =
                  share > 0 ? Math.max(2, Math.min(100, share)) : 0;

                return (
                  <View key={account.id} style={styles.accountCard}>
                    <View style={[styles.accent, { backgroundColor: accent }]} />
                    <View style={styles.accountTop}>
                      <View
                        style={[
                          styles.accountIcon,
                          { backgroundColor: `${accent}18` },
                        ]}
                      >
                        <Ionicons
                          name={accountIcon(account.type)}
                          size={20}
                          color={accent}
                        />
                      </View>
                      <View style={styles.accountCopy}>
                        <View style={styles.accountNameRow}>
                          <Text style={styles.accountName} numberOfLines={1}>
                            {account.name}
                          </Text>
                          {account.lockedByPlanLimit ? (
                            <Pill label="Terkunci" tone="warning" icon="lock-closed" />
                          ) : null}
                        </View>
                        <Text style={styles.accountMeta} numberOfLines={1}>
                          {accountType(account.type)}
                          {account.group?.name ? ` · ${account.group.name}` : ''}
                        </Text>
                      </View>
                    </View>
                    <View style={styles.accountBalanceRow}>
                      <Text style={styles.accountBalanceLabel}>Saldo tersedia</Text>
                      <Text
                        style={[
                          styles.accountBalance,
                          amount < 0 && { color: colors.negative },
                        ]}
                        numberOfLines={1}
                        adjustsFontSizeToFit
                      >
                        {balanceVisible ? formatRupiah(amount) : 'Rp ••••••'}
                      </Text>
                    </View>
                    <View style={styles.shareTrack}>
                      <View
                        style={[
                          styles.shareFill,
                          { width: `${shareWidth}%`, backgroundColor: accent },
                        ]}
                      />
                    </View>
                    <Text style={styles.shareLabel}>
                      {positiveBalance > 0
                        ? `${Math.round(share)}% dari saldo positif`
                        : 'Belum ada saldo positif'}
                    </Text>
                  </View>
                );
              })}
            </View>
          ) : (
            <Empty
              icon="wallet-outline"
              title="Mulai dari satu rekening"
              message="Tambahkan kas, bank, atau dompet digital yang paling sering digunakan."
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
  hero: {
    minHeight: 190,
    overflow: 'hidden',
    borderRadius: radii.large,
    backgroundColor: colors.brandDeep,
    padding: 20,
    shadowColor: colors.brandInk,
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.18,
    shadowRadius: 22,
    elevation: 7,
  },
  heroOrbit: {
    position: 'absolute',
    width: 190,
    height: 190,
    borderRadius: 95,
    borderWidth: 28,
    borderColor: 'rgba(203,233,120,0.1)',
    right: -82,
    bottom: -84,
  },
  heroTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
  },
  heroEyebrow: {
    color: 'rgba(255,255,255,0.64)',
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1.35,
  },
  heroAccountCount: {
    color: 'rgba(255,255,255,0.82)',
    fontSize: 12,
    fontWeight: '700',
    marginTop: 5,
  },
  eyeButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.13)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroAmount: {
    color: colors.white,
    fontSize: 32,
    lineHeight: 40,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
    letterSpacing: -1.25,
    marginTop: 19,
  },
  heroBottom: {
    marginTop: 'auto',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  heroStatus: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  heroStatusDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: colors.lime,
  },
  heroStatusText: {
    color: 'rgba(255,255,255,0.72)',
    fontSize: 11,
    fontWeight: '700',
  },
  heroRecommendation: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  heroRecommendationText: {
    color: colors.lime,
    fontSize: 11,
    fontWeight: '900',
  },
  actionRow: {
    flexDirection: 'row',
    gap: 10,
  },
  actionButton: {
    flex: 1,
  },
  recommendationSection: {
    gap: 10,
  },
  recommendationList: {
    gap: 10,
  },
  transferRecommendation: {
    overflow: 'hidden',
    borderRadius: radii.medium,
    borderWidth: 1,
    borderColor: colors.brandLine,
    backgroundColor: colors.card,
    padding: 15,
  },
  recommendationTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  recommendationBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: radii.pill,
    backgroundColor: colors.amberSoft,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  recommendationBadgeText: {
    color: colors.amber,
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.7,
  },
  recommendationAmount: {
    color: colors.ink,
    fontSize: 15,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
  recommendationFlow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    marginTop: 15,
  },
  recommendationDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  recommendationAccount: {
    minWidth: 0,
    flexShrink: 1,
    color: colors.ink,
    fontSize: 12,
    fontWeight: '800',
  },
  recommendationReason: {
    color: colors.muted,
    fontSize: 11,
    lineHeight: 16,
    marginTop: 9,
  },
  recommendationAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 12,
    paddingTop: 11,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line,
  },
  recommendationActionText: {
    color: colors.brand,
    fontSize: 12,
    fontWeight: '800',
  },
  pocketRecommendation: {
    minHeight: 82,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    borderRadius: radii.medium,
    borderWidth: 1,
    borderColor: colors.warningLine,
    backgroundColor: colors.amberSoft,
    padding: 14,
  },
  pocketRecommendationIcon: {
    width: 40,
    height: 40,
    borderRadius: radii.small,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  recommendationCopy: {
    flex: 1,
  },
  recommendationTitle: {
    color: colors.ink,
    fontSize: 13,
    fontWeight: '900',
  },
  recommendationText: {
    color: colors.muted,
    fontSize: 11,
    lineHeight: 16,
    marginTop: 3,
  },
  accountList: {
    gap: 11,
  },
  accountCard: {
    minHeight: 171,
    overflow: 'hidden',
    borderRadius: radii.medium,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.card,
    padding: 16,
  },
  accent: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: 4,
  },
  accountTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
  },
  accountIcon: {
    width: 43,
    height: 43,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  accountCopy: {
    flex: 1,
    minWidth: 0,
  },
  accountNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  accountName: {
    flexShrink: 1,
    color: colors.ink,
    fontSize: 15,
    fontWeight: '900',
  },
  accountMeta: {
    color: colors.muted,
    fontSize: 11,
    fontWeight: '600',
    marginTop: 4,
  },
  accountBalanceRow: {
    marginTop: 17,
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 12,
  },
  accountBalanceLabel: {
    color: colors.muted,
    fontSize: 10,
    fontWeight: '700',
  },
  accountBalance: {
    flexShrink: 1,
    color: colors.ink,
    fontSize: 19,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
    letterSpacing: -0.6,
  },
  shareTrack: {
    height: 6,
    overflow: 'hidden',
    borderRadius: 3,
    backgroundColor: colors.line,
    marginTop: 13,
  },
  shareFill: {
    height: 6,
    borderRadius: 3,
  },
  shareLabel: {
    color: colors.mutedLight,
    fontSize: 9,
    fontWeight: '700',
    marginTop: 6,
    textAlign: 'right',
  },
  pressed: {
    opacity: 0.8,
    transform: [{ scale: 0.985 }],
  },
});
