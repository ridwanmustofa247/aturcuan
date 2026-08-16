import { useEffect, useState } from 'react';
import { Alert } from 'react-native';
import { router } from 'expo-router';
import {
  AuthField,
  AuthNotice,
  AuthShell,
  ChoiceCard,
} from '@/components/auth-ui';
import { PrimaryButton } from '@/components/ui';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/providers/AuthProvider';

export default function OnboardingScreen() {
  const { user, refreshProfile } = useAuth();
  const [name, setName] = useState(user?.name || '');
  const [companyName, setCompanyName] = useState('');
  const [accountType, setAccountType] = useState<'INDIVIDUAL' | 'BUSINESS'>(
    'INDIVIDUAL'
  );
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!user?.needsOnboarding) router.replace('/(app)/(tabs)');
  }, [user]);

  const submit = async () => {
    setLoading(true);
    try {
      await apiFetch('/api/auth/onboarding', {
        method: 'POST',
        body: JSON.stringify({
          name: name.trim(),
          accountType,
          companyName: companyName.trim(),
        }),
      });
      await refreshProfile();
      router.replace('/(app)/(tabs)');
    } catch (error) {
      Alert.alert(
        'Setup gagal',
        error instanceof Error ? error.message : 'Silakan coba lagi'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell
      eyebrow="Satu langkah lagi"
      title="Bentuk workspace Anda."
      subtitle="Pilih cara Anda mengelola uang. Semuanya masih bisa disesuaikan nanti."
      icon="options-outline"
    >
      <AuthField
        label="Nama Anda"
        icon="person-outline"
        value={name}
        onChangeText={setName}
        placeholder="Nama lengkap"
        textContentType="name"
      />

      <ChoiceCard
        title="Keuangan pribadi"
        description="Untuk mengatur pemasukan dan kebutuhan personal."
        icon="person-outline"
        selected={accountType === 'INDIVIDUAL'}
        onPress={() => setAccountType('INDIVIDUAL')}
      />
      <ChoiceCard
        title="Keuangan usaha"
        description="Untuk arus kas, rekening, dan operasional bisnis."
        icon="storefront-outline"
        selected={accountType === 'BUSINESS'}
        onPress={() => setAccountType('BUSINESS')}
      />

      {accountType === 'BUSINESS' ? (
        <AuthField
          label="Nama usaha"
          icon="business-outline"
          value={companyName}
          onChangeText={setCompanyName}
          placeholder="Contoh: Kopi Sudut Kota"
        />
      ) : null}

      <AuthNotice
        icon="sparkles-outline"
        title="Kami siapkan fondasinya"
        message="Setelah ini Anda dapat menambah rekening, kantong alokasi, dan transaksi pertama."
      />

      <PrimaryButton
        icon="arrow-forward"
        title={loading ? 'Menyiapkan…' : 'Masuk ke workspace'}
        disabled={
          loading ||
          !name.trim() ||
          (accountType === 'BUSINESS' && !companyName.trim())
        }
        onPress={() => void submit()}
      />
    </AuthShell>
  );
}
