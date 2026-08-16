import { useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { Link, router, useLocalSearchParams } from 'expo-router';
import { AuthField, AuthNotice, AuthShell } from '@/components/auth-ui';
import { PrimaryButton, colors } from '@/components/ui';
import { mobileAuthFetch } from '@/lib/api';

export default function ResetPasswordScreen() {
  const params = useLocalSearchParams<{ email: string }>();
  const [email, setEmail] = useState(params.email || '');
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [loading, setLoading] = useState(false);

  const submit = async () => {
    setLoading(true);
    try {
      await mobileAuthFetch('/api/auth/reset-password', {
        email: email.trim(),
        code,
        newPassword,
      });
      Alert.alert(
        'Kata sandi diperbarui',
        'Silakan masuk menggunakan kata sandi baru.',
        [
          {
            text: 'Masuk',
            onPress: () => router.replace('/(auth)/sign-in'),
          },
        ]
      );
    } catch (error) {
      Alert.alert(
        'Reset gagal',
        error instanceof Error ? error.message : 'Periksa kembali kode Anda'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell
      eyebrow="Langkah terakhir"
      title="Buat kunci baru."
      subtitle="Masukkan kode dari email, lalu pilih kata sandi yang belum pernah digunakan."
      icon="lock-open-outline"
      footer={
        <View style={styles.footer}>
          <Text style={styles.footerText}>Kode belum diterima?</Text>
          <Link href="/(auth)/forgot-password" style={styles.footerLink}>
            Kirim ulang
          </Link>
        </View>
      }
    >
      <AuthField
        label="Email akun"
        icon="mail-outline"
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="email-address"
        textContentType="emailAddress"
        placeholder="nama@email.com"
      />
      <AuthField
        code
        label="Kode verifikasi"
        icon="keypad-outline"
        value={code}
        onChangeText={(value) =>
          setCode(value.replace(/\D/g, '').slice(0, 6))
        }
        keyboardType="number-pad"
        maxLength={6}
        placeholder="000000"
      />
      <AuthField
        label="Kata sandi baru"
        icon="lock-closed-outline"
        value={newPassword}
        onChangeText={setNewPassword}
        secure
        textContentType="newPassword"
        placeholder="Minimal 8 karakter"
      />
      <AuthNotice
        icon="shield-checkmark-outline"
        title="Sesi lain tetap aman"
        message="Setelah reset, gunakan kata sandi baru saat masuk kembali ke perangkat Anda."
      />
      <PrimaryButton
        icon="checkmark"
        title={loading ? 'Menyimpan…' : 'Simpan kata sandi'}
        disabled={loading || !email || code.length !== 6 || !newPassword}
        onPress={() => void submit()}
      />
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
});
