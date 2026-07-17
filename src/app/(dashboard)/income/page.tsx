'use client';

import { useState, useEffect } from 'react';
import { Plus, Search, Edit2, Trash2, X, TrendingUp, Calendar, Filter } from 'lucide-react';
import { formatCurrency, formatDate } from '@/lib/utils';
import CurrencyInput from '@/components/CurrencyInput';
import ProductTour from '@/components/ProductTour';
import { useGuardedFetch } from '@/components/TwoFactorSensitiveProvider';

interface Category {
  id: string;
  name: string;
  color: string;
}

interface Account {
  id: string;
  name: string;
  type: string;
  balance: number;
  lockedByPlanLimit?: boolean;
}

interface Transaction {
  id: string;
  date: string;
  description: string;
  amount: number;
  category: Category;
  account?: { id: string; name: string } | null;
}

export default function IncomePage() {
  const guardedFetch = useGuardedFetch();
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  
  const [formData, setFormData] = useState({
    id: '',
    date: new Date().toISOString().split('T')[0],
    categoryId: '',
    accountId: '',
    amount: '',
    description: ''
  });

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    setIsLoading(true);
    try {
      const [txRes, catRes, accRes] = await Promise.all([
        fetch('/api/transactions?type=INCOME'),
        fetch('/api/categories?type=INCOME'),
        fetch('/api/accounts')
      ]);
      if (txRes.ok && catRes.ok && accRes.ok) {
        const txData = await txRes.json();
        const catData = await catRes.json();
        const accData = await accRes.json();
        setTransactions(txData.transactions || []);
        setCategories(catData);
        setAccounts(accData);
      }
    } catch (error) {
      console.error('Error fetching data:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const isEdit = !!formData.id;
      const url = isEdit ? `/api/transactions/${formData.id}` : '/api/transactions';
      const method = isEdit ? 'PUT' : 'POST';
      
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...formData,
          type: 'INCOME'
        })
      });

      if (res.ok) {
        setIsModalOpen(false);
        setFormData({ id: '', date: new Date().toISOString().split('T')[0], categoryId: '', accountId: accounts[0]?.id || '', amount: '', description: '' });
        fetchData();
      }
    } catch (error) {
      console.error('Error saving transaction:', error);
    }
  };

  const handleDelete = async (id: string) => {
    if (confirm('Apakah Anda yakin ingin menghapus transaksi ini?')) {
      try {
        const res = await guardedFetch(`/api/transactions/${id}`, { method: 'DELETE' });
        if (res.ok) fetchData();
      } catch (error) {
        console.error('Error deleting transaction:', error);
      }
    }
  };

  const filteredTransactions = transactions.filter(tx => 
    tx.description.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const totalIncome = transactions.reduce((sum, tx) => sum + tx.amount, 0);

  return (
    <div>
      <ProductTour phase="INCOME" />
      <div className="page-header" data-tour="income-header">
        <div>
          <h1 className="page-title">Pemasukan</h1>
          <p className="page-subtitle">Kelola semua pemasukan perusahaan</p>
        </div>
        <button 
          className="btn btn-primary"
          data-tour="income-add"
          onClick={() => {
            setFormData({ id: '', date: new Date().toISOString().split('T')[0], categoryId: '', accountId: accounts[0]?.id || '', amount: '', description: '' });
            setIsModalOpen(true);
          }}
        >
          <Plus size={18} /> Tambah Pemasukan
        </button>
      </div>

      <div className="stats-grid" style={{ marginBottom: '24px' }} data-tour="income-stats">
        <div className="glass-card stat-card emerald">
          <div className="stat-card-label">Total Pemasukan</div>
          <div className="stat-card-value currency" style={{ color: 'var(--emerald)' }}>
            {formatCurrency(totalIncome)}
          </div>
        </div>
        <div className="glass-card stat-card">
          <div className="stat-card-label">Jumlah Transaksi</div>
          <div className="stat-card-value">{transactions.length}</div>
        </div>
      </div>

      <div className="filter-bar" data-tour="income-search">
        <div className="search-wrapper">
          <Search size={18} />
          <input 
            type="text" 
            className="search-input" 
            placeholder="Cari transaksi..." 
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>
      </div>

      <div className="table-container glass-card-static" data-tour="income-list">
        {isLoading ? (
          <div style={{ padding: '40px', textAlign: 'center' }}>Memuat data...</div>
        ) : filteredTransactions.length > 0 ? (
          <table className="data-table">
            <thead>
              <tr>
                <th>Tanggal</th>
                <th>Deskripsi</th>
                <th>Kategori</th>
                <th>Rekening</th>
                <th style={{ textAlign: 'right' }}>Jumlah</th>
                <th style={{ width: '100px', textAlign: 'center' }}>Aksi</th>
              </tr>
            </thead>
            <tbody>
              {filteredTransactions.map(tx => (
                <tr key={tx.id}>
                  <td>{formatDate(tx.date)}</td>
                  <td style={{ fontWeight: 500 }}>{tx.description}</td>
                  <td>
                    <span className="badge" style={{ background: `${tx.category.color}20`, color: tx.category.color }}>
                      {tx.category.name}
                    </span>
                  </td>
                  <td style={{ fontSize: '0.8125rem', color: 'var(--text-secondary)' }}>
                    {tx.account?.name || '-'}
                  </td>
                  <td style={{ textAlign: 'right', fontWeight: 600, color: 'var(--emerald)' }} className="currency">
                    +{formatCurrency(tx.amount)}
                  </td>
                  <td style={{ textAlign: 'center' }}>
                    <button 
                      className="btn-ghost" 
                      onClick={() => {
                        setFormData({
                          id: tx.id,
                          date: tx.date.split('T')[0],
                          categoryId: tx.category.id,
                          accountId: tx.account?.id || '',
                          amount: tx.amount.toString(),
                          description: tx.description
                        });
                        setIsModalOpen(true);
                      }}
                    >
                      <Edit2 size={16} />
                    </button>
                    <button className="btn-ghost" style={{ color: 'var(--rose)' }} onClick={() => handleDelete(tx.id)}>
                      <Trash2 size={16} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <div className="empty-state">
            <TrendingUp className="empty-state-icon" />
            <h3>Belum ada transaksi</h3>
            <p>Mulai tambahkan transaksi pemasukan pertama Anda.</p>
          </div>
        )}
      </div>

      {isModalOpen && (
        <div className="modal-overlay">
          <div className="modal-content">
            <div className="modal-header">
              <h2>{formData.id ? 'Edit Pemasukan' : 'Tambah Pemasukan Baru'}</h2>
              <button className="btn-ghost" onClick={() => setIsModalOpen(false)}><X size={20} /></button>
            </div>
            <form onSubmit={handleSubmit}>
              <div className="modal-body">
                <div className="form-group">
                  <label className="form-label">Tanggal</label>
                  <input 
                    type="date" 
                    className="form-input" 
                    value={formData.date}
                    onChange={(e) => setFormData({...formData, date: e.target.value})}
                    required
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Kategori</label>
                  <select 
                    className="form-select" 
                    value={formData.categoryId}
                    onChange={(e) => setFormData({...formData, categoryId: e.target.value})}
                    required
                  >
                    <option value="">Pilih Kategori</option>
                    {categories.map(c => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">Rekening Tujuan</label>
                  <select 
                    className="form-select" 
                    value={formData.accountId}
                    onChange={(e) => setFormData({...formData, accountId: e.target.value})}
                    required
                  >
                    <option value="">Pilih Rekening</option>
                    {accounts.map(a => (
                      <option key={a.id} value={a.id} disabled={!!a.lockedByPlanLimit}>
                        {a.name}{a.lockedByPlanLimit ? ' (terkunci)' : ''}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">Jumlah (Rp)</label>
                  <CurrencyInput
                    className="form-input"
                    value={formData.amount}
                    onValueChange={(amount) => setFormData({ ...formData, amount })}
                    placeholder="0"
                    required
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Deskripsi</label>
                  <input 
                    type="text" 
                    className="form-input" 
                    value={formData.description}
                    onChange={(e) => setFormData({...formData, description: e.target.value})}
                    placeholder="Keterangan transaksi"
                    required
                  />
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setIsModalOpen(false)}>Batal</button>
                <button type="submit" className="btn btn-primary">Simpan</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
