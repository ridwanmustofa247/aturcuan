import { router } from 'expo-router';
import { Text, TouchableOpacity, View } from 'react-native';
import { CachedNotice, Card, Empty, LoadingBlock, PageTitle, PrimaryButton, Screen, colors, ui } from '@/components/ui';
import { useApiData } from '@/hooks/use-api-data';

const format = (value: unknown) => new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(Number(value || 0));

export default function TransactionsScreen() {
  const { data, loading, error, cachedAt, refresh } = useApiData<{ transactions: any[] }>('transactions', '/api/transactions');
  return <Screen refreshing={loading} onRefresh={() => void refresh()}><PageTitle title="Transaksi" subtitle="Pemasukan dan pengeluaran usaha"/><CachedNotice at={cachedAt}/><PrimaryButton title="+ Catat transaksi" onPress={() => router.push('/(app)/transaction-new')}/>{loading && !data ? <LoadingBlock/> : null}{error && !data ? <Empty message={error}/> : null}<Card>{data?.transactions?.length ? data.transactions.map((transaction) => <View key={transaction.id} style={ui.listItem}><View style={ui.row}><Text style={ui.value}>{transaction.description || transaction.category?.name || 'Transaksi'}</Text><Text style={{ color: transaction.type === 'INCOME' ? colors.positive : colors.negative, fontWeight: '800' }}>{transaction.type === 'INCOME' ? '+' : '-'}{format(transaction.amount)}</Text></View><Text style={ui.label}>{transaction.category?.name || 'Tanpa kategori'} · {transaction.account?.name || 'Tanpa rekening'} · {new Date(transaction.date).toLocaleDateString('id-ID')}</Text></View>) : <Text style={{ color: colors.muted, textAlign: 'center', paddingVertical: 12 }}>Belum ada transaksi.</Text>}</Card></Screen>;
}
