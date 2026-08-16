import { useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { Link, router } from 'expo-router';
import { AuthField, AuthNotice, AuthShell } from '@/components/auth-ui';
import { PrimaryButton, colors } from '@/components/ui';
import { mobileAuthFetch } from '@/lib/api';

export default function RegisterScreen() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const passwordMatches = !confirmPassword || password === confirmPassword;

  const submit = async () => {
    setLoading(true);
    try {
      const result = await mobileAuthFetch<{ message: string }>(
        '/api/auth/register',
        { name: name.trim(), email: email.trim(), password, confirmPassword }
      );
      Alert.alert('Cek email Anda', result.message, [
        {
          text: 'Kembali masuk',
          onPress: () => router.replace('/(auth)/sign-in'),
        },
      ]);
    } catch (error) {
      Alert.alert(
        'Registrasi gagal',
        error instanceof Error ? error.message : 'Silakan coba lagi'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell
      eyebrow="Mulai lebih rapi"
      title="Buat ruang untuk setiap rupiah."
      subtitle="Satu akun untuk mencatat, memahami, dan menumbuhkan keuangan usaha."
      icon="sparkles-outline"
      footer={
        <View style={styles.footer}>
          <Text style={styles.footerText}>Sudah punya akun?</Text>
          <Link href="/(auth)/sign-in" style={styles.footerLink}>
            Masuk di sini
          </Link>
        </View>
      }
    >
      <AuthField
        label="Nama lengkap"
        icon="person-outline"
        placeholder="Nama Anda"
        value={name}
        onChangeText={setName}
        textContentType="name"
      />
      <AuthField
        label="Email"
        icon="mail-outline"
        placeholder="nama@email.com"
        value={email}
        onChangeText={setEmail}
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        textContentType="emailAddress"
      />
      <AuthField
        label="Kata sandi"
        icon="lock-closed-outline"
        placeholder="Buat kata sandi"
        value={password}
        onChangeText={setPassword}
        secure
        textContentType="newPassword"
      />
      <AuthField
        label="Ulangi kata sandi"
        icon="shield-checkmark-outline"
        placeholder="Ketik sekali lagi"
        value={confirmPassword}
        onChangeText={setConfirmPassword}
        secure
        textContentType="newPassword"
      />
      {!passwordMatches ? (
        <AuthNotice
          tone="warning"
          icon="alert-circle-outline"
          title="Kata sandi belum sama"
          message="Pastikan kedua kolom kata sandi berisi teks yang sama."
        />
      ) : null}
      <PrimaryButton
        icon="arrow-forward"
        title={loading ? 'Membuat akun…' : 'Buat akun gratis'}
        disabled={
          loading ||
          !name ||
          !email ||
          !password ||
          !confirmPassword ||
          !passwordMatches
        }
        onPress={() => void submit()}
      />
      <Text style={styles.terms}>
        Dengan melanjutkan, Anda menyetujui pengelolaan data untuk kebutuhan layanan AturCuan.
      </Text>
    </AuthShell>
  );
}

const styles = StyleSheet.create({
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  footerText: {
    color: colors.muted,
    fontSize: 12,
    fontWeight: '600',
  },
  footerLink: {
    color: colors.brand,
    fontSize: 12,
    fontWeight: '900',
  },
  terms: {
    color: colors.mutedLight,
    fontSize: 9,
    lineHeight: 14,
    textAlign: 'center',
    paddingHorizontal: 8,
  },
});
