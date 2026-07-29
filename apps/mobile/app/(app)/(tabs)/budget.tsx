import { Text, View } from 'react-native';
import { CachedNotice, Card, Empty, LoadingBlock, PageTitle, Screen, colors, ui } from '@/components/ui';
import { useApiData } from '@/hooks/use-api-data';

const money = (value: unknown) => new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(Number(value || 0));

export default function BudgetScreen() {
  const period = new Date().toISOString().slice(0, 7);
  const { data, loading, error, cachedAt, refresh } = useApiData<any>('budget', `/api/budget?period=${period}`);
  const pockets = data?.pockets || [];
  return <Screen refreshing={loading} onRefresh={() => void refresh()}><PageTitle title="Kantong alokasi" subtitle="Atur tujuan uang dari setiap pemasukan"/><CachedNotice at={cachedAt}/>{loading && !data ? <LoadingBlock/> : null}{error && !data ? <Empty message={error}/> : null}<Card>{pockets.length ? pockets.map((pocket: any) => <View key={pocket.id} style={ui.listItem}><View style={ui.row}><Text style={ui.value}>{pocket.name}</Text><Text style={{ color: pocket.color || colors.brand, fontWeight: '800' }}>{money(pocket.displayBalance ?? pocket.balance)}</Text></View><Text style={ui.label}>{pocket.sharePercent ?? pocket.percentage ?? 0}% alokasi</Text></View>) : <Text style={{ color: colors.muted, textAlign: 'center', padding: 10 }}>Belum ada kantong. Kelola kantong dari menu setup web.</Text>}</Card></Screen>;
}
