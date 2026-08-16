"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowDownCircle,
  ArrowUpCircle,
  ArrowUpDown,
  Edit2,
  Plus,
  Search,
  Trash2,
  WalletCards,
  X,
} from "lucide-react";
import CurrencyInput from "@/components/CurrencyInput";
import DashboardHeaderActions from "@/components/DashboardHeaderActions";
import ProductTour from "@/components/ProductTour";
import SortableTh, { toggleSort } from "@/components/SortableTh";
import { useGuardedFetch } from "@/components/TwoFactorSensitiveProvider";
import { formatCurrency, formatDate } from "@/lib/utils";
import "./transactions-allocation-filter.css";

type TransactionType = "INCOME" | "EXPENSE";
type TransactionTypeFilter = "ALL" | TransactionType;

interface Category {
  id: string;
  name: string;
  color: string;
  type: TransactionType;
}

interface Account {
  id: string;
  name: string;
  type: string;
  balance: number;
  lockedByPlanLimit?: boolean;
}

interface AllocationPocket {
  id: string;
  name: string;
  color: string;
  accountId?: string | null;
}

interface Transaction {
  id: string;
  date: string;
  description: string;
  amount: number;
  type: TransactionType;
  createdAt?: string;
  category: Category;
  account?: { id: string; name: string } | null;
  allocationCategory?: {
    id: string;
    name: string;
    color: string | null;
  } | null;
  incomeAllocationPlan?: { mode: string } | null;
}

type SortColumn =
  | "date"
  | "type"
  | "description"
  | "category"
  | "account"
  | "pocket"
  | "amount";
type SortDir = "asc" | "desc";
type SortPreset = "newest" | "oldest" | "amount_desc" | "amount_asc" | "";

type TransactionForm = {
  id: string;
  type: TransactionType | "";
  date: string;
  categoryId: string;
  accountId: string;
  allocationCategoryId: string;
  allocateIncome: boolean;
  amount: string;
  description: string;
};

function parseTypeFilter(value: string | null): TransactionTypeFilter {
  if (value?.toLowerCase() === "income") return "INCOME";
  if (value?.toLowerCase() === "expense") return "EXPENSE";
  return "ALL";
}

function getSortPreset(column: SortColumn, direction: SortDir): SortPreset {
  if (column === "date" && direction === "desc") return "newest";
  if (column === "date" && direction === "asc") return "oldest";
  if (column === "amount" && direction === "desc") return "amount_desc";
  if (column === "amount" && direction === "asc") return "amount_asc";
  return "";
}

function emptyForm(
  type: TransactionType | "" = "",
  accountId = "",
  allocationCategoryId = "",
): TransactionForm {
  return {
    id: "",
    type,
    date: new Date().toISOString().split("T")[0],
    categoryId: "",
    accountId,
    allocationCategoryId,
    allocateIncome: true,
    amount: "",
    description: "",
  };
}

function typeLabel(type: TransactionType) {
  return type === "INCOME" ? "Pemasukan" : "Pengeluaran";
}

export default function TransactionsView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const guardedFetch = useGuardedFetch();
  const activeType = parseTypeFilter(searchParams.get("type"));
  const quickAction = searchParams.get("action");
  const allocationFilter =
    searchParams.get("allocation") === "unallocated" ? "unallocated" : "";

  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [pockets, setPockets] = useState<AllocationPocket[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const quickActionHandledRef = useRef(false);
  const [formError, setFormError] = useState("");
  const [formData, setFormData] = useState<TransactionForm>(emptyForm());

  const [searchQuery, setSearchQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [accountFilter, setAccountFilter] = useState("");
  const [pocketFilter, setPocketFilter] = useState("");
  const [monthFilter, setMonthFilter] = useState("");
  const [sortColumn, setSortColumn] = useState<SortColumn>("date");
  const [sortDir, setSortDir] = useState<SortDir>("desc");

  const fetchData = async () => {
    setIsLoading(true);
    try {
      const [txRes, catRes, accRes, pocketRes] = await Promise.all([
        fetch("/api/transactions"),
        fetch("/api/categories"),
        fetch("/api/accounts"),
        fetch("/api/allocation-categories"),
      ]);

      if (txRes.ok && catRes.ok && accRes.ok) {
        const txData = await txRes.json();
        setTransactions(txData.transactions || []);
        setCategories(await catRes.json());
        setAccounts(await accRes.json());
      }
      if (pocketRes.ok) setPockets(await pocketRes.json());
    } catch (error) {
      console.error("Error fetching transactions:", error);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    // Initial API synchronization happens after the client session is available.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void fetchData();
  }, []);

  const categoriesForForm = useMemo(
    () => categories.filter((category) => category.type === formData.type),
    [categories, formData.type],
  );
  const pocketsForAccount = useMemo(
    () => pockets.filter((pocket) => pocket.accountId === formData.accountId),
    [pockets, formData.accountId],
  );
  const showPocketSelect =
    formData.type === "EXPENSE" && pocketsForAccount.length >= 2;

  const changeTypeFilter = (type: TransactionTypeFilter) => {
    const params = new URLSearchParams(searchParams.toString());
    if (type === "ALL") params.delete("type");
    else params.set("type", type.toLowerCase());
    if (type !== "INCOME") {
      params.delete("allocation");
    }
    setCategoryFilter("");
    setPocketFilter("");
    const query = params.toString();
    router.replace(query ? `/transactions?${query}` : "/transactions", {
      scroll: false,
    });
  };

  const defaultAccountId = () =>
    accounts.find((account) => !account.lockedByPlanLimit)?.id || "";

  const openCreateModal = () => {
    const type = activeType === "ALL" ? "" : activeType;
    const accountId = defaultAccountId();
    const linked = pockets.filter((pocket) => pocket.accountId === accountId);
    setFormData(
      emptyForm(
        type,
        accountId,
        type === "EXPENSE" && linked.length === 1 ? linked[0].id : "",
      ),
    );
    setFormError("");
    setIsModalOpen(true);
  };
  useEffect(() => {
    if (
      isLoading ||
      (quickAction !== "new" && quickAction !== "allocate") ||
      quickActionHandledRef.current
    )
      return;

    quickActionHandledRef.current = true;

    if (quickAction === "allocate") {
      const transaction = transactions.find(
        (item) =>
          item.type === "INCOME" && item.incomeAllocationPlan?.mode === "NONE",
      );

      if (transaction) {
        const accountId = transaction.account?.id || "";
        queueMicrotask(() => {
          setFormData({
            id: transaction.id,
            type: transaction.type,
            date: transaction.date.split("T")[0],
            categoryId: transaction.category.id,
            accountId,
            allocationCategoryId: "",
            allocateIncome: true,
            amount: transaction.amount.toString(),
            description: transaction.description,
          });
          setFormError("");
          setIsModalOpen(true);
        });
      }

      const params = new URLSearchParams(searchParams.toString());
      params.delete("action");
      const query = params.toString();
      router.replace(query ? `/transactions?${query}` : "/transactions", {
        scroll: false,
      });
      return;
    }

    const type = activeType === "ALL" ? "" : activeType;
    const accountId =
      accounts.find((account) => !account.lockedByPlanLimit)?.id || "";
    const linked = pockets.filter((pocket) => pocket.accountId === accountId);

    queueMicrotask(() => {
      setFormData(
        emptyForm(
          type,
          accountId,
          type === "EXPENSE" && linked.length === 1 ? linked[0].id : "",
        ),
      );
      setFormError("");
      setIsModalOpen(true);
    });

    const params = new URLSearchParams(searchParams.toString());
    params.delete("action");
    const query = params.toString();
    router.replace(query ? `/transactions?${query}` : "/transactions", {
      scroll: false,
    });
  }, [
    accounts,
    activeType,
    isLoading,
    pockets,
    quickAction,
    router,
    searchParams,
    transactions,
  ]);

  const openEditModal = (transaction: Transaction) => {
    const accountId = transaction.account?.id || "";
    const linked = pockets.filter((pocket) => pocket.accountId === accountId);
    setFormData({
      id: transaction.id,
      type: transaction.type,
      date: transaction.date.split("T")[0],
      categoryId: transaction.category.id,
      accountId,
      allocationCategoryId:
        transaction.type === "EXPENSE"
          ? transaction.allocationCategory?.id ||
            (linked.length === 1 ? linked[0].id : "")
          : "",
      allocateIncome: transaction.incomeAllocationPlan?.mode !== "NONE",
      amount: transaction.amount.toString(),
      description: transaction.description,
    });
    setFormError("");
    setIsModalOpen(true);
  };

  const handleFormTypeChange = (type: TransactionType) => {
    const accountId = formData.accountId || defaultAccountId();
    const linked = pockets.filter((pocket) => pocket.accountId === accountId);
    setFormData({
      ...formData,
      type,
      accountId,
      categoryId: "",
      allocationCategoryId:
        type === "EXPENSE" && linked.length === 1 ? linked[0].id : "",
    });
    setFormError("");
  };

  const handleAccountChange = (accountId: string) => {
    const linked = pockets.filter((pocket) => pocket.accountId === accountId);
    setFormData({
      ...formData,
      accountId,
      allocationCategoryId:
        formData.type === "EXPENSE" && linked.length === 1 ? linked[0].id : "",
    });
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (savingRef.current) return;
    setFormError("");

    if (!formData.type) {
      setFormError("Pilih jenis transaksi");
      return;
    }
    if (showPocketSelect && !formData.allocationCategoryId) {
      setFormError("Pilih kantong sumber dana");
      return;
    }

    savingRef.current = true;
    setSaving(true);
    try {
      const isEdit = Boolean(formData.id);
      const payload: Record<string, unknown> = {
        date: formData.date,
        type: formData.type,
        categoryId: formData.categoryId,
        accountId: formData.accountId,
        amount: formData.amount,
        description: formData.description,
      };
      if (formData.type === "INCOME") {
        payload.allocateIncome = formData.allocateIncome;
      }
      if (formData.type === "EXPENSE" && formData.allocationCategoryId) {
        payload.allocationCategoryId = formData.allocationCategoryId;
      }

      const response = await fetch(
        isEdit ? `/api/transactions/${formData.id}` : "/api/transactions",
        {
          method: isEdit ? "PUT" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        },
      );

      if (response.ok) {
        setIsModalOpen(false);
        setFormData(emptyForm());
        await fetchData();
      } else {
        const body = await response.json().catch(() => null);
        setFormError(body?.error || "Gagal menyimpan transaksi");
      }
    } catch (error) {
      console.error("Error saving transaction:", error);
      setFormError("Terjadi kesalahan saat menyimpan");
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Apakah Anda yakin ingin menghapus transaksi ini?")) return;
    try {
      const response = await guardedFetch(`/api/transactions/${id}`, {
        method: "DELETE",
      });
      if (response.ok) await fetchData();
    } catch (error) {
      console.error("Error deleting transaction:", error);
    }
  };

  const handleColumnSort = (column: SortColumn) => {
    const next = toggleSort(
      sortColumn,
      sortDir,
      column,
      column === "date" || column === "amount" ? "desc" : "asc",
    );
    setSortColumn(next.column);
    setSortDir(next.direction);
  };

  const handlePresetSort = (preset: SortPreset) => {
    if (preset === "newest" || preset === "oldest") {
      setSortColumn("date");
      setSortDir(preset === "newest" ? "desc" : "asc");
    } else if (preset === "amount_desc" || preset === "amount_asc") {
      setSortColumn("amount");
      setSortDir(preset === "amount_desc" ? "desc" : "asc");
    }
  };

  const filteredTransactions = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const list = transactions.filter((transaction) => {
      if (activeType !== "ALL" && transaction.type !== activeType) return false;
      if (
        allocationFilter === "unallocated" &&
        (transaction.type !== "INCOME" ||
          transaction.incomeAllocationPlan?.mode !== "NONE")
      )
        return false;
      if (query && !transaction.description.toLowerCase().includes(query))
        return false;
      if (categoryFilter && transaction.category.id !== categoryFilter)
        return false;
      if (accountFilter && transaction.account?.id !== accountFilter)
        return false;
      if (pocketFilter && transaction.allocationCategory?.id !== pocketFilter)
        return false;
      if (monthFilter && transaction.date.slice(0, 7) !== monthFilter)
        return false;
      return true;
    });

    const direction = sortDir === "asc" ? 1 : -1;
    return [...list].sort((left, right) => {
      let comparison = 0;
      switch (sortColumn) {
        case "type":
          comparison = left.type.localeCompare(right.type);
          break;
        case "description":
          comparison = left.description.localeCompare(right.description, "id");
          break;
        case "category":
          comparison = left.category.name.localeCompare(
            right.category.name,
            "id",
          );
          break;
        case "account":
          comparison = (left.account?.name || "").localeCompare(
            right.account?.name || "",
            "id",
          );
          break;
        case "pocket":
          comparison = (left.allocationCategory?.name || "").localeCompare(
            right.allocationCategory?.name || "",
            "id",
          );
          break;
        case "amount":
          comparison = left.amount - right.amount;
          break;
        case "date":
        default:
          comparison =
            new Date(left.date).getTime() - new Date(right.date).getTime();
          if (comparison === 0) {
            comparison =
              (left.createdAt ? new Date(left.createdAt).getTime() : 0) -
              (right.createdAt ? new Date(right.createdAt).getTime() : 0);
          }
      }
      return comparison * direction;
    });
  }, [
    transactions,
    activeType,
    allocationFilter,
    searchQuery,
    categoryFilter,
    accountFilter,
    pocketFilter,
    monthFilter,
    sortColumn,
    sortDir,
  ]);

  const totalIncome = filteredTransactions.reduce(
    (sum, transaction) =>
      transaction.type === "INCOME" ? sum + transaction.amount : sum,
    0,
  );
  const totalExpense = filteredTransactions.reduce(
    (sum, transaction) =>
      transaction.type === "EXPENSE" ? sum + transaction.amount : sum,
    0,
  );
  const netCashFlow = totalIncome - totalExpense;
  const hasActiveFilters = Boolean(
    allocationFilter ||
    searchQuery ||
    categoryFilter ||
    accountFilter ||
    pocketFilter ||
    monthFilter,
  );
  const isDefaultSort = sortColumn === "date" && sortDir === "desc";
  const sortPreset = getSortPreset(sortColumn, sortDir);
  const filterCategories = categories.filter(
    (category) => activeType === "ALL" || category.type === activeType,
  );

  const resetFilters = () => {
    setSearchQuery("");
    setCategoryFilter("");
    setAccountFilter("");
    setPocketFilter("");
    setMonthFilter("");
    setSortColumn("date");
    setSortDir("desc");
    const params = new URLSearchParams(searchParams.toString());
    params.delete("allocation");
    params.delete("action");
    const query = params.toString();
    router.replace(query ? `/transactions?${query}` : "/transactions", {
      scroll: false,
    });
  };

  return (
    <div>
      <ProductTour phase={activeType === "EXPENSE" ? "EXPENSE" : "INCOME"} />

      <div
        className="page-header page-header-actions-only"
        data-tour="transactions-header"
      >
        <DashboardHeaderActions>
          <button
            className="btn btn-primary"
            data-tour={activeType === "EXPENSE" ? "expense-add" : "income-add"}
            onClick={openCreateModal}
          >
            <Plus size={18} />{" "}
            <span
              className="dashboard-header-action-label"
              data-mobile-label="Catat Transaksi"
            >
              Catat Transaksi
            </span>
          </button>
        </DashboardHeaderActions>
      </div>

      <div
        className="tabs transaction-page-tabs"
        role="tablist"
        aria-label="Jenis transaksi"
      >
        {(
          [
            ["ALL", "Semua"],
            ["INCOME", "Pemasukan"],
            ["EXPENSE", "Pengeluaran"],
          ] as const
        ).map(([value, label]) => (
          <button
            key={value}
            type="button"
            className={`tab ${activeType === value ? "active" : ""}`}
            onClick={() => changeTypeFilter(value)}
            role="tab"
            aria-selected={activeType === value}
          >
            {label}
          </button>
        ))}
      </div>

      {allocationFilter === "unallocated" && (
        <div className="transaction-allocation-filter-banner" role="status">
          <div className="transaction-allocation-filter-copy">
            <WalletCards size={20} aria-hidden />
            <div>
              <strong>Menampilkan pemasukan yang belum dialokasikan</strong>
              <span>
                Pilih transaksi untuk memasukkannya ke pembagian kantong.
              </span>
            </div>
          </div>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={resetFilters}
          >
            <X size={14} aria-hidden />
            Tampilkan semua
          </button>
        </div>
      )}

      <div
        className="stats-grid transaction-stats"
        data-tour="transactions-stats"
      >
        <div className="glass-card stat-card emerald">
          <div className="stat-card-label">
            Pemasukan{hasActiveFilters ? " terfilter" : ""}
          </div>
          <div
            className="stat-card-value currency"
            style={{ color: "var(--emerald)" }}
          >
            {formatCurrency(totalIncome)}
          </div>
        </div>
        <div className="glass-card stat-card rose">
          <div className="stat-card-label">
            Pengeluaran{hasActiveFilters ? " terfilter" : ""}
          </div>
          <div
            className="stat-card-value currency"
            style={{ color: "var(--rose)" }}
          >
            {formatCurrency(totalExpense)}
          </div>
        </div>
        <div className="glass-card stat-card">
          <div className="stat-card-label">Selisih</div>
          <div
            className="stat-card-value currency"
            style={{
              color: netCashFlow >= 0 ? "var(--emerald)" : "var(--rose)",
            }}
          >
            {formatCurrency(netCashFlow)}
          </div>
        </div>
        <div className="glass-card stat-card">
          <div className="stat-card-label">Jumlah transaksi</div>
          <div className="stat-card-value">{filteredTransactions.length}</div>
        </div>
      </div>

      <div className="filter-bar" data-tour="transactions-search">
        <div className="search-wrapper">
          <Search size={18} />
          <input
            type="text"
            className="search-input"
            placeholder="Cari transaksi..."
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
          />
        </div>
        <input
          type="month"
          className="form-input"
          value={monthFilter}
          onChange={(event) => setMonthFilter(event.target.value)}
          aria-label="Filter bulan"
        />
        <select
          className="form-input"
          value={categoryFilter}
          onChange={(event) => setCategoryFilter(event.target.value)}
          aria-label="Filter kategori"
        >
          <option value="">Semua kategori</option>
          {filterCategories.map((category) => (
            <option key={category.id} value={category.id}>
              {activeType === "ALL" ? `${typeLabel(category.type)} · ` : ""}
              {category.name}
            </option>
          ))}
        </select>
        <select
          className="form-input"
          value={accountFilter}
          onChange={(event) => {
            setAccountFilter(event.target.value);
            setPocketFilter("");
          }}
          aria-label="Filter rekening"
        >
          <option value="">Semua rekening</option>
          {accounts.map((account) => (
            <option key={account.id} value={account.id}>
              {account.name}
            </option>
          ))}
        </select>
        {activeType !== "INCOME" && pockets.length > 0 && (
          <select
            className="form-input"
            value={pocketFilter}
            onChange={(event) => setPocketFilter(event.target.value)}
            aria-label="Filter kantong"
          >
            <option value="">Semua kantong</option>
            {pockets
              .filter(
                (pocket) =>
                  !accountFilter || pocket.accountId === accountFilter,
              )
              .map((pocket) => (
                <option key={pocket.id} value={pocket.id}>
                  {pocket.name}
                </option>
              ))}
          </select>
        )}
        <div className="transaction-sort-control">
          <ArrowUpDown size={16} />
          <select
            className="form-input"
            value={sortPreset}
            onChange={(event) =>
              handlePresetSort(event.target.value as SortPreset)
            }
            aria-label="Urutkan"
          >
            {!sortPreset && <option value="">Sortir kolom</option>}
            <option value="newest">Terbaru</option>
            <option value="oldest">Terlama</option>
            <option value="amount_desc">Jumlah tertinggi</option>
            <option value="amount_asc">Jumlah terendah</option>
          </select>
        </div>
        {(hasActiveFilters || !isDefaultSort) && (
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={resetFilters}
          >
            Reset
          </button>
        )}
      </div>

      <div
        className="table-container glass-card-static"
        data-tour="transactions-list"
      >
        {isLoading ? (
          <div style={{ padding: "40px", textAlign: "center" }}>
            Memuat data...
          </div>
        ) : filteredTransactions.length > 0 ? (
          <table className="data-table">
            <thead>
              <tr>
                <SortableTh
                  label="Tanggal"
                  column="date"
                  activeColumn={sortColumn}
                  direction={sortDir}
                  onSort={handleColumnSort}
                />
                <SortableTh
                  label="Jenis"
                  column="type"
                  activeColumn={sortColumn}
                  direction={sortDir}
                  onSort={handleColumnSort}
                />
                <SortableTh
                  label="Deskripsi"
                  column="description"
                  activeColumn={sortColumn}
                  direction={sortDir}
                  onSort={handleColumnSort}
                />
                <SortableTh
                  label="Kategori"
                  column="category"
                  activeColumn={sortColumn}
                  direction={sortDir}
                  onSort={handleColumnSort}
                />
                <SortableTh
                  label="Rekening"
                  column="account"
                  activeColumn={sortColumn}
                  direction={sortDir}
                  onSort={handleColumnSort}
                />
                <SortableTh
                  label="Kantong"
                  column="pocket"
                  activeColumn={sortColumn}
                  direction={sortDir}
                  onSort={handleColumnSort}
                />
                <SortableTh
                  label="Jumlah"
                  column="amount"
                  activeColumn={sortColumn}
                  direction={sortDir}
                  onSort={handleColumnSort}
                  align="right"
                />
                <th style={{ width: "100px", textAlign: "center" }}>Aksi</th>
              </tr>
            </thead>
            <tbody>
              {filteredTransactions.map((transaction) => {
                const isIncome = transaction.type === "INCOME";
                return (
                  <tr key={transaction.id}>
                    <td>{formatDate(transaction.date)}</td>
                    <td>
                      <span
                        className={`transaction-type-badge ${isIncome ? "income" : "expense"}`}
                      >
                        {isIncome ? (
                          <ArrowDownCircle size={14} />
                        ) : (
                          <ArrowUpCircle size={14} />
                        )}
                        {typeLabel(transaction.type)}
                      </span>
                    </td>
                    <td style={{ fontWeight: 500 }}>
                      {transaction.description}
                    </td>
                    <td>
                      <span
                        className="badge"
                        style={{
                          background: `${transaction.category.color}20`,
                          color: transaction.category.color,
                        }}
                      >
                        {transaction.category.name}
                      </span>
                    </td>
                    <td
                      style={{
                        fontSize: "0.8125rem",
                        color: "var(--text-secondary)",
                      }}
                    >
                      {transaction.account?.name || "-"}
                    </td>
                    <td
                      style={{
                        fontSize: "0.8125rem",
                        color: "var(--text-secondary)",
                      }}
                    >
                      {isIncome ? (
                        <span
                          className={
                            "transaction-allocation-state " +
                            (transaction.incomeAllocationPlan?.mode === "NONE"
                              ? "is-unallocated"
                              : "is-allocated")
                          }
                        >
                          {transaction.incomeAllocationPlan?.mode === "NONE"
                            ? "Tidak dialokasikan"
                            : "Dialokasikan"}
                        </span>
                      ) : (
                        transaction.allocationCategory?.name || "-"
                      )}
                    </td>
                    <td
                      className="currency"
                      style={{
                        textAlign: "right",
                        fontWeight: 700,
                        color: isIncome ? "var(--emerald)" : "var(--rose)",
                      }}
                    >
                      {isIncome ? "+" : "-"}
                      {formatCurrency(transaction.amount)}
                    </td>
                    <td style={{ textAlign: "center", whiteSpace: "nowrap" }}>
                      <button
                        type="button"
                        className="btn-ghost"
                        onClick={() => openEditModal(transaction)}
                        aria-label={`Edit ${transaction.description}`}
                      >
                        <Edit2 size={16} />
                      </button>
                      <button
                        type="button"
                        className="btn-ghost"
                        style={{ color: "var(--rose)" }}
                        onClick={() => handleDelete(transaction.id)}
                        aria-label={`Hapus ${transaction.description}`}
                      >
                        <Trash2 size={16} />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <div className="empty-state">
            <WalletCards className="empty-state-icon" />
            <h3>
              {hasActiveFilters ? "Tidak ada hasil" : "Belum ada transaksi"}
            </h3>
            <p>
              {hasActiveFilters
                ? "Tidak ada transaksi yang cocok dengan filter Anda."
                : "Mulai catat pemasukan atau pengeluaran pertama Anda."}
            </p>
          </div>
        )}
      </div>

      {isModalOpen && (
        <div className="modal-overlay">
          <div className="modal-content">
            <div className="modal-header">
              <h2>{formData.id ? "Edit Transaksi" : "Catat Transaksi"}</h2>
              <button
                type="button"
                className="btn-ghost"
                onClick={() => setIsModalOpen(false)}
                disabled={saving}
                aria-label="Tutup"
              >
                <X size={20} />
              </button>
            </div>
            <form onSubmit={handleSubmit}>
              <div className="modal-body">
                {formError && (
                  <div
                    className="alert alert-danger"
                    style={{ marginBottom: "16px" }}
                  >
                    {formError}
                  </div>
                )}

                <div className="form-group">
                  <label className="form-label">Jenis Transaksi</label>
                  <div
                    className="transaction-type-selector"
                    role="radiogroup"
                    aria-label="Jenis transaksi"
                  >
                    <button
                      type="button"
                      className={`transaction-type-option income ${formData.type === "INCOME" ? "active" : ""}`}
                      onClick={() => handleFormTypeChange("INCOME")}
                      aria-pressed={formData.type === "INCOME"}
                      disabled={saving}
                    >
                      <ArrowDownCircle size={18} /> Pemasukan
                    </button>
                    <button
                      type="button"
                      className={`transaction-type-option expense ${formData.type === "EXPENSE" ? "active" : ""}`}
                      onClick={() => handleFormTypeChange("EXPENSE")}
                      aria-pressed={formData.type === "EXPENSE"}
                      disabled={saving}
                    >
                      <ArrowUpCircle size={18} /> Pengeluaran
                    </button>
                  </div>
                </div>

                <div className="form-group">
                  <label className="form-label">Tanggal</label>
                  <input
                    type="date"
                    className="form-input"
                    value={formData.date}
                    onChange={(event) =>
                      setFormData({ ...formData, date: event.target.value })
                    }
                    required
                    disabled={saving}
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Kategori</label>
                  <select
                    className="form-select"
                    value={formData.categoryId}
                    onChange={(event) =>
                      setFormData({
                        ...formData,
                        categoryId: event.target.value,
                      })
                    }
                    required
                    disabled={saving || !formData.type}
                  >
                    <option value="">
                      {formData.type
                        ? "Pilih Kategori"
                        : "Pilih jenis transaksi dahulu"}
                    </option>
                    {categoriesForForm.map((category) => (
                      <option key={category.id} value={category.id}>
                        {category.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">
                    {formData.type === "INCOME"
                      ? "Rekening Tujuan"
                      : "Rekening Sumber"}
                  </label>
                  <select
                    className="form-select"
                    value={formData.accountId}
                    onChange={(event) =>
                      handleAccountChange(event.target.value)
                    }
                    required
                    disabled={saving}
                  >
                    <option value="">Pilih Rekening</option>
                    {accounts.map((account) => (
                      <option
                        key={account.id}
                        value={account.id}
                        disabled={Boolean(account.lockedByPlanLimit)}
                      >
                        {account.name}
                        {account.lockedByPlanLimit ? " (terkunci)" : ""}
                      </option>
                    ))}
                  </select>
                </div>
                {formData.type === "INCOME" && (
                  <fieldset
                    className="form-group income-allocation-fieldset"
                    disabled={saving}
                  >
                    <legend className="form-label">Alokasi Pemasukan</legend>
                    <div
                      className="income-allocation-selector"
                      role="radiogroup"
                      aria-label="Alokasi pemasukan"
                    >
                      <label
                        className={
                          "income-allocation-option " +
                          (formData.allocateIncome ? "active" : "")
                        }
                      >
                        <input
                          type="radio"
                          name="allocateIncome"
                          checked={formData.allocateIncome}
                          onChange={() =>
                            setFormData({ ...formData, allocateIncome: true })
                          }
                        />
                        <span>
                          <strong>Alokasikan</strong>
                          <small>Buat pembagian sesuai aturan kantong.</small>
                        </span>
                      </label>
                      <label
                        className={
                          "income-allocation-option " +
                          (!formData.allocateIncome ? "active" : "")
                        }
                      >
                        <input
                          type="radio"
                          name="allocateIncome"
                          checked={!formData.allocateIncome}
                          onChange={() =>
                            setFormData({ ...formData, allocateIncome: false })
                          }
                        />
                        <span>
                          <strong>Tidak dialokasikan</strong>
                          <small>Lewati pembagian untuk pemasukan ini.</small>
                        </span>
                      </label>
                    </div>
                    <p className="form-help-text" role="status">
                      {formData.allocateIncome
                        ? "Pemasukan menjadi dasar pembagian dan rekomendasi transfer kantong."
                        : "Dana menambah saldo rekening tanpa membuat alokasi atau rekomendasi transfer."}
                    </p>
                  </fieldset>
                )}
                {showPocketSelect && (
                  <div className="form-group">
                    <label className="form-label">Kantong Sumber</label>
                    <select
                      className="form-select"
                      value={formData.allocationCategoryId}
                      onChange={(event) =>
                        setFormData({
                          ...formData,
                          allocationCategoryId: event.target.value,
                        })
                      }
                      required
                      disabled={saving}
                    >
                      <option value="">Pilih kantong</option>
                      {pocketsForAccount.map((pocket) => (
                        <option key={pocket.id} value={pocket.id}>
                          {pocket.name}
                        </option>
                      ))}
                    </select>
                    <p className="form-help-text">
                      Rekening ini punya beberapa kantong—pilih sumber dana
                      pengeluaran.
                    </p>
                  </div>
                )}
                <div className="form-group">
                  <label className="form-label">Jumlah (Rp)</label>
                  <CurrencyInput
                    className="form-input"
                    value={formData.amount}
                    onValueChange={(amount) =>
                      setFormData({ ...formData, amount })
                    }
                    placeholder="0"
                    required
                    disabled={saving}
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Deskripsi</label>
                  <input
                    type="text"
                    className="form-input"
                    value={formData.description}
                    onChange={(event) =>
                      setFormData({
                        ...formData,
                        description: event.target.value,
                      })
                    }
                    placeholder="Keterangan transaksi"
                    required
                    disabled={saving}
                  />
                </div>
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setIsModalOpen(false)}
                  disabled={saving}
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={saving}
                >
                  {saving ? "Menyimpan..." : "Simpan Transaksi"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
