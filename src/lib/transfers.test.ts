import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => {
  const db = {
    category: {
      findFirst: vi.fn(),
      create: vi.fn(),
    },
    accountTransfer: {
      create: vi.fn(),
      findUniqueOrThrow: vi.fn(),
      delete: vi.fn(),
    },
    transaction: {
      create: vi.fn(),
      delete: vi.fn(),
    },
  };

  return {
    db,
    prisma: {
      account: { findFirst: vi.fn() },
      accountTransfer: { findFirst: vi.fn() },
      $transaction: vi.fn(),
    },
    computeAccountBalances: vi.fn(),
    computeAllocationInsights: vi.fn(),
    removeLedgerForTransaction: vi.fn(),
    resolvePocketForAccount: vi.fn(),
    syncLedgerForTransaction: vi.fn(),
    requireAccountsWritable: vi.fn(),
    invalidateCompanyData: vi.fn(),
  };
});

vi.mock('server-only', () => ({}));
vi.mock('@/lib/prisma', () => ({ prisma: mocks.prisma }));
vi.mock('@/lib/accounts', () => ({
  computeAccountBalances: mocks.computeAccountBalances,
}));
vi.mock('@/lib/allocation-insights', () => ({
  computeAllocationInsights: mocks.computeAllocationInsights,
}));
vi.mock('@/lib/allocation-pockets', () => ({
  removeLedgerForTransaction: mocks.removeLedgerForTransaction,
  resolvePocketForAccount: mocks.resolvePocketForAccount,
  syncLedgerForTransaction: mocks.syncLedgerForTransaction,
}));
vi.mock('@/lib/allocation-tracking', () => ({
  ALLOCATION_TRANSFER_PURPOSE: {
    GENERAL: 'GENERAL',
    RECOMMENDATION: 'RECOMMENDATION',
  },
}));
vi.mock('@/lib/bootstrap-company', () => ({
  TRANSFER_FEE_CATEGORY: {
    name: 'Biaya Transfer',
    type: 'EXPENSE',
    icon: 'ArrowLeftRight',
    color: '#f59e0b',
  },
}));
vi.mock('@/lib/subscription/resource-lock', () => ({
  requireAccountsWritable: mocks.requireAccountsWritable,
}));
vi.mock('@/lib/cache/company-view-cache', () => ({
  invalidateCompanyData: mocks.invalidateCompanyData,
}));

import { createAccountTransfer, deleteAccountTransfer } from './transfers';

const input = {
  companyId: 'company-1',
  userId: 'user-1',
  date: '2026-08-25T00:00:00.000Z',
  amount: 100_000,
  adminFee: 2_500,
  description: 'Pindah saldo',
  fromAccountId: 'account-from',
  toAccountId: 'account-to',
  fromAllocationCategoryId: 'pocket-ops',
};

function configureDefaults() {
  mocks.prisma.$transaction.mockImplementation(
    async (callback: (db: typeof mocks.db) => Promise<unknown>) => callback(mocks.db)
  );
  mocks.prisma.account.findFirst.mockImplementation(
    async ({ where }: { where: { id: string } }) =>
      where.id === 'account-from'
        ? { id: 'account-from', name: 'Bank Asal' }
        : { id: 'account-to', name: 'Bank Tujuan' }
  );
  mocks.computeAccountBalances.mockResolvedValue([
    { id: 'account-from', balance: 102_500 },
  ]);
  mocks.resolvePocketForAccount.mockResolvedValue({
    ok: true,
    allocationCategoryId: 'pocket-ops',
  });
  mocks.requireAccountsWritable.mockResolvedValue(null);
  mocks.db.category.findFirst.mockResolvedValue(null);
  mocks.db.category.create.mockResolvedValue({ id: 'category-fee' });
  mocks.db.accountTransfer.create.mockResolvedValue({ id: 'transfer-1' });
  mocks.db.accountTransfer.findUniqueOrThrow.mockResolvedValue({
    id: 'transfer-1',
    date: new Date(input.date),
    amount: input.amount,
    adminFee: input.adminFee,
    description: input.description,
    fromAccount: { id: 'account-from', name: 'Bank Asal', color: '#10b981' },
    toAccount: { id: 'account-to', name: 'Bank Tujuan', color: '#3b82f6' },
    fromAllocationCategory: { id: 'pocket-ops', name: 'Operasional', color: '#10b981' },
  });
  mocks.db.transaction.create.mockResolvedValue({
    id: 'fee-transaction-1',
    date: new Date(input.date),
    amount: input.adminFee,
    type: 'EXPENSE',
    accountId: input.fromAccountId,
    allocationCategoryId: input.fromAllocationCategoryId,
  });
}

describe('transfer dengan biaya admin', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    configureDefaults();
  });

  it('mencatat biaya sebagai pengeluaran otomatis dari rekening dan kantong sumber', async () => {
    const result = await createAccountTransfer(input);

    expect(result).toMatchObject({ ok: true });
    expect(mocks.db.accountTransfer.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        amount: 100_000,
        adminFee: 2_500,
        fromAccountId: 'account-from',
        toAccountId: 'account-to',
        fromAllocationCategoryId: 'pocket-ops',
      }),
    });
    expect(mocks.db.transaction.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        amount: 2_500,
        type: 'EXPENSE',
        categoryId: 'category-fee',
        accountId: 'account-from',
        allocationCategoryId: 'pocket-ops',
        transferAdminFeeForId: 'transfer-1',
      }),
    });
    expect(mocks.syncLedgerForTransaction).toHaveBeenCalledWith(
      mocks.db,
      expect.objectContaining({ id: 'fee-transaction-1', amount: 2_500 })
    );
  });

  it('menolak transfer ketika nominal dan biaya bersama-sama melebihi saldo sumber', async () => {
    mocks.computeAccountBalances.mockResolvedValue([
      { id: 'account-from', balance: 102_000 },
    ]);

    const result = await createAccountTransfer(input);

    expect(result).toMatchObject({
      ok: false,
      status: 400,
      error: expect.stringContaining('Total transfer dan biaya admin'),
    });
    expect(mocks.prisma.$transaction).not.toHaveBeenCalled();
  });

  it('menghapus biaya dan ledger otomatis saat transfer dihapus', async () => {
    mocks.prisma.accountTransfer.findFirst.mockResolvedValue({
      id: 'transfer-1',
      date: new Date(input.date),
      amount: input.amount,
      adminFee: input.adminFee,
      description: input.description,
      fromAccountId: input.fromAccountId,
      toAccountId: input.toAccountId,
      companyId: input.companyId,
      createdById: input.userId,
      fromAllocationCategoryId: input.fromAllocationCategoryId,
      purpose: 'GENERAL',
      recommendationId: null,
      recommendationAmount: null,
      recommendationDetails: null,
      createdAt: new Date(input.date),
      fromAccount: { name: 'Bank Asal' },
      toAccount: { name: 'Bank Tujuan' },
      fromAllocationCategory: { name: 'Operasional' },
      adminFeeTransaction: { id: 'fee-transaction-1' },
    });

    const result = await deleteAccountTransfer('company-1', 'transfer-1');

    expect(result).toMatchObject({ ok: true });
    expect(mocks.removeLedgerForTransaction).toHaveBeenCalledWith(
      mocks.db,
      'fee-transaction-1'
    );
    expect(mocks.db.transaction.delete).toHaveBeenCalledWith({
      where: { id: 'fee-transaction-1' },
    });
    expect(mocks.db.accountTransfer.delete).toHaveBeenCalledWith({
      where: { id: 'transfer-1' },
    });
  });
});
