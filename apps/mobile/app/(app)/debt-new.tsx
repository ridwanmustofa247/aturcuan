import { useEffect, useState } from 'react';
import { Alert, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { router } from 'expo-router';
import { LoadingBlock, PrimaryButton, Screen, colors } from '@/components/ui';
import { useApiData } from '@/hooks/use-api-data';
import { apiFetch } from '@/lib/api';
import { readDraft, removeDraft, writeDraft } from '@/lib/local-store';
import { useAuth } from '@/providers/AuthProvider';

type Form = { type: 'UTANG' | 'PIUTANG'; title: string; amount: string; accountId: string; contactId: string; contactName: string; phone: string; dueDate: string; description: string };
const initial: Form = { type: 'PIUTANG', title: '', amount: '', accountId: '', contactId: '', contactName: '', phone: '', dueDate: '', description: '' };

export default function DebtNewScreen() {
  const { localScope } = useAuth();
  const [form, setForm] = useState<Form>(initial);
  const [saving, setSaving] = useState(false);
  const { data: contactsData, loading: contactsLoading } = useApiData<{ contacts: any[] }>('debt-contacts', '/api/contacts');
  const { data: accountsData, loading: accountsLoading } = useApiData<any[]>('debt-accounts', '/api/accounts');
  const contacts = contactsData?.contacts || [];
  const accounts = accountsData || [];
  const update = (next: Partial<Form>) => setForm((current) => ({ ...current, ...next }));

  useEffect(() => { void (async () => { if (localScope) { const saved = await readDraft<Form>(localScope, 'debt-new'); if (saved) setForm(saved); } })(); }, [localScope]);

  const saveDraft = async () => {
    if (localScope) { await writeDraft(localScope, 'debt-new', form); Alert.alert('Draf disimpan', 'Draf hanya tersimpan di perangkat ini.'); }
  };

  const submit = async () => {
    if (!form.title || !form.amount || !form.accountId) return Alert.alert('Lengkapi data', 'Judul, nominal, dan rekening wajib diisi.');
    if (!form.contactId && form.contactName.trim().length < 2) return Alert.alert('Pilih kontak', 'Pilih kontak yang ada atau isi nama kontak baru.');
    if (form.dueDate && !/^\d{4}-\d{2}-\d{2}$/.test(form.dueDate)) return Alert.alert('Tanggal belum valid', 'Gunakan YYYY-MM-DD, misalnya 2026-08-31.');
    setSaving(true);
    try {
      let contactId = form.contactId;
      if (!contactId) {
        const contact = await apiFetch<{ id: string }>('/api/contacts', { method: 'POST', body: JSON.stringify({ name: form.contactName.trim(), phone: form.phone.trim() }) });
        contactId = contact.id;
      }
      await apiFetch('/api/debts', { method: 'POST', body: JSON.stringify({ type: form.type, title: form.title.trim(), amount: Number(form.amount.replace(/\D/g, '')), accountId: form.accountId, contactId, dueDate: form.dueDate || undefined, description: form.description.trim() }) });
      if (localScope) await removeDraft(localScope, 'debt-new');
      Alert.alert('Berhasil', `${form.type === 'UTANG' ? 'Utang' : 'Piutang'} telah dicatat.`); router.back();
    } catch (error) { Alert.alert('Tidak dapat menyimpan', error instanceof Error ? error.message : 'Silakan coba lagi.'); }
    finally { setSaving(false); }
  };

  return <Screen>{(contactsLoading || accountsLoading) && !accountsData ? <LoadingBlock/> : null}<Text style={styles.label}>Jenis</Text><View style={styles.choiceRow}>{(['PIUTANG', 'UTANG'] as const).map((type) => <TouchableOpacity key={type} onPress={() => update({ type })} style={[styles.choice, form.type === type && styles.choiceActive]}><Text style={form.type === type ? styles.choiceTextActive : undefined}>{type === 'PIUTANG' ? 'Piutang' : 'Utang'}</Text></TouchableOpacity>)}</View><TextInput value={form.title} onChangeText={(title) => update({ title })} placeholder="Judul, mis. Pinjaman modal" style={styles.input}/><TextInput value={form.amount} onChangeText={(amount) => update({ amount: amount.replace(/\D/g, '') })} keyboardType="number-pad" placeholder="Nominal (Rp)" style={styles.input}/><TextInput value={form.dueDate} onChangeText={(dueDate) => update({ dueDate })} placeholder="Jatuh tempo YYYY-MM-DD (opsional)" style={styles.input}/><TextInput value={form.description} onChangeText={(description) => update({ description })} placeholder="Catatan (opsional)" style={styles.input}/><Text style={styles.label}>Rekening</Text><View style={styles.optionWrap}>{accounts.map((account) => <TouchableOpacity key={account.id} onPress={() => update({ accountId: account.id })} style={[styles.option, form.accountId === account.id && styles.optionActive]}><Text>{account.name}</Text></TouchableOpacity>)}</View><Text style={styles.label}>Kontak</Text><View style={styles.optionWrap}>{contacts.map((contact) => <TouchableOpacity key={contact.id} onPress={() => update({ contactId: contact.id, contactName: '', phone: '' })} style={[styles.option, form.contactId === contact.id && styles.optionActive]}><Text>{contact.name}</Text></TouchableOpacity>)}</View><Text style={styles.helper}>Atau buat kontak baru</Text><TextInput value={form.contactName} editable={!form.contactId} onChangeText={(contactName) => update({ contactName })} placeholder="Nama kontak" style={styles.input}/><TextInput value={form.phone} editable={!form.contactId} onChangeText={(phone) => update({ phone })} placeholder="Nomor telepon (opsional)" keyboardType="phone-pad" style={styles.input}/><View style={styles.actions}><PrimaryButton title={saving ? 'Menyimpan…' : 'Simpan'} disabled={saving} onPress={() => void submit()}/><TouchableOpacity style={styles.draft} onPress={() => void saveDraft()}><Text style={styles.draftText}>Simpan sebagai draf</Text></TouchableOpacity></View></Screen>;
}

const styles = StyleSheet.create({
  label: { color: '#475569', fontWeight: '700', marginTop: 6, marginBottom: 8 }, helper: { color: '#64748b', fontSize: 12, marginTop: 14, marginBottom: -4 }, choiceRow: { flexDirection: 'row', gap: 10, marginBottom: 6 }, choice: { flex: 1, borderWidth: 1, borderColor: '#e2e8f0', backgroundColor: '#fff', borderRadius: 12, padding: 13, alignItems: 'center' }, choiceActive: { borderColor: colors.brand, backgroundColor: '#f0fdfa' }, choiceTextActive: { color: colors.brandDark, fontWeight: '800' }, input: { backgroundColor: '#fff', borderRadius: 12, borderColor: '#e2e8f0', borderWidth: 1, padding: 14, fontSize: 16, marginBottom: 12 }, optionWrap: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' }, option: { borderWidth: 1, borderColor: '#e2e8f0', backgroundColor: '#fff', borderRadius: 20, paddingHorizontal: 13, paddingVertical: 9 }, optionActive: { borderColor: colors.brand, backgroundColor: '#f0fdfa' }, actions: { gap: 10, marginTop: 12 }, draft: { alignItems: 'center', paddingVertical: 14 }, draftText: { color: colors.brand, fontWeight: '700' },
});
