import { useState } from 'react';
import { Alert, StyleSheet, Text, TextInput, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { PrimaryButton } from '@/components/ui';
import { useAuth } from '@/providers/AuthProvider';

export default function VerifyTwoFactorScreen() {
  const { challenge } = useLocalSearchParams<{ challenge: string }>();
  const { verifyTwoFactor } = useAuth();
  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(false);
  const submit = async () => {
    if (!challenge) return;
    setLoading(true);
    try { await verifyTwoFactor(challenge, code); router.replace('/'); }
    catch (error) { Alert.alert('Verifikasi gagal', error instanceof Error ? error.message : 'Kode tidak valid'); }
    finally { setLoading(false); }
  };
  return <View style={styles.root}><Text style={styles.title}>Verifikasi 2 langkah</Text><Text style={styles.copy}>Masukkan kode enam digit yang dikirim ke email Anda.</Text><TextInput value={code} onChangeText={(value) => setCode(value.replace(/\D/g, '').slice(0, 6))} keyboardType="number-pad" maxLength={6} style={styles.input} autoFocus /><PrimaryButton title={loading ? 'Memverifikasi…' : 'Verifikasi'} disabled={loading || code.length !== 6} onPress={() => void submit()} /></View>;
}
const styles = StyleSheet.create({ root: { flex: 1, padding: 24, justifyContent: 'center', backgroundColor: '#f8fafc' }, title: { fontSize: 25, fontWeight: '800', color: '#0f172a' }, copy: { color: '#64748b', marginTop: 8, marginBottom: 22, lineHeight: 21 }, input: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#e2e8f0', borderRadius: 12, fontSize: 24, fontWeight: '700', letterSpacing: 9, padding: 14, textAlign: 'center', marginBottom: 14 } });
