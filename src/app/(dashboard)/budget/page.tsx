'use client';

import { useState, useEffect } from 'react';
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
} from 'lucide-react';
import { formatCurrency, getCurrentPeriod } from '@/lib/utils';
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip as RechartsTooltip } from 'recharts';
import SortableList from '@/components/SortableList';

interface AccountOption {
  id: string;
  name: string;
  color: string;
  type: string;
  balance: number;
}

interface ExpenseCategoryOption {
  id: string;
  name: string;
  color: string;
  type: string;
}

interface AllocationCategory {
  id: string;
  name: string;
  color: string;
  accountId?: string | null;
  account?: { id: string; name: string; color: string; type: string } | null;
  expenseCategories?: ExpenseCategoryOption[];
  expenseCategoryIds?: string[];
}

interface PocketInfo {
  id: string;
  balance: number;
  monthIn: number;
  monthOut: number;
  accountBalance: number | null;
  difference: number | null;
}

export default function BudgetPage() {
  const [period, setPeriod] = useState(getCurrentPeriod());
  const [categories, setCategories] = useState<AllocationCategory[]>([]);
  const [accounts, setAccounts] = useState<AccountOption[]>([]);
  const [expenseCategories, setExpenseCategories] = useState<ExpenseCategoryOption[]>([]);
  const [rules, setRules] = useState<Record<string, number>>({});
  const [pockets, setPockets] = useState<Record<string, PocketInfo>>({});
  const [totalIncome, setTotalIncome] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isCatModalOpen, setIsCatModalOpen] = useState(false);
  const [isReorderMode, setIsReorderMode] = useState(false);
  const [catForm, setCatForm] = useState({
    id: '',
    name: '',
    color: '#64748b',
    accountId: '',
    expenseCategoryIds: [] as string[],
  });
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  useEffect(() => {
    fetchData();
  }, [period]);

  useEffect(() => {
    if (!feedback) return;
    const timer = setTimeout(() => setFeedback(null), 4000);
    return () => clearTimeout(timer);
  }, [feedback]);

  const showFeedback = (type: 'success' | 'error', message: string) => {
    setFeedback({ type, message });
  };

  const fetchData = async () => {
    setIsLoading(true);
    try {
      const [catRes, budgetRes, dashRes, expCatRes] = await Promise.all([
        fetch('/api/allocation-categories'),
        fetch(`/api/budget?period=${period}`),
        fetch('/api/dashboard'),
        fetch('/api/categories?type=EXPENSE'),
      ]);

      if (catRes.ok) {
        const catData: AllocationCategory[] = await catRes.json();
        setCategories(catData);

        if (budgetRes.ok) {
          const budgetPayload = await budgetRes.json();
          const budgetList = Array.isArray(budgetPayload)
            ? budgetPayload
            : budgetPayload.budgets || [];
          const pocketList: PocketInfo[] = Array.isArray(budgetPayload)
            ? []
            : budgetPayload.pockets || [];
          const accountList: AccountOption[] = Array.isArray(budgetPayload)
            ? []
            : budgetPayload.accounts || [];

          setAccounts(accountList);

          const pocketMap: Record<string, PocketInfo> = {};
          pocketList.forEach((p) => {
            pocketMap[p.id] = p;
          });
          setPockets(pocketMap);

          const nextRules: Record<string, number> = {};
          catData.forEach((c) => {
            const b = budgetList.find(
              (row: { allocationCategoryId: string }) => row.allocationCategoryId === c.id
            );
            nextRules[c.id] = b?.percentage ?? 0;
          });
          setRules(nextRules);
        }
      }

      if (dashRes.ok) {
        const dashData = await dashRes.json();
        setTotalIncome(dashData.totalIncome || 0);
      }

      if (expCatRes.ok) {
        setExpenseCategories(await expCatRes.json());
      }
    } catch (error) {
      console.error('Error fetching data:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const updatePercentage = (categoryId: string, value: string) => {
    let num = parseFloat(value);
    if (isNaN(num)) num = 0;
    if (num < 0) num = 0;
    if (num > 100) num = 100;
    setRules((prev) => ({ ...prev, [categoryId]: num }));
  };

  const handleSave = async () => {
    setIsSaving(true);
    setFeedback(null);
    try {
      const payload = Object.entries(rules).map(([allocationCategoryId, percentage]) => ({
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
        fetchData();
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

  const toggleExpenseCategory = (id: string) => {
    setCatForm((prev) => {
      const exists = prev.expenseCategoryIds.includes(id);
      return {
        ...prev,
        expenseCategoryIds: exists
          ? prev.expenseCategoryIds.filter((x) => x !== id)
          : [...prev.expenseCategoryIds, id],
      };
    });
  };

  const takenExpenseIds = new Set(
    categories
      .filter((c) => c.id !== catForm.id)
      .flatMap((c) => c.expenseCategoryIds || c.expenseCategories?.map((e) => e.id) || [])
  );

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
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
          accountId: catForm.accountId || null,
          expenseCategoryIds: catForm.expenseCategoryIds,
        }),
      });

      if (res.ok) {
        setIsCatModalOpen(false);
        setCatForm({ id: '', name: '', color: '#64748b', accountId: '', expenseCategoryIds: [] });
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
      const res = await fetch(`/api/allocation-categories/${id}`, { method: 'DELETE' });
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
    } catch (error) {
      console.error('Error reordering kantong:', error);
      fetchData();
    }
  };

  const totalPercentage = Object.values(rules).reduce((sum, val) => sum + (val || 0), 0);

  const pieChartData = categories
    .map((c) => ({
      name: c.name,
      value: rules[c.id] || 0,
      color: c.color,
    }))
    .filter((d) => d.value > 0);

  if (isLoading) {
    return <div style={{ padding: '40px', textAlign: 'center' }}>Memuat data...</div>;
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Kantong Alokasi</h1>
          <p className="page-subtitle">
            Kantong virtual naik saat pemasukan, turun saat pengeluaran. Rekening = uang nyata.
          </p>
        </div>
        <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
          <input
            type="month"
            className="form-input"
            value={period}
            onChange={(e) => setPeriod(e.target.value)}
          />
          <button
            className="btn btn-primary"
            onClick={handleSave}
            disabled={isSaving || totalPercentage > 100}
          >
            <Save size={18} /> {isSaving ? 'Menyimpan...' : 'Simpan Pengaturan'}
          </button>
        </div>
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
      >
        {totalPercentage === 100 ? <CheckCircle size={20} /> : <AlertTriangle size={20} />}
        <div>
          <strong>Total kantong persen: {totalPercentage.toFixed(1)}%</strong>
          <p style={{ marginTop: '4px' }}>
            Setiap pemasukan otomatis dibagi ke kantong sesuai persen. Total tidak boleh &gt; 100%.
          </p>
        </div>
      </div>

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
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  setCatForm({ id: '', name: '', color: '#64748b', accountId: '', expenseCategoryIds: [] });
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

          <div className="budget-grid" style={{ gridTemplateColumns: '1fr' }}>
            {categories.length === 0 ? (
              <div className="empty-state glass-card">
                <p>Belum ada kantong. Tambahkan kantong sesuai kebutuhan bisnis Anda.</p>
              </div>
            ) : (
              <SortableList
                items={categories}
                onReorder={handleReorderCategories}
                disabled={!isReorderMode}
                style={{ display: 'grid', gap: '12px' }}
                renderItem={(cat) => {
                  const percentage = rules[cat.id] || 0;
                  const pocket = pockets[cat.id];
                  const linkedAccountId = cat.accountId || cat.account?.id || null;
                  const linkedExpenses = cat.expenseCategories || [];

                  return (
                    <div className="glass-card budget-card">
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
                                ? `Rekening: ${cat.account.name}`
                                : 'Belum dikaitkan ke rekening'}
                            </div>
                            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                              {linkedExpenses.length > 0
                                ? `Pengeluaran: ${linkedExpenses.map((e) => e.name).join(', ')}`
                                : 'Belum dikaitkan ke kategori pengeluaran'}
                            </div>
                          </div>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <input
                            type="number"
                            className="form-input"
                            style={{ width: '80px', textAlign: 'right' }}
                            value={percentage}
                            onChange={(e) => updatePercentage(cat.id, e.target.value)}
                            min="0"
                            max="100"
                            step="0.1"
                          />
                          <span style={{ fontWeight: 600 }}>%</span>
                          <button
                            className="btn-ghost"
                            onClick={() => {
                              setCatForm({
                                id: cat.id,
                                name: cat.name,
                                color: cat.color,
                                accountId: linkedAccountId || '',
                                expenseCategoryIds:
                                  cat.expenseCategoryIds ||
                                  cat.expenseCategories?.map((e) => e.id) ||
                                  [],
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
                          Saldo kantong:{' '}
                          <span className="currency" style={{ fontWeight: 700, color: 'var(--blue)' }}>
                            {formatCurrency(pocket?.balance ?? 0)}
                          </span>
                        </div>
                        <div style={{ color: 'var(--text-secondary)' }}>
                          Masuk bulan ini:{' '}
                          <span className="currency">{formatCurrency(pocket?.monthIn ?? 0)}</span>
                        </div>
                        <div style={{ color: 'var(--text-secondary)' }}>
                          Keluar bulan ini:{' '}
                          <span className="currency">{formatCurrency(pocket?.monthOut ?? 0)}</span>
                        </div>
                        {pocket?.accountBalance != null && (
                          <>
                            <div>
                              Saldo rekening:{' '}
                              <span className="currency">{formatCurrency(pocket.accountBalance)}</span>
                            </div>
                            <div
                              style={{
                                color: (pocket.difference ?? 0) >= 0 ? 'var(--emerald)' : 'var(--rose)',
                              }}
                            >
                              Selisih rekening−kantong:{' '}
                              <span className="currency">
                                {(pocket.difference ?? 0) >= 0 ? '+' : ''}
                                {formatCurrency(pocket.difference ?? 0)}
                              </span>
                            </div>
                          </>
                        )}
                      </div>
                    </div>
                  );
                }}
              />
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
            Omzet Bulan Ini
          </h3>
          <div
            className="currency"
            style={{ color: 'var(--emerald)', fontSize: '1.35rem', fontWeight: 700, marginBottom: '14px' }}
          >
            {formatCurrency(totalIncome)}
          </div>

          <h4 style={{ marginBottom: '8px', fontSize: '0.8125rem', color: 'var(--text-secondary)' }}>
            Distribusi Persen
          </h4>
          <div style={{ height: '160px', width: '100%' }}>
            {pieChartData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={pieChartData}
                    cx="50%"
                    cy="50%"
                    innerRadius={36}
                    outerRadius={58}
                    paddingAngle={2}
                    dataKey="value"
                    stroke="none"
                  >
                    {pieChartData.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={entry.color} />
                    ))}
                  </Pie>
                  <RechartsTooltip
                    formatter={(value) => [`${value ?? 0}%`, 'Persentase']}
                    contentStyle={{ background: 'var(--bg-tertiary)', border: '1px solid var(--border)' }}
                  />
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <div className="empty-state" style={{ padding: '24px 0', fontSize: '0.8125rem' }}>
                Belum ada alokasi persen
              </div>
            )}
          </div>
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
                  <label className="form-label">Rekening nyata (Opsional)</label>
                  <select
                    className="form-select"
                    value={catForm.accountId}
                    onChange={(e) => setCatForm({ ...catForm, accountId: e.target.value })}
                  >
                    <option value="">Tidak dikaitkan</option>
                    {accounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name} ({formatCurrency(a.balance)})
                      </option>
                    ))}
                  </select>
                  <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '6px' }}>
                    Bandingkan saldo kantong virtual dengan saldo rekening fisik.
                  </p>
                </div>
                <div className="form-group">
                  <label className="form-label">Kategori Pengeluaran (bisa banyak)</label>
                  {expenseCategories.length === 0 ? (
                    <p style={{ fontSize: '0.875rem', color: 'var(--text-muted)', margin: 0 }}>
                      Belum ada kategori pengeluaran.
                    </p>
                  ) : (
                    <div
                      style={{
                        maxHeight: '200px',
                        overflowY: 'auto',
                        border: '1px solid var(--border)',
                        borderRadius: '8px',
                        padding: '8px',
                        display: 'grid',
                        gap: '4px',
                      }}
                    >
                      {expenseCategories.map((ec) => {
                        const taken = takenExpenseIds.has(ec.id);
                        const checked = catForm.expenseCategoryIds.includes(ec.id);
                        return (
                          <label
                            key={ec.id}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: '10px',
                              padding: '8px 10px',
                              borderRadius: '6px',
                              cursor: taken ? 'not-allowed' : 'pointer',
                              opacity: taken ? 0.45 : 1,
                              background: checked ? 'var(--bg-secondary)' : 'transparent',
                            }}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={taken}
                              onChange={() => toggleExpenseCategory(ec.id)}
                            />
                            <span
                              style={{
                                width: '8px',
                                height: '8px',
                                borderRadius: '50%',
                                background: ec.color || '#64748b',
                                flexShrink: 0,
                              }}
                            />
                            <span style={{ fontSize: '0.875rem' }}>
                              {ec.name}
                              {taken ? ' (sudah di kantong lain)' : ''}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  )}
                  <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '6px' }}>
                    Pengeluaran kategori ini otomatis mengurangi saldo kantong.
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
    </div>
  );
}
