import { router } from 'expo-router';
import { Text, View } from 'react-native';
import { CachedNotice, Card, Empty, LoadingBlock, PageTitle, PrimaryButton, Screen, colors, ui } from '@/components/ui';
import { useApiData } from '@/hooks/use-api-data';

const money = (value: unknown) => new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(Number(value || 0));

export default function AccountsScreen() {
  const { data, loading, error, cachedAt, refresh } = useApiData<{ accounts: any[] }>('accounts', '/api/accounts?insights=1');
  return <Screen refreshing={loading} onRefresh={() => void refresh()}><PageTitle title="Rekening" subtitle="Kas, bank, dan dompet digital"/><CachedNotice at={cachedAt}/><View style={{ gap: 10 }}><PrimaryButton title="+ Tambah rekening" onPress={() => router.push('/(app)/account-new')}/><PrimaryButton title="Transfer antar rekening" onPress={() => router.push('/(app)/transfer-new')}/></View>{loading && !data ? <LoadingBlock/> : null}{error && !data ? <Empty message={error}/> : null}<Card>{data?.accounts?.length ? data.accounts.map((account) => <View key={account.id} style={ui.listItem}><View style={ui.row}><Text style={ui.value}>{account.name}</Text><Text style={{ color: colors.brand, fontWeight: '800' }}>{money(account.balance ?? account.currentBalance ?? account.initialBalance)}</Text></View><Text style={ui.label}>{account.type || 'Rekening'}</Text></View>) : <Text style={{ color: colors.muted, textAlign: 'center', padding: 10 }}>Belum ada rekening. Tambahkan rekening pertama Anda.</Text>}</Card></Screen>;
}
