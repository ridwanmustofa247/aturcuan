import { useState } from 'react';
import { Alert, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { router } from 'expo-router';
import { LoadingBlock, PrimaryButton, Screen, colors } from '@/components/ui';
import { apiFetch } from '@/lib/api';
import { useApiData } from '@/hooks/use-api-data';

export default function TransferNewScreen() {
  const { data, loading } = useApiData<any[]>('accounts-for-transfer', '/api/accounts');
  const [fromAccountId, setFrom] = useState('');
  const [toAccountId, setTo] = useState('');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const accounts = data || [];
  const submit = async () => {
    if (!fromAccountId || !toAccountId || fromAccountId === toAccountId || !amount) return Alert.alert('Lengkapi transfer', 'Pilih rekening asal, tujuan, dan nominal yang valid.');
    setSaving(true);
    try { await apiFetch('/api/transfers', { method: 'POST', body: JSON.stringify({ fromAccountId, toAccountId, amount: Number(amount), description: note, date: new Date().toISOString() }) }); Alert.alert('Berhasil', 'Transfer telah dicatat.'); router.back(); }
    catch (error) { Alert.alert('Transfer gagal', error instanceof Error ? error.message : 'Silakan coba lagi'); }
    finally { setSaving(false); }
  };
  const picker = (label: string, selected: string, setSelected: (id: string) => void) => <><Text style={styles.label}>{label}</Text><View style={styles.options}>{accounts.map((account) => <TouchableOpacity key={account.id} onPress={() => setSelected(account.id)} style={[styles.option, selected === account.id && styles.selected]}><Text>{account.name}</Text></TouchableOpacity>)}</View></>;
  return <Screen>{loading ? <LoadingBlock/> : null}{picker('Dari rekening', fromAccountId, setFrom)}{picker('Ke rekening', toAccountId, setTo)}<TextInput value={amount} onChangeText={(value) => setAmount(value.replace(/\D/g, ''))} keyboardType="number-pad" placeholder="Nominal (Rp)" style={styles.input}/><TextInput value={note} onChangeText={setNote} placeholder="Catatan (opsional)" style={styles.input}/><PrimaryButton title={saving ? 'Menyimpan…' : 'Simpan transfer'} disabled={saving} onPress={() => void submit()}/></Screen>;
}
const styles = StyleSheet.create({ label: { color: '#475569', fontWeight: '700', marginBottom: 8 }, options: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 16 }, option: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#e2e8f0', borderRadius: 18, paddingHorizontal: 12, paddingVertical: 9 }, selected: { borderColor: colors.brand, backgroundColor: '#f0fdfa' }, input: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#e2e8f0', borderRadius: 12, padding: 14, marginBottom: 12 } });
