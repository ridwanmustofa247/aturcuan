import { useState } from 'react';
import {
  Alert,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import {
  Card,
  PageTitle,
  PrimaryButton,
  Screen,
  colors,
  radii,
} from '@/components/ui';
import { CurrencyInput } from '@/components/currency-input';
import { apiFetch } from '@/lib/api';

const accountTypes = [
  { value: 'CASH', label: 'Kas', icon: 'cash-outline' },
  { value: 'BANK', label: 'Bank', icon: 'business-outline' },
  { value: 'EWALLET', label: 'E-wallet', icon: 'phone-portrait-outline' },
] as const;

export default function AccountNewScreen() {
  const [name, setName] = useState('');
  const [type, setType] =
    useState<(typeof accountTypes)[number]['value']>('CASH');
  const [initialBalance, setInitialBalance] = useState('');
  const [saving, setSaving] = useState(false);

  const save = async () => {
    if (!name.trim()) {
      Alert.alert('Nama rekening kosong', 'Masukkan nama rekening terlebih dahulu.');
      return;
    }

    setSaving(true);
    try {
      await apiFetch('/api/accounts', {
        method: 'POST',
        body: JSON.stringify({
          name: name.trim(),
          type,
          initialBalance: Number(initialBalance || 0),
          color: colors.brand,
        }),
      });
      Alert.alert(
        'Rekening ditambahkan',
        'Rekening siap dipakai untuk transaksi.'
      );
      router.back();
    } catch (error) {
      Alert.alert(
        'Gagal menambah rekening',
        error instanceof Error ? error.message : 'Silakan coba lagi'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen contentContainerStyle={styles.content}>
      <PageTitle
        eyebrow="Sumber dana"
        title="Rekening baru"
        subtitle="Tambahkan kas, bank, atau dompet digital."
      />
      <Card>
        <Text style={styles.label}>Nama rekening</Text>
        <TextInput
          value={name}
          onChangeText={setName}
          placeholder="Contoh: BCA Operasional"
          placeholderTextColor={colors.mutedLight}
          style={styles.input}
        />

        <Text style={styles.label}>Saldo awal</Text>
        <CurrencyInput
          value={initialBalance}
          onChangeValue={setInitialBalance}
          accessibilityLabel="Saldo awal rekening"
          containerStyle={styles.amountInput}
        />

        <Text style={styles.label}>Jenis rekening</Text>
        <View style={styles.options}>
          {accountTypes.map((item) => {
            const selected = type === item.value;
            return (
              <Pressable
                key={item.value}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                onPress={() => setType(item.value)}
                style={({ pressed }) => [
                  styles.option,
                  selected && styles.selected,
                  pressed && styles.pressed,
                ]}
              >
                <Ionicons
                  name={item.icon}
                  size={20}
                  color={selected ? colors.brand : colors.muted}
                />
                <Text
                  style={[
                    styles.optionText,
                    selected && styles.optionTextSelected,
                  ]}
                >
                  {item.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </Card>
      <PrimaryButton
        title={saving ? 'Menyimpan…' : 'Tambah rekening'}
        disabled={saving || !name.trim()}
        onPress={() => void save()}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    gap: 16,
  },
  label: {
    color: colors.muted,
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 7,
  },
  input: {
    minHeight: 52,
    backgroundColor: colors.card,
    borderColor: colors.line,
    borderWidth: 1,
    borderRadius: radii.small,
    color: colors.ink,
    paddingHorizontal: 14,
    paddingVertical: 13,
    fontSize: 15,
    marginBottom: 16,
  },
  amountInput: {
    marginBottom: 16,
  },
  options: {
    flexDirection: 'row',
    gap: 8,
  },
  option: {
    minHeight: 76,
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    borderRadius: radii.medium,
    backgroundColor: colors.cardMuted,
    borderWidth: 1,
    borderColor: colors.line,
  },
  selected: {
    borderColor: colors.brand,
    backgroundColor: colors.mintSoft,
  },
  optionText: {
    color: colors.muted,
    fontSize: 12,
    fontWeight: '700',
  },
  optionTextSelected: {
    color: colors.brandDark,
  },
  pressed: {
    opacity: 0.78,
  },
});
