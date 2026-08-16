import { useMemo, useState } from "react";
import {
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { router, Stack, type Href } from "expo-router";
import {
  CachedNotice,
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
  formatCompactRupiah,
  formatRupiah,
  getInitials,
  radii,
} from "@/components/ui";
import { CurrencyInput } from "@/components/currency-input";
import { useApiData } from "@/hooks/use-api-data";
import { ApiError, apiFetch } from "@/lib/api";

type PayrollTab = "overview" | "employees" | "attendance" | "runs";
type PayRateType = "MONTHLY" | "DAILY" | "HOURLY";
type AttendanceStatus = "PRESENT" | "ABSENT" | "LATE" | "LEAVE" | "SICK";

type Employee = {
  id: string;
  name: string;
  phone?: string | null;
  roleTitle?: string | null;
  payRateType: PayRateType;
  payRateTypeLabel?: string;
  rateAmount: number;
  bankAccount?: string | null;
  status: "ACTIVE" | "INACTIVE";
};

type AttendanceRecord = {
  id: string;
  employeeId: string;
  date: string;
  status: AttendanceStatus;
  hoursWorked?: number | null;
};

type AttendancePayload = {
  period: string;
  employees: Employee[];
  records: AttendanceRecord[];
};

type PayrollRun = {
  id: string;
  period: string;
  payDate: string;
  status: string;
  itemCount: number;
  totalNet: number;
  totalGross: number;
  account?: { id: string; name: string } | null;
};

type EmployeeForm = {
  id?: string;
  name: string;
  roleTitle: string;
  phone: string;
  bankAccount: string;
  payRateType: PayRateType;
  rateAmount: string;
};

const emptyEmployeeForm: EmployeeForm = {
  name: "",
  roleTitle: "",
  phone: "",
  bankAccount: "",
  payRateType: "MONTHLY",
  rateAmount: "",
};

const attendanceOptions: Array<{
  value: AttendanceStatus;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  color: string;
}> = [
  {
    value: "PRESENT",
    label: "Hadir",
    icon: "checkmark-circle",
    color: colors.positive,
  },
  { value: "LATE", label: "Telat", icon: "time", color: colors.amber },
  { value: "LEAVE", label: "Izin", icon: "calendar", color: colors.blue },
  { value: "SICK", label: "Sakit", icon: "medkit", color: colors.purple },
  {
    value: "ABSENT",
    label: "Absen",
    icon: "close-circle",
    color: colors.negative,
  },
];

const currentPeriod = () => new Date().toISOString().slice(0, 7);
const dateOnly = (date = new Date()) => date.toISOString().slice(0, 10);

function monthLabel(period: string) {
  const [year, month] = period.split("-").map(Number);
  return new Date(year, month - 1, 1).toLocaleDateString("id-ID", {
    month: "long",
    year: "numeric",
  });
}

function shiftPeriod(period: string, amount: number) {
  const [year, month] = period.split("-").map(Number);
  const next = new Date(Date.UTC(year, month - 1 + amount, 1));
  return next.toISOString().slice(0, 7);
}

function shiftDate(value: string, amount: number) {
  const next = new Date(`${value}T12:00:00`);
  next.setDate(next.getDate() + amount);
  return next.toISOString().slice(0, 10);
}

function displayDate(value: string) {
  return new Date(`${value}T12:00:00`).toLocaleDateString("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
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

function statusLabel(status: string) {
  if (status === "PAID") return "Dibayar";
  if (status === "DRAFT") return "Draft";
  if (status === "CANCELED") return "Dibatalkan";
  if (status === "PROCESSING") return "Diproses";
  if (status === "EDITING") return "Disunting";
  return status;
}

function SegmentTabs({
  value,
  onChange,
}: {
  value: PayrollTab;
  onChange: (tab: PayrollTab) => void;
}) {
  const items: Array<{
    value: PayrollTab;
    label: string;
    icon: keyof typeof Ionicons.glyphMap;
  }> = [
    { value: "overview", label: "Ringkas", icon: "pulse-outline" },
    { value: "employees", label: "Karyawan", icon: "people-outline" },
    { value: "attendance", label: "Absensi", icon: "calendar-outline" },
    { value: "runs", label: "Gajian", icon: "wallet-outline" },
  ];
  return (
    <View style={styles.tabs}>
      {items.map((item) => {
        const active = value === item.value;
        return (
          <Pressable
            key={item.value}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            onPress={() => onChange(item.value)}
            style={({ pressed }) => [
              styles.tab,
              active && styles.tabActive,
              pressed && styles.pressed,
            ]}
          >
            <Ionicons
              name={item.icon}
              size={16}
              color={active ? colors.brand : colors.muted}
            />
            <Text style={[styles.tabLabel, active && styles.tabLabelActive]}>
              {item.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function Metric({
  label,
  value,
  tone = "brand",
}: {
  label: string;
  value: string;
  tone?: "brand" | "amber" | "purple";
}) {
  const palette = {
    brand: { bg: colors.mintSoft, fg: colors.brand },
    amber: { bg: colors.amberSoft, fg: colors.amber },
    purple: { bg: colors.purpleSoft, fg: colors.purple },
  }[tone];
  return (
    <View style={[styles.metric, { backgroundColor: palette.bg }]}>
      <Text style={styles.metricLabel}>{label}</Text>
      <Text
        style={[styles.metricValue, { color: palette.fg }]}
        numberOfLines={1}
        adjustsFontSizeToFit
      >
        {value}
      </Text>
    </View>
  );
}

export default function PayrollScreen() {
  const [tab, setTab] = useState<PayrollTab>("overview");
  const [period, setPeriod] = useState(currentPeriod());
  const [selectedDate, setSelectedDate] = useState(dateOnly());
  const [employeeModal, setEmployeeModal] = useState(false);
  const [employeeForm, setEmployeeForm] =
    useState<EmployeeForm>(emptyEmployeeForm);
  const [draftModal, setDraftModal] = useState(false);
  const [draftPeriod, setDraftPeriod] = useState(currentPeriod());
  const [savingEmployee, setSavingEmployee] = useState(false);
  const [creatingRun, setCreatingRun] = useState(false);
  const [attendanceBusy, setAttendanceBusy] = useState<string | null>(null);

  const employeesQuery = useApiData<{ employees: Employee[] }>(
    "payroll-employees",
    "/api/employees",
  );
  const attendanceQuery = useApiData<AttendancePayload>(
    `payroll-attendance-${period}`,
    `/api/attendance?period=${period}`,
  );
  const runsQuery = useApiData<{ runs: PayrollRun[] }>(
    "payroll-runs",
    "/api/payroll",
  );

  const employees = employeesQuery.data?.employees || [];
  const activeEmployees = employees.filter(
    (employee) => employee.status === "ACTIVE",
  );
  const runs = runsQuery.data?.runs || [];
  const currentRun =
    runs.find((run) => run.period === currentPeriod()) || runs[0];
  const recordsForDate = useMemo(
    () =>
      new Map(
        (attendanceQuery.data?.records || [])
          .filter((record) => record.date === selectedDate)
          .map((record) => [record.employeeId, record]),
      ),
    [attendanceQuery.data, selectedDate],
  );
  const todayRecords = (attendanceQuery.data?.records || []).filter(
    (record) => record.date === dateOnly(),
  );
  const presentToday = todayRecords.filter((record) =>
    ["PRESENT", "LATE"].includes(record.status),
  ).length;
  const firstError =
    employeesQuery.error || attendanceQuery.error || runsQuery.error;
  const loading =
    employeesQuery.loading || attendanceQuery.loading || runsQuery.loading;
  const cachedAt =
    Math.max(
      employeesQuery.cachedAt || 0,
      attendanceQuery.cachedAt || 0,
      runsQuery.cachedAt || 0,
    ) || null;

  const refreshAll = async () => {
    await Promise.all([
      employeesQuery.refresh(),
      attendanceQuery.refresh(),
      runsQuery.refresh(),
    ]);
  };

  const openEmployee = (employee?: Employee) => {
    setEmployeeForm(
      employee
        ? {
            id: employee.id,
            name: employee.name,
            roleTitle: employee.roleTitle || "",
            phone: employee.phone || "",
            bankAccount: employee.bankAccount || "",
            payRateType: employee.payRateType,
            rateAmount: String(employee.rateAmount || ""),
          }
        : emptyEmployeeForm,
    );
    setEmployeeModal(true);
  };

  const saveEmployee = async () => {
    if (employeeForm.name.trim().length < 2 || !employeeForm.rateAmount) {
      Alert.alert("Lengkapi karyawan", "Nama dan nominal gaji wajib diisi.");
      return;
    }
    setSavingEmployee(true);
    try {
      await apiFetch(
        employeeForm.id
          ? `/api/employees/${employeeForm.id}`
          : "/api/employees",
        {
          method: employeeForm.id ? "PUT" : "POST",
          body: JSON.stringify({
            name: employeeForm.name.trim(),
            roleTitle: employeeForm.roleTitle.trim(),
            phone: employeeForm.phone.trim(),
            bankAccount: employeeForm.bankAccount.trim(),
            payRateType: employeeForm.payRateType,
            rateAmount: Number(employeeForm.rateAmount),
            defaultHoursPerDay: 8,
          }),
        },
      );
      setEmployeeModal(false);
      await Promise.all([employeesQuery.refresh(), attendanceQuery.refresh()]);
      Alert.alert(
        "Tersimpan",
        employeeForm.id
          ? "Data karyawan diperbarui."
          : "Karyawan baru ditambahkan.",
      );
    } catch (error) {
      Alert.alert(
        "Belum berhasil",
        error instanceof Error
          ? error.message
          : "Data karyawan gagal disimpan.",
      );
    } finally {
      setSavingEmployee(false);
    }
  };

  const deleteEmployee = (employee: Employee) => {
    Alert.alert(
      "Nonaktifkan karyawan?",
      `${employee.name} tidak akan masuk ke draft gajian berikutnya.`,
      [
        { text: "Batal", style: "cancel" },
        {
          text: "Nonaktifkan",
          style: "destructive",
          onPress: async () => {
            try {
              await apiFetch(`/api/employees/${employee.id}`, {
                method: "DELETE",
              });
              await Promise.all([
                employeesQuery.refresh(),
                attendanceQuery.refresh(),
              ]);
            } catch (error) {
              Alert.alert(
                "Belum berhasil",
                error instanceof Error
                  ? error.message
                  : "Karyawan gagal dinonaktifkan.",
              );
            }
          },
        },
      ],
    );
  };

  const markAttendance = async (
    employeeId: string,
    status: AttendanceStatus,
  ) => {
    setAttendanceBusy(employeeId);
    try {
      await apiFetch("/api/attendance", {
        method: "PUT",
        body: JSON.stringify({ employeeId, date: selectedDate, status }),
      });
      await attendanceQuery.refresh();
    } catch (error) {
      Alert.alert(
        "Absensi gagal disimpan",
        error instanceof Error ? error.message : "Silakan coba lagi.",
      );
    } finally {
      setAttendanceBusy(null);
    }
  };

  const moveAttendanceDate = (amount: number) => {
    const next = shiftDate(selectedDate, amount);
    const nextPeriod = next.slice(0, 7);
    setSelectedDate(next);
    if (nextPeriod !== period) setPeriod(nextPeriod);
  };

  const createRun = async () => {
    setCreatingRun(true);
    try {
      const run = await apiFetch<PayrollRun>("/api/payroll", {
        method: "POST",
        body: JSON.stringify({
          period: draftPeriod,
          payDate: new Date().toISOString(),
        }),
      });
      setDraftModal(false);
      await runsQuery.refresh();
      router.push(`/(app)/payroll-run/${run.id}` as Href);
    } catch (error) {
      const message =
        error instanceof ApiError
          ? error.message
          : "Draft gajian gagal dibuat.";
      Alert.alert("Belum berhasil", message);
    } finally {
      setCreatingRun(false);
    }
  };

  return (
    <Screen
      refreshing={loading}
      onRefresh={() => void refreshAll()}
      contentContainerStyle={styles.content}
    >
      <Stack.Screen options={{ title: "Payroll" }} />
      <PageTitle
        eyebrow="Operasional tim"
        title="Payroll"
        subtitle="Karyawan, absensi, dan gajian dalam satu alur."
      />
      <CachedNotice at={cachedAt} />
      <SegmentTabs value={tab} onChange={setTab} />

      {loading && !employeesQuery.data && !runsQuery.data ? (
        <LoadingBlock label="Menyiapkan payroll…" />
      ) : null}
      {firstError && !employeesQuery.data && !runsQuery.data ? (
        <Empty
          icon="lock-closed-outline"
          title="Payroll belum tersedia"
          message={firstError}
        />
      ) : null}

      {tab === "overview" && (employeesQuery.data || runsQuery.data) ? (
        <>
          <Card style={styles.hero}>
            <View pointerEvents="none" style={styles.heroOrbit} />
            <View style={styles.heroTop}>
              <View>
                <Text style={styles.heroEyebrow}>GAJIAN TERKINI</Text>
                <Text style={styles.heroPeriod}>
                  {currentRun
                    ? monthLabel(currentRun.period)
                    : monthLabel(currentPeriod())}
                </Text>
              </View>
              {currentRun ? (
                <Pill
                  label={statusLabel(currentRun.status)}
                  tone={statusTone(currentRun.status)}
                />
              ) : null}
            </View>
            <Text
              style={styles.heroAmount}
              numberOfLines={1}
              adjustsFontSizeToFit
            >
              {formatRupiah(currentRun?.totalNet || 0)}
            </Text>
            <Text style={styles.heroCaption}>
              {currentRun
                ? `${currentRun.itemCount} karyawan · total bersih`
                : "Buat draft untuk menghitung gaji periode ini."}
            </Text>
            <View style={styles.heroActions}>
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  setDraftPeriod(currentPeriod());
                  setDraftModal(true);
                }}
                style={({ pressed }) => [
                  styles.heroButton,
                  pressed && styles.pressed,
                ]}
              >
                <Ionicons name="add" size={18} color={colors.brandInk} />
                <Text style={styles.heroButtonText}>Buat draft</Text>
              </Pressable>
              {currentRun ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() =>
                    router.push(`/(app)/payroll-run/${currentRun.id}` as Href)
                  }
                  style={({ pressed }) => [
                    styles.heroLink,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text style={styles.heroLinkText}>Buka rincian</Text>
                  <Ionicons
                    name="arrow-forward"
                    size={16}
                    color={colors.white}
                  />
                </Pressable>
              ) : null}
            </View>
          </Card>

          <View style={styles.metrics}>
            <Metric
              label="Karyawan aktif"
              value={String(activeEmployees.length)}
            />
            <Metric
              label="Hadir hari ini"
              value={`${presentToday}/${activeEmployees.length}`}
              tone="amber"
            />
            <Metric
              label="Riwayat gajian"
              value={String(runs.length)}
              tone="purple"
            />
          </View>

          <SectionHeader eyebrow="Aksi cepat" title="Kelola hari ini" />
          <View style={styles.quickGrid}>
            <Pressable
              onPress={() => setTab("attendance")}
              style={({ pressed }) => [
                styles.quickCard,
                pressed && styles.pressed,
              ]}
            >
              <View
                style={[styles.quickIcon, { backgroundColor: colors.blueSoft }]}
              >
                <Ionicons name="calendar" size={20} color={colors.blue} />
              </View>
              <Text style={styles.quickTitle}>Isi absensi</Text>
              <Text style={styles.quickCopy}>
                Tandai hadir, telat, izin, atau sakit.
              </Text>
            </Pressable>
            <Pressable
              onPress={() => openEmployee()}
              style={({ pressed }) => [
                styles.quickCard,
                pressed && styles.pressed,
              ]}
            >
              <View
                style={[styles.quickIcon, { backgroundColor: colors.mintSoft }]}
              >
                <Ionicons name="person-add" size={20} color={colors.brand} />
              </View>
              <Text style={styles.quickTitle}>Tambah karyawan</Text>
              <Text style={styles.quickCopy}>
                Siapkan rate gaji dan rekening penerima.
              </Text>
            </Pressable>
          </View>

          <SectionHeader
            title="Gajian terbaru"
            actionLabel="Lihat semua"
            onAction={() => setTab("runs")}
          />
          {runs.slice(0, 3).map((run) => (
            <Pressable
              key={run.id}
              accessibilityRole="button"
              onPress={() =>
                router.push(`/(app)/payroll-run/${run.id}` as Href)
              }
              style={({ pressed }) => [
                styles.runCard,
                pressed && styles.pressed,
              ]}
            >
              <View style={styles.runIcon}>
                <Ionicons
                  name="wallet-outline"
                  size={20}
                  color={colors.brand}
                />
              </View>
              <View style={styles.runCopy}>
                <Text style={styles.runTitle}>{monthLabel(run.period)}</Text>
                <Text style={styles.runMeta}>
                  {run.itemCount} karyawan · {formatCompactRupiah(run.totalNet)}
                </Text>
              </View>
              <Pill
                label={statusLabel(run.status)}
                tone={statusTone(run.status)}
              />
            </Pressable>
          ))}
          {!runs.length ? (
            <Empty
              title="Belum ada gajian"
              message="Buat draft pertama setelah data karyawan dan absensi siap."
            />
          ) : null}
        </>
      ) : null}

      {tab === "employees" && employeesQuery.data ? (
        <>
          <SectionHeader
            eyebrow={`${activeEmployees.length} aktif`}
            title="Daftar karyawan"
            actionLabel="Tambah"
            onAction={() => openEmployee()}
          />
          {employees.length ? (
            employees.map((employee) => (
              <Pressable
                key={employee.id}
                accessibilityRole="button"
                onPress={() => openEmployee(employee)}
                onLongPress={() => deleteEmployee(employee)}
                style={({ pressed }) => [
                  styles.employeeCard,
                  pressed && styles.pressed,
                ]}
              >
                <View
                  style={[
                    styles.avatar,
                    employee.status === "INACTIVE" && styles.avatarInactive,
                  ]}
                >
                  <Text style={styles.avatarText}>
                    {getInitials(employee.name)}
                  </Text>
                </View>
                <View style={styles.employeeCopy}>
                  <View style={styles.employeeTitleRow}>
                    <Text style={styles.employeeName} numberOfLines={1}>
                      {employee.name}
                    </Text>
                    {employee.status === "INACTIVE" ? (
                      <Pill label="Nonaktif" />
                    ) : null}
                  </View>
                  <Text style={styles.employeeRole}>
                    {employee.roleTitle || "Tanpa jabatan"} ·{" "}
                    {employee.payRateTypeLabel || employee.payRateType}
                  </Text>
                  <Text style={styles.employeeRate}>
                    {formatRupiah(employee.rateAmount)}
                  </Text>
                </View>
                <Ionicons
                  name="create-outline"
                  size={19}
                  color={colors.mutedLight}
                />
              </Pressable>
            ))
          ) : (
            <Empty
              icon="people-outline"
              title="Belum ada karyawan"
              message="Tambahkan karyawan agar absensi dan draft gajian dapat dibuat."
            />
          )}
          <Text style={styles.hint}>
            Ketuk untuk mengedit · tahan untuk menonaktifkan.
          </Text>
        </>
      ) : null}

      {tab === "attendance" && attendanceQuery.data ? (
        <>
          <View style={styles.dateNavigator}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Hari sebelumnya"
              onPress={() => moveAttendanceDate(-1)}
              style={styles.dateButton}
            >
              <Ionicons name="chevron-back" size={20} color={colors.ink} />
            </Pressable>
            <View style={styles.dateCopy}>
              <Text style={styles.dateLabel}>{displayDate(selectedDate)}</Text>
              <Text style={styles.datePeriod}>{monthLabel(period)}</Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Hari berikutnya"
              onPress={() => moveAttendanceDate(1)}
              style={styles.dateButton}
            >
              <Ionicons name="chevron-forward" size={20} color={colors.ink} />
            </Pressable>
          </View>
          {(attendanceQuery.data.employees || []).map((employee) => {
            const current = recordsForDate.get(employee.id)?.status;
            const busy = attendanceBusy === employee.id;
            return (
              <Card key={employee.id} style={styles.attendanceCard}>
                <View style={styles.attendanceHead}>
                  <View style={styles.miniAvatar}>
                    <Text style={styles.miniAvatarText}>
                      {getInitials(employee.name)}
                    </Text>
                  </View>
                  <View style={styles.attendanceNameWrap}>
                    <Text style={styles.employeeName}>{employee.name}</Text>
                    <Text style={styles.employeeRole}>
                      {employee.roleTitle || "Karyawan"}
                    </Text>
                  </View>
                  {busy ? (
                    <Pill label="Menyimpan…" tone="warning" />
                  ) : current ? (
                    <Pill
                      label={
                        attendanceOptions.find((item) => item.value === current)
                          ?.label || current
                      }
                      tone={
                        current === "PRESENT"
                          ? "positive"
                          : current === "ABSENT"
                            ? "negative"
                            : "warning"
                      }
                    />
                  ) : null}
                </View>
                <View style={styles.attendanceOptions}>
                  {attendanceOptions.map((option) => {
                    const selected = current === option.value;
                    return (
                      <Pressable
                        key={option.value}
                        accessibilityRole="button"
                        accessibilityState={{ selected }}
                        disabled={busy}
                        onPress={() =>
                          void markAttendance(employee.id, option.value)
                        }
                        style={({ pressed }) => [
                          styles.attendanceOption,
                          selected && {
                            borderColor: option.color,
                            backgroundColor: colors.cardMuted,
                          },
                          pressed && styles.pressed,
                        ]}
                      >
                        <Ionicons
                          name={option.icon}
                          size={15}
                          color={selected ? option.color : colors.muted}
                        />
                        <Text
                          style={[
                            styles.attendanceOptionText,
                            selected && { color: option.color },
                          ]}
                        >
                          {option.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </Card>
            );
          })}
          {!attendanceQuery.data.employees.length ? (
            <Empty
              icon="calendar-outline"
              title="Absensi belum siap"
              message="Tambahkan karyawan aktif terlebih dahulu."
            />
          ) : null}
        </>
      ) : null}

      {tab === "runs" && runsQuery.data ? (
        <>
          <SectionHeader
            eyebrow={`${runs.length} periode`}
            title="Riwayat gajian"
            actionLabel="Buat draft"
            onAction={() => {
              setDraftPeriod(currentPeriod());
              setDraftModal(true);
            }}
          />
          {runs.map((run) => (
            <Pressable
              key={run.id}
              accessibilityRole="button"
              onPress={() =>
                router.push(`/(app)/payroll-run/${run.id}` as Href)
              }
              style={({ pressed }) => [
                styles.payrollCard,
                pressed && styles.pressed,
              ]}
            >
              <View style={styles.payrollTop}>
                <View>
                  <Text style={styles.payrollPeriod}>
                    {monthLabel(run.period)}
                  </Text>
                  <Text style={styles.payrollMeta}>
                    {run.itemCount} karyawan
                  </Text>
                </View>
                <Pill
                  label={statusLabel(run.status)}
                  tone={statusTone(run.status)}
                />
              </View>
              <View style={styles.payrollAmountRow}>
                <Text style={styles.payrollLabel}>Total bersih</Text>
                <Text style={styles.payrollAmount}>
                  {formatRupiah(run.totalNet)}
                </Text>
              </View>
              {run.account ? (
                <Text style={styles.payrollAccount}>
                  Dari {run.account.name}
                </Text>
              ) : (
                <Text style={styles.payrollAccount}>Belum dibayar</Text>
              )}
            </Pressable>
          ))}
          {!runs.length ? (
            <Empty
              title="Belum ada gajian"
              message="Buat draft untuk menghitung gaji semua karyawan aktif."
            />
          ) : null}
        </>
      ) : null}

      <Modal
        visible={employeeModal}
        transparent
        animationType="slide"
        onRequestClose={() => setEmployeeModal(false)}
      >
        <View style={styles.modalShade}>
          <View style={styles.modalCard}>
            <ScrollView
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
            >
              <View style={styles.modalHeader}>
                <View>
                  <Text style={styles.modalEyebrow}>DATA KARYAWAN</Text>
                  <Text style={styles.modalTitle}>
                    {employeeForm.id ? "Edit karyawan" : "Karyawan baru"}
                  </Text>
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Tutup"
                  onPress={() => setEmployeeModal(false)}
                  style={styles.closeButton}
                >
                  <Ionicons name="close" size={20} color={colors.ink} />
                </Pressable>
              </View>
              <Text style={styles.fieldLabel}>Nama lengkap</Text>
              <TextInput
                value={employeeForm.name}
                onChangeText={(name) =>
                  setEmployeeForm((current) => ({ ...current, name }))
                }
                placeholder="Nama karyawan"
                placeholderTextColor={colors.mutedLight}
                style={styles.input}
              />
              <Text style={styles.fieldLabel}>Jabatan</Text>
              <TextInput
                value={employeeForm.roleTitle}
                onChangeText={(roleTitle) =>
                  setEmployeeForm((current) => ({ ...current, roleTitle }))
                }
                placeholder="Contoh: Kasir"
                placeholderTextColor={colors.mutedLight}
                style={styles.input}
              />
              <Text style={styles.fieldLabel}>Skema gaji</Text>
              <View style={styles.rateTypes}>
                {(
                  [
                    ["MONTHLY", "Bulanan"],
                    ["DAILY", "Harian"],
                    ["HOURLY", "Per jam"],
                  ] as const
                ).map(([value, label]) => (
                  <Pressable
                    key={value}
                    onPress={() =>
                      setEmployeeForm((current) => ({
                        ...current,
                        payRateType: value,
                      }))
                    }
                    style={[
                      styles.rateType,
                      employeeForm.payRateType === value &&
                        styles.rateTypeActive,
                    ]}
                  >
                    <Text
                      style={[
                        styles.rateTypeText,
                        employeeForm.payRateType === value &&
                          styles.rateTypeTextActive,
                      ]}
                    >
                      {label}
                    </Text>
                  </Pressable>
                ))}
              </View>
              <Text style={styles.fieldLabel}>Nominal gaji</Text>
              <CurrencyInput
                value={employeeForm.rateAmount}
                onChangeValue={(rateAmount) =>
                  setEmployeeForm((current) => ({ ...current, rateAmount }))
                }
                accessibilityLabel="Nominal gaji"
              />
              <Text style={styles.fieldLabel}>Nomor telepon</Text>
              <TextInput
                value={employeeForm.phone}
                onChangeText={(phone) =>
                  setEmployeeForm((current) => ({ ...current, phone }))
                }
                placeholder="Opsional"
                placeholderTextColor={colors.mutedLight}
                keyboardType="phone-pad"
                style={styles.input}
              />
              <Text style={styles.fieldLabel}>Rekening penerima</Text>
              <TextInput
                value={employeeForm.bankAccount}
                onChangeText={(bankAccount) =>
                  setEmployeeForm((current) => ({ ...current, bankAccount }))
                }
                placeholder="Bank dan nomor rekening"
                placeholderTextColor={colors.mutedLight}
                style={styles.input}
              />
              <View style={styles.modalActions}>
                <PrimaryButton
                  title={savingEmployee ? "Menyimpan…" : "Simpan karyawan"}
                  disabled={savingEmployee}
                  onPress={() => void saveEmployee()}
                />
                <SecondaryButton
                  title="Batal"
                  onPress={() => setEmployeeModal(false)}
                />
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>

      <Modal
        visible={draftModal}
        transparent
        animationType="fade"
        onRequestClose={() => setDraftModal(false)}
      >
        <View style={styles.modalShadeCenter}>
          <View style={styles.draftCard}>
            <View style={styles.draftIcon}>
              <Ionicons
                name="calculator-outline"
                size={24}
                color={colors.brand}
              />
            </View>
            <Text style={styles.modalEyebrow}>HITUNG OTOMATIS</Text>
            <Text style={styles.draftTitle}>Buat draft gajian</Text>
            <Text style={styles.draftCopy}>
              Absensi dan skema gaji karyawan akan dihitung untuk periode ini.
            </Text>
            <View style={styles.periodPicker}>
              <Pressable
                onPress={() =>
                  setDraftPeriod((value) => shiftPeriod(value, -1))
                }
                style={styles.dateButton}
              >
                <Ionicons name="chevron-back" size={20} color={colors.ink} />
              </Pressable>
              <Text style={styles.periodValue}>{monthLabel(draftPeriod)}</Text>
              <Pressable
                onPress={() => setDraftPeriod((value) => shiftPeriod(value, 1))}
                style={styles.dateButton}
              >
                <Ionicons name="chevron-forward" size={20} color={colors.ink} />
              </Pressable>
            </View>
            <PrimaryButton
              title={creatingRun ? "Menghitung…" : "Buat draft"}
              disabled={creatingRun}
              onPress={() => void createRun()}
            />
            <SecondaryButton
              title="Batal"
              onPress={() => setDraftModal(false)}
            />
          </View>
        </View>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { gap: 16 },
  tabs: {
    flexDirection: "row",
    gap: 4,
    borderRadius: radii.medium,
    backgroundColor: colors.cardMuted,
    padding: 4,
  },
  tab: {
    minHeight: 54,
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    borderRadius: 9,
  },
  tabActive: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.line,
  },
  tabLabel: { color: colors.muted, fontSize: 10, fontWeight: "800" },
  tabLabelActive: { color: colors.ink },
  hero: {
    overflow: "hidden",
    backgroundColor: colors.brandDeep,
    borderColor: colors.brandDeep,
    padding: 20,
  },
  heroOrbit: {
    position: "absolute",
    width: 170,
    height: 170,
    borderRadius: 85,
    borderWidth: 28,
    borderColor: "rgba(52,211,153,0.09)",
    right: -76,
    top: -75,
  },
  heroTop: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 12,
  },
  heroEyebrow: {
    color: "rgba(255,255,255,0.58)",
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 1.2,
  },
  heroPeriod: {
    color: colors.white,
    fontSize: 17,
    fontWeight: "900",
    marginTop: 4,
    textTransform: "capitalize",
  },
  heroAmount: {
    color: colors.white,
    fontSize: 31,
    fontWeight: "900",
    letterSpacing: -1,
    marginTop: 24,
    fontVariant: ["tabular-nums"],
  },
  heroCaption: { color: "rgba(255,255,255,0.63)", fontSize: 12, marginTop: 3 },
  heroActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginTop: 20,
  },
  heroButton: {
    minHeight: 43,
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    borderRadius: radii.small,
    backgroundColor: colors.lime,
    paddingHorizontal: 14,
  },
  heroButtonText: { color: colors.brandInk, fontSize: 12, fontWeight: "900" },
  heroLink: {
    flex: 1,
    minHeight: 43,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: 6,
  },
  heroLinkText: { color: colors.white, fontSize: 12, fontWeight: "800" },
  metrics: { flexDirection: "row", gap: 8 },
  metric: {
    flex: 1,
    minHeight: 83,
    justifyContent: "space-between",
    borderRadius: radii.medium,
    padding: 12,
  },
  metricLabel: { color: colors.muted, fontSize: 10, fontWeight: "700" },
  metricValue: {
    fontSize: 20,
    fontWeight: "900",
    fontVariant: ["tabular-nums"],
  },
  quickGrid: { flexDirection: "row", gap: 10 },
  quickCard: {
    flex: 1,
    minHeight: 145,
    borderRadius: radii.medium,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 15,
  },
  quickIcon: {
    width: 42,
    height: 42,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  quickTitle: {
    color: colors.ink,
    fontSize: 14,
    fontWeight: "900",
    marginTop: 14,
  },
  quickCopy: {
    color: colors.muted,
    fontSize: 10,
    lineHeight: 15,
    marginTop: 4,
  },
  runCard: {
    minHeight: 74,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderRadius: radii.medium,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 13,
  },
  runIcon: {
    width: 42,
    height: 42,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.mintSoft,
  },
  runCopy: { flex: 1 },
  runTitle: {
    color: colors.ink,
    fontSize: 14,
    fontWeight: "900",
    textTransform: "capitalize",
  },
  runMeta: { color: colors.muted, fontSize: 10, marginTop: 3 },
  employeeCard: {
    minHeight: 86,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderRadius: radii.medium,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 14,
  },
  avatar: {
    width: 50,
    height: 50,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.mint,
  },
  avatarInactive: { backgroundColor: colors.cardMuted },
  avatarText: { color: colors.brandDeep, fontSize: 14, fontWeight: "900" },
  employeeCopy: { flex: 1, minWidth: 0 },
  employeeTitleRow: { flexDirection: "row", alignItems: "center", gap: 7 },
  employeeName: {
    flexShrink: 1,
    color: colors.ink,
    fontSize: 14,
    fontWeight: "900",
  },
  employeeRole: { color: colors.muted, fontSize: 10, marginTop: 3 },
  employeeRate: {
    color: colors.brand,
    fontSize: 12,
    fontWeight: "900",
    marginTop: 5,
  },
  hint: {
    color: colors.mutedLight,
    fontSize: 10,
    textAlign: "center",
    marginTop: -5,
  },
  dateNavigator: {
    minHeight: 76,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    borderRadius: radii.medium,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 12,
  },
  dateButton: {
    width: 42,
    height: 42,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.cardMuted,
  },
  dateCopy: { flex: 1, alignItems: "center" },
  dateLabel: {
    color: colors.ink,
    fontSize: 14,
    fontWeight: "900",
    textTransform: "capitalize",
    textAlign: "center",
  },
  datePeriod: {
    color: colors.muted,
    fontSize: 10,
    marginTop: 3,
    textTransform: "capitalize",
  },
  attendanceCard: { gap: 13 },
  attendanceHead: { flexDirection: "row", alignItems: "center", gap: 10 },
  miniAvatar: {
    width: 38,
    height: 38,
    borderRadius: 13,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.mintSoft,
  },
  miniAvatarText: { color: colors.brandDeep, fontSize: 11, fontWeight: "900" },
  attendanceNameWrap: { flex: 1 },
  attendanceOptions: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  attendanceOption: {
    minHeight: 36,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 10,
  },
  attendanceOptionText: {
    color: colors.muted,
    fontSize: 10,
    fontWeight: "800",
  },
  payrollCard: {
    gap: 15,
    borderRadius: radii.medium,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 16,
  },
  payrollTop: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 12,
  },
  payrollPeriod: {
    color: colors.ink,
    fontSize: 16,
    fontWeight: "900",
    textTransform: "capitalize",
  },
  payrollMeta: { color: colors.muted, fontSize: 10, marginTop: 4 },
  payrollAmountRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
    gap: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line,
    paddingTop: 14,
  },
  payrollLabel: { color: colors.muted, fontSize: 11, fontWeight: "700" },
  payrollAmount: {
    color: colors.brand,
    fontSize: 19,
    fontWeight: "900",
    fontVariant: ["tabular-nums"],
  },
  payrollAccount: { color: colors.mutedLight, fontSize: 10 },
  modalShade: {
    flex: 1,
    justifyContent: "flex-end",
    backgroundColor: "rgba(2,6,23,0.58)",
  },
  modalShadeCenter: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(2,6,23,0.58)",
    padding: 20,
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
    marginBottom: 18,
  },
  modalEyebrow: {
    color: colors.brand,
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 1.2,
  },
  modalTitle: {
    color: colors.ink,
    fontSize: 23,
    fontWeight: "900",
    letterSpacing: -0.6,
    marginTop: 3,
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
    fontWeight: "800",
    marginTop: 11,
    marginBottom: 7,
  },
  input: {
    minHeight: 50,
    borderRadius: radii.small,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.card,
    color: colors.ink,
    paddingHorizontal: 13,
    fontSize: 14,
  },
  rateTypes: { flexDirection: "row", gap: 6 },
  rateType: {
    flex: 1,
    minHeight: 43,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.small,
    borderWidth: 1,
    borderColor: colors.line,
  },
  rateTypeActive: {
    borderColor: colors.brand,
    backgroundColor: colors.mintSoft,
  },
  rateTypeText: { color: colors.muted, fontSize: 11, fontWeight: "800" },
  rateTypeTextActive: { color: colors.brandDark },
  modalActions: { gap: 9, marginTop: 22, paddingBottom: 12 },
  draftCard: {
    width: "100%",
    maxWidth: 390,
    alignItems: "center",
    borderRadius: 22,
    backgroundColor: colors.card,
    padding: 22,
  },
  draftIcon: {
    width: 54,
    height: 54,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.mintSoft,
    marginBottom: 14,
  },
  draftTitle: {
    color: colors.ink,
    fontSize: 22,
    fontWeight: "900",
    marginTop: 4,
  },
  draftCopy: {
    color: colors.muted,
    fontSize: 12,
    lineHeight: 18,
    textAlign: "center",
    marginTop: 7,
  },
  periodPicker: {
    width: "100%",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginVertical: 20,
  },
  periodValue: {
    flex: 1,
    color: colors.ink,
    fontSize: 15,
    fontWeight: "900",
    textAlign: "center",
    textTransform: "capitalize",
  },
  pressed: { opacity: 0.78, transform: [{ scale: 0.988 }] },
});
