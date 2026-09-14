import { useState } from 'react';
import {
  Alert,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import {
  Card,
  Empty,
  LoadingBlock,
  PageTitle,
  Pill,
  PrimaryButton,
  Screen,
  colors,
  formatRupiah,
} from '@/components/ui';
import { CurrencyInput } from '@/components/currency-input';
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
  const params = useLocalSearchParams<{
    recommendationId?: string;
    fromAccountId?: string;
    toAccountId?: string;
    amount?: string;
    reason?: string;
  }>();
  const suggestedFromAccountId =
    typeof params.fromAccountId === 'string' ? params.fromAccountId : '';
  const suggestedToAccountId =
    typeof params.toAccountId === 'string' ? params.toAccountId : '';
  const recommendationId =
    typeof params.recommendationId === 'string' ? params.recommendationId : '';
  const recommendationReason =
    typeof params.reason === 'string' ? params.reason : '';
  const suggestedAmount =
    typeof params.amount === 'string'
      ? params.amount.replace(/\D/g, '')
      : '';

  const period = new Date().toISOString().slice(0, 7);
  const accountQuery = useApiData<Account[]>('accounts-for-transfer', '/api/accounts');
  const budgetQuery = useApiData<BudgetPayload>(
    'budget-for-transfer',
    '/api/budget?period=' + period
  );
  const [fromAccountId, setFromAccountId] = useState(
    suggestedFromAccountId
  );
  const [fromAllocationCategoryId, setFromAllocationCategoryId] = useState('');
  const [toAccountId, setToAccountId] = useState(suggestedToAccountId);
  const [amount, setAmount] = useState(suggestedAmount);
  const [adminFee, setAdminFee] = useState('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  const accounts = (accountQuery.data || []).filter((account) => !account.lockedByPlanLimit);
  const pockets = budgetQuery.data?.pockets || [];
  const sourcePockets = pockets.filter(
    (pocket) => pocket.accountId === fromAccountId
  );
  const selectedFromAccount = accounts.find(
    (account) => account.id === fromAccountId
  );
  const selectedToAccount = accounts.find(
    (account) => account.id === toAccountId
  );
  const isUsingRecommendation = Boolean(
    recommendationId &&
      fromAccountId === suggestedFromAccountId &&
      toAccountId === suggestedToAccountId
  );
  const transferAmount = Number(amount) || 0;
  const transferAdminFee = Number(adminFee) || 0;
  const totalDebit = transferAmount + transferAdminFee;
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
    if (
      selectedFromAccount &&
      Number.isFinite(totalDebit) &&
      totalDebit > selectedFromAccount.balance
    ) {
      Alert.alert(
        'Saldo tidak cukup',
        `Total transfer dan biaya admin melebihi saldo ${selectedFromAccount.name} (${money(selectedFromAccount.balance)}).`
      );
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
          adminFee: Number(adminFee || 0),
          description: note,
          date: new Date().toISOString(),
          recommendationId: isUsingRecommendation
            ? recommendationId
            : null,
        }),
      });
      Alert.alert(
        'Transfer tercatat',
        isUsingRecommendation
          ? 'Saran transfer sudah dijalankan dan alokasi akan dihitung ulang.'
          : transferAdminFee > 0
            ? `Perpindahan saldo dan biaya admin ${money(transferAdminFee)} berhasil dicatat.`
            : 'Perpindahan saldo berhasil dicatat.'
      );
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
      {isUsingRecommendation ? (
        <Card style={styles.recommendationCard}>
          <View style={styles.recommendationTop}>
            <Pill
              label="Saran AturCuan"
              tone="warning"
              icon="sparkles"
            />
            <Text style={styles.recommendationAmount}>
              {formatRupiah(Number(suggestedAmount || 0))}
            </Text>
          </View>
          <View style={styles.recommendationFlow}>
            <Text style={styles.recommendationAccount}>
              {selectedFromAccount?.name || 'Rekening asal'}
            </Text>
            <View style={styles.recommendationArrow}>
              <Ionicons
                name="arrow-forward"
                size={15}
                color={colors.brand}
              />
            </View>
            <Text style={styles.recommendationAccount}>
              {selectedToAccount?.name || 'Rekening tujuan'}
            </Text>
          </View>
          {recommendationReason ? (
            <Text style={styles.recommendationReason}>
              {recommendationReason}
            </Text>
          ) : null}
          <Text style={styles.recommendationHint}>
            Rekening dan nominal sudah diisi. Periksa kantong sumber lalu
            konfirmasi transfer.
          </Text>
        </Card>
      ) : null}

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
            Nominal transfer dan biaya admin dipotong dari kantong yang dipilih.
          </Text>
        </View>
      ) : null}
      <ChoiceGroup
        label="Ke rekening"
        choices={destinationChoices}
        selected={toAccountId}
        onSelect={setToAccountId}
      />
      <CurrencyInput
        value={amount}
        onChangeValue={setAmount}
        accessibilityLabel="Nominal transfer"
        containerStyle={styles.amountInput}
      />
      <Text style={styles.feeLabel}>Biaya admin (opsional)</Text>
      <CurrencyInput
        value={adminFee}
        onChangeValue={setAdminFee}
        accessibilityLabel="Biaya admin transfer"
        containerStyle={styles.feeInput}
      />
      <Text style={styles.feeHint}>
        Dicatat otomatis sebagai pengeluaran Biaya Transfer.
      </Text>
      {transferAmount > 0 || transferAdminFee > 0 ? (
        <View
          style={styles.debitSummary}
          accessible
          accessibilityLabel={`Total didebit dari rekening asal ${formatRupiah(totalDebit)}`}
        >
          <View style={styles.debitRow}>
            <Text style={styles.debitLabel}>Masuk ke rekening tujuan</Text>
            <Text style={styles.debitAmount}>{formatRupiah(transferAmount)}</Text>
          </View>
          <View style={styles.debitRow}>
            <Text style={styles.debitLabel}>Biaya admin</Text>
            <Text style={styles.debitAmount}>{formatRupiah(transferAdminFee)}</Text>
          </View>
          <View style={styles.debitTotal}>
            <Text style={styles.debitTotalLabel}>Total didebit dari rekening asal</Text>
            <Text style={styles.debitTotalAmount}>{formatRupiah(totalDebit)}</Text>
          </View>
        </View>
      ) : null}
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
  selected: { borderColor: colors.brand, backgroundColor: colors.mintSoft },
  selectedText: { color: colors.brandDark },
  selectedDetail: { color: colors.brandDark },
  dot: { width: 9, height: 9, borderRadius: 5 },
  pocketPanel: {
    marginBottom: 16,
    padding: 12,
    borderWidth: 1,
    borderColor: colors.brandLine,
    borderRadius: 12,
    backgroundColor: colors.mintSoft,
  },
  helper: { color: colors.brandDark, fontSize: 12, lineHeight: 17, marginTop: -8 },
  recommendationCard: {
    borderColor: colors.warningLine,
    backgroundColor: colors.amberSoft,
    gap: 12,
  },
  recommendationTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  recommendationAmount: {
    color: colors.ink,
    fontSize: 16,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
  recommendationFlow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  recommendationAccount: {
    minWidth: 0,
    flex: 1,
    color: colors.ink,
    fontSize: 13,
    fontWeight: '800',
  },
  recommendationArrow: {
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 14,
    backgroundColor: colors.mintSoft,
  },
  recommendationReason: {
    color: colors.muted,
    fontSize: 11,
    lineHeight: 16,
  },
  recommendationHint: {
    color: colors.brandDark,
    fontSize: 11,
    lineHeight: 16,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.warningLine,
  },
  amountInput: {
    marginBottom: 12,
  },
  feeLabel: {
    color: colors.ink,
    fontSize: 13,
    fontWeight: '800',
    marginBottom: 8,
  },
  feeInput: {
    marginBottom: 6,
  },
  feeHint: {
    color: colors.muted,
    fontSize: 11,
    lineHeight: 16,
    marginBottom: 12,
  },
  debitSummary: {
    gap: 8,
    marginBottom: 14,
    padding: 13,
    borderWidth: 1,
    borderColor: colors.warningLine,
    borderRadius: 12,
    backgroundColor: colors.amberSoft,
  },
  debitRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  debitLabel: { color: colors.muted, fontSize: 12 },
  debitAmount: { color: colors.ink, fontSize: 12, fontWeight: '700', fontVariant: ['tabular-nums'] },
  debitTotal: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    marginTop: 2,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.warningLine,
  },
  debitTotalLabel: { color: colors.ink, fontSize: 12, fontWeight: '800', flex: 1 },
  debitTotalAmount: { color: colors.amber, fontSize: 14, fontWeight: '900', fontVariant: ['tabular-nums'] },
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
