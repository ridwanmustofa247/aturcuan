import { useState } from 'react';
import { Alert, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { router } from 'expo-router';
import { PrimaryButton, Screen, colors } from '@/components/ui';
import { apiFetch } from '@/lib/api';

const TYPES = ['CASH', 'BANK', 'EWALLET'];

export default function AccountNewScreen() {
  const [name, setName] = useState('');
  const [type, setType] = useState('CASH');
  const [initialBalance, setInitialBalance] = useState('');
  const [saving, setSaving] = useState(false);
  const save = async () => {
    setSaving(true);
    try { await apiFetch('/api/accounts', { method: 'POST', body: JSON.stringify({ name, type, initialBalance: Number(initialBalance || 0), color: '#0f766e' }) }); Alert.alert('Rekening ditambahkan', 'Rekening siap dipakai untuk transaksi.'); router.back(); }
    catch (error) { Alert.alert('Gagal menambah rekening', error instanceof Error ? error.message : 'Silakan coba lagi'); }
    finally { setSaving(false); }
  };
  return <Screen><TextInput value={name} onChangeText={setName} placeholder="Nama rekening" style={styles.input}/><TextInput value={initialBalance} onChangeText={(value) => setInitialBalance(value.replace(/\D/g, ''))} keyboardType="number-pad" placeholder="Saldo awal (Rp)" style={styles.input}/><Text style={styles.label}>Jenis rekening</Text><View style={styles.options}>{TYPES.map((item) => <TouchableOpacity key={item} onPress={() => setType(item)} style={[styles.option, type === item && styles.selected]}><Text>{item === 'CASH' ? 'Kas' : item === 'BANK' ? 'Bank' : 'E-wallet'}</Text></TouchableOpacity>)}</View><PrimaryButton title={saving ? 'Menyimpan…' : 'Tambah rekening'} disabled={saving || !name} onPress={() => void save()}/></Screen>;
}
const styles = StyleSheet.create({ input: { backgroundColor: '#fff', borderColor: '#e2e8f0', borderWidth: 1, borderRadius: 12, padding: 14, marginBottom: 12 }, label: { color: '#475569', fontWeight: '700', marginBottom: 8 }, options: { flexDirection: 'row', gap: 8, marginBottom: 18 }, option: { flex: 1, padding: 11, alignItems: 'center', borderRadius: 11, backgroundColor: '#fff', borderWidth: 1, borderColor: '#e2e8f0' }, selected: { borderColor: colors.brand, backgroundColor: '#f0fdfa' } });
