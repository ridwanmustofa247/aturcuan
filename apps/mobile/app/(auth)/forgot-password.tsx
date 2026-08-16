import { useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { Link, router } from 'expo-router';
import { AuthField, AuthNotice, AuthShell } from '@/components/auth-ui';
import { PrimaryButton, SecondaryButton, colors } from '@/components/ui';
import { mobileAuthFetch } from '@/lib/api';

export default function ForgotPasswordScreen() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [loading, setLoading] = useState(false);

  const submit = async () => {
    setLoading(true);
    try {
      const result = await mobileAuthFetch<{ message: string }>(
        '/api/auth/forgot-password',
        { email: email.trim() }
      );
      setSent(true);
      Alert.alert('Periksa email', result.message, [
        {
          text: 'Masukkan kode',
          onPress: () =>
            router.push({
              pathname: '/(auth)/reset-password',
              params: { email: email.trim() },
            }),
        },
      ]);
    } catch (error) {
      Alert.alert(
        'Belum berhasil',
        error instanceof Error ? error.message : 'Silakan coba lagi'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell
      eyebrow="Pemulihan akun"
      title="Kembali pegang kendali."
      subtitle="Kami akan mengirim kode enam digit ke email yang terdaftar."
      icon="key-outline"
      footer={
        <View style={styles.footer}>
          <Text style={styles.footerText}>Sudah ingat kata sandi?</Text>
          <Link href="/(auth)/sign-in" style={styles.footerLink}>
            Kembali masuk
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
        onSubmitEditing={() => {
          if (email && !loading) void submit();
        }}
      />
      {sent ? (
        <AuthNotice
          icon="mail-open-outline"
          title="Kode sudah dikirim"
          message="Periksa kotak masuk dan folder spam. Anda juga dapat mengirim ulang kode."
        />
      ) : (
        <AuthNotice
          icon="shield-checkmark-outline"
          title="Tetap aman"
          message="Kami tidak akan mengubah kata sandi sebelum kode email berhasil diverifikasi."
        />
      )}
      <PrimaryButton
        icon={sent ? 'refresh' : 'paper-plane-outline'}
        title={
          loading
            ? 'Mengirim…'
            : sent
              ? 'Kirim ulang kode'
              : 'Kirim kode verifikasi'
        }
        disabled={loading || !email}
        onPress={() => void submit()}
      />
      {sent ? (
        <SecondaryButton
          icon="arrow-forward"
          title="Masukkan kode"
          onPress={() =>
            router.push({
              pathname: '/(auth)/reset-password',
              params: { email: email.trim() },
            })
          }
        />
      ) : null}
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
