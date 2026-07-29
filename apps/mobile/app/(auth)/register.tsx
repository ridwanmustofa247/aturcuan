import { useState } from 'react';
import { Alert, StyleSheet, Text, TextInput, View } from 'react-native';
import { Link, router } from 'expo-router';
import { PrimaryButton } from '@/components/ui';
import { mobileAuthFetch } from '@/lib/api';

export default function RegisterScreen() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const submit = async () => {
    setLoading(true);
    try {
      const result = await mobileAuthFetch<{ message: string }>('/api/auth/register', { name, email, password, confirmPassword });
      Alert.alert('Cek email Anda', result.message, [{ text: 'Kembali masuk', onPress: () => router.replace('/(auth)/sign-in') }]);
    } catch (error) { Alert.alert('Registrasi gagal', error instanceof Error ? error.message : 'Silakan coba lagi'); }
    finally { setLoading(false); }
  };
  return <View style={styles.root}><Text style={styles.title}>Buat akun</Text><Text style={styles.copy}>Mulai mencatat keuangan usaha Anda.</Text><TextInput placeholder="Nama" value={name} onChangeText={setName} style={styles.input}/><TextInput placeholder="Email" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" style={styles.input}/><TextInput placeholder="Kata sandi" value={password} onChangeText={setPassword} secureTextEntry style={styles.input}/><TextInput placeholder="Ulangi kata sandi" value={confirmPassword} onChangeText={setConfirmPassword} secureTextEntry style={styles.input}/><PrimaryButton title={loading ? 'Membuat akun…' : 'Buat akun'} disabled={loading || !name || !email || !password || !confirmPassword} onPress={() => void submit()}/><Link href="/(auth)/sign-in" style={styles.link}>Sudah punya akun? Masuk</Link></View>;
}
const styles = StyleSheet.create({ root: { flex: 1, justifyContent: 'center', padding: 24, backgroundColor: '#f8fafc' }, title: { fontSize: 27, color: '#0f172a', fontWeight: '800' }, copy: { color: '#64748b', marginTop: 6, marginBottom: 24 }, input: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#e2e8f0', borderRadius: 12, padding: 14, marginBottom: 12, fontSize: 16 }, link: { color: '#0f766e', textAlign: 'center', marginTop: 22, fontWeight: '700' } });
