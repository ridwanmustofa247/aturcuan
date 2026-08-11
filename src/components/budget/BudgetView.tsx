'use client';

import { useState, useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useSession } from 'next-auth/react';
import {
  Save,
  AlertTriangle,
  CheckCircle,
  TrendingUp,
  Plus,
  Edit2,
  Trash2,
  X,
  Wallet,
  FolderOpen,
} from 'lucide-react';
import { formatCurrency, getCurrentPeriod } from '@/lib/utils';
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip as RechartsTooltip } from 'recharts';
import SortableList from '@/components/SortableList';
import DashboardHeaderActions from '@/components/DashboardHeaderActions';
import PocketAdvancesPanel from '@/components/accounts/PocketAdvancesPanel';
import { useGuardedFetch } from '@/components/TwoFactorSensitiveProvider';
import {
  fetchJson,
  financeQueryKeys,
  invalidateFinanceQueries,
} from '@/lib/web-query';

const UNALLOCATED_COLOR = '#64748b';

function AllocationPieTooltip({
  active,
  payload,
  totalIncome,
}: {
  active?: boolean;
  payload?: Array<{ name?: string; value?: number; payload?: { name: string; value: number; color: string; amount: number } }>;
  totalIncome: number;
}) {
  if (!active || !payload?.length) return null;
  const row = payload[0].payload;
  if (!row) return null;
  return (
    <div
      style={{
        background: 'var(--bg-secondary)',
        border: '1px solid var(--border)',
        borderRadius: '8px',
        padding: '10px 12px',
        boxShadow: '0 8px 24px rgba(0,0,0,0.35)',
        minWidth: '160px',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '6px' }}>
        <span
          style={{
            width: 8,
            height: 8,
            borderRadius: '50%',
            background: row.color,
            flexShrink: 0,
          }}
        />
        <strong style={{ fontSize: '0.8125rem', color: 'var(--text-primary)' }}>{row.name}</strong>
      </div>
      <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', display: 'grid', gap: '2px' }}>
        <div>
          Persen: <span style={{ color: 'var(--text-primary)', fontWeight: 600 }}>{row.value.toFixed(1)}%</span>
        </div>
        <div>
          Estimasi:{' '}
          <span className="currency" style={{ color: 'var(--emerald)', fontWeight: 600 }}>
            {formatCurrency(row.amount)}
          </span>
        </div>
        {totalIncome > 0 && (
          <div style={{ marginTop: '4px', opacity: 0.8 }}>dari pemasukan bulan ini</div>
        )}
      </div>
    </div>
  );
}

interface AccountOption {
  id: string;
  name: string;
  color: string;
  type: string;
  balance: number;
}

interface AllocationCategory {
  id: string;
  name: string;
  color: string;
  kind?: string;
  accountId?: string | null;
  account?: { id: string; name: string; color: string; type: string } | null;
  allocationGroupId?: string | null;
  minimumSafeBalance?: number | null;
  allocationGroup?: { id: string; name: string; color: string; sortOrder: number } | null;
}

interface AllocationGroupRow {
  id: string;
  name: string;
  color: string;
  sortOrder: number;
  allocationCategoryIds: string[];
  totalBalance?: number;
}

interface PocketInfo {
  id: string;
  balance: number;
  displayBalance?: number;
  sharePercent?: number;
  monthIn: number;
  monthOut: number;
  accountBalance: number | null;
  difference: number | null;
}

export default function BudgetView() {
  const guardedFetch = useGuardedFetch();
  const { data: session, status } = useSession();
  const queryClient = useQueryClient();
  const companyId = (session?.user as { companyId?: string } | undefined)?.companyId || '';
  const [period, setPeriod] = useState(getCurrentPeriod());
  const [categories, setCategories] = useState<AllocationCategory[]>([]);
  const [groups, setGroups] = useState<AllocationGroupRow[]>([]);
  const [accounts, setAccounts] = useState<AccountOption[]>([]);
  const [rules, setRules] = useState<Record<string, number>>({});
  const [rulesDirty, setRulesDirty] = useState(false);
  const [pockets, setPockets] = useState<Record<string, PocketInfo>>({});
  const [totalIncome, setTotalIncome] = useState(0);
  const [isSaving, setIsSaving] = useState(false);
  const [isCatModalOpen, setIsCatModalOpen] = useState(false);
  const [isGroupModalOpen, setIsGroupModalOpen] = useState(false);
  const [isReorderMode, setIsReorderMode] = useState(false);
  const [catForm, setCatForm] = useState({
    id: '',
    name: '',
    color: '#64748b',
    accountId: '',
  });
  const [groupForm, setGroupForm] = useState({
    id: '',
    name: '',
    color: '#3b82f6',
    allocationCategoryIds: [] as string[],
  });
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const budgetQuery = useQuery({
    queryKey: financeQueryKeys.budget(companyId, period),
    enabled: status === 'authenticated' && !!companyId,
    queryFn: async () => {
      const [categoryRows, budgetPayload, dashboard, groupRows] = await Promise.all([
        fetchJson<AllocationCategory[]>('/api/allocation-categories'),
        fetchJson<
          | Array<{ allocationCategoryId: string; percentage: number }>
          | {
              budgets: Array<{ allocationCategoryId: string; percentage: number }>;
              pockets?: PocketInfo[];
              accounts?: AccountOption[];
            }
        >(`/api/budget?period=${period}`),
        fetchJson<{ totalIncome?: number }>('/api/dashboard'),
        fetchJson<AllocationGroupRow[]>('/api/allocation-groups'),
      ]);
      return { categoryRows, budgetPayload, dashboard, groupRows };
    },
    refetchInterval: rulesDirty ? false : 30_000,
  });

  useEffect(() => {
    if (!budgetQuery.data) return;
    const { categoryRows, budgetPayload, dashboard, groupRows } = budgetQuery.data;
    const budgetList = Array.isArray(budgetPayload)
      ? budgetPayload
      : budgetPayload.budgets || [];
    const pocketList = Array.isArray(budgetPayload)
      ? []
      : budgetPayload.pockets || [];
    const accountList = Array.isArray(budgetPayload)
      ? []
      : budgetPayload.accounts || [];
    const pocketMap: Record<string, PocketInfo> = {};
    pocketList.forEach((p) => {
      pocketMap[p.id] = p;
    });
    const nextRules: Record<string, number> = {};
    categoryRows.forEach((category) => {
      const budget = budgetList.find(
        (row) => row.allocationCategoryId === category.id
      );
      nextRules[category.id] = budget?.percentage ?? 0;
    });

    // These states also back editable and sortable UI, so the query snapshot seeds them.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCategories(categoryRows);
    setAccounts(accountList);
    setPockets(pocketMap);
    if (!rulesDirty) setRules(nextRules);
    setTotalIncome(dashboard.totalIncome || 0);
    setGroups(groupRows);
  }, [budgetQuery.data, rulesDirty]);

  useEffect(() => {
    if (!feedback) return;
    const timer = setTimeout(() => setFeedback(null), 4000);
    return () => clearTimeout(timer);
  }, [feedback]);

  const showFeedback = (type: 'success' | 'error', message: string) => {
    setFeedback({ type, message });
  };

  const fetchData = () => invalidateFinanceQueries(queryClient);

  const updatePercentage = (categoryId: string, value: string) => {
    let num = parseFloat(value);
    if (isNaN(num)) num = 0;
    if (num < 0) num = 0;
    if (num > 100) num = 100;
    setRulesDirty(true);
    setRules((prev) => ({ ...prev, [categoryId]: num }));
  };

  const handleSave = async () => {
    setIsSaving(true);
    setFeedback(null);
    try {
      const payload = Object.entries(rules)
        .filter(([allocationCategoryId]) => {
          const cat = categories.find((c) => c.id === allocationCategoryId);
          return cat?.kind !== 'UNALLOCATED';
        })
        .map(([allocationCategoryId, percentage]) => ({
          allocationCategoryId,
          percentage,
        }));

      const res = await fetch('/api/budget', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ period, allocations: payload }),
      });

      if (res.ok) {
        showFeedback('success', 'Pengaturan kantong berhasil disimpan');
        await fetchData();
        setRulesDirty(false);
      } else {
        const data = await res.json().catch(() => null);
        showFeedback('error', data?.error || 'Gagal menyimpan pengaturan kantong');
      }
    } catch (error) {
      console.error('Error saving budget:', error);
      showFeedback('error', 'Terjadi kesalahan saat menyimpan');
    } finally {
      setIsSaving(false);
    }
  };

  const isSystemPocket = (cat: AllocationCategory) => cat.kind === 'UNALLOCATED';
  const userCategories = categories.filter((c) => !isSystemPocket(c));

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!catForm.accountId) {
      showFeedback('error', 'Kantong wajib dikaitkan ke rekening');
      return;
    }
    try {
      const isEdit = !!catForm.id;
      const url = isEdit ? `/api/allocation-categories/${catForm.id}` : '/api/allocation-categories';
      const method = isEdit ? 'PUT' : 'POST';

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: catForm.name,
          color: catForm.color,
          accountId: catForm.accountId,
        }),
      });

      if (res.ok) {
        setIsCatModalOpen(false);
        setCatForm({
          id: '',
          name: '',
          color: '#64748b',
          accountId: '',
        });
        showFeedback('success', isEdit ? 'Kantong berhasil diperbarui' : 'Kantong berhasil ditambahkan');
        fetchData();
      } else {
        const data = await res.json().catch(() => null);
        showFeedback('error', data?.error || 'Gagal menyimpan kantong');
      }
    } catch (error) {
      console.error('Error saving category:', error);
      showFeedback('error', 'Gagal menyimpan kantong');
    }
  };

  const handleDeleteCategory = async (id: string) => {
    if (!confirm('Hapus kantong ini? Riwayat ledger kantong juga akan hilang.')) return;
    try {
      const res = await guardedFetch(`/api/allocation-categories/${id}`, { method: 'DELETE' });
      if (res.ok) {
        showFeedback('success', 'Kantong berhasil dihapus');
        fetchData();
      } else {
        const data = await res.json().catch(() => null);
        showFeedback('error', data?.error || 'Gagal menghapus kantong');
      }
    } catch (error) {
      console.error('Error deleting category:', error);
      showFeedback('error', 'Gagal menghapus kantong');
    }
  };

  const handleReorderCategories = async (next: AllocationCategory[]) => {
    setCategories(next);
    try {
      await fetch('/api/allocation-categories/reorder', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: next.map((c) => c.id) }),
      });
      await fetchData();
    } catch (error) {
      console.error('Error reordering kantong:', error);
      fetchData();
    }
  };

  const openGroupModal = (group?: AllocationGroupRow) => {
    if (group) {
      setGroupForm({
        id: group.id,
        name: group.name,
        color: group.color || '#3b82f6',
        allocationCategoryIds: group.allocationCategoryIds?.length
          ? [...group.allocationCategoryIds]
          : userCategories.filter((c) => c.allocationGroupId === group.id).map((c) => c.id),
      });
    } else {
      setGroupForm({ id: '', name: '', color: '#3b82f6', allocationCategoryIds: [] });
    }
    setIsGroupModalOpen(true);
  };

  const toggleGroupCategory = (categoryId: string) => {
    setGroupForm((prev) => {
      const has = prev.allocationCategoryIds.includes(categoryId);
      return {
        ...prev,
        allocationCategoryIds: has
          ? prev.allocationCategoryIds.filter((id) => id !== categoryId)
          : [...prev.allocationCategoryIds, categoryId],
      };
    });
  };

  const handleSaveGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (groupForm.allocationCategoryIds.length < 1) {
      showFeedback('error', 'Pilih minimal satu kantong');
      return;
    }
    try {
      const isEdit = !!groupForm.id;
      const res = await fetch(
        isEdit ? `/api/allocation-groups/${groupForm.id}` : '/api/allocation-groups',
        {
          method: isEdit ? 'PUT' : 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: groupForm.name,
            color: groupForm.color,
            allocationCategoryIds: groupForm.allocationCategoryIds,
          }),
        }
      );
      if (res.ok) {
        setIsGroupModalOpen(false);
        showFeedback('success', isEdit ? 'Grup berhasil diperbarui' : 'Grup berhasil dibuat');
        fetchData();
      } else {
        const data = await res.json().catch(() => null);
        showFeedback('error', data?.error || 'Gagal menyimpan grup');
      }
    } catch (error) {
      console.error('Error saving group:', error);
      showFeedback('error', 'Gagal menyimpan grup');
    }
  };

  const handleDeleteGroup = async (id: string) => {
    if (!confirm('Hapus grup ini? Kantong tetap ada (tanpa grup).')) return;
    try {
      const res = await guardedFetch(`/api/allocation-groups/${id}`, { method: 'DELETE' });
      if (res.ok) {
        showFeedback('success', 'Grup berhasil dihapus');
        fetchData();
      } else {
        const data = await res.json().catch(() => null);
        showFeedback('error', data?.error || 'Gagal menghapus grup');
      }
    } catch (error) {
      console.error('Error deleting group:', error);
      showFeedback('error', 'Gagal menghapus grup');
    }
  };

  const totalPercentage = userCategories.reduce(
    (sum, c) => sum + (rules[c.id] || 0),
    0
  );

  const ungroupedCategories = userCategories.filter((c) => !c.allocationGroupId);
  const groupsWithMembers = groups.map((g) => {
    const members = userCategories.filter((c) => c.allocationGroupId === g.id);
    const totalBalance = members.reduce(
      (s, c) => s + (pockets[c.id]?.displayBalance ?? pockets[c.id]?.balance ?? 0),
      0
    );
    return { ...g, members, totalBalance };
  });

  const renderPocketCard = (cat: AllocationCategory, idx?: number, nested = false) => {
    const percentage = rules[cat.id] || 0;
    const pocket = pockets[cat.id];
    const linkedAccountId = cat.accountId || cat.account?.id || null;
    const displayShare = pocket?.sharePercent ?? (percentage || 100);

    return (
      <div
        key={cat.id}
        className="glass-card budget-card"
        style={
          nested
            ? {
                padding: '12px 14px',
                background: 'var(--bg-secondary)',
              }
            : undefined
        }
      >
        <div className="budget-card-header">
          <div className="budget-category">
            <div
              className="budget-category-icon"
              style={{ background: `${cat.color}20`, color: cat.color }}
            >
              <Wallet size={20} />
            </div>
            <div>
              <div style={{ fontWeight: 500 }}>{cat.name}</div>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
                {cat.account?.name
                  ? `Rekening: ${cat.account.name} · bagian tampilan ~${displayShare.toFixed(0)}%`
                  : 'Belum dikaitkan ke rekening'}
              </div>
            </div>
          </div>
          <div
            style={{ display: 'flex', alignItems: 'center', gap: '8px' }}
            data-tour={idx === 0 ? 'budget-percent-input' : undefined}
          >
            <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>%</span>
            <input
              type="number"
              className="form-input"
              style={{ width: '80px', textAlign: 'right' }}
              value={percentage}
              onChange={(e) => updatePercentage(cat.id, e.target.value)}
              min="0"
              max="100"
              step="0.1"
              title="% alokasi (income + tampilan)"
            />
            <button
              className="btn-ghost"
              onClick={() => {
                setCatForm({
                  id: cat.id,
                  name: cat.name,
                  color: cat.color,
                  accountId: linkedAccountId || '',
                });
                setIsCatModalOpen(true);
              }}
            >
              <Edit2 size={16} />
            </button>
            <button
              className="btn-ghost"
              style={{ color: 'var(--rose)' }}
              onClick={() => handleDeleteCategory(cat.id)}
            >
              <Trash2 size={16} />
            </button>
          </div>
        </div>

        <div
          className="budget-amounts"
          style={{
            marginTop: '14px',
            paddingTop: '12px',
            borderTop: '1px solid var(--border)',
            display: 'flex',
            flexWrap: 'wrap',
            gap: '12px 20px',
          }}
        >
          <div>
            Saldo terkait:{' '}
            <span className="currency" style={{ fontWeight: 700, color: 'var(--blue)' }}>
              {formatCurrency(pocket?.displayBalance ?? pocket?.balance ?? 0)}
            </span>
          </div>
          <div style={{ color: 'var(--text-secondary)' }}>
            Pemasukan masuk:{' '}
            <span className="currency">{formatCurrency(pocket?.monthIn ?? 0)}</span>
          </div>
          <div style={{ color: 'var(--text-secondary)' }}>
            Keluar bulan ini:{' '}
            <span className="currency">{formatCurrency(pocket?.monthOut ?? 0)}</span>
          </div>
          {pocket?.accountBalance != null && (
            <div>
              Saldo rekening:{' '}
              <span className="currency">{formatCurrency(pocket.accountBalance)}</span>
            </div>
          )}
        </div>
      </div>
    );
  };

  const pieChartData = (() => {
    const rows = userCategories
      .map((c) => {
        const value = rules[c.id] || 0;
        return {
          name: c.name,
          value,
          color: c.color || '#64748b',
          amount: totalIncome * (value / 100),
        };
      })
      .filter((d) => d.value > 0);

    const remaining = Math.max(0, 100 - totalPercentage);
    if (remaining > 0.05) {
      rows.push({
        name: 'Belum dialokasi',
        value: remaining,
        color: UNALLOCATED_COLOR,
        amount: totalIncome * (remaining / 100),
      });
    }
    return rows;
  })();

  if (budgetQuery.isPending) {
    return <div style={{ padding: '40px', textAlign: 'center' }}>Memuat data...</div>;
  }

  if (budgetQuery.isError) {
    return (
      <div style={{ padding: '40px', textAlign: 'center' }}>
        Gagal memuat data anggaran.{' '}
        <button className="btn btn-secondary" onClick={() => budgetQuery.refetch()}>
          Coba lagi
        </button>
      </div>
    );
  }

  return (
    <div>
      <div style={{ display: 'flex', gap: '12px', alignItems: 'center', marginBottom: '24px', justifyContent: 'flex-end' }} data-tour="budget-header">
          <input
            type="month"
            className="form-input"
            value={period}
            onChange={(e) => {
              setRulesDirty(false);
              setPeriod(e.target.value);
            }}
          />
          <DashboardHeaderActions>
            <button
              className="btn btn-primary"
              data-tour="budget-save"
              onClick={handleSave}
              disabled={isSaving || totalPercentage > 100}
            >
              <Save size={18} />{' '}
              <span
                className="dashboard-header-action-label"
                data-mobile-label={isSaving ? 'Menyimpan…' : 'Simpan'}
              >
                {isSaving ? 'Menyimpan...' : 'Simpan Pengaturan'}
              </span>
            </button>
          </DashboardHeaderActions>
      </div>

      {feedback && (
        <>
          <div
            className={`alert ${feedback.type === 'success' ? 'alert-success' : 'alert-danger'}`}
            style={{ marginBottom: '16px' }}
          >
            {feedback.type === 'success' ? <CheckCircle size={18} /> : <AlertTriangle size={18} />}
            <span>{feedback.message}</span>
            <button
              type="button"
              className="btn-ghost"
              style={{ marginLeft: 'auto', padding: '2px' }}
              onClick={() => setFeedback(null)}
              aria-label="Tutup"
            >
              <X size={16} />
            </button>
          </div>
          <div className="toast-container">
            <div className={`toast ${feedback.type === 'success' ? 'toast-success' : 'toast-error'}`}>
              {feedback.type === 'success' ? (
                <CheckCircle size={18} color="var(--emerald)" />
              ) : (
                <AlertTriangle size={18} color="var(--rose)" />
              )}
              <span>{feedback.message}</span>
            </div>
          </div>
        </>
      )}

      <div
        className={`alert ${totalPercentage === 100 ? 'alert-success' : totalPercentage > 100 ? 'alert-danger' : 'alert-warning'}`}
        style={{ marginBottom: '24px' }}
        data-tour="budget-total"
      >
        {totalPercentage === 100 ? <CheckCircle size={20} /> : <AlertTriangle size={20} />}
        <div>
          <strong>Total % alokasi: {totalPercentage.toFixed(1)}%</strong>
          <p style={{ marginTop: '4px' }}>
            Persentase membagi income ke kantong. Jika beberapa kantong di satu rekening, saldo
            terkait ikut pecah menurut %. Multi-rekening: saran transfer mengikuti % setelah income
            masuk. Total tidak boleh &gt; 100%.
          </p>
        </div>
      </div>

      <PocketAdvancesPanel
        pockets={userCategories}
        balances={pockets}
        onChanged={fetchData}
      />

      <div className="two-col-grid two-col-grid--budget">
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', gap: '12px', flexWrap: 'wrap' }}>
            <h3 style={{ margin: 0 }}>Daftar Kantong</h3>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <button
                type="button"
                className={`btn btn-sm ${isReorderMode ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setIsReorderMode((v) => !v)}
              >
                {isReorderMode ? 'Selesai' : 'Edit Posisi'}
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => openGroupModal()}
                disabled={userCategories.length < 1}
              >
                <FolderOpen size={16} /> Buat Grup
              </button>
              <button
                className="btn btn-secondary btn-sm"
                data-tour="budget-add"
                onClick={() => {
                  setCatForm({
                    id: '',
                    name: '',
                    color: '#64748b',
                    accountId: accounts[0]?.id || '',
                  });
                  setIsCatModalOpen(true);
                }}
              >
                <Plus size={16} /> Tambah Kantong
              </button>
            </div>
          </div>
          {isReorderMode && (
            <p style={{ margin: '0 0 12px', fontSize: '0.8125rem', color: 'var(--text-secondary)' }}>
              Tarik ikon ⠿ di kiri kartu untuk mengubah urutan, lalu klik Selesai.
            </p>
          )}

          <div className="budget-grid" style={{ gridTemplateColumns: '1fr' }} data-tour="budget-pocket-list">
            {userCategories.length === 0 ? (
              <div className="empty-state glass-card">
                <p>Belum ada kantong. Tambahkan kantong dan kaitkan ke rekening.</p>
              </div>
            ) : isReorderMode ? (
              <SortableList
                items={userCategories}
                onReorder={handleReorderCategories}
                disabled={!isReorderMode}
                style={{ display: 'grid', gap: '12px' }}
                renderItem={(cat, idx) => renderPocketCard(cat, idx)}
              />
            ) : (
              <div style={{ display: 'grid', gap: '16px' }}>
                {groupsWithMembers.map((g) => (
                  <div
                    key={g.id}
                    className="glass-card"
                    style={{
                      padding: '16px 18px',
                      borderLeft: `3px solid ${g.color || '#3b82f6'}`,
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'flex-start',
                        gap: '12px',
                        marginBottom: '12px',
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <FolderOpen size={16} style={{ color: g.color || '#3b82f6', flexShrink: 0 }} />
                          <span style={{ fontWeight: 700 }}>{g.name}</span>
                          <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                            {g.members.length} kantong
                          </span>
                        </div>
                        <div
                          className="currency"
                          style={{
                            fontSize: '1.35rem',
                            fontWeight: 700,
                            marginTop: '6px',
                            color: g.totalBalance >= 0 ? 'var(--blue)' : 'var(--rose)',
                          }}
                        >
                          {formatCurrency(g.totalBalance)}
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: '4px', flexShrink: 0 }}>
                        <button className="btn-ghost" onClick={() => openGroupModal(g)} title="Edit grup">
                          <Edit2 size={16} />
                        </button>
                        <button
                          className="btn-ghost"
                          style={{ color: 'var(--rose)' }}
                          onClick={() => handleDeleteGroup(g.id)}
                          title="Hapus grup"
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </div>
                    <div style={{ display: 'grid', gap: '10px' }}>
                      {g.members.map((cat) => renderPocketCard(cat, undefined, true))}
                      {g.members.length === 0 && (
                        <p style={{ margin: 0, fontSize: '0.8125rem', color: 'var(--text-muted)' }}>
                          Belum ada kantong di grup ini.
                        </p>
                      )}
                    </div>
                  </div>
                ))}

                {ungroupedCategories.length > 0 && (
                  <div>
                    {groupsWithMembers.length > 0 && (
                      <h4
                        style={{
                          margin: '0 0 10px',
                          fontSize: '0.875rem',
                          color: 'var(--text-secondary)',
                          fontWeight: 600,
                        }}
                      >
                        Tanpa grup
                      </h4>
                    )}
                    <div style={{ display: 'grid', gap: '12px' }}>
                      {ungroupedCategories.map((cat) => renderPocketCard(cat))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        <div className="glass-card-static" style={{ padding: '16px 18px', alignSelf: 'start' }}>
          <h3
            style={{
              marginBottom: '10px',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              fontSize: '0.95rem',
            }}
          >
            <TrendingUp size={16} style={{ color: 'var(--emerald)' }} />
            Pemasukan Bulan Ini
          </h3>
          <div
            className="currency"
            style={{ color: 'var(--emerald)', fontSize: '1.35rem', fontWeight: 700, marginBottom: '4px' }}
          >
            {formatCurrency(totalIncome)}
          </div>
          <p style={{ margin: '0 0 14px', fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
            Estimasi pembagian mengikuti % kantong
          </p>

          <h4 style={{ marginBottom: '8px', fontSize: '0.8125rem', color: 'var(--text-secondary)' }}>
            Distribusi Persen
          </h4>
          <div style={{ height: '200px', width: '100%', position: 'relative' }}>
            {pieChartData.length > 0 ? (
              <>
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={pieChartData}
                      cx="50%"
                      cy="50%"
                      innerRadius={52}
                      outerRadius={78}
                      paddingAngle={3}
                      dataKey="value"
                      nameKey="name"
                      stroke="none"
                    >
                      {pieChartData.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={entry.color} />
                      ))}
                    </Pie>
                    <RechartsTooltip
                      content={<AllocationPieTooltip totalIncome={totalIncome} />}
                    />
                  </PieChart>
                </ResponsiveContainer>
                <div
                  style={{
                    position: 'absolute',
                    inset: 0,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    pointerEvents: 'none',
                  }}
                >
                  <div
                    style={{
                      fontSize: '0.7rem',
                      color: 'var(--text-secondary)',
                      textTransform: 'uppercase',
                      letterSpacing: '0.04em',
                    }}
                  >
                    Total
                  </div>
                  <div
                    style={{
                      fontSize: '1.1rem',
                      fontWeight: 700,
                      color:
                        totalPercentage === 100
                          ? 'var(--emerald)'
                          : totalPercentage > 100
                            ? 'var(--rose)'
                            : 'var(--amber, #f59e0b)',
                    }}
                  >
                    {totalPercentage.toFixed(0)}%
                  </div>
                </div>
              </>
            ) : (
              <div className="empty-state" style={{ padding: '24px 0', fontSize: '0.8125rem' }}>
                Belum ada alokasi persen
              </div>
            )}
          </div>

          {pieChartData.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '4px' }}>
              {pieChartData.map((row) => (
                <div
                  key={row.name}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '10px',
                    fontSize: '0.8125rem',
                  }}
                >
                  <span
                    style={{
                      width: 8,
                      height: 8,
                      borderRadius: '50%',
                      background: row.color,
                      flexShrink: 0,
                    }}
                  />
                  <span
                    style={{
                      flex: 1,
                      minWidth: 0,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                      color:
                        row.name === 'Belum dialokasi'
                          ? 'var(--text-secondary)'
                          : 'var(--text-primary)',
                    }}
                  >
                    {row.name}
                  </span>
                  <span style={{ fontWeight: 600, color: 'var(--text-secondary)', flexShrink: 0 }}>
                    {row.value.toFixed(1)}%
                  </span>
                  <span
                    className="currency"
                    style={{
                      fontWeight: 600,
                      color: 'var(--emerald)',
                      flexShrink: 0,
                      minWidth: '88px',
                      textAlign: 'right',
                      fontSize: '0.75rem',
                    }}
                  >
                    {formatCurrency(row.amount)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {isCatModalOpen && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ maxWidth: '520px' }}>
            <div className="modal-header">
              <h2>{catForm.id ? 'Edit Kantong' : 'Tambah Kantong'}</h2>
              <button className="btn-ghost" onClick={() => setIsCatModalOpen(false)}>
                <X size={20} />
              </button>
            </div>
            <form onSubmit={handleSaveCategory}>
              <div className="modal-body">
                <div className="form-group">
                  <label className="form-label">Nama Kantong</label>
                  <input
                    type="text"
                    className="form-input"
                    value={catForm.name}
                    onChange={(e) => setCatForm({ ...catForm, name: e.target.value })}
                    placeholder="Mis. Operasional, Tabungan, Gaji"
                    required
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Warna</label>
                  <input
                    type="color"
                    className="form-input"
                    value={catForm.color}
                    onChange={(e) => setCatForm({ ...catForm, color: e.target.value })}
                    style={{ height: '44px', padding: '4px' }}
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Rekening (wajib)</label>
                  <select
                    className="form-select"
                    value={catForm.accountId}
                    onChange={(e) => setCatForm({ ...catForm, accountId: e.target.value })}
                    required
                  >
                    <option value="">Pilih rekening</option>
                    {accounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name} ({formatCurrency(a.balance)})
                      </option>
                    ))}
                  </select>
                  <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '6px' }}>
                    Set % di daftar kantong untuk membagi income (dan pecahan tampilan jika banyak
                    kantong di rekening yang sama). Pengeluaran dari rekening ini otomatis masuk
                    kantong terkait.
                  </p>
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setIsCatModalOpen(false)}>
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
              <h2>{groupForm.id ? 'Edit Grup' : 'Buat Grup Kantong'}</h2>
              <button className="btn-ghost" onClick={() => setIsGroupModalOpen(false)}>
                <X size={20} />
              </button>
            </div>
            <form onSubmit={handleSaveGroup}>
              <div className="modal-body">
                <p style={{ margin: '0 0 16px', fontSize: '0.8125rem', color: 'var(--text-secondary)' }}>
                  Grup hanya untuk tampilan. Saldo grup = jumlah saldo terkait kantong anggota. Tidak
                  mengubah aturan %.
                </p>
                <div className="form-group">
                  <label className="form-label">Nama Grup</label>
                  <input
                    type="text"
                    className="form-input"
                    value={groupForm.name}
                    onChange={(e) => setGroupForm({ ...groupForm, name: e.target.value })}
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
                    onChange={(e) => setGroupForm({ ...groupForm, color: e.target.value })}
                    style={{ height: '44px', padding: '4px' }}
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Kantong anggota</label>
                  <div style={{ display: 'grid', gap: '8px' }}>
                    {userCategories.map((c) => {
                      const checked = groupForm.allocationCategoryIds.includes(c.id);
                      const otherGroup =
                        c.allocationGroupId && c.allocationGroupId !== groupForm.id
                          ? c.allocationGroup?.name || 'grup lain'
                          : null;
                      return (
                        <label
                          key={c.id}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '10px',
                            padding: '10px 12px',
                            background: 'var(--bg-secondary)',
                            borderRadius: '8px',
                            cursor: 'pointer',
                          }}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleGroupCategory(c.id)}
                          />
                          <span style={{ flex: 1 }}>
                            {c.name}
                            <span
                              style={{
                                marginLeft: '8px',
                                fontSize: '0.75rem',
                                color: 'var(--text-muted)',
                              }}
                            >
                              {formatCurrency(
                                pockets[c.id]?.displayBalance ?? pockets[c.id]?.balance ?? 0
                              )}
                              {otherGroup ? ` · sekarang di ${otherGroup}` : ''}
                            </span>
                          </span>
                        </label>
                      );
                    })}
                  </div>
                  {groupForm.allocationCategoryIds.length < 1 && (
                    <p style={{ margin: '8px 0 0', fontSize: '0.75rem', color: 'var(--rose)' }}>
                      Pilih minimal satu kantong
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
                  disabled={groupForm.allocationCategoryIds.length < 1}
                >
                  Simpan
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
