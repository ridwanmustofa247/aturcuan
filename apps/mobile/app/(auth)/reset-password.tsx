import { useState } from 'react';
import { Alert, StyleSheet, Text, TextInput, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { PrimaryButton } from '@/components/ui';
import { mobileAuthFetch } from '@/lib/api';

export default function ResetPasswordScreen() {
  const params = useLocalSearchParams<{ email: string }>();
  const [email, setEmail] = useState(params.email || '');
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const submit = async () => {
    try { await mobileAuthFetch('/api/auth/reset-password', { email, code, newPassword }); Alert.alert('Kata sandi diperbarui', 'Silakan masuk menggunakan kata sandi baru.', [{ text: 'Masuk', onPress: () => router.replace('/(auth)/sign-in') }]); }
    catch (error) { Alert.alert('Reset gagal', error instanceof Error ? error.message : 'Periksa kembali kode Anda'); }
  };
  return <View style={styles.root}><Text style={styles.title}>Atur kata sandi baru</Text><TextInput value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" placeholder="Email" style={styles.input}/><TextInput value={code} onChangeText={(value) => setCode(value.replace(/\D/g, '').slice(0, 6))} keyboardType="number-pad" placeholder="Kode email" style={styles.input}/><TextInput value={newPassword} onChangeText={setNewPassword} secureTextEntry placeholder="Kata sandi baru" style={styles.input}/><PrimaryButton title="Simpan kata sandi" disabled={!email || code.length !== 6 || !newPassword} onPress={() => void submit()}/></View>;
}
const styles = StyleSheet.create({ root: { flex: 1, padding: 24, justifyContent: 'center', backgroundColor: '#f8fafc' }, title: { fontSize: 26, fontWeight: '800', color: '#0f172a', marginBottom: 20 }, input: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#e2e8f0', borderRadius: 12, padding: 14, marginBottom: 12 } });
