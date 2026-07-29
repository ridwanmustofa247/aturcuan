import { useEffect, useMemo, useState } from 'react';
import { Alert, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { router } from 'expo-router';
import { CachedNotice, LoadingBlock, PrimaryButton, Screen, colors } from '@/components/ui';
import { apiFetch } from '@/lib/api';
import { readDraft, removeDraft, writeDraft } from '@/lib/local-store';
import { useApiData } from '@/hooks/use-api-data';
import { useAuth } from '@/providers/AuthProvider';

type Form = { type: 'INCOME' | 'EXPENSE'; amount: string; description: string; accountId: string; categoryId: string };
const initial: Form = { type: 'EXPENSE', amount: '', description: '', accountId: '', categoryId: '' };

export default function TransactionNewScreen() {
  const { localScope } = useAuth();
  const [form, setForm] = useState<Form>(initial);
  const [saving, setSaving] = useState(false);
  const { data: accountsData, loading: accountsLoading } = useApiData<any[]>('accounts-for-transaction', '/api/accounts');
  const { data: categoriesData, loading: categoriesLoading } = useApiData<any[]>('categories-for-transaction', `/api/categories?type=${form.type}`);
  useEffect(() => { void (async () => { if (localScope) { const saved = await readDraft<Form>(localScope, 'transaction-new'); if (saved) setForm(saved); } })(); }, [localScope]);
  const accounts = accountsData || [];
  const categories = categoriesData || [];
  const update = (next: Partial<Form>) => setForm((current) => ({ ...current, ...next }));
  const saveDraft = async () => { if (localScope) { await writeDraft(localScope, 'transaction-new', form); Alert.alert('Draf disimpan', 'Draf hanya tersimpan di perangkat ini.'); } };
  const submit = async () => {
    if (!form.amount || !form.accountId || !form.categoryId) return Alert.alert('Lengkapi transaksi', 'Nominal, rekening, dan kategori wajib dipilih.');
    setSaving(true);
    try {
      await apiFetch('/api/transactions', { method: 'POST', body: JSON.stringify({ ...form, amount: Number(form.amount.replace(/\D/g, '')), date: new Date().toISOString() }) });
      if (localScope) await removeDraft(localScope, 'transaction-new');
      Alert.alert('Berhasil', 'Transaksi telah dicatat.'); router.back();
    } catch (error) { Alert.alert('Tidak dapat menyimpan', error instanceof Error ? error.message : 'Silakan coba lagi'); }
    finally { setSaving(false); }
  };
  return <Screen>{(accountsLoading || categoriesLoading) && !accountsData ? <LoadingBlock/> : null}<Text style={styles.label}>Jenis transaksi</Text><View style={styles.choiceRow}>{(['INCOME', 'EXPENSE'] as const).map((type) => <TouchableOpacity key={type} onPress={() => update({ type, categoryId: '' })} style={[styles.choice, form.type === type && styles.choiceActive]}><Text style={form.type === type ? styles.choiceTextActive : undefined}>{type === 'INCOME' ? 'Pemasukan' : 'Pengeluaran'}</Text></TouchableOpacity>)}</View><TextInput value={form.amount} onChangeText={(amount) => update({ amount: amount.replace(/\D/g, '') })} keyboardType="number-pad" placeholder="Nominal (Rp)" style={styles.input}/><TextInput value={form.description} onChangeText={(description) => update({ description })} placeholder="Catatan (opsional)" style={styles.input}/><Text style={styles.label}>Rekening</Text><View style={styles.optionWrap}>{accounts.map((account) => <TouchableOpacity key={account.id} onPress={() => update({ accountId: account.id })} style={[styles.option, form.accountId === account.id && styles.optionActive]}><Text>{account.name}</Text></TouchableOpacity>)}</View><Text style={styles.label}>Kategori</Text><View style={styles.optionWrap}>{categories.map((category) => <TouchableOpacity key={category.id} onPress={() => update({ categoryId: category.id })} style={[styles.option, form.categoryId === category.id && styles.optionActive]}><Text>{category.name}</Text></TouchableOpacity>)}</View><View style={{ gap: 10, marginTop: 16 }}><PrimaryButton title={saving ? 'Menyimpan…' : 'Simpan transaksi'} disabled={saving} onPress={() => void submit()}/><TouchableOpacity style={styles.draft} onPress={() => void saveDraft()}><Text style={styles.draftText}>Simpan sebagai draf</Text></TouchableOpacity></View></Screen>;
}
const styles = StyleSheet.create({ label: { color: '#475569', fontWeight: '700', marginTop: 6, marginBottom: 8 }, choiceRow: { flexDirection: 'row', gap: 10, marginBottom: 6 }, choice: { flex: 1, borderWidth: 1, borderColor: '#e2e8f0', backgroundColor: '#fff', borderRadius: 12, padding: 13, alignItems: 'center' }, choiceActive: { borderColor: colors.brand, backgroundColor: '#f0fdfa' }, choiceTextActive: { color: colors.brandDark, fontWeight: '800' }, input: { backgroundColor: '#fff', borderRadius: 12, borderColor: '#e2e8f0', borderWidth: 1, padding: 14, fontSize: 16, marginBottom: 12 }, optionWrap: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' }, option: { borderWidth: 1, borderColor: '#e2e8f0', backgroundColor: '#fff', borderRadius: 20, paddingHorizontal: 13, paddingVertical: 9 }, optionActive: { borderColor: colors.brand, backgroundColor: '#f0fdfa' }, draft: { alignItems: 'center', paddingVertical: 14 }, draftText: { color: colors.brand, fontWeight: '700' } });
