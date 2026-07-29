import { useState } from 'react';
import { Alert, StyleSheet, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { PrimaryButton } from '@/components/ui';
import { mobileAuthFetch } from '@/lib/api';

export default function ForgotPasswordScreen() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const submit = async () => {
    try {
      const result = await mobileAuthFetch<{ message: string }>('/api/auth/forgot-password', { email });
      setSent(true); Alert.alert('Periksa email', result.message, [{ text: 'Masukkan kode', onPress: () => router.push({ pathname: '/(auth)/reset-password', params: { email } }) }]);
    } catch (error) { Alert.alert('Gagal', error instanceof Error ? error.message : 'Silakan coba lagi'); }
  };
  return <View style={styles.root}><Text style={styles.title}>Reset kata sandi</Text><Text style={styles.copy}>Kami akan mengirim kode verifikasi ke email Anda.</Text><TextInput placeholder="Email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" style={styles.input}/><PrimaryButton title={sent ? 'Kirim ulang kode' : 'Kirim kode'} disabled={!email} onPress={() => void submit()}/></View>;
}
const styles = StyleSheet.create({ root: { flex: 1, padding: 24, justifyContent: 'center', backgroundColor: '#f8fafc' }, title: { fontSize: 26, fontWeight: '800', color: '#0f172a' }, copy: { color: '#64748b', marginVertical: 16 }, input: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#e2e8f0', borderRadius: 12, padding: 14, marginBottom: 14 } });
