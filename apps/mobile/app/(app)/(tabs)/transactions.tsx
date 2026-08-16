import { useMemo, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  SectionList,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  CachedNotice,
  Empty,
  IconButton,
  LoadingBlock,
  PageTitle,
  Pill,
  colors,
  formatCompactRupiah,
  radii,
} from '@/components/ui';
import { useApiData } from '@/hooks/use-api-data';

type TransactionType = 'INCOME' | 'EXPENSE';
type Transaction = {
  id: string;
  date: string;
  amount: number;
  description?: string | null;
  type: TransactionType;
  category?: {
    name?: string | null;
    color?: string | null;
  } | null;
  account?: {
    name?: string | null;
  } | null;
};

type Filter = 'ALL' | TransactionType;

function dateKey(value: string) {
  const date = new Date(value);
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-');
}

function dateLabel(value: string) {
  const date = new Date(value);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);

  if (date.toDateString() === today.toDateString()) return 'Hari ini';
  if (date.toDateString() === yesterday.toDateString()) return 'Kemarin';
  return date.toLocaleDateString('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
}

function safeCategoryColor(color?: string | null) {
  return color && /^#[0-9a-f]{6}$/i.test(color) ? color : colors.brand;
}

function FilterChip({
  label,
  active,
  onPress,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        styles.filterChip,
        active && styles.filterChipActive,
        pressed && styles.pressed,
      ]}
    >
      <Text style={[styles.filterText, active && styles.filterTextActive]}>
        {label}
      </Text>
    </Pressable>
  );
}

export default function TransactionsScreen() {
  const insets = useSafeAreaInsets();
  const [filter, setFilter] = useState<Filter>('ALL');
  const [search, setSearch] = useState('');
  const { data, loading, error, cachedAt, refresh } = useApiData<{
    transactions: Transaction[];
  }>('transactions', '/api/transactions');

  const filtered = useMemo(() => {
    const query = search.trim().toLocaleLowerCase('id-ID');
    return (data?.transactions || []).filter((transaction) => {
      const matchesType = filter === 'ALL' || transaction.type === filter;
      if (!matchesType) return false;
      if (!query) return true;
      const haystack = [
        transaction.description,
        transaction.category?.name,
        transaction.account?.name,
      ]
        .filter(Boolean)
        .join(' ')
        .toLocaleLowerCase('id-ID');
      return haystack.includes(query);
    });
  }, [data, filter, search]);

  const sections = useMemo(() => {
    const grouped = new Map<string, Transaction[]>();
    for (const transaction of filtered) {
      const key = dateKey(transaction.date);
      const rows = grouped.get(key) || [];
      rows.push(transaction);
      grouped.set(key, rows);
    }
    return Array.from(grouped.entries()).map(([key, rows]) => ({
      key,
      title: dateLabel(rows[0]?.date || key),
      data: rows,
    }));
  }, [filtered]);

  const totals = useMemo(
    () =>
      filtered.reduce(
        (current, transaction) => {
          if (transaction.type === 'INCOME') current.income += Number(transaction.amount || 0);
          else current.expense += Number(transaction.amount || 0);
          return current;
        },
        { income: 0, expense: 0 }
      ),
    [filtered]
  );

  return (
    <View style={styles.root}>
      <SectionList
        sections={sections}
        keyExtractor={(item) => item.id}
        stickySectionHeadersEnabled={false}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.content,
          { paddingTop: insets.top + 12, paddingBottom: 110 + insets.bottom },
        ]}
        refreshControl={
          <RefreshControl
            refreshing={loading}
            onRefresh={() => void refresh()}
            tintColor={colors.brand}
            colors={[colors.brand]}
            progressBackgroundColor={colors.card}
          />
        }
        ListHeaderComponent={
          <View style={styles.headerContent}>
            <PageTitle
              eyebrow="Aktivitas"
              title="Transaksi"
              subtitle="Semua uang masuk dan keluar, tersusun rapi."
              right={
                <IconButton
                  icon="add"
                  label="Catat transaksi baru"
                  onPress={() => router.push('/(app)/transaction-new')}
                />
              }
            />

            <View style={styles.summaryCard}>
              <View style={styles.summaryItem}>
                <View style={[styles.summaryIcon, { backgroundColor: colors.mint }]}>
                  <Ionicons name="arrow-down" size={16} color={colors.positive} />
                </View>
                <View style={styles.summaryCopy}>
                  <Text style={styles.summaryLabel}>Masuk</Text>
                  <Text
                    style={[styles.summaryAmount, { color: colors.positive }]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                  >
                    {formatCompactRupiah(totals.income)}
                  </Text>
                </View>
              </View>
              <View style={styles.summaryDivider} />
              <View style={styles.summaryItem}>
                <View style={[styles.summaryIcon, { backgroundColor: colors.coralSoft }]}>
                  <Ionicons name="arrow-up" size={16} color={colors.negative} />
                </View>
                <View style={styles.summaryCopy}>
                  <Text style={styles.summaryLabel}>Keluar</Text>
                  <Text
                    style={[styles.summaryAmount, { color: colors.negative }]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                  >
                    {formatCompactRupiah(totals.expense)}
                  </Text>
                </View>
              </View>
            </View>

            <View style={styles.searchBox}>
              <Ionicons name="search" size={19} color={colors.mutedLight} />
              <TextInput
                value={search}
                onChangeText={setSearch}
                placeholder="Cari catatan, kategori, rekening…"
                placeholderTextColor={colors.mutedLight}
                autoCapitalize="none"
                returnKeyType="search"
                style={styles.searchInput}
              />
              {search ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Hapus pencarian"
                  hitSlop={8}
                  onPress={() => setSearch('')}
                >
                  <Ionicons name="close-circle" size={19} color={colors.mutedLight} />
                </Pressable>
              ) : null}
            </View>

            <View style={styles.filters}>
              <FilterChip label="Semua" active={filter === 'ALL'} onPress={() => setFilter('ALL')} />
              <FilterChip
                label="Pemasukan"
                active={filter === 'INCOME'}
                onPress={() => setFilter('INCOME')}
              />
              <FilterChip
                label="Pengeluaran"
                active={filter === 'EXPENSE'}
                onPress={() => setFilter('EXPENSE')}
              />
              <Pill label={`${filtered.length} catatan`} tone="neutral" />
            </View>

            {loading && !data ? <LoadingBlock label="Memuat riwayat transaksi…" /> : null}
            {error && !data ? (
              <Empty
                icon="cloud-offline-outline"
                title="Riwayat belum tersambung"
                message={error}
              />
            ) : null}
          </View>
        }
        renderSectionHeader={({ section }) => (
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>{section.title}</Text>
            <Text style={styles.sectionCount}>{section.data.length} transaksi</Text>
          </View>
        )}
        renderItem={({ item, index, section }) => {
          const income = item.type === 'INCOME';
          const categoryColor = safeCategoryColor(item.category?.color);
          return (
            <View
              style={[
                styles.transactionRow,
                index === 0 && styles.transactionFirst,
                index === section.data.length - 1 && styles.transactionLast,
              ]}
            >
              <View
                style={[
                  styles.transactionIcon,
                  {
                    backgroundColor: income ? colors.mintSoft : colors.coralSoft,
                  },
                ]}
              >
                <Ionicons
                  name={income ? 'arrow-down' : 'arrow-up'}
                  size={18}
                  color={income ? colors.positive : colors.negative}
                />
              </View>
              <View style={styles.transactionCopy}>
                <Text style={styles.transactionTitle} numberOfLines={1}>
                  {item.description || item.category?.name || 'Transaksi'}
                </Text>
                <View style={styles.metaRow}>
                  <View style={[styles.categoryDot, { backgroundColor: categoryColor }]} />
                  <Text style={styles.transactionMeta} numberOfLines={1}>
                    {item.category?.name || 'Tanpa kategori'} ·{' '}
                    {item.account?.name || 'Tanpa rekening'}
                  </Text>
                </View>
              </View>
              <Text
                style={[
                  styles.transactionAmount,
                  { color: income ? colors.positive : colors.negative },
                ]}
                numberOfLines={1}
              >
                {income ? '+' : '-'}
                {formatCompactRupiah(item.amount)}
              </Text>
            </View>
          );
        }}
        ListEmptyComponent={
          !loading && data ? (
            <Empty
              icon={search || filter !== 'ALL' ? 'search-outline' : 'receipt-outline'}
              title={search || filter !== 'ALL' ? 'Tidak ditemukan' : 'Belum ada transaksi'}
              message={
                search || filter !== 'ALL'
                  ? 'Coba kata kunci atau filter yang berbeda.'
                  : 'Catat pemasukan atau pengeluaran pertama Anda.'
              }
            />
          ) : null
        }
        ListFooterComponent={<CachedNotice at={cachedAt} />}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.canvas,
  },
  content: {
    paddingHorizontal: 18,
    gap: 0,
  },
  headerContent: {
    gap: 15,
    marginBottom: 21,
  },
  summaryCard: {
    minHeight: 96,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.card,
    borderRadius: radii.medium,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 15,
    paddingVertical: 14,
  },
  summaryItem: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    minWidth: 0,
    gap: 9,
  },
  summaryIcon: {
    width: 34,
    height: 34,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  summaryCopy: {
    flex: 1,
    minWidth: 0,
  },
  summaryLabel: {
    color: colors.muted,
    fontSize: 10,
    fontWeight: '700',
  },
  summaryAmount: {
    fontSize: 16,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
    letterSpacing: -0.4,
    marginTop: 3,
  },
  summaryDivider: {
    width: StyleSheet.hairlineWidth,
    height: 46,
    backgroundColor: colors.line,
    marginHorizontal: 12,
  },
  searchBox: {
    height: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radii.small,
    paddingHorizontal: 14,
  },
  searchInput: {
    flex: 1,
    height: 50,
    color: colors.ink,
    fontSize: 14,
    fontWeight: '600',
  },
  filters: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
  },
  filterChip: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.card,
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  filterChipActive: {
    borderColor: colors.brandDeep,
    backgroundColor: colors.brandDeep,
  },
  filterText: {
    color: colors.muted,
    fontSize: 11,
    fontWeight: '800',
  },
  filterTextActive: {
    color: colors.white,
  },
  pressed: {
    opacity: 0.78,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 9,
    marginTop: 6,
  },
  sectionTitle: {
    color: colors.ink,
    fontSize: 14,
    fontWeight: '900',
    textTransform: 'capitalize',
  },
  sectionCount: {
    color: colors.muted,
    fontSize: 10,
    fontWeight: '700',
  },
  transactionRow: {
    minHeight: 75,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: colors.card,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
  },
  transactionFirst: {
    borderTopWidth: 1,
    borderTopLeftRadius: radii.medium,
    borderTopRightRadius: radii.medium,
  },
  transactionLast: {
    borderBottomWidth: 1,
    borderBottomLeftRadius: radii.medium,
    borderBottomRightRadius: radii.medium,
    marginBottom: 18,
  },
  transactionIcon: {
    width: 41,
    height: 41,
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
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 5,
  },
  categoryDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  transactionMeta: {
    flex: 1,
    color: colors.muted,
    fontSize: 10,
    fontWeight: '600',
  },
  transactionAmount: {
    maxWidth: 106,
    fontSize: 12,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
});
