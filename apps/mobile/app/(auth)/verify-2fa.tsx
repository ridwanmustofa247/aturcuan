import { useState } from 'react';
import { Alert, StyleSheet, Text } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { AuthField, AuthNotice, AuthShell } from '@/components/auth-ui';
import { PrimaryButton, colors } from '@/components/ui';
import { useAuth } from '@/providers/AuthProvider';

export default function VerifyTwoFactorScreen() {
  const { challenge } = useLocalSearchParams<{ challenge: string }>();
  const { verifyTwoFactor } = useAuth();
  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(false);

  const submit = async () => {
    if (!challenge) return;
    setLoading(true);
    try {
      await verifyTwoFactor(challenge, code);
      router.replace('/');
    } catch (error) {
      Alert.alert(
        'Verifikasi gagal',
        error instanceof Error ? error.message : 'Kode tidak valid'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell
      eyebrow="Lapisan keamanan"
      title="Pastikan ini benar Anda."
      subtitle="Masukkan kode enam digit yang baru saja dikirim ke email Anda."
      icon="shield-checkmark-outline"
      footer={
        <Text style={styles.footer}>
          Jangan bagikan kode ini kepada siapa pun, termasuk tim AturCuan.
        </Text>
      }
    >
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
        autoFocus
        onSubmitEditing={() => {
          if (code.length === 6 && !loading) void submit();
        }}
      />
      <AuthNotice
        icon="time-outline"
        title="Kode berlaku singkat"
        message="Gunakan kode terbaru dari email. Kode lama otomatis tidak dapat digunakan."
      />
      <PrimaryButton
        icon="shield-checkmark"
        title={loading ? 'Memverifikasi…' : 'Verifikasi dan masuk'}
        disabled={loading || code.length !== 6 || !challenge}
        onPress={() => void submit()}
      />
    </AuthShell>
  );
}

const styles = StyleSheet.create({
  footer: {
    maxWidth: 310,
    color: colors.muted,
    fontSize: 10,
    lineHeight: 16,
    textAlign: 'center',
  },
});
