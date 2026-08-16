import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  Card,
  Empty,
  LoadingBlock,
  PageTitle,
  Screen,
  colors,
  formatRupiah,
  radii,
  ui,
} from '@/components/ui';
import { useApiData } from '@/hooks/use-api-data';

const currentPeriod = new Date().toISOString().slice(0, 7);

type ReportItem = {
  name?: string;
  month?: string;
  amount?: number;
  income?: number;
  expense?: number;
};

type ReportData = {
  totalIncome?: number;
  totalExpense?: number;
  profit?: number;
  monthlyTrend?: ReportItem[];
  incomeByCategory?: ReportItem[];
  expenseByCategory?: ReportItem[];
};

export default function ReportsScreen() {
  const [type, setType] =
    useState<'income-statement' | 'cash-flow'>('income-statement');
  const { data, loading, error, refresh } = useApiData<ReportData>(
    `reports-${type}`,
    `/api/reports?period=${currentPeriod}&type=${type}`
  );

  const items =
    type === 'cash-flow'
      ? data?.monthlyTrend || []
      : [
          ...(data?.incomeByCategory || []),
          ...(data?.expenseByCategory || []),
        ];

  return (
    <Screen
      refreshing={loading}
      onRefresh={() => void refresh()}
      contentContainerStyle={styles.content}
    >
      <PageTitle
        eyebrow="Analisis"
        title="Laporan"
        subtitle={`Periode ${currentPeriod}`}
      />

      <View style={styles.segment}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ selected: type === 'income-statement' }}
          onPress={() => setType('income-statement')}
          style={[
            styles.tab,
            type === 'income-statement' && styles.active,
          ]}
        >
          <Ionicons
            name="bar-chart-outline"
            size={17}
            color={
              type === 'income-statement' ? colors.brand : colors.muted
            }
          />
          <Text
            style={[
              styles.tabText,
              type === 'income-statement' && styles.tabTextActive,
            ]}
          >
            Laba rugi
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ selected: type === 'cash-flow' }}
          onPress={() => setType('cash-flow')}
          style={[
            styles.tab,
            type === 'cash-flow' && styles.active,
          ]}
        >
          <Ionicons
            name="pulse-outline"
            size={17}
            color={type === 'cash-flow' ? colors.brand : colors.muted}
          />
          <Text
            style={[
              styles.tabText,
              type === 'cash-flow' && styles.tabTextActive,
            ]}
          >
            Arus kas
          </Text>
        </Pressable>
      </View>

      {loading && !data ? <LoadingBlock /> : null}
      {error && !data ? <Empty message={error} /> : null}

      {data ? (
        <>
          <Card style={styles.summaryCard}>
            <View style={styles.accent} />
            <View style={ui.row}>
              <View style={styles.metricLabel}>
                <View style={[styles.metricDot, styles.incomeDot]} />
                <Text style={ui.label}>Pemasukan</Text>
              </View>
              <Text style={[ui.value, { color: colors.positive }]}>
                {formatRupiah(data.totalIncome)}
              </Text>
            </View>
            <View style={ui.divider} />
            <View style={ui.row}>
              <View style={styles.metricLabel}>
                <View style={[styles.metricDot, styles.expenseDot]} />
                <Text style={ui.label}>Pengeluaran</Text>
              </View>
              <Text style={[ui.value, { color: colors.negative }]}>
                {formatRupiah(data.totalExpense)}
              </Text>
            </View>
            <View style={ui.divider} />
            <View style={ui.row}>
              <Text style={styles.profitLabel}>Laba bersih</Text>
              <Text style={styles.profitValue}>
                {formatRupiah(data.profit)}
              </Text>
            </View>
          </Card>

          <Card>
            <Text style={styles.sectionTitle}>
              {type === 'cash-flow' ? 'Tren 6 bulan' : 'Per kategori'}
            </Text>
            <Text style={styles.sectionDescription}>
              {type === 'cash-flow'
                ? 'Perubahan kas bersih setiap bulan.'
                : 'Kontribusi setiap kategori pada periode ini.'}
            </Text>
            <View style={styles.list}>
              {items.map((item, index) => (
                <View
                  key={`${item.name || item.month}-${index}`}
                  style={styles.listRow}
                >
                  <View style={styles.itemIcon}>
                    <Ionicons
                      name={
                        type === 'cash-flow'
                          ? 'calendar-clear-outline'
                          : 'pricetag-outline'
                      }
                      size={16}
                      color={colors.brand}
                    />
                  </View>
                  <Text style={styles.itemName} numberOfLines={1}>
                    {item.name || item.month}
                  </Text>
                  <Text style={styles.itemAmount}>
                    {formatRupiah(
                      item.amount ??
                        (Number(item.income || 0) -
                          Number(item.expense || 0))
                    )}
                  </Text>
                </View>
              ))}
              {!items.length ? (
                <Text style={styles.emptyText}>
                  Belum ada rincian untuk periode ini.
                </Text>
              ) : null}
            </View>
          </Card>
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    gap: 16,
  },
  segment: {
    flexDirection: 'row',
    gap: 4,
    borderRadius: radii.small,
    backgroundColor: colors.cardMuted,
    padding: 4,
  },
  tab: {
    minHeight: 44,
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    borderRadius: 6,
  },
  active: {
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.card,
  },
  tabText: {
    color: colors.muted,
    fontSize: 13,
    fontWeight: '700',
  },
  tabTextActive: {
    color: colors.ink,
  },
  summaryCard: {
    overflow: 'hidden',
    paddingTop: 19,
  },
  accent: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    height: 3,
    backgroundColor: colors.brand,
  },
  metricLabel: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  metricDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  incomeDot: {
    backgroundColor: colors.positive,
  },
  expenseDot: {
    backgroundColor: colors.negative,
  },
  profitLabel: {
    color: colors.ink,
    fontSize: 14,
    fontWeight: '800',
  },
  profitValue: {
    color: colors.ink,
    fontSize: 17,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
  sectionTitle: {
    color: colors.ink,
    fontSize: 16,
    fontWeight: '800',
  },
  sectionDescription: {
    color: colors.muted,
    fontSize: 11,
    marginTop: 3,
    marginBottom: 10,
  },
  list: {
    marginBottom: -12,
  },
  listRow: {
    minHeight: 57,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line,
    paddingVertical: 11,
  },
  itemIcon: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.small,
    backgroundColor: colors.mintSoft,
  },
  itemName: {
    minWidth: 0,
    flex: 1,
    color: colors.ink,
    fontSize: 13,
    fontWeight: '700',
  },
  itemAmount: {
    color: colors.ink,
    fontSize: 13,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  emptyText: {
    color: colors.muted,
    fontSize: 12,
    textAlign: 'center',
    paddingVertical: 18,
  },
});
