import { describe, expect, it, vi } from 'vitest';
import {
  heuristicParseFinanceMessage,
  parseInvoiceItems,
  parseIndonesianAmount,
  parseIndonesianPeriod,
} from './ai-parse';

describe('WhatsApp deterministic finance parser', () => {
  it.each([
    ['500rb', 500_000],
    ['1,5jt', 1_500_000],
    ['75 ribu', 75_000],
  ])('parses Indonesian amount %s', (input, expected) => {
    expect(parseIndonesianAmount(input)).toBe(expected);
  });

  it('parses account transfer with named accounts', () => {
    expect(heuristicParseFinanceMessage('transfer 500rb dari BCA ke Kas')).toMatchObject({
      intent: 'create_transfer',
      amount: 500_000,
      fromAccount: 'BCA',
      toAccount: 'Kas',
    });
  });

  it('parses create_transaction with target account', () => {
    expect(heuristicParseFinanceMessage('jual kopi 50rb ke BCA')).toMatchObject({
      intent: 'create_transaction',
      type: 'INCOME',
      amount: 50_000,
      account: 'BCA',
      description: expect.stringMatching(/kopi/i),
      confidence: 0.92,
    });
    expect(heuristicParseFinanceMessage('beli bensin 75rb dari Kas')).toMatchObject({
      intent: 'create_transaction',
      type: 'EXPENSE',
      amount: 75_000,
      account: 'Kas',
      confidence: 0.92,
    });
    expect(heuristicParseFinanceMessage('pemasukan 100rb rekening Mandiri')).toMatchObject({
      intent: 'create_transaction',
      type: 'INCOME',
      amount: 100_000,
      account: 'Mandiri',
    });
    expect(heuristicParseFinanceMessage('Penjualan boci 10rb dari krom')).toMatchObject({
      intent: 'create_transaction',
      type: 'INCOME',
      amount: 10_000,
      account: 'krom',
      confidence: 0.92,
    });
  });

  it.each([
    ['saldo', 'account_balances'],
    ['transaksi terakhir', 'recent_transactions'],
    ['cek saran transfer', 'transfer_recommendations'],
    ['jalankan saran 2', 'execute_recommendation'],
    ['jalankan semua saran', 'execute_all_recommendations'],
  ])('maps %s to %s', (input, intent) => {
    expect(heuristicParseFinanceMessage(input)?.intent).toBe(intent);
  });

  it('requires an explicit reference for destructive commands', () => {
    const result = heuristicParseFinanceMessage('hapus transaksi');
    expect(result).toMatchObject({
      intent: 'delete_transaction',
      confidence: 0.4,
    });
    expect(result?.reference).toBeUndefined();
  });

  it.each([
    ['daftar utang', 'list_debts'],
    ['daftar pelanggan', 'list_customers'],
    ['daftar produk', 'list_products'],
    ['daftar invoice', 'list_invoices'],
  ])('maps operational command %s', (input, intent) => {
    expect(heuristicParseFinanceMessage(input)?.intent).toBe(intent);
  });

  it('parses a debt with contact, account, and due date', () => {
    expect(
      heuristicParseFinanceMessage(
        'catat utang 1jt ke Budi dari BCA jatuh tempo 2026-08-01'
      )
    ).toMatchObject({
      intent: 'create_debt',
      debtType: 'UTANG',
      amount: 1_000_000,
      name: 'Budi',
      account: 'BCA',
      dueDate: '2026-08-01',
    });
  });

  it('parses customer and product creation', () => {
    expect(
      heuristicParseFinanceMessage('tambah pelanggan Budi email budi@example.com')
    ).toMatchObject({
      intent: 'create_customer',
      name: 'Budi',
      email: 'budi@example.com',
    });
    expect(heuristicParseFinanceMessage('tambah produk Kopi harga 20rb')).toMatchObject({
      intent: 'create_product',
      name: 'Kopi',
      amount: 20_000,
    });
  });

  it('parses one or multiple structured invoice items', () => {
    expect(parseInvoiceItems('buat invoice untuk Budi item Kopi 2 x 20rb')).toEqual([
      { name: 'Kopi', quantity: 2, unitPrice: 20_000 },
    ]);
    expect(
      parseInvoiceItems(
        'buat invoice untuk Budi item Kopi 2 x 20rb, Gula 1 x 15rb'
      )
    ).toHaveLength(2);
  });

  it('parses invoice issue and payment commands', () => {
    expect(heuristicParseFinanceMessage('terbitkan invoice abcde123')).toMatchObject({
      intent: 'issue_invoice',
      reference: 'abcde123',
    });
    expect(
      heuristicParseFinanceMessage('bayar invoice abcde123 100rb dari BCA')
    ).toMatchObject({
      intent: 'record_invoice_payment',
      reference: 'abcde123',
      amount: 100_000,
      account: 'BCA',
    });
  });

  it.each([
    ['Juli 2026', '2026-07'],
    ['2026-12', '2026-12'],
    ['bulan ini', '2026-07'],
    ['bulan lalu', '2026-06'],
  ])('parses Indonesian period %s', (input, expected) => {
    expect(parseIndonesianPeriod(input, new Date(2026, 6, 18))).toBe(expected);
  });

  it('parses employee creation with monthly pay', () => {
    expect(
      heuristicParseFinanceMessage('tambah karyawan Budi gaji bulanan 3jt')
    ).toMatchObject({
      intent: 'create_employee',
      name: 'Budi',
      payRateType: 'MONTHLY',
      amount: 3_000_000,
    });
  });

  it.each([
    ['absen Budi hadir hari ini', 'PRESENT'],
    ['absen Siti sakit 2026-07-18', 'SICK'],
    ['absen Amir tidak hadir kemarin', 'ABSENT'],
  ])('parses attendance command %s', (input, status) => {
    expect(heuristicParseFinanceMessage(input)).toMatchObject({
      intent: 'upsert_attendance',
      attendanceStatus: status,
    });
  });

  it('parses payroll creation and payment', () => {
    expect(heuristicParseFinanceMessage('buat payroll 2026-07')).toMatchObject({
      intent: 'create_payroll_run',
      period: '2026-07',
    });
    expect(heuristicParseFinanceMessage('bayar payroll abcde123 dari BCA')).toMatchObject({
      intent: 'pay_payroll_run',
      reference: 'abcde123',
      account: 'BCA',
    });
  });

  it.each([
    ['laporan laba rugi Juli 2026', 'profit_loss_report', '2026-07'],
    ['ringkasan utang', 'debt_report', undefined],
    ['invoice belum lunas', 'invoice_report', undefined],
  ])('maps report command %s', (input, intent, period) => {
    const result = heuristicParseFinanceMessage(input);
    expect(result?.intent).toBe(intent);
    if (period) expect(result?.period).toBe(period);
  });

  it('maps report command arus kas bulan ini', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 6, 18));

    try {
      expect(heuristicParseFinanceMessage('arus kas bulan ini')).toMatchObject({
        intent: 'cash_flow_report',
        period: '2026-07',
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it('parses account, category, and pocket CRUD commands', () => {
    expect(heuristicParseFinanceMessage('tambah rekening BCA tipe bank saldo awal 1jt')).toMatchObject({
      intent: 'create_account',
      name: 'BCA',
      accountType: 'BANK',
      amount: 1_000_000,
    });
    expect(heuristicParseFinanceMessage('tambah kategori Operasional pengeluaran')).toMatchObject({
      intent: 'create_category',
      name: 'Operasional',
      type: 'EXPENSE',
    });
    expect(heuristicParseFinanceMessage('tambah kantong Operasional di BCA')).toMatchObject({
      intent: 'create_pocket',
      name: 'Operasional',
      account: 'BCA',
    });
    expect(heuristicParseFinanceMessage('hapus rekening abcde123')).toMatchObject({
      intent: 'delete_account',
      reference: 'abcde123',
    });
  });

  it('keeps protected settings web-only', () => {
    expect(heuristicParseFinanceMessage('tambah anggota Budi')).toMatchObject({
      intent: 'web_only',
    });
  });
});
