import { useState } from 'react';
import {
  Alert,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { router } from 'expo-router';
import {
  Empty,
  LoadingBlock,
  PageTitle,
  PrimaryButton,
  Screen,
  colors,
} from '@/components/ui';
import { apiFetch } from '@/lib/api';
import { useApiData } from '@/hooks/use-api-data';

type Account = {
  id: string;
  name: string;
  balance: number;
  color?: string | null;
  lockedByPlanLimit?: boolean;
};

type Pocket = {
  id: string;
  name: string;
  accountId: string | null;
  color?: string | null;
  displayBalance: number;
};

type BudgetPayload = {
  pockets: Pocket[];
};

type Choice = {
  id: string;
  label: string;
  color?: string | null;
  detail?: string;
};

const money = (value: number) =>
  new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(value || 0);

function ChoiceGroup({
  label,
  choices,
  selected,
  onSelect,
}: {
  label: string;
  choices: Choice[];
  selected: string;
  onSelect: (id: string) => void;
}) {
  return (
    <View style={styles.group}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.options}>
        {choices.map((choice) => {
          const active = selected === choice.id;
          return (
            <TouchableOpacity
              key={choice.id}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              onPress={() => onSelect(choice.id)}
              style={[
                styles.option,
                choice.detail ? styles.optionDetailed : null,
                active ? styles.selected : null,
              ]}
            >
              {choice.color ? (
                <View style={[styles.dot, { backgroundColor: choice.color }]} />
              ) : null}
              <View style={styles.optionCopy}>
                <Text style={[styles.optionText, active ? styles.selectedText : null]}>
                  {choice.label}
                </Text>
                {choice.detail ? (
                  <Text style={[styles.optionDetail, active ? styles.selectedDetail : null]}>
                    {choice.detail}
                  </Text>
                ) : null}
              </View>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

export default function TransferNewScreen() {
  const period = new Date().toISOString().slice(0, 7);
  const accountQuery = useApiData<Account[]>('accounts-for-transfer', '/api/accounts');
  const budgetQuery = useApiData<BudgetPayload>(
    'budget-for-transfer',
    '/api/budget?period=' + period
  );
  const [fromAccountId, setFromAccountId] = useState('');
  const [fromAllocationCategoryId, setFromAllocationCategoryId] = useState('');
  const [toAccountId, setToAccountId] = useState('');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  const accounts = (accountQuery.data || []).filter((account) => !account.lockedByPlanLimit);
  const pockets = budgetQuery.data?.pockets || [];
  const sourcePockets = pockets.filter((pocket) => pocket.accountId === fromAccountId);
  const loading = accountQuery.loading || budgetQuery.loading;
  const ready = accountQuery.data != null && budgetQuery.data != null;
  const loadError = accountQuery.error || budgetQuery.error;

  const refresh = () => {
    void Promise.all([accountQuery.refresh(), budgetQuery.refresh()]);
  };

  if (!ready) {
    return (
      <Screen refreshing={loading} onRefresh={refresh}>
        <PageTitle
          title="Transfer antar rekening"
          subtitle="Tentukan rekening dan kantong sumber dana."
        />
        {loading ? <LoadingBlock /> : null}
        {!loading ? (
          <Empty message={loadError || 'Data transfer belum tersedia. Tarik untuk mencoba lagi.'} />
        ) : null}
      </Screen>
    );
  }

  if (accounts.length < 2) {
    return (
      <Screen refreshing={loading} onRefresh={refresh}>
        <PageTitle
          title="Transfer antar rekening"
          subtitle="Tentukan rekening dan kantong sumber dana."
        />
        <Empty
          message="Diperlukan setidaknya dua rekening aktif untuk membuat transfer."
        />
      </Screen>
    );
  }

  const chooseFromAccount = (id: string) => {
    setFromAccountId(id);
    setFromAllocationCategoryId('');
    if (toAccountId === id) setToAccountId('');
  };

  const submit = async () => {
    if (!fromAccountId || !toAccountId || fromAccountId === toAccountId || !amount) {
      Alert.alert(
        'Lengkapi transfer',
        'Pilih rekening asal, tujuan, dan nominal yang valid.'
      );
      return;
    }
    if (sourcePockets.length > 1 && !fromAllocationCategoryId) {
      Alert.alert('Pilih kantong sumber', 'Rekening asal memiliki beberapa kantong.');
      return;
    }

    setSaving(true);
    try {
      await apiFetch('/api/transfers', {
        method: 'POST',
        body: JSON.stringify({
          fromAccountId,
          fromAllocationCategoryId: fromAllocationCategoryId || null,
          toAccountId,
          amount: Number(amount),
          description: note,
          date: new Date().toISOString(),
        }),
      });
      Alert.alert('Berhasil', 'Transfer telah dicatat.');
      router.back();
    } catch (error) {
      Alert.alert(
        'Transfer gagal',
        error instanceof Error ? error.message : 'Silakan coba lagi'
      );
    } finally {
      setSaving(false);
    }
  };

  const accountChoices = accounts.map((account) => ({
    id: account.id,
    label: account.name,
    color: account.color,
  }));
  const destinationChoices = accountChoices.filter((account) => account.id !== fromAccountId);
  const pocketChoices = sourcePockets.map((pocket) => ({
    id: pocket.id,
    label: pocket.name,
    color: pocket.color,
    detail: 'Saldo ' + money(pocket.displayBalance),
  }));

  return (
    <Screen refreshing={loading} onRefresh={refresh}>
      <PageTitle
        title="Transfer antar rekening"
        subtitle="Pilih sumber dana dengan jelas sebelum menyimpan."
      />
      <ChoiceGroup
        label="Dari rekening"
        choices={accountChoices}
        selected={fromAccountId}
        onSelect={chooseFromAccount}
      />
      {sourcePockets.length > 1 ? (
        <View style={styles.pocketPanel}>
          <ChoiceGroup
            label="Kantong sumber"
            choices={pocketChoices}
            selected={fromAllocationCategoryId}
            onSelect={setFromAllocationCategoryId}
          />
          <Text style={styles.helper}>
            Nominal transfer hanya dipotong dari kantong yang dipilih.
          </Text>
        </View>
      ) : null}
      <ChoiceGroup
        label="Ke rekening"
        choices={destinationChoices}
        selected={toAccountId}
        onSelect={setToAccountId}
      />
      <TextInput
        value={amount}
        onChangeText={(value) => setAmount(value.replace(/\D/g, ''))}
        keyboardType="number-pad"
        placeholder="Nominal (Rp)"
        style={styles.input}
      />
      <TextInput
        value={note}
        onChangeText={setNote}
        placeholder="Catatan (opsional)"
        style={styles.input}
      />
      <PrimaryButton
        title={saving ? 'Menyimpan...' : 'Simpan transfer'}
        disabled={saving || loading}
        onPress={() => void submit()}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  group: { marginBottom: 16 },
  label: { color: colors.ink, fontWeight: '800', marginBottom: 8 },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 44,
    gap: 7,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 18,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  optionDetailed: { width: '100%', borderRadius: 12, paddingVertical: 11 },
  optionCopy: { flexShrink: 1 },
  optionText: { color: colors.ink, fontWeight: '700' },
  optionDetail: { color: colors.muted, fontSize: 12, marginTop: 2 },
  selected: { borderColor: colors.brand, backgroundColor: '#f0fdfa' },
  selectedText: { color: colors.brandDark },
  selectedDetail: { color: colors.brandDark },
  dot: { width: 9, height: 9, borderRadius: 5 },
  pocketPanel: {
    marginBottom: 16,
    padding: 12,
    borderWidth: 1,
    borderColor: '#99f6e4',
    borderRadius: 14,
    backgroundColor: '#f0fdfa',
  },
  helper: { color: colors.brandDark, fontSize: 12, lineHeight: 17, marginTop: -8 },
  input: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 12,
    padding: 14,
    marginBottom: 12,
    color: colors.ink,
  },
});
