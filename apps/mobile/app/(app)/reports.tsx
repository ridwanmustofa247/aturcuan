import { useState } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { Card, Empty, LoadingBlock, PageTitle, Screen, colors, ui } from '@/components/ui';
import { useApiData } from '@/hooks/use-api-data';

const rupiah = (value: unknown) => new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(Number(value || 0));
const currentPeriod = new Date().toISOString().slice(0, 7);

export default function ReportsScreen() {
  const [type, setType] = useState<'income-statement' | 'cash-flow'>('income-statement');
  const { data, loading, error, refresh } = useApiData<any>(`reports-${type}`, `/api/reports?period=${currentPeriod}&type=${type}`);
  return <Screen refreshing={loading} onRefresh={() => void refresh()}><PageTitle title="Laporan" subtitle={`Periode ${currentPeriod}`}/><View style={{ flexDirection: 'row', gap: 8 }}><TouchableOpacity onPress={() => setType('income-statement')} style={[styles.tab, type === 'income-statement' && styles.active]}><Text>Laba rugi</Text></TouchableOpacity><TouchableOpacity onPress={() => setType('cash-flow')} style={[styles.tab, type === 'cash-flow' && styles.active]}><Text>Arus kas</Text></TouchableOpacity></View>{loading && !data ? <LoadingBlock/> : null}{error && !data ? <Empty message={error}/> : null}{data ? <><Card><View style={ui.row}><Text style={ui.label}>Pemasukan</Text><Text style={[ui.value, { color: colors.positive }]}>{rupiah(data.totalIncome)}</Text></View><View style={ui.divider}/><View style={ui.row}><Text style={ui.label}>Pengeluaran</Text><Text style={[ui.value, { color: colors.negative }]}>{rupiah(data.totalExpense)}</Text></View><View style={ui.divider}/><View style={ui.row}><Text style={ui.value}>Laba bersih</Text><Text style={ui.value}>{rupiah(data.profit)}</Text></View></Card><Card><Text style={ui.value}>{type === 'cash-flow' ? 'Tren 6 bulan' : 'Per kategori'}</Text><View style={ui.divider}/>{(type === 'cash-flow' ? data.monthlyTrend : [...(data.incomeByCategory || []), ...(data.expenseByCategory || [])]).map((item: any, index: number) => <View key={`${item.name || item.month}-${index}`} style={ui.listItem}><View style={ui.row}><Text>{item.name || item.month}</Text><Text style={ui.value}>{rupiah(item.amount ?? (Number(item.income || 0) - Number(item.expense || 0)))}</Text></View></View>)}</Card></> : null}</Screen>;
}
const styles = { tab: { flex: 1, padding: 12, alignItems: 'center', backgroundColor: '#fff', borderRadius: 12, borderWidth: 1, borderColor: '#e2e8f0' }, active: { backgroundColor: '#f0fdfa', borderColor: '#0f766e' } };
