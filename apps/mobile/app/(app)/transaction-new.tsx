import { useEffect, useState } from 'react';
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
  LoadingBlock,
  PageTitle,
  PrimaryButton,
  Screen,
  colors,
  radii,
} from '@/components/ui';
import { CurrencyInput } from '@/components/currency-input';
import { apiFetch } from '@/lib/api';
import { readDraft, removeDraft, writeDraft } from '@/lib/local-store';
import { useApiData } from '@/hooks/use-api-data';
import { useAuth } from '@/providers/AuthProvider';

type Form = {
  type: 'INCOME' | 'EXPENSE';
  amount: string;
  description: string;
  accountId: string;
  categoryId: string;
};

type Choice = {
  id: string;
  name: string;
  color?: string | null;
  lockedByPlanLimit?: boolean;
};

const initial: Form = {
  type: 'EXPENSE',
  amount: '',
  description: '',
  accountId: '',
  categoryId: '',
};

function ChoiceChips({
  choices,
  selected,
  onSelect,
}: {
  choices: Choice[];
  selected: string;
  onSelect: (id: string) => void;
}) {
  return (
    <View style={styles.optionWrap}>
      {choices.map((choice) => {
        const active = selected === choice.id;
        return (
          <Pressable
            key={choice.id}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            disabled={choice.lockedByPlanLimit}
            onPress={() => onSelect(choice.id)}
            style={({ pressed }) => [
              styles.option,
              active && styles.optionActive,
              choice.lockedByPlanLimit && styles.disabled,
              pressed && styles.pressed,
            ]}
          >
            {choice.color ? (
              <View
                style={[
                  styles.optionDot,
                  { backgroundColor: choice.color },
                ]}
              />
            ) : null}
            <Text
              style={[
                styles.optionText,
                active && styles.optionTextActive,
              ]}
            >
              {choice.name}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export default function TransactionNewScreen() {
  const { localScope } = useAuth();
  const [form, setForm] = useState<Form>(initial);
  const [saving, setSaving] = useState(false);
  const {
    data: accountsData,
    loading: accountsLoading,
  } = useApiData<Choice[]>(
    'accounts-for-transaction',
    '/api/accounts'
  );
  const {
    data: categoriesData,
    loading: categoriesLoading,
  } = useApiData<Choice[]>(
    'categories-for-transaction',
    `/api/categories?type=${form.type}`
  );

  useEffect(() => {
    void (async () => {
      if (!localScope) return;
      const saved = await readDraft<Form>(localScope, 'transaction-new');
      if (saved) setForm(saved);
    })();
  }, [localScope]);

  const accounts = (accountsData || []).filter(
    (account) => !account.lockedByPlanLimit
  );
  const categories = categoriesData || [];
  const update = (next: Partial<Form>) =>
    setForm((current) => ({ ...current, ...next }));

  const saveDraft = async () => {
    if (!localScope) return;
    await writeDraft(localScope, 'transaction-new', form);
    Alert.alert('Draf disimpan', 'Draf hanya tersimpan di perangkat ini.');
  };

  const submit = async () => {
    if (!form.amount || !form.accountId || !form.categoryId) {
      Alert.alert(
        'Lengkapi transaksi',
        'Nominal, rekening, dan kategori wajib dipilih.'
      );
      return;
    }

    setSaving(true);
    try {
      await apiFetch('/api/transactions', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          amount: Number(form.amount),
          date: new Date().toISOString(),
        }),
      });
      if (localScope) {
        await removeDraft(localScope, 'transaction-new');
      }
      Alert.alert('Berhasil', 'Transaksi telah dicatat.');
      router.back();
    } catch (error) {
      Alert.alert(
        'Tidak dapat menyimpan',
        error instanceof Error ? error.message : 'Silakan coba lagi'
      );
    } finally {
      setSaving(false);
    }
  };

  const income = form.type === 'INCOME';

  return (
    <Screen contentContainerStyle={styles.content}>
      <PageTitle
        eyebrow="Pencatatan"
        title="Transaksi baru"
        subtitle="Catat arus uang ke rekening dan kategori yang tepat."
      />

      {(accountsLoading || categoriesLoading) && !accountsData ? (
        <LoadingBlock />
      ) : null}

      <Card>
        <Text style={styles.label}>Jenis transaksi</Text>
        <View style={styles.typeSegment}>
          {(['INCOME', 'EXPENSE'] as const).map((type) => {
            const active = form.type === type;
            const isIncome = type === 'INCOME';
            return (
              <Pressable
                key={type}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                onPress={() => update({ type, categoryId: '' })}
                style={[
                  styles.typeOption,
                  active && styles.typeOptionActive,
                ]}
              >
                <Ionicons
                  name={isIncome ? 'arrow-down' : 'arrow-up'}
                  size={17}
                  color={
                    active
                      ? isIncome
                        ? colors.positive
                        : colors.negative
                      : colors.muted
                  }
                />
                <Text
                  style={[
                    styles.typeText,
                    active && styles.typeTextActive,
                  ]}
                >
                  {isIncome ? 'Pemasukan' : 'Pengeluaran'}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Text style={styles.label}>Nominal</Text>
        <CurrencyInput
          value={form.amount}
          onChangeValue={(amount) => update({ amount })}
          accessibilityLabel="Nominal transaksi"
          containerStyle={styles.amountInput}
        />

        <Text style={styles.label}>Catatan</Text>
        <TextInput
          value={form.description}
          onChangeText={(description) => update({ description })}
          placeholder="Contoh: Belanja bahan baku"
          placeholderTextColor={colors.mutedLight}
          style={styles.input}
        />
      </Card>

      <Card>
        <Text style={styles.sectionTitle}>Pilih rekening</Text>
        <Text style={styles.sectionDescription}>
          Saldo {income ? 'akan bertambah di' : 'akan dipotong dari'} rekening ini.
        </Text>
        <ChoiceChips
          choices={accounts}
          selected={form.accountId}
          onSelect={(accountId) => update({ accountId })}
        />

        <View style={styles.divider} />

        <Text style={styles.sectionTitle}>Pilih kategori</Text>
        <Text style={styles.sectionDescription}>
          Kategori membuat laporan tetap rapi.
        </Text>
        <ChoiceChips
          choices={categories}
          selected={form.categoryId}
          onSelect={(categoryId) => update({ categoryId })}
        />
      </Card>

      <View style={styles.actions}>
        <PrimaryButton
          title={saving ? 'Menyimpan…' : 'Simpan transaksi'}
          disabled={saving}
          onPress={() => void submit()}
        />
        <Pressable
          accessibilityRole="button"
          onPress={() => void saveDraft()}
          style={({ pressed }) => [
            styles.draft,
            pressed && styles.pressed,
          ]}
        >
          <Ionicons
            name="bookmark-outline"
            size={16}
            color={colors.brand}
          />
          <Text style={styles.draftText}>Simpan sebagai draf</Text>
        </Pressable>
      </View>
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
  typeSegment: {
    flexDirection: 'row',
    gap: 4,
    borderRadius: radii.small,
    backgroundColor: colors.cardMuted,
    padding: 4,
    marginBottom: 16,
  },
  typeOption: {
    minHeight: 44,
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    borderRadius: 6,
  },
  typeOptionActive: {
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.card,
  },
  typeText: {
    color: colors.muted,
    fontSize: 13,
    fontWeight: '700',
  },
  typeTextActive: {
    color: colors.ink,
  },
  amountInput: {
    marginBottom: 16,
  },
  input: {
    minHeight: 52,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radii.small,
    backgroundColor: colors.card,
    color: colors.ink,
    paddingHorizontal: 14,
    paddingVertical: 13,
    fontSize: 15,
  },
  sectionTitle: {
    color: colors.ink,
    fontSize: 15,
    fontWeight: '800',
  },
  sectionDescription: {
    color: colors.muted,
    fontSize: 11,
    lineHeight: 16,
    marginTop: 3,
    marginBottom: 11,
  },
  optionWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  option: {
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radii.pill,
    backgroundColor: colors.card,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  optionActive: {
    borderColor: colors.brand,
    backgroundColor: colors.mintSoft,
  },
  optionDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  optionText: {
    color: colors.muted,
    fontSize: 12,
    fontWeight: '700',
  },
  optionTextActive: {
    color: colors.brandDark,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.line,
    marginVertical: 16,
  },
  actions: {
    gap: 8,
  },
  draft: {
    minHeight: 46,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  draftText: {
    color: colors.brand,
    fontSize: 13,
    fontWeight: '800',
  },
  disabled: {
    opacity: 0.42,
  },
  pressed: {
    opacity: 0.78,
  },
});
