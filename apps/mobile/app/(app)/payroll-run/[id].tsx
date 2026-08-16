import { useMemo, useState } from "react";
import { Alert, Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { router, Stack, useLocalSearchParams } from "expo-router";
import {
  Card,
  Empty,
  LoadingBlock,
  PageTitle,
  Pill,
  PrimaryButton,
  Screen,
  SecondaryButton,
  SectionHeader,
  colors,
  formatRupiah,
  getInitials,
  radii,
} from "@/components/ui";
import { useApiData } from "@/hooks/use-api-data";
import { apiFetch } from "@/lib/api";

type PayrollLine = {
  id: string;
  kind: "ALLOWANCE" | "DEDUCTION";
  name: string;
  amount: number;
};

type PayrollItem = {
  id: string;
  attendanceDays: number;
  absentDays: number;
  hoursWorked: number;
  earnedAmount: number;
  grossAmount: number;
  deductionTotal: number;
  netAmount: number;
  employee: {
    id: string;
    name: string;
    roleTitle?: string | null;
    payRateType: string;
    bankAccount?: string | null;
  };
  lines: PayrollLine[];
};

type PayrollRunDetail = {
  id: string;
  period: string;
  payDate: string;
  status: string;
  totalNet: number;
  totalGross: number;
  itemCount: number;
  account?: { id: string; name: string; color?: string | null } | null;
  allocationCategory?: {
    id: string;
    name: string;
    color?: string | null;
  } | null;
  items: PayrollItem[];
};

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
  accountId?: string | null;
  color?: string | null;
};

function monthLabel(period: string) {
  const [year, month] = period.split("-").map(Number);
  return new Date(year, month - 1, 1).toLocaleDateString("id-ID", {
    month: "long",
    year: "numeric",
  });
}

function statusLabel(status: string) {
  if (status === "PAID") return "Dibayar";
  if (status === "DRAFT") return "Draft";
  if (status === "CANCELED") return "Dibatalkan";
  if (status === "PROCESSING") return "Diproses";
  if (status === "EDITING") return "Disunting";
  return status;
}

function statusTone(
  status: string,
): "positive" | "warning" | "negative" | "neutral" {
  if (status === "PAID") return "positive";
  if (status === "DRAFT" || status === "PROCESSING" || status === "EDITING")
    return "warning";
  if (status === "CANCELED") return "negative";
  return "neutral";
}

export default function PayrollRunDetailScreen() {
  const params = useLocalSearchParams<{ id?: string }>();
  const id = typeof params.id === "string" ? params.id : "";
  const runQuery = useApiData<PayrollRunDetail>(
    `payroll-run-${id}`,
    `/api/payroll/${id}`,
  );
  const accountsQuery = useApiData<Account[]>(
    "payroll-payment-accounts",
    "/api/accounts",
  );
  const pocketsQuery = useApiData<Pocket[]>(
    "payroll-payment-pockets",
    "/api/allocation-categories",
  );
  const [payModal, setPayModal] = useState(false);
  const [accountId, setAccountId] = useState("");
  const [pocketId, setPocketId] = useState("");
  const [paying, setPaying] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const run = runQuery.data;
  const accounts = (accountsQuery.data || []).filter(
    (account) => !account.lockedByPlanLimit,
  );
  const pockets = useMemo(
    () =>
      (pocketsQuery.data || []).filter(
        (pocket) => pocket.accountId === accountId,
      ),
    [accountId, pocketsQuery.data],
  );

  const openPayment = () => {
    const firstAccount = accounts[0];
    setAccountId(firstAccount?.id || "");
    const firstPocket = (pocketsQuery.data || []).find(
      (pocket) => pocket.accountId === firstAccount?.id,
    );
    setPocketId(firstPocket?.id || "");
    setPayModal(true);
  };

  const chooseAccount = (nextAccountId: string) => {
    setAccountId(nextAccountId);
    const firstPocket = (pocketsQuery.data || []).find(
      (pocket) => pocket.accountId === nextAccountId,
    );
    setPocketId(firstPocket?.id || "");
  };

  const pay = async () => {
    if (!run || !accountId) {
      Alert.alert(
        "Pilih rekening",
        "Rekening sumber pembayaran wajib dipilih.",
      );
      return;
    }
    if (pockets.length > 1 && !pocketId) {
      Alert.alert(
        "Pilih kantong",
        "Pilih kantong sumber untuk pembayaran gaji.",
      );
      return;
    }
    setPaying(true);
    try {
      await apiFetch(`/api/payroll/${run.id}/pay`, {
        method: "POST",
        body: JSON.stringify({
          accountId,
          allocationCategoryId: pocketId || null,
          payDate: run.payDate,
        }),
      });
      setPayModal(false);
      await runQuery.refresh();
      Alert.alert(
        "Gaji dibayar",
        "Setiap pembayaran karyawan sudah dicatat sebagai pengeluaran.",
      );
    } catch (error) {
      Alert.alert(
        "Pembayaran belum berhasil",
        error instanceof Error ? error.message : "Silakan coba lagi.",
      );
    } finally {
      setPaying(false);
    }
  };

  const removeRun = () => {
    if (!run) return;
    const paid = run.status === "PAID";
    Alert.alert(
      paid ? "Batalkan gajian?" : "Hapus draft?",
      paid
        ? "Transaksi pengeluaran gaji terkait juga akan dihapus."
        : "Draft dan semua perhitungannya akan dihapus.",
      [
        { text: "Batal", style: "cancel" },
        {
          text: paid ? "Batalkan gajian" : "Hapus draft",
          style: "destructive",
          onPress: async () => {
            setDeleting(true);
            try {
              await apiFetch(`/api/payroll/${run.id}`, { method: "DELETE" });
              router.back();
            } catch (error) {
              Alert.alert(
                "Belum berhasil",
                error instanceof Error
                  ? error.message
                  : "Gajian gagal dihapus.",
              );
            } finally {
              setDeleting(false);
            }
          },
        },
      ],
    );
  };

  return (
    <Screen
      refreshing={runQuery.loading}
      onRefresh={() => void runQuery.refresh()}
      contentContainerStyle={styles.content}
    >
      <Stack.Screen options={{ title: "Rincian gajian" }} />
      {runQuery.loading && !run ? (
        <LoadingBlock label="Memuat rincian gajian…" />
      ) : null}
      {runQuery.error && !run ? (
        <Empty
          icon="alert-circle-outline"
          title="Rincian tidak tersedia"
          message={runQuery.error}
        />
      ) : null}

      {run ? (
        <>
          <PageTitle
            eyebrow="Rincian payroll"
            title={monthLabel(run.period)}
            subtitle={`${run.itemCount} karyawan · tanggal bayar ${new Date(run.payDate).toLocaleDateString("id-ID")}`}
            right={
              <Pill
                label={statusLabel(run.status)}
                tone={statusTone(run.status)}
              />
            }
          />

          <Card style={styles.hero}>
            <View pointerEvents="none" style={styles.heroRail} />
            <Text style={styles.heroLabel}>TOTAL GAJI BERSIH</Text>
            <Text
              style={styles.heroAmount}
              numberOfLines={1}
              adjustsFontSizeToFit
            >
              {formatRupiah(run.totalNet)}
            </Text>
            <View style={styles.heroBottom}>
              <View>
                <Text style={styles.heroMetaLabel}>Gaji kotor</Text>
                <Text style={styles.heroMetaValue}>
                  {formatRupiah(run.totalGross)}
                </Text>
              </View>
              <View style={styles.heroMetaRight}>
                <Text style={styles.heroMetaLabel}>Sumber dana</Text>
                <Text style={styles.heroMetaValue}>
                  {run.account?.name || "Belum dipilih"}
                </Text>
              </View>
            </View>
          </Card>

          {run.status === "DRAFT" ? (
            <PrimaryButton
              icon="card-outline"
              title="Bayar gaji sekarang"
              onPress={openPayment}
            />
          ) : null}

          <SectionHeader eyebrow="Rincian bersih" title="Per karyawan" />
          {run.items.map((item) => {
            const allowance = item.lines
              .filter((line) => line.kind === "ALLOWANCE")
              .reduce((sum, line) => sum + Number(line.amount || 0), 0);
            const deductions = item.lines
              .filter((line) => line.kind === "DEDUCTION")
              .reduce((sum, line) => sum + Number(line.amount || 0), 0);
            return (
              <Card key={item.id} style={styles.employeeCard}>
                <View style={styles.employeeHead}>
                  <View style={styles.avatar}>
                    <Text style={styles.avatarText}>
                      {getInitials(item.employee.name)}
                    </Text>
                  </View>
                  <View style={styles.employeeCopy}>
                    <Text style={styles.employeeName}>
                      {item.employee.name}
                    </Text>
                    <Text style={styles.employeeRole}>
                      {item.employee.roleTitle || "Karyawan"} ·{" "}
                      {item.attendanceDays} hari hadir
                    </Text>
                  </View>
                  <Text style={styles.netAmount}>
                    {formatRupiah(item.netAmount)}
                  </Text>
                </View>
                <View style={styles.breakdown}>
                  <View style={styles.breakdownItem}>
                    <Text style={styles.breakdownLabel}>Gaji dasar</Text>
                    <Text style={styles.breakdownValue}>
                      {formatRupiah(item.earnedAmount)}
                    </Text>
                  </View>
                  <View style={styles.breakdownItem}>
                    <Text style={styles.breakdownLabel}>Tunjangan</Text>
                    <Text
                      style={[
                        styles.breakdownValue,
                        { color: colors.positive },
                      ]}
                    >
                      +{formatRupiah(allowance)}
                    </Text>
                  </View>
                  <View style={styles.breakdownItem}>
                    <Text style={styles.breakdownLabel}>Potongan</Text>
                    <Text
                      style={[
                        styles.breakdownValue,
                        { color: colors.negative },
                      ]}
                    >
                      -{formatRupiah(deductions || item.deductionTotal)}
                    </Text>
                  </View>
                </View>
                {item.employee.bankAccount ? (
                  <View style={styles.bankRow}>
                    <Ionicons
                      name="business-outline"
                      size={14}
                      color={colors.muted}
                    />
                    <Text style={styles.bankText}>
                      {item.employee.bankAccount}
                    </Text>
                  </View>
                ) : null}
              </Card>
            );
          })}

          {run.status !== "CANCELED" ? (
            <Pressable
              accessibilityRole="button"
              disabled={deleting}
              onPress={removeRun}
              style={({ pressed }) => [
                styles.dangerButton,
                pressed && styles.pressed,
              ]}
            >
              <Ionicons
                name="trash-outline"
                size={17}
                color={colors.negative}
              />
              <Text style={styles.dangerText}>
                {deleting
                  ? "Memproses…"
                  : run.status === "PAID"
                    ? "Batalkan gajian"
                    : "Hapus draft"}
              </Text>
            </Pressable>
          ) : null}
        </>
      ) : null}

      <Modal
        visible={payModal}
        transparent
        animationType="slide"
        onRequestClose={() => setPayModal(false)}
      >
        <View style={styles.modalShade}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <View>
                <Text style={styles.modalEyebrow}>PEMBAYARAN GAJI</Text>
                <Text style={styles.modalTitle}>
                  {formatRupiah(run?.totalNet || 0)}
                </Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Tutup"
                onPress={() => setPayModal(false)}
                style={styles.closeButton}
              >
                <Ionicons name="close" size={20} color={colors.ink} />
              </Pressable>
            </View>

            <Text style={styles.fieldLabel}>Rekening sumber</Text>
            <View style={styles.choices}>
              {accounts.map((account) => (
                <Pressable
                  key={account.id}
                  accessibilityRole="button"
                  accessibilityState={{ selected: accountId === account.id }}
                  onPress={() => chooseAccount(account.id)}
                  style={[
                    styles.choice,
                    accountId === account.id && styles.choiceActive,
                  ]}
                >
                  <View
                    style={[
                      styles.choiceDot,
                      { backgroundColor: account.color || colors.brand },
                    ]}
                  />
                  <View style={styles.choiceCopy}>
                    <Text
                      style={[
                        styles.choiceTitle,
                        accountId === account.id && styles.choiceTitleActive,
                      ]}
                    >
                      {account.name}
                    </Text>
                    <Text style={styles.choiceMeta}>
                      {formatRupiah(account.balance)}
                    </Text>
                  </View>
                  {accountId === account.id ? (
                    <Ionicons
                      name="checkmark-circle"
                      size={18}
                      color={colors.brand}
                    />
                  ) : null}
                </Pressable>
              ))}
            </View>

            {pockets.length ? (
              <>
                <Text style={styles.fieldLabel}>Kantong sumber</Text>
                <View style={styles.pocketWrap}>
                  {pockets.map((pocket) => (
                    <Pressable
                      key={pocket.id}
                      accessibilityRole="button"
                      accessibilityState={{ selected: pocketId === pocket.id }}
                      onPress={() => setPocketId(pocket.id)}
                      style={[
                        styles.pocketChoice,
                        pocketId === pocket.id && styles.pocketChoiceActive,
                      ]}
                    >
                      <View
                        style={[
                          styles.pocketDot,
                          { backgroundColor: pocket.color || colors.brand },
                        ]}
                      />
                      <Text
                        style={[
                          styles.pocketText,
                          pocketId === pocket.id && styles.pocketTextActive,
                        ]}
                      >
                        {pocket.name}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </>
            ) : null}

            <View style={styles.paymentNotice}>
              <Ionicons
                name="information-circle-outline"
                size={19}
                color={colors.brand}
              />
              <Text style={styles.paymentNoticeText}>
                Pembayaran membuat satu transaksi pengeluaran untuk setiap
                karyawan.
              </Text>
            </View>
            <View style={styles.modalActions}>
              <PrimaryButton
                title={
                  paying ? "Memproses pembayaran…" : "Konfirmasi pembayaran"
                }
                disabled={paying || !accountId}
                onPress={() => void pay()}
              />
              <SecondaryButton
                title="Batal"
                onPress={() => setPayModal(false)}
              />
            </View>
          </View>
        </View>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { gap: 16 },
  hero: {
    overflow: "hidden",
    backgroundColor: colors.brandDeep,
    borderColor: colors.brandDeep,
    padding: 20,
  },
  heroRail: {
    position: "absolute",
    width: 9,
    top: 0,
    bottom: 0,
    left: 0,
    backgroundColor: colors.lime,
  },
  heroLabel: {
    color: "rgba(255,255,255,0.58)",
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 1.2,
  },
  heroAmount: {
    color: colors.white,
    fontSize: 32,
    fontWeight: "900",
    letterSpacing: -1,
    marginTop: 7,
    fontVariant: ["tabular-nums"],
  },
  heroBottom: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "rgba(255,255,255,0.16)",
    marginTop: 18,
    paddingTop: 14,
  },
  heroMetaRight: { flex: 1, alignItems: "flex-end" },
  heroMetaLabel: {
    color: "rgba(255,255,255,0.5)",
    fontSize: 9,
    fontWeight: "700",
  },
  heroMetaValue: {
    color: colors.white,
    fontSize: 12,
    fontWeight: "900",
    marginTop: 3,
  },
  employeeCard: { gap: 14 },
  employeeHead: { flexDirection: "row", alignItems: "center", gap: 11 },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.mintSoft,
  },
  avatarText: { color: colors.brandDeep, fontSize: 12, fontWeight: "900" },
  employeeCopy: { flex: 1, minWidth: 0 },
  employeeName: { color: colors.ink, fontSize: 14, fontWeight: "900" },
  employeeRole: { color: colors.muted, fontSize: 10, marginTop: 3 },
  netAmount: {
    color: colors.brand,
    fontSize: 14,
    fontWeight: "900",
    fontVariant: ["tabular-nums"],
  },
  breakdown: {
    flexDirection: "row",
    gap: 7,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line,
    paddingTop: 13,
  },
  breakdownItem: { flex: 1, gap: 4 },
  breakdownLabel: { color: colors.muted, fontSize: 9, fontWeight: "700" },
  breakdownValue: {
    color: colors.ink,
    fontSize: 10,
    fontWeight: "900",
    fontVariant: ["tabular-nums"],
  },
  bankRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderRadius: radii.small,
    backgroundColor: colors.cardMuted,
    padding: 10,
  },
  bankText: { flex: 1, color: colors.muted, fontSize: 10, fontWeight: "700" },
  dangerButton: {
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
    borderRadius: radii.small,
    borderWidth: 1,
    borderColor: colors.negativeLine,
    backgroundColor: colors.coralSoft,
  },
  dangerText: { color: colors.negative, fontSize: 12, fontWeight: "900" },
  modalShade: {
    flex: 1,
    justifyContent: "flex-end",
    backgroundColor: "rgba(2,6,23,0.58)",
  },
  modalCard: {
    maxHeight: "92%",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    backgroundColor: colors.card,
    padding: 20,
  },
  modalHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 12,
    marginBottom: 16,
  },
  modalEyebrow: {
    color: colors.brand,
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 1.15,
  },
  modalTitle: {
    color: colors.ink,
    fontSize: 24,
    fontWeight: "900",
    marginTop: 4,
  },
  closeButton: {
    width: 40,
    height: 40,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.cardMuted,
  },
  fieldLabel: {
    color: colors.ink,
    fontSize: 12,
    fontWeight: "900",
    marginTop: 10,
    marginBottom: 8,
  },
  choices: { gap: 7 },
  choice: {
    minHeight: 61,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderRadius: radii.medium,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 11,
  },
  choiceActive: { borderColor: colors.brand, backgroundColor: colors.mintSoft },
  choiceDot: { width: 11, height: 11, borderRadius: 4 },
  choiceCopy: { flex: 1 },
  choiceTitle: { color: colors.ink, fontSize: 12, fontWeight: "900" },
  choiceTitleActive: { color: colors.brandDark },
  choiceMeta: { color: colors.muted, fontSize: 10, marginTop: 3 },
  pocketWrap: { flexDirection: "row", flexWrap: "wrap", gap: 7 },
  pocketChoice: {
    minHeight: 39,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 11,
  },
  pocketChoiceActive: {
    borderColor: colors.brand,
    backgroundColor: colors.mintSoft,
  },
  pocketDot: { width: 8, height: 8, borderRadius: 3 },
  pocketText: { color: colors.muted, fontSize: 10, fontWeight: "800" },
  pocketTextActive: { color: colors.brandDark },
  paymentNotice: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    borderRadius: radii.medium,
    backgroundColor: colors.mintSoft,
    marginTop: 18,
    padding: 12,
  },
  paymentNoticeText: {
    flex: 1,
    color: colors.muted,
    fontSize: 10,
    lineHeight: 15,
  },
  modalActions: { gap: 9, marginTop: 18 },
  pressed: { opacity: 0.78, transform: [{ scale: 0.988 }] },
});
