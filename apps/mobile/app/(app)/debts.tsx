import { router } from 'expo-router';
import { Text, View } from 'react-native';
import { CachedNotice, Card, Empty, LoadingBlock, PageTitle, PrimaryButton, Screen, colors, ui } from '@/components/ui';
import { useApiData } from '@/hooks/use-api-data';

type Debt = {
  id: string;
  type: 'UTANG' | 'PIUTANG';
  title?: string | null;
  status?: string | null;
  amount: number;
  remainingAmount?: number | null;
  contact?: { name?: string | null } | null;
};

const money = (amount: unknown) => new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(Number(amount || 0));

export default function DebtsScreen() {
  const { data, loading, error, cachedAt, refresh } = useApiData<{ debts: Debt[] }>('debts', '/api/debts');
  return <Screen refreshing={loading} onRefresh={() => void refresh()}><PageTitle title="Utang & Piutang" subtitle="Pantau jatuh tempo dan sisa pembayaran"/><CachedNotice at={cachedAt}/><PrimaryButton title="+ Catat utang atau piutang" onPress={() => router.push('/(app)/debt-new')}/>{loading && !data ? <LoadingBlock/> : null}{error && !data ? <Empty message={error}/> : null}<Card>{data?.debts?.length ? data.debts.map((debt) => <View key={debt.id} style={ui.listItem}><View style={ui.row}><Text style={ui.value}>{debt.contact?.name || debt.title || 'Kontak'}</Text><Text style={{ color: debt.type === 'PIUTANG' ? colors.positive : colors.negative, fontWeight: '800' }}>{money(debt.remainingAmount ?? debt.amount)}</Text></View><Text style={ui.label}>{debt.type === 'PIUTANG' ? 'Piutang' : 'Utang'} · {debt.status || 'Aktif'}</Text></View>) : <Text style={{ color: colors.muted, textAlign: 'center', padding: 10 }}>Belum ada utang atau piutang.</Text>}</Card></Screen>;
}
