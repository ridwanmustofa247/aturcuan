import { useEffect, useState } from 'react';
import { Alert, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { router } from 'expo-router';
import { PrimaryButton, colors } from '@/components/ui';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/providers/AuthProvider';

export default function OnboardingScreen() {
  const { user, refreshProfile } = useAuth();
  const [name, setName] = useState(user?.name || '');
  const [companyName, setCompanyName] = useState('');
  const [accountType, setAccountType] = useState<'INDIVIDUAL' | 'BUSINESS'>('INDIVIDUAL');
  const [loading, setLoading] = useState(false);
  useEffect(() => { if (!user?.needsOnboarding) router.replace('/(app)/(tabs)'); }, [user]);
  const submit = async () => {
    setLoading(true);
    try {
      await apiFetch('/api/auth/onboarding', { method: 'POST', body: JSON.stringify({ name, accountType, companyName }) });
      await refreshProfile(); router.replace('/(app)/(tabs)');
    } catch (error) { Alert.alert('Setup gagal', error instanceof Error ? error.message : 'Silakan coba lagi'); }
    finally { setLoading(false); }
  };
  return <View style={styles.root}><Text style={styles.title}>Siapkan workspace</Text><Text style={styles.copy}>Anda dapat menambah rekening dan kantong setelah ini.</Text><TextInput value={name} onChangeText={setName} placeholder="Nama Anda" style={styles.input}/><View style={styles.choices}><TouchableOpacity onPress={() => setAccountType('INDIVIDUAL')} style={[styles.choice, accountType === 'INDIVIDUAL' && styles.active]}><Text>Pribadi</Text></TouchableOpacity><TouchableOpacity onPress={() => setAccountType('BUSINESS')} style={[styles.choice, accountType === 'BUSINESS' && styles.active]}><Text>Usaha</Text></TouchableOpacity></View>{accountType === 'BUSINESS' ? <TextInput value={companyName} onChangeText={setCompanyName} placeholder="Nama usaha" style={styles.input}/> : null}<PrimaryButton title={loading ? 'Menyimpan…' : 'Lanjutkan'} disabled={loading || !name || (accountType === 'BUSINESS' && !companyName)} onPress={() => void submit()}/></View>;
}
const styles = StyleSheet.create({ root: { flex: 1, padding: 24, justifyContent: 'center', backgroundColor: '#f8fafc' }, title: { fontSize: 27, fontWeight: '800', color: '#0f172a' }, copy: { color: '#64748b', marginVertical: 14 }, input: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#e2e8f0', borderRadius: 12, padding: 14, marginBottom: 12 }, choices: { flexDirection: 'row', gap: 10, marginBottom: 12 }, choice: { flex: 1, borderWidth: 1, borderColor: '#e2e8f0', padding: 14, alignItems: 'center', borderRadius: 12, backgroundColor: '#fff' }, active: { borderColor: colors.brand, backgroundColor: '#f0fdfa' } });
