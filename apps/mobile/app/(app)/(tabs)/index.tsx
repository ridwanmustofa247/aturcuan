import { router } from 'expo-router';
import { Text, View } from 'react-native';
import { CachedNotice, Card, Empty, LoadingBlock, PageTitle, PrimaryButton, Screen, colors, ui } from '@/components/ui';
import { useApiData } from '@/hooks/use-api-data';
import { useAuth } from '@/providers/AuthProvider';

const rupiah = (value: unknown) => new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(Number(value || 0));

export default function HomeScreen() {
  const { user } = useAuth();
  const { data, loading, error, cachedAt, refresh } = useApiData<Record<string, any>>('dashboard', '/api/dashboard?preset=this_month');
  const cards = [
    ['Pemasukan', data?.summary?.income ?? data?.totalIncome, colors.positive],
    ['Pengeluaran', data?.summary?.expense ?? data?.totalExpense, colors.negative],
    ['Saldo', data?.summary?.balance ?? data?.totalBalance, colors.brand],
  ];
  return <Screen refreshing={loading} onRefresh={() => void refresh()}><PageTitle title={`Halo, ${user?.name?.split(' ')[0] || 'Anda'}`} subtitle={user?.companyName || 'Workspace aktif'} /><CachedNotice at={cachedAt}/>{loading && !data ? <LoadingBlock/> : null}{error && !data ? <Empty message={error}/> : null}<View style={{ flexDirection: 'row', gap: 8 }}>{cards.map(([label, amount, color]) => <Card key={String(label)} style={{ flex: 1, padding: 12 }}><Text style={ui.label}>{label}</Text><Text style={{ color: String(color), fontSize: 15, fontWeight: '800', marginTop: 7 }} numberOfLines={1}>{rupiah(amount)}</Text></Card>)}</View><Card><View style={ui.row}><Text style={ui.value}>Ringkasan bulan ini</Text><Text style={ui.label}>{data?.periodLabel || 'Bulan berjalan'}</Text></View><View style={ui.divider}/><Text style={{ color: colors.muted, lineHeight: 21 }}>Pantau arus kas, saldo rekening, dan transaksi terbaru dari satu tempat.</Text></Card><PrimaryButton title="Catat transaksi" onPress={() => router.push('/(app)/transaction-new')}/></Screen>;
}
