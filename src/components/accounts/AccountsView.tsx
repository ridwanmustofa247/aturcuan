"use client";

import { useState, useEffect, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useSession } from "next-auth/react";
import {
  Plus,
  Edit2,
  Trash2,
  X,
  ArrowRightLeft,
  Wallet,
  Building2,
  Smartphone,
  Lightbulb,
  PieChart,
  FolderOpen,
  Copy,
  Check,
  Calculator,
  ChevronDown,
  LockKeyhole,
} from "lucide-react";
import { formatCurrency, formatDate, getAccountTypeLabel } from "@/lib/utils";
import CurrencyInput from "@/components/CurrencyInput";
import DashboardHeaderActions from "@/components/DashboardHeaderActions";
import SortableList from "@/components/SortableList";
import { useGuardedFetch } from "@/components/TwoFactorSensitiveProvider";
import {
  fetchJson,
  financeQueryKeys,
  invalidateFinanceQueries,
} from "@/lib/web-query";

interface Account {
  id: string;
  name: string;
  type: string;
  color: string;
  initialBalance: number;
  balance: number;
  accountGroupId?: string | null;
  group?: {
    id: string;
    name: string;
    color: string | null;
    sortOrder: number;
  } | null;
  lockedByPlanLimit?: boolean;
}

interface AccountGroupRow {
  id: string;
  name: string;
  color: string | null;
  sortOrder: number;
  accountIds: string[];
  totalBalance: number;
  accounts: { id: string; name: string; balance: number }[];
}

interface Transfer {
  id: string;
  date: string;
  amount: number;
  adminFee: number;
  description: string;
  fromAccount: { id: string; name: string; color: string };
  toAccount: { id: string; name: string; color: string };
  fromAllocationCategory?: {
    id: string;
    name: string;
    color: string | null;
  } | null;
  purpose?: string | null;
  recommendationAmount?: number | null;
}

interface AllocationRow {
  id: string;
  name: string;
  percentage: number;
  pocketBalance: number;
  monthIn?: number;
  monthOut?: number;
  color: string | null;
  accountId: string | null;
  accountName: string | null;
  accountBalance: number | null;
  difference: number | null;
}

interface AccountAllocationSummary {
  accountId: string;
  accountName: string;
  accountColor: string | null;
  balance: number;
  pocketTotal: number;
  difference: number;
  linkedAllocations: { name: string; amount: number; color: string | null }[];
}

interface TransferRecommendation {
  id: string;
  fromAccountId: string;
  fromAccountName: string;
  fromAccountColor: string | null;
  toAccountId: string;
  toAccountName: string;
  toAccountColor: string | null;
  amount: number;
  reason: string;
  status: "PENDING";
  calculation: {
    trackedIncomeTotal: number;
    from: RecommendationAccountCalculation & {
      availableBalance: number;
      surplus: number;
    };
    to: RecommendationAccountCalculation & {
      deficit: number;
    };
    suggestedAmount: number;
  };
}

interface PocketAdvanceRecommendation {
  id: string;
  borrowerPocketId: string;
  borrowerPocketName: string;
  fromAccountId: string;
  fromAccountName: string;
  amount: number;
  safeBalance: number;
  currentBalance: number;
  reason: string;
  allocations: { lenderAccountName: string; amount: number }[];
}

interface RecommendationAccountCalculation {
  accountId: string;
  accountName: string;
  targetAmount: number;
  incomeReceived: number;
  allocationTransferIn: number;
  allocationTransferOut: number;
  actualAmount: number;
  difference: number;
  targetBreakdown: { pocketName: string; amount: number }[];
}

interface AllocationInsights {
  period: string;
  totalIncome: number;
  totalPocketBalance: number;
  allocations: AllocationRow[];
  accountSummaries: AccountAllocationSummary[];
  recommendations: TransferRecommendation[];
  pocketAdvanceRecommendations: PocketAdvanceRecommendation[];
}

function AccountTypeIcon({ type }: { type: string }) {
  if (type === "BANK") return <Building2 size={20} />;
  if (type === "EWALLET") return <Smartphone size={20} />;
  return <Wallet size={20} />;
}

type AccountsViewProps = {
  autoOpenTransfer?: boolean;
  onAutoOpenTransferHandled?: () => void;
};

export default function AccountsView({
  autoOpenTransfer = false,
  onAutoOpenTransferHandled,
}: AccountsViewProps) {
  const guardedFetch = useGuardedFetch();
  const { data: session, status } = useSession();
  const queryClient = useQueryClient();
  const companyId =
    (session?.user as { companyId?: string } | undefined)?.companyId || "";
  const autoOpenTransferHandledRef = useRef(false);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [groups, setGroups] = useState<AccountGroupRow[]>([]);
  const [transfers, setTransfers] = useState<Transfer[]>([]);
  const [insights, setInsights] = useState<AllocationInsights | null>(null);
  const [isAccModalOpen, setIsAccModalOpen] = useState(false);
  const [isGroupModalOpen, setIsGroupModalOpen] = useState(false);
  const [isTransferModalOpen, setIsTransferModalOpen] = useState(false);
  const [isReorderMode, setIsReorderMode] = useState(false);

  const [accForm, setAccForm] = useState({
    id: "",
    name: "",
    type: "CASH",
    initialBalance: "0",
    color: "#10b981",
  });

  const [groupForm, setGroupForm] = useState({
    id: "",
    name: "",
    color: "#3b82f6",
    accountIds: [] as string[],
  });

  const [transferForm, setTransferForm] = useState({
    date: new Date().toISOString().split("T")[0],
    fromAccountId: "",
    fromAllocationCategoryId: "",
    toAccountId: "",
    amount: "",
    adminFee: "",
    description: "",
    recommendationId: "",
  });
  const [copiedRecKey, setCopiedRecKey] = useState<string | null>(null);
  const [repayingRecommendationId, setRepayingRecommendationId] = useState<
    string | null
  >(null);
  const [expandedRecommendations, setExpandedRecommendations] = useState<
    Set<string>
  >(new Set());

  useEffect(() => {
    if (!autoOpenTransfer || autoOpenTransferHandledRef.current) return;
    autoOpenTransferHandledRef.current = true;
    // URL-driven quick action: open the existing transfer flow once.
    setIsTransferModalOpen(true);
    onAutoOpenTransferHandled?.();
  }, [autoOpenTransfer, onAutoOpenTransferHandled]);

  async function copyRecommendationAmount(amount: number, key: string) {
    const plain = String(Math.round(amount));
    try {
      await navigator.clipboard.writeText(plain);
      setCopiedRecKey(key);
      window.setTimeout(() => {
        setCopiedRecKey((current) => (current === key ? null : current));
      }, 2000);
    } catch {
      // Fallback for older browsers / denied permission
      const input = document.createElement("input");
      input.value = plain;
      document.body.appendChild(input);
      input.select();
      document.execCommand("copy");
      document.body.removeChild(input);
      setCopiedRecKey(key);
      window.setTimeout(() => {
        setCopiedRecKey((current) => (current === key ? null : current));
      }, 2000);
    }
  }

  const accountsQuery = useQuery({
    queryKey: financeQueryKeys.accounts(companyId, true),
    enabled: status === "authenticated" && !!companyId,
    queryFn: async () => {
      const [payload, transferRows, groupRows] = await Promise.all([
        fetchJson<
          | Account[]
          | { accounts: Account[]; insights?: AllocationInsights | null }
        >("/api/accounts?insights=1"),
        fetchJson<Transfer[]>("/api/transfers"),
        fetchJson<AccountGroupRow[]>("/api/account-groups"),
      ]);
      return {
        accounts: Array.isArray(payload) ? payload : payload.accounts,
        insights: Array.isArray(payload) ? null : payload.insights || null,
        transfers: transferRows,
        groups: groupRows,
      };
    },
    refetchInterval: 30_000,
  });

  useEffect(() => {
    if (!accountsQuery.data) return;
    // Local state is retained for drag-and-drop previews and edit forms.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setAccounts(accountsQuery.data.accounts);
    setInsights(accountsQuery.data.insights);
    setTransfers(accountsQuery.data.transfers);
    setGroups(accountsQuery.data.groups);
  }, [accountsQuery.data]);

  const fetchData = () => invalidateFinanceQueries(queryClient);

  const totalBalance = accounts.reduce((sum, a) => sum + a.balance, 0);
  const summaryByAccountId = new Map(
    (insights?.accountSummaries || []).map((s) => [s.accountId, s]),
  );
  const pocketsForAccount = (accountId: string) =>
    (insights?.allocations || []).filter(
      (pocket) => pocket.accountId === accountId,
    );
  const transferSourcePockets = pocketsForAccount(transferForm.fromAccountId);
  const selectedTransferSourcePocket = transferSourcePockets.find(
    (pocket) => pocket.id === transferForm.fromAllocationCategoryId,
  );
  const transferAmount = Number(transferForm.amount) || 0;
  const transferAdminFee = Number(transferForm.adminFee) || 0;
  const transferTotalDebit = transferAmount + transferAdminFee;

  const ungroupedAccounts = accounts.filter((a) => !a.accountGroupId);
  const groupsWithBalances = groups.map((g) => {
    const members = accounts.filter((a) => a.accountGroupId === g.id);
    return {
      ...g,
      members,
      totalBalance: members.reduce((s, a) => s + a.balance, 0),
    };
  });

  const openTransfer = (prefills?: {
    fromAccountId?: string;
    toAccountId?: string;
    amount?: number;
    description?: string;
    recommendationId?: string;
  }) => {
    const fromAccountId = prefills?.fromAccountId || "";
    const sourcePockets = pocketsForAccount(fromAccountId);
    setTransferForm({
      date: new Date().toISOString().split("T")[0],
      fromAccountId,
      fromAllocationCategoryId:
        sourcePockets.length === 1 ? sourcePockets[0].id : "",
      toAccountId: prefills?.toAccountId || "",
      amount:
        prefills?.amount != null ? String(Math.round(prefills.amount)) : "",
      adminFee: "",
      description: prefills?.description || "",
      recommendationId: prefills?.recommendationId || "",
    });
    setIsTransferModalOpen(true);
  };

  const openGroupModal = (group?: AccountGroupRow) => {
    if (group) {
      setGroupForm({
        id: group.id,
        name: group.name,
        color: group.color || "#3b82f6",
        accountIds: group.accountIds?.length
          ? [...group.accountIds]
          : accounts
              .filter((a) => a.accountGroupId === group.id)
              .map((a) => a.id),
      });
    } else {
      setGroupForm({ id: "", name: "", color: "#3b82f6", accountIds: [] });
    }
    setIsGroupModalOpen(true);
  };

  const toggleGroupAccount = (accountId: string) => {
    setGroupForm((prev) => {
      const has = prev.accountIds.includes(accountId);
      return {
        ...prev,
        accountIds: has
          ? prev.accountIds.filter((id) => id !== accountId)
          : [...prev.accountIds, accountId],
      };
    });
  };

  const handleSaveGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (groupForm.accountIds.length < 1) {
      alert("Pilih minimal satu rekening");
      return;
    }
    try {
      const isEdit = !!groupForm.id;
      const res = await fetch(
        isEdit ? `/api/account-groups/${groupForm.id}` : "/api/account-groups",
        {
          method: isEdit ? "PUT" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: groupForm.name,
            color: groupForm.color,
            accountIds: groupForm.accountIds,
          }),
        },
      );
      if (res.ok) {
        setIsGroupModalOpen(false);
        fetchData();
      } else {
        const data = await res.json();
        alert(data.error || "Gagal menyimpan grup");
      }
    } catch (error) {
      console.error("Error saving group:", error);
    }
  };

  const handleDeleteGroup = async (id: string) => {
    if (!confirm("Hapus grup ini? Rekening tetap ada (tanpa grup).")) return;
    try {
      const res = await guardedFetch(`/api/account-groups/${id}`, {
        method: "DELETE",
      });
      if (res.ok) fetchData();
      else {
        const data = await res.json();
        alert(data.error || "Gagal menghapus grup");
      }
    } catch (error) {
      console.error("Error deleting group:", error);
    }
  };

  const handleSaveAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const isEdit = !!accForm.id;
      const url = isEdit ? `/api/accounts/${accForm.id}` : "/api/accounts";
      const method = isEdit ? "PUT" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(accForm),
      });

      if (res.ok) {
        setIsAccModalOpen(false);
        setAccForm({
          id: "",
          name: "",
          type: "CASH",
          initialBalance: "0",
          color: "#10b981",
        });
        fetchData();
      } else {
        const data = await res.json();
        alert(data.error || "Gagal menyimpan rekening");
      }
    } catch (error) {
      console.error("Error saving account:", error);
    }
  };

  const handleDeleteAccount = async (id: string) => {
    if (!confirm("Hapus rekening ini?")) return;
    try {
      const res = await guardedFetch(`/api/accounts/${id}`, {
        method: "DELETE",
      });
      if (res.ok) {
        fetchData();
      } else {
        const data = await res.json();
        alert(data.error || "Gagal menghapus rekening");
      }
    } catch (error) {
      console.error("Error deleting account:", error);
    }
  };

  const handleTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      transferSourcePockets.length > 1 &&
      !transferForm.fromAllocationCategoryId
    ) {
      alert("Pilih kantong sumber dana");
      return;
    }

    const fromAcc = accounts.find((a) => a.id === transferForm.fromAccountId);
    const amount = parseFloat(transferForm.amount);
    const adminFee = parseFloat(transferForm.adminFee || "0");
    if (
      fromAcc &&
      Number.isFinite(amount) &&
      Number.isFinite(adminFee) &&
      Math.round(amount + adminFee) > Math.round(fromAcc.balance)
    ) {
      alert(
        `Total transfer dan biaya admin melebihi saldo ${fromAcc.name} (${formatCurrency(fromAcc.balance)})`,
      );
      return;
    }
    try {
      const res = await fetch("/api/transfers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(transferForm),
      });

      if (res.ok) {
        setIsTransferModalOpen(false);
        setTransferForm({
          date: new Date().toISOString().split("T")[0],
          fromAccountId: "",
          fromAllocationCategoryId: "",
          toAccountId: "",
          amount: "",
          adminFee: "",
          description: "",
          recommendationId: "",
        });
        fetchData();
      } else {
        const data = await res.json();
        alert(data.error || "Gagal melakukan transfer");
        if (data.code?.startsWith("ALLOCATION_RECOMMENDATION_")) {
          setIsTransferModalOpen(false);
          fetchData();
        }
      }
    } catch (error) {
      console.error("Error transferring:", error);
    }
  };

  const handlePocketAdvanceRecommendation = async (
    recommendation: PocketAdvanceRecommendation,
  ) => {
    if (
      !confirm(
        `Konfirmasi pengembalian ${formatCurrency(recommendation.amount)} dari ${recommendation.borrowerPocketName}?`,
      )
    ) {
      return;
    }
    setRepayingRecommendationId(recommendation.id);
    try {
      const response = await fetch("/api/pocket-advance-repayments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          borrowerPocketId: recommendation.borrowerPocketId,
          amount: recommendation.amount,
          date: new Date().toISOString().split("T")[0],
          note: "Dikonfirmasi dari Saran Transfer",
          requestKey: recommendation.id.slice(0, 191),
        }),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(
          payload?.error || "Gagal mencatat pengembalian talangan",
        );
      }
      await fetchData();
    } catch (error) {
      alert(
        error instanceof Error
          ? error.message
          : "Gagal mencatat pengembalian talangan",
      );
    } finally {
      setRepayingRecommendationId(null);
    }
  };

  const handleDeleteTransfer = async (id: string) => {
    if (
      !confirm("Hapus transfer ini? Saldo dan biaya admin terkait akan disesuaikan.")
    )
      return;
    try {
      const res = await guardedFetch(`/api/transfers/${id}`, {
        method: "DELETE",
      });
      if (res.ok) fetchData();
    } catch (error) {
      console.error("Error deleting transfer:", error);
    }
  };

  const handleReorderAccounts = async (next: Account[]) => {
    setAccounts(next);
    try {
      await fetch("/api/accounts/reorder", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: next.map((a) => a.id) }),
      });
      await fetchData();
    } catch (error) {
      console.error("Error reordering accounts:", error);
      fetchData();
    }
  };

  if (accountsQuery.isPending) {
    return (
      <div style={{ padding: "40px", textAlign: "center" }}>Memuat data...</div>
    );
  }

  if (accountsQuery.isError) {
    return (
      <div style={{ padding: "40px", textAlign: "center" }}>
        Gagal memuat data rekening.{" "}
        <button
          className="btn btn-secondary"
          onClick={() => accountsQuery.refetch()}
        >
          Coba lagi
        </button>
      </div>
    );
  }

  const renderAccountCard = (acc: Account, nested = false) => {
    const summary = summaryByAccountId.get(acc.id);
    return (
      <div
        key={acc.id}
        className={nested ? undefined : "glass-card"}
        style={{
          padding: nested ? "9px 11px" : "12px 14px",
          background: nested ? "var(--bg-secondary)" : undefined,
          borderRadius: nested ? "10px" : undefined,
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-start",
          }}
        >
          <div
            style={{
              display: "flex",
              gap: "9px",
              alignItems: "center",
              minWidth: 0,
            }}
          >
            <div
              style={{
                width: nested ? "28px" : "32px",
                height: nested ? "28px" : "32px",
                borderRadius: "10px",
                background: `${acc.color}20`,
                color: acc.color,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              <AccountTypeIcon type={acc.type} />
            </div>
            <div style={{ minWidth: 0 }}>
              <div
                style={{
                  fontWeight: 600,
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  flexWrap: "wrap",
                }}
              >
                {acc.name}
                {acc.lockedByPlanLimit && (
                  <span
                    style={{
                      fontSize: "0.65rem",
                      fontWeight: 700,
                      letterSpacing: "0.02em",
                      textTransform: "uppercase",
                      padding: "2px 6px",
                      borderRadius: 4,
                      background: "var(--amber-bg)",
                      color: "var(--amber)",
                      border:
                        "1px solid color-mix(in srgb, var(--amber) 35%, var(--border))",
                    }}
                  >
                    Terkunci — limit plan
                  </span>
                )}
              </div>
              <div
                style={{ fontSize: "0.75rem", color: "var(--text-secondary)" }}
              >
                {getAccountTypeLabel(acc.type)}
                {acc.lockedByPlanLimit
                  ? " · Upgrade atau hapus rekening lain agar bisa dipakai lagi"
                  : ""}
              </div>
            </div>
          </div>
          <div style={{ display: "flex", gap: "4px", flexShrink: 0 }}>
            <button
              className="btn-ghost"
              disabled={!!acc.lockedByPlanLimit}
              title={
                acc.lockedByPlanLimit
                  ? "Rekening terkunci karena melebihi limit plan"
                  : "Edit rekening"
              }
              onClick={() => {
                if (acc.lockedByPlanLimit) return;
                setAccForm({
                  id: acc.id,
                  name: acc.name,
                  type: acc.type,
                  initialBalance: acc.initialBalance.toString(),
                  color: acc.color || "#10b981",
                });
                setIsAccModalOpen(true);
              }}
            >
              <Edit2 size={16} />
            </button>
            <button
              className="btn-ghost"
              style={{ color: "var(--rose)" }}
              onClick={() => handleDeleteAccount(acc.id)}
            >
              <Trash2 size={16} />
            </button>
          </div>
        </div>
        <div
          className="currency"
          style={{
            fontSize: nested ? "1rem" : "1.1rem",
            fontWeight: 700,
            marginTop: "8px",
            color: acc.balance >= 0 ? "var(--emerald)" : "var(--rose)",
          }}
        >
          {formatCurrency(acc.balance)}
        </div>
        {summary && (
          <div
            className="account-card-meta"
            style={{
              marginTop: "6px",
              fontSize: "0.72rem",
              color: "var(--text-secondary)",
            }}
          >
            <span>Kantong tertaut: {formatCurrency(summary.pocketTotal)}</span>
            {summary.linkedAllocations.length > 0 && (
              <div style={{ marginTop: "4px", color: "var(--text-muted)" }}>
                {summary.linkedAllocations.map((a) => a.name).join(", ")}
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="accounts-view">
      {accounts.some((a) => a.lockedByPlanLimit) && (
        <div className="alert alert-warning" style={{ marginBottom: 16 }}>
          Beberapa rekening terkunci karena melebihi limit plan. Rekening tertua
          tetap aktif; upgrade atau hapus rekening lain agar yang terkunci bisa
          dipakai lagi.
        </div>
      )}
      <section className="accounts-overview">
        <div className="accounts-overview-summary">
          <div className="accounts-overview-icon">
            <Wallet size={22} aria-hidden />
          </div>
          <div>
            <div className="accounts-overview-label">
              Total saldo semua rekening
            </div>
            <div className="accounts-overview-value currency">
              {formatCurrency(totalBalance)}
            </div>
            <div className="accounts-overview-meta">
              {accounts.length} rekening · {groups.length} grup
            </div>
          </div>
        </div>
        <div className="accounts-actions">
          <DashboardHeaderActions>
            <button
              className="btn btn-primary"
              data-tour="accounts-transfer"
              onClick={() => openTransfer()}
              disabled={accounts.length < 2}
            >
              <ArrowRightLeft size={18} />{" "}
              <span
                className="dashboard-header-action-label"
                data-mobile-label="Transfer"
              >
                Transfer
              </span>
            </button>
          </DashboardHeaderActions>
          <button
            className="btn btn-secondary"
            data-tour="accounts-add"
            onClick={() => {
              setAccForm({
                id: "",
                name: "",
                type: "CASH",
                initialBalance: "0",
                color: "#10b981",
              });
              setIsAccModalOpen(true);
            }}
          >
            <Plus size={18} /> Tambah Rekening
          </button>
          <button
            className="btn btn-secondary"
            onClick={() => openGroupModal()}
            disabled={accounts.length < 1}
          >
            <FolderOpen size={18} /> Buat Grup
          </button>
        </div>
      </section>

      {insights &&
        (insights.recommendations.length > 0 ||
          insights.pocketAdvanceRecommendations.length > 0) && (
          <div
            className="glass-card"
            style={{
              marginBottom: "24px",
              padding: "20px 24px",
              borderLeft: "3px solid var(--amber, #f59e0b)",
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "10px",
                marginBottom: "16px",
              }}
            >
              <Lightbulb size={20} style={{ color: "var(--amber, #f59e0b)" }} />
              <h3 style={{ margin: 0, fontSize: "1.05rem" }}>
                Rekomendasi Perpindahan Dana
              </h3>
            </div>
            <p
              style={{
                margin: "0 0 16px",
                fontSize: "0.875rem",
                color: "var(--text-secondary)",
              }}
            >
              Saran ini mencakup penyesuaian alokasi income dan pengembalian
              talangan yang aman.
            </p>
            <div style={{ display: "grid", gap: "12px" }}>
              {insights.pocketAdvanceRecommendations.map((rec) => {
                const lenderAccounts = Array.from(
                  new Set(
                    rec.allocations.map(
                      (allocation) => allocation.lenderAccountName,
                    ),
                  ),
                ).join(", ");
                const fromColor =
                  accounts.find((account) => account.id === rec.fromAccountId)
                    ?.color || "#64748b";
                return (
                  <div className="allocation-recommendation-card" key={rec.id}>
                    <div className="allocation-recommendation-main">
                      <div className="allocation-recommendation-route">
                        <span
                          className="badge"
                          style={{
                            background: `${fromColor}20`,
                            color: fromColor,
                          }}
                        >
                          {rec.fromAccountName}
                        </span>
                        <ArrowRightLeft
                          size={14}
                          style={{ color: "var(--text-secondary)" }}
                        />
                        <span className="badge">{lenderAccounts}</span>
                        <strong className="currency">
                          {formatCurrency(rec.amount)}
                        </strong>
                        <span className="allocation-status allocation-status--partial">
                          Tertunda
                        </span>
                      </div>
                      <div className="allocation-recommendation-reason">
                        {rec.reason}. Saldo aman tetap{" "}
                        {formatCurrency(rec.safeBalance)}.
                      </div>
                    </div>
                    <button
                      className="btn btn-secondary btn-sm allocation-recommendation-transfer"
                      type="button"
                      disabled={repayingRecommendationId === rec.id}
                      onClick={() =>
                        void handlePocketAdvanceRecommendation(rec)
                      }
                    >
                      {repayingRecommendationId === rec.id
                        ? "Memproses..."
                        : "Kembalikan"}
                    </button>
                  </div>
                );
              })}

              {insights.recommendations.map((rec) => {
                const recKey = rec.id;
                const copied = copiedRecKey === recKey;
                const isExpanded = expandedRecommendations.has(rec.id);
                return (
                  <div className="allocation-recommendation-card" key={recKey}>
                    <div className="allocation-recommendation-main">
                      <div className="allocation-recommendation-route">
                        <span
                          className="badge"
                          style={{
                            background: `${rec.fromAccountColor || "#64748b"}20`,
                            color: rec.fromAccountColor || "#64748b",
                          }}
                        >
                          {rec.fromAccountName}
                        </span>
                        <ArrowRightLeft
                          size={14}
                          style={{ color: "var(--text-secondary)" }}
                        />
                        <span
                          className="badge"
                          style={{
                            background: `${rec.toAccountColor || "#64748b"}20`,
                            color: rec.toAccountColor || "#64748b",
                          }}
                        >
                          {rec.toAccountName}
                        </span>
                        <button
                          type="button"
                          className="btn-ghost allocation-recommendation-amount"
                          onClick={() =>
                            void copyRecommendationAmount(rec.amount, recKey)
                          }
                          title={
                            copied
                              ? "Nominal disalin"
                              : "Salin nominal (angka murni)"
                          }
                          aria-label={
                            copied
                              ? "Nominal sudah disalin"
                              : `Salin nominal ${formatCurrency(rec.amount)}`
                          }
                        >
                          <span className="currency">
                            {formatCurrency(rec.amount)}
                          </span>
                          {copied ? <Check size={14} /> : <Copy size={14} />}
                        </button>
                        <span className="allocation-status allocation-status--partial">
                          Tertunda
                        </span>
                      </div>
                      <div className="allocation-recommendation-reason">
                        {rec.reason}
                        {copied ? " · Nominal disalin" : ""}
                      </div>
                      <button
                        type="button"
                        className="allocation-calculation-toggle"
                        onClick={() =>
                          setExpandedRecommendations((current) => {
                            const next = new Set(current);
                            if (next.has(rec.id)) next.delete(rec.id);
                            else next.add(rec.id);
                            return next;
                          })
                        }
                        aria-expanded={isExpanded}
                      >
                        <Calculator size={15} />
                        {isExpanded ? "Tutup perhitungan" : "Lihat perhitungan"}
                        <ChevronDown
                          size={15}
                          className={isExpanded ? "is-open" : ""}
                        />
                      </button>
                    </div>
                    <button
                      className="btn btn-secondary btn-sm allocation-recommendation-transfer"
                      onClick={() =>
                        openTransfer({
                          fromAccountId: rec.fromAccountId,
                          toAccountId: rec.toAccountId,
                          amount: rec.amount,
                          description: `Sesuai alokasi: ${rec.fromAccountName} → ${rec.toAccountName}`,
                          recommendationId: rec.id,
                        })
                      }
                    >
                      Transfer
                    </button>

                    {isExpanded ? (
                      <div className="allocation-calculation-panel">
                        <div className="allocation-calculation-summary">
                          <span>Total income yang masih dilacak</span>
                          <strong className="currency">
                            {formatCurrency(rec.calculation.trackedIncomeTotal)}
                          </strong>
                        </div>
                        <div className="allocation-calculation-accounts">
                          {[rec.calculation.from, rec.calculation.to].map(
                            (account) => (
                              <div key={account.accountId}>
                                <strong>{account.accountName}</strong>
                                <dl>
                                  <div>
                                    <dt>Target</dt>
                                    <dd className="currency">
                                      {formatCurrency(account.targetAmount)}
                                    </dd>
                                  </div>
                                  <div>
                                    <dt>Income masuk</dt>
                                    <dd className="currency">
                                      {formatCurrency(account.incomeReceived)}
                                    </dd>
                                  </div>
                                  <div>
                                    <dt>Transfer alokasi bersih</dt>
                                    <dd className="currency">
                                      {formatCurrency(
                                        account.allocationTransferIn -
                                          account.allocationTransferOut,
                                      )}
                                    </dd>
                                  </div>
                                  <div>
                                    <dt>Posisi sekarang</dt>
                                    <dd className="currency">
                                      {formatCurrency(account.actualAmount)}
                                    </dd>
                                  </div>
                                </dl>
                              </div>
                            ),
                          )}
                        </div>
                        <div className="allocation-calculation-formula">
                          Saran = nilai terkecil dari kelebihan{" "}
                          {rec.fromAccountName} (
                          {formatCurrency(rec.calculation.from.surplus)}),
                          kekurangan {rec.toAccountName} (
                          {formatCurrency(rec.calculation.to.deficit)}), dan
                          saldo yang tersedia (
                          {formatCurrency(
                            rec.calculation.from.availableBalance,
                          )}
                          ){" = "}
                          <strong className="currency">
                            {formatCurrency(rec.amount)}
                          </strong>
                        </div>
                        {rec.calculation.to.targetBreakdown.length ? (
                          <div className="allocation-calculation-breakdown">
                            <span>
                              Target {rec.toAccountName} berasal dari:
                            </span>
                            {rec.calculation.to.targetBreakdown.map(
                              (target) => (
                                <div key={target.pocketName}>
                                  <span>{target.pocketName}</span>
                                  <strong className="currency">
                                    {formatCurrency(target.amount)}
                                  </strong>
                                </div>
                              ),
                            )}
                          </div>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </div>
        )}

      <div className="two-col-grid two-col-grid--accounts accounts-content-grid">
        <section className="accounts-list-panel" data-tour="accounts-list">
          <div className="accounts-section-header">
            <div>
              <span className="accounts-section-eyebrow">Sumber dana</span>
              <h2>Daftar Rekening</h2>
            </div>
            <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
              <button
                type="button"
                className={`btn btn-sm ${isReorderMode ? "btn-primary" : "btn-secondary"}`}
                onClick={() => setIsReorderMode((v) => !v)}
              >
                {isReorderMode ? "Selesai" : "Edit Posisi"}
              </button>
            </div>
          </div>
          {isReorderMode && (
            <p
              style={{
                margin: "0 0 12px",
                fontSize: "0.8125rem",
                color: "var(--text-secondary)",
              }}
            >
              Tarik ikon ⠿ di kiri kartu untuk mengubah urutan, lalu klik
              Selesai.
            </p>
          )}
          {isReorderMode ? (
            <SortableList
              items={accounts}
              onReorder={handleReorderAccounts}
              disabled={!isReorderMode}
              style={{ display: "grid", gap: "8px" }}
              renderItem={(acc) => renderAccountCard(acc)}
            />
          ) : (
            <div style={{ display: "grid", gap: "8px" }}>
              {groupsWithBalances.map((g) => (
                <div
                  key={g.id}
                  className="glass-card"
                  style={{
                    padding: "12px 14px",
                    borderLeft: `3px solid ${g.color || "#3b82f6"}`,
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "flex-start",
                      gap: "12px",
                      marginBottom: "8px",
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: "8px",
                        }}
                      >
                        <FolderOpen
                          size={16}
                          style={{ color: g.color || "#3b82f6", flexShrink: 0 }}
                        />
                        <span style={{ fontWeight: 700 }}>{g.name}</span>
                        <span
                          style={{
                            fontSize: "0.75rem",
                            color: "var(--text-secondary)",
                          }}
                        >
                          {g.members.length} rekening
                        </span>
                      </div>
                      <div
                        className="currency"
                        style={{
                          fontSize: "1.35rem",
                          fontWeight: 700,
                          marginTop: "6px",
                          color:
                            g.totalBalance >= 0 ? "var(--blue)" : "var(--rose)",
                        }}
                      >
                        {formatCurrency(g.totalBalance)}
                      </div>
                    </div>
                    <div style={{ display: "flex", gap: "4px", flexShrink: 0 }}>
                      <button
                        className="btn-ghost"
                        onClick={() => openGroupModal(g)}
                        title="Edit grup"
                      >
                        <Edit2 size={16} />
                      </button>
                      <button
                        className="btn-ghost"
                        style={{ color: "var(--rose)" }}
                        onClick={() => handleDeleteGroup(g.id)}
                        title="Hapus grup"
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </div>
                  <div style={{ display: "grid", gap: "8px" }}>
                    {g.members.map((acc) => renderAccountCard(acc, true))}
                    {g.members.length === 0 && (
                      <p
                        style={{
                          margin: 0,
                          fontSize: "0.8125rem",
                          color: "var(--text-muted)",
                        }}
                      >
                        Belum ada rekening di grup ini.
                      </p>
                    )}
                  </div>
                </div>
              ))}

              {ungroupedAccounts.length > 0 && (
                <div>
                  {groupsWithBalances.length > 0 && (
                    <h4
                      style={{
                        margin: "0 0 10px",
                        fontSize: "0.875rem",
                        color: "var(--text-secondary)",
                        fontWeight: 600,
                      }}
                    >
                      Tanpa grup
                    </h4>
                  )}
                  <div style={{ display: "grid", gap: "8px" }}>
                    {ungroupedAccounts.map((acc) => renderAccountCard(acc))}
                  </div>
                </div>
              )}

              {accounts.length === 0 && (
                <div className="empty-state" style={{ padding: "24px 0" }}>
                  <p>Belum ada rekening.</p>
                </div>
              )}
            </div>
          )}
        </section>

        <aside className="glass-card accounts-allocation-panel">
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: "12px",
              marginBottom: "16px",
              flexWrap: "wrap",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
              <PieChart size={20} style={{ color: "var(--blue)" }} />
              <h2>Kantong vs Rekening</h2>
            </div>
          </div>

          {insights ? (
            <>
              <div className="stat-pair-grid">
                <div
                  style={{
                    padding: "12px 14px",
                    background: "var(--bg-secondary)",
                    borderRadius: "8px",
                  }}
                >
                  <div
                    style={{
                      fontSize: "0.75rem",
                      color: "var(--text-secondary)",
                    }}
                  >
                    Omzet bulan ini
                  </div>
                  <div
                    className="currency"
                    style={{
                      fontWeight: 700,
                      color: "var(--emerald)",
                      marginTop: "4px",
                    }}
                  >
                    {formatCurrency(insights.totalIncome)}
                  </div>
                </div>
                <div
                  style={{
                    padding: "12px 14px",
                    background: "var(--bg-secondary)",
                    borderRadius: "8px",
                  }}
                >
                  <div
                    style={{
                      fontSize: "0.75rem",
                      color: "var(--text-secondary)",
                    }}
                  >
                    Total saldo kantong
                  </div>
                  <div
                    className="currency"
                    style={{
                      fontWeight: 700,
                      color: "var(--blue)",
                      marginTop: "4px",
                    }}
                  >
                    {formatCurrency(insights.totalPocketBalance)}
                  </div>
                </div>
              </div>

              {insights.allocations.length === 0 ? (
                <div className="empty-state" style={{ padding: "24px" }}>
                  <p style={{ margin: 0 }}>
                    Belum ada kantong. Buka tab Kantong Alokasi untuk
                    mengaturnya.
                  </p>
                </div>
              ) : (
                <div style={{ display: "grid", gap: "0" }}>
                  {insights.allocations.map((alloc) => (
                    <div
                      key={alloc.id}
                      className="allocation-row-mobile"
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "flex-start",
                        gap: "12px",
                        padding: "12px 0",
                        borderBottom: "1px solid var(--border)",
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          gap: "10px",
                          minWidth: 0,
                          flex: 1,
                        }}
                      >
                        <div
                          style={{
                            width: "10px",
                            height: "10px",
                            borderRadius: "50%",
                            background: alloc.color || "#64748b",
                            marginTop: "6px",
                            flexShrink: 0,
                          }}
                        />
                        <div>
                          <div>
                            <span style={{ fontWeight: 600 }}>
                              {alloc.name}
                            </span>
                            <span
                              style={{
                                fontSize: "0.75rem",
                                color: "var(--text-secondary)",
                                marginLeft: "6px",
                              }}
                            >
                              ({alloc.percentage || 0}%)
                            </span>
                          </div>
                          {alloc.monthIn != null && (
                            <div
                              style={{
                                fontSize: "0.8125rem",
                                color: "var(--text-secondary)",
                                marginTop: "4px",
                              }}
                            >
                              Masuk {formatCurrency(alloc.monthIn)} · Keluar{" "}
                              {formatCurrency(alloc.monthOut || 0)}
                            </div>
                          )}
                          <div
                            style={{
                              fontSize: "0.8125rem",
                              color: "var(--text-secondary)",
                              marginTop: "4px",
                            }}
                          >
                            {alloc.accountName ? (
                              <>
                                Rekening {alloc.accountName}:{" "}
                                <span className="currency">
                                  {formatCurrency(alloc.accountBalance ?? 0)}
                                </span>
                              </>
                            ) : (
                              <span style={{ color: "var(--text-muted)" }}>
                                Belum tertaut ke rekening
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                      <div
                        className="allocation-diff"
                        style={{ flexShrink: 0 }}
                      >
                        <div
                          style={{
                            fontSize: "0.7rem",
                            color: "var(--text-secondary)",
                          }}
                        >
                          Saldo kantong
                        </div>
                        <div
                          className="currency"
                          style={{
                            marginTop: "2px",
                            fontSize: "0.875rem",
                            fontWeight: 700,
                            color: "var(--blue)",
                          }}
                        >
                          {formatCurrency(alloc.pocketBalance)}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {insights.allocations.some((a) => !a.accountId) && (
                <p
                  style={{
                    margin: "14px 0 0",
                    fontSize: "0.8125rem",
                    color: "var(--text-muted)",
                  }}
                >
                  Tip: tautkan kantong ke rekening di halaman Kantong agar
                  rekomendasi transfer bisa dihitung.
                </p>
              )}
            </>
          ) : (
            <div className="empty-state" style={{ padding: "24px" }}>
              <p style={{ margin: 0 }}>Data kantong belum tersedia.</p>
            </div>
          )}
        </aside>
      </div>

      <section className="glass-card-static accounts-transfer-history">
        <div className="accounts-section-header">
          <div>
            <span className="accounts-section-eyebrow">Aktivitas</span>
            <h2>Riwayat Transfer</h2>
          </div>
        </div>
        {transfers.length > 0 ? (
          <div className="table-container">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Tanggal</th>
                  <th>Dari</th>
                  <th>Ke</th>
                  <th>Keterangan</th>
                  <th style={{ textAlign: "right" }}>Jumlah</th>
                  <th style={{ width: "60px" }}></th>
                </tr>
              </thead>
              <tbody>
                {transfers.map((t) => (
                  <tr key={t.id}>
                    <td>{formatDate(t.date)}</td>
                    <td>
                      <span
                        className="badge"
                        style={{
                          background: `${t.fromAccount.color}20`,
                          color: t.fromAccount.color,
                        }}
                      >
                        {t.fromAccount.name}
                      </span>
                      {t.fromAllocationCategory ? (
                        <span className="transfer-source-pocket">
                          <span
                            className="transfer-source-pocket-dot"
                            style={{
                              background:
                                t.fromAllocationCategory.color ||
                                "var(--emerald)",
                            }}
                            aria-hidden="true"
                          />
                          {t.fromAllocationCategory.name}
                        </span>
                      ) : null}
                    </td>
                    <td>
                      <span
                        className="badge"
                        style={{
                          background: `${t.toAccount.color}20`,
                          color: t.toAccount.color,
                        }}
                      >
                        {t.toAccount.name}
                      </span>
                    </td>
                    <td>
                      {t.description}
                      {t.purpose === "ALLOCATION_RECOMMENDATION" ? (
                        <span className="allocation-transfer-label">
                          Alokasi
                        </span>
                      ) : null}
                    </td>
                    <td
                      style={{ textAlign: "right", fontWeight: 600 }}
                      className="currency"
                    >
                      <strong>{formatCurrency(t.amount)}</strong>
                      {t.adminFee > 0 ? (
                        <span className="transfer-fee-history">
                          + {formatCurrency(t.adminFee)} biaya
                          <small>
                            Total debit {formatCurrency(t.amount + t.adminFee)}
                          </small>
                        </span>
                      ) : null}
                    </td>
                    <td>
                      <button
                        className="btn-ghost"
                        style={{ color: "var(--rose)" }}
                        onClick={() => handleDeleteTransfer(t.id)}
                      >
                        <Trash2 size={16} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="empty-state" style={{ padding: "40px" }}>
            <p>Belum ada transfer antar rekening.</p>
          </div>
        )}
      </section>

      {isAccModalOpen && (
        <div className="modal-overlay">
          <div className="modal-content">
            <div className="modal-header">
              <h2>{accForm.id ? "Edit Rekening" : "Tambah Rekening"}</h2>
              <button
                className="btn-ghost"
                onClick={() => setIsAccModalOpen(false)}
              >
                <X size={20} />
              </button>
            </div>
            <form onSubmit={handleSaveAccount}>
              <div className="modal-body">
                <div className="form-group">
                  <label className="form-label">Nama Rekening</label>
                  <input
                    type="text"
                    className="form-input"
                    value={accForm.name}
                    onChange={(e) =>
                      setAccForm({ ...accForm, name: e.target.value })
                    }
                    placeholder="Mis. Kas, BCA, GoPay"
                    required
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Tipe</label>
                  <select
                    className="form-select"
                    value={accForm.type}
                    onChange={(e) =>
                      setAccForm({ ...accForm, type: e.target.value })
                    }
                  >
                    <option value="CASH">Kas</option>
                    <option value="BANK">Bank</option>
                    <option value="EWALLET">E-Wallet</option>
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">Saldo Awal (Rp)</label>
                  <CurrencyInput
                    className="form-input"
                    value={accForm.initialBalance}
                    onValueChange={(initialBalance) =>
                      setAccForm({
                        ...accForm,
                        initialBalance: initialBalance || "0",
                      })
                    }
                    placeholder="0"
                  />
                  <p
                    style={{
                      margin: "6px 0 0",
                      fontSize: "0.75rem",
                      color: "var(--text-secondary)",
                    }}
                  >
                    Saldo awal langsung terlihat di kantong yang tertaut ke
                    rekening ini.
                  </p>
                </div>
                <div className="form-group">
                  <label className="form-label">Warna</label>
                  <input
                    type="color"
                    className="form-input"
                    value={accForm.color}
                    onChange={(e) =>
                      setAccForm({ ...accForm, color: e.target.value })
                    }
                    style={{ height: "44px", padding: "4px" }}
                  />
                </div>
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setIsAccModalOpen(false)}
                >
                  Batal
                </button>
                <button type="submit" className="btn btn-primary">
                  Simpan
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {isGroupModalOpen && (
        <div className="modal-overlay">
          <div className="modal-content">
            <div className="modal-header">
              <h2>{groupForm.id ? "Edit Grup" : "Buat Grup Rekening"}</h2>
              <button
                className="btn-ghost"
                onClick={() => setIsGroupModalOpen(false)}
              >
                <X size={20} />
              </button>
            </div>
            <form onSubmit={handleSaveGroup}>
              <div className="modal-body">
                <p
                  style={{
                    margin: "0 0 16px",
                    fontSize: "0.8125rem",
                    color: "var(--text-secondary)",
                  }}
                >
                  Grup hanya untuk tampilan. Saldo grup = jumlah saldo rekening
                  anggota. Tidak mengubah kantong alokasi.
                </p>
                <div className="form-group">
                  <label className="form-label">Nama Grup</label>
                  <input
                    type="text"
                    className="form-input"
                    value={groupForm.name}
                    onChange={(e) =>
                      setGroupForm({ ...groupForm, name: e.target.value })
                    }
                    placeholder="Mis. Operasional, Tabungan"
                    required
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Warna</label>
                  <input
                    type="color"
                    className="form-input"
                    value={groupForm.color}
                    onChange={(e) =>
                      setGroupForm({ ...groupForm, color: e.target.value })
                    }
                    style={{ height: "44px", padding: "4px" }}
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Rekening anggota</label>
                  <div style={{ display: "grid", gap: "8px" }}>
                    {accounts.map((a) => {
                      const checked = groupForm.accountIds.includes(a.id);
                      const otherGroup =
                        a.accountGroupId && a.accountGroupId !== groupForm.id
                          ? a.group?.name || "grup lain"
                          : null;
                      return (
                        <label
                          key={a.id}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: "10px",
                            padding: "10px 12px",
                            background: "var(--bg-secondary)",
                            borderRadius: "8px",
                            cursor: "pointer",
                          }}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleGroupAccount(a.id)}
                          />
                          <span style={{ flex: 1 }}>
                            {a.name}
                            <span
                              style={{
                                marginLeft: "8px",
                                fontSize: "0.75rem",
                                color: "var(--text-muted)",
                              }}
                            >
                              {formatCurrency(a.balance)}
                              {otherGroup ? ` · sekarang di ${otherGroup}` : ""}
                            </span>
                          </span>
                        </label>
                      );
                    })}
                  </div>
                  {groupForm.accountIds.length < 1 && (
                    <p
                      style={{
                        margin: "8px 0 0",
                        fontSize: "0.75rem",
                        color: "var(--rose)",
                      }}
                    >
                      Pilih minimal satu rekening
                    </p>
                  )}
                </div>
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setIsGroupModalOpen(false)}
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={groupForm.accountIds.length < 1}
                >
                  Simpan
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {isTransferModalOpen && (
        <div className="modal-overlay">
          <div className="modal-content">
            <div className="modal-header">
              <h2>Transfer Antar Rekening</h2>
              <button
                className="btn-ghost"
                onClick={() => setIsTransferModalOpen(false)}
              >
                <X size={20} />
              </button>
            </div>
            <form onSubmit={handleTransfer}>
              <div className="modal-body">
                {transferForm.recommendationId ? (
                  <div className="allocation-transfer-linked-note">
                    <LockKeyhole size={17} />
                    <span>
                      Transfer ini tertaut ke saran alokasi. Rekening dikunci,
                      tetapi nominal boleh diperkecil untuk transfer sebagian.
                    </span>
                  </div>
                ) : null}
                <div className="form-group">
                  <label className="form-label">Tanggal</label>
                  <input
                    type="date"
                    className="form-input"
                    value={transferForm.date}
                    onChange={(e) =>
                      setTransferForm({ ...transferForm, date: e.target.value })
                    }
                    required
                  />
                </div>
                <div className="form-group">
                  <label className="form-label" htmlFor="transfer-from-account">
                    Dari Rekening
                  </label>
                  <select
                    id="transfer-from-account"
                    className="form-select"
                    value={transferForm.fromAccountId}
                    onChange={(e) => {
                      const fromAccountId = e.target.value;
                      const linkedPockets = pocketsForAccount(fromAccountId);
                      setTransferForm({
                        ...transferForm,
                        fromAccountId,
                        fromAllocationCategoryId:
                          linkedPockets.length === 1 ? linkedPockets[0].id : "",
                      });
                    }}
                    disabled={!!transferForm.recommendationId}
                    required
                  >
                    <option value="">Pilih rekening asal</option>
                    {accounts
                      .filter((a) => !a.lockedByPlanLimit)
                      .map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name} ({formatCurrency(a.balance)})
                        </option>
                      ))}
                  </select>
                </div>
                {transferSourcePockets.length > 1 ? (
                  <div className="form-group transfer-pocket-field">
                    <label
                      className="form-label"
                      htmlFor="transfer-source-pocket"
                    >
                      Kantong Sumber
                    </label>
                    <select
                      id="transfer-source-pocket"
                      className="form-select"
                      value={transferForm.fromAllocationCategoryId}
                      onChange={(e) =>
                        setTransferForm({
                          ...transferForm,
                          fromAllocationCategoryId: e.target.value,
                        })
                      }
                      aria-describedby="transfer-source-pocket-help"
                      required
                    >
                      <option value="">Pilih kantong sumber</option>
                      {transferSourcePockets.map((pocket) => (
                        <option key={pocket.id} value={pocket.id}>
                          {pocket.name} ({formatCurrency(pocket.pocketBalance)})
                        </option>
                      ))}
                    </select>
                    <div
                      id="transfer-source-pocket-help"
                      className="transfer-pocket-preview"
                      role="status"
                    >
                      {selectedTransferSourcePocket ? (
                        <>
                          <span
                            className="transfer-pocket-preview-dot"
                            style={{
                              background:
                                selectedTransferSourcePocket.color ||
                                "var(--emerald)",
                            }}
                            aria-hidden="true"
                          />
                          <span>
                            <strong>{selectedTransferSourcePocket.name}</strong>
                            <small>
                              Saldo{" "}
                              {formatCurrency(
                                selectedTransferSourcePocket.pocketBalance,
                              )}
                              . Nominal transfer dan biaya admin dipotong dari
                              kantong ini.
                            </small>
                          </span>
                        </>
                      ) : (
                        <span>Pilih kantong yang membiayai transfer ini.</span>
                      )}
                    </div>
                  </div>
                ) : null}
                <div className="form-group">
                  <label className="form-label">Ke Rekening</label>
                  <select
                    className="form-select"
                    value={transferForm.toAccountId}
                    onChange={(e) =>
                      setTransferForm({
                        ...transferForm,
                        toAccountId: e.target.value,
                      })
                    }
                    disabled={!!transferForm.recommendationId}
                    required
                  >
                    <option value="">Pilih rekening tujuan</option>
                    {accounts
                      .filter(
                        (a) =>
                          a.id !== transferForm.fromAccountId &&
                          !a.lockedByPlanLimit,
                      )
                      .map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name}
                        </option>
                      ))}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">Jumlah (Rp)</label>
                  <CurrencyInput
                    className="form-input"
                    value={transferForm.amount}
                    onValueChange={(amount) =>
                      setTransferForm({ ...transferForm, amount })
                    }
                    placeholder="0"
                    required
                  />
                  {transferForm.fromAccountId &&
                    (() => {
                      const fromAcc = accounts.find(
                        (a) => a.id === transferForm.fromAccountId,
                      );
                      if (!fromAcc) return null;
                      return (
                        <p
                          style={{
                            margin: "6px 0 0",
                            fontSize: "0.75rem",
                            color: "var(--text-secondary)",
                          }}
                        >
                          Maksimal:{" "}
                          {formatCurrency(Math.max(0, fromAcc.balance))}
                        </p>
                      );
                    })()}
                </div>
                <div className="form-group">
                  <div className="transfer-fee-label-row">
                    <label className="form-label" htmlFor="transfer-admin-fee">
                      Biaya admin (opsional)
                    </label>
                    <span>Tercatat sebagai pengeluaran</span>
                  </div>
                  <CurrencyInput
                    id="transfer-admin-fee"
                    className="form-input"
                    value={transferForm.adminFee}
                    onValueChange={(adminFee) =>
                      setTransferForm({ ...transferForm, adminFee })
                    }
                    placeholder="0"
                  />
                  <p className="transfer-fee-help">
                    Biaya dicatat otomatis pada kategori <strong>Biaya Transfer</strong>.
                  </p>
                </div>
                {(transferAmount > 0 || transferAdminFee > 0) && (
                  <div className="transfer-debit-summary" role="status">
                    <div className="transfer-debit-summary-row">
                      <span>Masuk ke rekening tujuan</span>
                      <strong>{formatCurrency(transferAmount)}</strong>
                    </div>
                    <div className="transfer-debit-summary-row">
                      <span>Biaya admin</span>
                      <strong>{formatCurrency(transferAdminFee)}</strong>
                    </div>
                    <div className="transfer-debit-summary-total">
                      <span>Total didebit dari rekening asal</span>
                      <strong>{formatCurrency(transferTotalDebit)}</strong>
                    </div>
                  </div>
                )}
                <div className="form-group">
                  <label className="form-label">Keterangan</label>
                  <input
                    type="text"
                    className="form-input"
                    value={transferForm.description}
                    onChange={(e) =>
                      setTransferForm({
                        ...transferForm,
                        description: e.target.value,
                      })
                    }
                    placeholder="Mis. Setor tunai ke bank"
                  />
                </div>
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setIsTransferModalOpen(false)}
                >
                  Batal
                </button>
                <button type="submit" className="btn btn-primary">
                  Transfer
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
