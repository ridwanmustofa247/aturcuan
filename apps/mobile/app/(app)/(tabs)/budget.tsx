import { useMemo, useState } from 'react';
import {
  Alert,
  Modal,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  CachedNotice,
  Card,
  Empty,
  LoadingBlock,
  PageTitle,
  PrimaryButton,
  Screen,
  SecondaryButton,
  colors,
  ui,
} from '@/components/ui';
import { CurrencyInput } from '@/components/currency-input';
import { useApiData } from '@/hooks/use-api-data';
import { ApiError, apiFetch } from '@/lib/api';

const money = (value: unknown) =>
  new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(Number(value || 0));

const today = () => new Date().toISOString().slice(0, 10);

type Pocket = {
  id: string;
  name: string;
  color?: string | null;
  displayBalance?: number;
  balance: number;
  minimumSafeBalance?: number | null;
};

type Advance = {
  id: string;
  lenderPocketName: string;
  borrowerPocketName: string;
  borrowerPocketId: string | null;
  principalAmount: number;
  outstandingAmount: number;
  paidAmount: number;
  status: string;
  date: string;
  repayments: { id: string; amount: number; status: string; date: string }[];
};

type Recommendation = {
  id: string;
  borrowerPocketId: string;
  borrowerPocketName: string;
  amount: number;
  safeBalance: number;
  currentBalance: number;
};
type BudgetPayload = {
  pockets: Pocket[];
};


type AdvancePayload = {
  advances: Advance[];
  recommendations: Recommendation[];
  canCreate: boolean;
};

function Choice({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <TouchableOpacity
      onPress={onPress}
      style={[styles.choice, selected && styles.choiceActive]}
    >
      <Text style={[styles.choiceText, selected && styles.choiceTextActive]}>
        {label}
      </Text>
    </TouchableOpacity>
  );
}

export default function BudgetScreen() {
  const period = new Date().toISOString().slice(0, 7);
  const budget = useApiData<BudgetPayload>('budget', `/api/budget?period=${period}`);
  const advances = useApiData<AdvancePayload>(
    'pocket-advances',
    '/api/pocket-advances'
  );
  const pockets: Pocket[] = budget.data?.pockets || [];
  const [modal, setModal] = useState<'create' | 'repay' | 'safe' | null>(null);
  const [saving, setSaving] = useState(false);
  const [lenderId, setLenderId] = useState('');
  const [borrowerId, setBorrowerId] = useState('');
  const [selectedPocketId, setSelectedPocketId] = useState('');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(today());
  const [note, setNote] = useState('');

  const active = useMemo(
    () =>
      advances.data?.advances.filter((row) =>
        ['ACTIVE', 'PARTIALLY_REPAID'].includes(row.status)
      ) || [],
    [advances.data]
  );
  const totalOutstanding = active.reduce(
    (sum, row) => sum + row.outstandingAmount,
    0
  );

  const refreshAll = async () => {
    await Promise.all([budget.refresh(), advances.refresh()]);
  };

  const openCreate = () => {
    const lender = pockets.find((row) => Number(row.displayBalance ?? row.balance) > 0) || pockets[0];
    setLenderId(lender?.id || '');
    setBorrowerId(pockets.find((row) => row.id !== lender?.id)?.id || '');
    setAmount('');
    setDate(today());
    setNote('');
    setModal('create');
  };

  const openRepay = (borrowerPocketId: string, suggested?: number) => {
    setBorrowerId(borrowerPocketId);
    setAmount(suggested ? String(suggested) : '');
    setDate(today());
    setNote('');
    setModal('repay');
  };

  const openSafe = (pocketId?: string) => {
    const pocket = pockets.find((row) => row.id === pocketId) || pockets[0];
    setSelectedPocketId(pocket?.id || '');
    setAmount(
      pocket?.minimumSafeBalance == null ? '' : String(pocket.minimumSafeBalance)
    );
    setModal('safe');
  };

  const submit = async () => {
    setSaving(true);
    try {
      if (modal === 'create') {
        await apiFetch('/api/pocket-advances', {
          method: 'POST',
          body: JSON.stringify({
            lenderPocketId: lenderId,
            borrowerPocketId: borrowerId,
            amount: Number(amount),
            date,
            reason: note,
          }),
        });
      } else if (modal === 'repay') {
        await apiFetch('/api/pocket-advance-repayments', {
          method: 'POST',
          body: JSON.stringify({
            borrowerPocketId: borrowerId,
            amount: Number(amount),
            date,
            note,
          }),
        });
      } else {
        await apiFetch(`/api/allocation-categories/${selectedPocketId}`, {
          method: 'PUT',
          body: JSON.stringify({
            minimumSafeBalance: amount ? Number(amount) : null,
          }),
        });
      }
      setModal(null);
      await refreshAll();
      Alert.alert('Berhasil', 'Perubahan talangan telah dicatat.');
    } catch (cause) {
      Alert.alert(
        'Belum berhasil',
        cause instanceof ApiError ? cause.message : 'Permintaan gagal diproses'
      );
    } finally {
      setSaving(false);
    }
  };

  const reverseAdvance = async (id: string) => {
    Alert.alert(
      'Reverse talangan?',
      'Semua pengembalian terkait harus direversal terlebih dahulu.',
      [
        { text: 'Batal', style: 'cancel' },
        {
          text: 'Reverse',
          style: 'destructive',
          onPress: async () => {
            try {
              await apiFetch(`/api/pocket-advances/${id}/reverse`, {
                method: 'POST',
              });
              await refreshAll();
            } catch (cause) {
              Alert.alert(
                'Belum berhasil',
                cause instanceof ApiError
                  ? cause.message
                  : 'Gunakan web jika verifikasi sensitif diperlukan.'
              );
            }
          },
        },
      ]
    );
  };

  return (
    <Screen
      safeTop
      refreshing={budget.loading || advances.loading}
      onRefresh={() => void refreshAll()}
    >
      <PageTitle
        title="Kantong alokasi"
        subtitle="Atur tujuan uang dan talangan sementara antarkantong"
      />
      <CachedNotice at={Math.max(budget.cachedAt || 0, advances.cachedAt || 0) || null} />
      {(budget.loading && !budget.data) || (advances.loading && !advances.data) ? (
        <LoadingBlock />
      ) : null}
      {budget.error && !budget.data ? <Empty message={budget.error} /> : null}

      <Card style={styles.hero}>
        <Text style={styles.eyebrow}>TALANGAN ANTAR KANTONG</Text>
        <Text style={styles.heroAmount}>{money(totalOutstanding)}</Text>
        <Text style={styles.heroCopy}>
          Total belum kembali · {active.length} talangan aktif
        </Text>
        <View style={styles.buttonRow}>
          <TouchableOpacity
            style={styles.secondaryAction}
            disabled={!advances.data?.canCreate}
            onPress={() => openSafe()}
          >
            <Text style={styles.secondaryActionText}>Saldo Aman</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.primaryAction}
            disabled={!advances.data?.canCreate || pockets.length < 2}
            onPress={openCreate}
          >
            <Text style={styles.primaryActionText}>Buat Talangan</Text>
          </TouchableOpacity>
        </View>
        {!advances.data?.canCreate ? (
          <Text style={styles.upgrade}>Tersedia di paket Pro dan Business.</Text>
        ) : null}
      </Card>

      {advances.data?.recommendations.map((row) => (
        <Card key={row.id} style={styles.recommendation}>
          <Text style={styles.recommendationTitle}>
            {money(row.amount)} aman dikembalikan
          </Text>
          <Text style={styles.copy}>
            Dari {row.borrowerPocketName} · saldo aman {money(row.safeBalance)}
          </Text>
          <PrimaryButton
            title="Kembalikan sekarang"
            onPress={() => openRepay(row.borrowerPocketId, row.amount)}
          />
        </Card>
      ))}

      <Card>
        <Text style={styles.sectionTitle}>Saldo kantong</Text>
        {pockets.length ? (
          pockets.map((pocket) => (
            <View key={pocket.id} style={ui.listItem}>
              <View style={ui.row}>
                <Text style={ui.value}>{pocket.name}</Text>
                <Text
                  style={{
                    color: pocket.color || colors.brand,
                    fontWeight: '800',
                  }}
                >
                  {money(pocket.displayBalance ?? pocket.balance)}
                </Text>
              </View>
              <Text style={ui.label}>
                Saldo aman:{' '}
                {pocket.minimumSafeBalance == null
                  ? 'belum diatur'
                  : money(pocket.minimumSafeBalance)}
              </Text>
            </View>
          ))
        ) : (
          <Text style={styles.copy}>Belum ada kantong.</Text>
        )}
      </Card>

      <Card>
        <Text style={styles.sectionTitle}>Talangan aktif</Text>
        {active.length ? (
          active.map((advance) => (
            <View key={advance.id} style={styles.advance}>
              <View style={styles.route}>
                <Text style={styles.routeName}>{advance.lenderPocketName}</Text>
                <Text style={styles.arrow}>→</Text>
                <Text style={styles.routeName}>{advance.borrowerPocketName}</Text>
              </View>
              <View style={ui.row}>
                <Text style={styles.copy}>Sisa</Text>
                <Text style={styles.outstanding}>
                  {money(advance.outstandingAmount)}
                </Text>
              </View>
              <View style={styles.buttonRow}>
                <TouchableOpacity
                  style={styles.primaryAction}
                  onPress={() => advance.borrowerPocketId && openRepay(advance.borrowerPocketId)}
                >
                  <Text style={styles.primaryActionText}>Kembalikan</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.reverseAction}
                  onPress={() => void reverseAdvance(advance.id)}
                >
                  <Text style={styles.reverseText}>Reverse</Text>
                </TouchableOpacity>
              </View>
            </View>
          ))
        ) : (
          <Text style={styles.copy}>Tidak ada talangan aktif.</Text>
        )}
      </Card>

      <Modal visible={Boolean(modal)} animationType="slide" transparent onRequestClose={() => setModal(null)}>
        <View style={styles.modalShade}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>
              {modal === 'create'
                ? 'Buat Talangan'
                : modal === 'repay'
                  ? 'Kembalikan Talangan'
                  : 'Atur Saldo Aman'}
            </Text>

            {modal === 'create' ? (
              <>
                <Text style={styles.fieldLabel}>Dari kantong</Text>
                <View style={styles.choices}>
                  {pockets.map((row) => (
                    <Choice
                      key={row.id}
                      label={row.name}
                      selected={lenderId === row.id}
                      onPress={() => {
                        setLenderId(row.id);
                        if (borrowerId === row.id) {
                          setBorrowerId(pockets.find((item) => item.id !== row.id)?.id || '');
                        }
                      }}
                    />
                  ))}
                </View>
                <Text style={styles.fieldLabel}>Ke kantong</Text>
                <View style={styles.choices}>
                  {pockets
                    .filter((row) => row.id !== lenderId)
                    .map((row) => (
                      <Choice
                        key={row.id}
                        label={row.name}
                        selected={borrowerId === row.id}
                        onPress={() => setBorrowerId(row.id)}
                      />
                    ))}
                </View>
              </>
            ) : modal === 'safe' ? (
              <>
                <Text style={styles.fieldLabel}>Kantong</Text>
                <View style={styles.choices}>
                  {pockets.map((row) => (
                    <Choice
                      key={row.id}
                      label={row.name}
                      selected={selectedPocketId === row.id}
                      onPress={() => {
                        setSelectedPocketId(row.id);
                        setAmount(
                          row.minimumSafeBalance == null
                            ? ''
                            : String(row.minimumSafeBalance)
                        );
                      }}
                    />
                  ))}
                </View>
              </>
            ) : (
              <Text style={styles.safeInfo}>
                Nominal dibagi otomatis ke talangan tertua terlebih dahulu.
              </Text>
            )}

            <Text style={styles.fieldLabel}>
              {modal === 'safe' ? 'Saldo aman' : 'Nominal'}
            </Text>
            <CurrencyInput
              value={amount}
              onChangeValue={setAmount}
              accessibilityLabel={
                modal === 'safe' ? 'Saldo aman' : 'Nominal talangan'
              }
            />
            {modal !== 'safe' ? (
              <TextInput
                style={styles.input}
                value={date}
                onChangeText={setDate}
                placeholder="YYYY-MM-DD"
              />
            ) : null}
            {modal !== 'safe' ? (
              <TextInput
                style={styles.input}
                value={note}
                onChangeText={setNote}
                placeholder="Catatan (opsional)"
              />
            ) : null}
            <PrimaryButton
              title={saving ? 'Menyimpan…' : 'Simpan'}
              disabled={saving}
              onPress={() => void submit()}
            />
            <SecondaryButton title="Batal" onPress={() => setModal(null)} />
          </View>
        </View>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { backgroundColor: colors.amberSoft, borderColor: colors.warningLine },
  eyebrow: { color: colors.amber, fontWeight: '900', fontSize: 11, letterSpacing: 1 },
  heroAmount: { color: colors.amber, fontWeight: '900', fontSize: 27, marginTop: 8 },
  heroCopy: { color: colors.muted, marginTop: 2 },
  sectionTitle: { color: colors.ink, fontWeight: '900', fontSize: 17, marginBottom: 8 },
  copy: { color: colors.muted, lineHeight: 19 },
  upgrade: { color: colors.amber, fontSize: 12, marginTop: 8, textAlign: 'center' },
  recommendation: { borderColor: colors.brandLine, backgroundColor: colors.mintSoft, gap: 8 },
  recommendationTitle: { color: colors.positive, fontWeight: '900', fontSize: 16 },
  buttonRow: { flexDirection: 'row', gap: 8, marginTop: 12 },
  primaryAction: { flex: 1, alignItems: 'center', borderRadius: 8, backgroundColor: colors.brand, padding: 11 },
  primaryActionText: { color: colors.white, fontWeight: '800' },
  secondaryAction: { flex: 1, alignItems: 'center', borderRadius: 10, borderWidth: 1, borderColor: colors.brand, padding: 10 },
  secondaryActionText: { color: colors.brandDark, fontWeight: '800' },
  advance: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line, paddingVertical: 13 },
  route: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  routeName: { color: colors.ink, fontWeight: '800', flexShrink: 1 },
  arrow: { color: colors.amber, fontWeight: '900' },
  outstanding: { color: colors.amber, fontWeight: '900' },
  reverseAction: { alignItems: 'center', justifyContent: 'center', borderRadius: 10, borderWidth: 1, borderColor: colors.negativeLine, paddingHorizontal: 14 },
  reverseText: { color: colors.negative, fontWeight: '800' },
  modalShade: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(15,23,42,0.46)' },
  modalCard: { maxHeight: '90%', backgroundColor: colors.card, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 20, gap: 10 },
  modalTitle: { color: colors.ink, fontSize: 22, fontWeight: '900', marginBottom: 4 },
  fieldLabel: { color: colors.ink, fontWeight: '800', fontSize: 13, marginTop: 4 },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  choice: { borderRadius: 999, borderWidth: 1, borderColor: colors.line, paddingVertical: 8, paddingHorizontal: 12 },
  choiceActive: { borderColor: colors.brand, backgroundColor: colors.mintSoft },
  choiceText: { color: colors.muted, fontWeight: '700' },
  choiceTextActive: { color: colors.brandDark },
  input: { borderWidth: 1, borderColor: colors.line, borderRadius: 11, paddingHorizontal: 13, paddingVertical: 12, color: colors.ink },
  safeInfo: { color: colors.muted, backgroundColor: colors.canvas, borderRadius: 10, padding: 11, lineHeight: 19 },
});
