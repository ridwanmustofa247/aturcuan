'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useSession } from 'next-auth/react';
import { Download, FileText, FileSpreadsheet } from 'lucide-react';
import { formatCurrency, formatPeriod, getCurrentPeriod } from '@/lib/utils';
import DashboardHeaderActions from '@/components/DashboardHeaderActions';
import { useSubscriptionCapabilities } from '@/components/SubscriptionCapabilitiesProvider';
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip as RechartsTooltip, ResponsiveContainer, Legend } from 'recharts';
import { fetchJson, financeQueryKeys } from '@/lib/web-query';

interface ReportData {
  incomeByCategory: { name: string; amount: number }[];
  expenseByCategory: { name: string; amount: number }[];
  totalIncome: number;
  totalExpense: number;
  profit: number;
  monthlyTrend: { month: string; income: number; expense: number }[];
}

export default function ReportsPage() {
  const { data: session } = useSession();
  const user = session?.user as
    | { companyName?: string | null; companyId?: string | null }
    | undefined;
  const { features } = useSubscriptionCapabilities();
  const canExport = features.export_reports;
  const companyName = user?.companyName;

  const [activeTab, setActiveTab] = useState<'income-statement' | 'cash-flow'>('income-statement');
  const [period, setPeriod] = useState(getCurrentPeriod());
  const [isExporting, setIsExporting] = useState<'pdf' | 'excel' | null>(null);
  const companyId = user?.companyId || null;
  const reportQuery = useQuery({
    queryKey: financeQueryKeys.reports(
      companyId || 'none',
      period,
      activeTab
    ),
    enabled: Boolean(companyId),
    queryFn: () =>
      fetchJson<ReportData>(
        `/api/reports?period=${period}&type=${activeTab}`
      ),
  });
  const data = reportQuery.data || null;
  const isLoading = reportQuery.isPending;

  const handleExportPDF = async () => {
    if (!canExport) {
      alert('Export laporan hanya tersedia di paket Starter ke atas. Upgrade di halaman Langganan.');
      return;
    }
    if (!data) {
      alert('Data laporan belum siap. Coba lagi setelah laporan selesai dimuat.');
      return;
    }
    setIsExporting('pdf');
    try {
      const { exportReportPdf } = await import('@/lib/reports/export');
      exportReportPdf({ data, period, type: activeTab, companyName });
    } catch (error) {
      console.error('Export PDF failed:', error);
      alert('Gagal mengekspor PDF. Silakan coba lagi.');
    } finally {
      setIsExporting(null);
    }
  };

  const handleExportExcel = async () => {
    if (!canExport) {
      alert('Export laporan hanya tersedia di paket Starter ke atas. Upgrade di halaman Langganan.');
      return;
    }
    if (!data) {
      alert('Data laporan belum siap. Coba lagi setelah laporan selesai dimuat.');
      return;
    }
    setIsExporting('excel');
    try {
      const { exportReportExcel } = await import('@/lib/reports/export');
      exportReportExcel({ data, period, type: activeTab, companyName });
    } catch (error) {
      console.error('Export Excel failed:', error);
      alert('Gagal mengekspor Excel. Silakan coba lagi.');
    } finally {
      setIsExporting(null);
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Laporan Keuangan</h1>
          <p className="page-subtitle">Generate dan export laporan untuk periode {formatPeriod(period)}</p>
        </div>
        <DashboardHeaderActions>
          <details className="dashboard-header-menu">
            <summary className="btn btn-secondary" aria-label="Pilihan export laporan">
              <Download size={18} /> <span className="dashboard-header-action-label">Export</span>
            </summary>
            <div className="dashboard-header-menu-popover">
              {!canExport && (
                <Link href="/billing" className="dashboard-header-menu-item">
                  Upgrade untuk export
                </Link>
              )}
              <button
                type="button"
                className="dashboard-header-menu-item"
                onClick={(event) => {
                  event.currentTarget.closest('details')?.removeAttribute('open');
                  void handleExportPDF();
                }}
                disabled={!canExport || !data || isExporting !== null}
              >
                <FileText size={17} /> {isExporting === 'pdf' ? 'Menyiapkan PDF…' : 'Export PDF'}
              </button>
              <button
                type="button"
                className="dashboard-header-menu-item"
                onClick={(event) => {
                  event.currentTarget.closest('details')?.removeAttribute('open');
                  void handleExportExcel();
                }}
                disabled={!canExport || !data || isExporting !== null}
              >
                <FileSpreadsheet size={17} /> {isExporting === 'excel' ? 'Menyiapkan Excel…' : 'Export Excel'}
              </button>
            </div>
          </details>
        </DashboardHeaderActions>
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px' }}>
        <div className="tabs">
          <button 
            className={`tab ${activeTab === 'income-statement' ? 'active' : ''}`}
            onClick={() => setActiveTab('income-statement')}
          >
            Laba Rugi
          </button>
          <button 
            className={`tab ${activeTab === 'cash-flow' ? 'active' : ''}`}
            onClick={() => setActiveTab('cash-flow')}
          >
            Arus Kas
          </button>
        </div>
        
        <input 
          type="month" 
          className="form-input" 
          value={period}
          onChange={(e) => setPeriod(e.target.value)}
        />
      </div>

      {reportQuery.isError ? (
        <div className="alert alert-danger">
          {reportQuery.error.message || 'Gagal memuat laporan.'}
          <button
            className="btn btn-secondary btn-sm"
            style={{ marginLeft: '12px' }}
            onClick={() => reportQuery.refetch()}
          >
            Coba lagi
          </button>
        </div>
      ) : isLoading || !data ? (
        <div className="glass-card-static" style={{ padding: '60px', textAlign: 'center' }}>
          Memuat laporan...
        </div>
      ) : activeTab === 'income-statement' ? (
        <div className="glass-card-static" style={{ padding: '32px' }}>
          <div style={{ textAlign: 'center', marginBottom: '32px' }}>
            <h2 style={{ fontSize: '1.5rem', fontWeight: 700, marginBottom: '8px' }}>Laporan Laba Rugi</h2>
            <p style={{ color: 'var(--text-secondary)' }}>Periode: {formatPeriod(period)}</p>
          </div>

          <table className="report-table">
            <thead>
              <tr>
                <th>Deskripsi</th>
                <th style={{ textAlign: 'right' }}>Jumlah</th>
              </tr>
            </thead>
            <tbody>
              {/* PENDAPATAN */}
              <tr>
                <td colSpan={2} style={{ fontWeight: 600, color: 'var(--emerald)', paddingTop: '24px' }}>PENDAPATAN</td>
              </tr>
              {data.incomeByCategory.length > 0 ? (
                data.incomeByCategory.map((item, i) => (
                  <tr key={`inc-${i}`}>
                    <td className="indent">{item.name}</td>
                    <td style={{ textAlign: 'right' }} className="currency">{formatCurrency(item.amount)}</td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td className="indent" style={{ color: 'var(--text-tertiary)' }}>Tidak ada pendapatan</td>
                  <td style={{ textAlign: 'right' }}>Rp0</td>
                </tr>
              )}
              <tr className="total-row">
                <td>Total Pendapatan</td>
                <td style={{ textAlign: 'right', color: 'var(--emerald)' }} className="currency">{formatCurrency(data.totalIncome)}</td>
              </tr>

              {/* PENGELUARAN */}
              <tr>
                <td colSpan={2} style={{ fontWeight: 600, color: 'var(--rose)', paddingTop: '24px' }}>PENGELUARAN BEBAN</td>
              </tr>
              {data.expenseByCategory.length > 0 ? (
                data.expenseByCategory.map((item, i) => (
                  <tr key={`exp-${i}`}>
                    <td className="indent">{item.name}</td>
                    <td style={{ textAlign: 'right' }} className="currency">{formatCurrency(item.amount)}</td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td className="indent" style={{ color: 'var(--text-tertiary)' }}>Tidak ada pengeluaran</td>
                  <td style={{ textAlign: 'right' }}>Rp0</td>
                </tr>
              )}
              <tr className="total-row">
                <td>Total Pengeluaran</td>
                <td style={{ textAlign: 'right', color: 'var(--rose)' }} className="currency">{formatCurrency(data.totalExpense)}</td>
              </tr>

              {/* LABA RUGI BERSIH */}
              <tr className="total-row" style={{ backgroundColor: 'var(--surface)', borderTop: '2px solid var(--border)' }}>
                <td style={{ fontSize: '1.125rem', paddingTop: '16px', paddingBottom: '16px' }}>LABA / RUGI BERSIH</td>
                <td style={{ 
                  textAlign: 'right', 
                  fontSize: '1.25rem', 
                  paddingTop: '16px', 
                  paddingBottom: '16px',
                  color: data.profit >= 0 ? 'var(--emerald)' : 'var(--rose)' 
                }} className="currency">
                  {formatCurrency(data.profit)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      ) : (
        <div className="glass-card-static" style={{ padding: '32px' }}>
          <div style={{ textAlign: 'center', marginBottom: '32px' }}>
            <h2 style={{ fontSize: '1.5rem', fontWeight: 700, marginBottom: '8px' }}>Laporan Arus Kas</h2>
            <p style={{ color: 'var(--text-secondary)' }}>Periode: {formatPeriod(period)}</p>
          </div>

          <table className="report-table" style={{ marginBottom: '40px' }}>
            <thead>
              <tr>
                <th>Aktivitas Operasional</th>
                <th style={{ textAlign: 'right' }}>Jumlah</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td colSpan={2} style={{ fontWeight: 600, color: 'var(--emerald)', paddingTop: '24px' }}>Kas Masuk</td>
              </tr>
              {data.incomeByCategory.map((item, i) => (
                <tr key={`inc-${i}`}>
                  <td className="indent">{item.name}</td>
                  <td style={{ textAlign: 'right' }} className="currency">{formatCurrency(item.amount)}</td>
                </tr>
              ))}
              <tr className="total-row">
                <td>Total Kas Masuk</td>
                <td style={{ textAlign: 'right', color: 'var(--emerald)' }} className="currency">{formatCurrency(data.totalIncome)}</td>
              </tr>

              <tr>
                <td colSpan={2} style={{ fontWeight: 600, color: 'var(--rose)', paddingTop: '24px' }}>Kas Keluar</td>
              </tr>
              {data.expenseByCategory.map((item, i) => (
                <tr key={`exp-${i}`}>
                  <td className="indent">{item.name}</td>
                  <td style={{ textAlign: 'right' }} className="currency">({formatCurrency(item.amount)})</td>
                </tr>
              ))}
              <tr className="total-row">
                <td>Total Kas Keluar</td>
                <td style={{ textAlign: 'right', color: 'var(--rose)' }} className="currency">({formatCurrency(data.totalExpense)})</td>
              </tr>

              <tr className="total-row" style={{ backgroundColor: 'var(--surface)', borderTop: '2px solid var(--border)' }}>
                <td style={{ fontSize: '1.125rem', paddingTop: '16px', paddingBottom: '16px' }}>KENAIKAN (PENURUNAN) KAS BERSIH</td>
                <td style={{ 
                  textAlign: 'right', 
                  fontSize: '1.25rem', 
                  paddingTop: '16px', 
                  paddingBottom: '16px',
                  color: data.profit >= 0 ? 'var(--emerald)' : 'var(--rose)' 
                }} className="currency">
                  {formatCurrency(data.profit)}
                </td>
              </tr>
            </tbody>
          </table>

          <h3 style={{ marginBottom: '16px', fontSize: '1.125rem' }}>Tren Arus Kas (6 Bulan)</h3>
          <div style={{ width: '100%', height: 300 }}>
            {data.monthlyTrend && data.monthlyTrend.length > 0 ? (
              <ResponsiveContainer>
                <AreaChart data={data.monthlyTrend} margin={{ top: 10, right: 10, left: 20, bottom: 0 }}>
                  <defs>
                    <linearGradient id="colorIncome" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="var(--emerald)" stopOpacity={0.3}/>
                      <stop offset="95%" stopColor="var(--emerald)" stopOpacity={0}/>
                    </linearGradient>
                    <linearGradient id="colorExpense" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="var(--rose)" stopOpacity={0.3}/>
                      <stop offset="95%" stopColor="var(--rose)" stopOpacity={0}/>
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                  <XAxis dataKey="month" stroke="var(--text-secondary)" fontSize={12} tickLine={false} axisLine={false} />
                  <YAxis stroke="var(--text-secondary)" fontSize={12} tickLine={false} axisLine={false} tickFormatter={(val) => `Rp${val/1000000}Jt`} />
                  <RechartsTooltip 
                    contentStyle={{ background: 'var(--bg-tertiary)', border: '1px solid var(--border)', borderRadius: '8px' }} 
                    itemStyle={{ color: 'var(--text-primary)' }}
                    formatter={(value) => formatCurrency(Number(value ?? 0))}
                  />
                  <Legend />
                  <Area type="monotone" dataKey="income" name="Kas Masuk" stroke="var(--emerald)" fillOpacity={1} fill="url(#colorIncome)" />
                  <Area type="monotone" dataKey="expense" name="Kas Keluar" stroke="var(--rose)" fillOpacity={1} fill="url(#colorExpense)" />
                </AreaChart>
              </ResponsiveContainer>
            ) : (
              <div className="empty-state">Belum cukup data tren</div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
